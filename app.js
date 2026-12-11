const boardEl=document.getElementById('board');
const statusEl=document.getElementById('status');
const startBtn=document.getElementById('startBtn');
const nextBtn=document.getElementById('nextBtn');
const flipBtn=document.getElementById('flipBtn');
const timerModeEl=document.getElementById('timerMode');
const timerValueEl=document.getElementById('timerValue');
const timerUnitEl=document.getElementById('timerUnit');
const scoreEl=document.getElementById('score');
const accuracyEl=document.getElementById('accuracy');
const streakEl=document.getElementById('streak');
const files='abcdefgh';
let target=null, active=false, inverted=false, score=0, attempts=0, streak=0, recognition=null, listening=false, recognitionStarting=false, voiceEnabled=false, restartTimer=null, roundTimer=null, audioContext=null;

function buildBoard(){
  boardEl.innerHTML='';
  const ranks=inverted?[1,2,3,4,5,6,7,8]:[8,7,6,5,4,3,2,1];
  const boardFiles=inverted?[...files].reverse():[...files];
  for(const rank of ranks){
    for(let f=0;f<8;f++){
      const file=boardFiles[f];
      const sq=document.createElement('div');
      sq.className='square '+(((rank+files.indexOf(file))%2===0)?'light':'dark');
      sq.dataset.square=file+rank;
      if(rank===(inverted?8:1)){const l=document.createElement('span');l.className='file-label';l.textContent=file;sq.appendChild(l)}
      if(file===(inverted?'h':'a')){const l=document.createElement('span');l.className='rank-label';l.textContent=rank;sq.appendChild(l)}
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
function playMoveSound(){
  if(!audioContext||audioContext.state!=='running')return;
  const time=audioContext.currentTime;
  const sampleCount=Math.floor(audioContext.sampleRate*0.07);
  const buffer=audioContext.createBuffer(1,sampleCount,audioContext.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<sampleCount;i++)samples[i]=(Math.random()*2-1)*(1-i/sampleCount)**2;
  const click=audioContext.createBufferSource();
  const filter=audioContext.createBiquadFilter();
  const volume=audioContext.createGain();
  click.buffer=buffer;filter.type='lowpass';filter.frequency.setValueAtTime(1800,time);
  volume.gain.setValueAtTime(0.0001,time);
  volume.gain.exponentialRampToValueAtTime(0.18,time+0.003);
  volume.gain.exponentialRampToValueAtTime(0.0001,time+0.065);
  click.connect(filter);filter.connect(volume);volume.connect(audioContext.destination);
  click.start(time);
}
function renderTimer(seconds){
  timerValueEl.textContent=seconds?seconds:'∞';
  timerUnitEl.textContent=seconds?'s':'';
}
function startRoundTimer(){
  if(roundTimer){clearInterval(roundTimer);roundTimer=null}
  const duration=Number(timerModeEl.value);
  renderTimer(duration);
  if(!active||!duration)return;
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
function chooseSquare(withMoveSound=false){
  let next;
  do{next=files[Math.floor(Math.random()*8)]+(Math.floor(Math.random()*8)+1)}while(next===target);
  target=next;
  document.querySelectorAll('.target-square').forEach(el=>el.classList.remove('target-square'));
  const cell=boardEl.querySelector(`[data-square="${target}"]`);
  if(cell)cell.classList.add('target-square');
  if(withMoveSound)playMoveSound();
  startRoundTimer();
}
function updateStats(){
  scoreEl.textContent=score;streakEl.textContent=streak;
  accuracyEl.textContent=attempts?Math.round(score/attempts*100)+'%':'—';
}
function checkAnswer(raw){
  if(!active||!target)return;
  const value=normalize(raw);
  if(!value){setStatus('Say the square name.','bad');return}
  attempts++;
  if(value===target){
    score++;streak++;updateStats();setStatus('Correct. Next square.','good');chooseSquare(true);
  }else{
    streak=0;updateStats();setStatus('Not quite. Try again.','bad');
  }
}
function normalize(raw){
  let s=String(raw||'').toLowerCase().trim().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ');
  const map={alpha:'a',bravo:'b',charlie:'c',delta:'d',echo:'e',foxtrot:'f',golf:'g',hotel:'h',one:'1',won:'1',two:'2',to:'2',too:'2',three:'3',tree:'3',four:'4',for:'4',five:'5',six:'6',seven:'7',eight:'8'};
  const parts=s.split(' ').filter(Boolean).map(x=>map[x]||x);
  s=parts.join('');
  const match=s.match(/[a-h][1-8]/);
  return match?match[0]:'';
}
function start(){
  enableMoveSound();
  active=true;score=0;attempts=0;streak=0;updateStats();chooseSquare();
  startBtn.textContent='↻';startBtn.setAttribute('aria-label','Restart training');startBtn.title='Restart training';nextBtn.disabled=false;
  setStatus('Listening for your answer.');
  startListening();
}
function startListening(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){voiceEnabled=false;setStatus('Voice recognition is not supported in this browser.','bad');return}
  voiceEnabled=true;
  if(restartTimer){clearTimeout(restartTimer);restartTimer=null}
  if(!recognition){
    recognition=new SR();recognition.lang='en-IN';recognition.continuous=true;recognition.interimResults=true;recognition.maxAlternatives=3;
    recognition.onstart=()=>{listening=true;recognitionStarting=false;setStatus('Listening. Say the highlighted square.')};
    recognition.onresult=e=>{
      let finalTranscript='';
      for(let i=e.resultIndex;i<e.results.length;i++){
        const result=e.results[i];
        const transcripts=Array.from(result).map(r=>r.transcript);
        const matchingTranscript=transcripts.find(transcript=>normalize(transcript)===target);
        if(matchingTranscript){checkAnswer(matchingTranscript);return}
        if(result.isFinal)finalTranscript=transcripts[0]||'';
      }
      if(finalTranscript)checkAnswer(finalTranscript);
    };
    recognition.onerror=e=>{
      if(e.error==='no-speech')return;
      voiceEnabled=false;
      setStatus(e.error==='not-allowed'||e.error==='service-not-allowed'?'Allow microphone access in your browser settings.':'Voice recognition stopped. Restart training to try again.','bad');
    };
    recognition.onend=()=>{
      listening=false;recognitionStarting=false;
      if(voiceEnabled&&active){
        setStatus('Reconnecting to microphone.');
        restartTimer=window.setTimeout(()=>{
          restartTimer=null;
          if(!voiceEnabled||!active)return;
          recognitionStarting=true;
          try{recognition.start()}catch(e){recognitionStarting=false;voiceEnabled=false;setStatus('Could not restart voice recognition. Restart training to try again.','bad')}
        },250);
      }
    };
  }
  if(listening||recognitionStarting)return;
  recognitionStarting=true;
  try{recognition.start()}catch(e){recognitionStarting=false;voiceEnabled=false;setStatus('Could not start the microphone. Allow access and restart training.','bad')}
}
buildBoard();
startBtn.addEventListener('click',start);
nextBtn.addEventListener('click',()=>{if(active){chooseSquare(true);setStatus('Skipped. Find the new highlighted square.')}});
flipBtn.addEventListener('click',()=>{
  inverted=!inverted;buildBoard();
  if(target)boardEl.querySelector(`[data-square="${target}"]`)?.classList.add('target-square');
  flipBtn.setAttribute('aria-label',inverted?'Flip board to white side':'Flip board to black side');
});
timerModeEl.addEventListener('change',startRoundTimer);
if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
