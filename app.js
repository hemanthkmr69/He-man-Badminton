/* He-man PWA starter. All match data and media are stored in IndexedDB on this device. */
const DB_NAME = 'heman-local-v1';
const DB_VERSION = 1;
let db;
let app = { owner: { name: '', photoKey: '' }, players: [], matches: [], activeMatchId: null };
let currentView = 'home';
let draftFormat = 'doubles';
let draftScoreTarget = 21;
let draftPhotos = { A: [], B: [] };
let matchSelfPhotoKey = '';
let cameraStream = null;
let mediaRecorder = null;
let recordingStartedAt = 0;
let recordingTimer = null;
let recordingChunkKeys = [];
let recordingWrites = [];
let recordingFinalizePromise = Promise.resolve();
let recordingMime = 'video/webm';
let recordingCanvas = null;
let recordingCanvasStream = null;
let recordingAnimationFrame = null;
let activeMatch = null;
let lastDetailId = null;
let courtSelectionMode = false;
let courtDragStart = null;
let courtDraftRect = null;
const $ = id => document.getElementById(id);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtTime = s => `${String(Math.floor(s/60)).padStart(2,'0')}:${String(Math.floor(s%60)).padStart(2,'0')}`;
const formatDate = d => new Date(d).toLocaleString([], { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });

