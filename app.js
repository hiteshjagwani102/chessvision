const boardEl=document.getElementById('board');
const statusEl=document.getElementById('status');
const startBtn=document.getElementById('startBtn');
const nextBtn=document.getElementById('nextBtn');
const flipBtn=document.getElementById('flipBtn');
const coordinatesBtn=document.getElementById('coordinatesBtn');
const timerModeEl=document.getElementById('timerMode');
const timerValueEl=document.getElementById('timerValue');
const timerUnitEl=document.getElementById('timerUnit');
const modeEl=document.getElementById('trainingMode');
const directionEl=document.getElementById('trainingDirection');
const modeHintEl=document.getElementById('modeHint');
const challengeValueEl=document.getElementById('challengeValue');
const voiceSelectEl=document.getElementById('voiceSelect');
const settingsOpen=document.getElementById('settingsOpen'),settingsClose=document.getElementById('settingsClose'),settingsBackdrop=document.getElementById('settingsBackdrop'),settingsSidebar=document.getElementById('settingsSidebar');
const scoreEl=document.getElementById('score');
const accuracyEl=document.getElementById('accuracy');
const streakEl=document.getElementById('streak');
const files='abcdefgh';
const MODEL_FILE='vosk-model-small-en-in-0.4.tar';
const MODEL_DOWNLOAD_URL=new URL('./models/'+MODEL_FILE,location.href).href;
const FILE_PRONUNCIATIONS=[['a','alpha','ay','aye','hey','eh'],['b','bravo','bee','be'],['c','charlie','cee','see','sea'],['d','delta','dee'],['e','echo','ee'],['f','foxtrot','ef','eff'],['g','golf','gee'],['h','hotel','aitch']];
const RANK_PRONUNCIATIONS=[['one','won'],['two','to','too'],['three','tree'],['four','for'],['five'],['six'],['seven'],['eight','ate']];
const SQUARE_GRAMMAR=JSON.stringify([...new Set([...FILE_PRONUNCIATIONS.flatMap(fileNames=>fileNames),...RANK_PRONUNCIATIONS.flatMap(rankNames=>rankNames),...FILE_PRONUNCIATIONS.flatMap(fileNames=>RANK_PRONUNCIATIONS.flatMap((rankNames,rankIndex)=>fileNames.flatMap(fileName=>[...rankNames.map(rankName=>`${fileName} ${rankName}`),`${fileName}${rankIndex+1}`])))])]);
let target=null, active=false, inverted=false, showCoordinates=true, score=0, attempts=0, streak=0, model=null, recognizer=null, listening=false, recognitionStarting=false, finalizingAnswer=false, answerFeedbackActive=false, roundTimer=null, feedbackTimer=null, audioContext=null, mediaStream=null, audioSource=null, recognizerNode=null, modelLoadPromise=null;
let sequence=[], sequenceIndex=0, pairSequence=[], pairIndex=0, memorySequence=[], memoryIndex=0, memoryFlashTimer=null, memoryFlashIndex=0, challengeTimer=null, challengeEndsAt=0, challengeSeconds=60, lastSpokenTarget='', ignoreNextFinalResult=false;
const modeLabels={square:'Individual squares',file:'Files',rank:'Ranks',sequence:'Random sequences',challenge:'60-second challenge',pair:'Square-to-square',memory:'Memory challenge'};
const modeDescriptions={square:'Name the highlighted square.',file:'Name the highlighted file (A–H).',rank:'Name the highlighted rank (1–8).',sequence:'Repeat each square in the sequence, in order.',challenge:'Name as many highlighted squares as you can in 60 seconds.',pair:'Tap the two squares in the spoken route, in order.',memory:'Watch the squares flash, then tap them back in the same order.'};
function currentMode(){return modeEl?.value||'square'}
function currentDirection(){return directionEl?.value||'visual'}
function say(text){
 const selected=window.speechSynthesis?.getVoices?.().find(voice=>voice.voiceURI===voiceSelectEl?.value);
 const language=selected?.lang||'en-IN';
 const nativeTTS=window.Capacitor?.Plugins?.NativeTTS;
 if(nativeTTS){
   nativeTTS.speak({text:String(text),language,rate:.88}).catch(error=>{
     console.error('Native Android speech output failed.',error);
     setStatus('Android text-to-speech failed. Check that a system TTS engine and voice are installed.','bad');
   });
   return;
 }
 if(!('speechSynthesis' in window)||typeof SpeechSynthesisUtterance==='undefined'){
   setStatus('Speech output is not available in this browser.','bad');return;
 }
 window.speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(text);
 if(selected)utterance.voice=selected;
 utterance.lang=language;utterance.rate=.88;
 utterance.onerror=event=>{console.error('Speech output failed.',event.error);setStatus('Could not play the spoken prompt. Check that a text-to-speech voice is installed.','bad')};
 window.speechSynthesis.speak(utterance);
}
function populateVoices(){if(!voiceSelectEl||!('speechSynthesis' in window))return;const selected=voiceSelectEl.value;const voices=window.speechSynthesis.getVoices();voiceSelectEl.innerHTML='<option value="">Default voice</option>';voices.forEach(voice=>{const option=document.createElement('option');option.value=voice.voiceURI;option.textContent=`${voice.name} (${voice.lang})`;voiceSelectEl.appendChild(option)});if(voices.some(voice=>voice.voiceURI===selected))voiceSelectEl.value=selected;else if(!selected){const preferred=voices.find(voice=>voice.lang==='en-IN')||voices.find(voice=>voice.lang.startsWith('en'));if(preferred)voiceSelectEl.value=preferred.voiceURI}}
if('speechSynthesis' in window){populateVoices();window.speechSynthesis.addEventListener?.('voiceschanged',populateVoices)}
function stopChallenge(){if(challengeTimer){clearInterval(challengeTimer);challengeTimer=null}challengeValueEl?.classList.remove('active')}
function startChallenge(){stopChallenge();challengeEndsAt=Date.now()+challengeSeconds*1000;challengeValueEl.textContent='60';challengeValueEl.classList.add('active');challengeTimer=setInterval(()=>{const left=Math.max(0,Math.ceil((challengeEndsAt-Date.now())/1000));challengeValueEl.textContent=String(left);if(!left){stopChallenge();active=false;if(roundTimer){clearInterval(roundTimer);roundTimer=null}setStatus(`Challenge complete: ${score} correct out of ${attempts}.`,'good');startBtn.textContent='↻';startBtn.setAttribute('aria-label','Restart training')}},100)}
function updateModeUI(){const mode=currentMode();modeHintEl.textContent=modeDescriptions[mode];timerModeEl.disabled=mode==='challenge';if(mode==='challenge')renderTimer(0)}
function promptTarget(){if(!target)return;if(currentDirection()==='speak'){const mode=currentMode();const spoken=mode==='file'?target[0].toUpperCase():mode==='rank'?target[1]:`${target[0].toUpperCase()} ${target[1]}`;lastSpokenTarget=target;say(spoken)}else lastSpokenTarget=''}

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
  if(currentMode()==='challenge'){renderTimer(0);return}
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
function renderTargetHighlight(){
  document.querySelectorAll('.target-square,.target-band').forEach(el=>el.classList.remove('target-square','target-band'));
  if(!target||currentDirection()==='speak'||['pair','memory'].includes(currentMode()))return;
  const mode=currentMode();
  if(mode==='file'||mode==='rank'){
    const selector=mode==='file'?`[data-square^="${target[0]}"]`:`[data-square$="${target[1]}"]`;
    boardEl.querySelectorAll(selector).forEach(el=>el.classList.add('target-band'));
  }else boardEl.querySelector(`[data-square="${target}"]`)?.classList.add('target-square');
}
function chooseSquare(){
  const mode=currentMode();
  let next;
  do{next=files[Math.floor(Math.random()*8)]+(Math.floor(Math.random()*8)+1)}while(next===target&&mode!=='sequence');
  target=next;renderTargetHighlight();startRoundTimer();promptTarget();
}
function nextSequenceItem(){
  if(!active)return;
  if(sequenceIndex>=sequence.length){streak++;updateStats();setStatus('Sequence completed!','good');window.setTimeout(()=>{if(active)beginSequence()},450);return}
  target=sequence[sequenceIndex];
  renderTargetHighlight();
  if(currentDirection()==='speak')promptTarget();
  setStatus(`Sequence ${sequenceIndex+1} of ${sequence.length}: say the square.`);
}
function beginSequence(){sequence=Array.from({length:3},()=>files[Math.floor(Math.random()*8)]+(Math.floor(Math.random()*8)+1));sequenceIndex=0;setStatus('New sequence. Repeat the squares in order.');nextSequenceItem()}


