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
const MODEL_CACHE='chess-square-model-v1';
const MODEL_FILE='vosk-model-small-en-in-0.4.tar.gz';
const MODEL_DOWNLOAD_URL='https://cdn.jsdelivr.net/gh/ccoreilly/vosk-browser@a4b0d0fe60359e5ea9800f810f6b6f6c1d2b03c6/models/'+MODEL_FILE;
const MODEL_LOCAL_URL=new URL('./models/'+MODEL_FILE,location.href);
let target=null, active=false, inverted=false, score=0, attempts=0, streak=0, model=null, recognizer=null, listening=false, recognitionStarting=false, finalizingAnswer=false, roundTimer=null, audioContext=null, mediaStream=null, audioSource=null, recognizerNode=null, muteNode=null, modelLoadPromise=null;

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
 if(listening){setStatus('Listening. Say the highlighted square.');return}
 setStatus('Starting on-device voice recognition.');
 void startListening();
}
async function cacheModel(){
 const cache=await caches.open(MODEL_CACHE);
 if(await cache.match(MODEL_LOCAL_URL))return MODEL_LOCAL_URL.href;
 setStatus('Downloading speech model (about 38 MB)...');
 const response=await fetch(MODEL_DOWNLOAD_URL);
 if(!response.ok)throw new Error('Model download failed: '+response.status);
 const total=Number(response.headers.get('content-length'))||0;
 if(!response.body)throw new Error('This browser cannot download the speech model.');
 const [cacheBody,progressBody]=response.body.tee();
 const cachePromise=cache.put(MODEL_LOCAL_URL,new Response(cacheBody,{headers:{'Content-Type':'application/gzip'}}));
 const reader=progressBody.getReader();
 let received=0,lastPercent=-1;
 while(true){
   const {done,value}=await reader.read();
   if(done)break;
   received+=value.byteLength;
   if(total){
     const percent=Math.floor(received/total*100);
     if(percent!==lastPercent){lastPercent=percent;setStatus(`Downloading speech model: ${percent}%`)}
   }else if(Math.floor(received/1048576)>lastPercent){
     lastPercent=Math.floor(received/1048576);
     setStatus(`Downloading speech model: ${lastPercent} MB`);
   }
 }
 await cachePromise;
 if(navigator.storage?.persist){
   try{await navigator.storage.persist()}catch(error){console.warn('Could not request persistent storage for the speech model.',error)}
 }
 return MODEL_LOCAL_URL.href;
}
async function ensureServiceWorkerControl(){
 if(navigator.serviceWorker?.controller)return;
 if(!navigator.serviceWorker)throw new Error('Offline model storage is not supported in this browser.');
 let readyTimeout;
 try{
   await Promise.race([
     navigator.serviceWorker.ready,
     new Promise((resolve,reject)=>{readyTimeout=window.setTimeout(()=>reject(new Error('Offline model storage is not ready. Reload the page and try again.')),10000)})
   ]);
 }finally{window.clearTimeout(readyTimeout)}
 if(navigator.serviceWorker.controller)return;
 await new Promise((resolve,reject)=>{
   const timeout=window.setTimeout(()=>reject(new Error('Offline model storage is not ready. Reload the page and try again.')),5000);
   navigator.serviceWorker.addEventListener('controllerchange',()=>{
     window.clearTimeout(timeout);
     resolve();
   },{once:true});
 });
}
async function loadRecognizer(){
 if(recognizer)return;
 if(modelLoadPromise)return modelLoadPromise;
 modelLoadPromise=(async()=>{
   const modelUrl=await cacheModel();
   await ensureServiceWorkerControl();
   setStatus('Preparing on-device speech recognition...');
   model=await Vosk.createModel(modelUrl);
   model.setLogLevel(-1);
   recognizer=new model.KaldiRecognizer(audioContext.sampleRate);
   recognizer.on('partialresult',message=>{
     if(!finalizingAnswer&&normalize(message.result.partial)===target){
       finalizingAnswer=true;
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
 try{await modelLoadPromise}catch(error){modelLoadPromise=null;throw error}
}
function connectMicrophone(){
 if(audioSource)return;
 audioSource=audioContext.createMediaStreamSource(mediaStream);
 recognizerNode=audioContext.createScriptProcessor(4096,1,1);
 muteNode=audioContext.createGain();
 muteNode.gain.value=0;
 recognizerNode.onaudioprocess=event=>{
   try{recognizer.acceptWaveform(event.inputBuffer)}catch(error){
     console.error('On-device speech recognition failed.',error);
     listening=false;recognitionStarting=false;active=false;
     if(roundTimer){clearInterval(roundTimer);roundTimer=null}
     disconnectMicrophone();
     setStatus('Speech recognition failed. Press Start to try again.','bad');
   }
 };
 audioSource.connect(recognizerNode);
 recognizerNode.connect(muteNode);
 muteNode.connect(audioContext.destination);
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
 if(muteNode){muteNode.disconnect();muteNode=null}
 if(mediaStream){
   mediaStream.getTracks().forEach(track=>{track.onended=null;track.stop()});
   mediaStream=null;
 }
}
async function startListening(){
 if(listening||recognitionStarting)return;
 recognitionStarting=true;
 try{
   if(!navigator.mediaDevices?.getUserMedia)throw new Error('Microphone access requires a supported browser and HTTPS.');
   if(!mediaStream)mediaStream=await navigator.mediaDevices.getUserMedia({video:false,audio:{echoCancellation:true,noiseSuppression:true,channelCount:1}});
   if(!audioContext)throw new Error('Audio processing is not supported in this browser.');
   await audioContext.resume();
   await loadRecognizer();
   connectMicrophone();
   listening=true;recognitionStarting=false;
   if(active){startRoundTimer();setStatus('Listening on this device. Say the highlighted square.')}
 }catch(error){
   recognitionStarting=false;listening=false;
   mediaStream?.getTracks().forEach(track=>track.stop());
   mediaStream=null;
   console.error('Could not start on-device voice recognition.',error);
   const message=error.name==='NotAllowedError'?'Allow microphone access in your browser settings.':error.name==='QuotaExceededError'||String(error.message||'').toLowerCase().includes('quota')?'Free up browser storage and press Start to download the speech model again.':String(error.message||'').startsWith('Offline model storage')?error.message:'Could not start on-device voice recognition. Check your connection and press Start to retry.';
   setStatus(message,'bad');
 }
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
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&active&&audioContext?.state==='suspended')audioContext.resume().catch(()=>setStatus('Audio processing paused. Tap Start to resume.','bad'));
});
if('serviceWorker' in navigator && location.protocol!=='file:'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
