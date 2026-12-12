const boardEl=document.getElementById('board');
const statusEl=document.getElementById('status');
const startBtn=document.getElementById('startBtn');
const nextBtn=document.getElementById('nextBtn');
const flipBtn=document.getElementById('flipBtn');
const coordinatesBtn=document.getElementById('coordinatesBtn');
const timerModeEl=document.getElementById('timerMode');
const timerValueEl=document.getElementById('timerValue');
const timerUnitEl=document.getElementById('timerUnit');
const scoreEl=document.getElementById('score');
const accuracyEl=document.getElementById('accuracy');
const streakEl=document.getElementById('streak');
const files='abcdefgh';
const MODEL_FILE='vosk-model-small-en-in-0.4.tar.gz';
const MODEL_DOWNLOAD_URL=new URL('./models/'+MODEL_FILE,location.href).href;
const FILE_PRONUNCIATIONS=[['a','alpha','ay','aye'],['b','bravo','bee','be'],['c','charlie','cee','see','sea'],['d','delta','dee'],['e','echo','ee'],['f','foxtrot','ef','eff'],['g','golf','gee'],['h','hotel','aitch']];
const RANK_PRONUNCIATIONS=[['one','won'],['two','to','too'],['three','tree'],['four','for'],['five'],['six'],['seven'],['eight','ate']];
const SQUARE_GRAMMAR=JSON.stringify(FILE_PRONUNCIATIONS.flatMap(fileNames=>RANK_PRONUNCIATIONS.flatMap(rankNames=>fileNames.flatMap(fileName=>rankNames.map(rankName=>`${fileName} ${rankName}`)))));
let target=null, active=false, inverted=false, showCoordinates=true, score=0, attempts=0, streak=0, model=null, recognizer=null, listening=false, recognitionStarting=false, finalizingAnswer=false, answerFeedbackActive=false, roundTimer=null, feedbackTimer=null, audioContext=null, mediaStream=null, audioSource=null, recognizerNode=null, modelLoadPromise=null;