function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{
      const d=req.result;
      if(!d.objectStoreNames.contains('meta')) d.createObjectStore('meta',{keyPath:'key'});
      if(!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs',{keyPath:'id'});
    };
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
function dbGet(store,key){return new Promise((resolve,reject)=>{const r=db.transaction(store,'readonly').objectStore(store).get(key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function dbPut(store,value){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).put(value);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}
function dbDelete(store,key){return new Promise((resolve,reject)=>{const tx=db.transaction(store,'readwrite');tx.objectStore(store).delete(key);tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);});}
async function saveApp(){await dbPut('meta',{key:'app',value:app});}
async function storeBlob(key,blob){await dbPut('blobs',{id:key,blob});}
async function blobUrl(key){if(!key)return '';const item=await dbGet('blobs',key);return item?.blob?URL.createObjectURL(item.blob):'';}
function toast(msg){const el=$('toast');el.textContent=msg;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),2800);}


function ensureMatchActionStyles(){
  if($('hemanExtraStyles'))return;
  const s=document.createElement('style');s.id='hemanExtraStyles';
  s.textContent='.heman-extra-controls{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.heman-extra-controls button{min-height:44px;padding:10px 14px;border-radius:10px}.heman-landscape-btn{border:1px solid rgba(57,237,240,.55);background:rgba(57,237,240,.10);color:inherit}.heman-delete-btn{border:1px solid #d95b5b;background:rgba(217,91,91,.12);color:inherit;margin-top:12px}.heman-landscape-note{font-size:12px;opacity:.78;margin:6px 0 0}';
  document.head.appendChild(s);
}
async function requestLandscapeMode(){
  try{
    if(screen.orientation&&screen.orientation.lock){await screen.orientation.lock('landscape');toast('Landscape orientation requested. Keep the phone sideways.');}
    else toast('Rotate your iPhone sideways before recording. This browser cannot force landscape mode.');
  }catch(err){toast('Rotate your iPhone sideways before recording. Landscape lock is not supported here.');}
}
function addLandscapeControl(){
  ensureMatchActionStyles();
  const holder=document.querySelector('#view-live .camera-controls');
  if(!holder||$('landscapeRecordBtn'))return;
  const wrap=document.createElement('div');wrap.className='heman-extra-controls';
  const btn=document.createElement('button');btn.type='button';btn.id='landscapeRecordBtn';btn.className='heman-landscape-btn';btn.textContent='↻ LANDSCAPE RECORDING';btn.addEventListener('click',requestLandscapeMode);
  wrap.appendChild(btn);holder.insertAdjacentElement('afterend',wrap);
  const note=document.createElement('div');note.className='heman-landscape-note';note.textContent='For a wide match video, rotate your phone sideways before starting recording.';wrap.insertAdjacentElement('afterend',note);
}

function showView(view){
  currentView=view;
  document.body.classList.toggle('heman-live-mode',view==='live');
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===`view-${view}`));
  document.querySelectorAll('.nav-item').forEach(v=>v.classList.toggle('active',v.dataset.nav===view));
  if(view==='home') renderHome();
  if(view==='matches') renderMatches();
  if(view==='players') renderPlayers();
  if(view==='profile') renderProfile();
  if(view==='setup') renderTeamFields();
  if(view==='live') updateLiveGameLabel();
  window.scrollTo({top:0,behavior:'smooth'});
}
function photoAvatar(url, name, cls='avatar') {return `<div class="${cls}">${url?`<img src="${url}" alt="${esc(name)}"/>`:esc((name||'?').trim().slice(0,1).toUpperCase()||'?')}</div>`;}
async function renderRecorder(){
  const url=await blobUrl(app.owner.photoKey);
  $('recorderAvatar').innerHTML=url?`<img src="${url}" alt="Your profile"/>`: '?';
  $('recorderNameLabel').textContent=app.owner.name||'Your profile is not set up';
  $('recorderPhotoLabel').textContent=app.owner.photoKey?'Profile photo saved on this device':'A profile photo is required before every match.';
}
async function renderHome(){
  $('statMatches').textContent=app.matches.length;
  $('statPlayers').textContent=app.players.length;
  $('statPoints').textContent=app.matches.reduce((n,m)=>n+(m.points?.length||0),0);
  const recent=[...app.matches].sort((a,b)=>b.createdAt-a.createdAt).slice(0,3);
  $('recentMatches').innerHTML=recent.length?recent.map(m=>matchRow(m)).join(''):`<div class="empty-state compact"><span>◌</span><p>Your first match will appear here.</p></div>`;
  await renderRecorder();
}
function matchRow(m){return `<div class="match-row" data-match="${esc(m.id)}"><div class="match-icon">▣</div><div class="match-row-main"><b>${esc(m.name||'Badminton match')}</b><small>${formatDate(m.createdAt)} · ${m.mode.toUpperCase()} · ${m.status==='completed'?'COMPLETED':'IN PROGRESS'}</small></div><div class="match-score">${m.scoreA??0} : ${m.scoreB??0}</div></div>`;}
function renderMatches(){
  const items=[...app.matches].sort((a,b)=>b.createdAt-a.createdAt);
  $('allMatches').innerHTML=items.length?items.map(matchRow).join(''):`<div class="empty-state"><span>◌</span><b>No matches yet</b><p>Start your first session to build your archive.</p></div>`;
}
async function renderPlayers(){
  $('allPlayers').innerHTML=app.players.length?await Promise.all(app.players.map(async p=>{
    const url=await blobUrl(p.photoKey);
    const matches=app.matches.filter(m=>[...(m.teamA||[]),...(m.teamB||[])].some(x=>x.id===p.id)).length;
    return `<div class="match-row player-row"><div class="avatar">${url?`<img src="${url}" alt="${esc(p.name)}"/>`:esc(p.name.slice(0,1).toUpperCase())}</div><div class="match-row-main"><b>${esc(p.name)}</b><small>${matches} MATCH${matches===1?'':'ES'} · ${p.photoKey?'PHOTO SAVED':'PHOTO NEEDED'}</small></div><label class="photo-mini">${p.photoKey?'UPDATE PHOTO':'ADD PHOTO'}<input type="file" accept="image/*" capture="user" data-player-photo="${esc(p.id)}"></label></div>`;
  })).then(x=>x.join('')):`<div class="empty-state"><span>◉</span><b>No player profiles yet</b><p>Add players when setting up a match.</p></div>`;
}
async function renderProfile(){
  $('ownerName').value=app.owner.name||'';
  const url=await blobUrl(app.owner.photoKey);
  $('profileEditorAvatar').innerHTML=url?`<img src="${url}" alt="Your photo"/>`:'?';
  await renderRecorder();
}
function beginSetup(){
  matchSelfPhotoKey='';
  if($('matchSelfPhotoInput'))$('matchSelfPhotoInput').value='';
  if($('matchCheckinAvatar'))$('matchCheckinAvatar').textContent='＋';
  if($('matchPhotoLabel'))$('matchPhotoLabel').textContent='Take a fresh selfie or choose a photo for this match.';
  $('setupError').textContent='';
  showView('setup');
}
function renderTeamFields(){
  const count=draftFormat==='doubles'?2:1;
  for(const team of ['A','B']){
    const holder=$(`team${team}Fields`);
    holder.innerHTML=Array.from({length:count},(_,i)=>{
      const key=`${team}${i}`;
      return `<div class="player-field"><div class="player-field-top"><div class="avatar">${team}${i+1}</div><input type="text" id="name${key}" placeholder="${team==='A'?'Team A':'Team B'} player ${i+1} name" maxlength="60" aria-label="Team ${team} player ${i+1} name"/><label class="photo-mini">＋ PHOTO<input type="file" accept="image/*" capture="user" id="photo${key}" /></label></div></div>`;
    }).join('');
  }
}
function readDraft(){
  const count=draftFormat==='doubles'?2:1;const teams={A:[],B:[]};
  for(const team of ['A','B']) for(let i=0;i<count;i++){
    const input=$(`name${team}${i}`);const name=input?.value.trim()||'';
    if(name){teams[team].push({name,photoKey:draftPhotos[team][i]||''});}else teams[team].push({name:'',photoKey:draftPhotos[team][i]||''});
  }
  return teams;
}
function ensurePlayerProfile(name,photoKey){
  const normalized=name.trim().toLocaleLowerCase();
  let p=app.players.find(x=>x.name.trim().toLocaleLowerCase()===normalized);
  if(!p){p={id:uid(),name:name.trim(),photoKey:photoKey||'',createdAt:Date.now()};app.players.push(p);}else if(photoKey&&!p.photoKey){p.photoKey=photoKey;}
  return {id:p.id,name:p.name,photoKey:p.photoKey};
}
async function createMatch(){
  $('setupError').textContent='';
  if(!app.owner.name.trim()||!app.owner.photoKey){$('setupError').textContent='Set up your name and permanent profile photo first.';showView('profile');return;}
  if(!matchSelfPhotoKey){$('setupError').textContent='Take or choose your required match-day photo before continuing.';return;}
  const teams=readDraft();
  if([...teams.A,...teams.B].some(x=>!x.name)){$('setupError').textContent='Enter the name of every player on Team A and Team B.';return;}
  const teamA=teams.A.map(p=>ensurePlayerProfile(p.name,p.photoKey));
  const teamB=teams.B.map(p=>ensurePlayerProfile(p.name,p.photoKey));
  const now=Date.now();
  const m={id:uid(),name:$('matchLabel').value.trim()||`${teamA.map(p=>p.name).join(' & ')} vs ${teamB.map(p=>p.name).join(' & ')}`,createdAt:now,mode:draftFormat,teamA,teamB,scoreA:0,scoreB:0,gameTarget:draftScoreTarget,gamesA:0,gamesB:0,gameNumber:1,gameScores:[],points:[],highlights:[],status:'in-progress',recorderCheckinPhotoKey:matchSelfPhotoKey,videoChunks:[],videoMime:'',quality:'',camera:{},courtRegion:{x:0,y:0,width:1,height:1,mode:'single-court-full-view',selectedAt:now},finishedAt:null};
  app.matches.push(m);app.activeMatchId=m.id;activeMatch=m;
  await saveApp();$('liveMatchName').textContent=m.name;$('liveTeamA').textContent=teamA.map(x=>x.name).join(' / ');$('liveTeamB').textContent=teamB.map(x=>x.name).join(' / ');$('scoreA').textContent='0';$('scoreB').textContent='0';updateLiveGameLabel();
  $('cameraPlaceholder').style.display='flex';$('cameraWrap')?.classList.remove('active','selecting-court');$('cameraPreview').srcObject=null;courtSelectionMode=false;courtDragStart=null;courtDraftRect=null;drawCourtRegion();updateCourtSelectionUI();$('recordBadge').textContent='● READY';$('recordBadge').classList.remove('recording');$('qualityStatus').textContent='Not connected';$('cameraModeLabel').textContent='CAMERA NOT STARTED';$('recordBtn').disabled=false;$('stopRecordBtn').disabled=true;
  recordingChunkKeys=[];addLandscapeControl();showView('live');
}
function drawCourtRegion(){
  const canvas=$('courtSelectionCanvas');const wrap=$('cameraWrap');if(!canvas||!wrap)return;
  const rect=wrap.getBoundingClientRect();if(!rect.width||!rect.height)return;
  const dpr=window.devicePixelRatio||1;const width=rect.width,height=rect.height;
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  const region=courtDraftRect||activeMatch?.courtRegion;if(!region)return;
  const isFull=region.mode==='single-court-full-view'||(region.x===0&&region.y===0&&region.width===1&&region.height===1);
  const x=region.x*width,y=region.y*height,w=region.width*width,h=region.height*height;
  if(!isFull){ctx.fillStyle='rgba(34,220,232,.12)';ctx.fillRect(x,y,w,h);ctx.strokeStyle='#39edf0';ctx.lineWidth=2;ctx.setLineDash([8,5]);ctx.strokeRect(x,y,w,h);ctx.setLineDash([]);}
  ctx.fillStyle='#39edf0';ctx.font='700 10px ui-monospace,monospace';ctx.fillText(isFull?'HE-MAN · SINGLE COURT FULL VIEW':'HE-MAN · TARGET COURT AREA',Math.max(6,x+6),Math.max(16,y+16));
}
function updateCourtSelectionUI(){
  const btn=$('toggleCourtSelectBtn'),clear=$('clearCourtBtn'),status=$('courtSelectStatus');if(!btn)return;
  const selected=!!activeMatch?.courtRegion;
  const full=activeMatch?.courtRegion?.mode==='single-court-full-view';
  btn.textContent=courtSelectionMode?'✓  DRAW AROUND COURT':(selected?'▧  REFINE COURT AREA':'▧  MARK COURT AREA');
  $('cameraWrap')?.classList.toggle('selecting-court',courtSelectionMode);
  clear.disabled=!selected;
  status.textContent=courtSelectionMode?'Drag around the court to exclude spectators or background activity.':(full?'Single-court mode · full camera view selected.':(selected?'Custom court area selected.':'No court area selected.'));
}
function courtPointerPoint(event){
  const r=$('cameraWrap').getBoundingClientRect();
  return {x:Math.min(1,Math.max(0,(event.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(event.clientY-r.top)/r.height))};
}
function wireCourtSelector(){
  const canvas=$('courtSelectionCanvas');if(!canvas)return;
  $('toggleCourtSelectBtn').onclick=()=>{
    if(!cameraStream){toast('Enable the camera before marking the target court.');return;}
    courtSelectionMode=!courtSelectionMode;courtDragStart=null;courtDraftRect=null;updateCourtSelectionUI();drawCourtRegion();
    if(courtSelectionMode)toast('Drag a box around the court you want He-man to analyse.');
  };
  $('clearCourtBtn').onclick=async()=>{if(!activeMatch)return;activeMatch.courtRegion=null;courtDraftRect=null;await saveApp();updateCourtSelectionUI();drawCourtRegion();toast('Court area cleared.');};
  $('useFullFrameBtn').onclick=async()=>{if(!activeMatch)return;activeMatch.courtRegion={x:0,y:0,width:1,height:1,mode:'single-court-full-view',selectedAt:Date.now()};courtDraftRect=null;courtSelectionMode=false;await saveApp();updateCourtSelectionUI();drawCourtRegion();toast('Single-court full view selected.');};
  canvas.addEventListener('pointerdown',e=>{
    if(!courtSelectionMode)return;e.preventDefault();canvas.setPointerCapture?.(e.pointerId);courtDragStart=courtPointerPoint(e);courtDraftRect={x:courtDragStart.x,y:courtDragStart.y,width:0,height:0};drawCourtRegion();
  });
  canvas.addEventListener('pointermove',e=>{
    if(!courtSelectionMode||!courtDragStart)return;e.preventDefault();const p=courtPointerPoint(e);const x=Math.min(p.x,courtDragStart.x),y=Math.min(p.y,courtDragStart.y);courtDraftRect={x,y,width:Math.abs(p.x-courtDragStart.x),height:Math.abs(p.y-courtDragStart.y)};drawCourtRegion();
  });
  const finish=async e=>{
    if(!courtSelectionMode||!courtDragStart)return;const p=courtPointerPoint(e);const x=Math.min(p.x,courtDragStart.x),y=Math.min(p.y,courtDragStart.y);const width=Math.abs(p.x-courtDragStart.x),height=Math.abs(p.y-courtDragStart.y);courtDragStart=null;
    if(width<0.06||height<0.06){courtDraftRect=null;drawCourtRegion();toast('Court box is too small. Draw around the full court.');return;}
    activeMatch.courtRegion={x,y,width,height,selectedAt:Date.now()};courtDraftRect=null;courtSelectionMode=false;await saveApp();updateCourtSelectionUI();drawCourtRegion();toast('Target court saved for future AI analysis.');
  };
  canvas.addEventListener('pointerup',finish);canvas.addEventListener('pointercancel',finish);
  window.addEventListener('resize',drawCourtRegion);
}

async function requestCamera(){
  if(!navigator.mediaDevices?.getUserMedia){toast('Camera access requires HTTPS and a supported browser.');return false;}
  if(cameraStream) return true;
  // Default recording preference: request 4K/60 first, then fall back only
  // when the device/browser cannot provide that capture mode.
  const modes=[
    {label:'4K · 60 FPS (DEFAULT)',w:3840,h:2160,bitrate:25000000},
    {label:'1080P · 60 FPS (FALLBACK)',w:1920,h:1080,bitrate:12000000},
    {label:'720P · 60 FPS (FALLBACK)',w:1280,h:720,bitrate:8000000}
  ];
  let lastError;
  for(const mode of modes){
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{min:mode.w,ideal:mode.w},height:{min:mode.h,ideal:mode.h},frameRate:{min:60,ideal:60}}});
      const track=stream.getVideoTracks()[0];const settings=track.getSettings();
      if(settings.frameRate && settings.frameRate<59){stream.getTracks().forEach(t=>t.stop());lastError=new Error(`This camera returned ${settings.frameRate} FPS, not 60 FPS.`);continue;}
      if(settings.width && settings.width<mode.w*0.9){stream.getTracks().forEach(t=>t.stop());lastError=new Error(`This camera did not meet the ${mode.w} px width request.`);continue;}
      cameraStream=stream;$('cameraPreview').srcObject=stream;$('cameraPreview').play().catch(()=>{});$('cameraPlaceholder').style.display='none';$('cameraWrap')?.classList.add('active');drawCourtRegion();
      const w=settings.width||mode.w,h=settings.height||mode.h,fpsLabel=Number.isFinite(settings.frameRate)?`${Math.round(settings.frameRate)} FPS`:'60 FPS REQUESTED';
      $('qualityStatus').textContent=`${w}×${h} · ${fpsLabel} · ${w>=3840?'4K DEFAULT':'FALLBACK'}`;$('cameraModeLabel').textContent=`${w>=3840?'4K':w>=1920?'1080P':'720P'} · ${fpsLabel}`;
      activeMatch.quality=`${w}x${h} @ ${fpsLabel}`;activeMatch.camera={width:w,height:h,fps:Number.isFinite(settings.frameRate)?Math.round(settings.frameRate):null};await saveApp();
      toast(`Camera connected: ${w}×${h} · ${fpsLabel}`);return true;
    }catch(err){lastError=err;}
  }
  toast(lastError?.name==='NotAllowedError'?'Allow camera access in your browser settings.':`Could not start 60 FPS capture: ${lastError?.message||'camera unavailable'}`);
  return false;
}
function chooseMime(){
  const types=['video/mp4;codecs=h264','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
  return types.find(t=>window.MediaRecorder?.isTypeSupported?.(t))||'';
}

function stopRecordingCompositor(){
  if(recordingAnimationFrame)cancelAnimationFrame(recordingAnimationFrame);
  recordingAnimationFrame=null;
  if(recordingCanvasStream){recordingCanvasStream.getTracks().forEach(t=>t.stop());recordingCanvasStream=null;}
  recordingCanvas=null;
}
function makeRecordingStream(){
  const video=$('cameraPreview');
  if(!video.videoWidth||!video.videoHeight||!HTMLCanvasElement.prototype.captureStream)return null;
  recordingCanvas=document.createElement('canvas');
  recordingCanvas.width=video.videoWidth;
  recordingCanvas.height=video.videoHeight;
  const ctx=recordingCanvas.getContext('2d',{alpha:false});
  const draw=()=>{
    if(!recordingCanvas||!ctx)return;
    const w=recordingCanvas.width,h=recordingCanvas.height;
    ctx.drawImage(video,0,0,w,h);
    const scale=w/1280;
    const pad=Math.max(14,Math.round(22*scale));
    const boxW=Math.min(w-pad*2,Math.round(610*scale));
    const boxH=Math.round(104*scale);
    const x=(w-boxW)/2,y=pad;
    ctx.fillStyle='rgba(5,10,20,0.78)';
    ctx.beginPath();
    const radius=Math.round(14*scale);
    if(ctx.roundRect)ctx.roundRect(x,y,boxW,boxH,radius);else ctx.rect(x,y,boxW,boxH);
    ctx.fill();
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=`700 ${Math.round(19*scale)}px Arial`;
    ctx.fillStyle='#39edf0';ctx.fillText('TEAM A',x+boxW*.25,y+boxH*.25);
    ctx.fillStyle='#ffad65';ctx.fillText('TEAM B',x+boxW*.75,y+boxH*.25);
    ctx.font=`700 ${Math.round(36*scale)}px Arial`;
    ctx.fillStyle='#ffffff';
    ctx.fillText(String(activeMatch?.scoreA??0),x+boxW*.25,y+boxH*.68);
    ctx.fillText(String(activeMatch?.scoreB??0),x+boxW*.75,y+boxH*.68);
    ctx.strokeStyle='rgba(255,255,255,.35)';ctx.lineWidth=Math.max(1,scale);
    ctx.beginPath();ctx.moveTo(x+boxW/2,y+boxH*.15);ctx.lineTo(x+boxW/2,y+boxH*.85);ctx.stroke();
    recordingAnimationFrame=requestAnimationFrame(draw);
  };
  draw();
  recordingCanvasStream=recordingCanvas.captureStream(60);
  return recordingCanvasStream;
}

async function startRecording(){
  if(!cameraStream){const ok=await requestCamera();if(!ok)return;}
  if(!window.MediaRecorder){toast('This browser does not support local video recording.');return;}
  try{
    const chosenMime=chooseMime();
    const recorderOptions={videoBitsPerSecond:activeMatch.camera?.width>=3840?25000000:12000000};
    if(chosenMime)recorderOptions.mimeType=chosenMime;
    const composedStream=makeRecordingStream();
    const sourceStream=composedStream||cameraStream;
    if(!composedStream)toast('Recording camera video. This browser cannot burn the live score into the video.');
    const recorder=new MediaRecorder(sourceStream,recorderOptions);
    recordingMime=recorder.mimeType||chosenMime||'video/webm';
    mediaRecorder=recorder;recordingChunkKeys=[];
    recorder.ondataavailable=e=>{if(e.data&&e.data.size){const key=`video:${activeMatch.id}:${recordingChunkKeys.length}`;recordingChunkKeys.push(key);const write=storeBlob(key,e.data).catch(err=>{console.error(err);toast('Storage is full. Stop and export this match video.');});recordingWrites.push(write);}};
    recorder.onerror=e=>{console.error(e);toast('Recording error.');};
    recorder.onstop=()=>{recordingFinalizePromise=finalizeRecording();};
    recordingWrites=[];recorder.start(5000);recordingStartedAt=Date.now();
    $('recordBtn').disabled=true;$('stopRecordBtn').disabled=false;$('recordBadge').textContent='● RECORDING';$('recordBadge').classList.add('recording');$('cameraModeLabel').textContent='RECORDING';
    recordingTimer=setInterval(()=>{$('recTimer').textContent=fmtTime((Date.now()-recordingStartedAt)/1000);},500);
    toast('Recording started.');
  }catch(err){toast(`Could not record: ${err.message}`);}
}
async function finalizeRecording(){
  await Promise.all(recordingWrites);
  clearInterval(recordingTimer);recordingTimer=null;
  if(!activeMatch)return;
  activeMatch.videoChunks=[...recordingChunkKeys];activeMatch.videoMime=recordingMime;activeMatch.recordedAt=Date.now();activeMatch.recordedDurationSeconds=Math.max(1,Math.floor((Date.now()-recordingStartedAt)/1000));
  await saveApp();
  $('recordBtn').disabled=false;$('stopRecordBtn').disabled=true;$('recordBadge').textContent='● SAVED LOCALLY';$('recordBadge').classList.remove('recording');$('cameraModeLabel').textContent='RECORDING SAVED';
  stopRecordingCompositor();
  if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}
  toast('Match video with score saved on this device. Open the match and choose SHARE VIDEO to save or share it.');
}
function stopRecording(){if(mediaRecorder&&mediaRecorder.state!=='inactive'){mediaRecorder.stop();mediaRecorder=null;}else{stopRecordingCompositor();if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}}}
async function updateLiveGameLabel(){
  let label=$('liveGameLabel');
  if(!label){
    label=document.createElement('div');label.id='liveGameLabel';
    label.style.cssText='text-align:center;color:#91a0b8;font:10px ui-monospace,monospace;margin:7px 0';
    document.querySelector('#view-live .scoreboard')?.insertAdjacentElement('afterend',label);
  }
  if(activeMatch)label.textContent=`GAME ${activeMatch.gameNumber||1} · FIRST TO ${activeMatch.gameTarget||21} · GAMES ${activeMatch.gamesA||0} – ${activeMatch.gamesB||0}`;
}
async function addPoint(team){
  const m=activeMatch;if(!m||m.status!=='in-progress')return;
  if(team==='A')m.scoreA++;else m.scoreB++;
  m.points.push({id:uid(),team,at:mediaRecorder&&mediaRecorder.state==='recording'?Math.floor((Date.now()-recordingStartedAt)/1000):null,createdAt:Date.now(),game:m.gameNumber||1});
  const target=m.gameTarget||21;
  const gameWon=(m.scoreA>=target||m.scoreB>=target)&&Math.abs(m.scoreA-m.scoreB)>=2||m.scoreA===30||m.scoreB===30;
  if(gameWon){
    const winner=m.scoreA>m.scoreB?'A':'B';
    if(winner==='A')m.gamesA=(m.gamesA||0)+1;else m.gamesB=(m.gamesB||0)+1;
    m.gameScores=m.gameScores||[];m.gameScores.push({game:m.gameNumber||1,a:m.scoreA,b:m.scoreB,winner});
    if(m.gamesA>=2||m.gamesB>=2){
      m.status='match-point-complete';
      toast(`Team ${winner} wins the match!`);
    }else{
      m.gameNumber=(m.gameNumber||1)+1;m.scoreA=0;m.scoreB=0;
      toast(`Team ${winner} wins the game. Next game starting.`);
    }
  }
  $('scoreA').textContent=m.scoreA;$('scoreB').textContent=m.scoreB;
  await updateLiveGameLabel();await saveApp();
  if(!gameWon)toast(`Point added to Team ${team}.`);
}
async function markMoment(type){
  if(!activeMatch)return;
  let seconds=null;
  if(recordingStartedAt&&mediaRecorder?.state==='recording')seconds=Math.floor((Date.now()-recordingStartedAt)/1000);
  activeMatch.highlights.push({id:uid(),type,seconds,createdAt:Date.now()});await saveApp();toast(`${type==='best-rally'?'Best rally':'Moment'} marker saved.`);
}
async function finishMatch(){
  if(!activeMatch)return;
  if(mediaRecorder&&mediaRecorder.state!=='inactive'){
    const rec=mediaRecorder;mediaRecorder=null;
    const stopped=new Promise(resolve=>rec.addEventListener('stop',resolve,{once:true}));
    rec.stop();await stopped;await recordingFinalizePromise;
  }else{
    await recordingFinalizePromise;
    stopRecordingCompositor();
    if(cameraStream){cameraStream.getTracks().forEach(t=>t.stop());cameraStream=null;}
  }
  activeMatch.status='completed';activeMatch.finishedAt=Date.now();await saveApp();
  const missing=[...activeMatch.teamA,...activeMatch.teamB].filter(p=>!app.players.find(x=>x.id===p.id)?.photoKey).length;
  const done=activeMatch;activeMatch=null;app.activeMatchId=null;await saveApp();
  toast(missing?`${missing} player photo(s) can be added in Players.`:'Match saved to your local history.');
  await openMatchDetail(done.id);
  if(done.videoChunks?.length){
    generateHighlightVideo(done.id).catch(err=>{
      console.error('Highlight generation failed:',err);
      toast('Could not create highlights automatically. You can try again from the match page.');
    });
  }
}
async function getVideoBlob(m){
  const chunks=[];
  for(const key of (m.videoChunks||[])){const row=await dbGet('blobs',key);if(row?.blob)chunks.push(row.blob);}
  return chunks.length?new Blob(chunks,{type:m.videoMime||chunks[0].type||'video/webm'}):null;
}

