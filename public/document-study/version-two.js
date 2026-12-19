/* Version two, from the existing workspace. Two small things, nothing else on this page changes:
   1. One quiet link, "Version three", on the top line beside the theme switch (the place for app-wide links). It leads
      to the default front, version three (public/v3/); version two is one more click from there, by its "Version two".
   2. The smallest reading of the address, so version two's "Advanced" lands on the matching place here:
      ?subject=<project id>&section=<rail name, or read>&piece=<output id>. It presses the workspace's own owners
      (the subject board, the rail, the output overview) exactly as a click would, then takes the three keys out of
      the address so a reload does not repeat it. Loaded last. */
(()=>{
 'use strict';
 if(window.arVersionTwo)return;
 const SECTIONS=['home','subjects','library','material','source','research','direction','write','read','check','media','arrange','audience','share','outputs'];
 const params=new URLSearchParams(location.search),subject=params.get('subject'),section=params.get('section'),piece=params.get('piece');
 const wanted=(subject||section)&&params.getAll('subject').length<2&&params.getAll('section').length<2&&params.getAll('piece').length<2;
 const LANDINGS='ar-create-v3-write-landings';
 function writeHandoffs(){
  const records=JSON.parse(sessionStorage.getItem(LANDINGS)||'[]');
  return Array.isArray(records)?records:[];
 }
 function priorLanding(){
  // A browser can reconstruct this entry without keeping the Advanced page in memory.
  const state=history.state, token=state?.arCreateWriteLanding;
  if(wanted||!token||state.arCreateNavigation?.index>0||performance.getEntriesByType?.('navigation')[0]?.type!=='back_forward')return null;
  try{
   const record=writeHandoffs().find(record=>record?.token===token);
   return record?.subject&&record?.piece?record:{missing:true};
  }catch{return {missing:true};}
 }
 const returning=priorLanding(),from=params.get('v2from');
 const [sourceRoute,sourceQuery]=(from||'').split('?');
 const exactWriteHandoff=wanted&&section==='write'&&subject&&piece&&sourceRoute==='/write/'+encodeURIComponent(subject)
  &&new URLSearchParams(sourceQuery).get('piece')===piece;
 function rememberLanding(){
  if(!exactWriteHandoff)return;
  try{
   const token=crypto.randomUUID();
   const record={token,subject,piece,from};
   sessionStorage.setItem(LANDINGS,JSON.stringify([...writeHandoffs().slice(-31),record]));
   history.replaceState({...history.state,arCreateWriteLanding:token},'');
  }catch{/* the visible Advanced link still has its exact source */}
 }

 // ---------- the link ----------
 // Version two and version three name the address he left in ?v2from=<hash> (the two fronts share their routes). The
 // workspace drops its query string once loaded, so it is read now and kept for this tab. Only a plain route is accepted.
 const KEEP='ar-create-v2-from';
 const way=(()=>{
  const from=returning?.from||params.get('v2from');
  const ok=v=>typeof v==='string'&&/^\/[A-Za-z0-9._~%\-\/?=&:+,]*$/.test(v)&&!v.includes('//')&&v.length<400;
  if(ok(from)){try{sessionStorage.setItem(KEEP,from);}catch{}return from;}
  try{const kept=sessionStorage.getItem(KEEP);if(ok(kept))return kept;}catch{}
  return null;
 })();
 function href(){
  const who0=window.arCreateUiActor;
  if(way){const q0=who0?.explicit&&who0.actor?'?reviewActor='+encodeURIComponent(who0.actor):'';return '/v3/index.html'+q0+'#'+way;}
  let hash='';
  try{const home=document.getElementById('project-library')?.open,p=typeof current==='function'?current():null;if(!home&&p?.id)hash='#/subject/'+encodeURIComponent(p.id);}catch{}
  const who=window.arCreateUiActor;const q=who?.explicit&&who.actor?'?reviewActor='+encodeURIComponent(who.actor):'';
  return '/v3/index.html'+q+hash;
 }
 let watched=null;const watcher=typeof MutationObserver==='function'?new MutationObserver(()=>queueMicrotask(ensure)):null;
 function ensure(){
  const strip=document.getElementById('c3-tabstrip');if(!strip)return;
  if(watcher&&watched!==strip){watcher.disconnect();watcher.observe(strip,{childList:true});watched=strip;}
  let link=strip.querySelector(':scope>a.v2-front');
  if(!link){link=document.createElement('a');link.className='v2-front';link.textContent='Version three';link.title='Open version three';}
  const theme=strip.querySelector(':scope>.ht-theme');
  if(theme){if(link.nextElementSibling!==theme)theme.before(link);}else if(link.parentElement!==strip)strip.append(link);
  const next=href();if(link.getAttribute('href')!==next)link.setAttribute('href',next);
 }
 // Refresh the address just before it is followed, so it names the subject open at that moment.
 document.addEventListener('pointerdown',e=>{const a=e.target.closest?.('a.v2-front');if(a)a.setAttribute('href',href());},true);
 document.addEventListener('keydown',e=>{const a=e.target.closest?.('a.v2-front');if(a&&e.key==='Enter')a.setAttribute('href',href());},true);
 if(window.c3Shell?.register)window.c3Shell.register('Version three link',ensure,{order:200,ignore:'.v2-front'});else ensure();

 // ---------- the address ----------
 // ---------- landing ----------
 // openPlace({subject, piece, view}) opens one exact subject, one exact piece (an output id) and one view (a section
 // name from SECTIONS, where read, write and check are the three views of a piece) in the existing workspace, and
 // resolves only when the workspace shows it. Every step waits on the workspace's own state or events (the rail's mark,
 // the selected output, the writer's view, the board closing), never on a fixed delay. It resolves to a plain result:
 //   {ok, reason, message, subject, piece, view, opened:{subject, piece, section, view}}
 // reason is null when ok, else 'subject-not-found', 'piece-not-found', 'piece-other-subject' (the subject's section
 // is still opened, with no piece, and nothing of another subject's is ever opened), 'not-shown' or 'not-ready'.
 const EVENTS=['study-output-selection','study-write-view','study-carousel-view','study-draft-change','c3-header-painted','combined-counts','toggle'];
 function until(test,timeout=8000){
  const ask=()=>{try{return !!test();}catch{return false;}};
  if(ask())return Promise.resolve(true);
  return new Promise(resolve=>{
   let done=false,watch=null,timer=null,tick=null;
   const finish=value=>{if(done)return;done=true;for(const e of EVENTS)window.removeEventListener(e,look,true);watch?.disconnect();clearTimeout(timer);clearInterval(tick);resolve(value);};
   const look=()=>{if(ask())finish(true);};
   for(const e of EVENTS)window.addEventListener(e,look,true);
   if(typeof MutationObserver==='function'){watch=new MutationObserver(look);watch.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['aria-current','data-writing-view','data-tool','open','disabled','hidden']});}
   tick=setInterval(look,500);timer=setTimeout(()=>finish(ask()),timeout);
  });
 }
 const projectList=()=>{try{return typeof state!=='undefined'&&Array.isArray(state.projects)?state.projects:[];}catch{return [];}};
 const nowId=()=>{try{return typeof current==='function'?current()?.id||null:null;}catch{return null;}};
 const railNow=()=>document.querySelector('.combined-rail [data-combined-nav][aria-current]')?.dataset.combinedNav;
 const railBusy=()=>!!document.querySelector('.combined-rail [data-combined-nav]:disabled');
 const boardOpen=()=>!!window.combinedSubjects?.isOpen?.();
 const picked=()=>{try{return window.studyOutputConnection?.selection?.()?.output||null;}catch{return null;}};
 const carouselPage=()=>document.querySelector('#study-output-canvas .car-writing-page');
 // The writer's own sign that its draft has loaded: until then it can still reset its view to Write.
 const writerSettled=()=>{try{const d=window.studyDraft,s=d?.recoveryOwnership?.()?.state;if(!d?.currentBinding)return !s||s!=='pending';return (!s||s!=='pending')&&!!(d.currentBinding()||d.currentOwner?.());}catch{return true;}};
 const railKey=k=>k==='read'?'write':k==='subjects'?'home':k;
 async function ready(){
  await window.arCreateReviewStartup?.whenReady?.();
  return until(()=>window.combinedNavigation?.go&&window.combinedSubjects?.open&&document.querySelector('.combined-rail,.combined-phonebar')&&nowId(),15000);
 }
 // Which subject holds a piece: {known:false} when the workspace cannot say, else {found, other}. The subject's own pieces
 // are read first; only when it lacks the piece are the other subjects read, a few at a time, under one time limit for the
 // whole search. Running out of time answers "not found" for this subject (never a guess about another one).
 const SEARCH_MS=3000,SEARCH_AT_ONCE=8;
 async function findPiece(subjectId,pieceId,limit=SEARCH_MS){
  const read=window.realOutputOverview?.read;if(typeof read!=='function')return {known:false};
  const has=d=>(d?.outputs||[]).some(o=>o.id===pieceId);
  const end=Date.now()+(Number.isFinite(limit)&&limit>0?limit:SEARCH_MS);let timer=null;
  const clock=new Promise(resolve=>{timer=setTimeout(()=>resolve('late'),Math.max(0,end-Date.now()));});
  const bounded=p=>Promise.race([Promise.resolve(p),clock]);
  try{
   // The subject's own pieces not read in time means the workspace cannot say, never "no such piece".
   try{const own=await bounded(read({projectId:subjectId}));if(own==='late')return {known:false};if(has(own))return {known:true,found:true,other:null};}catch{return {known:false};}
   if(Date.now()>=end)return {known:true,found:false,other:null};
   const rest=projectList().filter(p=>p.id!==subjectId);let next=0,other=null,stop=false;
   const worker=async()=>{while(!stop&&other===null&&next<rest.length){const p=rest[next++];try{const d=await bounded(read({projectId:p.id}));if(d==='late'){stop=true;return;}if(has(d)){other=p.id;return;}}catch{}}};
   await Promise.race([Promise.all(Array.from({length:Math.min(SEARCH_AT_ONCE,rest.length)},worker)),clock.then(()=>{stop=true;})]);
   return {known:true,found:false,other};
  }finally{clearTimeout(timer);}
 }
 // The way back from a chosen piece to the subject's own writing place is the piece bar's Article tab (the output
 // switch's empty choice): open the subject's primary working manuscript, check the writer holds it, then clear the
 // selection. Returns the binding id the writer must hold, or null when the workspace names none.
 async function ownWriting(sid){
  const read=window.realOutputOverview?.read,draft=window.studyDraft,conn=window.studyOutputConnection;
  if(typeof read!=='function'||typeof draft?.openBinding!=='function'||typeof conn?.clearSelection!=='function')throw Error('The subject\'s own writing place is not connected.');
  // The Article tab and the output switch save the open piece's words first and stop while any stay unsaved. The landing
  // never saves: it only looks, and leaves the open piece as it is while it holds unsaved words or its writer is loading.
  const unsaved=()=>{try{const proof=draft.currentProof?.(),canvas=conn.canvasProof?.();return !!proof?.dirty||!!canvas?.pending||!!canvas?.browserDraftToken||draft.recoveryOwnership?.()?.state==='pending';}catch{return true;}};
  const chosen=()=>{const s=conn.selection?.();return JSON.stringify([s?.projectId,s?.rootBindingId,s?.output?.id]);};
  if(unsaved())throw Error('The open piece has unsaved words, so it stays open. Save or resolve them, then open this place again.');
  const before=chosen(),own=(await read({projectId:sid}))?.existingDraft;if(!own?.bindingId)throw Error('This subject has no working manuscript to return to.');
  if(unsaved()||chosen()!==before)throw Error('The open piece changed, so it stays open.');
  await draft.openBinding({bindingId:own.bindingId,parentStudyId:sid});
  const b=draft.currentBinding?.();if(nowId()!==sid||b?.id!==own.bindingId||b.parentStudyId!==sid)throw Error('The subject\'s own manuscript did not open.');
  if(chosen()!==before)throw Error('Another piece was chosen while the manuscript opened, so it stays chosen.');
  await conn.clearSelection({projectId:sid,rootBindingId:own.bindingId});
  return own.bindingId;
 }
 async function openPlace({subject:sid=null,piece:pid=null,view=null,searchTimeout=SEARCH_MS,exactPiece=false}={}){
  const key=SECTIONS.includes(view)?view:null;
  const result={ok:false,reason:null,message:'',subject:sid||null,piece:pid||null,view:key,opened:null};
  const finish=()=>{result.opened={subject:nowId(),piece:picked()?.id||null,section:boardOpen()?'subjects':document.getElementById('project-library')?.open&&!document.querySelector('#project-library[data-combined-subjects]')?'home':railNow()||null,view:carouselPage()?.dataset.writingView||window.studyDraft?.viewMode?.()||null};return result;};
  let started=false;try{started=await ready();}catch{}
  if(!started){result.reason='not-ready';result.message='The workspace did not finish loading.';return finish();}
  await until(()=>!railBusy(),5000);
  // A page that has a rail marks every section it shows; only a page with none cannot contradict the landing.
  const hadRail=!!document.querySelector('.combined-rail [data-combined-nav]');
  // The subject list may still be arriving; a list that has loaded and lacks the subject means it does not exist.
  // (A workspace that keeps no list is not asked.)
  if(sid&&key!=='home'&&projectList().length&&!await until(()=>projectList().some(p=>p.id===sid),5000)){result.reason='subject-not-found';result.message='No subject with that id.';return finish();}
  let pieceId=pid&&sid&&key!=='home'&&key!=='subjects'?pid:null;
  if(pieceId){
   const where=await findPiece(sid,pieceId,searchTimeout);
   if(where.known&&!where.found){
    result.reason=where.other?'piece-other-subject':'piece-not-found';
    if(exactPiece){result.message='The Article from this history entry is no longer available.';return finish();}
    pieceId=null;
    result.message=where.other?'That piece belongs to another subject, so only this subject was opened.':'This subject has no piece with that id, so only the subject was opened.';
   }
  }
  let ownBinding=null,pressed=true;
  try{
   if(sid&&key!=='home'){await window.combinedSubjects.open({projectId:sid});await until(()=>nowId()===sid||window.combinedSubjects?.currentSubject?.()?.id===sid);}
   // A subject with no section opens on the section it was last on, or Write, through its own board. Library (1) is
   // where every subject starts and shows all subjects, so it counts as none.
   if(sid&&!key){
    let saved=null;try{saved=projectList().find(p=>p?.id===sid)?.viewedStage;}catch{}
    const n=Number.isInteger(Number(saved))&&Number(saved)>=2&&Number(saved)<=12?Number(saved):5;
    await window.combinedSubjects.openStage(n);await until(()=>nowId()===sid&&!boardOpen()&&!railBusy());
   }
   // A piece is chosen before the section, never after: choosing a piece is itself a navigation (the output overview
   // opens that piece's own writer), so the piece is chosen through its writer and the section named is set last,
   // where it lands. (Choosing it straight into Arrange leaves an Article piece with no Arrange view.)
   if(pieceId&&window.realOutputOverview?.onAction){
    if(nowId()!==sid)await window.combinedSubjects.openStage(5);
    if(nowId()===sid){await window.realOutputOverview.onAction({projectId:sid,outputId:pieceId,kind:'native'});if(typeof window.studyOutputConnection?.selection==='function')await until(()=>picked()?.id===pieceId&&!railBusy());}
   }
   // No piece chosen: the place is the subject's own writing, never an earlier-chosen piece (picked in this tab, or kept by
   // the workspace). It goes back the way the piece bar's Article tab does, before any section is set.
   if(sid&&!pieceId&&key!=='home'&&key!=='subjects'&&nowId()===sid&&picked()){
    ownBinding=await ownWriting(sid);
    if(!key&&typeof window.viewPhase==='function')await window.viewPhase(5);
    await until(()=>!picked()&&!railBusy(),4000);
   }
   if(key&&key!=='subjects'){
    const target=railKey(key);
    let ok=await window.combinedNavigation.go(target);
    // From a subject's board the rail opens a section by its number only (Material then shows as Library); once the
    // board has closed the same rail button does the whole step, so it is pressed once more if the rail is elsewhere
    // after the board has closed. Check of a chosen piece opens beside its writing, where the rail stays on Write.
    await until(()=>!boardOpen()&&!railBusy(),4000);
    if(ok!==false&&target!=='check'&&target!=='home'&&railNow()&&railNow()!==target)ok=await window.combinedNavigation.go(target);
    // Read is a view of Write: wait for the writer to settle, then switch the view, as its Read switch does. A chosen
    // Carousel is read at its own writer (step 9, where the rail keeps marking Arrange): its writer's view says when it took.
    if(ok!==false&&key==='read'){
     if(picked()?.kind==='carousel'){for(let i=0;i<4&&carouselPage()?.dataset.writingView!=='read';i++){if(!await until(carouselPage,4000))continue;try{await window.workspaceNavigation?.changeMode?.('read');}catch{}await until(()=>carouselPage()?.dataset.writingView==='read',3000);}}
     else for(let i=0;i<4;i++){await until(()=>document.getElementById('manuscript')&&Number(current()?.viewedStage)===5&&writerSettled(),4000);if(!document.getElementById('manuscript')||Number(current()?.viewedStage)!==5)continue;try{await window.workspaceNavigation?.changeMode?.('read');}catch{}if(await until(()=>window.studyDraft?.viewMode?.()!=='edit',3000))break;}
    }
    pressed=ok!==false;
   }
   // The rail refused or could not open the section (Research declines while the writer holds no words, for one): the
   // landing says so and does not wait for a place that will not come.
   if(!pressed){if(!result.reason){result.reason='not-shown';result.message='The workspace did not open that section.';}return finish();}
   // Resolve only when the workspace itself shows it.
   const shows=()=>{
    if(key==='home')return !!document.getElementById('project-library')?.open;
    if(sid&&key==='subjects')return boardOpen();
    if(sid&&nowId()!==sid)return false;
    if(pieceId&&typeof window.studyOutputConnection?.selection==='function'&&picked()?.id!==pieceId)return false;
    // A chosen piece whose words live in a native binding shows only once the writer holds that exact binding (the
    // selection is recorded before the writer opens it, and the writer can decline or be superseded).
    if(pieceId&&typeof window.studyDraft?.currentBinding==='function'){const owner=window.studyOutputConnection?.selection?.()?.owner;if(owner?.kind==='native'){const b=window.studyDraft.currentBinding();if(b?.id!==owner.bindingId||b.parentStudyId!==sid)return false;}}
    if(!pieceId&&sid&&key!=='home'&&key!=='subjects'){
     if(picked())return false;
     if(ownBinding){const b=window.studyDraft?.currentBinding?.();if(b?.id!==ownBinding||b.parentStudyId!==sid)return false;}
    }
    if(!key)return !boardOpen();
    const carousel=pieceId&&picked()?.kind==='carousel';
    if(carousel){const w=carouselPage()?.dataset.writingView;return key==='read'?w==='read':key==='write'?w==='write':key==='check'?document.getElementById('wbf-drawer')?.dataset.tool==='check':true;}
    if(key==='check'&&pieceId)return true;
    if(key==='read')return window.studyDraft?.viewMode?.()!=='edit';
    // A rail caught mid-repaint marks nothing; that is not a yes. Only a page with no rail at all is taken at its word.
    return (hadRail?railNow()===railKey(key):!railNow()||railNow()===railKey(key))&&!boardOpen();
   };
   // A piece's words (or the subject's own) are shown once that writer has settled too: a writer still opening can still
   // repaint the page after a first yes, so the place is looked at again then.
   const held=async()=>await until(shows,6000)&&(!(pieceId||ownBinding)||(await until(writerSettled,4000),shows()));
   if(!await held()){if(!result.reason){result.reason='not-shown';result.message='The workspace did not show that place.';}return finish();}
   if(!result.reason)result.ok=true;
   return finish();
  }catch(error){if(!result.reason){result.reason='not-shown';result.message=error?.message||'The address could not open that place here.';}console.warn('Version two: the address could not open that place here.',result.message);return finish();}
 }
 function forget(){
  try{const url=new URL(location.href);for(const k of ['subject','section','piece','v2from'])url.searchParams.delete(k);history.replaceState(history.state,'',url.pathname+url.search+url.hash);}catch{}
 }
 let landingUnavailable=false;
 function unavailableLanding(message){
  landingUnavailable=true;
  const workspace=document.getElementById('app');
  if(workspace)workspace.inert=true;
  const content=document.createElement('p');
  content.textContent=message;
  try{
   const panel=window.projectLibrary.openContext({title:'Article unavailable',content,beforeClose:()=>false});
   const back=panel.querySelector('[data-pl-close]');
   if(back){
    delete back.dataset.plClose;
    back.textContent='Back to Write';
    back.onclick=()=>history.back();
    back.focus();
   }
  }catch{window.toast?.(message);}
 }
 let landing=null,landingPending=Boolean(wanted||returning);
 async function open(){
  try{
   if(returning){
    const result=returning.missing
     ?{ok:false,reason:'history-unavailable',message:'This Article could not be reopened from browser history.'}
     :await openPlace({subject:returning.subject,piece:returning.piece,view:'write',exactPiece:true});
    if(!result.ok)unavailableLanding(result.message);
    return result;
   }
   const result=await openPlace({subject,piece,view:section,exactPiece:exactWriteHandoff});
   rememberLanding();
   if(!result.ok&&exactWriteHandoff)unavailableLanding(result.message);
   return result;
  }finally{
   forget();
   landingPending=false;
   if(!landingUnavailable)window.browserNavigation?.schedule();
  }
 }

 window.arVersionTwo=Object.freeze({href,ensure,openPlace,landing:()=>landing,historyReady:()=>!landingPending&&!landingUnavailable});
 if(landingPending)landing=open();
})();
