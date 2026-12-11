const boardEl=document.getElementById('board');
const statusEl=document.getElementById('status');
const startBtn=document.getElementById('startBtn');
const micStatusEl=document.getElementById('micStatus');
const submitBtn=document.getElementById('submitBtn');
const nextBtn=document.getElementById('nextBtn');
const flipBtn=document.getElementById('flipBtn');
const timerModeEl=document.getElementById('timerMode');
const timerValueEl=document.getElementById('timerValue');
const timerUnitEl=document.getElementById('timerUnit');
const answerEl=document.getElementById('answer');
const scoreEl=document.getElementById('score');
const accuracyEl=document.getElementById('accuracy');
const streakEl=document.getElementById('streak');
const files='abcdefgh';
let target=null, active=false, inverted=false, announcing=false, announcementId=0, score=0, attempts=0, streak=0, recognition=null, listening=false, recognitionStarting=false, voiceEnabled=false, restartTimer=null, roundTimer=null;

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
function announceTarget(){
  const speaker=window.speechSynthesis;
  const Utterance=window.SpeechSynthesisUtterance;
  if(!speaker||!Utterance){micStatusEl.textContent='🔇 No audio';return}
  announcing=true;
  const currentAnnouncement=++announcementId;
  speaker.cancel();
  if(listening&&recognition){try{recognition.stop()}catch(e){}}
  const utterance=new Utterance(`${target[0].toUpperCase()} ${target[1]}`);
  utterance.lang='en-US';utterance.rate=0.9;utterance.pitch=1;
  const voices=typeof speaker.getVoices==='function'?speaker.getVoices():[];
  utterance.voice=voices.find(voice=>voice.lang.toLowerCase()==='en-us')||voices.find(voice=>voice.lang.toLowerCase().startsWith('en'))||null;
  micStatusEl.textContent='🔊 Speaking';
  micStatusEl.classList.remove('listening');
  const resumeListening=()=>{
    if(currentAnnouncement!==announcementId)return;
    announcing=false;
    startRoundTimer();
    if(active&&voiceEnabled)startListening();
  };
  utterance.onend=resumeListening;
  utterance.onerror=resumeListening;
  speaker.speak(utterance);
}
function renderTimer(seconds){
  timerValueEl.textContent=seconds?seconds:'∞';
  timerUnitEl.textContent=seconds?'s':'';
}
function startRoundTimer(){
  if(roundTimer){clearInterval(roundTimer);roundTimer=null}
  const duration=Number(timerModeEl.value);
  renderTimer(duration);
  if(!active||!duration||announcing)return;
  const deadline=Date.now()+duration*1000;
  roundTimer=setInterval(()=>{
    const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    renderTimer(remaining);
    if(remaining===0){
      clearInterval(roundTimer);roundTimer=null;
      attempts++;streak=0;updateStats();setStatus("Time's up. Next square.",'bad');chooseSquare();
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
  answerEl.value='';
  announceTarget();startRoundTimer();
}
function updateStats(){
  scoreEl.textContent=score;streakEl.textContent=streak;
  accuracyEl.textContent=attempts?Math.round(score/attempts*100)+'%':'—';
}
function checkAnswer(raw){
  if(!active||!target)return;
  const value=normalize(raw);
  if(!value){setStatus('Say or enter a square.','bad');return}
  attempts++;
  if(value===target){
    score++;streak++;updateStats();setStatus('Correct. Next square.','good');chooseSquare();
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
  active=true;score=0;attempts=0;streak=0;updateStats();chooseSquare();
  startBtn.textContent='↻';startBtn.setAttribute('aria-label','Restart training');startBtn.title='Restart training';submitBtn.disabled=false;nextBtn.disabled=false;
  setStatus('Listen, then name the highlighted square.');
  startListening();
}
function startListening(){
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){voiceEnabled=false;micStatusEl.textContent='🎙 Unsupported';setStatus('Voice recognition is not supported here. Use the text box instead.','bad');return}
  voiceEnabled=true;
  if(restartTimer){clearTimeout(restartTimer);restartTimer=null}
  if(!recognition){
    recognition=new SR();recognition.lang='en-IN';recognition.continuous=true;recognition.interimResults=false;recognition.maxAlternatives=3;
    recognition.onstart=()=>{listening=true;recognitionStarting=false;micStatusEl.textContent='🎙 Listening';micStatusEl.classList.add('listening')};
    recognition.onresult=e=>{
      for(let i=e.resultIndex;i<e.results.length;i++){
        if(e.results[i].isFinal){checkAnswer(Array.from(e.results[i]).map(r=>r.transcript).join(' '));break}
      }
    };
    recognition.onerror=e=>{
      if(e.error==='no-speech')return;
      voiceEnabled=false;
      micStatusEl.textContent='🎙 Voice off';micStatusEl.classList.remove('listening');
      setStatus(e.error==='not-allowed'||e.error==='service-not-allowed'?'Allow microphone access in your browser settings.':'Voice recognition stopped. Use the text box or restart training.','bad');
    };
    recognition.onend=()=>{
      listening=false;recognitionStarting=false;micStatusEl.classList.remove('listening');
      if(announcing){micStatusEl.textContent='🔊 Speaking';return}
      if(voiceEnabled&&active){
        micStatusEl.textContent='🎙 Reconnecting';
        restartTimer=window.setTimeout(()=>{
          restartTimer=null;
          if(!voiceEnabled||!active)return;
          recognitionStarting=true;
          try{recognition.start()}catch(e){recognitionStarting=false;voiceEnabled=false;micStatusEl.textContent='🎙 Voice off';setStatus('Could not restart voice recognition. Use the text box or restart training.','bad')}
        },250);
      }else{
        micStatusEl.textContent='🎙 Voice off';
      }
    };
  }
  if(announcing||listening||recognitionStarting)return;
  recognitionStarting=true;
  try{recognition.start()}catch(e){recognitionStarting=false;voiceEnabled=false;micStatusEl.textContent='🎙 Voice off';setStatus('Could not start the microphone. Allow access and restart training.','bad')}
}
buildBoard();
startBtn.addEventListener('click',start);
submitBtn.addEventListener('click',()=>checkAnswer(answerEl.value));
answerEl.addEventListener('keydown',e=>{if(e.key==='Enter')checkAnswer(answerEl.value)});
nextBtn.addEventListener('click',()=>{if(active){chooseSquare();setStatus('Skipped. Find the new highlighted square.')}});
flipBtn.addEventListener('click',()=>{
  inverted=!inverted;buildBoard();
  if(target)boardEl.querySelector(`[data-square="${target}"]`)?.classList.add('target-square');
  flipBtn.setAttribute('aria-label',inverted?'Flip board to white side':'Flip board to black side');
});
timerModeEl.addEventListener('change',startRoundTimer);
if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