function buildHighlightSegments(m){
  const duration=Math.max(1,Number(m.recordedDurationSeconds)||0);
  const candidates=[];
  (m.highlights||[]).forEach(h=>{
    if(Number.isFinite(h.seconds))candidates.push({at:h.seconds,priority:h.type==='best-rally'?3:2,label:h.type==='best-rally'?'Best rally':'Marked moment'});
  });
  (m.points||[]).forEach(p=>{
    if(Number.isFinite(p.at))candidates.push({at:p.at,priority:1,label:`Team ${p.team} point`});
  });
  candidates.sort((a,b)=>b.priority-a.priority||a.at-b.at);
  const chosen=[];
  for(const item of candidates){
    if(item.at<0||item.at>duration)continue;
    if(chosen.some(x=>Math.abs(x.at-item.at)<9))continue;
    const start=Math.max(0,Math.min(duration-12,item.at-(item.priority===3?5:9)));
    const end=Math.min(duration,start+12);
    if(end-start<3)continue;
    chosen.push({...item,start,end});
    if(chosen.length>=10)break;
  }
  return chosen.sort((a,b)=>a.start-b.start);
}
function waitForVideoEvent(video,eventName,timeoutMs=12000){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{cleanup();reject(new Error(`Video ${eventName} timed out`));},timeoutMs);
    const ok=()=>{cleanup();resolve();};
    const bad=()=>{cleanup();reject(new Error('Could not read the recorded match video.'));};
    function cleanup(){clearTimeout(timer);video.removeEventListener(eventName,ok);video.removeEventListener('error',bad);}
    video.addEventListener(eventName,ok,{once:true});video.addEventListener('error',bad,{once:true});
  });
}
async function generateHighlightVideo(id){
  const m=app.matches.find(x=>x.id===id);if(!m)return;
  if(m.highlightVideoKey){toast('Highlights are already saved for this match.');return;}
  const segments=buildHighlightSegments(m);
  const status=$('highlightStatus');
  const createBtn=$('createHighlightsBtn');
  if(!segments.length){
    if(status)status.textContent='No timed rally or point markers are available. Mark best rallies during the match to create a highlight video.';
    return;
  }
  if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){
    if(status)status.textContent='This browser cannot export a combined highlight video. The timed rally markers are still saved.';
    return;
  }
  if(createBtn)createBtn.disabled=true;
  if(status)status.textContent=`Preparing ${segments.length} clips…`;
  let sourceUrl='';
  let canvasStream=null;
  let recorder=null;
  try{
    const sourceBlob=await getVideoBlob(m);
    if(!sourceBlob)throw new Error('The original match video is missing.');
    const video=document.createElement('video');
    video.muted=true;video.playsInline=true;video.preload='auto';
    sourceUrl=URL.createObjectURL(sourceBlob);video.src=sourceUrl;
    await waitForVideoEvent(video,'loadedmetadata',20000);
    if(!Number.isFinite(video.duration)||video.duration<=0)throw new Error('The match video duration could not be read.');
    const width=Math.min(1280,video.videoWidth||1280);
    const height=Math.max(1,Math.round(width*(video.videoHeight||720)/(video.videoWidth||1280)));
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{alpha:false});
    const draw=()=>{if(!video.paused&&!video.ended){try{ctx.drawImage(video,0,0,width,height);}catch(e){}requestAnimationFrame(draw);}};
    canvasStream=canvas.captureStream(24);
    const mime=chooseMime();
    recorder=new MediaRecorder(canvasStream,mime?{mimeType:mime,videoBitsPerSecond:4500000}:{videoBitsPerSecond:4500000});
    const parts=[];
    recorder.ondataavailable=e=>{if(e.data&&e.data.size)parts.push(e.data);};
    const stopped=new Promise((resolve,reject)=>{recorder.addEventListener('stop',resolve,{once:true});recorder.addEventListener('error',()=>reject(new Error('Highlight video encoder failed.')),{once:true});});
    recorder.start(1000);
    for(let i=0;i<segments.length;i++){
      const seg=segments[i];
      if(status)status.textContent=`Creating highlight ${i+1} of ${segments.length}…`;
      video.pause();
      if(Math.abs(video.currentTime-seg.start)>0.05){
        const seeked=waitForVideoEvent(video,'seeked',12000);
        video.currentTime=seg.start;
        await seeked;
      }
      ctx.drawImage(video,0,0,width,height);
      await video.play();
      draw();
      const clipDone=new Promise((resolve,reject)=>{
        const check=()=>{
          if(video.currentTime>=seg.end||video.ended){video.pause();resolve();return;}
          if(video.error){reject(new Error('A match clip could not be decoded.'));return;}
          requestAnimationFrame(check);
        };
        requestAnimationFrame(check);
      });
      await clipDone;
    }
    recorder.stop();
    await stopped;
    const outputMime=recorder.mimeType||mime||parts[0]?.type||'video/webm';
    const output=new Blob(parts,{type:outputMime});
    if(!output.size)throw new Error('The highlight file was empty.');
    const key=`highlight:${id}`;
    await storeBlob(key,output);
    m.highlightVideoKey=key;m.highlightVideoMime=outputMime;
    m.highlightDurationSeconds=Math.round(segments.reduce((sum,s)=>sum+s.end-s.start,0));
    m.highlightClipCount=segments.length;
    await saveApp();
    if(status)status.textContent=`Highlights ready: ${fmtTime(m.highlightDurationSeconds)} · ${segments.length} clips.`;
    toast('Your match highlights are ready.');
    await openMatchDetail(id);
  }catch(err){
    console.error(err);
    if(status)status.textContent=`Highlight export failed: ${err.message}. Your original match video is safe; tap Create Highlights to retry.`;
    if(createBtn)createBtn.disabled=false;
  }finally{
    if(recorder&&recorder.state!=='inactive'){try{recorder.stop();}catch(e){}}
    if(canvasStream)canvasStream.getTracks().forEach(t=>t.stop());
    if(sourceUrl)URL.revokeObjectURL(sourceUrl);
  }
}
async function shareHighlights(id){
  const m=app.matches.find(x=>x.id===id);if(!m?.highlightVideoKey){toast('Create the highlights first.');return;}
  const row=await dbGet('blobs',m.highlightVideoKey);
  if(!row?.blob){toast('The highlight video is not available on this device.');return;}
  const ext=(m.highlightVideoMime||row.blob.type||'video/webm').includes('mp4')?'mp4':'webm';
  const file=new File([row.blob],`he-man-${id.slice(0,8)}-highlights.${ext}`,{type:m.highlightVideoMime||row.blob.type});
  await shareFile(file,'He-man match highlights',`${m.name} · ${m.highlightClipCount||0} clips`);
}

