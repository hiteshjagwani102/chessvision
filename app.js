// Main-screen controls restored; guard startup against missing optional UI nodes.
const boardEl=document.getElementById('board');
const statusEl=document.getElementById('status');
const startBtn=document.getElementById('startBtn');
const stopBtn=document.getElementById('stopBtn');
const countdownOverlay=document.getElementById('countdownOverlay');
const countdownNumber=document.getElementById('countdownNumber');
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
const progressOpen=document.getElementById('progressOpen');
const progressScreen=document.getElementById('progressScreen');
const progressClose=document.getElementById('progressClose');
const progressSummary=document.getElementById('progressSummary');
const progressHistory=document.getElementById('progressHistory');
const progressTrend=document.getElementById('progressTrend');
const files='abcdefgh';
const FILE_PRONUNCIATIONS=[['a','alpha','ay','aye','hey','eh'],['b','bravo','bee','be'],['c','charlie','cee','see','sea'],['d','delta','dee'],['e','echo','ee'],['f','foxtrot','ef','eff'],['g','golf','gee'],['h','hotel','aitch']];
const RANK_PRONUNCIATIONS=[['one','won'],['two','to','too'],['three','tree'],['four','for'],['five'],['six'],['seven'],['eight','ate']];
const SQUARE_GRAMMAR=JSON.stringify([...new Set([...FILE_PRONUNCIATIONS.flatMap(fileNames=>fileNames),...RANK_PRONUNCIATIONS.flatMap(rankNames=>rankNames),...FILE_PRONUNCIATIONS.flatMap(fileNames=>RANK_PRONUNCIATIONS.flatMap((rankNames,rankIndex)=>fileNames.flatMap(fileName=>[...rankNames.map(rankName=>`${fileName} ${rankName}`),`${fileName}${rankIndex+1}`])))])]);
let target=null, active=false, paused=false, countdownTimer=null, countdownToken=0, inverted=false, showCoordinates=true, score=0, attempts=0, streak=0, model=null, recognizer=null, listening=false, recognitionStarting=false, finalizingAnswer=false, answerFeedbackActive=false, roundTimer=null, feedbackTimer=null, audioContext=null, mediaStream=null, audioSource=null, recognizerNode=null, modelLoadPromise=null;
let sessionStartedAt=0, sessionSaved=true, sessionMode='', promptStartedAt=0, responseTimes=[], pieceSelected=false, pieceDragging=false, pieceMoved=false, piecePointerX=0, piecePointerY=0, suppressPieceClick=false, moveAnnouncementTimer=null;
let sequence=[], sequenceIndex=0, pairSequence=[], pairIndex=0, memorySequence=[], memoryIndex=0, memoryFlashTimer=null, memoryFlashIndex=0, challengeTimer=null, challengeEndsAt=0, challengePausedSeconds=60, challengeSeconds=60, lastSpokenTarget='', ignoreNextFinalResult=false, pieceSource=null, pieceType=null, pieceLegalMoves=[], partialAnswerTimer=null, partialAnswerCandidate='', restartListeningAfterFeedback=false;
const modeLabels={color:'Light or dark',knight:'Knight moves',square:'Name the square',find:'Find the square',weak:'Weak squares',sequence:'Random sequences',challenge:'60-second challenge',pair:'Square-to-square',memory:'Memory challenge',piece:'Piece movement',spot:'Spot the move'};
const modeDescriptions={color:'Picture the square and say light or dark.',knight:'Say every square the knight can reach.',square:'Name the highlighted square.',find:'Tap the square that is named.',weak:'Practise the squares you miss or have not tried yet.',sequence:'Repeat each square in the sequence, in order.',challenge:'Name as many highlighted squares as you can in 60 seconds.',pair:'Tap the two squares in the spoken route, in order.',memory:'Watch the squares, then tap them in the same order. A mistake repeats the level.',piece:'See or hear the move, then make it. You can drag, tap, or say the square.',spot:'Watch a piece move, then pick the square where it landed.'};
const TAP_MODES=['pair','memory','piece','find','color','knight','spot'];
const hasVoice=()=>!!window.Capacitor?.Plugins?.NativeSpeech;
let sessionMaxStreak=0;
const SQUARES_KEY='chessvision-squares-v1';
const DAILY_KEY='chessvision-daily-v1';
const DAILY_GOAL=30;
let countedScore=0;
function writeStored(key,value){try{localStorage.setItem(key,JSON.stringify(value))}catch(error){console.warn('Could not save',key,error)}}
function recordSquare(square,correct){
 const all=readStored(SQUARES_KEY,{}),item=all[square]||{hit:0,miss:0};
 item[correct?'hit':'miss']++;all[square]=item;writeStored(SQUARES_KEY,all);
}
function weakSquare(previous){
 const all=readStored(SQUARES_KEY,{}),pool=[];
 for(const file of files)for(let rank=1;rank<=8;rank++){
  const square=file+rank,item=all[square];
  if(square!==previous)pool.push([square,item?0.3+8*item.miss/(item.hit+item.miss):2]);
 }
 let pick=Math.random()*pool.reduce((sum,entry)=>sum+entry[1],0);
 for(const [square,weight] of pool){pick-=weight;if(pick<=0)return square}
 return pool[pool.length-1][0];
}
function dayKey(date){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')}
function renderDaily(){
 const days=readStored(DAILY_KEY,{}),day=new Date(),today=days[dayKey(day)]||0;
 if(!today)day.setDate(day.getDate()-1);
 let run=0;
 while(days[dayKey(day)]){run++;day.setDate(day.getDate()-1)}
 document.getElementById('dailyFill').style.width=Math.min(100,today/DAILY_GOAL*100)+'%';
 document.getElementById('dailyText').textContent=`${today}/${DAILY_GOAL} today`+(run?` · ${run} day streak`:'');
}
function renderHeatmap(){
 const all=readStored(SQUARES_KEY,{}),grid=document.createElement('div');grid.className='heatmap';
 for(let rank=8;rank>=1;rank--)for(const file of files){
  const cell=document.createElement('div'),item=all[file+rank];cell.textContent=file+rank;
  if(item){const rate=item.hit/(item.hit+item.miss);cell.dataset.level=rate>=.85?'good':rate>=.6?'mid':'weak';cell.title=`${item.hit} right, ${item.miss} missed`}
  grid.appendChild(cell);
 }
 const note=document.createElement('p');note.className='heat-note';note.textContent='Green: 85% or better. Amber: 60–84%. Red: below 60%. Plain: not tried.';
 document.getElementById('heatmap').replaceChildren(grid,note);
}
function currentMode(){return modeEl?.value||'square'}
function currentDirection(){return directionEl?.value||'visual'}
const SETTINGS_KEY='chessvision-settings-v1';
const PROGRESS_KEY='chessvision-progress-v1';
function readStored(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}}
function saveSettings(){
 const settings={mode:currentMode(),direction:currentDirection(),timer:timerModeEl.value,voice:voiceSelectEl?.value||'',inverted,showCoordinates};
 try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(settings))}catch(error){console.warn('Could not save settings',error)}
}
function restoreSettings(){
 const saved=readStored(SETTINGS_KEY,{});
 if(saved.mode&&[...modeEl.options].some(o=>o.value===saved.mode))modeEl.value=saved.mode;else if(saved.mode==='file'||saved.mode==='rank')modeEl.value='square';
 if(saved.direction&&[...directionEl.options].some(o=>o.value===saved.direction))directionEl.value=saved.direction;
 if(saved.timer&&[...timerModeEl.options].some(o=>o.value===saved.timer))timerModeEl.value=saved.timer;
 inverted=!!saved.inverted;showCoordinates=saved.showCoordinates!==false;
 return saved;
}
const savedSettings=restoreSettings();
function readProgress(){return readStored(PROGRESS_KEY,{totalSessions:0,totalCorrect:0,totalAttempts:0,bestStreak:0,bestChallengeScore:0,totalResponseMs:0,totalResponses:0,history:[]})}
function saveProgressSession(){
 if(sessionSaved||!sessionStartedAt)return;
 sessionSaved=true;
 const progress=readProgress(),duration=Math.max(0,Math.round((Date.now()-sessionStartedAt)/1000));
 const avgResponseMs=responseTimes.length?Math.round(responseTimes.reduce((sum,value)=>sum+value,0)/responseTimes.length):0;
 const record={date:new Date().toISOString(),mode:sessionMode||currentMode(),correct:score,attempts,accuracy:attempts?Math.round(score/attempts*100):0,durationSeconds:duration,avgResponseMs};
 progress.totalSessions=(progress.totalSessions||0)+1;progress.totalCorrect=(progress.totalCorrect||0)+score;
 progress.totalAttempts=(progress.totalAttempts||0)+attempts;progress.bestStreak=Math.max(progress.bestStreak||0,sessionMaxStreak);const playedMode=sessionMode||currentMode();progress.bestStreakByMode=progress.bestStreakByMode||{};progress.bestStreakByMode[playedMode]=Math.max(progress.bestStreakByMode[playedMode]||0,sessionMaxStreak);
 progress.totalResponseMs=(progress.totalResponseMs||0)+responseTimes.reduce((sum,value)=>sum+value,0);
 progress.totalResponses=(progress.totalResponses||0)+responseTimes.length;
 if((sessionMode||currentMode())==='challenge')progress.bestChallengeScore=Math.max(progress.bestChallengeScore||0,score);
 progress.history=[record,...(progress.history||[])].slice(0,30);
 try{localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress))}catch(error){console.warn('Could not save progress',error)}
}
function renderProgress(){
 renderHeatmap();
 const p=readProgress(),accuracy=p.totalAttempts?Math.round(p.totalCorrect/p.totalAttempts*100):0;
 progressSummary.innerHTML='';
 const averageResponse=p.totalResponses?((p.totalResponseMs||0)/p.totalResponses/1000).toFixed(1)+'s':'—';
 const streakCards=Object.entries(p.bestStreakByMode||{}).filter(([,value])=>value>0).map(([key,value])=>[`${modeLabels[key]||key} streak`,value]);
 const stats=[['Sessions',p.totalSessions||0],['Correct',p.totalCorrect||0],['Accuracy',p.totalAttempts?accuracy+'%':'—'],...(streakCards.length?streakCards:[['Best streak',p.bestStreak||0]]),['Best challenge',p.bestChallengeScore||0],['Avg. response',averageResponse],['Best memory level',readStored(MEMORY_BEST_KEY,0)||'—']];
 stats.forEach(([label,value])=>{const card=document.createElement('div');card.className='progress-stat';const number=document.createElement('strong');number.textContent=value;const caption=document.createElement('small');caption.textContent=label;card.append(number,caption);progressSummary.appendChild(card)});
 progressTrend.replaceChildren();
 const now=new Date(),days=[];
 for(let offset=6;offset>=0;offset--){
  const day=new Date(now.getFullYear(),now.getMonth(),now.getDate()-offset);
  const key=day.getFullYear()+'-'+String(day.getMonth()+1).padStart(2,'0')+'-'+String(day.getDate()).padStart(2,'0');
  const records=(p.history||[]).filter(item=>{const d=new Date(item.date);return d.getFullYear()===day.getFullYear()&&d.getMonth()===day.getMonth()&&d.getDate()===day.getDate()});
  const correct=records.reduce((sum,item)=>sum+(item.correct||0),0),total=records.reduce((sum,item)=>sum+(item.attempts||0),0);
  days.push({key,label:day.toLocaleDateString(undefined,{weekday:'short'}),correct,total,accuracy:total?Math.round(correct/total*100):0});
 }
 const trendTitle=document.createElement('div');trendTitle.className='progress-trend-caption';trendTitle.textContent='Daily accuracy';progressTrend.appendChild(trendTitle);
 const bars=document.createElement('div');bars.className='progress-bars';
 days.forEach(day=>{
  const column=document.createElement('div');column.className='progress-day';
  const value=document.createElement('strong');value.textContent=day.total?day.accuracy+'%':'—';
  const track=document.createElement('div');track.className='progress-bar-track';
  const fill=document.createElement('div');fill.className='progress-bar-fill';fill.style.height=(day.total?Math.max(5,day.accuracy):0)+'%';track.appendChild(fill);
  const label=document.createElement('small');label.textContent=day.label;
  column.title=day.total?day.correct+' correct from '+day.total+' attempts':'No completed sessions';
  column.append(value,track,label);bars.appendChild(column);
 });
 progressTrend.appendChild(bars);
 progressHistory.innerHTML='';
 if(!p.history?.length){const empty=document.createElement('p');empty.className='progress-empty';empty.textContent='No completed sessions yet. Finish a practice session to see your history here.';progressHistory.appendChild(empty);return}
 p.history.forEach(item=>{
  const row=document.createElement('div');row.className='progress-row';
  const main=document.createElement('div');main.className='progress-row-main';
  const title=document.createElement('strong');title.textContent=modeLabels[item.mode]||item.mode;
  const date=document.createElement('small');date.textContent=new Date(item.date).toLocaleString();
  main.append(title,date);
  const result=document.createElement('div');result.className='progress-row-result';
  const scoreText=document.createElement('strong');scoreText.textContent=item.correct+' / '+item.attempts;
  const accuracyText=document.createElement('small');accuracyText.textContent=item.accuracy+'%';
  result.append(scoreText,accuracyText);row.append(main,result);progressHistory.appendChild(row);
 });
}
function setProgressOpen(open){if(open)renderProgress();progressScreen.hidden=!open;progressScreen.setAttribute('aria-hidden',String(!open));}