function randomSquare(){return files[Math.floor(Math.random()*8)]+(Math.floor(Math.random()*8)+1)}
function clearModeTimers(){if(memoryFlashTimer){clearTimeout(memoryFlashTimer);memoryFlashTimer=null}}
function showPairPrompt(){
  if(!active)return;
  clearModeTimers();
  pairSequence=[randomSquare(),randomSquare()];
  while(pairSequence[1]===pairSequence[0])pairSequence[1]=randomSquare();
  pairIndex=0;
  boardEl.querySelectorAll('.answer-correct,.answer-wrong,.memory-flash,.memory-picked').forEach(el=>el.classList.remove('answer-correct','answer-wrong','memory-flash','memory-picked'));
  const spoken=pairSequence.map(s=>s[0].toUpperCase()+' '+s[1]).join(', then ');
  setStatus('Tap the first square, then the second square.');
  say(spoken);
}
function beginMemory(){
  clearModeTimers();
  const length=Math.min(8,3+Math.floor(score/3));
  memorySequence=Array.from({length},randomSquare);
  memoryIndex=0;memoryFlashIndex=0;
  boardEl.querySelectorAll('.memory-flash,.memory-picked,.answer-wrong').forEach(el=>el.classList.remove('memory-flash','memory-picked','answer-wrong'));
  setStatus(`Memorize ${length} squares...`);
  const flashNext=()=>{
    memoryFlashTimer=null;
    if(!active||currentMode()!=='memory')return;
    boardEl.querySelectorAll('.memory-flash').forEach(el=>el.classList.remove('memory-flash'));
    if(memoryFlashIndex>=memorySequence.length){
      setStatus(`Your turn: tap all ${length} squares in order.`);
      return;
    }
    boardEl.querySelector(`[data-square="${memorySequence[memoryFlashIndex]}"]`)?.classList.add('memory-flash');
    memoryFlashIndex++;
    memoryFlashTimer=setTimeout(flashNext,650);
  };
  flashNext();
}
function updateStats(){
  scoreEl.textContent=score;streakEl.textContent=streak;
  accuracyEl.textContent=attempts?Math.round(score/attempts*100)+'%':'—';
}
function checkAnswer(raw){
  if(!active||!target||answerFeedbackActive||currentDirection()==='speak'||['pair','memory'].includes(currentMode()))return;
  const mode=currentMode();
  const value=parseAnswer(raw,mode);
  if(!value){setStatus(mode==='file'?'Say a file from A to H.':mode==='rank'?'Say a number from one to eight.':'Say the square clearly, for example A one.','bad');return}
  attempts++;
  const expected=mode==='file'?target[0]:mode==='rank'?target[1]:target;
  if(value===expected){
    if(mode==='sequence'){score++;streak++;sequenceIndex++;updateStats();playAnswerSound(true);nextSequenceItem();return}
    score++;streak++;updateStats();showAnswerFeedback(true);
  }else{streak=0;updateStats();showAnswerFeedback(false)}
}
function clearAnswerFeedback(){
  if(feedbackTimer){clearTimeout(feedbackTimer);feedbackTimer=null}
  boardEl.querySelectorAll('.answer-correct,.answer-wrong').forEach(el=>el.classList.remove('answer-correct','answer-wrong'));
  answerFeedbackActive=false;
  statusEl.className='status';
  statusEl.textContent='';
}
function showAnswerFeedback(correct,feedbackSquare=null){
  answerFeedbackActive=true;
  playAnswerSound(correct);
  if(correct&&roundTimer){clearInterval(roundTimer);roundTimer=null}
  const square=feedbackSquare||boardEl.querySelector(`[data-square="${target}"]`);
  square?.classList.add(correct?'answer-correct':'answer-wrong');
  statusEl.textContent='';
  statusEl.className=`status feedback ${correct?'feedback-good':'feedback-bad'}`;
  feedbackTimer=window.setTimeout(()=>{
    square?.classList.remove('answer-correct','answer-wrong');
    feedbackTimer=null;
    answerFeedbackActive=false;
    statusEl.className='status';
    if(!active)return;
    if(correct){if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else chooseSquare();}
  },correct?130:190);
}
function parseAnswer(raw,mode='square'){
  let s=String(raw||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
  const map={alpha:'a',alfa:'a',ay:'a',aye:'a',hey:'a',eh:'a',eight:'8',ate:'8',bravo:'b',bee:'b',be:'b',charlie:'c',cee:'c',see:'c',sea:'c',delta:'d',dee:'d',echo:'e',ee:'e',foxtrot:'f',fox:'f',ef:'f',eff:'f',golf:'g',gee:'g',hotel:'h',haitch:'h',aitch:'h',one:'1',won:'1',first:'1',two:'2',to:'2',too:'2',second:'2',three:'3',tree:'3',third:'3',four:'4',for:'4',fourth:'4',five:'5',fifth:'5',six:'6',sixth:'6',seven:'7',seventh:'7',eight:'8',eighth:'8'};
  const parts=s.split(' ').filter(Boolean).map(x=>map[x]||x);
  if(mode==='file'){const found=parts.find(x=>/^[a-h]$/.test(x));return found||''}
  if(mode==='rank'){const found=parts.find(x=>/^[1-8]$/.test(x));return found||''}
  const compact=parts.join('');
  const match=compact.match(/[a-h][1-8]/);
  if(match)return match[0];
  const direct=s.match(/\b([a-h])\s*([1-8])\b/);return direct?direct[1]+direct[2]:'';
}
function start(){
  clearAnswerFeedback();stopChallenge();window.speechSynthesis?.cancel();
  enableMoveSound();
  active=true;score=0;attempts=0;streak=0;sequence=[];sequenceIndex=0;updateStats();
  clearModeTimers();
  if(currentMode()==='challenge')startChallenge();
  if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else chooseSquare();
  startBtn.textContent='↻';startBtn.setAttribute('aria-label','Restart training');startBtn.title='Restart training';nextBtn.disabled=false;
 if(currentDirection()==='speak'||['pair','memory'].includes(currentMode())){if(currentMode()==='pair')setStatus('Tap the two squares in the spoken route, in order.');else if(currentMode()==='memory')setStatus('Watch the squares, then recall them in order.');else setStatus('Listen to the prompt, then tap the matching square on the board.');if(listening&&['pair','memory'].includes(currentMode())){disconnectMicrophone();listening=false}return}
 if(listening){setStatus('Listening. '+modeDescriptions[currentMode()]);return}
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
     if(!finalizingAnswer&&parseAnswer(partial,currentMode())===(currentMode()==='file'?target?.[0]:currentMode()==='rank'?target?.[1]:target)){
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
   if(active){startRoundTimer();setStatus(currentDirection()==='speak'?'Listening. Repeat the square spoken aloud.':'Listening on this device. '+modeDescriptions[currentMode()])}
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
function setSettingsOpen(open){document.body.classList.toggle('settings-open',open);settingsSidebar?.setAttribute('aria-hidden',String(!open));settingsOpen?.setAttribute('aria-expanded',String(open));}
settingsOpen?.addEventListener('click',()=>setSettingsOpen(true));settingsClose?.addEventListener('click',()=>setSettingsOpen(false));settingsBackdrop?.addEventListener('click',()=>setSettingsOpen(false));document.addEventListener('keydown',event=>{if(event.key==='Escape')setSettingsOpen(false)});
buildBoard();updateModeUI();
startBtn.addEventListener('click',start);
nextBtn.addEventListener('click',()=>{if(active&&!answerFeedbackActive){if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else chooseSquare()}});
modeEl?.addEventListener('change',()=>{updateModeUI();if(active){clearModeTimers();if(currentMode()==='challenge')startChallenge();else stopChallenge();if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else chooseSquare();if(['pair','memory'].includes(currentMode())&&listening){disconnectMicrophone();listening=false}else if(!['pair','memory'].includes(currentMode())&&currentDirection()==='visual'&&!listening)void startListening()}});
directionEl?.addEventListener('change',()=>{renderTargetHighlight();if(active){promptTarget();if(currentDirection()==='visual'&&!listening)void startListening();else if(currentDirection()==='speak')setStatus('Listen to the prompt, then tap the matching square on the board.')}});
voiceSelectEl?.addEventListener('change',()=>{if(active&&currentDirection()==='speak')promptTarget()});
boardEl.addEventListener('click',event=>{
  if(!active||answerFeedbackActive)return;
  const squareEl=event.target.closest('.square');if(!squareEl)return;
  const tapped=squareEl.dataset.square,mode=currentMode();
  if(mode==='pair'){
    attempts++;
    if(tapped===pairSequence[pairIndex]){
      score++;streak++;updateStats();playAnswerSound(true);
      squareEl.classList.add('answer-correct');
      pairIndex++;
      if(pairIndex===2){setStatus('Route completed!','good');window.setTimeout(()=>{if(active)showPairPrompt()},500)}
      else setStatus('Correct. Now tap the destination square.');
    }else{
      streak=0;updateStats();playAnswerSound(false);
      squareEl.classList.add('answer-wrong');
      pairIndex=0;setStatus('Not quite. Start the route again.','bad');
    }
    return;
  }
  if(mode==='memory'){
    if(memoryFlashTimer!==null||memoryFlashIndex<memorySequence.length)return;
    attempts++;
    if(tapped===memorySequence[memoryIndex]){
      score++;streak++;updateStats();playAnswerSound(true);squareEl.classList.add('memory-picked');
      memoryIndex++;
      if(memoryIndex===memorySequence.length){setStatus('Memory sequence completed!','good');window.setTimeout(()=>{if(active)beginMemory()},650)}
      else setStatus(`Correct — ${memoryIndex} of ${memorySequence.length}.`);
    }else{
      streak=0;updateStats();playAnswerSound(false);squareEl.classList.add('answer-wrong');
      setStatus('Wrong square. Watch the sequence again.','bad');
      window.setTimeout(()=>{if(active)beginMemory()},550);
    }
    return;
  }
  if(currentDirection()!=='speak')return;
  const correct=mode==='file'?tapped[0]===target[0]:mode==='rank'?tapped[1]===target[1]:tapped===target;
  attempts++;
  if(correct){score++;streak++;updateStats();if(mode==='sequence'){sequenceIndex++;playAnswerSound(true);nextSequenceItem()}else showAnswerFeedback(true,squareEl)}
  else{streak=0;updateStats();showAnswerFeedback(false,squareEl)}
});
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
  renderTargetHighlight();
  flipBtn.setAttribute('aria-label',inverted?'Flip board to white side':'Flip board to black side');
});
timerModeEl.addEventListener('change',startRoundTimer);
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&active&&audioContext?.state==='suspended')audioContext.resume().catch(()=>setStatus('Audio processing paused. Tap Start to resume.','bad'));
});
if('serviceWorker' in navigator && location.protocol!=='file:' && location.hostname!=='localhost'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