async function shareFile(file,title,text){
  try{
    if(navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]}))){await navigator.share({files:[file],title,text});return;}
  }catch(err){if(err.name==='AbortError')return;}
  const url=URL.createObjectURL(file);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);toast('File downloaded. Share it from your device.');
}
function reportText(m){
  const playersA=m.teamA.map(p=>p.name).join(' & '),playersB=m.teamB.map(p=>p.name).join(' & ');
  return [`HE-MAN MATCH REPORT`,`Match: ${m.name}`,`Date: ${formatDate(m.createdAt)}`,`Format: ${m.mode}`,`Team A: ${playersA}`,`Team B: ${playersB}`,`Score: ${m.scoreA} - ${m.scoreB}`,`Points per game: ${m.gameTarget||21}`,`Games won: Team A ${m.gamesA||0} - Team B ${m.gamesB||0}`,`Game scores: ${(m.gameScores||[]).map(g=>`${g.a}-${g.b}`).join(', ')||'Not completed'}`,`Result: ${m.scoreA===m.scoreB?'Draw / not decided':m.scoreA>m.scoreB?'Team A':'Team B'} leading on logged points`,`Logged point events: ${m.points?.length||0}`,`Highlight markers: ${m.highlights?.length||0}`,`Capture quality: ${m.quality||'Not recorded'}`,`Target court area: ${m.courtRegion?.mode==='single-court-full-view'?'Single-court full view':m.courtRegion?'Custom area':'Not set'}`,``,`NOTE: This report contains manually logged score and marker data. AI shot recognition and awards are not yet active.`].join('\n');
}
async function shareReport(id){const m=app.matches.find(x=>x.id===id);if(!m)return;const file=new File([reportText(m)],`he-man-${id.slice(0,8)}-report.txt`,{type:'text/plain'});await shareFile(file,'He-man match report',m.name);}
async function shareVideo(id){const m=app.matches.find(x=>x.id===id);if(!m)return;const blob=await getVideoBlob(m);if(!blob){toast('No video is saved for this match.');return;}const ext=(m.videoMime||'').includes('mp4')?'mp4':'webm';const file=new File([blob],`he-man-${id.slice(0,8)}-match.${ext}`,{type:m.videoMime||blob.type});await shareFile(file,'He-man match video',m.name);}

