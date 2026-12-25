/* Draft copies use the existing continuous editor; originals are never save targets. */
(()=>{
 // Catalog rows remain identities from the existing owner; names and paths never select a substitute.
 function readyParts(catalog,parentStudyId){
  if(!Array.isArray(catalog?.drafts)||catalog.collections!==undefined&&!Array.isArray(catalog.collections))throw Error('The manuscript catalog is unavailable.');
  const stable=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v),rows=new Map();
  for(const row of [...catalog.drafts,...(catalog.collections||[])]){
   if(!row||typeof row.bindingId!=='string'||!row.bindingId)continue;
   const prior=rows.get(row.bindingId);if(prior&&stable(prior)!==stable(row))throw Error('The manuscript catalog has ambiguous bindings.');rows.set(row.bindingId,row);
  }
  return [...rows.values()].filter(row=>row.parentStudyId===parentStudyId&&row.bindingStatus==='ready'&&row.kind!=='output-fork'&&(!(catalog.collections||[]).includes(row)||row.kind==='collection-root'));
 }
 // Each page writes only its own recovery key. The v1 value is a compatibility
 // mirror, never the authority for v2 tabs. A duplicated tab gets a new writer ID.
 const STORAGE='ar-document-study-owned-drafts-v1',RECOVERY=STORAGE+':session:',SESSION=STORAGE+':current',DURABLE=STORAGE+':last-durable',rooms=new Map(),IDLE=1500;
 let sessionId=crypto.randomUUID(),sessionKey=RECOVERY+sessionId;
 const locks=typeof navigator!=='undefined'&&typeof navigator.locks?.request==='function'?navigator.locks:null;
 let pageActive=true,writerReady=!locks,leaseHeld=false,releaseLease=null,writerGeneration=0,lastWrittenRaw=null,priorSession=null,priorRaw=null,lastDurable=null;
 let disk={projects:{},documents:{}},storageError='',legacySeen=null,resumedSession=false;
 const recordObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 function validDisk(v){return recordObject(v)&&recordObject(v.projects)&&recordObject(v.documents)&&Object.values(v.projects).every(p=>recordObject(p)&&(!p.browser||Array.isArray(p.browser.blocks)))&&Object.entries(v.documents).every(([id,d])=>recordObject(d)&&Array.isArray(d.base)&&Array.isArray(d.blocks)&&d.blocks.every(b=>recordObject(b)&&typeof b.id==='string'&&typeof b.html==='string')&&d.base.every(recordObject)&&recordObject(d.expected)&&(d.binding?.id===id&&typeof d.binding.parentStudyId==='string'||d.owner?.kind==='magazine'&&d.owner.pieceId===id&&typeof d.parentStudyId==='string'));}
 function parseDisk(raw){try{const v=(window.arRecoveryStorage?.parse||JSON.parse)(raw);return validDisk(v)?v:null}catch{return null}}
 function storageProblem(){storageError='Device recovery is unavailable. Keep this tab open and copy your words elsewhere until they are saved.';}
 // Preserve an old client's complete snapshot before replacing its mirror. Old
 // storage events carry each incoming snapshot, so even a stale v1 writer
 // cannot erase a record already seen by an upgraded tab.
 function preserveLegacy(raw){
  if(!raw||raw===legacySeen)return;
  const value=parseDisk(raw);
  if(value?.recoverySession){const stored=localStorage.getItem(RECOVERY+value.recoverySession);if(stored===raw||stored&&JSON.stringify(parseDisk(stored))===raw){legacySeen=raw;return;}}
  const archiveKey=RECOVERY+'legacy:'+crypto.randomUUID();if(value&&window.arRecoveryStorage)window.arRecoveryStorage.write(localStorage,archiveKey,raw);else localStorage.setItem(archiveKey,raw);legacySeen=raw;
  if(!value)storageError='An older recovery record could not be read. It has been kept unchanged; keep this tab open and copy any unsaved words.';
 }
 try{
  const prior=sessionStorage.getItem(SESSION),raw=localStorage.getItem(STORAGE);
  priorSession=prior;priorRaw=prior&&localStorage.getItem(RECOVERY+prior);lastDurable=sessionStorage.getItem(DURABLE);
  if(raw&&!parseDisk(raw))storageError='An older recovery record could not be read. It has been kept unchanged; keep this tab open and copy any unsaved words.';
  const resumed=prior&&parseDisk(priorRaw),legacy=parseDisk(raw);
  if(resumed){disk=resumed;resumedSession=true;}else if(legacy&&(!legacy.recoverySession||!localStorage.getItem(RECOVERY+legacy.recoverySession)))disk=legacy;
  if(!locks){sessionStorage.setItem(SESSION,sessionId);sessionStorage.removeItem(DURABLE);}
 }catch{storageProblem();}
 let applying=false,resuming=false,renderEpoch=0,openEpoch=0,lastProject=current().id;
 let composition=null;
 function activeComposition(){
  if(composition&&!composition.editor.isConnected){
   composition.finish();
   composition=null;
  }
  return composition;
 }
 const original={article,render,save,onTyping,viewPhase,setView,blockHTML,undo,workflowBar,refreshDiscussion,phaseReader,historicalNotice,wireDocument,openInstruction};
 // The editor's browser-state cache can hit the same quota as recovery. Its
 // failure must not interrupt capture of the words already typed in the DOM.
 function saveBrowser(){try{original.save();}catch{storageProblem();}}
 const magazineDoc=d=>d?.owner?.kind==='magazine';
 const editorIdentity=d=>!d?null:magazineDoc(d)?{id:d.owner.pieceId,parentStudyId:d.parentStudyId,title:d.owner.title,partKey:d.owner.partKey,kind:'magazine',status:d.editable?'ready':'read-only'}:d.binding;
 // Which pieces own a working copy is the server's answer (the draft catalog), remembered on this device so the first paint
 // of a known piece needs no round trip. A piece that already has a working copy here stays supported whatever the cache says.
 const KNOWN='ar-document-study-draft-pieces-v1';let known=new Set();try{const v=JSON.parse(localStorage.getItem(KNOWN)||'null');if(Array.isArray(v?.ids))known=new Set(v.ids.filter(id=>typeof id==='string'))}catch{}
 const uuid=()=>crypto.randomUUID(),supported=p=>!!p&&(known.has(p.id)||!!disk.projects[p.id]?.active||p.collectionKind==='collection-root'&&typeof p.collectionBindingId==='string'&&/^[a-f0-9-]{36}$/i.test(p.collectionBindingId)||window.studyCollectionWorkspace?.supports?.(p.id)===true),isDraft=p=>supported(p)&&p.view==='article'&&p.viewedStage===5,clone=v=>JSON.parse(JSON.stringify(v));
 // Edit and Preview are presentations of this exact editor, not separate copies.
 const writeViews=new Map(),editableAttributes=new WeakMap();
 const writeKey=()=>{const p=current();return p.id+'|'+(editorIdentity(activeDoc(p))?.id||'browser');};
 function writeRoom(){const key=writeKey();if(!writeViews.has(key))writeViews.set(key,{mode:'edit',selection:null});return writeViews.get(key);}
 function selectionSnapshot(editor){const s=window.getSelection();if(!s?.rangeCount||!editor?.contains(s.getRangeAt(0).commonAncestorContainer))return null;const range=s.getRangeAt(0),point=(node,offset)=>{const element=node.nodeType===1?node:node.parentElement,block=element?.closest('[data-block]');if(!block||!editor.contains(block))return null;const before=range.cloneRange();before.selectNodeContents(block);before.setEnd(node,offset);return {id:block.dataset.block,offset:before.toString().length,text:block.textContent};};const start=point(range.startContainer,range.startOffset),end=point(range.endContainer,range.endOffset);return start&&end?{range:range.cloneRange(),editor,start,end,backward:s.anchorNode===range.endContainer&&s.anchorOffset===range.endOffset&&!range.collapsed}:null;}
 function restoreWriteSelection(editor,snapshot){if(!editor||!snapshot)return;let range=snapshot.range;if(snapshot.editor!==editor||!editor.contains(range.commonAncestorContainer)){const point=position=>{const block=[...editor.querySelectorAll('[data-block]')].find(n=>n.dataset.block===position.id);if(!block||block.textContent!==position.text)return null;const walk=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);let node,total=0;while(node=walk.nextNode()){if(position.offset<=total+node.length)return [node,position.offset-total];total+=node.length;}return position.offset===0?[block,0]:null;};const start=point(snapshot.start),end=point(snapshot.end);if(!start||!end)return;range=document.createRange();range.setStart(...start);range.setEnd(...end);}editor.focus({preventScroll:true});const s=window.getSelection();s.removeAllRanges();s.addRange(range);if(snapshot.backward&&typeof s.setBaseAndExtent==='function')s.setBaseAndExtent(range.endContainer,range.endOffset,range.startContainer,range.startOffset);}
 function applyWriteView(){const editor=document.getElementById('manuscript'),writing=current().view==='article'&&current().viewedStage===5,mode=writing?writeRoom().mode:'edit';document.body.dataset.writeView=writing?mode:'';if(!writing||!editor)return;const preview=mode==='preview';for(const node of [editor,...editor.querySelectorAll('[contenteditable]')]){if(preview){if(!editableAttributes.has(node))editableAttributes.set(node,node.getAttribute('contenteditable'));node.setAttribute('contenteditable','false');}else if(editableAttributes.has(node)){const value=editableAttributes.get(node);if(value===null)node.removeAttribute('contenteditable');else node.setAttribute('contenteditable',value);editableAttributes.delete(node);}}editor.setAttribute('aria-readonly',String(preview));}
 function setWriteView(mode){if(!['edit','preview'].includes(mode)||current().view!=='article'||current().viewedStage!==5||!document.getElementById('manuscript'))return false;const room=writeRoom(),editor=document.getElementById('manuscript');if(room.mode===mode){applyWriteView();return true;}if(mode==='preview')room.selection=selectionSnapshot(editor)||room.selection;const scrolling=[document.scrollingElement,document.getElementById('workspace')].filter(Boolean).map(node=>({node,top:node.scrollTop,left:node.scrollLeft}));room.mode=mode;applyWriteView();renderApprovals();if(mode==='edit')restoreWriteSelection(editor,room.selection);for(const item of scrolling){item.node.scrollTop=item.top;item.node.scrollLeft=item.left;}window.dispatchEvent(new CustomEvent('study-write-view',{detail:{mode}}));return true;}
 document.addEventListener('drop',event=>{if(document.body.dataset.writeView==='preview'&&event.target.closest?.('#manuscript')){event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('beforeinput',event=>{if(document.body.dataset.writeView==='preview'&&event.target.closest?.('#manuscript')){event.preventDefault();event.stopImmediatePropagation();}},true);
 document.addEventListener('keydown',event=>{if(document.body.dataset.writeView==='preview'&&((event.altKey&&['ArrowUp','ArrowDown'].includes(event.key))||event.target.closest?.('#manuscript')&&((event.metaKey||event.ctrlKey)&&['z','y','b','i','u'].includes(event.key.toLowerCase())||['Backspace','Delete','Enter'].includes(event.key)))){event.preventDefault();event.stopImmediatePropagation();}},true);
 const own=p=>{disk.projects[p.id]||={active:null,browser:null};if(!rooms.has(p.id))rooms.set(p.id,{catalog:null,loading:false,error:''});return {p,local:disk.projects[p.id],live:rooms.get(p.id)}};
 const persist=()=>{
  if(!writerReady){storageProblem();return false;}
  try{
   // Write the current words first: migration failure must not prevent this copy.
   const mirror=localStorage.getItem(STORAGE),previous=localStorage.getItem(sessionKey);
   disk.recoverySession=sessionId;disk.recoveryAt=new Date().toISOString();
   const raw=JSON.stringify(disk);if(window.arRecoveryStorage)window.arRecoveryStorage.write(localStorage,sessionKey,raw,{expectedRaw:lastWrittenRaw});else{if(localStorage.getItem(sessionKey)!==lastWrittenRaw)throw Error('The recovery writer changed.');localStorage.setItem(sessionKey,raw);}
   lastWrittenRaw=localStorage.getItem(sessionKey);
   if(leaseHeld)sessionStorage.setItem(DURABLE,sessionId);
   // Older clients/tests can still read the mirror. No v2 writer relies on it.
   // The plain v1 compatibility mirror is optional after this tab's exact
   // durable record succeeded. Never replace it with a packed v2 record.
   // A packed own record must not immediately refill the quota with a full mirror.
   if(localStorage.getItem(sessionKey)===raw)try{if(!mirror||parseDisk(mirror)){if(mirror!==previous&&(!previous||JSON.stringify(parseDisk(previous))!==mirror))preserveLegacy(mirror);localStorage.setItem(STORAGE,raw);}}catch{}
   if(storageError.startsWith('Device recovery'))storageError='';
   return true;
  }catch{storageProblem();return false;}
 };
 // A prior slot is reusable only after this protocol recorded a successful
 // locked write. Legacy copied session pointers alone never grant ownership.
 function sameRecoveryApartFromTimestamp(a,b){
  const left=parseDisk(a),right=parseDisk(b);if(!left||!right)return false;
  delete left.recoveryAt;delete right.recoveryAt;
  const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);
  return canonical(left)===canonical(right);
 }
 function beginWriter(candidate=null){
  if(!pageActive||leaseHeld)return;
  const generation=++writerGeneration;writerReady=false;
  const independent=()=>{if(generation!==writerGeneration)return;leaseHeld=false;sessionId=crypto.randomUUID();sessionKey=RECOVERY+sessionId;lastWrittenRaw=null;try{sessionStorage.setItem(SESSION,sessionId);sessionStorage.removeItem(DURABLE);writerReady=true;persist();cue();}catch{storageProblem();}};
  if(!locks){independent();return;}
  const acquire=(id,expected,reusing)=>{
   let request;
   try{request=locks.request(RECOVERY+id,{mode:'exclusive',ifAvailable:true},async lock=>{
    if(generation!==writerGeneration)return;
    const actual=localStorage.getItem(RECOVERY+id);
    if(!lock||actual!==expected&&(!reusing||!sameRecoveryApartFromTimestamp(actual,expected))){if(reusing){acquire(crypto.randomUUID(),null,false);return;}independent();return;}
    sessionId=id;sessionKey=RECOVERY+id;lastWrittenRaw=actual;
    try{sessionStorage.setItem(SESSION,id);if(!reusing)sessionStorage.removeItem(DURABLE);}catch{storageProblem();return;}
    leaseHeld=true;writerReady=true;
    let end;const lifetime=new Promise(resolve=>{end=resolve;releaseLease=resolve;});
    try{persist();cue();await lifetime;}finally{if(releaseLease===end){releaseLease=null;leaseHeld=false;writerReady=false;}}
   });}catch{independent();return;}
   Promise.resolve(request).catch(()=>{if(generation===writerGeneration&&!writerReady)independent();});
  };
  if(candidate&&parseDisk(candidate.raw))acquire(candidate.id,candidate.raw,true);else acquire(crypto.randomUUID(),null,false);
 }
 function suspendWriter(){pageActive=false;writerReady=false;leaseHeld=false;writerGeneration++;const release=releaseLease;releaseLease=null;if(release)release();}
 window.addEventListener('pageshow',event=>{if(event.persisted){pageActive=true;beginWriter(lastWrittenRaw===null?null:{id:sessionId,raw:lastWrittenRaw});}});
 const activeDoc=p=>{const id=own(p).local.active;return id?disk.documents[id]:null};
 const safeURL=url=>{try{const u=new URL(url,location.origin);return ['http:','https:'].includes(u.protocol)?u.href:null}catch{return null}};
 // Operations this window sent: their change events are this window's own echo and need no re-read.
 const ownOps=new Set();
 const magazineSelection=d=>({storyId:d.owner.storyId,pieceId:d.owner.pieceId,edition:'working'});
 async function magazineRequest(action,body,query){
  if(body?.operationId)ownOps.add(body.operationId);
  const response=await fetch('/api/magazine/working-draft/'+action+(query?'?'+new URLSearchParams(query):''),body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);
  let result;try{result=await response.json()}catch{throw Error('The working draft could not be reached. Your words remain here.')}
  if(!response.ok){const error=Error(result.error||'The working draft could not be saved.');error.code=response.status;throw error}
  if(body)window.nativeDraftCatalog?.mutationSucceeded?.('/api/magazine/working-draft/'+action);
  return result;
 }
 const magazineView=result=>({...result,raw:result.document.text,expected:{workflow:{draft:result.document.hash}},paths:{draft:result.authority.path},context:{records:[]},approvalReview:{blocks:[]}});
 const readDocument=d=>magazineDoc(d)?magazineRequest('read',null,magazineSelection(d)).then(magazineView):request('read?bindingId='+encodeURIComponent(editorIdentity(d).id)+'&parentStudyId='+encodeURIComponent(editorIdentity(d).parentStudyId));
 async function openMagazine({storyId,pieceId,parentStudyId,presentationStage=5}={}){
  if(![5,6,7,8,9,10,11,12].includes(presentationStage))throw Error('Choose a supported Magazine section before opening this work.');
  const p=current();if(!p||p.id!==parentStudyId||typeof storyId!=='string'||typeof pieceId!=='string')throw Error('Choose the exact current story and its registered working draft.');
  const prior=activeDoc(p);if(prior&&editorIdentity(prior).id!==pieceId)window.c3WorkbenchFrame?.closeTool?.();if(prior)leaveActive(p);else if(p.blocks?.length)stashBrowser(p);
  const token=++openEpoch,stage=p.viewedStage,view=p.view,result=magazineView(await magazineRequest('read',null,{storyId,pieceId,edition:'working'}));
  if(current()!==p||token!==openEpoch)return null;
  // A browser buffer may change while its first DEV read is in flight, even if
  // navigation has already made capture() inapplicable. Keep those words first.
  if(!prior&&!activeDoc(p)){const local=own(p).local;local.browser={...(local.browser||{}),blocks:clone(p.blocks),history:clone(p.history||[]),note:clone(p.note)};persist();}
  if(p.viewedStage!==stage||p.view!==view)return null;
  let d=disk.documents[pieceId];
  if(d&&(!magazineDoc(d)||d.owner.storyId!==storyId||d.parentStudyId!==p.id))throw Error('The retained draft belongs to another exact owner. Its words were kept.');
  if(!d){d={owner:clone(result.authority),parentStudyId:p.id,editable:result.editable,unavailableReason:result.unavailableReason,base:clone(result.projection),blocks:projectBlocks(result.projection),expected:clone(result.expected),serverRaw:result.raw,paths:result.paths,context:result.context,serverHistory:result.history,approvalReview:{blocks:[]},history:[],note:null,sequence:0,status:'Saved to working file'};d.signature=JSON.stringify(d.blocks);disk.documents[pieceId]=d;}
  else if(!d.pending&&!operationsFor(d.base,d.blocks).length){adoptServer(d,result);d.blocks=projectBlocks(result.projection);d.signature=JSON.stringify(d.blocks);d.status='Saved to working file';delete d.error;}
  else if(d.expected?.workflow?.draft!==result.document.hash){d.status='Conflict';d.error='The saved draft changed. Your earlier words are retained for comparison.';}
  d.editable=result.editable;d.unavailableReason=result.unavailableReason;d.supportedNativeOperations=clone(result.supportedNativeOperations||[]);own(p).live.opened=pieceId;activate(p,d,false,presentationStage);return currentProof();
 }
 // The owner reindexes projection IDs after structural edits. Reconcile only a
 // proven exact save, by submitted order/wording; never rebuild the live DOM.
 function reconcileMagazineSave(d,result){
  const submitted=d.pending,projection=projectBlocks(result.projection);
  validateResult(d,result);
  if(result.raw!==submitted.request.content||!sameWriting(submitted.blocks,projection))throw Object.assign(Error('The saved draft changed before confirmation. Your words remain retained for comparison.'),{code:409});
  const ids=new Map(submitted.blocks.map((block,i)=>[block.id,projection[i].id]));
  // Deleted old IDs must not alias a different paragraph at its new ordinal in
  // a retained local Undo/typing snapshot. Restoring one creates a new passage.
  for(const row of d.base)if(!ids.has(row.id))ids.set(row.id,uuid());
  const remap=blocks=>{for(const block of blocks||[])if(ids.has(block.id))block.id=ids.get(block.id);};
  const snapshot=value=>{if(!value)return;remap(value.blocks);if(value.note&&ids.has(value.note.anchor))value.note.anchor=ids.get(value.note.anchor);};
  snapshot(d);for(const row of d.history||[])snapshot(row);
  const p=state.projects.find(p=>p.id===d.parentStudyId);
  if(p&&activeDoc(p)===d){
   snapshot(p);for(const row of p.history||[])snapshot(row);
   if(current()===p){
    if(isDraft(p))for(const node of document.querySelectorAll('#manuscript [data-block]'))if(ids.has(node.dataset.block))node.dataset.block=ids.get(node.dataset.block);
    if(ids.has(activeBlock))activeBlock=ids.get(activeBlock);if(ids.has(keyboardBlock))keyboardBlock=ids.get(keyboardBlock);
    if(selected){if(ids.has(selected.anchor))selected.anchor=ids.get(selected.anchor);if(ids.has(selected.endAnchor))selected.endAnchor=ids.get(selected.endAnchor);}
    if(typingSession?.project===p.id)snapshot(typingSession);
   }
  }
  d.signature=JSON.stringify(d.blocks);adoptServer(d,result);if(p)syncMagazineContext(p,d,result);
  if(p&&activeDoc(p)===d){p.originalNotes=draftNotes(d);saveBrowser();}
 }
 async function flushMagazine(d,retry=false){
  if(d.pendingUndo){const p=state.projects.find(p=>p.id===d.parentStudyId);if(p)return undoMagazine(p,d.pendingUndo.request.undoOperationId);return;}
  const id=d.owner.pieceId;clearTimeout(timers.get(id));if(inflight.has(id)||!retry&&['Conflict','Recover save','Save unavailable'].includes(d.status))return;
  if(!d.editable){
   // Opening another section flushes the retained owner, even when no words
   // changed. A read-only no-op is clean; pending or changed words still refuse.
   let clean=false;try{clean=!d.pending&&!d.rejectedPaste&&!operationsFor(d.base,d.blocks).length;}catch{}
   if(clean){d.status='Saved to working file';delete d.error;persist();cue();return;}
   d.status='Save unavailable';d.error=d.unavailableReason||'Magazine is read-only.';persist();cue();updateRecovery(d);return;
  }
  let submitted=d.pending?.sequence;
  inflight.add(id);
  try{
   if(!d.pending){const operations=operationsFor(d.base,d.blocks);if(!operations.length){d.status='Saved to working file';return;}if(d.rejectedPaste)throw Error('Rich paste is retained locally; it has not changed the working draft.');
    submitted=d.sequence;
    const prepared=await magazineRequest('prepare',{...magazineSelection(d),expectedHash:d.expected.workflow.draft,operations});
    if(d.sequence!==submitted){d.status='Unsaved changes';schedule(d);return;}
    d.pending={request:{...magazineSelection(d),content:prepared.content,expectedHash:prepared.expectedHash,operationId:uuid()},sequence:submitted,blocks:clone(d.blocks),createdAt:new Date().toISOString()};persist();
   }
   d.status='Saving…';cue();const saved=await magazineRequest('save',d.pending.request);if(saved.proposed)throw Error('These words await the author’s decision; the current draft was not changed.');
   const result=await readDocument(d);reconcileMagazineSave(d,result);delete d.pending;delete d.error;d.savedAt=new Date().toISOString();
   if(d.sequence===submitted)d.status='Saved to working file';
   else{d.status='Unsaved changes';schedule(d);}
  }catch(error){d.status=error.code===409?'Conflict':'Recover save';d.retryable=!error.code||error.code>=500;d.error=error.message;}
  finally{inflight.delete(id);persist();cue();if(activeDoc(current())===d&&isDraft(current()))updateRecovery(d);}
 }
 async function undoMagazine(p,operationId,presentationStage=5){
  presentationStage=activeDoc(p)?.pendingUndo?.presentationStage===9?9:presentationStage;const presentationEpoch=openEpoch;
  const d=activeDoc(p),id=d.owner.pieceId;if(isDraft(p))capture(p);if(d.pending||inflight.has(id)||operationsFor(d.base,d.blocks).length)throw Error('Save or resolve your local changes before Undo.');
  if(!d.pendingUndo&&!d.serverHistory.some(row=>row.operationId===operationId&&row.canUndo))throw Error('That saved edit cannot be undone against the current draft.');
  if(d.pendingUndo&&d.pendingUndo.request.undoOperationId!==operationId)throw Error('Finish the retained exact Undo before another one.');
  d.pendingUndo||={request:{...magazineSelection(d),undoOperationId:operationId,operationId:uuid()},sequence:d.sequence,...(presentationStage===9?{presentationStage:9}:{})};persist();
  const sequence=d.pendingUndo.sequence;inflight.add(id);d.status='Restoring…';cue(p);
  try{
   await magazineRequest('undo',d.pendingUndo.request);
   const result=await readDocument(d);delete d.pendingUndo;if(d.sequence!==sequence){d.status='Conflict';d.error='Your local words changed during Undo and remain retained.';persist();return;}
   adoptServer(d,result);d.blocks=projectBlocks(result.projection);d.signature=JSON.stringify(d.blocks);d.status='Saved to working file';d.history=[];d.note=null;delete d.error;if(d.magazineMoveOperationId===operationId)delete d.magazineMoveOperationId;if(presentationStage===9&&activeDoc(p)===d){p.blocks=clone(d.blocks);p.history=clone(d.history);p.note=clone(d.note);p.originalNotes=draftNotes(d);saveBrowser();}persist();if(syncMagazineContext(p,d,result)){persist();return;}if(current()===p&&(presentationStage!==9||p.view==='record'&&p.viewedStage===9&&openEpoch===presentationEpoch))activate(p,d,false,presentationStage);
  }catch(error){d.status=error.code===409?'Conflict':'Recover save';d.retryable=!error.code||error.code>=500;d.error=error.message;persist();}
  finally{inflight.delete(id);cue(p);if(current()===p)updateRecovery(d);}
 }

 // Arrange proposes only a verified native move, then reuses the same retained
 // pending request, CAS save, reconciliation and exact owner Undo as writing.
 function magazineArrangeState(){
  const p=current(),d=supported(p)?activeDoc(p):null;if(!magazineDoc(d))return null;
  let dirty=true;try{dirty=!!d.pending||!!d.pendingUndo||d.status!=='Saved to working file'||!!operationsFor(d.base,d.blocks).length}catch{}
  return {...currentProof(),dirty,status:d.status,canAnnotate:d.supportedNativeOperations?.includes('photoAnnotation')===true,canCredits:d.supportedNativeOperations?.includes('articleCredits')===true,canDescribe:d.supportedNativeOperations?.includes('photoDescription')===true,canFocus:d.supportedNativeOperations?.includes('photoFocus')===true,canAspect:d.supportedNativeOperations?.includes('photoAspect')===true,canReplace:d.supportedNativeOperations?.includes('photoReplace')===true,canInsertAsset:d.supportedNativeOperations?.includes('photoInsertAsset')===true,canReplaceAsset:d.supportedNativeOperations?.includes('photoReplaceAsset')===true,canRetry:!!d.pending?.arrangement||d.pendingUndo?.presentationStage===9,busy:inflight.has(d.owner.pieceId),canUndo:!dirty&&!inflight.has(d.owner.pieceId)&&!!d.magazineMoveOperationId&&d.serverHistory.some(h=>h.operationId===d.magazineMoveOperationId&&h.canUndo)};
 }
 let magazineContextLease=null;
 function magazineContextActive(p,d){const lease=magazineContextLease,held=lease&&contextHolds.get(lease.bufferToken);return !!(lease&&held&&lease.isCurrent()&&held.parentStudyId===p.id&&held.bindingId===editorIdentity(d)?.id&&held.node===document.getElementById('manuscript')&&held.node?.isConnected&&current()===p&&activeDoc(p)===d);}
 function beginMagazineContext({bufferToken,isCurrent}={}){const p=current(),d=activeDoc(p),held=contextHolds.get(bufferToken);if(!magazineDoc(d)||!held||typeof isCurrent!=='function'||!isCurrent()||held.bindingId!==editorIdentity(d).id||held.parentStudyId!==p.id||held.node!==document.getElementById('manuscript')||held.draftHash!==d.expected.workflow.draft)throw Error('Retain this exact article before opening its arrangement.');if(magazineContextLease)throw Error('Another arrangement context is already open.');const lease={bufferToken,isCurrent};magazineContextLease=lease;return ()=>{if(magazineContextLease===lease)magazineContextLease=null;};}
 function syncMagazineContext(p,d,result){
  if(!magazineContextActive(p,d))return false;const held=contextHolds.get(magazineContextLease.bufferToken),editor=held.node,next=projectBlocks(result.projection),nodes=[...editor.children],prior=nodes.map(node=>({tag:node.tagName.toLowerCase(),html:node.innerHTML})),used=new Set(),live=held.range?.commonAncestorContainer,preferred=live&&(live.nodeType===1?live:live.parentElement)?.closest('[data-block]');
  const take=block=>{let index=prior.findIndex((old,i)=>!used.has(i)&&nodes[i]===preferred&&old.tag===block.tag&&old.html===block.html);if(index<0)index=prior.findIndex((old,i)=>!used.has(i)&&old.tag===block.tag&&old.html===block.html);if(index>=0){used.add(index);const node=nodes[index];node.dataset.block=block.id;return node;}const shell=document.createElement('div');shell.innerHTML=blockHTML(block);return shell.firstElementChild;};
  const children=next.map(take);for(let i=0;i<children.length;i++)if(editor.children[i]!==children[i])editor.insertBefore(children[i],editor.children[i]||null);for(const node of [...editor.children])if(!children.includes(node))node.remove();
  d.blocks=clone(next);d.signature=JSON.stringify(d.blocks);p.blocks=clone(next);p.history=clone(d.history||[]);p.note=clone(d.note||null);p.originalNotes=draftNotes(d);held.draftHash=result.expected.workflow.draft;held.sequence=d.sequence;saveBrowser();return true;
 }
 function magazineMoveContext(input){
  const p=current(),d=supported(p)?activeDoc(p):null;
  if(!magazineDoc(d)||!(p.view==='record'&&p.viewedStage===9||magazineContextActive(p,d))||input?.parentStudyId!==p.id||input.storyId!==d.owner.storyId||input.pieceId!==d.owner.pieceId||input.sequence!==(d.sequence||0)||!d.editable)throw Error('Open the current editable article in Arrange before changing a photo.');
  if(inflight.has(d.owner.pieceId))throw Error('Wait for the current save before changing a photo.');
  return {p,d,id:d.owner.pieceId};
 }
 // Unsaved ancillary wording belongs to this editor's browser recovery,
 // separately keyed per tab so an older writing tab cannot replace it.
 // It is never a saved manuscript, approval, history or another file authority.
 function magazineWordingContext(input){const p=current(),d=supported(p)?activeDoc(p):null;if(!magazineDoc(d)||input?.parentStudyId!==p.id||input.storyId!==d.owner.storyId||input.pieceId!==d.owner.pieceId)throw Error('Open this exact current article to recover its unfinished words.');return {p,d};}
 function magazineWordingKey(p,d){const key='ar-study-output-browser-client-v1';let client;try{client=sessionStorage.getItem(key);if(!client){client=uuid();sessionStorage.setItem(key,client);}if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(client))throw Error();}catch{throw Error('Browser recovery is unavailable. Keep this window open.');}return STORAGE+':magazine-wording:'+client+':'+encodeURIComponent(JSON.stringify([p.id,d.owner.storyId,d.owner.pieceId,d.owner.path]));}
 function validWordingDraft(value,p,d){const string=(s,max)=>typeof s==='string'&&s.length<=max,hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);return value?.schema==='ar-create.magazine-wording-browser-draft.v1'&&value.parentStudyId===p.id&&value.owner?.storyId===d.owner.storyId&&value.owner.pieceId===d.owner.pieceId&&value.owner.path===d.owner.path&&typeof value.token==='string'&&/^[a-f0-9-]{36}$/i.test(value.token)&&hash(value.expectedHash)&&Number.isSafeInteger(value.sequence)&&value.sequence>=0&&string(value.artifactId,256)&&hash(value.revision)&&(value.kind==='photo-annotation'?hash(value.placementId)&&string(value.blockId,256)&&hash(value.blockHash)&&string(value.values?.caption,8000)&&string(value.values?.credit,2000):value.kind==='article-credits'&&string(value.values?.text,48000));}
 function readWordingDraft(p,d){const key=magazineWordingKey(p,d);let text;try{text=localStorage.getItem(key);}catch{throw Error('Browser recovery cannot be read. Keep this window open.');}if(text===null)return {key,value:null};let value;try{value=JSON.parse(text);}catch{throw Error('Retained browser words need review. Keep this window open.');}if(!validWordingDraft(value,p,d))throw Error('Retained browser words belong to another or incomplete article reference.');return {key,value};}
 function getMagazineWordingDraft(input){const {p,d}=magazineWordingContext(input);return clone(readWordingDraft(p,d).value);}
 function retainMagazineWordingDraft(input){const {p,d}=magazineWordingContext(input);if(!(p.view==='record'&&p.viewedStage===9||magazineContextActive(p,d))||!d.editable)throw Error('Open this current article in Arrange to retain unfinished words.');
  const {key,value:previous}=readWordingDraft(p,d);if((previous?.token??null)!==(input.expectedToken??null))throw Error('Newer retained words already exist. Keep both versions for review.');
  if(previous){if(!['kind','expectedHash','sequence','artifactId','revision','placementId','blockId','blockHash'].every(key=>(previous[key]??null)===(input[key]??null)))throw Error('Review or discard retained words before editing another position.');}
  else if(input.expectedHash!==d.expected?.workflow?.draft||input.sequence!==(d.sequence||0))throw Error('The current article changed. Keep these unfinished words for review.');
  const value={schema:'ar-create.magazine-wording-browser-draft.v1',parentStudyId:p.id,owner:{storyId:d.owner.storyId,pieceId:d.owner.pieceId,path:d.owner.path},token:uuid(),kind:input.kind,expectedHash:input.expectedHash,sequence:input.sequence,artifactId:input.artifactId,revision:input.revision,...(input.kind==='photo-annotation'?{placementId:input.placementId,blockId:input.blockId,blockHash:input.blockHash}:{}),values:clone(input.values)};
  if(!validWordingDraft(value,p,d))throw Error('These unfinished words exceed browser recovery limits. Keep this window open.');const bytes=JSON.stringify(value);try{localStorage.setItem(key,bytes);if(localStorage.getItem(key)!==bytes)throw Error();}catch{throw Error('Your words could not be retained on this device. Keep this window open.');}return clone(value);
 }
 function clearMagazineWordingDraft(input){const {p,d}=magazineWordingContext(input),{key,value}=readWordingDraft(p,d);if((value?.token??null)!==(input.expectedToken??null))throw Error('Newer retained words already exist. Review them before discarding.');try{localStorage.removeItem(key);if(localStorage.getItem(key)!==null)throw Error();}catch{throw Error('Retained words could not be cleared. Keep this window open.');}return null;}
 const magazineCreditLine=(value,max)=>typeof value==='string'&&value.length<=max&&value.isWellFormed()&&value===value.trim()&&!/[\x00-\x1f\x7f]/.test(value);
 const magazineAnnotationOK=value=>value===null||value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===2&&Object.hasOwn(value,'caption')&&Object.hasOwn(value,'credit')&&magazineCreditLine(value.caption,4000)&&magazineCreditLine(value.credit,1000);
 const magazineCreditsOK=value=>value===null||Array.isArray(value)&&value.length<=24&&value.every(line=>magazineCreditLine(line,1000)&&line.length>0);
 const annotateMagazinePlacement=input=>changeMagazineAnnotation(input,false),saveMagazineCredits=input=>changeMagazineAnnotation(input,true);
 async function changeMagazineAnnotation(input,credits){
  const {p,d,id}=magazineMoveContext(input),hash=d.expected?.workflow?.draft,sequence=d.sequence||0,epoch=openEpoch,HEX=/^[a-f0-9]{64}$/,field=credits?'credits':'annotation',kind=credits?'articleCredits':'photoAnnotation',value=input[field];
  const keys=['parentStudyId','storyId','pieceId','sequence','expectedHash','revision','artifactId',field,...(credits?[]:['placementId','blockId'])];
  if(Object.keys(input).some(key=>!keys.includes(key))||!(credits?magazineArrangeState()?.canCredits&&magazineCreditsOK(value):magazineArrangeState()?.canAnnotate&&magazineAnnotationOK(value))||input.expectedHash!==hash||!HEX.test(input.revision||'')||typeof input.artifactId!=='string'||!input.artifactId||!credits&&(!HEX.test(input.placementId||'')||typeof input.blockId!=='string'||!d.base.some(block=>block.id===input.blockId))||magazineArrangeState().dirty||d.rejectedPaste)throw Error('Save or resolve the current article before changing its captions or credits.');
  const unchanged=()=>current()===p&&activeDoc(p)===d&&(p.view==='record'&&p.viewedStage===9||magazineContextActive(p,d))&&openEpoch===epoch&&(d.sequence||0)===sequence&&d.expected?.workflow?.draft===hash&&!d.pending&&!d.pendingUndo&&!d.rejectedPaste&&!operationsFor(d.base,d.blocks).length;
  const preparing=credits?'Preparing credits…':'Preparing caption and credit…';inflight.add(id);d.status=preparing;cue(p);
  try{
   const query={storyId:input.storyId,pieceId:input.pieceId,expectedHash:hash,revision:input.revision,[field]:JSON.stringify(value),...(credits?{}:{placementId:input.placementId})};
   const planURL='/api/review/magazine-media/'+(credits?'credits-plan':'annotation-plan')+'?'+new URLSearchParams(query);if(planURL.length>12000)throw Error('These captions or credits are too long to prepare here. Your words are kept; shorten them before saving.');
   const response=await fetch(planURL),plan=await response.json();if(!response.ok||!unchanged())throw Error('The article changed before this wording could be prepared. Your entered words remain retained.');
   const op=plan?.operations?.[0],owner=plan?.ownerRef;
   const equal=credits?JSON.stringify(op?.credits)===JSON.stringify(value):op?.annotation===null?value===null:op?.annotation?.caption===value?.caption&&op?.annotation?.credit===value?.credit;
   if(plan?.schema!=='ar-create.magazine-placement-plan.v1'||plan.expectedHash!==hash||plan.revision!==input.revision||!HEX.test(plan.scope||'')||!HEX.test(plan.expectedContentHash||'')||owner?.projectId!==d.owner.storyId||owner.pieceId!==d.owner.pieceId||owner.editionId!=='working'||owner.artifactId!==input.artifactId||owner.hash!==hash||!Array.isArray(plan.operations)||plan.operations.length!==1||op.kind!==kind||!equal||!(credits?magazineCreditsOK(op.credits):magazineAnnotationOK(op.annotation))||Object.keys(op).some(key=>!(credits?['kind','credits']:['kind','id','seenBlockHash','annotation']).includes(key))||!Array.isArray(plan.placementIds)||new Set(plan.placementIds).size!==plan.placementIds.length||!plan.placementIds.every(v=>HEX.test(v))||!credits&&(op.id!==input.blockId||op.seenBlockHash!==d.base.find(block=>block.id===input.blockId)?.blockHash||!plan.placementIds.includes(input.placementId)))throw Error('The prepared wording belongs to a different article or photo position.');
   const prepared=await magazineRequest('prepare',{...magazineSelection(d),expectedHash:hash,operations:plan.operations});
   if(!unchanged()||prepared?.selection?.storyId!==d.owner.storyId||prepared.selection.pieceId!==d.owner.pieceId||prepared.selection.edition!=='working'||prepared.expectedHash!==hash||typeof prepared.content!=='string'||prepared.content.length>2*1024*1024||!crypto.subtle)throw Error('The writing owner could not confirm this exact caption or credit.');
   const contentHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prepared.content)))].map(b=>b.toString(16).padStart(2,'0')).join('');if(contentHash!==plan.expectedContentHash||!unchanged())throw Error('The prepared article changed. Keep your entered words and review the current article.');
   d.sequence=sequence+1;d.magazineMoveOperationId=uuid();d.pending={request:{...magazineSelection(d),content:prepared.content,expectedHash:hash,operationId:d.magazineMoveOperationId},sequence:d.sequence,blocks:clone(d.blocks),createdAt:new Date().toISOString(),arrangement:true};d.status='Unsaved changes';persist();saveBrowser();
  }catch(error){if(!d.pending&&d.status===preparing)d.status='Saved to working file';throw error;}
  finally{inflight.delete(id);persist();cue(p);}
  await flushMagazine(d,true);if(current()===p&&activeDoc(p)===d&&p.view==='record'&&p.viewedStage===9){saveBrowser();render();window.dispatchEvent(new CustomEvent('magazine-arrangement-saved',{detail:currentProof()}));}return magazineArrangeState();
 }
 const describeMagazinePlacement=input=>changeMagazinePlacement(input,'description');
 const moveMagazinePlacement=input=>changeMagazinePlacement(input,'move'),focusMagazinePlacement=input=>changeMagazinePlacement(input,'focus'),aspectMagazinePlacement=input=>changeMagazinePlacement(input,'aspect'),replaceMagazinePlacement=input=>changeMagazinePlacement(input,'replace'),replaceMagazineAsset=input=>changeMagazinePlacement(input,'library');
 async function insertMagazineAsset(input){
  const {p,d,id}=magazineMoveContext(input),hash=d.expected?.workflow?.draft,sequence=d.sequence||0,epoch=openEpoch,HEX=/^[a-f0-9]{64}$/;
  if(!magazineArrangeState()?.canInsertAsset||magazineArrangeState().dirty||magazineArrangeState().busy||d.pendingUndo||d.rejectedPaste||input.expectedHash!==hash||!HEX.test(input.anchorHash||'')||Object.keys(input).some(k=>!['parentStudyId','storyId','pieceId','sequence','expectedHash','anchorId','anchorHash','assetRootId','assetSourceId','assetRevision','assetHash','description'].includes(k)))throw Error('Save or resolve this exact article before placing a photograph.');
  const anchor=d.base.find(b=>b.id===input.anchorId);if(!anchor||anchor.blockHash!==input.anchorHash)throw Error('The chosen paragraph changed. Refresh the article.');
  const unchanged=()=>current()===p&&activeDoc(p)===d&&(p.view==='record'&&p.viewedStage===9||magazineContextActive(p,d))&&openEpoch===epoch&&(d.sequence||0)===sequence&&d.expected?.workflow?.draft===hash&&!d.pending&&!d.pendingUndo&&!d.rejectedPaste&&!operationsFor(d.base,d.blocks).length;
  inflight.add(id);d.status='Preparing photo change…';cue(p);
  try{
   const op={kind:'photoInsertAsset',id:input.anchorId,seenBlockHash:input.anchorHash,rootId:input.assetRootId,sourceId:input.assetSourceId,revision:input.assetRevision,sourceHash:input.assetHash,description:input.description};
   const prepared=await magazineRequest('prepare',{...magazineSelection(d),expectedHash:hash,operations:[op]});
   if(!unchanged()||prepared?.selection?.storyId!==d.owner.storyId||prepared.selection.pieceId!==d.owner.pieceId||prepared.selection.edition!=='working'||prepared.expectedHash!==hash||typeof prepared.content!=='string'||prepared.content.length>2*1024*1024||!Array.isArray(prepared.projection)||prepared.projection.length!==d.base.length+1)throw Error('The article changed while placing this photo. Your words were kept.');
   const priorRows=prepared.projection.filter(row=>d.base.some(prior=>prior.id===row.id));if(priorRows.length!==d.base.length||priorRows.some((row,i)=>row.id!==d.base[i].id||row.raw!==d.base[i].raw||row.blockHash!==d.base[i].blockHash)||new Set(prepared.projection.map(row=>row.id)).size!==prepared.projection.length)throw Error('The prepared photograph changed existing words or identities. Refresh the article.');
   d.blocks=projectBlocks(prepared.projection);d.signature=JSON.stringify(d.blocks);p.blocks=clone(d.blocks);d.sequence=sequence+1;d.magazineMoveOperationId=uuid();d.pending={request:{...magazineSelection(d),content:prepared.content,expectedHash:hash,operationId:d.magazineMoveOperationId},sequence:d.sequence,blocks:clone(d.blocks),createdAt:new Date().toISOString(),arrangement:true};d.status='Unsaved changes';persist();saveBrowser();
  }catch(error){if(!d.pending&&d.status==='Preparing photo change…')d.status='Saved to working file';throw error;}
  finally{inflight.delete(id);persist();cue(p);}
  await flushMagazine(d,true);if(current()===p&&activeDoc(p)===d&&p.view==='record'&&p.viewedStage===9){saveBrowser();render();window.dispatchEvent(new CustomEvent('magazine-arrangement-saved',{detail:currentProof()}));}return magazineArrangeState();
 }
 async function changeMagazinePlacement(input,mode){
  const description=mode==='description',focus=mode==='focus',aspect=mode==='aspect',replace=mode==='replace',library=mode==='library',photoChange=description||focus||aspect||replace||library;
  const {p,d,id}=magazineMoveContext(input),hash=d.expected?.workflow?.draft,sequence=d.sequence||0,epoch=openEpoch,HEX=/^[a-f0-9]{64}$/;
  if(description&&(!magazineArrangeState()?.canDescribe||Object.keys(input).some(key=>!['parentStudyId','storyId','pieceId','sequence','expectedHash','revision','placementId','blockId','artifactId','description'].includes(key))||typeof input.description!=='string'||input.description.length>2000||!input.description.isWellFormed()||input.description!==input.description.trim()||/[\x00-\x1f\x7f%]/.test(input.description)||input.description.includes(' · ')))throw Error('Use a one-line photo description without native separators.');
  if(library&&(!magazineArrangeState()?.canReplaceAsset||Object.keys(input).some(key=>!['parentStudyId','storyId','pieceId','sequence','expectedHash','revision','placementId','blockId','artifactId','assetRootId','assetSourceId','assetRevision','assetHash','description'].includes(key))||!['assetRootId','assetRevision','assetHash'].every(key=>HEX.test(input[key]||''))||!HEX.test(input.assetSourceId||'')&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.assetSourceId||'')||typeof input.description!=='string'||input.description.length>2000||!input.description.isWellFormed()||input.description!==input.description.trim()||/[\x00-\x1f\x7f%]/.test(input.description)||input.description.includes(' · ')))throw Error('Choose a current library photo and an optional one-line description.');
  if(replace&&(!magazineArrangeState()?.canReplace||Object.keys(input).some(key=>!['parentStudyId','storyId','pieceId','sequence','expectedHash','revision','placementId','blockId','artifactId','replacementPlacementId','replacementBlockId','sourceId','sourceHash'].includes(key))||!['replacementPlacementId','sourceId','sourceHash'].every(key=>HEX.test(input[key]||''))||typeof input.replacementBlockId!=='string'||!d.base.some(block=>block.id===input.replacementBlockId)||input.replacementBlockId===input.blockId||input.replacementPlacementId===input.placementId))throw Error('Choose another supported photo already placed in this exact article.');
  if(input.expectedHash!==hash||!HEX.test(input.revision||'')||!HEX.test(input.placementId||'')||typeof input.blockId!=='string'||(!photoChange&&typeof input.beforeId!=='string'||focus&&(!magazineArrangeState()?.canFocus||![input.x,input.y].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1))||aspect&&(!magazineArrangeState()?.canAspect||!['4/3','4/5','1/1'].includes(input.aspect)))||typeof input.artifactId!=='string'||!input.artifactId||d.pendingUndo||!magazineArrangeState()||magazineArrangeState().dirty||d.rejectedPaste)throw Error('Save or resolve the current edits before moving a photo.');
  const unchanged=()=>current()===p&&activeDoc(p)===d&&(p.view==='record'&&p.viewedStage===9||magazineContextActive(p,d))&&openEpoch===epoch&&(d.sequence||0)===sequence&&d.expected?.workflow?.draft===hash&&!d.pending&&!d.pendingUndo&&!d.rejectedPaste&&!operationsFor(d.base,d.blocks).length;
  inflight.add(id);d.status='Preparing photo change…';cue(p);
  try{
   const query={storyId:input.storyId,pieceId:input.pieceId,expectedHash:hash,revision:input.revision,placementId:input.placementId,...(description?{description:input.description}:focus?{x:input.x,y:input.y}:aspect?{aspect:input.aspect}:replace?{replacementPlacementId:input.replacementPlacementId,sourceId:input.sourceId,sourceHash:input.sourceHash}:library?{assetRootId:input.assetRootId,assetSourceId:input.assetSourceId,assetRevision:input.assetRevision,assetHash:input.assetHash,description:input.description}:{beforeId:input.beforeId})};
   const response=await fetch('/api/review/magazine-media/'+(description?'description-plan':focus?'focus-plan':aspect?'aspect-plan':replace?'replace-plan':library?'library-replace-plan':'move-plan')+'?'+new URLSearchParams(query));let plan;try{plan=await response.json()}catch{throw Error('The photo move could not be prepared. Reopen the article and try again.')}
   if(!response.ok)throw Error('This photo position changed. Refresh the article before moving it.');
   if(!unchanged())throw Error('The current work changed while preparing the move. Your words were kept.');
   const op=plan?.operations?.[0],owner=plan?.ownerRef;
   if(plan?.schema!=='ar-create.magazine-placement-plan.v1'||plan.expectedHash!==hash||plan.revision!==input.revision||!HEX.test(plan.scope||'')||!HEX.test(plan.expectedContentHash||'')||owner?.projectId!==d.owner.storyId||owner.pieceId!==d.owner.pieceId||owner.editionId!=='working'||owner.artifactId!==input.artifactId||owner.hash!==hash||!Array.isArray(plan.operations)||plan.operations.length!==1||op.kind!==(description?'photoDescription':focus?'photoFocus':aspect?'photoAspect':replace?'photoReplace':library?'photoReplaceAsset':'move')||Object.keys(op).some(k=>!(description?['kind','id','seenBlockHash','description']:focus?['kind','id','seenBlockHash','x','y']:aspect?['kind','id','seenBlockHash','aspect']:replace?['kind','id','seenBlockHash','replacementId','seenReplacementHash']:library?['kind','id','seenBlockHash','rootId','sourceId','revision','sourceHash','description']:['kind','id','beforeId']).includes(k))||op.id!==input.blockId||(photoChange?((description?op.description!==input.description:focus?(op.x!==input.x||op.y!==input.y):aspect?op.aspect!==input.aspect:false)||op.seenBlockHash!==d.base.find(b=>b.id===op.id)?.blockHash||plan.placementIds?.length!==1):op.beforeId!==input.beforeId)||!Array.isArray(plan.placementIds)||!plan.placementIds.includes(input.placementId)||new Set(plan.placementIds).size!==plan.placementIds.length||!plan.placementIds.every(v=>HEX.test(v)))throw Error('The prepared move belongs to a different photo position. Refresh the article.');
   if(replace&&(plan.replacementPlacementId!==input.replacementPlacementId||plan.sourceId!==input.sourceId||plan.sourceHash!==input.sourceHash||op.replacementId!==input.replacementBlockId||op.seenReplacementHash!==d.base.find(block=>block.id===input.replacementBlockId)?.blockHash))throw Error('The prepared photo belongs to a different occurrence or source. Refresh the article.');
   if(library&&(op.rootId!==input.assetRootId||op.sourceId!==input.assetSourceId||op.revision!==input.assetRevision||op.sourceHash!==input.assetHash||op.description!==input.description))throw Error('The prepared photo belongs to a different library image or description. Refresh the photos.');
   const blocks=clone(d.blocks),at=blocks.findIndex(b=>b.id===op.id);if(at<0||!photoChange&&(!blocks.some(b=>b.id===op.beforeId)||op.id===op.beforeId))throw Error('The article position changed. Refresh before moving the photo.');
   if(!photoChange){const moved=blocks.splice(at,1)[0];blocks.splice(blocks.findIndex(b=>b.id===op.beforeId),0,moved);}
   const prepared=await magazineRequest('prepare',{...magazineSelection(d),expectedHash:hash,operations:plan.operations});
   if(!unchanged())throw Error('The current work changed while preparing the move. Your words were kept.');
   if(prepared?.selection?.storyId!==d.owner.storyId||prepared.selection.pieceId!==d.owner.pieceId||prepared.selection.edition!=='working'||prepared.expectedHash!==hash||typeof prepared.content!=='string'||prepared.content.length>2*1024*1024||!crypto.subtle)throw Error('The working owner could not confirm this exact photo move.');
   const contentHash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(prepared.content)))].map(b=>b.toString(16).padStart(2,'0')).join('');
   if(contentHash!==plan.expectedContentHash||!unchanged())throw Error('The prepared article changed. Refresh before moving the photo.');
   d.blocks=blocks;d.signature=JSON.stringify(blocks);d.sequence=sequence+1;d.magazineMoveOperationId=uuid();
   d.pending={request:{...magazineSelection(d),content:prepared.content,expectedHash:hash,operationId:d.magazineMoveOperationId},sequence:d.sequence,blocks:clone(blocks),createdAt:new Date().toISOString(),arrangement:true};d.status='Unsaved changes';p.blocks=clone(blocks);persist();saveBrowser();
  }catch(error){if(!d.pending&&d.status==='Preparing photo change…')d.status='Saved to working file';throw error;}
  finally{inflight.delete(id);persist();cue(p);}
  await flushMagazine(d,true);
  if(current()===p&&activeDoc(p)===d&&p.view==='record'&&p.viewedStage===9){saveBrowser();render();window.dispatchEvent(new CustomEvent('magazine-arrangement-saved',{detail:currentProof()}));}
  return magazineArrangeState();
 }
 async function retryMagazinePlacement(input){const {p,d}=magazineMoveContext(input);if(!d.pending?.arrangement&&d.pendingUndo?.presentationStage!==9)throw Error('There is no retained photo save to confirm.');await flushMagazine(d,true);if(current()===p&&p.view==='record'&&p.viewedStage===9)render();return magazineArrangeState();}
 async function undoMagazinePlacement(input){const {p,d}=magazineMoveContext(input);if(!magazineArrangeState()?.canUndo)throw Error('Save or resolve the current work before Undo.');await undoMagazine(p,d.magazineMoveOperationId,9);return magazineArrangeState();}

 async function request(route,body,{freshCatalog=false}={}){if(!body&&route.split('?')[0]==='catalog'&&window.nativeDraftCatalog)return window.nativeDraftCatalog.read({fresh:freshCatalog});if(typeof body?.operationId==='string'){ownOps.add(body.operationId);if(ownOps.size>500)ownOps.delete(ownOps.values().next().value)}const response=await fetch('/api/study-draft/'+route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);let result;try{result=await response.json()}catch{throw Error('The working-copy service is unavailable. Your words are retained.')}if(!response.ok){const error=Error(result.error||'The working copy could not be saved.');error.code=response.status;if(result.holder)error.holder=result.holder;throw error}if(body)window.nativeDraftCatalog?.mutationSucceeded?.('/api/study-draft/'+route);return result;}
 async function learnSupported({repaint=true}={}){try{const c=await request('catalog');if(!Array.isArray(c?.drafts))return;if(current())own(current()).live.catalog=c;const ids=new Set([...c.drafts.flatMap(r=>[r.parentStudyKey,r.parentStudyId]),...(c.collections||[]).map(r=>r.parentStudyId)].filter(id=>typeof id==='string'&&id));const changed=ids.size!==known.size||[...ids].some(id=>!known.has(id));known=ids;try{localStorage.setItem(KNOWN,JSON.stringify({ids:[...ids],at:new Date().toISOString()}))}catch{}if(changed&&repaint)render();return changed;}catch{return false}}
 function htmlNode(n){if(!n)return '';if(n.type==='text'){let text=esc(n.text||'');for(const mark of n.marks||[]){if(mark.type==='bold')text='<strong>'+text+'</strong>';else if(mark.type==='italic')text='<em>'+text+'</em>';else if(mark.type==='strike')text='<s>'+text+'</s>';else if(mark.type==='code')text='<code>'+text+'</code>';else if(mark.type==='underline')text='<u>'+text+'</u>';else if(mark.type==='highlight')text='<mark>'+text+'</mark>';else if(mark.type==='link'){const href=safeURL(mark.attrs?.href);if(href)text='<a href="'+esc(href)+'" rel="noopener noreferrer">'+text+'</a>'}}return text}if(n.type==='hardBreak')return '<br>';const words=(n.content||[]).map(htmlNode).join('');return n.type==='paragraph'?'<p>'+words+'</p>':n.type==='heading'?'<h'+Math.max(1,Math.min(3,n.attrs?.level||2))+'>'+words+'</h'+Math.max(1,Math.min(3,n.attrs?.level||2))+'>':n.type==='blockquote'?'<blockquote>'+words+'</blockquote>':n.type==='bulletList'?'<ul>'+words+'</ul>':n.type==='orderedList'?'<ol>'+words+'</ol>':n.type==='listItem'?'<li>'+words+'</li>':words;}
 function readableOpaque(raw){const body=String(raw||'').replace(/%%[\s\S]*?%%/g,'').replace(/<!--[\s\S]*?-->/g,'').trim();if(!body)return {html:'',metadata:true};const inline=text=>esc(text).replace(/\[\[term:[^|\]]+\|([^\]]+)\]\]/g,'$1').replace(/\*\*([^*\n]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_\n]+)__/g,'<strong>$1</strong>').replace(/_([^_\n]+)_/g,'<em>$1</em>').replace(/\*([^*\n]+)\*/g,'<em>$1</em>').replace(/==([^=\n]+)==/g,'<mark title="Retained pending wording">$1</mark>').replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\[([^\]\n]+)\]\([^\)\n]+\)/g,'$1');const html=body.split(/\n\s*\n/).map(part=>{if(/^---\s*$/.test(part))return '<hr>';const h=part.match(/^(#{1,3})\s+([^\n]+)(?:\n([\s\S]*))?$/);if(h)return '<h'+h[1].length+'>'+inline(h[2])+'</h'+h[1].length+'>'+(h[3]?'<p>'+inline(h[3]).replace(/\n/g,'<br>')+'</p>':'');if(part.split('\n').every(line=>/^>\s?/.test(line)))return '<blockquote>'+inline(part.split('\n').map(line=>line.replace(/^>\s?/,'')).join('\n')).replace(/\n/g,'<br>')+'</blockquote>';if(part.split('\n').every(line=>/^[-*]\s/.test(line)))return '<ul>'+part.split('\n').map(line=>'<li>'+inline(line.slice(2))+'</li>').join('')+'</ul>';return '<p>'+inline(part).replace(/\n/g,'<br>')+'</p>'}).join('');const credits=/^\*\*(?:Story\s*Subject|By|Published|Location)\s*:\*\*/i.test(body);return {html:credits?'<details><summary>Story credits</summary>'+html+'</details>':html,metadata:false};}
 const rawOpaqueMatches=(raw,text)=>{const normalized=String(raw||'').replace(/\r\n/g,'\n');return text===normalized||normalized.startsWith('\n')&&text===normalized.slice(1);};
 const legacyOpaqueMatches=(block,row)=>{if(!row||row.safe!==false||block.tag!=='pre'||/<(?!br\s*\/?>)/i.test(block.html||''))return false;const shown=textOf(block).replace(/\u00a0/g,' '),words=String(row.words||'').replace(/\r\n/g,'\n').replace(/\u00a0/g,' ');return rawOpaqueMatches(row.raw||row.words||'',shown)||shown===words;};
 const emptyNativePlaceholder=row=>row.safe===false&&row.words===''&&(!row.raw&&!row.runs?.length||canonicalCreditsRow(row));
 function canonicalCreditsRow(row){const match=/^\s*%%ar-create-credits: ([^\r\n]*)%%\s*$/.exec(String(row.raw||''));if(!match)return false;try{const value=JSON.parse(match[1]);return value!==null&&magazineCreditsOK(value);}catch{return false;}}
 function projectBlocks(projection){const blocks=(projection||[]).filter(row=>!emptyNativePlaceholder(row)).map(row=>{const tag=row.safe===false?'div':row.blockKind==='heading'?'h'+Math.max(1,Math.min(3,row.level||2)):row.blockKind==='blockquote'?'blockquote':'p';const opaque=row.safe===false?readableOpaque(row.raw||row.words||''):null;let html=row.safe===false?opaque.html:row.doc?htmlNode(row.doc):esc(row.words||'').replace(/\n/g,'<br>');if(row.safe!==false&&row.doc){const root=document.createElement('div');root.innerHTML=html;if(root.children.length===1&&['P','H1','H2','H3','BLOCKQUOTE'].includes(root.firstElementChild.tagName))html=root.firstElementChild.innerHTML;if(tag==='blockquote'&&root.firstElementChild?.tagName==='BLOCKQUOTE'){const quote=document.createElement('div');quote.innerHTML=html;if(quote.children.length===1&&quote.firstElementChild.tagName==='P')html=quote.firstElementChild.innerHTML}}return {id:row.id,tag,html,source:'Owned working copy · '+row.id,quote:row.blockKind==='blockquote'||/^['"“]/.test(textOf({html}).trim())&&/['"”]$/.test(textOf({html}).trim()),draftOpaque:row.safe===false,draftNotes:!!row.notes,draftMetadata:!!opaque?.metadata,draftOpaqueVersion:row.safe===false?2:undefined};});return blocks.length?blocks:[{id:uuid(),tag:'p',html:'<br>',source:'Author writing · empty draft',quote:false}];}
 const textOf=b=>{const el=document.createElement('div');el.innerHTML=b.html;el.querySelectorAll('br').forEach(br=>br.replaceWith(document.createTextNode('\n')));return el.textContent||''};
 const blockKind=b=>/^h[1-3]$/.test(b.tag)?'heading':b.tag==='blockquote'?'blockquote':'paragraph';
 function inlineMarks(html){const root=document.createElement('div');root.innerHTML=html;const marks=[];function visit(node,inherited){if(node.nodeType===3){for(let i=0;i<node.textContent.length;i++)marks.push(inherited.slice().sort().join('|'));return}if(node.nodeType!==1)return;const tag=node.tagName.toLowerCase(),next=inherited.slice();const semantic={b:'bold',strong:'bold',i:'italic',em:'italic',u:'underline',s:'strike',strike:'strike',del:'strike',code:'code',mark:'highlight'};if(semantic[tag])next.push(semantic[tag]);if(tag==='a')next.push('link:'+(safeURL(node.getAttribute('href'))||node.getAttribute('href')||''));if(node.hasAttribute('style')){const style=node.getAttribute('style').replace(/\s+/g,' ').trim();if(style)next.push('inline-style:'+style)}if(tag==='font')next.push('font:'+node.outerHTML.slice(0,node.outerHTML.indexOf('>')+1));if(tag==='br'){marks.push(next.sort().join('|'));return}for(const child of node.childNodes)visit(child,next)}for(const node of root.childNodes)visit(node,[]);return marks;}
 function semanticMarks(html){const words=textOf({html}),start=words.length-words.trimStart().length,end=words.trimEnd().length;return inlineMarks(html).slice(start,end);}
 function inlineSupported(prior,block,diff){const baseline=projectBlocks([prior])[0],before=semanticMarks(baseline.html),after=semanticMarks(block.html);if(!diff)return JSON.stringify(before)===JSON.stringify(after);const insertMarks=before[diff.from]??before[diff.from-1]??'',expected=[...before.slice(0,diff.from),...Array(diff.insert.length).fill(insertMarks),...before.slice(diff.to)];return JSON.stringify(expected)===JSON.stringify(after);}
 function minimalDiff(before,after){if(before===after)return null;let from=0;while(from<before.length&&from<after.length&&before[from]===after[from])from++;if(from&&/[\uDC00-\uDFFF]/.test(before[from]||after[from]||''))from--;let oldEnd=before.length,newEnd=after.length;while(oldEnd>from&&newEnd>from&&before[oldEnd-1]===after[newEnd-1]){oldEnd--;newEnd--}if(/[\uDC00-\uDFFF]/.test(before[oldEnd]||after[newEnd]||'')){oldEnd++;newEnd++}return {from,to:oldEnd,insert:after.slice(from,newEnd)};}
 function operationsFor(base,blocks){const placeholderIds=new Set(base.filter(emptyNativePlaceholder).map(row=>row.id));blocks=blocks.filter(block=>{if(!base.some(row=>row.id===block.id)&&textOf(block).trim()==='')return false;if(!placeholderIds.has(block.id))return true;if(textOf(block)==='')return false;throw Error('Words entered in a reserved empty source passage are retained locally. Move them to a new paragraph before saving.');});base=base.filter(row=>!placeholderIds.has(row.id));const originals=new Map(base.map(row=>[row.id,row])),ids=new Set(),currentRows=blocks.map(b=>{const rawWords=textOf(b),prior=originals.get(b.id);return {id:b.id,words:prior?.safe===false?rawWords:rawWords.trim(),rawWords,block:b}});for(const row of currentRows){if(ids.has(row.id))throw Error('A passage identity was duplicated. Your words are retained locally.');ids.add(row.id)}const ops=[],consumed=new Set(),created=new Set();
  // Native Enter joins/splits preserve the parent ID and acquire a child ID.
  for(let i=0;i<currentRows.length-1;i++){const left=currentRows[i],right=currentRows[i+1],prior=originals.get(left.id);if(prior&&prior.safe!==false&&!originals.has(right.id)&&left.rawWords+right.rawWords===prior.words&&blockKind(left.block)===prior.blockKind&&blockKind(right.block)===prior.blockKind){ops.push({kind:'split',id:left.id,at:left.rawWords.length,newId:right.id});consumed.add(left.id);created.add(right.id)}}
  for(let i=0;i<base.length-1;i++){const left=base[i],right=base[i+1],now=currentRows.find(row=>row.id===left.id);if(now&&!ids.has(right.id)&&!consumed.has(left.id)&&left.safe!==false&&right.safe!==false&&(now.words===left.words+right.words||now.words===(left.words+(left.raw?.match(/[ \t\u00a0]+$/)?.[0]||'')+right.words).trim())){ops.push({kind:'join',leftId:left.id,rightId:right.id});consumed.add(left.id);consumed.add(right.id)}}
  for(const row of currentRows){const prior=originals.get(row.id);if(!['p','div','h1','h2','h3','blockquote'].includes(row.block.tag)&&prior?.safe!==false)throw Error('This block format is retained locally but cannot yet be saved through the native draft adapter.');if(!prior){if(created.has(row.id)||!row.words)continue;const raw=(blockKind(row.block)==='heading'?'#'.repeat(Number(row.block.tag.slice(1)))+' ':blockKind(row.block)==='blockquote'?'> ':'')+row.words;ops.push({kind:'insert',id:row.id,beforeId:null,raw});created.add(row.id);continue}if(consumed.has(row.id))continue;if(prior.safe===false){if(row.words!==textOf(projectBlocks([prior])[0])&&!rawOpaqueMatches(prior.raw||prior.words||'',row.words)&&!legacyOpaqueMatches(row.block,prior))throw Error('Protected source formatting changed in “'+String(prior.words||'Working note').slice(0,64)+'”. Your attempted edit is retained locally; the owned file remains unchanged.');continue}const diff=minimalDiff(prior.words||'',row.words);if(!inlineSupported(prior,row.block,diff))throw Error('Inline formatting cannot yet be saved for “'+row.words.slice(0,64)+'”. Your words and formatting are retained locally. Use the existing formatting, or paste words without formatting.');if(diff)ops.push({kind:/\n/.test(diff.insert+(prior.words||'').slice(diff.from,diff.to))?'lineBreakText':'text',id:row.id,...diff,seenBlockHash:prior.blockHash});const kind=blockKind(row.block),level=kind==='heading'?Number(row.block.tag.slice(1)):undefined;if(kind!==prior.blockKind||kind==='heading'&&level!==prior.level){if(diff)throw Error('Save the wording before changing this passage’s format. Your words and format are retained locally.');ops.push({kind:'blockKind',id:row.id,blockKind:kind,...(level?{level}:{}),seenBlockHash:prior.blockHash})}}
  for(const row of base)if(!ids.has(row.id)&&!consumed.has(row.id))ops.push({kind:'delete',id:row.id});
  const resulting=base.map(r=>r.id);for(const op of ops){if(op.kind==='split')resulting.splice(resulting.indexOf(op.id)+1,0,op.newId);else if(op.kind==='join')resulting.splice(resulting.indexOf(op.rightId),1);else if(op.kind==='delete')resulting.splice(resulting.indexOf(op.id),1);else if(op.kind==='insert')resulting.push(op.id)}for(let i=currentRows.length-1;i>=0;i--){const id=currentRows[i].id,beforeId=currentRows[i+1]?.id||null,at=resulting.indexOf(id),next=resulting[at+1]||null;if(next!==beforeId){ops.push({kind:'move',id,beforeId});resulting.splice(at,1);const to=beforeId?resulting.indexOf(beforeId):resulting.length;resulting.splice(to,0,id)}}return ops;
 }
 function capture(p,typed=false){if(applying||!isDraft(p)||activeComposition()?.project===p)return;const d=activeDoc(p);if(!d){const r=own(p);r.local.browser={...(r.local.browser||{}),blocks:clone(p.blocks),history:clone(p.history||[]),note:clone(p.note),savedAt:new Date().toISOString(),autoTyped:!!r.local.browser?.autoTyped||typed&&!r.live.legacyAtOpen};persist();void ensureWorking(p);return;}const blocks=clone(p.blocks),signature=JSON.stringify(blocks);if(signature===d.signature)return;d.blocks=blocks;d.history=clone(p.history||[]);d.note=clone(p.note);d.signature=signature;d.sequence=(d.sequence||0)+1;d.changedAt=new Date().toISOString();if(magazineDoc(d))p.magazineDraft={storyId:d.owner.storyId,pieceId:d.owner.pieceId};else p.ownedDraft={bindingId:editorIdentity(d).id,sequence:d.sequence};if(!['Conflict','Recover save'].includes(d.status)&&!(d.status==='Save unavailable'&&d.pending))d.status='Unsaved changes';persist();saveBrowser();cue(p);schedule(d);}
 const timers=new Map(),inflight=new Set(),contextHolds=new Map();function schedule(d){clearTimeout(timers.get(editorIdentity(d).id));if([...contextHolds.values()].some(hold=>hold.bindingId===editorIdentity(d).id))return;if(['Conflict','Save unavailable','Recover save'].includes(d.status))return;timers.set(editorIdentity(d).id,setTimeout(()=>flush(d),IDLE));}
 function validateResult(d,result){if(magazineDoc(d)){if(result?.authority?.storyId!==d.owner.storyId||result.authority.pieceId!==d.owner.pieceId||!Array.isArray(result.projection)||!result.expected)throw Error('The response belongs to another working draft. Your words are retained.');return;}if(!result?.binding||result.binding.id!==editorIdentity(d).id||result.binding.parentStudyId!==editorIdentity(d).parentStudyId)throw Error('The save response belongs to another working copy. Your local words are retained.');if(!Array.isArray(result.projection)||!result.expected)throw Error('The working copy response is incomplete.');}
 function savedTime(result){return (result.history||[]).filter(h=>h.state==='committed'&&h.afterHash).at(-1)?.modifiedAt||result.binding?.createdAt||new Date().toISOString();}
 function adoptServer(d,result){validateResult(d,result);if(magazineDoc(d)){d.owner=clone(result.authority);d.editable=result.editable;d.unavailableReason=result.unavailableReason;d.supportedNativeOperations=clone(result.supportedNativeOperations||[]);}d.base=clone(result.projection);d.expected=clone(result.expected);d.serverRaw=result.raw;d.serverHistory=clone(result.history||[]);d.paths=clone(result.paths||{});d.context=clone(result.context||{});d.readiness=result.readiness;d.approvalReview=clone(result.approvalReview||{blocks:[]});d.savedAt=savedTime(result);}
 function cue(p=current()){if(!supported(p))return;const d=activeDoc(p),r=own(p);document.querySelectorAll('[data-draft-error]').forEach(el=>{el.textContent=storageError||r.live.error||(el.closest('.draft-bar')?.querySelector('#draft-recovery .draft-error')?'':d?.error)||'';el.hidden=!el.textContent;el.setAttribute('role','alert')});document.querySelectorAll('[data-draft-status]').forEach(el=>{el.textContent=storageError||r.live.error||shownStatus(d);el.setAttribute('role',storageError||r.live.error||d?.error?'alert':'status')});if(isDraft(p)){const saved=document.querySelector('.workbar .saved');if(saved)saved.textContent=storageError||shownStatus(d);document.querySelectorAll('[data-draft-action]').forEach(b=>{if(b.dataset.draftAction==='disk-undo'){let changed=true;try{changed=!!d?.pending||!!d&&operationsFor(d.base,d.blocks).length>0}catch{}b.dataset.blocked=String(!d?.serverHistory?.some(h=>h.canUndo)||changed)}if(b.dataset.draftAction==='history')b.dataset.blocked=String(!d);b.disabled=b.dataset.blocked==='true'||!!d&&inflight.has(editorIdentity(d).id)&&b.dataset.draftAction!=='browser'})}document.querySelectorAll('[data-draft-approve]').forEach(b=>{b.disabled=!approvalClean(p,d)});window.dispatchEvent(new CustomEvent('study-draft-change',{detail:{parentStudyId:p.id,bindingId:editorIdentity(d)?.id||null,dirty:!!d?.pending||!!d&&d.status!=='Saved to working file'}}));}
 const stableRecovery=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
 function spuriousEmptySplits(d,payload){return Array.isArray(payload?.operations)&&payload.operations.length>0&&payload.operations.every(op=>{if(op.kind!=='split'||Object.keys(op).some(key=>!['kind','id','at','newId'].includes(key)))return false;const left=d.base.find(row=>row.id===op.id),right=d.base.find(row=>row.id===op.newId),at=d.blocks.findIndex(block=>block.id===op.id);return left&&left.safe!==false&&emptyNativePlaceholder(right||{})&&op.at===left.words.length&&at>=0&&d.blocks[at+1]?.id===op.newId&&textOf(d.blocks[at])===left.words&&textOf(d.blocks[at+1])==='';});}
 async function reconcileNoopRecovery({bindingId,parentStudyId,operationId,previewOnly=false}={}){
  const p=current(),d=supported(p)?activeDoc(p):null,pending=d?.pending;
  if(!d||editorIdentity(d).id!==bindingId||p.id!==parentStudyId||editorIdentity(d).parentStudyId!==parentStudyId||!pending||pending.request.operationId!==operationId)throw Error('Choose the exact retained save in the current working copy.');
  const unchanged=stableRecovery(d),stillCurrent=()=>current()===p&&activeDoc(p)===d&&stableRecovery(d)===unchanged;
  const eligible=()=>!inflight.has(bindingId)&&(!isDraft(p)||stableRecovery(p.blocks)===stableRecovery(d.blocks))&&!d.rejectedPaste&&pending.sequence===d.sequence&&stableRecovery(pending.blocks)===stableRecovery(d.blocks)&&pending.request.bindingId===bindingId&&pending.request.parentStudyId===parentStudyId&&stableRecovery(pending.request.expected)===stableRecovery(d.expected)&&spuriousEmptySplits(d,pending.request)&&operationsFor(d.base,d.blocks).length===0;
  if(!eligible())throw Error('This retained save needs its existing recovery; no technical no-op was proven.');
  const result=await request('read?bindingId='+encodeURIComponent(bindingId)+'&parentStudyId='+encodeURIComponent(parentStudyId));validateResult(d,result);
  if(!stillCurrent()||!eligible()||result.binding.status!=='ready'||result.readiness?.ready!==true||!Array.isArray(result.history)||result.history.some(entry=>entry.operationId===operationId)||stableRecovery(result.expected)!==stableRecovery(d.expected)||result.raw!==d.serverRaw||operationsFor(result.projection,d.blocks).length!==0)throw Error('The saved copy does not prove this retained request was an unapplied no-op.');
  if(previewOnly)return {eligible:true,retired:false,bindingId,parentStudyId,operationId};
  const before=clone(d);d.noopRecoveryArchive||=[];d.noopRecoveryArchive.push({reason:'rejected-empty-placeholder-splits',archivedAt:new Date().toISOString(),pending:clone(pending),status:d.status,...(d.error!==undefined?{error:d.error}:{})});delete d.pending;delete d.error;d.status='Saved to working file';
  try{if(!persist())throw Error('storage');}catch(error){for(const key of Object.keys(d))delete d[key];Object.assign(d,before);throw Error('Device recovery storage is unavailable. The retained save remains held.');}
  cue(p);if(isDraft(p))updateRecovery(d);return {eligible:true,retired:true,bindingId,parentStudyId,operationId};
 }
 async function flush(d,retry=false){if(activeComposition()?.draft===d)return;if(magazineDoc(d))return flushMagazine(d,retry);clearTimeout(timers.get(editorIdentity(d).id));if(inflight.has(editorIdentity(d).id))return;if(['Conflict','Recover save','Save unavailable'].includes(d.status)&&!retry)return;let payload=d.pending?.request,submittedSequence=d.pending?.sequence;if(payload&&spuriousEmptySplits(d,payload)){try{await reconcileNoopRecovery({bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,operationId:payload.operationId});}catch{}return;}if(!payload){let ops;try{ops=operationsFor(d.base,d.blocks)}catch(e){d.status='Save unavailable';d.error=e.message;persist();cue();updateRecovery(d);return}if(!ops.length){if(d.rejectedPaste){d.status='Save unavailable';d.error='Rich paste is retained locally and has not been written to the owned file.';persist();cue();updateRecovery(d);return}d.status='Saved to working file';persist();cue();return}submittedSequence=d.sequence;payload={bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,operationId:uuid(),expected:clone(d.expected),operations:ops};d.pending={request:payload,sequence:submittedSequence,blocks:clone(d.blocks),createdAt:new Date().toISOString()};persist()}const revision=!!nativeRevisionKind(payload),writer=revision?state.projects.find(project=>project.id===payload.parentStudyId):null,epoch=openEpoch;
  inflight.add(editorIdentity(d).id);d.status='Saving…';cue();try{
   const result=await request(d.pending?.route||'save',payload);
   if(revision){
    const composing=activeComposition();
    if(composing?.draft===d)await composing.done;
    validateResult(d,result);
    if(!exactNativeRevision(result,d.pending))throw Object.assign(Error('The saved copy changed after this action. Compare it before continuing.'),{code:409});
   }else adoptServer(d,result);
   d.journal||=[];d.journal.unshift({operationId:payload.operationId,sequence:submittedSequence,savedAt:revision?savedTime(result):d.savedAt});d.journal=d.journal.slice(0,30);if(d.importingEarlier&&d.sequence===submittedSequence){const local=disk.projects[editorIdentity(d).parentStudyId];if(local)delete local.browser;delete d.importingEarlier;}delete d.pending;delete d.error;delete d.retryable;delete d.lockedBy;delete d.newerBy;d.retryCount=0;
   if(revision){
    finishNativeRevision(writer,d,result,{request:payload,sequence:submittedSequence},epoch);
    return;
   }
   d.status=d.sequence===submittedSequence?'Saved to working file':'Unsaved changes';
   persist();
   if(d.sequence!==submittedSequence)schedule(d)}catch(e){d.error=e.message;d.status=e.code===409?'Conflict':'Recover save';d.retryable=!e.code||e.code>=500;if(e.code===423&&e.holder){const until=Date.parse(e.holder.expiresAt);d.lockedBy=clone(e.holder);d.error=heldMessage(e.holder);d.retryable=false;timers.set(editorIdentity(d).id,setTimeout(()=>{if(d.lockedBy)flush(d,true)},Math.max(1000,Math.min(15*60000,(until||Date.now())-Date.now()+1000))));}else delete d.lockedBy;if(e.code===409)void nameNewer(d);persist();if(d.retryable){d.retryCount=(d.retryCount||0)+1;timers.set(editorIdentity(d).id,setTimeout(()=>flush(d,true),Math.min(30000,1500*2**Math.min(d.retryCount,5))))}}finally{inflight.delete(editorIdentity(d).id);cue();if(isDraft(current())&&activeDoc(current())===d)updateRecovery(d)}}
 function updateRecovery(d){if(recoveryTask)paintRecovery();const host=document.getElementById('draft-recovery');if(!host)return;host.innerHTML=recoveryHTML(d);wireControls();}
 function saveRecoveryHTML(d){if(magazineDoc(d)&&d.error)return '<p class="draft-error" role="alert">'+esc(d.error)+' Your local words are retained.</p><div class="draft-row">'+control('read','Compare saved draft')+control('retry','Retry exact save',!d.pending&&!d.pendingUndo)+'</div>';return d?.error?`<p class="draft-error" role="alert">${esc(d.error)} Your local words are retained.</p><div class="draft-row">${d.status==='Conflict'?control('read','Compare')+control('keep-mine','Keep mine')+'<span class="small">Keep mine keeps the paragraphs you changed; the others take the newer words.</span>'+'<details class="draft-technical"><summary>Technical recovery</summary>':''}${control('retry','Retry exact save',!d.pending)}${d.status==='Conflict'?'':control('read','Inspect saved copy')}${d.rejectedPaste?'<details><summary>Retained paste · local only</summary><div class="draft-context-words">'+safeMarkdown(d.rejectedPaste.text)+'</div></details>':''}${d.pending?control('inspect','Inspect interrupted save'):''}${d.pending?control('recover','Finish interrupted save'):''}<details><summary>Pending save details</summary><p>${esc(d.pending?.request.operationId||'No submitted save')}<br>${esc(editorIdentity(d).id)}</p>${d.pending?.request.operations?'<pre style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(JSON.stringify(d.pending.request.operations,null,2))+'</pre>':''}</details>${d.status==='Conflict'?'</details>':''}</div>`:'';}
 // Retained variants are a safety copy, not an alternative saved manuscript.
 function recoveryVariants(d){
  if(!d)return [];
  const id=editorIdentity(d).id,found=[];
  try{for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);if(!key?.startsWith(RECOVERY)||key===sessionKey)continue;
   const value=parseDisk(localStorage.getItem(key)),other=value?.documents[id];
   if(!other||editorIdentity(other).parentStudyId!==editorIdentity(d).parentStudyId||magazineDoc(other)!==magazineDoc(d)||magazineDoc(d)&&other.owner.storyId!==d.owner.storyId)continue;
   let dirty=!!other.pending||!!other.pendingUndo||!!other.rejectedPaste;
   if(!dirty){try{dirty=operationsFor(other.base,other.blocks).length>0;}catch{dirty=true;}}
   if(!dirty)continue;
   found.push({key,document:other,at:value.recoveryAt||other.pending?.createdAt||''});
  }}catch{storageProblem();}
  return found;
 }
 function recoveryHTML(d){
  const variants=recoveryVariants(d);
  return saveRecoveryHTML(d)+(variants.length?'<section aria-label="Retained tab writing"><p><strong>'+variants.length+' other '+(variants.length===1?'version':'versions')+' of your unsaved words</strong> · Kept on this device</p>'+variants.map((v,i)=>'<div class="draft-row">'+control('tab-preview:'+encodeURIComponent(v.key),'Compare version '+(i+1))+'</div>').join('')+'</section>':'')+(own(current()).live.tabPreview?'<section aria-label="Retained writing comparison"><h3>Retained words · not saved</h3><div class="draft-context-words">'+safeMarkdown(own(current()).live.tabPreview.document.blocks.map(textOf).join('\n\n'))+'</div>'+control('tab-restore','Recover these words')+control('tab-close','Close comparison')+'<p class="small">Your current words stay recoverable. Review the recovered version before saving.</p></section>':'');
 }

 // This task borrows the existing editor without moving or replacing its node.
 let recoveryTask=null;
 function closeRecovery(){
  const task=recoveryTask;if(!task)return;recoveryTask=null;
  document.getElementById('draft-recovery-task')?.remove();document.body.classList.remove('draft-recovery-open');
  if(current()===task.p&&activeDoc(task.p)===task.d){
   try{releaseContext({...task.hold,restoreSelection:true});}catch{if(task.hold)releaseContext({...task.hold,cancelOnly:true});}
   if(task.workspace)task.workspace.scrollTop=task.scroll;
   if(task.focus?.isConnected)task.focus.focus({preventScroll:true});
  }else if(task.hold)releaseContext({...task.hold,cancelOnly:true});
 }
 function legacyRecoveryAllowed(p,d){const earlier=own(p).local.browser;return !!earlier&&!!d&&!magazineDoc(d)&&editorIdentity(d).kind!=='output-fork'&&(!earlier.originalId||earlier.originalId===editorIdentity(d).originalId);}
 function recoveryChoices(p,d){
  const tabs=recoveryVariants(d).map((v,i)=>({...v,id:v.key,kind:'tab',label:'Unsaved tab '+(i+1),blocks:v.document.blocks}));
  const earlier=own(p).local.browser;
  if(earlier&&(magazineDoc(d)||legacyRecoveryAllowed(p,d)))tabs.push({id:'legacy-browser',kind:'legacy',label:'Earlier browser copy',blocks:earlier.blocks,snapshot:stableRecovery(earlier)});
  return tabs;
 }
 function paintRecovery(){
  const task=recoveryTask;if(!task)return;
  if(current()!==task.p||activeDoc(task.p)!==task.d){closeRecovery();return;}
  const p=task.p,d=task.d,r=own(p),choices=recoveryChoices(p,d);
  if(!choices.some(v=>v.id===task.selected))task.selected=choices.find(v=>v.kind==='legacy')?.id||choices[0]?.id||'';
  const selected=choices.find(v=>v.id===task.selected);
  let host=document.getElementById('draft-recovery-task');if(!host){host=document.createElement('section');host.id='draft-recovery-task';host.className='rp';host.setAttribute('aria-label','Recover writing');document.getElementById('workspace').append(host);}
  const button=(key,label,primary=false,disabled=false)=>`<button type="button" data-recovery-task-action="${key}" class="${primary?'primary':''}" ${disabled?'disabled':''}><span>${label}</span></button>`;
  const words=blocks=>safeMarkdown((blocks||[]).map(textOf).join('\n\n'));
  const bounds=document.getElementById('workspace').getBoundingClientRect();host.style.setProperty('--rp-left',bounds.left+'px');host.style.setProperty('--rp-top',bounds.top+'px');
  host.innerHTML=`<header><div><h1>Recover writing</h1><p>${esc(p.name||p.title)}</p></div>${button('back','Back to Write')}</header><div class="rp-intro"><p>Compare a retained copy with the saved manuscript. Nothing changes until you choose to recover it.</p></div><div class="rp-select"><label for="rp-version">Retained copy</label><div class="rp-select-control"><select id="rp-version">${choices.map(v=>`<option value="${esc(v.id)}" ${v.id===task.selected?'selected':''}>${esc(v.label)}</option>`).join('')}${!choices.length?'<option>No retained copies</option>':''}</select></div><span>Kept on this device · not saved</span></div><p class="draft-error" role="alert" ${storageError||r.live.error?'':'hidden'}>${esc(storageError||r.live.error||'')}</p><div class="rp-columns"><section class="rp-saved"><h2>Saved manuscript</h2>${r.live.inspect?words(projectBlocks(r.live.inspect.projection)):safeMarkdown(task.savedRaw)}${r.live.inspect?'<p class="rp-note">Current saved copy · read-only comparison</p>'+control('use-saved','Use saved copy')+'<p class="rp-note">Your current words remain retained for recovery.</p>':''}</section><section class="rp-retained" aria-label="Retained writing comparison"><h2>${esc(selected?.label||'Current words')}</h2><div class="rp-words">${words(selected?.blocks||d.blocks)}</div><div class="rp-actions">${selected?.kind==='legacy'?button('bring-earlier','Bring it in',true,magazineDoc(d))+button('discard-earlier','Discard earlier writing',false,!legacyRecoveryAllowed(p,d)):selected?button('tab-restore','Recover these words',true):''}</div><p class="rp-note">${selected?.kind==='legacy'?'Review the earlier words before bringing them into this piece.':'Your current words stay recoverable. Review this version before saving.'}</p></section></div><div class="rp-footer">${saveRecoveryHTML(d)}</div>`;
  host.querySelectorAll('[data-draft-action]').forEach(b=>{const label=document.createElement('span');label.textContent=b.textContent;b.replaceChildren(label);});
  // Recovery tasks never expose the old nested technical disclosures.
  host.querySelectorAll('details').forEach(el=>{const section=document.createElement('section');const summary=el.querySelector(':scope>summary');if(summary){const h=document.createElement('h3');h.textContent=summary.textContent;summary.replaceWith(h);}section.append(...el.childNodes);el.replaceWith(section);});
  host.querySelector('select').onchange=event=>{task.selected=event.target.value;paintRecovery();document.getElementById('rp-version')?.focus();};
  host.onclick=async event=>{const action=event.target.closest('[data-recovery-task-action]')?.dataset.recoveryTaskAction;if(!action)return;if(action==='back'){closeRecovery();return;}
   if(recoveryTask!==task||current()!==p||activeDoc(p)!==d)return;
   const latest=recoveryChoices(p,d).find(v=>v.id===task.selected);
   if(!latest||stableRecovery(latest)!==stableRecovery(selected)){r.live.error='That retained copy changed. Compare it again.';paintRecovery();return;}
   if(action==='tab-restore')r.live.tabPreview=clone(selected);
   await handle(action);
   if(action==='tab-restore'&&activeDoc(p)!==d){closeRecovery();return;}
   if(action==='bring-earlier'&&!r.local.browser){closeRecovery();return;}
   paintRecovery();
  };
 }
 function openRecovery(){
  const p=current(),d=isDraft(p)?activeDoc(p):null;if(!d)return false;
  if(recoveryTask){paintRecovery();return true;}
  const workspace=document.getElementById('workspace'),focus=document.activeElement,scroll=workspace?.scrollTop||0,hold=holdForContext();
  recoveryTask={p,d,workspace,focus,scroll,hold,savedRaw:projectBlocks(d.base).map(textOf).join('\n\n')};
  document.body.classList.add('draft-recovery-open');paintRecovery();document.querySelector('#draft-recovery-task [data-recovery-task-action="back"]')?.focus({preventScroll:true});return true;
 }
 window.addEventListener('resize',()=>{if(recoveryTask)paintRecovery();});
 document.addEventListener('keydown',event=>{if(!recoveryTask)return;if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeRecovery();}else if(event.key==='Tab'){const controls=[...document.querySelectorAll('#draft-recovery-task button:not(:disabled),#draft-recovery-task select')],first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}},true);
 async function recoverTab(p,d,r){
  if(!d||!r.live.tabPreview)throw Error('Compare the retained words first.');
  if(inflight.has(editorIdentity(d).id))throw Error('Wait for the current save before recovering another version.');
  capture(p);
  const selected=r.live.tabPreview,latest=recoveryVariants(d).find(v=>v.key===selected.key);
  if(!latest||stableRecovery(latest.document)!==stableRecovery(selected.document))throw Error('That tab changed. Compare its latest retained words first.');
  // Archive this page before replacing its active buffer; never mutate the
  // foreign session record, nor discard either pending operation/base revision.
  if(!persist())throw Error(storageError);
  try{const key=RECOVERY+'before-recovery:'+uuid(),raw=JSON.stringify(disk);if(window.arRecoveryStorage)window.arRecoveryStorage.write(localStorage,key,raw);else localStorage.setItem(key,raw);}catch{storageProblem();throw Error(storageError);}
  const next=clone(selected.document);next.retryable=false;next.status='Recover save';next.error='Recovered words are not saved. Compare the saved copy or retry the retained save when ready.';
  clearTimeout(timers.get(editorIdentity(d).id));disk.documents[editorIdentity(d).id]=next;
  delete r.live.tabPreview;delete r.live.inspect;persist();activate(p,next,false);
 }
 window.addEventListener('storage',event=>{
  if(event.key===STORAGE){try{preserveLegacy(event.newValue);}catch{storageProblem();}}
  if(event.key===STORAGE||event.key?.startsWith(RECOVERY)){
   if(isDraft(current())){const d=activeDoc(current());updateRecovery(d);cue();}
  }
 });
 const control=(key,label,blocked=false)=>`<button type="button" class="draft-action" data-draft-action="${esc(key)}" data-blocked="${blocked}" ${blocked?'disabled':''}>${esc(label)}</button>`;
 function shownStatus(d){if(magazineDoc(d)&&!d.editable)return d.unavailableReason||'This working draft is read-only.';if(!d)return partRows(current()).length>1?'Choose a part to open':'Opening writing copy…';if(d?.status==='Conflict')return d.newerBy?'Newer version by '+actorName(d.newerBy.actor):'Newer version saved';if(d?.status==='Recover save'&&d.lockedBy)return 'Held by '+actorName(d.lockedBy.actor)+' until '+clock(d.lockedBy.expiresAt);return d?.status==='Saved to working file'?'Saved '+new Date(d.savedAt||Date.now()).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'Not saved yet, retrying';}
 function earlierHTML(p,d){if(magazineDoc(d)&&own(p).local.browser)return '<details class="draft-inspect"><summary>Earlier browser words kept separately</summary><p>Compare these with the current working draft before moving any words.</p><div class="draft-context-words">'+safeMarkdown(own(p).local.browser.blocks.map(textOf).join('\n\n'))+'</div></details>';const earlier=own(p).local.browser;if(!earlier||!d||editorIdentity(d).kind==='output-fork'||earlier.originalId&&earlier.originalId!==editorIdentity(d).originalId)return '';const saved=d.blocks.map(textOf).join('\n\n'),retained=earlier.blocks.map(textOf).join('\n\n'),diff=minimalDiff(saved,retained);return `<details open class="draft-inspect"><summary>${earlier.needsPartReview?'Earlier browser writing · part not identified':'Earlier writing found on this device'}</summary><p>Bring it into this piece or discard it. Removed words are struck through; additions are underlined.</p><div class="draft-context-words" style="white-space:pre-wrap">${diff?esc(saved.slice(0,diff.from))+'<del>'+esc(saved.slice(diff.from,diff.to))+'</del><ins>'+esc(diff.insert)+'</ins>'+esc(saved.slice(diff.to)):esc(saved)}</div>${control('bring-earlier','Bring it in')}${control('discard-earlier','Discard earlier writing')}</details>`;}
 function sameVersionOwner(d,version){
  const owner=d&&editorIdentity(d);
  return !!(owner?.id&&version&&version.bindingId===owner.id&&version.parentStudyId===owner.parentStudyId);
 }
 function historyResultHTML(p,d){
  const live=own(p).live,preview=sameVersionOwner(d,live.version)?live.version:null;
  if(sameVersionOwner(d,live.versionError))return '<p class="draft-error" data-draft-history-error role="alert">'+esc(live.versionError.message)+'</p>';
  return preview?'<section class="draft-version-comparison" aria-label="Version comparison"><h3>Compare versions</h3><div class="draft-version-columns"><section class="draft-version-selected"><h4>Selected version</h4><div class="draft-context-words">'+safeMarkdown(preview.raw)+'</div></section><section class="draft-version-current"><h4>Current saved</h4><div class="draft-context-words">'+safeMarkdown(d.serverRaw)+'</div></section></div>'+control('restore-version','Restore this version',sameVersionOwner(d,live.versionRequest))+'</section>':'';
 }
 function historyHTML(p,d){if(magazineDoc(d)&&own(p).live.showHistory)return '<details open class="draft-inspect"><summary>History</summary>'+(d.serverHistory||[]).map(h=>'<div class="draft-row"><span>'+esc(new Date(h.modifiedAt).toLocaleString())+'</span>'+control('undo:'+h.operationId,'Undo this saved edit',!h.canUndo)+'</div>').join('')+'</details>';if(!own(p).live.showHistory||!d)return '';const entries=(d.serverHistory||[]).filter(h=>h.state==='committed'&&(h.hasVersion||h.beforeHash&&h.afterHash&&h.beforeHash!==h.afterHash)).slice().reverse(),groups=[];for(const entry of entries){const group=groups[groups.length-1];if(group&&new Date(group[group.length-1].modifiedAt)-new Date(entry.modifiedAt)<600000)group.push(entry);else groups.push([entry]);}const initial=entries.slice().reverse().find(h=>h.beforeHash);return `<details open class="draft-inspect" data-draft-history><summary>History</summary>${groups.map(group=>'<details open><summary>'+esc(new Date(group[0].modifiedAt).toLocaleString())+' · Writing session</summary>'+group.map(h=>'<div class="draft-row"><span>'+esc(new Date(h.modifiedAt).toLocaleTimeString())+'</span>'+control('preview:'+h.operationId,'Preview')+'</div>').join('')+'</details>').join('')}${initial?control('preview-before:'+initial.operationId,'Preview initial writing'):'<p>No earlier saved versions yet.</p>'}${window.arLive?control('recent','Recent changes · who did what'):''}${control('disk-undo','Undo saved edit',!d.serverHistory?.some(h=>h.canUndo))}${historyResultHTML(p,d)}</details>`;}
 function partRows(p){return (own(p).live.catalog?.drafts||[]).filter(row=>row.parentStudyKey===p.id||row.parentStudyId===p.id);}
 function partPicker(p,d){if(magazineDoc(d))return '<span class="small">Existing working draft</span>';const rows=partRows(p);if(d&&!own(p).live.catalog)return control('parts','Choose a part');if(rows.length<2&&editorIdentity(d)?.kind!=='output-fork')return '';return `<section class="draft-part-picker" aria-label="Writing parts"><strong>${d?'Parts':'Choose a part'}</strong><div class="draft-row">${rows.map(row=>{const selected=!!d&&(row.bindingId?editorIdentity(d).id===row.bindingId:editorIdentity(d).kind!=='output-fork'&&editorIdentity(d).originalId===row.originalId),ready=!!row.bindingId&&row.bindingStatus==='ready';return `<div>${control('part:'+row.originalId,'Part '+row.partKey+' · '+row.title,selected)}<span class="small">${selected?'Current working copy':ready?'Saved working copy':'New working copy'}</span></div>`}).join('')}</div></section>`;}
 function banner(p){const r=own(p),d=activeDoc(p);return `<section class="draft-bar">${partPicker(p,d)}<div class="draft-row"><span class="draft-status" data-draft-status role="status">${esc(shownStatus(d))}</span>${d?control('download-markdown',markdownDownloadLabel(d),downloadsInProgress.has(d)):''}${d?control('disk-undo','Undo saved edit',!d.serverHistory?.some(h=>h.canUndo)):''}<span class="draft-flex"></span>${control('history','History',!d)}</div><p class="draft-error" data-draft-error hidden></p><div id="draft-recovery">${recoveryHTML(d)}</div>${earlierHTML(p,d)}${r.live.inspect?`<details open class="draft-inspect"><summary>Saved copy${d?.newerBy?' by '+esc(actorName(d.newerBy.actor)):''} · read-only comparison</summary><div class="draft-context-words">${safeMarkdown(r.live.inspect.raw)}</div>${control('use-saved','Use saved copy')}<p class="small">Your current words remain retained for recovery.</p></details>`:''}${historyHTML(p,d)}</section>`;}
 function safeMarkdown(raw){return String(raw||'').split(/\n\s*\n/).map(part=>{const heading=part.match(/^(#{1,3})\s+([^\n]+)(?:\n([\s\S]*))?$/);if(heading)return '<h'+heading[1].length+'>'+esc(heading[2])+'</h'+heading[1].length+'>'+(heading[3]?safeMarkdown(heading[3]):'');return '<p>'+esc(part).replace(/\n/g,'<br>')+'</p>'}).join('');}
 function contextHTML(p){const d=activeDoc(p),records=d?.context?.records||[],guidance=records.filter(r=>/source|context|map|plan|research|brief|notes/i.test(r.role||r.id||''));return `<section class="draft-context"><h3>Alongside the story</h3><p class="small">Read-only source and recorded direction.</p>${guidance.map((record,i)=>`<details class="draft-details"><summary>${esc(record.role||record.id||'Story context')}</summary><div class="draft-context-words">${safeMarkdown(record.raw)}</div><details><summary>Record details</summary><p>${esc(record.sourcePath||'')}<br>${esc(record.sourceHash||'')}</p></details></details>`).join('')}${!guidance.length?'<p class="small">Source and recorded guidance appear here when the working copy is connected.</p>':''}<details class="draft-details"><summary>Earlier workflow records</summary>${(WORKFLOW_RECORDS[p.id]?.stages?.['5']||[]).map(record=>'<strong>'+esc(shortRecordName(record.name))+'</strong><div class="draft-context-words">'+readonlyHTML(record.html)+'</div>').join('')}</details></section>`;}
 function stashBrowser(p){const r=own(p);if(!r.local.browser)r.local.browser={blocks:clone(p.blocks),history:clone(p.history||[]),note:clone(p.note),title:p.title,subtitle:p.subtitle,originalNotes:clone(p.originalNotes||[]),rev:p.rev,positions:clone(p.positions||{}),savedAt:new Date().toISOString()};persist();}
 function leaveActive(p){commitTyping();capture(p);const d=activeDoc(p);if(d){d.history=clone(p.history||[]);d.note=clone(p.note);flush(d)}else{const r=own(p);r.local.browser={blocks:clone(p.blocks),history:clone(p.history||[]),note:clone(p.note),title:p.title,subtitle:p.subtitle,originalNotes:clone(p.originalNotes||[]),rev:p.rev,positions:clone(p.positions||{}),savedAt:new Date().toISOString()};persist()}}
 // These are display exclusions, not a second parser: retain uncertain annotations.
 // The maintained grammar consumes composition notes only at the start of a chunk.
 function compositionNote(raw,match){
  const before=raw.slice(0,match.index),chunkStart=before.split(/\n\s*\n/).at(-1);
  if(chunkStart.trim())return false;
  const note=match[1],after=raw.slice(match.index+match[0].length).split(/\n\s*\n/)[0];
  if(['ending','/side','/glyph'].includes(note))return !after.trim();
  if(/^saying:?\s*$/.test(note))return true;
  if(/^glyph:\s*[^\s:]+$/.test(note))return true;
  const tagged=note.match(/^(photo|photos|side|on-photo|saying):\s*(.*)$/);if(!tagged)return false;
  // A prose annotation such as "photo: consider another image" stays visible.
  const photo=value=>/^[^\s%|]+\.(?:jpe?g|png|webp|gif|avif)(?: · [^%]*)?$/i.test(value);
  if(tagged[1]==='photos')return tagged[2].split(' | ').every(photo);
  if(!photo(tagged[2]))return false;
  if(tagged[1]==='on-photo')return ['aspect','ink','accent'].every(key=>new RegExp('(?:^|\\s)'+key+'=\\S+').test(tagged[2]));
  if(tagged[1]==='saying')return /(?:^|\s)aspect=\S+/.test(tagged[2]);
  return true;
 }
 function supplementalCreditNote(raw,match){
  const tag=match[1].match(/^ar-create-(photo|credits):[ \t]*([^\r\n]+)$/);if(!tag)return false;let value;try{value=JSON.parse(tag[2]);}catch{return false;}
  if(tag[1]==='credits')return magazineCreditsOK(value)&&value!==null&&raw.trim()===match[0];
  if(!magazineAnnotationOK(value)||value===null||raw.split('%%ar-create-photo:').length!==2)return false;
  const before=raw.slice(0,match.index),after=raw.slice(match.index+match[0].length);
  if(/^\s*%%(?:photo|photos|side):[^%\r\n]+%%[ \t]*\r?\n[ \t]*$/.test(before))return !after.trim();
  return /^\s*%%(?:on-photo|saying):[^%\r\n]+%% $/.test(before)&&/^[ \t]*\r?\n>\s*["“][\s\S]*["”][ \t\r\n]*$/.test(after)&&!/\r?\n[ \t]*\r?\n/.test(after.trimStart());
 }
 function draftNotes(d){return (d.base||[]).flatMap(row=>{const raw=String(row.raw||'');return [...raw.matchAll(/%%([^%]*?)%%/g)].filter(m=>!compositionNote(raw,m)&&!(magazineDoc(d)&&supplementalCreditNote(raw,m))).map(m=>{const split=m[1].match(/^([a-z-]+):\s*([\s\S]*)$/i);return {anchor:row.id,kind:split?.[1]==='you'?'Author question':split?.[1]==='was'?'Earlier wording':split?.[1]==='pull'?'Layout note':'Working note',text:split?split[2]:m[1],path:d.paths?.draft||'Working copy'}});});}

 function activate(p,d,preserveCurrent=true,presentationStage=5){openEpoch++;if(preserveCurrent&&activeDoc(p))leaveActive(p);applying=true;try{own(p).local.active=editorIdentity(d)?.id||null;const b=d||own(p).local.browser;if(b){p.blocks=clone(b.blocks);p.history=clone(b.history||[]);p.note=clone(b.note||null);p.title=d?editorIdentity(d).title:b.title;p.subtitle=d?(magazineDoc(d)?'Existing working draft · ':'Owned working copy · ')+(editorIdentity(d).partKey==='article'?'article':'part '+editorIdentity(d).partKey):b.subtitle;p.originalNotes=d?draftNotes(d):clone(b.originalNotes||[]);p.rev=b.rev||p.rev||1;}p.view=[5,6].includes(presentationStage)?'article':'record';p.viewedStage=presentationStage===6?5:presentationStage;if(presentationStage===6)writeRoom().mode='preview';p.referenceOnly=false;if(magazineDoc(d)){p.magazineDraft={storyId:d.owner.storyId,pieceId:d.owner.pieceId};delete p.ownedDraft;}else if(d){p.ownedDraft={bindingId:editorIdentity(d).id,sequence:d.sequence||0};delete p.magazineDraft;}else delete p.ownedDraft;selected=null;activeBlock=null;keyboardBlock=null;typingSession=null;saveBrowser();persist();render()}finally{applying=false}}
 async function catalog(p){const r=own(p);if(r.live.loading||r.live.catalog)return;r.live.loading=true;const token=renderEpoch;try{const result=await request('catalog?parentStudyKey='+encodeURIComponent(p.id));if(!Array.isArray(result.drafts))throw Error('Draft catalog is unavailable.');r.live.catalog=result;r.live.error=''}catch(e){r.live.error=e.message}finally{r.live.loading=false;if(current().id===p.id&&isDraft(current())){const host=document.querySelector('.draft-bar');if(host){host.outerHTML=banner(p);wireControls();cue(p)}}}}
 function sameWriting(a,b){return JSON.stringify((a||[]).map(row=>[blockKind(row),textOf(row),semanticMarks(row.html)]))===JSON.stringify((b||[]).map(row=>[blockKind(row),textOf(row),semanticMarks(row.html)]));}
 function bringBlocks(d,earlier){const source=earlier.blocks||[],native=projectBlocks(d.base);return source.map((block,i)=>({...clone(block),id:native[i]?.id||block.id,...(native[i]?.draftOpaque?{draftOpaque:true,draftOpaqueVersion:native[i].draftOpaqueVersion}:{})}));}
 function reconcileEarlier(p,d){const r=own(p),earlier=r.local.browser;if(!earlier||earlier.needsPartReview||editorIdentity(d).kind==='output-fork'||earlier.originalId&&earlier.originalId!==editorIdentity(d).originalId)return;if(sameWriting(earlier.blocks,d.blocks)){delete r.local.browser;persist();return;}if(earlier.autoTyped){const blocks=bringBlocks(d,earlier);try{operationsFor(d.base,blocks);d.blocks=blocks;d.signature=JSON.stringify(blocks);d.sequence++;d.status='Unsaved changes';d.importingEarlier=true;schedule(d);}catch(error){d.error=error.message;}persist();}}
 async function ensureWorking(p){const r=own(p);if(r.live.opening||!isDraft(p)||current()!==p||[...contextHolds.values()].some(hold=>hold.deferWorking&&hold.parentStudyId===p.id))return;const existing=activeDoc(p);if(existing&&r.live.opened===editorIdentity(existing).id)return;r.live.opening=true;if(existing)r.live.opened=editorIdentity(existing).id;else stashBrowser(p);try{if(existing){if(magazineDoc(existing))await openMagazine({...existing.owner,parentStudyId:p.id});else await openBinding({bindingId:editorIdentity(existing).id,parentStudyId:p.id});return;}if(!r.live.catalog)await catalog(p);if(current()!==p||!isDraft(p))return;const rows=partRows(p),collection=(r.live.catalog?.collections||[]).find(row=>row.parentStudyId===p.id),row=rows.find(row=>p.partKey&&row.partKey===p.partKey)||rows.find(row=>row.partKey==='article')||(rows.length===1?rows[0]:null);if(collection?.bindingId)await openBinding({bindingId:collection.bindingId,parentStudyId:p.id});else if(row){if(r.local.browser&&!r.local.browser.originalId)r.local.browser.originalId=row.originalId;await openCopy(p,row.originalId);}else if(rows.length>1){r.live.error='';return;}else throw Error('No writing file is available for this piece. Your words remain retained.');}catch(error){r.live.error=error.message;persist();setTimeout(()=>{if(current()===p&&!activeDoc(p)){r.live.catalog=null;void ensureWorking(p)}},15000);}finally{r.live.opening=false;cue(p);}}
 function rememberOwned(result,{bindingId,parentStudyId,canonicalOutputId,sequence}={}){if(!result?.binding||result.binding.id!==bindingId||result.binding.parentStudyId!==parentStudyId)throw Error('The opened binding belongs to another working copy or parent study.');if(canonicalOutputId!==undefined&&result.binding.canonicalOutputId!==canonicalOutputId)throw Error('The canonical output owner differs from the requested output.');let d=disk.documents[bindingId];if(d&&(editorIdentity(d).id!==bindingId||editorIdentity(d).parentStudyId!==parentStudyId))throw Error('The retained writing binding belongs to another parent study.');if(result.projection===null){if(!d)throw Error('The owned copy needs recovery before its words can be opened.');d.status='Recover save';d.error='An interrupted save needs inspection before further changes.';persist();return d;}if(!Array.isArray(result.projection)||!result.expected)throw Error('The owned copy needs recovery before it can be edited.');if(!d){d={binding:clone(result.binding),blocks:projectBlocks(result.projection),base:clone(result.projection),expected:clone(result.expected),serverRaw:result.raw,paths:clone(result.paths||{}),context:clone(result.context||{}),serverHistory:clone(result.history||[]),approvalReview:clone(result.approvalReview||{blocks:[]}),history:[],note:null,sequence:0,status:'Saved to working file',savedAt:savedTime(result)};d.signature=JSON.stringify(d.blocks);disk.documents[bindingId]=d;}else{validateResult(d,result);let clean=false;try{clean=!d.pending&&!d.rejectedPaste&&!inflight.has(bindingId)&&!operationsFor(d.base,d.blocks).length&&(sequence===undefined||(d.sequence||0)===sequence);}catch{}d.binding=clone(result.binding);if(!inflight.has(bindingId)&&(sequence===undefined||d.sequence===sequence)&&exactNativeRevision(result,d.pending)){finishNativeRevision(state.projects.find(p=>p.id===parentStudyId),d,result,d.pending,null);}else if(clean){adoptServer(d,result);d.blocks=projectBlocks(result.projection);d.signature=JSON.stringify(d.blocks);d.status='Saved to working file';delete d.error;}else if(JSON.stringify(d.expected)!==JSON.stringify(result.expected)){d.status='Conflict';d.error='The saved revision differs from your retained edits. Compare the saved copy.';}else if(!inflight.has(bindingId)&&d.pending?.request.undoOperationId){d.status='Recover save';d.error='Undo could not be confirmed. Retry it or inspect the saved copy.';}}const parent=state.projects.find(p=>p.id===parentStudyId);if(parent)reconcileEarlier(parent,d);persist();return d;}
 async function openBinding({bindingId,parentStudyId,canonicalOutputId}={}){const p=current();if(p&&!supported(p)&&p.id===parentStudyId){const intent=++openEpoch,stage=p.viewedStage,view=p.view;await learnSupported({repaint:false});if(intent!==openEpoch||current()!==p||p.viewedStage!==stage||p.view!==view)return null;}if(!supported(p)||p.id!==parentStudyId||typeof bindingId!=='string'||!bindingId||canonicalOutputId!==undefined&&(typeof canonicalOutputId!=='string'||!canonicalOutputId))throw Error('Choose an exact owned binding in the current parent study.');commitTyping();if(isDraft(p)){if(activeDoc(p))capture(p);else stashBrowser(p);}const token=++openEpoch,stage=p.viewedStage,view=p.view,local=disk.documents[bindingId],sequence=local?.sequence||0;const result=await request('read?bindingId='+encodeURIComponent(bindingId)+'&parentStudyId='+encodeURIComponent(parentStudyId));const d=rememberOwned(result,{bindingId,parentStudyId,canonicalOutputId,sequence});if(token!==openEpoch||current()!==p||current().id!==parentStudyId||p.viewedStage!==stage||p.view!==view)return null;own(p).live.opened=editorIdentity(d).id;activate(p,d,false);return currentProof();}
 async function openCopy(p,id){const r=own(p),row=r.live.catalog?.drafts.find(x=>x.originalId===id&&x.parentStudyKey===p.id);if(!row)throw Error('That original draft is not in this project’s catalog.');const local=row.bindingId?disk.documents[row.bindingId]:Object.values(disk.documents).find(d=>editorIdentity(d).originalId===id&&editorIdentity(d).parentStudyId===p.id&&editorIdentity(d).kind!=='output-fork'&&(!editorIdentity(d).sourceBindingId||editorIdentity(d).sourceBindingId===editorIdentity(d).id));if(local||row.bindingId)return openBinding({bindingId:row.bindingId||editorIdentity(local).id,parentStudyId:p.id});const token=++openEpoch,stage=p.viewedStage,view=p.view,result=await request('open',{originalId:id,originalHash:row.originalHash,parentStudyId:p.id,operationId:uuid()});if(result.binding?.parentStudyId!==p.id||result.binding?.originalId!==id||result.binding?.kind==='output-fork')throw Error('The opened primary copy belongs to another story or output fork.');const d=rememberOwned(result,{bindingId:result.binding.id,parentStudyId:p.id});if(token!==openEpoch||current()!==p||p.viewedStage!==stage||p.view!==view)return null;activate(p,d,false);return currentProof();}
 function nativeRevisionKind(payload){
  if(payload?.restoreOperationId)return 'draft-restore';
  if(payload?.undoOperationId)return 'draft-undo';
  if(Array.isArray(payload?.operations)&&payload.operations.some(op=>op?.kind==='approveMark'))return 'draft-operations';
  return null;
 }
 function exactNativeRevision(result,pending){
  const payload=pending?.request,kind=nativeRevisionKind(payload);
  return !!kind&&result.history?.some(entry=>entry.operationId===payload.operationId
   &&entry.kind===kind&&entry.state==='committed'
   &&(entry.canUndo||stableRecovery(result.expected)===stableRecovery(payload.expected)));
 }
 function finishNativeRevision(p,d,result,pending,epoch){
  const payload=pending.request,live=p&&own(p).live,version=live?.version;
  if(payload.restoreOperationId&&sameVersionOwner(d,version)&&version.versionOperationId===payload.restoreOperationId&&version.position===payload.restorePosition)delete live.version;
  delete d.pending;
  delete d.retryable;
  delete d.lockedBy;
  delete d.newerBy;
  d.retryCount=0;
  settleNativeRevision(p,d,result,pending.sequence,epoch);
 }
 async function recoverNativeRevision(p,d,pending){
  const bindingId=editorIdentity(d).id,epoch=openEpoch;
  if(inflight.has(bindingId))throw Error('The saved revision is still being changed. Try again in a moment.');
  inflight.add(bindingId);
  cue(p);
  try{
   const result=await request('recover',{bindingId,parentStudyId:p.id,operationId:pending.request.operationId});
   const composing=activeComposition();
   if(composing?.draft===d)await composing.done;
   validateResult(d,result);
   if(!exactNativeRevision(result,pending)){
    d.status='Conflict';
    d.error='The saved copy changed after this action. Compare it before continuing.';
    persist();
    return;
   }
   finishNativeRevision(p,d,result,pending,epoch);
  }finally{
   inflight.delete(bindingId);
   if(current()===p&&activeDoc(p)===d){cue(p);updateRecovery(d);}
  }
 }
 function settleNativeRevision(p,d,result,sequence,epoch){
  const originalBase=d.base,before=projectBlocks(originalBase),saved=projectBlocks(result.projection),mine=d.blocks;
  const edited=sequence!==d.sequence;
  // Preserve later typing automatically only when the same ordered paragraphs still exist and only
  // one side changed each paragraph. Otherwise a comparison must use the base from before the restore.
  const independent=!d.rejectedPaste&&before.length===saved.length&&before.length===mine.length&&before.every((block,i)=>
   block.id===saved[i].id&&block.id===mine[i].id&&(sameBlock(block,saved[i])||sameBlock(block,mine[i])));
  if(edited&&!independent){
   d.status='Conflict';
   d.error='Your words changed while the saved revision was applied. Compare the saved copy before continuing.';
   persist();
   if(current()===p&&isDraft(p)&&activeDoc(p)===d)updateRecovery(d);
   return;
  }
  const show=current()===p&&isDraft(p)&&activeDoc(p)===d&&openEpoch===epoch;
  const position=show?selectionSnapshot(document.getElementById('manuscript')):null;
  const scrolling=show?[document.scrollingElement,document.getElementById('workspace')].filter(Boolean).map(node=>[node,node.scrollTop]):[];
  adoptServer(d,result);
  d.blocks=edited?mergeMine(originalBase,result.projection,mine):saved;
  d.signature=JSON.stringify(d.blocks);
  d.status=edited?'Unsaved changes':'Saved to working file';
  d.history=[];
  d.note=null;
  delete d.error;
  persist();
  if(show){
   activate(p,d,false);
   for(const [node,top] of scrolling){
    const host=node.isConnected?node:document.getElementById('workspace');
    if(host)host.scrollTop=top;
   }
   if(position)restoreWriteSelection(document.getElementById('manuscript'),position);
  }
  if(edited)schedule(d);
 }
 async function diskUndo(p,id){
  const d=activeDoc(p);
  if(magazineDoc(d))return undoMagazine(p,id);
  if(!d)return;
  capture(p);
  if(d.pending||operationsFor(d.base,d.blocks).length)throw Error('Save or undo your newer retained edits before restoring a saved revision.');
  const entry=d.serverHistory.find(h=>h.operationId===id&&h.canUndo);
  if(!entry)throw Error('That saved edit cannot be restored against the current revision.');
  const bindingId=editorIdentity(d).id,parentStudyId=editorIdentity(d).parentStudyId,operationId=uuid();
  const sequence=d.sequence,epoch=openEpoch,expected=clone(d.expected);
  const pending={request:{bindingId,parentStudyId,operationId,expected,undoOperationId:id},route:'undo',
   sequence,blocks:clone(d.blocks),createdAt:new Date().toISOString()};
  const currentWriter=()=>current()===p&&isDraft(p)&&activeDoc(p)===d;
  inflight.add(bindingId);
  d.pending=pending;
  d.status='Restoring…';
  persist();
  cue(p);
  try{
   let result;
   try{
    result=await request('undo',pending.request);
   }catch(error){
    // A lost response may have left an exact committed Undo receipt. Check before asking for another Undo.
    try{
     result=await readDocument(d);
     validateResult(d,result);
    }catch{
     d.status='Save unavailable';
     d.error='Undo could not be confirmed. Inspect the saved copy before trying again.';
     persist();
     if(currentWriter())updateRecovery(d);
     throw Error(d.error);
    }
    if(!exactNativeRevision(result,pending)){
     if(stableRecovery(result.expected)===stableRecovery(expected)){
      delete d.pending;
      d.status=sequence===d.sequence?'Saved to working file':'Unsaved changes';
      delete d.error;
      if(d.status==='Unsaved changes')schedule(d);
     }else{
      d.status='Conflict';
      d.error='The saved copy changed before Undo could be confirmed. Compare it before continuing.';
     }
     persist();
     if(currentWriter()){
      if(d.error)updateRecovery(d);
      if(typeof toast==='function')toast(d.error||error.message);
     }
     throw error;
    }
   }
   const composing=activeComposition();
   if(composing?.draft===d)await composing.done;
   validateResult(d,result);
   if(!exactNativeRevision(result,pending)){
    d.status='Conflict';
    d.error='The saved copy changed after Undo. Compare it before continuing.';
    persist();
    if(currentWriter())updateRecovery(d);
    return;
   }
   finishNativeRevision(p,d,result,pending,epoch);
  }finally{
   inflight.delete(bindingId);
   if(currentWriter())cue(p);
  }
 }
 const downloadsInProgress=new WeakSet();
 const markdownDownloadLabel=d=>downloadsInProgress.has(d)?'Downloading Markdown…':magazineDoc(d)?'Download draft (.md)':'Download Markdown';
 function paintMarkdownDownload(d){
  const pending=downloadsInProgress.has(d);
  for(const button of document.querySelectorAll('[data-draft-action="download-markdown"]')){
   button.dataset.blocked=String(pending);
   button.disabled=pending||inflight.has(editorIdentity(d).id);
   button.textContent=markdownDownloadLabel(d);
  }
  window.dispatchEvent(new Event('study-draft-download-change'));
 }
 async function downloadMarkdown(p,d){
  if(!d)throw Error('Open a working copy before downloading Markdown.');
  if(downloadsInProgress.has(d))return;
  downloadsInProgress.add(d);
  paintMarkdownDownload(d);
  try{await writeMarkdownFile(p,d);}
  finally{
   downloadsInProgress.delete(d);
   if(current()===p&&isDraft(p)&&activeDoc(p)===d)paintMarkdownDownload(d);
  }
 }
 async function writeMarkdownFile(p,d){
  commitTyping();capture(p);
  const magazine=magazineDoc(d),id=editorIdentity(d).id,parent=editorIdentity(d).parentStudyId,sequence=d.sequence||0,epoch=openEpoch;
  const stillHere=()=>{
   if(current()!==p||!isDraft(p)||activeDoc(p)!==d||p.id!==parent||openEpoch!==epoch)return false;
   capture(p);
   return (d.sequence||0)===sequence;
  };
  const clean=()=>!d.pending&&!d.pendingUndo&&!d.rejectedPaste&&!inflight.has(id)&&d.status==='Saved to working file'&&!operationsFor(d.base,d.blocks).length;
  if(inflight.has(id)||d.pending||d.pendingUndo||d.rejectedPaste||['Conflict','Recover save','Save unavailable'].includes(d.status)||magazine&&!clean())throw Error('Save or resolve your edits before downloading Markdown.');
  // Magazine download only reads a clean saved draft; it cannot start or recover a save.
  if(!magazine)await flush(d);
  if(!stillHere()||!clean())throw Error('The draft changed or could not be saved. Download again after saving.');
  const expected=clone(d.expected),savedRaw=d.serverRaw;
  const result=await readDocument(d);
  validateResult(d,result);
  const stable=value=>JSON.stringify(value,(_,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a.localeCompare(b))):item);
  const sameOwner=value=>Object.fromEntries(['id','parentStudyId','originalId','originalHash','parentStudyKey','partKey','kind','authority','sourceBindingId'].map(key=>[key,value?.[key]??null]));
  const manuscriptExpected=value=>({...value,bindingHash:null,workflow:{...value?.workflow,edits:null}});
  const sameMagazineOwner=value=>Object.fromEntries(['kind','storyId','pieceId','path','partKey'].map(key=>[key,value?.[key]??null]));
  const unchangedWriting=result=>magazine?result.selection?.storyId===d.owner.storyId&&result.selection?.pieceId===id&&result.selection?.edition==='working'&&result.authority?.kind==='magazine'&&typeof d.owner.path==='string'&&!!d.owner.path&&result.document?.path===d.owner.path&&d.paths?.draft===d.owner.path&&stable(sameMagazineOwner(d.owner))===stable(sameMagazineOwner(result.authority))&&stable(expected)===stable(result.expected)&&typeof result.raw==='string'&&result.raw===savedRaw&&stable(d.base)===stable(result.projection):result.binding.status==='ready'&&result.readiness?.ready!==false&&stable(manuscriptExpected(expected))===stable(manuscriptExpected(result.expected))&&typeof result.raw==='string'&&result.raw===savedRaw&&expected?.workflow?.draft===result.expected?.workflow?.draft&&expected?.correspondenceHash===result.expected?.correspondenceHash&&stable(d.base)===stable(result.projection)&&stable(sameOwner(editorIdentity(d)))===stable(sameOwner(result.binding));
  if(!stillHere()||!clean()||stable(expected)!==stable(d.expected)||!unchangedWriting(result))throw Error('The saved draft changed. Inspect the saved copy before downloading Markdown.');
  if(!crypto.subtle||typeof TextEncoder!=='function')throw Error('Markdown download needs a window that can verify the saved draft.');
  const bytes=new TextEncoder().encode(result.raw),digest=await crypto.subtle.digest('SHA-256',bytes),hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
  if(!stillHere()||!clean()||stable(expected)!==stable(d.expected)||hash!==expected?.workflow?.draft||hash!==result.expected?.workflow?.draft)throw Error('The saved draft could not be verified. Download again after saving.');
  // The first response can arrive late after another tab saves, even with the change stream disconnected.
  const currentSaved=magazine?result:await readDocument(d);
  if(!magazine)validateResult(d,currentSaved);
  if(!stillHere()||!clean()||stable(expected)!==stable(d.expected)||!unchangedWriting(currentSaved))throw Error('The saved draft changed. Inspect the saved copy before downloading Markdown.');
  // Same words and correspondence may outlive a device recovery or journal append.
  // Refresh only the verified owner snapshot; never replace browser blocks/history/notes.
  if(stable(expected)!==stable(currentSaved.expected)){adoptServer(d,currentSaved);persist();cue(p)}
  const blob=new Blob([bytes],{type:'text/markdown;charset=utf-8'}),url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=(String(editorIdentity(d).title||p.title||'Working draft').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').trim()||'Working draft')+' - draft.md';link.hidden=true;
  try{document.body.append(link);link.click();if(typeof toast==='function')toast('Markdown draft downloaded; review marks are retained.')}finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
 }
 async function previewSavedVersion(p,r,d,key,trigger){
  if(!d)return;
  const versionOperationId=key.split(':')[1],position=key.startsWith('preview-before:')?'before':'after';
  const bindingId=editorIdentity(d).id,parentStudyId=p.id,epoch=openEpoch;
  const intent={bindingId,parentStudyId},drawer=trigger?.closest('#wbf-drawer[data-tool="history"]');
  r.live.versionRequest=intent;
  delete r.live.versionError;
  document.querySelector('[data-draft-history-error]')?.remove();
  const stillHere=()=>current()===p&&isDraft(p)&&activeDoc(p)===d&&openEpoch===epoch;
  const followComparison=()=>drawer?.matches('#wbf-drawer[data-tool="history"]')
   &&(document.activeElement===document.body||drawer.contains(document.activeElement));
  let follow=false;
  document.querySelectorAll('[data-draft-action="restore-version"]').forEach(button=>{button.disabled=true;});
  try{
   const version=await request('history-preview',{bindingId,parentStudyId,versionOperationId,position});
   if(r.live.versionRequest!==intent||!stillHere())return;
   if(version.bindingId!==bindingId||version.parentStudyId!==parentStudyId||version.versionOperationId!==versionOperationId||version.position!==position)
    throw Error('The selected version could not be verified. Open it again.');
   r.live.version=version;
   follow=followComparison();
  }catch(error){
   if(r.live.versionRequest!==intent||!stillHere())return;
   delete r.live.version;
   r.live.versionError={...intent,message:error.message};
   follow=followComparison();
  }finally{
   if(r.live.versionRequest===intent){
    delete r.live.versionRequest;
    if(stillHere()){
     const panel=document.querySelector('[data-draft-history]');
     panel?.querySelector('.draft-version-comparison,[data-draft-history-error]')?.remove();
     panel?.insertAdjacentHTML('beforeend',historyResultHTML(p,d));
     cue(p);
     if(follow&&followComparison()&&drawer.contains(panel)){
      const pane=drawer.querySelector('.dr-body'),heading=panel.querySelector('.draft-version-comparison h3,[data-draft-history-error]');
      if(pane&&heading){
       heading.tabIndex=-1;
       heading.focus({preventScroll:true});
       pane.scrollTop+=heading.getBoundingClientRect().top-pane.getBoundingClientRect().top;
      }
     }
    }
   }
  }
 }
 async function handle(key,trigger){const p=current();if(!isDraft(p))return;const r=own(p),d=activeDoc(p);r.live.error='';try{if(key.startsWith('tab-preview:')){const found=recoveryVariants(d).find(v=>v.key===decodeURIComponent(key.slice(12)));if(!found)throw Error('Those retained words changed. Compare again.');r.live.tabPreview=clone(found);updateRecovery(d);return;}if(key==='tab-close'){delete r.live.tabPreview;updateRecovery(d);return;}if(key==='tab-restore'){await recoverTab(p,d,r);return;}if(key==='discard-earlier'){if(!legacyRecoveryAllowed(p,d))throw Error('Earlier writing belongs to its original piece.');delete r.local.browser;persist();render();return;}if(key==='bring-earlier'){if(magazineDoc(d))throw Error('Earlier browser words require exact comparison; they remain retained separately.');if(!d||!r.local.browser||editorIdentity(d).kind==='output-fork'||r.local.browser.originalId&&r.local.browser.originalId!==editorIdentity(d).originalId)throw Error('Earlier writing belongs to its original piece.');capture(p);if(d.pending||operationsFor(d.base,d.blocks).length)throw Error('Finish saving the current writing before bringing in earlier words.');const blocks=bringBlocks(d,r.local.browser);operationsFor(d.base,blocks);d.blocks=blocks;d.signature=JSON.stringify(blocks);d.sequence++;d.status='Unsaved changes';d.importingEarlier=true;persist();activate(p,d,false);await flush(d,true);return;}if(key.startsWith('preview:')||key.startsWith('preview-before:')){await previewSavedVersion(p,r,d,key,trigger);return;}if(key==='restore-version'){if(sameVersionOwner(d,r.live.versionRequest))throw Error('Wait for the selected version to open.');const version=r.live.version;if(!sameVersionOwner(d,version))throw Error('Preview a saved version of this piece first.');commitTyping();capture(p);if(d.pending||d.rejectedPaste||operationsFor(d.base,d.blocks).length||stableRecovery(d.expected)!==stableRecovery(version.expected))throw Error('The writing changed since this preview. Save and preview again before restoring.');d.pending={request:{bindingId:editorIdentity(d).id,parentStudyId:p.id,operationId:uuid(),expected:clone(d.expected),restoreOperationId:version.versionOperationId,restorePosition:version.position},route:'history-restore',sequence:d.sequence,blocks:clone(d.blocks),createdAt:new Date().toISOString()};persist();await flush(d,true);return;}if(key==='parts'){await catalog(p);return;}if(key.startsWith('part:')||key.startsWith('open:')){const id=key.slice(key.indexOf(':')+1),row=partRows(p).find(row=>row.originalId===id);if(!row)throw Error('That original draft is not in this project’s catalog.');leaveActive(p);if(!d&&r.local.browser&&!r.local.browser.originalId){r.local.browser.needsPartReview=true;persist();}await openCopy(p,id);return}if(key==='download-markdown'){await downloadMarkdown(p,d)}else if(key==='save'){commitTyping();capture(p);if(d)await flush(d,true)}else if(key==='retry'){if(d)await flush(d,true)}else if(key==='inspect'){if(magazineDoc(d)){const result=await magazineRequest('operation',null,{...magazineSelection(d),operationId:d.pending?.request.operationId});r.live.error='Save receipt: '+result.state;cue(p);return;}if(!d?.pending)return;const result=await request('inspect',{bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,operationId:d.pending.request.operationId});r.live.error='Save receipt: '+String(result.state||result.receipt?.state||'inspected')+'. Your words are retained.';cue(p)}else if(key==='recover'){if(magazineDoc(d)){await flushMagazine(d,true);return;}if(!d?.pending)return;const pending=d.pending;if(nativeRevisionKind(pending.request)){await recoverNativeRevision(p,d,pending);return;}const result=await request('recover',{bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,operationId:pending.request.operationId});adoptServer(d,result);delete d.pending;delete d.error;d.status=d.sequence===pending.sequence?'Saved to working file':'Unsaved changes';persist();cue(p);updateRecovery(d);if(d.status==='Unsaved changes')schedule(d)}else if(key==='read'){if(!d)return;r.live.inspect=await readDocument(d);validateResult(d,r.live.inspect);if(!recoveryTask)render()}else if(key==='keep-mine'){if(!d)return;await keepMine(p,d,r);}else if(key==='use-saved'){if(!d||!r.live.inspect)return;capture(p);d.localRevisions||=[];d.localRevisions.unshift({blocks:clone(d.blocks),history:clone(d.history),note:clone(d.note),savedAt:new Date().toISOString(),reason:'Before adopting saved copy'});d.localRevisions=d.localRevisions.slice(0,20);adoptServer(d,r.live.inspect);d.blocks=projectBlocks(r.live.inspect.projection);d.signature=JSON.stringify(d.blocks);d.sequence++;d.history=[];d.note=null;d.status='Saved to working file';delete d.pending;delete d.error;delete d.newerBy;delete r.live.inspect;persist();activate(p,d,false)}else if(key.startsWith('local:')){if(!d)return;const prior=d.localRevisions?.[Number(key.slice(6))];if(!prior)throw Error('That retained revision is unavailable.');capture(p);d.localRevisions.unshift({blocks:clone(d.blocks),history:clone(d.history),note:clone(d.note),savedAt:new Date().toISOString(),reason:'Before restoring retained words'});d.blocks=clone(prior.blocks);d.history=clone(prior.history||[]);d.note=clone(prior.note||null);d.signature=JSON.stringify(d.blocks);d.sequence++;d.status='Unsaved changes';delete d.pending;delete d.error;persist();activate(p,d,false);schedule(d)}else if(key==='history'){r.live.showHistory=!r.live.showHistory;render()}else if(key==='recent'){window.arLive?.openRecent?.()}else if(key==='disk-undo'||key.startsWith('undo:'))await diskUndo(p,key.startsWith('undo:')?key.slice(5):d.serverHistory.findLast(h=>h.canUndo)?.operationId)}catch(e){if(key==='download-markdown'&&(current()!==p||!isDraft(p)||activeDoc(p)!==d))return;r.live.error=e.message;cue(p);if(key==='download-markdown'&&typeof toast==='function')toast(e.message)}finally{if(recoveryTask)paintRecovery();}}

 function approvalClean(p,d){try{return !!d&&isDraft(p)&&activeDoc(p)===d&&!d.pending&&!d.rejectedPaste&&!inflight.has(editorIdentity(d).id)&&d.status==='Saved to working file'&&JSON.stringify(p.blocks)===d.signature&&!operationsFor(d.base,d.blocks).length}catch{return false}}
 async function approveWords(p,d,block,span,expected){if(current()!==p||activeDoc(p)!==d||!approvalClean(p,d))throw Error('Save or keep your current retained edits before approving these words. Nothing was submitted.');if(JSON.stringify(d.expected)!==JSON.stringify(expected)||!d.approvalReview?.blocks?.some(row=>row.id===block.id&&row.seenBlockHash===block.seenBlockHash&&row.spans.some(mark=>mark.rawFrom===span.rawFrom&&mark.rawTo===span.rawTo&&mark.seenMarkupHash===span.seenMarkupHash)))throw Error('These approval words changed. Read the current saved copy before deciding.');clearTimeout(timers.get(editorIdentity(d).id));const operation={kind:'approveMark',id:block.id,rawFrom:span.rawFrom,rawTo:span.rawTo,seenBlockHash:block.seenBlockHash,seenMarkupHash:span.seenMarkupHash,humanDecision:true};d.pending={request:{bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,operationId:uuid(),expected:clone(expected),operations:[operation]},sequence:d.sequence,blocks:clone(d.blocks),createdAt:new Date().toISOString()};persist();await flush(d,true);}
 let approvalObserver=null;
 function renderApprovals(){approvalObserver?.disconnect();approvalObserver=null;document.querySelectorAll('[data-approval-margin]').forEach(el=>{if(el.dataset.approvalMargin==='none')el.style.removeProperty('margin-bottom');else el.style.setProperty('margin-bottom',el.dataset.approvalMargin,el.dataset.approvalMarginPriority||'');delete el.dataset.approvalMargin;delete el.dataset.approvalMarginPriority});document.querySelectorAll('.draft-approval-rail').forEach(el=>el.remove());const p=current(),d=isDraft(p)?activeDoc(p):null,editor=document.getElementById('manuscript');if(!d||!editor||document.body.dataset.writeView==='preview')return;const offered=d.approvalReview?.blocks||[];if(!offered.length)return;let layout=editor.parentElement;if(!layout.classList.contains('draft-approval-layout')){layout=document.createElement('div');layout.className='draft-approval-layout';editor.before(layout);layout.append(editor);}const rail=document.createElement('div');rail.className='draft-approval-rail';rail.contentEditable='false';rail.setAttribute('aria-label','Marked wording review');layout.append(rail);const pairs=[];for(const block of offered){const paragraph=[...editor.children].find(el=>el.dataset.block===block.id);if(!paragraph)continue;const group=document.createElement('div');group.className='draft-mark-approvals';group.dataset.approvalBlock=block.id;for(const span of block.spans||[]){const row=document.createElement('div');row.className='draft-mark-approval';const preview=document.createElement('span');preview.className='draft-mark-preview';preview.textContent=span.preview;const button=document.createElement('button');button.type='button';button.className='draft-action';button.dataset.draftApprove='true';button.textContent='Keep wording';button.disabled=!approvalClean(p,d);const expected=clone(d.expected);button.onclick=()=>{own(p).live.error='';void approveWords(p,d,clone(block),clone(span),expected).catch(error=>{own(p).live.error=error.message;cue(p)});};const context=document.createElement('section');context.className='draft-mark-context';const summary=document.createElement('h4');summary.textContent='Review context';const origin=document.createElement('p');origin.textContent='Marked in the saved draft. These words are already in your manuscript; keeping them removes the review highlight without replacing any words.';const missing=document.createElement('p');missing.textContent='Earlier wording and suggestion author were not recorded with this mark. History may contain earlier saved versions.';const history=document.createElement('button');history.type='button';history.className='draft-action';history.dataset.draftMarkHistory='';history.textContent='View history';history.onclick=()=>{const control=document.querySelector('[data-wbf-tool="history"]');if(control)control.click();else window.studyDraft?.showHistory?.();};context.append(summary,origin,missing,preview,history);const label=document.createElement('span');label.className='draft-mark-label';label.textContent='Marked for review';row.append(label,button,context);group.append(row);}if(group.children.length){rail.append(group);pairs.push({paragraph,group});}}const position=()=>{for(const {paragraph,group} of pairs){if(!Object.hasOwn(paragraph.dataset,'approvalMargin')){paragraph.dataset.approvalMargin=paragraph.style.getPropertyValue('margin-bottom')||'none';paragraph.dataset.approvalMarginPriority=paragraph.style.getPropertyPriority('margin-bottom');}paragraph.style.setProperty('margin-bottom',(group.offsetHeight+16)+'px','important');group.style.top=(paragraph.getBoundingClientRect().bottom-layout.getBoundingClientRect().top+4)+'px';}};position();if(typeof ResizeObserver==='function'){approvalObserver=new ResizeObserver(position);approvalObserver.observe(layout);for(const {group} of pairs)approvalObserver.observe(group);}}
 function wireControls(){cue();renderApprovals();}
 document.addEventListener('click',event=>{const button=event.target?.closest?.('[data-draft-action]')||event.target?.parentElement?.closest?.('[data-draft-action]');if(!button||button.disabled||button.getAttribute('aria-disabled')==='true')return;event.preventDefault();handle(button.dataset.draftAction,button);});
 blockHTML=function(b){if(b.draftOpaque){let html=b.html;if(b.draftOpaqueVersion!==2){const row=activeDoc(current())?.base.find(r=>r.id===b.id);html=readableOpaque(row?.raw||textOf(b)).html}return `<div data-block="${esc(b.id)}" data-source="${esc(b.source)}" contenteditable="false" class="draft-protected${b.draftMetadata?' draft-working-note-only':''}" title="Protected source formatting · read-only. Exact markup is retained in Working file details.">${html}</div>`;}return original.blockHTML(b)};
 article=function(p){const html=original.article(p);if(!isDraft(p))return html;const d=activeDoc(p);return banner(p)+(magazineDoc(d)&&!d.editable?html.replace('contenteditable="true"','contenteditable="false"'):html).replace(d?'LOCAL STUDY COPY · ORIGINAL STATUS RETAINED':'___no___',magazineDoc(d)?'EXISTING WORKING DRAFT':'OWNED WORKING COPY · ORIGINAL READ-ONLY').replace('<div class="marginHint">',contextHTML(p)+'<div class="marginHint">')};
 save=function(){saveBrowser();if(supported(current()))capture(current())};
 onTyping=function(el){if(document.body.dataset.writeView==='preview'||activeComposition()?.editor===el)return;const p=current(),d=isDraft(p)?activeDoc(p):null;if(d){for(const node of [...el.childNodes])if(node.nodeType===Node.TEXT_NODE){const paragraph=document.createElement('p');node.before(paragraph);paragraph.append(node);}const used=new Set();for(const child of el.children){if(!child.dataset.block||used.has(child.dataset.block))child.dataset.block=uuid();used.add(child.dataset.block)}}const previous=new Map(p.blocks.map(b=>[b.id,b]));const oldApplying=applying;if(d)applying=true;try{original.onTyping(el);if(d){p.blocks=p.blocks.map(b=>{const old=previous.get(b.id),baseline=d.base.find(row=>row.id===b.id);return {...b,draftOpaque:old?.draftOpaque||baseline?.safe===false,draftNotes:old?.draftNotes||!!baseline?.notes,draftMetadata:old?.draftMetadata,draftOpaqueVersion:old?.draftOpaqueVersion}});saveBrowser();}}finally{applying=oldApplying}if(isDraft(p))capture(p,true);if(isDraft(p))cue(p)};
 document.addEventListener('compositionstart',event=>{
  const editor=event.target.closest?.('#manuscript'),project=current();
  if(!editor||!isDraft(project))return;
  const draft=activeDoc(project);
  composition?.finish();
  let finish;
  const done=new Promise(resolve=>{finish=resolve;});
  composition={editor,project,draft,epoch:openEpoch,refresh:null,done,finish};
  if(draft)clearTimeout(timers.get(editorIdentity(draft).id));
 },true);
 document.addEventListener('compositionend',event=>{
  const pending=composition;
  if(!pending||event.target.closest?.('#manuscript')!==pending.editor)return;
  composition=null;
  const {editor,project,draft,epoch,refresh}=pending;
  try{
   if(editor.isConnected&&current()===project&&isDraft(project)&&activeDoc(project)===draft&&openEpoch===epoch){
    onTyping(editor);
    if(draft&&(draft.status==='Unsaved changes'||draft.pending))schedule(draft);
    if(refresh)void liveRefresh(refresh);
   }
  }finally{pending.finish();}
 },true);
 wireDocument=function(){original.wireDocument();const el=document.getElementById('manuscript');if(!el||!isDraft(current())||!activeDoc(current()))return;const hold=(message,paste)=>{const d=activeDoc(current());if(!d)return;if(paste)d.rejectedPaste={...paste,retainedAt:new Date().toISOString()};d.status='Save unavailable';d.error=message;persist();cue();updateRecovery(d)};el.addEventListener('beforeinput',event=>{if(/^format/.test(event.inputType||'')){event.preventDefault();hold('Inline formatting is unavailable in the owned copy. Existing words and formatting are retained.')}});el.addEventListener('paste',event=>{const html=event.clipboardData?.getData('text/html')||'',text=event.clipboardData?.getData('text/plain')||'';if(html&&(/style\s*=|<(?:b|strong|i|em|a|font|u|s|mark|img|script|iframe|video|audio)\b/i.test(html))){event.preventDefault();hold('Rich formatting was retained locally instead of changing the owned file. Use Paste and Match Style to insert words only.',{html,text})}});};
 refreshDiscussion=function(){original.refreshDiscussion();if(isDraft(current())){const margin=document.getElementById('margin');if(margin&&!margin.querySelector('.draft-context'))margin.insertAdjacentHTML('afterbegin',contextHTML(current()))}};
 openInstruction=function(){const p=current(),d=isDraft(p)?activeDoc(p):null,id=selected?.anchor||activeBlock;if(d&&d.base.find(row=>row.id===id)?.safe===false){toast('This passage retains protected source formatting. Use an editable paragraph for a wording discussion.');return}original.openInstruction()};
 setView=function(view){if(view==='article'&&supported(current()))current().viewedStage=5;original.setView(view)};
 function writePhase(stage){if([5,6].includes(stage)&&!current().referenceOnly){const mode=stage===6?'preview':'edit';if(current().view==='article'&&current().viewedStage===5&&document.getElementById('manuscript')){setWriteView(mode);return;}rememberPosition();const p=current();delete p.readSource;p.viewedStage=5;p.view='article';p.referenceOnly=false;selected=null;activeBlock=null;keyboardBlock=null;writeRoom().mode=mode;saveBrowser();render();return;}original.viewPhase(stage)}
 viewPhase=writePhase;
 function manuscriptReader(p){const words=p.blocks.map(b=>'<section data-draft-passage="'+esc(b.id)+'">'+readonlyHTML(blockHTML(b))+'</section>').join('');return `<article class="document"><h1>${esc(p.title||editorIdentity(activeDoc(p))?.title)}</h1><div class="manuscript draft-read-words">${words}</div></article>`;}
 function readCopy(p){const d=activeDoc(p);return `<section class="phaseReader draft-reading"><div class="draft-row"><strong>Current writing copy</strong><span data-draft-status class="draft-status">${esc(d.status)}</span><button class="draft-action" onclick="window.studyDraft.edit()">Open the draft</button></div>${manuscriptReader(p)}<details class="draft-details"><summary>Earlier original draft · read-only</summary>${original.phaseReader(p)}</details></section>`;}
 phaseReader=function(p){if(p.viewedStage===6&&p.readSource!=='browser'&&supported(p)&&activeDoc(p))return readCopy(p);return original.phaseReader(p)};
 historicalNotice=function(p,stage){if(stage===6&&p.readSource==='browser')return '<div class="historicalToolbar"><span>Browser writing · read-only · working file unchanged</span></div>';if(stage===6&&magazineDoc(activeDoc(p)))return '<div class="historicalToolbar"><span>Current working draft · earlier editions stay separate</span><button onclick="window.studyDraft.edit()">Edit</button></div>';if(stage===6&&supported(p)&&activeDoc(p))return '<div class="historicalToolbar"><span>Read your working copy · source original remains read-only</span><button onclick="window.studyDraft.edit()">Open the draft</button></div>';return original.historicalNotice(p,stage)};
 workflowBar=function(p){
  let html=original.workflowBar(p);if(!supported(p))return html;
  html=html.replace('View step 5: Draft (read-only)','View step 5: Draft (working copy)').replace('Draft · retained record available, not a completion claim','Draft · continuous working editor');
  const d=activeDoc(p),exactEditableMagazine=p===current()&&magazineDoc(d)&&d.editable===true&&d.parentStudyId===p.id&&p.magazineDraft?.storyId===d.owner.storyId&&p.magazineDraft?.pieceId===d.owner.pieceId;
  if(exactEditableMagazine)html=html.replace('View step 9: Photos placed (read-only)','View step 9: Photos placed (working draft)').replace('Photos placed · snapshot connection gap','Photos placed · current working draft').replace('Photos placed · retained record available, not a completion claim','Photos placed · current working draft');
  return html;
 };
 render=function(){if(current().id!==lastProject){lastProject=current().id;openEpoch++;}renderEpoch++;original.render();activeComposition();applyWriteView();if(recoveryTask)paintRecovery();if(isDraft(current())){wireControls();if(!resuming)void ensureWorking(current());cue(current())}presenceSoon()};
 // Synchronous device drafts precede best-effort idle/leave saves.
 window.addEventListener('pagehide',()=>{for(const d of Object.values(disk.documents))if(d.status==='Unsaved changes'||d.pending)flush(d);persist();suspendWriter()});document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'){if(isDraft(current()))capture(current());for(const d of Object.values(disk.documents))if(d.status==='Unsaved changes'||d.pending)flush(d);persist()}});
 // Read only the active owner's already-loaded receipt metadata. No fetch,
 // prose/history copy, writer activation or Undo admission is exposed.
 function currentSavedHistory(){
  const p=current(),d=supported(p)?activeDoc(p):null;if(!magazineDoc(d))return null;
  return {owner:clone(d.owner),parentStudyId:d.parentStudyId,savedHash:d.expected?.workflow?.draft,
   rows:(Array.isArray(d.serverHistory)?d.serverHistory:[]).filter(row=>row&&row.state==='committed').map(row=>({operationId:row.operationId,state:row.state,modifiedAt:row.modifiedAt,actor:row.actor,beforeHash:row.beforeHash,afterHash:row.afterHash}))};
 }
 function currentProof(){const d=supported(current())?activeDoc(current()):null;return d?{bindingId:magazineDoc(d)?null:editorIdentity(d).id,...(magazineDoc(d)?{owner:clone(d.owner),editable:d.editable===true}:{}),parentStudyId:editorIdentity(d).parentStudyId,expected:clone(d.expected),draftHash:d.expected?.workflow?.draft,sequence:d.sequence||0,dirty:!!d.pending||d.status!=='Saved to working file'}:null;}
 const actorName=actor=>window.c3Shell?.actorName?.(actor)||(String(actor||'').startsWith('human:')?'You':'Someone');
 const clock=at=>{const t=Date.parse(at);return Number.isFinite(t)?new Date(t).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):'';};
 function heldMessage(h){return actorName(h.actor)+' is working on this'+(h.reason?' ('+h.reason+')':'')+' until '+clock(h.expiresAt)+'. Nothing was written; your words wait here and save when they finish.';}
 function newerMessage(by){const name=actorName(by?.actor);return (by?(name==='You'?'You saved a newer version in another window':name+' saved a newer version')+(by.at?' at '+clock(by.at):'')+'.':'A newer version was saved.')+' Compare it with your words, or keep yours.';}
 // Who saved the version that refused this save: the live stream if it told us, else the journal.
 async function nameNewer(d){try{let by=d.newerBy;if(!by&&typeof fetch==='function'){const r=await fetch('/api/journal?'+new URLSearchParams({kind:magazineDoc(d)?'story':'draft',id:magazineDoc(d)?d.owner.storyId:editorIdentity(d).id,status:'committed',limit:'5'}));const lines=r.ok?(await r.json()).lines||[]:[];const line=lines.find(l=>!ownOps.has(l.operationId));if(line)by={actor:line.actor,client:line.client,at:line.ts};}if(d.status!=='Conflict')return;if(by)d.newerBy=by;d.error=newerMessage(by);persist();cue();if(isDraft(current())&&activeDoc(current())===d)updateRecovery(d);}catch{}}
 // Keep mine, paragraph by paragraph: start from the newer saved version, put back every paragraph changed here (mine win
 // where both changed one), drop the ones deleted here, and add the ones written here after the paragraph they followed.
 // Paragraphs only the other side changed keep their newer words. The result is one ordinary guarded save.
 const sameBlock=(a,b)=>!!a&&!!b&&blockKind(a)===blockKind(b)&&textOf(a)===textOf(b)&&JSON.stringify(semanticMarks(a.html))===JSON.stringify(semanticMarks(b.html));
 function mergeMine(oldBase,newBase,mine){
  const before=new Map(projectBlocks(oldBase).map(b=>[b.id,b])),theirs=projectBlocks(newBase),theirIds=new Set(theirs.map(b=>b.id)),mineById=new Map(mine.map(b=>[b.id,b])),out=[];
  const changedHere=b=>!sameBlock(before.get(b.id),b);
  for(const t of theirs){const m=mineById.get(t.id);if(m){out.push(changedHere(m)?m:t);continue}if(before.has(t.id)&&sameBlock(before.get(t.id),t))continue;out.push(t);}
  mine.forEach((b,i)=>{if(theirIds.has(b.id))return;if(before.has(b.id)&&!changedHere(b))return;const prev=mine.slice(0,i).reverse().find(x=>out.some(o=>o.id===x.id)),at=prev?out.findIndex(o=>o.id===prev.id)+1:0;out.splice(at,0,b);});
  return out.length?out:mine;
 }
 async function keepMine(p,d,r){if(magazineDoc(d))throw Error('Compare the exact saved draft first. Paragraph identities are scoped to the file revision; your local words remain retained.');if(isDraft(p)){commitTyping();capture(p)}if(inflight.has(editorIdentity(d).id))throw Error('A save is still running. Try Keep mine again in a moment.');const latest=await readDocument(d);if(current()!==p||activeDoc(p)!==d)throw Error('The selected piece changed. Your words are retained.');validateResult(d,latest);if(!Array.isArray(latest.projection)||!latest.expected)throw Error('The saved copy needs recovery before your words can be kept.');const mine=clone(d.blocks),oldBase=clone(d.base);d.localRevisions||=[];d.localRevisions.unshift({blocks:clone(mine),history:clone(d.history||[]),note:clone(d.note||null),savedAt:new Date().toISOString(),reason:'Before keeping my words over a newer saved version'});d.localRevisions=d.localRevisions.slice(0,20);adoptServer(d,latest);const merged=mergeMine(oldBase,latest.projection,mine);d.blocks=merged;d.signature=JSON.stringify(merged);d.sequence=(d.sequence||0)+1;delete d.pending;delete d.error;delete d.newerBy;delete d.lockedBy;delete r.live.inspect;d.status='Unsaved changes';persist();if(isDraft(p))activate(p,d,false);else cue(p);await flush(d,true);}
 // Live sync (review F-25): a change to the open working copy made elsewhere is read at once. Clean words follow the
 // saved copy quietly; unsaved words are never overwritten — the save is held as a Conflict that names who saved.
 let liveBusy=false,liveAgain=null;
 const NOT_CONTENT=/^(presence|lease\.|handoff|needs-decision)/;
 async function liveRefresh(event){
  const p=current(),d=supported(p)?activeDoc(p):null;if(!d)return;
  if(!event.reset){if((magazineDoc(d)?event.scope?.kind!=='story'||event.scope.id!==d.owner.storyId:event.scope?.kind!=='draft'||event.scope.id!==editorIdentity(d).id)||NOT_CONTENT.test(event.kind||'')||event.operationId&&ownOps.has(event.operationId))return;}
  if(activeComposition()?.draft===d){composition.refresh=event;return;}
  if(liveBusy||inflight.has(editorIdentity(d).id)){liveAgain=event;if(!liveBusy)setTimeout(()=>{const again=liveAgain;liveAgain=null;if(again)void liveRefresh(again)},400);return;}
  liveBusy=true;
  try{
   if(isDraft(p)){commitTyping();capture(p)}
   const seen=d.sequence||0,result=await readDocument(d);
   if(current()!==p||activeDoc(p)!==d)return;
   if(activeComposition()?.draft===d){composition.refresh=event;return;}
   validateResult(d,result);if(!Array.isArray(result.projection)||!result.expected)return;
   if(stableRecovery(result.expected)===stableRecovery(d.expected))return;
   const by=event.reset?null:{actor:event.actor,client:event.client,at:event.at};
   let clean=false;try{clean=!d.pending&&!d.rejectedPaste&&!inflight.has(editorIdentity(d).id)&&(d.sequence||0)===seen&&d.status==='Saved to working file'&&!operationsFor(d.base,d.blocks).length}catch{}
   if(clean){
    const scroll=document.scrollingElement?.scrollTop||0;
    adoptServer(d,result);d.blocks=projectBlocks(result.projection);d.signature=JSON.stringify(d.blocks);d.sequence=seen+1;d.history=[];d.note=null;delete d.error;delete d.newerBy;persist();
    if(isDraft(p))activate(p,d,false);else{applying=true;try{p.blocks=clone(d.blocks);p.history=[];p.note=null;p.originalNotes=draftNotes(d);if(magazineDoc(d))p.magazineDraft={storyId:d.owner.storyId,pieceId:d.owner.pieceId};else p.ownedDraft={bindingId:editorIdentity(d).id,sequence:d.sequence};saveBrowser();render()}finally{applying=false}}
    if(document.scrollingElement)document.scrollingElement.scrollTop=scroll;
    if(by&&typeof toast==='function')toast(actorName(by.actor)+' saved a newer version'+(by.at?' at '+clock(by.at):'')+'. It is showing now.');
    return;
   }
   // Unsaved words here: hold them, stop the idle save (it would be refused), and say who changed the saved copy.
   clearTimeout(timers.get(editorIdentity(d).id));if(by)d.newerBy=by;d.status='Conflict';d.error=newerMessage(by);own(p).live.newer=true;persist();cue(p);if(isDraft(p))updateRecovery(d);if(!by)void nameNewer(d);
  }catch(error){console.warn('AR Create live sync: the working copy could not be re-read.',error.message)}
  finally{liveBusy=false;if(liveAgain){const again=liveAgain;liveAgain=null;setTimeout(()=>void liveRefresh(again),0)}}
 }
 // Presence (review F-25): agents can see where Adrian is and whether he has unsaved words. Posted when the open record,
 // the step or the dirty state changes, and as a heartbeat each minute while the window is visible. The sequence only rises.
 const STEP_NAMES=['Material','Source','Research','Direction','Write','Read','Check','Media','Arrange','Audience','Share','Outputs'],SAFE_ID=/^[A-Za-z0-9._:-]{1,256}$/,session=uuid();
 let presenceSequence=0,presenceSent=null,presenceTimer=null;
 function presenceNow(){const p=current();if(!p)return null;const proof=currentProof(),step=p.view==='article'?5:Number(p.viewedStage)||0,scope=proof?.owner?{kind:'story',id:proof.owner.storyId}:proof?{kind:'draft',id:proof.bindingId}:{kind:'project',id:String(p.id)};if(!SAFE_ID.test(scope.id))return null;return {stage:STEP_NAMES[step-1]||'Home',scope,dirty:!!proof?.dirty};}
 // Background traffic (presence, catalog learning) runs only where the live stream exists: a real browser, never a test
 // page that counts this owner's own reads and saves.
 const background=()=>typeof EventSource==='function'&&typeof fetch==='function';
 function sendPresence(body,keepalive=false){if(!background())return;void fetch('/api/presence',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,session,sequence:++presenceSequence}),keepalive}).catch(()=>{});}
 function postPresence(force=false){const now=presenceNow();if(!now)return;const sig=JSON.stringify(now);if(!force&&presenceSent&&sig===presenceSent.sig)return;if(presenceSent&&JSON.stringify(presenceSent.now.scope)!==JSON.stringify(now.scope))sendPresence({scope:presenceSent.now.scope,dirty:false,leaving:true});presenceSent={sig,now};sendPresence(now);}
 const presenceSoon=()=>{clearTimeout(presenceTimer);presenceTimer=setTimeout(()=>postPresence(),300)};
 window.addEventListener('study-draft-change',presenceSoon);
 // The heartbeat runs only in a real browser (one with the live stream), never in a test page.
 if(typeof EventSource==='function')setInterval(()=>{if(document.visibilityState!=='hidden')postPresence(true)},60000);
 window.addEventListener('pagehide',()=>{if(presenceSent)sendPresence({scope:presenceSent.now.scope,dirty:false,leaving:true},true);presenceSent=null});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')postPresence(true)});
 function hookLive(){const live=window.c3Shell?.live;if(!live)return;live.on({kind:'draft'},event=>void liveRefresh(event));live.on({kind:'story'},event=>void liveRefresh(event));live.on({kinds:['study-draft.*']},event=>{if(!background())return;if(event.scope?.kind!=='draft'&&!(event.operationId&&ownOps.has(event.operationId)))void learnSupported()});}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',hookLive,{once:true});else setTimeout(hookLive,0);
 // Return to the current retained buffer for recovery; this never adopts a server revision.
 function resumeCurrent({bindingId,parentStudyId}={}){const p=current(),d=supported(p)?activeDoc(p):null;if(!d||typeof bindingId!=='string'||!bindingId||p.id!==parentStudyId||editorIdentity(d).id!==bindingId||editorIdentity(d).parentStudyId!==parentStudyId)throw Error('Choose the exact current working copy in this project to resume its retained words.');if(isDraft(p))return currentProof();resuming=true;try{activate(p,d,false);}finally{resuming=false;}return currentProof();}
 async function refreshSaved({bindingId,parentStudyId,sequence}={}){const p=current(),d=supported(p)?activeDoc(p):null;if(!d)throw Error('Open a working copy in Draft first.');if(isDraft(p)){commitTyping();capture(p)}const id=editorIdentity(d).id,parent=editorIdentity(d).parentStudyId,seen=d.sequence||0;const clean=()=>!d.pending&&!d.rejectedPaste&&!inflight.has(id)&&!operationsFor(d.base,d.blocks).length;if((bindingId!==undefined&&bindingId!==id)||(parentStudyId!==undefined&&parentStudyId!==parent)||(sequence!==undefined&&sequence!==seen)||!clean())throw Error('Save or resolve your edits in Draft before loading the saved copy.');const result=await readDocument(d);if(current().id!==p.id||activeDoc(current())!==d||(d.sequence||0)!==seen||!clean())throw Error('The working copy changed while loading. Your edits are retained.');validateResult(d,result);if(!Array.isArray(result.projection)||!result.expected)throw Error('The saved copy needs recovery in Draft before it can be loaded.');d.localRevisions||=[];d.localRevisions.unshift({blocks:clone(d.blocks),history:clone(d.history||[]),note:clone(d.note||null),savedAt:new Date().toISOString(),reason:'Before loading current saved copy'});d.localRevisions=d.localRevisions.slice(0,20);adoptServer(d,result);d.blocks=projectBlocks(result.projection);d.signature=JSON.stringify(d.blocks);d.sequence=seen+1;d.history=[];d.note=null;d.status='Saved to working file';delete d.error;persist();activate(p,d,false);return currentProof();}
 async function openPart({parentStudyId,bindingId}){const p=current();if(p.id!==parentStudyId)throw Error('The selected project changed.');const token=++openEpoch,stage=p.viewedStage,view=p.view,cat=await request('catalog',undefined,{freshCatalog:true}),row=readyParts(cat,parentStudyId).find(r=>r.bindingId===bindingId);if(!row||token!==openEpoch||current()!==p||p.viewedStage!==stage||p.view!==view)throw Error('Choose a ready owned part of this project.');own(p).live.catalog=cat;return openBinding({bindingId,parentStudyId});}
 function holdForContext({selectionRange,deferWorking=false}={}){const p=current(),d=isDraft(p)?activeDoc(p):null;if(!d){if(!deferWorking||!isDraft(p))return null;const token=uuid();contextHolds.set(token,{parentStudyId:p.id,browserOnly:true,deferWorking:true});commitTyping();capture(p);return {bufferToken:token,parentStudyId:p.id,browserOnly:true,browserSignature:JSON.stringify(p.blocks)};}commitTyping();capture(p);clearTimeout(timers.get(editorIdentity(d).id));const token=uuid(),node=document.getElementById('manuscript'),selection=window.getSelection();let range=selectionRange&&node?.contains(selectionRange.commonAncestorContainer)?selectionRange.cloneRange():null;if(!range&&node&&selection?.rangeCount&&node.contains(selection.getRangeAt(0).commonAncestorContainer))range=selection.getRangeAt(0).cloneRange();contextHolds.set(token,{bindingId:editorIdentity(d).id,parentStudyId:p.id,node,range,sequence:d.sequence,draftHash:d.expected?.workflow?.draft});return {bufferToken:token,bindingId:magazineDoc(d)?null:editorIdentity(d).id,...(magazineDoc(d)?{owner:clone(d.owner)}:{}),parentStudyId:p.id,draftHash:d.expected?.workflow?.draft,sequence:d.sequence,dirty:!!d.pending||d.status!=='Saved to working file',saveState:inflight.has(editorIdentity(d).id)?'pending':d.pending||['Save unavailable','Recover save','Conflict'].includes(d.status)?'failed':d.status==='Saved to working file'?'saved':'dirty'};}
 function releaseContext({bufferToken,restoreSelection=true,externalChange=false,cancelOnly=false}={}){const held=contextHolds.get(bufferToken),p=current(),d=cancelOnly&&held?disk.documents[held.bindingId]:supported(p)?activeDoc(p):null;if(cancelOnly&&held?.browserOnly){contextHolds.delete(bufferToken);return {released:true,cancelled:true,parentStudyId:held.parentStudyId};}if(cancelOnly&&held&&d&&held.bindingId===editorIdentity(d).id){contextHolds.delete(bufferToken);if(d.status==='Unsaved changes')schedule(d);return {released:true,cancelled:true,bindingId:editorIdentity(d).id};}if(!held||!d||held.bindingId!==editorIdentity(d).id||held.parentStudyId!==p.id)throw Error('The held writing belongs to another working copy.');if(restoreSelection&&held.draftHash!==d.expected?.workflow?.draft)throw Error('The saved writing changed. Your safety buffer remains retained for review.');const sameNode=!!held.node&&held.node===document.getElementById('manuscript');if(restoreSelection&&held.range&&sameNode){held.node.focus({preventScroll:true});const selection=window.getSelection();selection.removeAllRanges();selection.addRange(held.range);}if(externalChange){d.status='Conflict';d.error='The saved writing changed while context was open. Your words remain retained. Compare the saved copy.';persist();cue(p);updateRecovery(d);}contextHolds.delete(bufferToken);if(d.status==='Unsaved changes')schedule(d);const actualSelection=window.getSelection(),actualRange=actualSelection?.rangeCount?actualSelection.getRangeAt(0):null;const selectionRestored=!!(restoreSelection&&held.range&&sameNode&&actualRange&&actualRange.startContainer===held.range.startContainer&&actualRange.endContainer===held.range.endContainer&&actualRange.startOffset===held.range.startOffset&&actualRange.endOffset===held.range.endOffset);return {released:true,sameEditorNode:sameNode,selectionRestored,bindingId:editorIdentity(d).id,parentStudyId:p.id,draftHash:d.expected?.workflow?.draft,sequence:d.sequence};}
 async function focusPassage(id,{edit=false,highlight=false}={}){
  const p=current(),d=supported(p)?activeDoc(p):null,proof=currentProof();
  if(!d||typeof id!=='string'||p.blocks.filter(block=>block.id===id).length!==1||highlight&&proof?.dirty)return false;
  const identity=stableRecovery(editorIdentity(d)),exact=stableRecovery(proof),words=stableRecovery(p.blocks),beforeResuming=resuming;
  // This is a route inside the already-open exact copy. Reopening its owner here
  // would asynchronously repaint the document after the passage was scrolled.
  resuming=true;try{await viewPhase(edit?5:6);}finally{resuming=beforeResuming;}
  if(current()!==p||activeDoc(p)!==d||stableRecovery(editorIdentity(d))!==identity||stableRecovery(currentProof())!==exact||stableRecovery(p.blocks)!==words||p.blocks.filter(block=>block.id===id).length!==1)return false;
  const editor=document.getElementById('manuscript');
  const candidates=editor?[...editor.querySelectorAll('[data-block]')]:edit?[]:[...document.querySelectorAll('.draft-read-words [data-draft-passage]')];
  const matches=candidates.filter(node=>(editor?node.dataset.block:node.dataset.draftPassage)===id&&node.isConnected&&!node.hidden&&!node.closest('[hidden],[aria-hidden="true"]'));
  if(matches.length!==1)return false;const target=matches[0];
  if(textOf({html:target.innerHTML})!==textOf(p.blocks.find(block=>block.id===id)))return false;
  if(highlight){document.querySelectorAll('[data-draft-passage-active]').forEach(node=>node.removeAttribute('data-draft-passage-active'));target.setAttribute('data-draft-passage-active','');}
  target.scrollIntoView?.({block:'center',behavior:'smooth'});
  if(edit){editor?.focus();const range=document.createRange();range.selectNodeContents(target);range.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);}
  return true;
 }
 window.studyDraft={recoveryOwnership:()=>({state:!pageActive?'suspended':writerReady?leaseHeld?'exclusive':'independent':'pending',sessionId}),openRecovery,closeRecovery,recoveryState:()=>{const d=supported(current())?activeDoc(current()):null;return {count:recoveryChoices(current(),d).length,unavailable:!!storageError,needsReview:!!storageError||!!d?.error};},compare:async()=>{const p=current();if(!isDraft(p)||!activeDoc(p))return false;await handle('read');window.c3Shell?.reveal?.(document.getElementById('draft-recovery'));return true},showHistory:()=>{const p=current();if(!supported(p)||!activeDoc(p))return false;if(!isDraft(p))viewPhase(5);own(p).live.showHistory=true;render();return true},supports:id=>supported(state.projects.find(p=>p.id===id)),history:()=>handle('history'),previewVersion:async operationId=>{const p=current();if(!supported(p)||!activeDoc(p)||magazineDoc(activeDoc(p))||typeof operationId!=='string')return false;if(!isDraft(p))viewPhase(5);own(p).live.showHistory=true;delete own(p).live.version;await handle('preview:'+operationId);return !!own(p).live.version;},holdForContext,releaseContext,openBinding,openPart,resumeCurrent,reconcileNoopRecovery,readView:()=>supported(current())&&activeDoc(current())?manuscriptReader(current()):null,reviewState:()=>{const p=current(),d=supported(p)?activeDoc(p):null;return d&&!magazineDoc(d)?{bindingId:editorIdentity(d).id,parentStudyId:editorIdentity(d).parentStudyId,dirty:!approvalClean(p,d),blocks:(d.approvalReview?.blocks||[]).map(row=>({id:row.id,count:row.spans?.length||0}))}:null},currentBinding:()=>{const d=supported(current())?activeDoc(current()):null;return d&&!magazineDoc(d)?clone(d.binding):null},currentOwner:()=>{const d=activeDoc(current());return magazineDoc(d)?clone(d.owner):null},openMagazine,currentProof,currentSavedHistory,magazineArrangeState,getMagazineWordingDraft,retainMagazineWordingDraft,clearMagazineWordingDraft,annotateMagazinePlacement,saveMagazineCredits,describeMagazinePlacement,moveMagazinePlacement,focusMagazinePlacement,aspectMagazinePlacement,replaceMagazinePlacement,replaceMagazineAsset,insertMagazineAsset,retryMagazinePlacement,undoMagazinePlacement,refreshSaved,edit:()=>writePhase(5),read:()=>writePhase(6),setViewMode:setWriteView,viewMode:()=>current().view==='article'&&current().viewedStage===5?writeRoom().mode:'edit',flush:async()=>{const p=current();if(isDraft(p)){commitTyping();capture(p)}const d=supported(p)?activeDoc(p):null;if(d)await flush(d,true);return currentProof()},focusPassage};
 window.studyDraft.beginMagazineContext=beginMagazineContext;
 for(const d of Object.values(disk.documents)){const renderMap=new Map(projectBlocks(d.base||[]).map(b=>[b.id,b]));d.blocks=(d.blocks||[]).map(b=>{const raw=d.base.find(r=>r.id===b.id);return raw&&legacyOpaqueMatches(b,raw)?renderMap.get(b.id):b});d.signature=JSON.stringify(d.blocks)}for(const p of state.projects){if(!supported(p))continue;const d=activeDoc(p);if(!d)continue;if(magazineDoc(d)){if(p.magazineDraft?.pieceId!==d.owner.pieceId){own(p).local.active=null;continue;}p.blocks=clone(d.blocks);continue;}if(!p.ownedDraft&&p.blocks.some(b=>d.base.some(row=>row.id===b.id))){p.ownedDraft={bindingId:editorIdentity(d).id,sequence:d.sequence||0}}if(p.ownedDraft?.bindingId!==editorIdentity(d).id){own(p).local.active=null;continue}p.blocks=p.blocks.map(b=>{const raw=d.base.find(r=>r.id===b.id);return raw&&legacyOpaqueMatches(b,raw)?projectBlocks([raw])[0]:b});if(resumedSession||(p.ownedDraft.sequence||0)<(d.sequence||0)){p.blocks=clone(d.blocks);p.history=clone(d.history||[]);p.note=clone(d.note||null);p.ownedDraft.sequence=d.sequence;p.originalNotes=draftNotes(d);saveBrowser()}else if(isDraft(p)&&JSON.stringify(p.blocks)!==d.signature)capture(p)}for(const p of state.projects)if(supported(p))own(p).live.legacyAtOpen=!!own(p).local.browser;persist();
 if(locks)queueMicrotask(()=>beginWriter(priorSession&&lastDurable===priorSession&&parseDisk(priorRaw)?{id:priorSession,raw:priorRaw}:null));
 window.addEventListener('online',()=>{for(const d of Object.values(disk.documents))if(d.retryable)void flush(d,true);if(isDraft(current()))void ensureWorking(current());});
 const magazineLink=new URL(location.href).searchParams;if(magazineLink.has('magazineStory')&&magazineLink.has('magazinePiece'))queueMicrotask(()=>openMagazine({storyId:magazineLink.get('magazineStory'),pieceId:magazineLink.get('magazinePiece'),parentStudyId:current().id}).catch(error=>{own(current()).live.error=error.message;cue();}));
 render();if(background())void learnSupported();for(const d of Object.values(disk.documents)){if(d.status==='Unsaved changes'&&!d.pending?.request.undoOperationId)schedule(d);else if(d.pending&&d.retryable)timers.set(editorIdentity(d).id,setTimeout(()=>flush(d,true),1500));}
})();