function buildBoard(){
  boardEl.innerHTML='';
  boardEl.classList.toggle('black-bottom',inverted);
  boardEl.classList.toggle('white-bottom',!inverted);
  boardEl.classList.toggle('coordinates-hidden',!showCoordinates);
  const ranks=inverted?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
  const boardFiles=inverted?[...files].reverse():[...files];
  for(const rank of ranks){
    for(let f=0;f<8;f++){
      const file=boardFiles[f];
      const sq=document.createElement('div');
      sq.className='square '+(((rank+files.indexOf(file))%2===0)?'light':'dark');
      sq.dataset.square=file+rank;
      if(showCoordinates&&rank===(inverted?8:1)){const l=document.createElement('span');l.className='file-label';l.textContent=file;sq.appendChild(l)}
      if(showCoordinates&&file===(inverted?'h':'a')){const l=document.createElement('span');l.className='rank-label';l.textContent=rank;sq.appendChild(l)}
      boardEl.appendChild(sq);
    }
  }
}
function setStatus(message,type=''){statusEl.textContent=message;statusEl.className='status '+type}
function enableMoveSound(){
  const AudioContext=window.AudioContext||window.webkitAudioContext;
  if(!AudioContext)return;
  try{
    if(!audioContext)audioContext=new AudioContext();
    if(audioContext.state==='suspended')audioContext.resume().catch(()=>setStatus('Move sound is unavailable in this browser.','bad'));
  }catch(error){
    setStatus('Move sound is unavailable in this browser.','bad');
  }
}
function playAnswerSound(correct){
  if(!audioContext||audioContext.state!=='running')return;
  const now=audioContext.currentTime;
  const notes=correct?[660,880]:[260,190];
  notes.forEach((frequency,index)=>{
    const oscillator=audioContext.createOscillator();
    const gain=audioContext.createGain();
    const start=now+index*(correct?0.085:0.11);
    oscillator.type='sine';
    oscillator.frequency.setValueAtTime(frequency,start);
    gain.gain.setValueAtTime(0.0001,start);
    gain.gain.exponentialRampToValueAtTime(correct?0.12:0.10,start+0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001,start+0.095);
    oscillator.connect(gain);gain.connect(audioContext.destination);
    oscillator.start(start);oscillator.stop(start+0.105);
  });
}
function renderTimer(seconds){
  timerValueEl.textContent=seconds?seconds:'∞';
  timerUnitEl.textContent=seconds?'s':'';
}
function startRoundTimer(){
  if(roundTimer){clearInterval(roundTimer);roundTimer=null}
  const duration=Number(timerModeEl.value);
  renderTimer(duration);
  if(!active||!listening||!duration)return;
  const deadline=Date.now()+duration*1000;
  roundTimer=setInterval(()=>{
    const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    renderTimer(remaining);
    if(remaining===0){
      clearInterval(roundTimer);roundTimer=null;
      attempts++;streak=0;updateStats();setStatus("Time's up. Next square.",'bad');chooseSquare(true);
    }
  },100);
}
function chooseSquare(){
  let next;
  do{next=files[Math.floor(Math.random()*8)]+(Math.floor(Math.random()*8)+1)}while(next===target);
  target=next;
  document.querySelectorAll('.target-square').forEach(el=>el.classList.remove('target-square'));
  const cell=boardEl.querySelector(`[data-square="${target}"]`);
  if(cell)cell.classList.add('target-square');
  startRoundTimer();
}
function updateStats(){
  scoreEl.textContent=score;streakEl.textContent=streak;
  accuracyEl.textContent=attempts?Math.round(score/attempts*100)+'%':'—';
}
function checkAnswer(raw){
  if(!active||!target||answerFeedbackActive)return;
  const value=normalize(raw);
  if(!value){setStatus('Voice detected. Say the file letter, then the rank number.','bad');return}
  attempts++;
  if(value===target){
    score++;streak++;updateStats();showAnswerFeedback(true);
  }else{
    streak=0;updateStats();showAnswerFeedback(false);
  }
}
function clearAnswerFeedback(){
  if(feedbackTimer){clearTimeout(feedbackTimer);feedbackTimer=null}
  boardEl.querySelectorAll('.answer-correct,.answer-wrong').forEach(el=>el.classList.remove('answer-correct','answer-wrong'));
  answerFeedbackActive=false;
  statusEl.className='status';
  statusEl.textContent='';
}
function showAnswerFeedback(correct){
  answerFeedbackActive=true;
  playAnswerSound(correct);
  if(correct&&roundTimer){clearInterval(roundTimer);roundTimer=null}
  const square=boardEl.querySelector(`[data-square="${target}"]`);
  square?.classList.add(correct?'answer-correct':'answer-wrong');
  statusEl.textContent='';
  statusEl.className=`status feedback ${correct?'feedback-good':'feedback-bad'}`;
  feedbackTimer=window.setTimeout(()=>{
    square?.classList.remove('answer-correct','answer-wrong');
    feedbackTimer=null;
    answerFeedbackActive=false;
    statusEl.className='status';
    if(!active)return;
    if(correct)chooseSquare(true);
  },correct?130:190);
}
function normalize(raw){
  let s=String(raw||'').toLowerCase().trim().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ');
  const map={alpha:'a',ay:'a',aye:'a',bravo:'b',bee:'b',be:'b',charlie:'c',cee:'c',see:'c',sea:'c',delta:'d',dee:'d',echo:'e',ee:'e',foxtrot:'f',ef:'f',eff:'f',golf:'g',gee:'g',hotel:'h',aitch:'h',one:'1',won:'1',two:'2',to:'2',too:'2',three:'3',tree:'3',four:'4',for:'4',five:'5',six:'6',seven:'7',eight:'8',ate:'8'};
  const parts=s.split(' ').filter(Boolean).map(x=>map[x]||x);
  s=parts.join('');
  const match=s.match(/[a-h][1-8]/);
  return match?match[0]:'';
}
function start(){
  clearAnswerFeedback();
  enableMoveSound();
  active=true;score=0;attempts=0;streak=0;updateStats();chooseSquare();
  startBtn.textContent='↻';startBtn.setAttribute('aria-label','Restart training');startBtn.title='Restart training';nextBtn.disabled=false;
 if(listening){setStatus('Listening. Say the highlighted square.');return}
 setStatus('Starting on-device voice recognition.');
 void startListening();
}
async function loadRecognizer(){
 if(recognizer)return;
 if(modelLoadPromise)return modelLoadPromise;
 modelLoadPromise=(async()=>{
   setStatus('Loading speech model. First use downloads about 38 MB...');
   model=new Vosk.Model(MODEL_DOWNLOAD_URL,-1);
   await new Promise((resolve,reject)=>{
     model.on('load',message=>message.result?resolve():reject(new Error('The speech model could not be loaded.')));
     model.on('error',message=>reject(new Error(message.error||'The speech model could not be loaded.')));
   });
   recognizer=new model.KaldiRecognizer(audioContext.sampleRate,SQUARE_GRAMMAR);
   recognizer.on('partialresult',message=>{
     if(answerFeedbackActive)return;
     const partial=String(message.result.partial||'').trim();
     if(!partial)return;
     if(!finalizingAnswer&&normalize(partial)===target){
       finalizingAnswer=true;
       checkAnswer(partial);
       recognizer.retrieveFinalResult();
     }
   });
   recognizer.on('result',message=>{
     finalizingAnswer=false;
     if(message.result.text)checkAnswer(message.result.text);
   });
   recognizer.on('error',message=>{
     console.error('On-device speech recognition failed.',message.error);
     listening=false;recognitionStarting=false;active=false;
     if(roundTimer){clearInterval(roundTimer);roundTimer=null}
     disconnectMicrophone();
     setStatus('On-device speech recognition failed. Press Start to try again.','bad');
   });
 })();
 try{await modelLoadPromise}catch(error){
   model?.terminate();model=null;recognizer=null;modelLoadPromise=null;
   throw error;
 }
}
function connectMicrophone(){
 if(audioSource)return;
 audioSource=audioContext.createMediaStreamSource(mediaStream);
 recognizerNode=audioContext.createScriptProcessor(2048,1,1);
 recognizerNode.onaudioprocess=event=>{
   const output=event.outputBuffer;
   for(let channel=0;channel<output.numberOfChannels;channel++)output.getChannelData(channel).fill(0);
   try{recognizer.acceptWaveform(event.inputBuffer)}catch(error){
     console.error('On-device speech recognition failed.',error);
     listening=false;recognitionStarting=false;active=false;
     if(roundTimer){clearInterval(roundTimer);roundTimer=null}
     disconnectMicrophone();
     setStatus('Speech recognition failed. Press Start to try again.','bad');
     return;
   }
   const input=event.inputBuffer.getChannelData(0);
   let peak=0;
   for(let i=0;i<input.length;i+=8)peak=Math.max(peak,Math.abs(input[i]));
 };
 audioSource.connect(recognizerNode);
 recognizerNode.connect(audioContext.destination);
 mediaStream.getAudioTracks().forEach(track=>{
   track.onended=()=>{
     listening=false;recognitionStarting=false;active=false;
     if(roundTimer){clearInterval(roundTimer);roundTimer=null}
     disconnectMicrophone();
     setStatus('Microphone disconnected. Press Start to try again.','bad');
   };
 });
}
function disconnectMicrophone(){
 if(recognizerNode){recognizerNode.onaudioprocess=null;recognizerNode.disconnect();recognizerNode=null}
 if(audioSource){audioSource.disconnect();audioSource=null}
 if(mediaStream){
   mediaStream.getTracks().forEach(track=>{track.onended=null;track.stop()});
   mediaStream=null;
 }
}
async function startListening(){
 if(listening||recognitionStarting)return;
 recognitionStarting=true;
 let startupStep='microphone';
 try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone access requires a supported browser and HTTPS.');
   if(!mediaStream)mediaStream=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
   if(!audioContext)throw new Error('Audio processing is not supported in this browser.');
   await audioContext.resume();
   startupStep='on-device speech model';
   await loadRecognizer();
   startupStep='microphone audio processing';
   connectMicrophone();
   listening=true;recognitionStarting=false;
   if(active){startRoundTimer();setStatus('Listening on this device. Say the highlighted square.')}
 }catch(error){
   recognitionStarting=false;listening=false;
   mediaStream?.getTracks().forEach(track=>track.stop());
   mediaStream=null;
   console.error('Could not start on-device voice recognition.',error);
   const errorName=error?.name||'';
   const errorDetails=error instanceof Error?error.message:'';
   const message=errorName==='NotAllowedError'?'Allow microphone access in your browser settings.':errorName==='QuotaExceededError'||errorDetails.toLowerCase().includes('quota')?'Free up browser storage and press Start to retry.':`Could not start ${startupStep}${errorDetails?`: ${errorDetails}`:'. Check your connection and press Start to retry.'}`;
   setStatus(message,'bad');
 }
}
buildBoard();
startBtn.addEventListener('click',start);
nextBtn.addEventListener('click',()=>{if(active&&!answerFeedbackActive)chooseSquare(true)});
coordinatesBtn.addEventListener('click',()=>{
  showCoordinates=!showCoordinates;
  buildBoard();
  coordinatesBtn.setAttribute('aria-pressed',String(showCoordinates));
  coordinatesBtn.setAttribute('aria-label',showCoordinates?'Hide board coordinates':'Show board coordinates');
  coordinatesBtn.title=showCoordinates?'Hide coordinates':'Show coordinates';
  coordinatesBtn.innerHTML=showCoordinates?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.2 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
});
flipBtn.addEventListener('click',()=>{
  inverted=!inverted;buildBoard();
  if(target)boardEl.querySelector(`[data-square="${target}"]`)?.classList.add('target-square');
  flipBtn.setAttribute('aria-label',inverted?'Flip board to white side':'Flip board to black side');
});
timerModeEl.addEventListener('change',startRoundTimer);
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&active&&audioContext?.state==='suspended')audioContext.resume().catch(()=>setStatus('Audio processing paused. Tap Start to resume.','bad'));
});
if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