async function deleteMatch(id){
  const m=app.matches.find(x=>x.id===id);if(!m)return;
  if(m.id===app.activeMatchId||m.status==='in-progress'){toast('Finish the match before deleting it.');return;}
  if(!window.confirm(`Delete "${m.name}" and its saved video permanently from this device?`))return;
  for(const key of (m.videoChunks||[])){await dbDelete('blobs',key);}
  if(m.highlightVideoKey)await dbDelete('blobs',m.highlightVideoKey);
  if(m.recorderCheckinPhotoKey)await dbDelete('blobs',m.recorderCheckinPhotoKey);
  app.matches=app.matches.filter(x=>x.id!==id);await saveApp();
  toast('Match and its saved video deleted from this device.');showView('matches');
}

async function openMatchDetail(id){
  const m=app.matches.find(x=>x.id===id);if(!m)return;lastDetailId=id;
  const a=m.teamA.map(p=>p.name).join(' & '),b=m.teamB.map(p=>p.name).join(' & ');
  const markers=(m.highlights||[]).map(h=>`<div class="event-row"><span>${h.type==='best-rally'?'✦ Best rally marker':'◉ Match moment'}</span><small>${h.seconds===null?'Time not available':fmtTime(h.seconds)}</small></div>`).join('')||'<p class="tiny-note">No highlight markers recorded.</p>';
  const points=(m.points||[]).map((p,i)=>`<div class="event-row"><span>Point ${i+1} · Team ${p.team}</span><small>${p.at===null?'Manual score':fmtTime(p.at)}</small></div>`).join('')||'<p class="tiny-note">No point events logged.</p>';
  $('matchDetailContent').innerHTML=`<div class="detail-hero"><div class="eyebrow">${m.status.toUpperCase()} / ${m.mode.toUpperCase()}</div><h1>${esc(m.name)}</h1><p>${formatDate(m.createdAt)}</p><div class="detail-score"><div><small class="team-color cyan">TEAM A</small><br/><b>${esc(a)}</b></div><strong>${m.scoreA} : ${m.scoreB}</strong><div style="text-align:right"><small class="team-color orange">TEAM B</small><br/><b>${esc(b)}</b></div></div></div>
  <div class="detail-grid"><div class="detail-metric"><b>${m.points?.length||0}</b><small>POINTS LOGGED</small></div><div class="detail-metric"><b>${m.highlights?.length||0}</b><small>HIGHLIGHT MARKERS</small></div><div class="detail-metric"><b>${m.quality||'—'}</b><small>CAPTURE QUALITY</small></div><div class="detail-metric"><b>${m.courtRegion?.mode==='single-court-full-view'?'FULL VIEW':m.courtRegion?'CUSTOM':'NOT SET'}</b><small>TARGET COURT</small></div><div class="detail-metric"><b>${m.videoChunks?.length?'SAVED':'NO VIDEO'}</b><small>LOCAL RECORDING</small></div></div>
  <div class="panel" style="margin-top:13px"><h3>Match highlights</h3><p class="tiny-note" id="highlightStatus">${m.highlightVideoKey?`Highlights saved · ${m.highlightClipCount||0} clips · ${fmtTime(m.highlightDurationSeconds||0)}`:'He-man selects short clips around your Best Rally, Moment and point markers. Aim for 1–2 minutes total.'}</p><div class="camera-controls"><button class="primary-btn" id="createHighlightsBtn" ${m.videoChunks?.length?'':'disabled'}>${m.highlightVideoKey?'HIGHLIGHTS READY':'CREATE 1–2 MIN HIGHLIGHTS'}</button><button class="outline-btn" id="shareHighlightsBtn" ${m.highlightVideoKey?'':'disabled'}>SHARE HIGHLIGHTS</button></div><div id="highlightPreviewSlot"></div></div>
  <div class="panel" style="margin-top:13px"><h3>Share match</h3><p class="tiny-note">Share the locally saved video or a match report with your phone's sharing options.</p><div class="camera-controls"><button class="primary-btn" id="shareVideoBtn" ${m.videoChunks?.length?'':'disabled'}>SHARE VIDEO</button><button class="outline-btn" id="shareReportBtn">SHARE REPORT</button></div><button class="heman-delete-btn" id="deleteMatchBtn">DELETE THIS MATCH</button><div id="videoPreviewSlot"></div></div>
  <div class="panel"><h3>Best rallies & moments</h3><div style="margin-top:10px">${markers}</div></div><div class="panel"><h3>Point log</h3><div style="margin-top:10px">${points}</div></div>
  <div class="notice-card"><span class="notice-icon">✦</span><div><b>AI awards and tactical breakdown — coming module</b><p>Best player, best rally ranking, mind-game analysis, shot technique detection, live commentary and automatic clip extraction require the badminton vision models. This report does not fabricate those results.</p></div></div>`;
  $('shareVideoBtn')?.addEventListener('click',()=>shareVideo(id));$('shareReportBtn')?.addEventListener('click',()=>shareReport(id));$('deleteMatchBtn')?.addEventListener('click',()=>deleteMatch(id));
  $('createHighlightsBtn')?.addEventListener('click',()=>generateHighlightVideo(id));
  $('shareHighlightsBtn')?.addEventListener('click',()=>shareHighlights(id));
  if(m.highlightVideoKey){const row=await dbGet('blobs',m.highlightVideoKey);if(row?.blob){const hurl=URL.createObjectURL(row.blob);$('highlightPreviewSlot').innerHTML=`<video controls playsinline style="width:100%;border-radius:11px;margin-top:12px;background:#000" src="${hurl}"></video>`;}}
  if(m.videoChunks?.length){const blob=await getVideoBlob(m);if(blob){const url=URL.createObjectURL(blob);$('videoPreviewSlot').innerHTML=`<video controls playsinline style="width:100%;border-radius:11px;margin-top:12px;background:#000" src="${url}"></video>`;}}
  showView('detail');
}
async function saveOwnerProfile(){
  const name=$('ownerName').value.trim();if(!name){toast('Enter your name.');return;}if(!app.owner.photoKey){toast('Add your profile photo first.');return;}
  app.owner.name=name;await saveApp();toast('Recorder profile saved.');showView('setup');
}
async function handlePhotoInput(file, key){if(!file)return;const blob=file.slice(0,file.size,file.type||'image/jpeg');await storeBlob(key,blob);return key;}

