/* Version two: Read. The saved words of one piece of one subject, set on the same page as Write and with nothing to edit:
   no margin, no suggestions, no Undo. Address: #/read/<subject>?piece=<output id>. It reads the draft with study-draft.read
   and never changes it. The sub bar and the finding of the piece's words are Write's (v2.shared.write.bar and .locate).
   If he has unsaved words in Write on this device, it says so rather than silently showing older words. When the saved
   draft changes while it is open (the change stream), the new words are shown. "Earlier original draft" is left out: the
   existing workspace's Read does not show it for a piece written here, and no command reads it. Every rule starts with .rd. */
(function(v2){
 'use strict';
 const {esc,icon}=v2.ui,root=window,doc=document;

 // ---------- pure helpers (pinned by tests/v2-read.test.mjs) ----------
 /** How many words the rows hold. */
 const wordCount=rows=>(rows||[]).reduce((n,r)=>n+(String(r.words||'').trim().match(/\S+/g)||[]).length,0);
 const countLabel=n=>n===1?'1 word':n.toLocaleString('en-GB')+' words';
 function unsavedOnDevice(bindingId,rows){
  if(!bindingId)return false;
  const tab=v2.shared.nativeTabDraft?.(bindingId);
  if(unsavedIn(tab,rows))return true;
  try{return unsavedForBinding(root.localStorage,bindingId,rows,tab);}catch{return false;}
 }
 /** Whether the words Write keeps on this device (its stored text) differ from the saved ones in `rows`: an edit that is not
     what is saved, or a new paragraph with words in it. */
 function storedDraft(raw){try{return JSON.parse(raw||'null');}catch{return null;}}
 function unsavedIn(raw,rows,cleared){
  const s=storedDraft(raw);
  if(!s||(s.v!==1&&s.v!==2)||!Array.isArray(s.edits)||!Array.isArray(s.added))return false;
  if(cleared&&cleared.tab===s.tab&&s.at<=cleared.at)return false;
  const saved=new Map((rows||[]).map(r=>[r.id,r]));
  if(s.added.some(a=>a&&typeof a.text==='string'&&a.text.trim()))return true;
  return s.edits.some(([rid,text,original])=>{const r=saved.get(rid);return r?String(text)!==r.words:String(text)!==String(original??'');});
 }
 /** Version three keeps each live tab's words in its own slot. Read and Check inspect every slot of this exact draft. */
 const draftSlot=(key,bindingId)=>key==='ar-v2-write:'+bindingId||key==='ar-v3-write:'+bindingId||
  key.startsWith('ar-v3-write:'+bindingId+':')&&/^\d+$/.test(key.slice(('ar-v3-write:'+bindingId+':').length));
 function unsavedForBinding(storage,bindingId,rows,tab){
  if(!storage||!bindingId)return false;
  const cleared=storedDraft(tab);
  try{
   for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key||!draftSlot(key,bindingId))continue;
    if(unsavedIn(storage.getItem(key),rows,cleared?.clean&&cleared.deviceKey===key?cleared:null))return true;
   }
  }catch{return false;}
  return false;
 }
 /** Whether the words Write keeps on this device for a Magazine story (one entry for each paragraph) are not in the Magazine yet. */
 function storyUnsaved(story){
  const S=v2.shared.writeStory;
  return !!S&&S.keptEntries(story).some(S.keptUnsaved);
 }
 function rowHTML(r){
  if(r.kind==='heading')return `<h2 class="rd-h" data-row="${esc(r.id)}">${esc(r.words)}</h2>`;
  if(r.kind==='blockquote')return `<blockquote class="rd-q" data-row="${esc(r.id)}">${esc(r.words)}</blockquote>`;
  return `<p class="rd-p" data-row="${esc(r.id)}">${esc(r.words)}</p>`;
 }
 /** Whether a change of this kind alters the saved words (a save, undo, restore, recover); a check, inspect or read does not. */
 const changesWords=kind=>/^study-draft[.-]/.test(String(kind||''))&&!/^study-draft[.-](check|inspect|read|catalog|history-preview|root-recovery\.get)/.test(String(kind));
 v2.shared.read=Object.freeze({wordCount,countLabel,unsavedIn,unsavedForBinding,unsavedOnDevice,draftSlot,storyUnsaved,rowHTML,changesWords});

 v2.screen({id:'read',route:'read/:id',title:'Read',
  render:()=>'<div class="v2-page wr rd" data-rd><p class="wr-wait" role="status">Opening the reading.</p></div>',
  mount(el,ctx){live=open(el.querySelector('[data-rd]'),ctx);return live.ready;},
  unmount(){live?.leave();live=null;}});
 let live=null;

 function open(page,ctx){
  const id=ctx.params.id;
  const st={standing:null,forms:[],form:null,piece:null,bindingId:null,story:null,none:false,base:null,rows:[],unsaved:false};
  let timer=null,gone=false,newerKnown=false,readTicket=0,renderedRows=null,renderedNotice=null;
  const $=sel=>page.querySelector(sel);
  const write=()=>v2.shared.write;
  const scope=()=>({bindingId:st.bindingId,parentStudyId:id});
  const adv=section=>v2.advanced({subject:id,piece:st.piece||undefined,section});
  const to=mode=>v2.href(mode+'/:id',{id},{piece:st.piece||undefined});
  // A Magazine story's words are the Magazine's own (magazine.working-draft.read); any other subject's are its draft's.
  const readDraft=()=>st.story?v2.call('magazine.working-draft.read',{storyId:st.story.storyId,pieceId:st.story.pieceId,edition:'working'}):v2.call('study-draft.read',scope());
  const sameRevision=(a,b)=>st.story?a?.document?.hash===b?.document?.hash:JSON.stringify(a?.expected)===JSON.stringify(b?.expected);
  const rowsOf=read=>st.story?write().storyRows(read):write().rowsOf(read);
  const watching=()=>st.story?st.story.storyId:st.bindingId;

  function plain(text,{advanced=true}={}){
   page.innerHTML=`<div class="wr-none"><p role="status">${esc(text)}</p><p><a class="wr-btn" href="${esc(v2.href('subject/:id',{id}))}">${icon('back')}Back to the subject</a>${advanced?` <a class="wr-btn" href="${esc(adv('read'))}">Open in Advanced${icon('out')}</a>`:''}</p></div>`;
  }
  /** The bar and the page, before any words are on it (so a message can stand in the page's place). */
  function frame(){
   renderedRows=null;renderedNotice=null;
   const right=`<span class="wr-saved rd-count" data-rd-count></span><a class="wr-btn rd-edit" href="${esc(to('write'))}">Edit words</a>`;
   page.innerHTML=write().bar({id,forms:st.forms,form:st.form,piece:st.piece,mode:'read',right})+`
    <div class="wr-work" data-src="closed"><article class="wr-paper"><div class="wr-sheet">
     <p class="wr-saved wr-saved-m rd-count" data-rd-count role="status"></p>
     <h1 class="wr-title">${esc(st.form?.title||st.standing?.title||'')}</h1>
     <p class="rd-unsaved" data-rd-unsaved role="status" hidden></p>
     <p class="rd-stale" data-rd-stale role="status" hidden><span data-rd-stale-message></span> <button type="button" data-rd-retry hidden>Try again</button></p>
     <div class="rd-text" data-rd-text></div>
     <div class="rd-foot" data-rd-foot></div>
    </div></article></div>`;
  }
  function paint(){
   const text=$('[data-rd-text]');if(!text||st.none)return;
   const rows=st.preview?.rows||st.rows;
   st.unsaved=!!watching()&&v2.isHuman()&&(st.story?storyUnsaved(st.story):unsavedOnDevice(st.bindingId,st.rows));
   const un=$('[data-rd-unsaved]');
   const notice=st.preview?.rows?'preview':st.unsaved?'unsaved':'';
   if(un&&notice!==renderedNotice){
    const selection=root.getSelection();
    const anchor=rows===renderedRows&&!selection?.isCollapsed&&selection?.anchorNode;
    const block=anchor&&text.contains(anchor)&&(anchor.parentElement?.closest('[data-row]'));
    const top=block?.getBoundingClientRect?.().top;
    renderedNotice=notice;
    un.hidden=!notice;
    un.innerHTML=notice==='preview'?'Previewing your working words from Write.':notice==='unsaved'?`You have unsaved words in Write on this device. This page shows the saved version.&nbsp;<a href="${esc(to('write'))}">Open Write</a> to retry or review them.`:'';
    if(block)root.scrollBy(0,block.getBoundingClientRect().top-top);
   }
   if(rows===renderedRows)return;
   renderedRows=rows;
   const words=wordCount(rows);
   page.querySelectorAll('[data-rd-count]').forEach(n=>{n.textContent=rows.length?countLabel(words):'';});
   if(!rows.length){
    text.innerHTML=`<p class="rd-empty" role="status">This piece has no saved words yet.</p>`;
    $('[data-rd-foot]').innerHTML=`<a class="wr-btn rd-edit-foot" href="${esc(to('write'))}">Write the first words</a>`;
   }else{
    text.innerHTML=rows.map(r=>st.story&&root.studyReadableMarkdown?`<div data-row="${esc(r.id)}">${root.V2Parts.storyProse(r)}</div>`:rowHTML(r)).join('');
    $('[data-rd-foot]').innerHTML=`<a class="wr-btn rd-edit-foot" href="${esc(to('write'))}">Edit words</a><a class="wr-btn" href="${esc(to('check'))}">Check this piece</a>`;
   }
  }

  // ---------- keeping up with the saved words ----------
  function staleNotice(message='',retry=false){
   const notice=$('[data-rd-stale]');if(!notice)return;
   const label=$('[data-rd-stale-message]');
   if(label.textContent!==message)label.textContent=message;
   $('[data-rd-retry]').hidden=!retry;
   notice.hidden=!message;
  }
  async function refresh(){
   if(gone||st.none||st.preview?.rows||!watching()||!$('[data-rd-text]'))return;
   const ticket=++readTicket;
   let fresh;
   try{fresh=await readDraft();}
   catch{
    if(gone||ctx.signal.aborted||ticket!==readTicket)return;
    staleNotice(newerKnown?'Newer words exist, but they could not be read just now, so what you see here may be out of date.':'The saved words could not be read again just now, so what you see here may be out of date.',true);
    return;
   }
   if(gone||ctx.signal.aborted||ticket!==readTicket)return;
   staleNotice();
   newerKnown=false;
   if(!sameRevision(fresh,st.base)){st.base=fresh;st.rows=rowsOf(fresh);}
   paint();
  }
  /** Only a change to this piece's words (a draft change carries the draft's id as its scope) is worth reading again; a change
      to another piece's draft is not. A change that names no draft is read again to be safe. */
  const onChange=e=>{
   if(e&&!e.reset&&e.scope&&e.scope.id&&e.scope.id!==watching())return;
   if(e&&e.scope&&e.scope.id===watching()&&(st.story?/^magazine[.-]/.test(String(e.kind||''))&&!/^magazine[.-](check|mechanical-check|operation|read|proposals?\b)/.test(String(e.kind)):changesWords(e.kind)))newerKnown=true;
   readTicket++;
   clearTimeout(timer);timer=setTimeout(refresh,250);};
  const onRetry=e=>{if(e.target.closest?.('[data-rd-retry]')){clearTimeout(timer);void refresh();}};
  page.addEventListener('click',onRetry);
  const onStorage=e=>{if(!e||!e.key||(st.story?String(e.key).startsWith(v2.shared.writeStory?.STORY_KEY(st.story)||'\0'):draftSlot(e.key,st.bindingId)))paint();};

  ctx.on({kinds:['study-draft*','magazine*']},onChange);
  ctx.on({},e=>{if(e.reset)onChange();});
  root.addEventListener('storage',onStorage);
  function refreshAfterOpening(){
   if(!readTicket||st.preview?.rows)return;
   clearTimeout(timer);
   if(newerKnown)staleNotice('Reading the newer saved words…');
   void refresh();
  }
  async function ready(){
   try{
    if(!write()?.locate||!write()?.bar||!write()?.rowsOf){plain('Read needs the writing screen, which did not load. Open this piece in Advanced.');return;}
    const found=await write().locate(id,ctx.query.piece);if(ctx.signal.aborted)return;
    Object.assign(st,{standing:found.standing,forms:found.forms,form:found.form,piece:found.piece,bindingId:found.bindingId,story:found.story||null});
    ctx.setTitle(found.standing.title||'Read');if(found.standing.look)v2.brand(found.standing.look);
    ctx.setAdvanced({subject:id,piece:st.piece||undefined,section:'read'});
    if(ctx.query.piece&&!found.form){plain('This piece is not one of this subject’s Articles, or it does not exist. Go back to the subject to choose one.',{advanced:false});return;}
    if(!found.form){frame();$('[data-rd-text]').innerHTML='<p class="rd-empty" role="status">This subject has no Article yet, so there is nothing to read here.</p>';return;}
    if(st.story){
     let read;
     const S=v2.shared.writeStory;
     if(S&&await S.storyHasNoDraft(st.story)){
      if(ctx.signal.aborted)return;
      st.none=true;frame();$('[data-rd-text]').innerHTML='<p class="rd-empty" role="status">This story has no draft yet, so there are no words to read. A draft is started in the Magazine.</p>';$('[data-rd-foot]').innerHTML='';
      page.querySelectorAll('.rd-edit').forEach(n=>n.remove());return;
     }
     try{read=await readDraft();}
     catch(error){
      if(ctx.signal.aborted)return;
      throw Object.assign(error,{message:(S?.storyWords(error))||error.message});
     }
     if(ctx.signal.aborted)return;
     st.base=read;st.rows=rowsOf(read);frame();paint();refreshAfterOpening();return;
    }
    if(!found.native||!st.bindingId){frame();$('[data-rd-text]').innerHTML=`<p class="rd-empty" role="status">The words of this piece are not kept where Read can open them. They open in Advanced.</p>`;$('[data-rd-foot]').innerHTML=`<a class="wr-btn" href="${esc(adv('read'))}">Open in Advanced${icon('out')}</a>`;return;}
    if(v2.isHuman())st.preview=write().takePreview?.(id,st.piece,st.bindingId);
    if(!st.preview?.rows){
     const read=await readDraft();if(ctx.signal.aborted)return;
     st.base=read;st.rows=rowsOf(read);
    }
    frame();paint();
    const anchor=st.preview?.anchor;
    const row=anchor&&$('[data-rd-text] [data-row="'+CSS.escape(anchor.id)+'"]');
    if(row)root.scrollBy(0,row.getBoundingClientRect().top-anchor.top);
    refreshAfterOpening();
   }catch(error){if(ctx.signal.aborted)return;plain(error.message||'This piece could not be opened.');}
  }
  function leave(){gone=true;write()?.clearPreview?.();clearTimeout(timer);root.removeEventListener('storage',onStorage);}
  return {ready:ready(),leave,state:st};
 }
})(window.v2);
