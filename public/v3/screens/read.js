/* Version three: Read. The saved words of one piece of one subject as they will be published: the same sheet as Write (Lora,
   the title large, a measure of about 660 centred on the paper), with nothing beside the text and nothing over it. At the
   end, under a hairline, one quiet line (the word count and about how long it takes to read) and two buttons: "Check it"
   and "Change the words". The bar keeps only the saved status. Address: #/read/<subject>?piece=<output id>. It is a copy of
   version two's Read (public/v2/screens/read.js): the same commands (study-draft.read, or magazine.working-draft.read for a
   Magazine story), the same shared name v2.shared.read that Check uses, the same keeping up with the saved words, and it
   never changes anything. The bar and the finding of the piece's words are Write's (v2.shared.write.bar and .locate).
   Every class is rd3- and every rule in read.css starts with .rd3 (the data- attributes are version two's, so tests and
   other screens find the same parts). */
(function(v2){
 'use strict';
 const {esc,icon}=v2.ui,root=window,doc=document;

 // ---------- pure helpers (pinned by tests/v3-read.test.mjs) ----------
 /** How many words the rows hold. */
 const wordCount=rows=>(rows||[]).reduce((n,r)=>n+(String(r.words||'').trim().match(/\S+/g)||[]).length,0);
 const countLabel=n=>n===1?'1 word':n.toLocaleString('en-GB')+' words';
 /** About how long the words take to read at an ordinary pace (230 words a minute), said roughly on purpose. */
 function readingTime(words){
  const seconds=Math.max(0,Number(words)||0)/230*60;
  if(seconds<15)return 'A few seconds to read.';
  if(seconds<45)return 'About half a minute to read.';
  if(seconds<90)return 'About a minute to read.';
  return 'About '+Math.round(seconds/60)+' minutes to read.';
 }
 /** The quiet line at the end of the piece: "99 words. About half a minute to read." */
 const endLine=words=>countLabel(words)+'. '+readingTime(words);
 /** When the words he reads were last saved, from the draft's own record of saves; null when the read does not say. */
 function savedAtOf(read){
  const h=(read?.history||[]).filter(x=>x&&x.state==='committed'&&x.modifiedAt).slice(-1)[0];
  return h?h.modifiedAt:null;
 }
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
  if(r.kind==='heading')return `<h2 class="rd3-h" data-row="${esc(r.id)}">${esc(r.words)}</h2>`;
  if(r.kind==='blockquote')return `<blockquote class="rd3-q" data-row="${esc(r.id)}">${esc(r.words)}</blockquote>`;
  return `<p class="rd3-p" data-row="${esc(r.id)}">${esc(r.words)}</p>`;
 }
 /** Whether a change of this kind alters the saved words (a save, undo, restore, recover); a check, inspect or read does not. */
 const changesWords=kind=>/^study-draft[.-]/.test(String(kind||''))&&!/^study-draft[.-](check|inspect|read|catalog|history-preview|root-recovery\.get)/.test(String(kind));
 v2.shared.read=Object.freeze({wordCount,countLabel,readingTime,endLine,savedAtOf,unsavedIn,unsavedForBinding,unsavedOnDevice,draftSlot,storyUnsaved,rowHTML,changesWords});

 v2.screen({id:'read',route:'read/:id',title:'Read',
  render:()=>'<div class="v2-page wr rd3" data-rd><p class="wr-wait" role="status">Opening the reading.</p></div>',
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

  function plain(text,{advanced=true,title='This piece could not be opened'}={}){
   page.innerHTML=v2.ui.none({title,lines:[text],cls:'rd3-none',actions:[{href:v2.href('subject/:id',{id}),label:'Back to the subject'},...(advanced?[{href:adv('read'),label:'Open in Advanced',kind:'quiet',out:true}]:[])]});
  }
  /** The one real step for a piece with no words: Write, which starts the Article when the subject has none. */
  const firstWords=()=>`<div class="rd3-row"><a class="rd3-b rd3-pri" data-rd-go="write" href="${esc(st.form?to('write'):v2.href('write/:id',{id},{start:st.forms?.length?'article':undefined}))}">Write the first words</a></div>`;
  const magazine=()=>`<div class="rd3-row"><a class="rd3-b" href="${esc(v2.advanced({}))}">Open the Magazine in Advanced${icon('out')}</a></div>`;
  /** The bar and the page, before any words are on it (so a message can stand in the page's place). */
  /** The saved status in the bar: "Saved 14:06" when the draft says when, "Saved" when it does not. Nothing else stands there. */
  const savedText=()=>{const at=savedAtOf(st.base);return at&&write().savedLabel?write().savedLabel(at):'Saved';};
  function frame(){
   renderedRows=null;renderedNotice=null;
   const right=`<span class="wr-status rd3-status" data-rd-status hidden><span class="wr-st-ic">${icon('check')}</span><span class="wr-saved" data-rd-saved role="status"></span><span class="wr-saved-s" data-rd-saved-s aria-hidden="true"></span></span>`;
   page.innerHTML=write().bar({id,forms:st.forms,form:st.form,piece:st.piece,mode:'read',right,title:st.standing?.title||''})+`
    <div class="rd3-work"><article class="rd3-sheet"><div class="rd3-txt">
     <h1 class="rd3-title">${esc(st.form?.title||st.standing?.title||'')}</h1>
     <div class="rd3-item rd3-now" data-rd-unsaved role="status" hidden></div>
     <div class="rd3-item" data-rd-stale role="status" hidden><p class="rd3-says" data-rd-stale-message></p><div class="rd3-acts"><button type="button" class="rd3-b" data-rd-retry hidden>Try again</button></div></div>
     <div class="rd3-text" data-rd-text></div>
     <div class="rd3-end" data-rd-foot></div>
    </div></article></div>`;
  }
  function paint(){
   const text=$('[data-rd-text]');if(!text||st.none)return;
   const rows=st.preview?.rows||st.rows;
   const status=$('[data-rd-status]'),saved=$('[data-rd-saved]');
   if(status&&saved){const t=st.base?savedText():'';status.hidden=!st.base;saved.textContent=t;saved.title=t;const short=$('[data-rd-saved-s]');if(short)short.textContent=t;}
   st.unsaved=!!watching()&&v2.isHuman()&&(st.story?storyUnsaved(st.story):unsavedOnDevice(st.bindingId,st.rows));
   const un=$('[data-rd-unsaved]');
   const notice=st.preview?.rows?'preview':st.unsaved?'unsaved':'';
   if(un&&notice!==renderedNotice){
    const selection=root.getSelection();
    const anchor=rows===renderedRows&&!selection?.isCollapsed&&selection?.anchorNode;
    const block=anchor&&text.contains(anchor)
     ?(anchor.nodeType===1?anchor:anchor.parentElement)?.closest('[data-row]'):null;
    const top=block?.getBoundingClientRect().top;
    renderedNotice=notice;
    un.hidden=!notice;
    un.innerHTML=notice==='preview'?'<p class="rd3-says">Previewing your working words from Write.</p>':notice==='unsaved'?`<div class="rd3-hd"><h2>You have unsaved words in Write on this device</h2></div><p class="rd3-says">This page shows the saved version. Open Write to retry or review them.</p><div class="rd3-acts"><a class="rd3-b" href="${esc(to('write'))}">Open Write</a></div>`:'';
    if(block){const moved=block.getBoundingClientRect().top-top;if(moved)root.scrollBy(0,moved);}
   }
   if(rows===renderedRows)return;
   renderedRows=rows;
   const words=wordCount(rows);
   if(!rows.length){
    text.innerHTML=`<p class="rd3-empty" role="status">This piece has no saved words yet.</p>`;
    $('[data-rd-foot]').innerHTML=firstWords();
   }else{
    text.innerHTML=rows.map(r=>st.story&&root.studyReadableMarkdown?`<div data-row="${esc(r.id)}">${root.V2Parts.storyProse(r)}</div>`:rowHTML(r)).join('');
    $('[data-rd-foot]').innerHTML=`<p class="rd3-quiet" data-rd-count role="status">${esc(endLine(words))}</p><div class="rd3-row"><a class="rd3-b rd3-pri" data-rd-go="check" href="${esc(to('check'))}">Check it</a><a class="rd3-b" data-rd-go="write" href="${esc(to('write'))}">Change the words</a></div>`;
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
    if(ctx.query.piece&&!found.form){plain('It is not one of this subject’s Articles, or it does not exist.',{advanced:false,title:'This piece could not be found'});return;}
    if(!found.form){frame();$('[data-rd-text]').innerHTML='<p class="rd3-empty" role="status">This subject has no Article yet, so there is nothing to read here.</p>';$('[data-rd-foot]').innerHTML=firstWords();return;}
    if(st.story){
     let read;
     const S=v2.shared.writeStory;
     if(S&&await S.storyHasNoDraft(st.story)){
      if(ctx.signal.aborted)return;
      st.none=true;frame();$('[data-rd-text]').innerHTML='<p class="rd3-empty" role="status">This story has no draft yet, so there are no words to read. The first draft is written with an assistant, in the Magazine.</p>';$('[data-rd-foot]').innerHTML=magazine();return;
     }
     try{read=await readDraft();}
     catch(error){
      if(ctx.signal.aborted)return;
      throw Object.assign(error,{message:(S?.storyWords(error))||error.message});
     }
     if(ctx.signal.aborted)return;
     st.base=read;st.rows=rowsOf(read);frame();paint();refreshAfterOpening();return;
    }
    if(!found.native||!st.bindingId){frame();$('[data-rd-text]').innerHTML=`<p class="rd3-empty" role="status">The words of this piece are not kept where Read can open them. They open in Advanced.</p>`;$('[data-rd-foot]').innerHTML=`<div class="rd3-row"><a class="rd3-b" href="${esc(adv('read'))}">Open in Advanced${icon('out')}</a></div>`;return;}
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
   }catch(error){if(ctx.signal.aborted)return;if(v2.ui.subjectGone(error)){write().noSubject(page);return;}plain(error.message||'This piece could not be opened.');}
  }
  function leave(){gone=true;write()?.clearPreview?.();clearTimeout(timer);root.removeEventListener('storage',onStorage);}
  return {ready:ready(),leave,state:st};
 }
})(window.v2);