// UI wiring
function wire(){
  document.body.addEventListener('click',e=>{
    const nav=e.target.closest('[data-nav]');if(nav){if(nav.dataset.nav==='setup'){beginSetup();}else showView(nav.dataset.nav);return;}
    const row=e.target.closest('[data-match]');if(row){openMatchDetail(row.dataset.match);return;}
  });
  $('heroStartBtn').onclick=beginSetup;$('profileTopBtn').onclick=()=>showView('profile');$('editProfileBtn').onclick=()=>showView('profile');
  $('formatSwitch').addEventListener('click',e=>{const b=e.target.closest('[data-format]');if(!b)return;draftFormat=b.dataset.format;document.querySelectorAll('[data-format]').forEach(x=>x.classList.toggle('selected',x===b));draftPhotos={A:[],B:[]};renderTeamFields();});
  $('scoreTargetSwitch')?.addEventListener('click',e=>{const b=e.target.closest('[data-target]');if(!b)return;draftScoreTarget=Number(b.dataset.target)===15?15:21;document.querySelectorAll('#scoreTargetSwitch [data-target]').forEach(x=>x.classList.toggle('selected',x===b));});
  $('createMatchBtn').onclick=createMatch;
  $('matchSelfPhotoInput').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;matchSelfPhotoKey=`checkin-photo-${uid()}`;await handlePhotoInput(f,matchSelfPhotoKey);const url=await blobUrl(matchSelfPhotoKey);$('matchCheckinAvatar').innerHTML=url?`<img src="${url}" alt="Match-day photo"/>`:'+';$('matchPhotoLabel').textContent='Match-day photo saved on this device.';toast('Match-day photo added.');});
  $('ownerPhotoInput').addEventListener('change',async e=>{const f=e.target.files?.[0];if(!f)return;app.owner.photoKey='owner-photo';await handlePhotoInput(f,app.owner.photoKey);await saveApp();await renderProfile();toast('Recorder photo saved on this device.');});
  $('saveOwnerBtn').onclick=saveOwnerProfile;
  ['A','B'].forEach(team=>{ $(`team${team}Fields`).addEventListener('change',e=>{const input=e.target.closest('input[type=file]');if(!input)return;const match=input.id.match(/^photo([AB])(\d)$/);if(!match)return;const i=Number(match[2]);const file=input.files?.[0];if(!file)return;const key=`player-photo-draft-${team}-${i}-${uid()}`;handlePhotoInput(file,key).then(()=>{draftPhotos[team][i]=key;toast('Player photo added.');});}); });
  $('enableCameraBtn').onclick=async()=>{await requestLandscapeMode();await requestCamera();};wireCourtSelector();$('recordBtn').onclick=startRecording;$('stopRecordBtn').onclick=stopRecording;
  $('pointA').onclick=()=>addPoint('A');$('pointB').onclick=()=>addPoint('B');$('markRallyBtn').onclick=()=>markMoment('best-rally');$('markMomentBtn').onclick=()=>markMoment('moment');$('finishMatchBtn').onclick=finishMatch;
  $('allPlayers').addEventListener('change',async e=>{const input=e.target.closest('input[data-player-photo]');if(!input?.files?.[0])return;const p=app.players.find(x=>x.id===input.dataset.playerPhoto);if(!p)return;const key=`player-photo-${p.id}`;await handlePhotoInput(input.files[0],key);p.photoKey=key;await saveApp();renderPlayers();toast(`${p.name}'s photo saved.`);});
  $('exportBackupBtn').onclick=async()=>{const backup={product:'He-man',exportedAt:new Date().toISOString(),owner:app.owner,players:app.players,matches:app.matches,note:'Metadata backup only. Large video files and photos remain in local device storage.'};const file=new File([JSON.stringify(backup,null,2)],'he-man-local-backup.json',{type:'application/json'});await shareFile(file,'He-man local backup','Player profiles and match metadata');};
  window.addEventListener('beforeunload',e=>{if(mediaRecorder?.state==='recording'){e.preventDefault();e.returnValue='A match is currently recording.';}});
}
async function init(){
  db=await openDB();const saved=await dbGet('meta','app');if(saved?.value)app=saved.value;
  wire();renderTeamFields();await renderHome();
  if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(console.warn);
  if(!app.owner.name||!app.owner.photoKey){setTimeout(()=>toast('Set up your required recorder profile before your first match.'),500);}
}
init().catch(err=>{console.error(err);document.body.insertAdjacentHTML('beforeend',`<div style="padding:20px;color:#fff">He-man could not initialise local storage: ${esc(err.message)}</div>`);});