function say(text,waitForEnd=false){
 const nativeTTS=window.Capacitor?.Plugins?.NativeTTS;
 if(!nativeTTS){
   setStatus('Android text-to-speech is available in the installed Android app.','bad');
   return Promise.reject(new Error('Native Android speech is unavailable.'));
 }
 return nativeTTS.speak({text:String(text),language:'en-IN',rate:.88,waitForEnd}).catch(error=>{
   console.error('Native Android speech output failed.',error);
   setStatus('Android text-to-speech failed. Check that a system TTS engine and English voice are installed in Android settings.','bad');
   throw error;
 });
}
function stopChallenge(){if(challengeTimer){clearInterval(challengeTimer);challengeTimer=null}challengeValueEl?.classList.remove('active')}
function startChallenge(seconds=challengeSeconds){
 stopChallenge();challengePausedSeconds=seconds;challengeEndsAt=Date.now()+challengePausedSeconds*1000;renderTimer(challengePausedSeconds,true);
 challengeTimer=setInterval(()=>{
  const left=Math.max(0,Math.ceil((challengeEndsAt-Date.now())/1000));renderTimer(left,true);
  if(!left){
   stopChallenge();active=false;paused=false;saveProgressSession();
   if(roundTimer){clearInterval(roundTimer);roundTimer=null}
   disconnectMicrophone();listening=false;recognitionStarting=false;clearAnswerFeedback();
   TUNES.timeUp();renderTimer(0,true);setStatus(`Challenge complete: ${score} correct out of ${attempts}.`,'good');updateRunControls();
  }
 },100);
}
function updateModeUI(){const mode=currentMode();if(!active){if(mode==='spot')spotPlaceholders();else quizPanel.hidden=true}modeHintEl.textContent=modeDescriptions[mode];timerModeEl.disabled=mode==='challenge';if(mode==='challenge')renderTimer(challengeSeconds,true);else renderTimer(Number(timerModeEl.value)||0)}
function pieceNotation(){return ({Queen:'Q',Rook:'R',Bishop:'B',Knight:'N',King:'K',Pawn:''})[pieceType]+target}
function announceText(text){
 const overlay=document.getElementById('moveAnnouncement');
 if(!overlay)return;
 overlay.textContent=String(text).toLowerCase();
 overlay.classList.remove('is-leaving','is-visible');
 void overlay.offsetWidth;
 overlay.classList.add('is-visible');
 if(moveAnnouncementTimer)clearTimeout(moveAnnouncementTimer);
 moveAnnouncementTimer=window.setTimeout(()=>{
  overlay.classList.add('is-leaving');
  overlay.classList.remove('is-visible');
  moveAnnouncementTimer=window.setTimeout(()=>{
   overlay.classList.remove('is-leaving');
   moveAnnouncementTimer=null;
  },1200);
 },1400);
}
function announceMove(){if(currentDirection()==='visual')announceText(pieceNotation())}
const pieceSpoken=()=>`${pieceType} to ${spokenSquare(target)}`;
function pieceStatus(){
 if(!active||!target)return;
 if(currentDirection()==='speak')setStatus('Listen, then move the piece.');
 else setStatus(`${pieceType} to ${target}`,'prompt');
}
function syncPiecePanel(){
 const on=active&&!paused&&currentMode()==='piece'&&currentDirection()==='speak';
 quizPanel.hidden=!on;
 if(on){quizPanel.dataset.mode='piece';document.getElementById('quizQuestion').textContent='Listen, then move';document.getElementById('quizSub').textContent='Tap or drag the piece to the square you heard.'}
}
function glideTo(token,squareEl,duration=420){
 if(!token||!squareEl)return;
 const from=token.getBoundingClientRect();squareEl.appendChild(token);const to=token.getBoundingClientRect();
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 token.animate([{transform:`translate(${from.left-to.left}px,${from.top-to.top}px)`},{transform:'translate(0,0)'}],{duration,easing:'cubic-bezier(.3,.7,.2,1)'});
}
function answerPieceByVoice(raw){
 if(!active||paused||!target||answerFeedbackActive||currentDirection()==='speak')return;
 const cleaned=String(raw).toLowerCase().replace(/\[unk\]/g,' ').replace(/\b(knight|bishop|rook|queen|king|pawn|to|move)\b/g,' ');
 if(!cleaned.trim())return;
 const square=parseAnswer(cleaned);
 if(!square){setStatus('Say the square, for example "C three".','bad');return}
 attemptPieceMove(boardEl.querySelector(`[data-square="${square}"]`));
}
function promptTarget(){if(!target||isQuiz())return;if(currentMode()==='find'){setStatus(target,'prompt');if(currentDirection()==='speak')say(`${target[0].toUpperCase()} ${target[1]}`).catch(()=>{});return}if(currentMode()==='piece'){lastSpokenTarget=target;pieceStatus();syncPiecePanel();if(currentDirection()==='speak'&&active&&!paused)say(pieceSpoken()).catch(()=>{});return}if(currentDirection()==='speak'){lastSpokenTarget=target;const spoken=`${target[0].toUpperCase()} ${target[1]}`;if(currentMode()==='square')say(spoken).then(()=>announceText(`${target[0].toUpperCase()}${target[1]}`)).catch(()=>{});else say(spoken)}else lastSpokenTarget=''}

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
  if(typeof quiz!=='undefined')quiz?.found.forEach(square=>markSquare(square,'quiz-found'));
}
function setStatus(message,type=''){statusEl.textContent=message;statusEl.className='status '+type}
const PIECES=[{name:'Queen',glyph:'♛'},{name:'Rook',glyph:'♜'},{name:'Bishop',glyph:'♝'},{name:'Knight',glyph:'♞'},{name:'King',glyph:'♚'}];
function pieceMoves(type,from){
 const f=files.indexOf(from[0]),r=Number(from[1]),out=[];
 const add=(x,y)=>{if(x>=0&&x<8&&y>=1&&y<=8)out.push(files[x]+y)};
 if(type==='Knight'){for(const [dx,dy] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]])add(f+dx,r+dy)}
 else if(type==='King'){for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++)if(dx||dy)add(f+dx,r+dy)}
 else if(type==='Pawn'){add(f,r+1);if(r===2)add(f,r+2)}
 else {const dirs=type==='Rook'?[[1,0],[-1,0],[0,1],[0,-1]]:type==='Bishop'?[[1,1],[1,-1],[-1,1],[-1,-1]]:[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];for(const [dx,dy] of dirs)for(let n=1;n<8;n++){const x=f+dx*n,y=r+dy*n;if(x<0||x>7||y<1||y>8)break;add(x,y)}}
 return out;
}
function attemptPieceMove(squareEl){
 if(!squareEl||!active||paused||answerFeedbackActive)return;
 const tapped=squareEl.dataset.square;
 attempts++;
 if(tapped===target){
  score++;streak++;updateStats();
  const token=boardEl.querySelector('.piece-token');
  if(token)glideTo(token,squareEl,380);
  pieceSelected=false;token?.classList.remove('selected');
  boardEl.querySelectorAll('.piece-destination,.piece-drop-hover').forEach(el=>el.classList.remove('piece-destination','piece-drop-hover'));
  showAnswerFeedback(true,squareEl);
 }else{
  streak=0;updateStats();playAnswerSound(false);
  squareEl.classList.add('answer-wrong');
  setStatus(currentDirection()==='speak'?'Not that square. Listen again.':`Not that square. Try ${pieceNotation()}.`,'bad');
  window.setTimeout(()=>squareEl.classList.remove('answer-wrong'),600);
 }
}
// Chess pieces: the "Cburnett" set by Colin M.L. Burnett, used under the BSD licence (see icons/PIECES-LICENSE.txt).
const PIECE_ART={"King": "<g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M22.5 11.63V6M20 8h5\" stroke-linejoin=\"miter\"/><path d=\"M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5\" fill=\"#fff\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z\" fill=\"#fff\"/><path d=\"M11.5 30c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0m-21 3.5c5.5-3 15.5-3 21 0\"/></g>", "Queen": "<g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M8 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM24.5 7.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM41 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM16 8.5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM33 9a2 2 0 1 1-4 0 2 2 0 1 1 4 0z\"/><path d=\"M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12zM9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z\" stroke-linecap=\"butt\"/><path d=\"M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0\" fill=\"none\"/></g>", "Rook": "<g fill=\"#fff\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5\" stroke-linecap=\"butt\"/><path d=\"M34 14l-3 3H14l-3-3\"/><path d=\"M31 17v12.5H14V17\" stroke-linecap=\"butt\" stroke-linejoin=\"miter\"/><path d=\"M31 29.5l1.5 2.5h-20l1.5-2.5\"/><path d=\"M11 14h23\" fill=\"none\" stroke-linejoin=\"miter\"/></g>", "Bishop": "<g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><g fill=\"#fff\" stroke-linecap=\"butt\"><path d=\"M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2zM15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2zM25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z\"/></g><path d=\"M17.5 26h10M15 30h15m-7.5-14.5v5M20 18h5\" stroke-linejoin=\"miter\"/></g>", "Knight": "<g fill=\"none\" fill-rule=\"evenodd\" stroke=\"#000\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M 22,10 C 32.5,11 38.5,18 38,39 L 15,39 C 15,30 25,32.5 23,18\" style=\"fill:#ffffff; stroke:#000000;\"/><path d=\"M 24,18 C 24.38,20.91 18.45,25.37 16,27 C 13,29 13.18,31.34 11,31 C 9.958,30.06 12.41,27.96 11,28 C 10,28 11.19,29.23 10,30 C 9,30 5.997,31 6,26 C 6,24 12,14 12,14 C 12,14 13.89,12.1 14,10.5 C 13.27,9.506 13.5,8.5 13.5,7.5 C 14.5,6.5 16.5,10 16.5,10 L 18.5,10 C 18.5,10 19.28,8.008 21,7 C 22,7 22,10 22,10\" style=\"fill:#ffffff; stroke:#000000;\"/><path d=\"M 9.5 25.5 A 0.5 0.5 0 1 1 8.5,25.5 A 0.5 0.5 0 1 1 9.5 25.5 z\" style=\"fill:#000000; stroke:#000000;\"/><path d=\"M 15 15.5 A 0.5 1.5 0 1 1 14,15.5 A 0.5 1.5 0 1 1 15 15.5 z\" transform=\"matrix(0.866,0.5,-0.5,0.866,9.693,-5.173)\" style=\"fill:#000000; stroke:#000000;\"/></g>"};
function renderPiece(type){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 45 45');svg.setAttribute('class','staunton-piece');svg.setAttribute('aria-hidden','true');
 svg.innerHTML=PIECE_ART[type];
 return svg;
}
function startPieceChallenge(){
 boardEl.querySelectorAll('.piece-token').forEach(el=>el.remove());
 boardEl.querySelectorAll('.piece-destination,.piece-drop-hover').forEach(el=>el.classList.remove('piece-destination','piece-drop-hover'));
 pieceSelected=false;pieceDragging=false;
 const piece=PIECES[Math.floor(Math.random()*PIECES.length)];let from,moves=[];
 do{from=randomSquare();moves=pieceMoves(piece.name,from)}while(!moves.length);
 pieceType=piece.name;pieceSource=from;pieceLegalMoves=moves;target=moves[Math.floor(Math.random()*moves.length)];
 const token=document.createElement('span');token.className='piece-token';token.appendChild(renderPiece(piece.name));token.setAttribute('aria-label',piece.name);token.setAttribute('role','button');token.setAttribute('tabindex','0');token.title='Tap to select, or drag to the announced square';
 token.addEventListener('pointerdown',event=>{
  if(!active||paused||answerFeedbackActive)return;
  pieceDragging=true;pieceMoved=false;piecePointerX=event.clientX;piecePointerY=event.clientY;
  try{token.setPointerCapture(event.pointerId)}catch{}
  event.preventDefault();
 });
 token.addEventListener('pointermove',event=>{
  if(!pieceDragging)return;
  if(Math.hypot(event.clientX-piecePointerX,event.clientY-piecePointerY)>8){
   pieceMoved=true;pieceSelected=true;token.classList.add('selected');
  }
  boardEl.querySelectorAll('.piece-drop-hover').forEach(el=>el.classList.remove('piece-drop-hover'));
  const under=document.elementFromPoint(event.clientX,event.clientY)?.closest('.square');
  if(pieceMoved)under?.classList.add('piece-drop-hover');
 });
 token.addEventListener('pointerup',event=>{
  if(!pieceDragging)return;
  pieceDragging=false;
  boardEl.querySelectorAll('.piece-drop-hover').forEach(el=>el.classList.remove('piece-drop-hover'));
  if(!pieceMoved)return;
  const destination=document.elementFromPoint(event.clientX,event.clientY)?.closest('.square');
  suppressPieceClick=true;
  if(destination)attemptPieceMove(destination);
  window.setTimeout(()=>{suppressPieceClick=false},80);
 });
 token.addEventListener('pointercancel',()=>{
  pieceDragging=false;
  boardEl.querySelectorAll('.piece-drop-hover').forEach(el=>el.classList.remove('piece-drop-hover'));
 });
 boardEl.querySelector(`[data-square="${from}"]`)?.appendChild(token);
 renderTargetHighlight();announceMove();promptTarget();
}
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
const SOUND_KEY='chessvision-sound-v1';
let soundOn=true;
try{soundOn=localStorage.getItem(SOUND_KEY)!=='off'}catch{}
// Each note is [frequency in Hz, start in seconds, length in seconds].
function playNotes(notes,type='triangle',volume=.1){
  if(!soundOn||!audioContext||audioContext.state!=='running')return;
  for(const [frequency,at,length] of notes){
    const oscillator=audioContext.createOscillator(),gain=audioContext.createGain(),start=audioContext.currentTime+at;
    oscillator.type=type;oscillator.frequency.value=frequency;
    gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(volume,start+.012);
    gain.gain.exponentialRampToValueAtTime(.0001,start+length);
    oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start(start);oscillator.stop(start+length+.02);
  }
}
const run=(frequencies,step,length,delay=0)=>frequencies.map((frequency,i)=>[frequency,delay+i*step,length]);
const TUNES={
  confetti:()=>playNotes(run([523,659,784,1047],.08,.16,.2)),
  fireworks:()=>[0,.25,.5].forEach((t,i)=>playNotes(run([400+i*150,800+i*200,1600+i*200],.035,.2,t+.15),'square',.04)),
  pieceRain:()=>playNotes(run([1319,1175,1047,880,784,659,784,1047],.09,.14,.2),'sine'),
  shockwave:()=>playNotes(run([131,196,262,392],.17,.45,.1),'sawtooth',.07),
  starSpiral:()=>playNotes(run([784,880,988,1175,1319,1568,1760,2093],.07,.2,.2),'sine'),
  crown:()=>{playNotes(run([523,523,523,784],.14,.18,.2),'square',.05);playNotes(run([1047,1319,1568],0,.8,.78))},
  levelUp:()=>playNotes(run([659,831,988,1319],.1,.2,.25)),
  timeUp:()=>playNotes(run([440,330,220],.16,.22),'square',.05),
  tap:()=>playNotes([[520,0,.05]],'sine',.06)
};
function playAnswerSound(correct){
  if(correct){
    // A wooden "tock" of the piece landing, then a bright two-note chime.
    playNotes([[180,0,.06]],'sine',.18);
    playNotes([[988,.03,.12],[1319,.11,.28]],'sine',.13);
    playNotes([[1976,.11,.2],[2638,.11,.14]],'sine',.03);
  }else{
    // A soft, low double thud that is clear without being harsh.
    playNotes([[220,0,.13],[165,.13,.24]],'triangle',.2);
    playNotes([[110,.13,.24]],'sine',.14);
    if(navigator.vibrate)navigator.vibrate([90,50,120]);
  }
}
function renderTimer(seconds,force=false){
  const challenge=force||currentMode()==='challenge';
  timerValueEl.textContent=challenge?String(Math.max(0,Number(seconds)||0)):(seconds?seconds:'∞');
  timerUnitEl.textContent=challenge||seconds?'s':'';
  timerValueEl.closest('.timer-readout')?.classList.toggle('challenge-active',challenge&&active);
}
function startRoundTimer(){
  if(isQuiz()){if(quiz&&active&&!paused&&!answerFeedbackActive)startQuizTimer();else renderTimer(Number(timerModeEl.value)||0);return}
  if(roundTimer){clearInterval(roundTimer);roundTimer=null}
  if(currentMode()==='piece')return;
  if(currentMode()==='challenge'){renderTimer(Math.max(0,Math.ceil((challengeEndsAt-Date.now())/1000)),true);return}
  const duration=Number(timerModeEl.value);
  renderTimer(duration);
  if(!active||(!listening&&currentMode()!=='find')||!duration)return;
  const deadline=Date.now()+duration*1000;
  roundTimer=setInterval(()=>{
    const remaining=Math.max(0,Math.ceil((deadline-Date.now())/1000));
    renderTimer(remaining);
    if(remaining===0){
      clearInterval(roundTimer);roundTimer=null;
      attempts++;streak=0;recordSquare(target,false);TUNES.timeUp();updateStats();setStatus("Time's up. Next square.",'bad');chooseSquare(true);
    }
  },100);
}
function renderTargetHighlight(){
  document.querySelectorAll('.target-square,.target-band').forEach(el=>el.classList.remove('target-square','target-band'));
  if(!target||currentMode()==='piece'||currentDirection()==='speak'||['pair','memory','find','color','knight','spot'].includes(currentMode()))return;
  const mode=currentMode();
  if(mode==='file'||mode==='rank'){
    const selector=mode==='file'?`[data-square^="${target[0]}"]`:`[data-square$="${target[1]}"]`;
    boardEl.querySelectorAll(selector).forEach(el=>el.classList.add('target-band'));
  }else boardEl.querySelector(`[data-square="${target}"]`)?.classList.add('target-square');
}
function chooseSquare(){
  const mode=currentMode();
  let next;
  if(mode==='weak')next=weakSquare(target);
  else do{next=randomSquare()}while(next===target);
  target=next;promptStartedAt=Date.now();renderTargetHighlight();startRoundTimer();promptTarget();
}
function nextSequenceItem(){
  if(!active)return;
  if(sequenceIndex>=sequence.length){streak++;updateStats();setStatus('Sequence completed!','good');window.setTimeout(()=>{if(active)beginSequence()},450);return}
  target=sequence[sequenceIndex];
  promptStartedAt=Date.now();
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
let memoryLevel=1,memoryLocked=false;
const MEMORY_BEST_KEY='chessvision-memory-best-v1';
function clearMemoryMarks(){boardEl.querySelectorAll('.memory-flash,.memory-picked,.answer-wrong,.memory-missed').forEach(el=>{el.classList.remove('memory-flash','memory-picked','answer-wrong','memory-missed');delete el.dataset.order})}
function memoryLength(){return Math.min(12,memoryLevel+2)}
function beginMemory(){
  clearModeTimers();clearMemoryMarks();
  const length=memoryLength(),chosen=new Set();
  while(chosen.size<length)chosen.add(randomSquare());
  memorySequence=[...chosen];memoryIndex=0;memoryFlashIndex=0;memoryLocked=true;
  setStatus(`Level ${memoryLevel} · watch ${length} squares`);
  const flashNext=()=>{
    boardEl.querySelectorAll('.memory-flash').forEach(el=>{el.classList.remove('memory-flash');delete el.dataset.order});
    if(memoryFlashIndex>=memorySequence.length){
      memoryFlashTimer=null;memoryLocked=false;
      setStatus(`Level ${memoryLevel} · your turn, 0 of ${length}`);
      return;
    }
    memoryFlashTimer=setTimeout(()=>{
      const square=boardEl.querySelector(`[data-square="${memorySequence[memoryFlashIndex]}"]`);
      memoryFlashIndex++;square.dataset.order=memoryFlashIndex;square.classList.add('memory-flash');playNotes([[392*Math.pow(2,(memoryFlashIndex-1)/12*2),0,.3]],'sine');
      memoryFlashTimer=setTimeout(flashNext,600);
    },160);
  };
  memoryFlashTimer=setTimeout(flashNext,500);
}
function tapMemory(squareEl){
  if(memoryLocked||squareEl.dataset.order)return;
  const correct=squareEl.dataset.square===memorySequence[memoryIndex];
  attempts++;recordSquare(memorySequence[memoryIndex],correct);
  if(correct){
    score++;memoryIndex++;squareEl.dataset.order=memoryIndex;squareEl.classList.add('memory-picked');updateStats();playAnswerSound(true);
    if(memoryIndex<memorySequence.length){setStatus(`Level ${memoryLevel} · ${memoryIndex} of ${memorySequence.length}`);return}
    memoryLocked=true;
    if(memoryLevel>readStored(MEMORY_BEST_KEY,0))writeStored(MEMORY_BEST_KEY,memoryLevel);
    streak++;updateStats();setStatus(`Level ${memoryLevel} complete!`,'good');if(streak%5!==0)TUNES.levelUp();memoryLevel=Math.min(10,memoryLevel+1);
    memoryFlashTimer=setTimeout(beginMemory,900);
  }else{
    streak=0;memoryLocked=true;updateStats();playAnswerSound(false);squareEl.classList.add('answer-wrong');
    memorySequence.forEach((name,index)=>{const el=boardEl.querySelector(`[data-square="${name}"]`);el.dataset.order=index+1;if(index>=memoryIndex)el.classList.add('memory-missed')});
    setStatus(`Missed. The order is shown. Level ${memoryLevel} again.`,'bad');
    memoryFlashTimer=setTimeout(beginMemory,2200);
  }
}
function particle(className,content,keyframes,options){
 const el=document.createElement('div');el.className='fx '+className;el.textContent=content;el.setAttribute('aria-hidden','true');document.body.appendChild(el);
 el.animate(keyframes,{fill:'both',easing:'ease-out',...options}).onfinish=()=>el.remove();
 return el;
}
const FX_COLORS=['var(--hl)','var(--accent)','var(--light)','var(--good)'];
const between=(low,high)=>low+Math.random()*(high-low);
const move=(x,y,extra='')=>`translate(-50%,-50%) translate(${x}px,${y}px) ${extra}`;
const EFFECTS={
 confetti(){for(let i=0;i<34;i++){const x=between(-.45,.45)*innerWidth,y=between(-200,-60),spin=between(-360,360);particle('confetti','',[{transform:move(0,0)},{transform:move(x*.7,y,`rotate(${spin/2}deg)`),offset:.35},{transform:move(x,y+360,`rotate(${spin}deg)`),opacity:0}],{duration:between(900,1400)}).style.background=FX_COLORS[i%4]}},
 fireworks(){[[-90,-60,0],[100,-20,250],[0,80,500]].forEach(([cx,cy,delay],burst)=>{for(let i=0;i<18;i++){const angle=i/18*Math.PI*2,r=between(70,110);particle('spark','',[{transform:move(cx,cy),opacity:0},{opacity:1,offset:.1},{transform:move(cx+Math.cos(angle)*r,cy+Math.sin(angle)*r+30,'scale(.3)'),opacity:0}],{duration:900,delay}).style.background=FX_COLORS[(burst+i%2)%4]}})},
 pieceRain(){for(let i=0;i<24;i++){const x=between(-.48,.48)*innerWidth;const piece=particle('glyph piece','',[{transform:move(x,-innerHeight*.45),opacity:0},{opacity:1,offset:.15},{transform:move(x,innerHeight*.7,`rotate(${between(-180,180)}deg)`),opacity:.6}],{duration:between(1100,1600),delay:between(0,400)});piece.appendChild(renderPiece(Object.keys(PIECE_ART)[i%5]))}},
 shockwave(){for(let i=0;i<4;i++)particle('ring','',[{transform:move(0,0,'scale(.1)'),opacity:1},{transform:move(0,0,'scale(7)'),opacity:0}],{duration:1100,delay:i*170}).style.borderColor=FX_COLORS[i%4]},
 starSpiral(){for(let i=0;i<30;i++){const angle=i*.62,r=30+i*6;particle('glyph','★',[{transform:move(0,0,'scale(0)'),opacity:0},{transform:move(Math.cos(angle)*r,Math.sin(angle)*r,'scale(1.2) rotate(180deg)'),opacity:1,offset:.6},{transform:move(Math.cos(angle+1)*r*1.3,Math.sin(angle+1)*r*1.3,'scale(.2) rotate(360deg)'),opacity:0}],{duration:1100,delay:i*22}).style.color=FX_COLORS[i%2]}},
 crown(){
  particle('rays','',[{transform:move(0,0,'scale(.2) rotate(0deg)'),opacity:0},{opacity:.8,offset:.25},{transform:move(0,0,'scale(1.3) rotate(120deg)'),opacity:0}],{duration:1600});
  const queen=particle('crown','',[{transform:move(0,-innerHeight*.4,'scale(.5)'),opacity:0},{transform:move(0,10,'scale(1.25)'),opacity:1,offset:.35},{transform:move(0,-6,'scale(1)'),opacity:1,offset:.5},{transform:move(0,0,'scale(1)'),opacity:1,offset:.82},{transform:move(0,-30,'scale(.8)'),opacity:0}],{duration:1600});
  queen.appendChild(renderPiece('Queen'));
  EFFECTS.confetti();
 }
};
const MILESTONES={5:['confetti','5 in a row!'],10:['fireworks','10 straight!'],15:['pieceRain','15, on fire!'],20:['shockwave','20, unstoppable!'],25:['starSpiral','25, brilliant!'],30:['crown','30, grandmaster form!']};
function celebrate(message,effect='confetti'){
 if(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 document.querySelectorAll('.cheer').forEach(el=>el.remove());
 EFFECTS[effect]();
 particle('cheer',message,[{opacity:0,transform:move(0,90,'scale(.5)')},{opacity:1,transform:move(0,90,'scale(1.1)'),offset:.2},{opacity:1,transform:move(0,90),offset:.82},{opacity:0,transform:move(0,90,'scale(.9)')}],{duration:1500});
}
let countedStreak=0;
function updateStats(){
  const milestone=streak>countedStreak&&streak%5===0;
  if(milestone){const [effect,message]=MILESTONES[streak]||['crown',`${streak} in a row!`];celebrate(message,effect);TUNES[effect]()}
  countedStreak=streak;if(streak>sessionMaxStreak)sessionMaxStreak=streak;
  if(score>countedScore){const days=readStored(DAILY_KEY,{}),key=dayKey(new Date());days[key]=(days[key]||0)+score-countedScore;writeStored(DAILY_KEY,days);renderDaily();if(days[key]>=DAILY_GOAL&&days[key]-(score-countedScore)<DAILY_GOAL&&!(streak%5===0&&streak)){celebrate('Daily goal reached!');TUNES.levelUp()}}
  countedScore=score;
  scoreEl.textContent=score;streakEl.textContent=streak;
  accuracyEl.textContent=attempts?Math.round(score/attempts*100)+'%':'—';
}
function checkAnswer(raw){
  if(isQuiz()){answerQuiz(raw);return}
  if(currentMode()==='piece'){answerPieceByVoice(raw);return}
  if(!active||!target||answerFeedbackActive||currentDirection()==='speak'||['pair','memory'].includes(currentMode()))return;
  const mode=currentMode();
  if(!String(raw).replace(/\[unk\]/g,'').trim())return;
  const value=parseAnswer(raw,mode);
  if(!value){setStatus(mode==='file'?'Say a file from A to H.':mode==='rank'?'Say a number from one to eight.':'Say the square clearly, for example A one.','bad');return}
  attempts++;
  if(promptStartedAt){responseTimes.push(Math.max(0,Date.now()-promptStartedAt));promptStartedAt=0;}
  const expected=mode==='file'?target[0]:mode==='rank'?target[1]:target;
  recordSquare(target,value===expected);
  if(value===expected){
    if(mode==='sequence'){
      score++;sequenceIndex++;updateStats();playAnswerSound(true);nextSequenceItem();
      return;
    }
    score++;streak++;updateStats();showAnswerFeedback(true);
  }else{streak=0;updateStats();showAnswerFeedback(false);setStatus(`Heard ${value}. Try again.`,'bad')}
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
    if(correct){
      if(currentMode()==='sequence')beginSequence();
      else if(currentMode()==='pair')showPairPrompt();
      else if(currentMode()==='memory')beginMemory();
      else if(currentMode()==='piece')startPieceChallenge();
      else chooseSquare();
      if(restartListeningAfterFeedback&&currentDirection()==='visual'){
        restartListeningAfterFeedback=false;
        window.setTimeout(()=>{if(active&&!paused)void startListening()},180);
      }
    }
  },correct?550:600);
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
function updateRunControls(){
 startBtn.textContent=active?(paused?'Resume':'Pause'):'Start';
 startBtn.setAttribute('aria-label',active?(paused?'Resume training':'Pause training'):'Start training');
 startBtn.title=active?(paused?'Resume training':'Pause training'):'Start training';
 stopBtn.disabled=!active;nextBtn.disabled=!active||paused;
}
function playCountdownTick(final=false){
 if(!soundOn||!audioContext)return;
 if(audioContext.state==='suspended'){audioContext.resume().then(()=>playCountdownTick(final)).catch(()=>{});return;}
 if(audioContext.state!=='running')return;
 const oscillator=audioContext.createOscillator(),gain=audioContext.createGain();
 oscillator.type='sine';oscillator.frequency.value=final?880:620;
 gain.gain.setValueAtTime(.0001,audioContext.currentTime);gain.gain.exponentialRampToValueAtTime(.11,audioContext.currentTime+.012);
 gain.gain.exponentialRampToValueAtTime(.0001,audioContext.currentTime+.16);
 oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start();oscillator.stop(audioContext.currentTime+.17);
}
function runCountdown(onComplete){
 const token=++countdownToken;let value=3;countdownOverlay.hidden=false;
 const paint=()=>{countdownNumber.textContent=String(value);countdownNumber.classList.remove('countdown-pop');void countdownNumber.offsetWidth;countdownNumber.classList.add('countdown-pop');playCountdownTick(value===1)};
 paint();
 countdownTimer=setInterval(()=>{
  if(token!==countdownToken)return;
  value--;
  if(value===0){clearInterval(countdownTimer);countdownTimer=null;countdownOverlay.hidden=true;boardEl.classList.remove('game-initializing');onComplete();return}
  paint();
 },1000);
}
function beginTrainingRound(){
 if(!active||paused)return;
 clearModeTimers();
 if(currentMode()==='challenge')startChallenge();
 if(currentMode()==='piece'){startPieceChallenge();if(currentDirection()==='visual'&&hasVoice()&&!listening)void startListening();else if(currentDirection()==='speak'){disconnectMicrophone();listening=false;recognitionStarting=false}updateRunControls();return}
 if(isQuiz()){askQuiz();updateRunControls();return}
 if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else chooseSquare();
 if(currentDirection()==='speak'||TAP_MODES.includes(currentMode())){
  if(currentMode()==='pair')setStatus('Tap the two squares in the spoken route, in order.');
  else if(currentMode()==='memory'){}
  else if(currentMode()!=='find')setStatus('Listen to the prompt, then tap the matching square on the board.');
  if(listening&&['pair','memory','find'].includes(currentMode())){disconnectMicrophone();listening=false}
  updateRunControls();return;
 }
 if(listening){setStatus('Listening. '+modeDescriptions[currentMode()]);updateRunControls();return}
 setStatus('Starting offline Vosk recognition.');void startListening();updateRunControls();
}
function start(){
 if(active){if(paused)resumeTraining();else pauseTraining();return}
 clearAnswerFeedback();stopChallenge();window.Capacitor?.Plugins?.NativeTTS?.stop?.().catch?.();
 boardEl.classList.add('game-initializing');
 enableMoveSound();active=true;paused=false;score=0;attempts=0;streak=0;sessionMaxStreak=0;responseTimes=[];promptStartedAt=0;sequence=[];sequenceIndex=0;sessionStartedAt=Date.now();sessionSaved=false;memoryLevel=1;clearMemoryMarks();sessionMode=currentMode();updateStats();
 nextBtn.disabled=true;stopBtn.disabled=false;setStatus('Get ready…');runCountdown(beginTrainingRound);updateRunControls();
}
function pauseTraining(){
 if(!active||paused)return;
 paused=true;countdownToken++;stopQuiz();answerFeedbackActive=false;clearModeTimers();clearMemoryMarks();if(countdownTimer){clearInterval(countdownTimer);countdownTimer=null}
 countdownOverlay.hidden=true;if(currentMode()==='challenge'&&challengeTimer)challengePausedSeconds=Math.max(1,Math.ceil((challengeEndsAt-Date.now())/1000));stopChallenge();if(roundTimer){clearInterval(roundTimer);roundTimer=null}
 disconnectMicrophone();listening=false;recognitionStarting=false;
 window.Capacitor?.Plugins?.NativeTTS?.stop?.().catch?.();
 setStatus('Paused. Press Resume when you are ready.');updateRunControls();
}
function resumeTraining(){
 if(!active||!paused)return;
 paused=false;enableMoveSound();setStatus('Get ready…');
 runCountdown(()=>{
  if(currentMode()==='challenge')startChallenge(challengePausedSeconds);
  if(isQuiz()){askQuiz();updateRunControls();return}
  if(currentDirection()==='visual'&&!TAP_MODES.includes(currentMode()))void startListening();
  else {if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else{if(currentMode()==='find')startRoundTimer();promptTarget()}if(currentMode()==='piece'&&currentDirection()==='visual'&&hasVoice()&&!listening)void startListening();updateRunControls()}
 });updateRunControls();
}
function stopTraining(){
 boardEl.querySelectorAll('.piece-token').forEach(el=>el.remove());
 active=false;paused=false;countdownToken++;if(countdownTimer){clearInterval(countdownTimer);countdownTimer=null}
 countdownOverlay.hidden=true;stopQuiz();stopChallenge();clearModeTimers();clearMemoryMarks();clearAnswerFeedback();
 if(roundTimer){clearInterval(roundTimer);roundTimer=null}
 disconnectMicrophone();listening=false;recognitionStarting=false;
 window.Capacitor?.Plugins?.NativeTTS?.stop?.().catch?.();target=null;renderTargetHighlight();renderTimer(Number(timerModeEl.value)||0);
 saveProgressSession();setStatus('Stopped. Tap Start to begin again.');updateRunControls();
}
async function loadRecognizer(){
 if(recognizer)return;
 const plugin=window.Capacitor?.Plugins?.NativeSpeech;
 if(!plugin)throw new Error('Vosk offline speech recognition is unavailable. Install the latest Android APK.');
 recognizer=true;
 if(!window.__nativeSpeechListenersReady){
   window.__nativeSpeechListenersReady=true;
   // Ignore partial hypotheses: they can change mid-utterance and wrongly
   // score the next square after the current answer has already advanced.
   plugin.addListener('transcription',event=>{
     if(!active||paused||answerFeedbackActive||!event?.text)return;
     const confidence=Number(event.confidence);
     if(Number.isFinite(confidence)&&confidence>0&&confidence<0.62){
       setStatus('Speech unclear. Please say the square again.','bad');
       return;
     }
     checkAnswer(event.text);
   });
   plugin.addListener('status',event=>{
     if(event?.message)setStatus(event.message);
   });
   plugin.addListener('error',event=>{
     listening=false;recognitionStarting=false;active=false;
     if(roundTimer){clearInterval(roundTimer);roundTimer=null}
     setStatus(event?.message||'On-device speech recognition stopped. Press Start to retry.','bad');updateRunControls();
   });
 }
}
function disconnectMicrophone(){
 const plugin=window.Capacitor?.Plugins?.NativeSpeech;
 if(plugin)plugin.stop().catch(()=>{});
 audioSource=null;recognizerNode=null;mediaStream=null;
}
async function startListening(){
 if(listening||recognitionStarting)return;
 recognitionStarting=true;
 try{
   await loadRecognizer();
   const plugin=window.Capacitor?.Plugins?.NativeSpeech;
   await plugin.start();
   listening=true;recognitionStarting=false;
   if(!active||paused){disconnectMicrophone();listening=false;return}
   if(!isQuiz()){startRoundTimer();if(currentMode()==='piece')pieceStatus();else setStatus('Listening. Say a square.')}
 }catch(error){
   recognitionStarting=false;listening=false;active=false;
   console.error('Could not start offline Vosk speech recognition.',error);
   setStatus(error?.message||'Could not start Vosk. Please retry after the offline model has loaded.','bad');updateRunControls();
 }
}
function setupThemedSelect(select){
 if(!select||select.dataset.themedSelect==='true')return;
 select.dataset.themedSelect='true';
 const wrap=document.createElement('div');wrap.className='themed-select';
 const trigger=document.createElement('button');trigger.type='button';trigger.className='themed-select-trigger';trigger.setAttribute('aria-haspopup','listbox');trigger.setAttribute('aria-expanded','false');
 const label=document.createElement('span');trigger.append(label);
 const menu=document.createElement('div');menu.className='themed-select-menu';menu.setAttribute('role','listbox');menu.hidden=true;
 wrap.append(trigger,menu);select.parentNode.insertBefore(wrap,select);select.classList.add('native-select-source');
 const close=()=>{menu.hidden=true;trigger.setAttribute('aria-expanded','false');wrap.classList.remove('is-open')};
 const refresh=()=>{
  const selected=select.options[select.selectedIndex];label.textContent=selected?.textContent||'Select';trigger.disabled=select.disabled;menu.replaceChildren();
  Array.from(select.options).forEach(option=>{
   const item=document.createElement('button');item.type='button';item.className='themed-select-option';item.textContent=option.textContent;item.setAttribute('role','option');item.setAttribute('aria-selected',String(option.value===select.value));item.disabled=option.disabled;
   item.addEventListener('click',()=>{select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));refresh();close()});menu.appendChild(item);
  });
 };
 trigger.addEventListener('click',()=>{if(trigger.disabled)return;const opening=menu.hidden;document.querySelectorAll('.themed-select-menu').forEach(el=>{el.hidden=true;el.parentElement?.classList.remove('is-open');el.parentElement?.querySelector('.themed-select-trigger')?.setAttribute('aria-expanded','false')});menu.hidden=!opening;trigger.setAttribute('aria-expanded',String(opening));wrap.classList.toggle('is-open',opening)});
 select.addEventListener('change',refresh);
 document.addEventListener('click',event=>{if(!wrap.contains(event.target))close()});
 trigger.addEventListener('keydown',event=>{if(event.key==='Escape')close();if(event.key==='ArrowDown'||event.key==='Enter'||event.key===' '){event.preventDefault();trigger.click();menu.querySelector('.themed-select-option:not(:disabled)')?.focus()}});
 menu.addEventListener('keydown',event=>{const items=[...menu.querySelectorAll('.themed-select-option:not(:disabled)')];const index=items.indexOf(document.activeElement);if(event.key==='Escape'){close();trigger.focus()}else if(event.key==='ArrowDown'){event.preventDefault();items[Math.min(index+1,items.length-1)]?.focus()}else if(event.key==='ArrowUp'){event.preventDefault();items[Math.max(index-1,0)]?.focus()}});
 new MutationObserver(refresh).observe(select,{childList:true,subtree:true,attributes:true});
 refresh();
}
async function loadAndroidVoices(){
 const plugin=window.Capacitor?.Plugins?.NativeTTS;
 if(!plugin||!voiceSelectEl)return;
 try{
  const result=await plugin.getVoices();
  const voices=(result?.voices||[]).filter(v=>v.locale?.toLowerCase().startsWith('en'));
  voices.sort((a,b)=>{
   const score=v=>(v.locale?.toLowerCase()==='en-in'?5000:0)+(v.male?2000:0)+(v.quality||0)*10+(!v.networkRequired?3:0);
   return score(b)-score(a);
  });
  const current=savedSettings.voice||voiceSelectEl.value;
  voiceSelectEl.innerHTML='<option value="">Phone default</option>';
  const regionNames=new Intl.DisplayNames(['en'],{type:'region'});
  const count={};
  const describe=voice=>{
   const [language,region]=voice.locale.split('-');
   const place={US:'American',GB:'British',IN:'Indian',AU:'Australian',CA:'Canadian',IE:'Irish',ZA:'South African',NZ:'New Zealand',NG:'Nigerian',PH:'Philippine',SG:'Singapore'}[region]||(region?regionNames.of(region):'');
   const gender=voice.male?'Male':voice.female?'Female':'';
   const key=place+gender;count[key]=(count[key]||0)+1;
   const where=place?`${place} English`:'English';
   return `${where} · ${gender?gender+' ':''}voice ${count[key]}${voice.networkRequired?' · needs internet':''}`;
  };
  voices.forEach(voice=>{
   const option=document.createElement('option');
   option.value=voice.name;option.textContent=describe(voice);
   voiceSelectEl.appendChild(option);
  });
  const preferred=voices.find(v=>v.locale?.toLowerCase()==='en-in'&&v.male)||voices.find(v=>v.locale?.toLowerCase()==='en-in')||voices.find(v=>v.male)||voices[0];
  voiceSelectEl.value=voices.some(v=>v.name===current)?current:(preferred?.name||'');
  if(voiceSelectEl.value)await plugin.setVoice({name:voiceSelectEl.value});
  voiceSelectEl.dispatchEvent(new Event('change',{bubbles:true}));saveSettings();
 }catch(error){console.warn('Could not load Android TTS voices',error)}
}
setupThemedSelect(voiceSelectEl);
loadAndroidVoices();
function setSettingsOpen(open){document.body.classList.toggle('settings-open',open);settingsSidebar?.setAttribute('aria-hidden',String(!open));settingsOpen?.setAttribute('aria-expanded',String(open));}
settingsOpen?.addEventListener('click',()=>setSettingsOpen(true));settingsClose?.addEventListener('click',()=>setSettingsOpen(false));settingsBackdrop?.addEventListener('click',()=>setSettingsOpen(false));document.addEventListener('keydown',event=>{if(event.key==='Escape'){setSettingsOpen(false);setProgressOpen(false)}});
progressOpen?.addEventListener('click',()=>setProgressOpen(true));progressClose?.addEventListener('click',()=>setProgressOpen(false));
document.getElementById('intro')?.addEventListener('click',event=>event.currentTarget.remove());
const soundBtn=document.getElementById('soundBtn');
function renderSoundButton(){soundBtn.textContent=soundOn?'On':'Off';soundBtn.setAttribute('aria-pressed',String(soundOn))}
soundBtn.addEventListener('click',()=>{soundOn=!soundOn;try{localStorage.setItem(SOUND_KEY,soundOn?'on':'off')}catch{}renderSoundButton();enableMoveSound();window.setTimeout(TUNES.tap,60)});
renderSoundButton();
document.querySelectorAll('.header-actions button,#flipBtn,#coordinatesBtn,#stopBtn,#nextBtn').forEach(b=>b.addEventListener('click',()=>{enableMoveSound();TUNES.tap()}));
// Eyes-free quizzes: the question is read aloud, then the microphone opens.
const QUIZ_MODES=['color','knight','spot'];
const isQuiz=()=>QUIZ_MODES.includes(currentMode());
let quiz=null,quizToken=0,quizTimeout=null;
const quizPanel=document.getElementById('quizPanel'),spotOptionsEl=document.getElementById('spotOptions');
const shuffle=list=>{const out=[...list];for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out};
const squareColor=square=>(files.indexOf(square[0])+Number(square[1]))%2===0?'light':'dark';
function knightMoves(from){
 const f=files.indexOf(from[0]),r=Number(from[1]);
 return [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]].map(([x,y])=>[f+x,r+y]).filter(([x,y])=>x>=0&&x<8&&y>=1&&y<=8).map(([x,y])=>files[x]+y);
}
const spokenSquare=square=>`${square[0].toUpperCase()} ${square[1]}`;
function clearQuizMarks(){boardEl.querySelectorAll('.quiz-found,.quiz-missed,.answer-correct,.answer-wrong,.spot-option').forEach(el=>el.classList.remove('quiz-found','quiz-missed','answer-correct','answer-wrong','spot-option'))}
function markSquare(square,name){boardEl.querySelector(`[data-square="${square}"]`)?.classList.add(name)}
function stopQuiz(){quizToken++;if(quizTimeout){clearTimeout(quizTimeout);quizTimeout=null}quiz=null;clearQuizMarks();boardEl.querySelectorAll('.spot-token').forEach(el=>el.remove());if(currentMode()==='spot')spotPlaceholders();else{quizPanel.hidden=true;spotOptionsEl.replaceChildren()}}
// Spot the move: a piece moves on the board, vanishes, and you pick the move that was played.
const PIECE_LETTER={Queen:'Q',Rook:'R',Bishop:'B',Knight:'N',King:'K'};
function spotPlaceholders(){
 quizPanel.hidden=false;quizPanel.dataset.mode='spot';
 spotOptionsEl.replaceChildren();
 for(let i=0;i<4;i++){const button=document.createElement('button');button.type='button';button.disabled=true;button.textContent='·';spotOptionsEl.appendChild(button)}
}
function startSpot(){
 const steps=Math.min(3,1+Math.floor(streak/5));
 const piece=PIECES[Math.floor(Math.random()*PIECES.length)].name;
 let path=[];
 for(let tries=0;tries<80;tries++){
  path=[randomSquare()];
  while(path.length<=steps){
   const choices=pieceMoves(piece,path[path.length-1]).filter(s=>!path.includes(s));
   if(!choices.length)break;
   path.push(choices[Math.floor(Math.random()*choices.length)]);
  }
  if(path.length===steps+1)break;
 }
 const answer=path[path.length-1],previous=path[path.length-2];
 const pool=[...pieceMoves(piece,previous),...pieceMoves(piece,path[0]),...pieceMoves(piece,answer)].filter(s=>s!==answer&&s!==path[0]);
 const squares=shuffle([...new Set(pool)]).slice(0,3);
 while(squares.length<3){const s=randomSquare();if(s!==answer&&s!==path[0]&&!squares.includes(s))squares.push(s)}
 // Every option has its own square, so a spoken square always picks one option.
 // One wrong option uses a different piece that could also reach it, to keep you honest about which piece moved.
 const others=PIECES.map(p=>p.name).filter(name=>name!==piece);
 const options=shuffle([{square:answer,label:PIECE_LETTER[piece]+answer},...squares.map((square,index)=>{
  const alternative=index===0?shuffle(others).find(name=>pieceMoves(name,previous).includes(square)):null;
  return {square,label:PIECE_LETTER[alternative||piece]+square};
 })]);
 target=null;promptStartedAt=0;
 quiz={mode:'spot',square:path[0],piece,path,answer,answerLabel:PIECE_LETTER[piece]+answer,options,phase:'watch',mistakes:0,targets:[],found:new Set()};
 spotPlaceholders();renderTimer(Number(timerModeEl.value)||0);setStatus('Watch the move…');
 void playSpot();
}
function spotToken(type){const el=document.createElement('span');el.className='piece-token spot-token';el.appendChild(renderPiece(type));return el}
async function playSpot(){
 const token=quizToken,q=quiz,wait=ms=>new Promise(resolve=>window.setTimeout(resolve,ms)),gone=()=>token!==quizToken||!active||paused;
 const piece=spotToken(q.piece);
 boardEl.querySelector(`[data-square="${q.path[0]}"]`)?.appendChild(piece);
 piece.animate([{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1)'}],{duration:260,easing:'ease-out'});
 await wait(650);if(gone())return;
 for(let i=1;i<q.path.length;i++){
  glideTo(piece,boardEl.querySelector(`[data-square="${q.path[i]}"]`),560);
  playNotes([[300+i*50,0,.09]],'triangle',.07);
  await wait(i<q.path.length-1?900:760);if(gone())return;
 }
 await wait(250);if(gone())return;
 piece.animate([{opacity:1},{opacity:0}],{duration:280,fill:'forwards'});
 await wait(300);if(gone())return;
 piece.remove();
 spotOptionsEl.replaceChildren();
 q.options.forEach(({square,label})=>{
  const button=document.createElement('button');button.type='button';button.dataset.square=square;button.textContent=label;
  spotOptionsEl.appendChild(button);markSquare(square,'spot-option');
 });
 q.phase='choose';promptStartedAt=Date.now();
 setStatus(q.path.length>2?'Where did it end up?':'Which move was played?');
 startQuizTimer();
 if(hasVoice())void startListening();
}
function revealSpot(correct,chosen){
 const q=quiz;
 boardEl.querySelectorAll('.spot-token').forEach(el=>el.remove());
 boardEl.querySelectorAll('.spot-option').forEach(el=>el.classList.remove('spot-option'));
 spotOptionsEl.querySelectorAll('button').forEach(button=>{
  button.disabled=true;
  if(button.dataset.square===q.answer)button.classList.add('right');
  else if(button.dataset.square===chosen)button.classList.add('wrong');
 });
 const landing=boardEl.querySelector(`[data-square="${q.answer}"]`);
 landing?.classList.add(correct?'answer-correct':'quiz-missed');
 if(!correct&&chosen)markSquare(chosen,'answer-wrong');
 const piece=spotToken(q.piece);landing?.appendChild(piece);
 piece.animate([{opacity:0,transform:'scale(.6)'},{opacity:1,transform:'scale(1)'}],{duration:240,easing:'ease-out'});
}
const quizSpoken=()=>quiz.mode==='color'?spokenSquare(quiz.square):quiz.mode==='knight'?`Knight on ${spokenSquare(quiz.square)}`:`Where did the ${quiz.piece} land?`;
function renderQuizProgress(){
 document.getElementById('quizSub').textContent=quiz.mode==='color'?'Is it light or dark?':`Where can it go? ${quiz.found.size} of ${quiz.targets.length} found`;
}
function askQuiz(prefix=''){
 if(!active||paused)return;
 const previous=quiz?.square;stopQuiz();
 if(roundTimer){clearInterval(roundTimer);roundTimer=null}
 answerFeedbackActive=false;
 const mode=currentMode();
 if(mode==='spot'){startSpot();return}
 let square;do{square=randomSquare()}while(square===previous);
 target=square;promptStartedAt=Date.now();
 quiz={mode,square,targets:mode==='knight'?knightMoves(square):[],found:new Set(),mistakes:0};
 quizPanel.hidden=false;quizPanel.dataset.mode=mode;
 document.getElementById('quizQuestion').textContent=mode==='color'?square:`Knight on ${square}`;
 renderQuizProgress();setStatus('');renderTimer(Number(timerModeEl.value)||0);
 void speakThenListen(prefix+(mode==='color'?spokenSquare(square):`Knight on ${spokenSquare(square)}`));
}
async function speakThenListen(text){
 const token=quizToken;
 // Close the microphone while the app talks, so it never answers itself.
 disconnectMicrophone();listening=false;recognitionStarting=false;
 if(window.Capacitor?.Plugins?.NativeTTS){
  setStatus('Listen…');
  await Promise.race([say(text,true).catch(()=>{}),new Promise(resolve=>window.setTimeout(resolve,7000))]);
 }
 if(token!==quizToken||!active||paused||answerFeedbackActive)return;
 setStatus(window.Capacitor?.Plugins?.NativeSpeech?'Listening…':'Tap your answer.');
 startQuizTimer();
 if(window.Capacitor?.Plugins?.NativeSpeech)void startListening();
}
function startQuizTimer(){
 if(roundTimer){clearInterval(roundTimer);roundTimer=null}
 const perAnswer=Number(timerModeEl.value);
 if(!perAnswer||!quiz)return;
 const deadline=Date.now()+perAnswer*(quiz.mode==='knight'?quiz.targets.length-quiz.found.size:1)*1000;
 const tick=()=>{
  const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));renderTimer(left);
  if(!left){attempts++;streak=0;TUNES.timeUp();updateStats();revealQuiz("Time's up.")}
 };
 roundTimer=setInterval(tick,100);tick();
}
function finishQuiz(delay,prefix=''){
 answerFeedbackActive=true;
 if(roundTimer){clearInterval(roundTimer);roundTimer=null}
 const token=quizToken;
 quizTimeout=window.setTimeout(()=>{quizTimeout=null;if(token===quizToken){answerFeedbackActive=false;askQuiz(prefix)}},delay);
}
function revealQuiz(reason){
 if(!quiz||answerFeedbackActive)return;
 if(quiz.mode==='spot'){quizToken++;quiz.phase='done';setStatus(`${reason} It was ${quiz.answerLabel}.`,'bad');revealSpot(false,'');finishQuiz(1800);return}
 if(quiz.mode==='color'){const answer=squareColor(quiz.square);setStatus(`${reason} ${quiz.square} is ${answer}.`,'bad');markSquare(quiz.square,'quiz-missed');finishQuiz(1300,`It was ${answer}. `);return}
 const missing=quiz.targets.filter(square=>!quiz.found.has(square));
 missing.forEach(square=>markSquare(square,'quiz-missed'));
 setStatus(`${reason} Missed ${missing.join(', ')}.`,'bad');finishQuiz(2600);
}
function answerQuiz(raw){
 if(!quiz||!active||paused||answerFeedbackActive)return;
 const text=String(raw).toLowerCase().replace(/\[unk\]/g,' ').trim();
 if(!text)return;
 if(quiz.mode==='spot'){
  if(quiz.phase!=='choose')return;
  const said=parseAnswer(text);
  if(!said||!quiz.options.some(option=>option.square===said))return;
  const correct=said===quiz.answer;
  attempts++;if(promptStartedAt)responseTimes.push(Date.now()-promptStartedAt);
  recordSquare(quiz.answer,correct);
  if(correct){score++;streak++}else streak=0;
  quiz.phase='done';updateStats();playAnswerSound(correct);
  setStatus(correct?`Yes, ${quiz.answerLabel}.`:`No, it was ${quiz.answerLabel}.`,correct?'good':'bad');
  revealSpot(correct,said);finishQuiz(correct?1200:1900);
  return;
 }
 if(quiz.mode==='color'){
  const said=text.match(/\b(light|white|dark|black)\b/)?.[1];
  if(!said)return;
  const answer=squareColor(quiz.square),value=said==='light'||said==='white'?'light':'dark',correct=value===answer;
  attempts++;if(promptStartedAt)responseTimes.push(Date.now()-promptStartedAt);
  if(correct){score++;streak++}else streak=0;
  updateStats();playAnswerSound(correct);markSquare(quiz.square,correct?'answer-correct':'answer-wrong');
  setStatus(correct?`Yes, ${quiz.square} is ${answer}.`:`No, ${quiz.square} is ${answer}.`,correct?'good':'bad');
  finishQuiz(correct?900:1400,correct?'':`It was ${answer}. `);
  return;
 }
 const square=parseAnswer(text);
 if(!square||square===quiz.square||quiz.found.has(square))return;
 attempts++;
 if(quiz.targets.includes(square)){
  quiz.found.add(square);score++;updateStats();playAnswerSound(true);markSquare(square,'quiz-found');renderQuizProgress();
  if(quiz.found.size===quiz.targets.length){
   if(quiz.mistakes){setStatus(`All ${quiz.targets.length} found, but with a miss. No streak point.`);finishQuiz(1700)}
   else{streak++;updateStats();setStatus(`All ${quiz.targets.length} found!`,'good');if(streak%5!==0)TUNES.levelUp();finishQuiz(1300)}
  }
  else setStatus(`${square} is right.`,'good');
 }else{
  quiz.mistakes++;streak=0;updateStats();playAnswerSound(false);markSquare(square,'answer-wrong');
  setStatus(`The knight cannot reach ${square}.`,'bad');
  window.setTimeout(()=>boardEl.querySelector(`[data-square="${square}"]`)?.classList.remove('answer-wrong'),700);
 }
}
quizPanel.addEventListener('click',event=>{
 const button=event.target.closest('button');if(!button)return;
 if(button.dataset.color)answerQuiz(button.dataset.color);
 else if(button.dataset.square)answerQuiz(button.dataset.square);
 else if(currentMode()==='piece'){if(active&&!paused&&!answerFeedbackActive&&currentDirection()==='speak')say(pieceSpoken()).catch(()=>{})}
 else if(quiz&&quiz.mode!=='spot'&&active&&!paused&&!answerFeedbackActive)void speakThenListen(quizSpoken());
});
// Modern pickers that drive the hidden selects.
const modeSubtitles={square:'Say the highlighted square',find:'Tap the named square',color:'Eyes-free: picture it',knight:'Eyes-free: find its jumps',weak:'Practise your misses',challenge:'Beat the clock',memory:'Repeat the pattern',piece:'Move the piece there',spot:'Where did it land?'};
function setupChips(select,className){
 const box=document.createElement('div');box.className=className;box.setAttribute('role','group');
 Array.from(select.options).forEach(option=>{
  const button=document.createElement('button');button.type='button';button.dataset.value=option.value;
  const label=document.createElement('strong');label.textContent=option.textContent;button.append(label);
  if(className==='mode-tiles'){const sub=document.createElement('small');sub.textContent=modeSubtitles[option.value]||'';button.append(sub)}
  button.addEventListener('click',()=>{enableMoveSound();TUNES.tap();if(select.value===option.value)return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}))});
  box.appendChild(button);
 });
 const refresh=()=>box.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.value===select.value));b.disabled=select.disabled;const option=Array.from(select.options).find(o=>o.value===b.dataset.value),label=b.querySelector('strong');if(option&&label&&label.textContent!==option.textContent)label.textContent=option.textContent});
 select.refreshChips=refresh;
 select.classList.add('native-select-source');select.after(box);
 select.addEventListener('change',refresh);
 new MutationObserver(refresh).observe(select,{attributes:true});
 refresh();
}
function renderModeBar(){
 const seconds=Number(timerModeEl.value);
 document.getElementById('modeName').textContent=modeLabels[currentMode()]||currentMode();
 document.getElementById('modeMeta').textContent=currentMode()==='challenge'?'60s':['memory','piece'].includes(currentMode())?'':seconds?`${seconds}s each`:'No timer';
 document.getElementById('directionField').hidden=['color','knight','memory','spot'].includes(currentMode());
 const labels=currentMode()==='piece'?['See it, say it','Hear it, move it']:['I name it','I hear and repeat'];
 Array.from(directionEl.options).forEach((option,index)=>{option.textContent=labels[index]});
 directionEl.refreshChips?.();
}
setupChips(modeEl,'mode-tiles');setupChips(timerModeEl,'segmented');setupChips(directionEl,'segmented');
modeEl.addEventListener('change',renderModeBar);timerModeEl.addEventListener('change',renderModeBar);
document.getElementById('modeBar').addEventListener('click',()=>setSettingsOpen(true));
renderModeBar();
const THEME_KEY='chessvision-theme-v1';
const THEMES=[['forest','Green','#779556'],['walnut','Brown','#b58863'],['ocean','Blue','#8ca2ad'],['graphite','Gray','#8b8b8b'],['violet','Purple','#8b7fae'],['rose','Pink','#b08591']];
function applyTheme(name){
 const theme=THEMES.some(t=>t[0]===name)?name:'forest';
 document.documentElement.dataset.theme=theme;
 document.querySelector('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
 document.querySelectorAll('#themeOptions button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.theme===theme)));
}
THEMES.forEach(([id,label,color])=>{
 const button=document.createElement('button'),swatch=document.createElement('span');
 button.type='button';button.dataset.theme=id;swatch.className='theme-swatch';swatch.style.background=color;
 button.append(swatch,label);
 button.addEventListener('click',()=>{writeStored(THEME_KEY,id);applyTheme(id)});
 document.getElementById('themeOptions').appendChild(button);
});
applyTheme(readStored(THEME_KEY,'forest'));
buildBoard();updateModeUI();renderDaily();coordinatesBtn.setAttribute('aria-pressed',String(showCoordinates));coordinatesBtn.setAttribute('aria-label',showCoordinates?'Hide board coordinates':'Show board coordinates');
const MIC_ASKED_KEY='chessvision-mic-asked-v1';
async function askForMicrophone(){
 const plugin=window.Capacitor?.Plugins?.NativeSpeech;
 if(!plugin?.checkPermissions||!plugin?.requestPermissions)return;
 try{
  const current=(await plugin.checkPermissions())?.microphone;
  if(current==='granted'||readStored(MIC_ASKED_KEY,false))return;
  writeStored(MIC_ASKED_KEY,true);
  const result=(await plugin.requestPermissions())?.microphone;
  if(result!=='granted')setStatus('Microphone is off, so voice answers will not work. You can turn it on in your phone\'s app settings.','bad');
 }catch(error){console.warn('Microphone permission request failed',error)}
}
window.setTimeout(askForMicrophone,700);
startBtn.addEventListener('click',start);
stopBtn.addEventListener('click',stopTraining);
nextBtn.addEventListener('click',()=>{if(active&&!answerFeedbackActive){if(isQuiz()){revealQuiz('Skipped.');return}if(currentMode()==='sequence')beginSequence();else if(currentMode()==='pair')showPairPrompt();else if(currentMode()==='memory')beginMemory();else if(currentMode()==='piece')startPieceChallenge();else chooseSquare()}});
modeEl?.addEventListener('change',()=>{if(active)stopTraining();saveSettings();updateModeUI();score=0;attempts=0;streak=0;sessionMaxStreak=0;responseTimes=[];promptStartedAt=0;sequence=[];sequenceIndex=0;pairSequence=[];pairIndex=0;memorySequence=[];memoryIndex=0;updateStats();setStatus('New mode selected. Tap Start to begin a new game.');});
directionEl?.addEventListener('change',()=>{saveSettings();renderTargetHighlight();if(active&&!paused){if(currentMode()==='piece'){if(currentDirection()==='speak'){disconnectMicrophone();listening=false;recognitionStarting=false;promptTarget()}else{if(hasVoice()&&!listening)void startListening();pieceStatus();syncPiecePanel()}return}promptTarget();if(!TAP_MODES.includes(currentMode())&&currentDirection()==='visual'&&!listening)void startListening();else if(currentDirection()==='speak')setStatus('Listen to the prompt, then tap the matching square on the board.')}});
voiceSelectEl?.addEventListener('change',()=>{saveSettings();window.Capacitor?.Plugins?.NativeTTS?.setVoice?.({name:voiceSelectEl.value}).catch?.(error=>console.warn('Could not change TTS voice',error));if(active&&currentDirection()==='speak')promptTarget()});
boardEl.addEventListener('click',event=>{
  if(!active||paused||answerFeedbackActive)return;
  const squareEl=event.target.closest('.square');if(!squareEl)return;
  const tapped=squareEl.dataset.square,mode=currentMode();
  if(mode==='color')return;
  if(mode==='knight'||mode==='spot'){answerQuiz(tapped);return}
  if(mode==='piece'){
    if(suppressPieceClick)return;
    const token=event.target.closest('.piece-token');
    if(token){
      pieceSelected=!pieceSelected;token.classList.toggle('selected',pieceSelected);
      boardEl.querySelectorAll('.piece-destination').forEach(el=>el.classList.remove('piece-destination'));
      if(pieceSelected){pieceStatus()}
      else pieceStatus();
      return;
    }
    if(pieceSelected||tapped===target)attemptPieceMove(squareEl);
    return;
  }
  if(mode==='pair'){
    attempts++;
    if(tapped===pairSequence[pairIndex]){
      score++;updateStats();playAnswerSound(true);
      squareEl.classList.add('answer-correct');
      pairIndex++;
      if(pairIndex===2){streak++;updateStats();setStatus('Route completed!','good');window.setTimeout(()=>{if(active)showPairPrompt()},500)}
      else setStatus('Correct. Now tap the destination square.');
    }else{
      streak=0;updateStats();playAnswerSound(false);
      squareEl.classList.add('answer-wrong');
      pairIndex=0;setStatus('Not quite. Start the route again.','bad');
    }
    return;
  }
  if(mode==='memory'){tapMemory(squareEl);return}
  if(currentDirection()!=='speak'&&mode!=='find')return;
  const correct=mode==='file'?tapped[0]===target[0]:mode==='rank'?tapped[1]===target[1]:tapped===target;
  attempts++;recordSquare(target,correct);
  if(correct){score++;if(mode!=='sequence')streak++;updateStats();if(mode==='sequence'){sequenceIndex++;playAnswerSound(true);nextSequenceItem()}else showAnswerFeedback(true,squareEl)}
  else{streak=0;updateStats();showAnswerFeedback(false,squareEl)}
});
coordinatesBtn.addEventListener('click',()=>{
  showCoordinates=!showCoordinates;saveSettings();
  buildBoard();
  coordinatesBtn.setAttribute('aria-pressed',String(showCoordinates));
  coordinatesBtn.setAttribute('aria-label',showCoordinates?'Hide board coordinates':'Show board coordinates');
  coordinatesBtn.title=showCoordinates?'Hide coordinates':'Show coordinates';
  coordinatesBtn.innerHTML=showCoordinates?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.2 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
});
flipBtn.addEventListener('click',()=>{
  inverted=!inverted;saveSettings();buildBoard();
  renderTargetHighlight();
  flipBtn.setAttribute('aria-label',inverted?'Flip board to white side':'Flip board to black side');
});
timerModeEl.addEventListener('change',()=>{saveSettings();startRoundTimer()});
// Pause the game whenever the app leaves the screen (home button, app switcher, screen off).
function pauseForBackground(){if(active&&!paused)pauseTraining()}
document.addEventListener('pause',pauseForBackground);
window.addEventListener('pagehide',pauseForBackground);
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)pauseForBackground();
  if(!document.hidden&&active&&audioContext?.state==='suspended')audioContext.resume().catch(()=>setStatus('Audio processing paused. Tap Start to resume.','bad'));
});
window.addEventListener('pagehide',saveProgressSession);
if('serviceWorker' in navigator && location.protocol!=='file:' && location.hostname!=='localhost'){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{}))}
