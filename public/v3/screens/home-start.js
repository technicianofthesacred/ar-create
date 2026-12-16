/* Version three: Home, starting a subject from what he already has. He drops files anywhere on Home, or chooses them; the
   name is filled in from the files and he presses once. The subject is made (study-draft.create-collection), the files go
   up into it by the subject page's own upload (subject-intake.js), and he is on that page while they arrive. Recordings the
   pickup brought from his phone wait here too, with their first words and "Make a subject" (study.material.attach).
   A subject's name cannot be changed later, so it is always his to correct first. Nothing is asked of the phone unless he
   presses "Check the phone". An assistant sees none of this.
   Two halves: the pure half (window.ArHomeStart, tests/v3-home-start.test.mjs) and the part home.js mounts. */
(function(root){
 'use strict';
 const DAY=86400000,KEEP_DAYS=30,SHOWN=3,NAME_MAX=160;
 const stem=name=>String(name||'').replace(/\.[a-z0-9]{1,8}$/i,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
 const spoken=name=>/\.(m4a|mp3|wav|aac|flac|ogg|opus|webm|aiff?|mp4|mov)$/i.test(name);
 /** A name to begin from: the folder he dropped, else the recording's file, else the first file. */
 const nameFrom=(names,folder='')=>(stem(folder)&&folder?String(folder).trim():stem(names.find(spoken)||names[0]||'')).slice(0,NAME_MAX);
 /** The first words of a recording, short enough for a name: his first sentence, or what fits of it. */
 function nameFromWords(text,max=60){
  const all=String(text||'').replace(/\s+/g,' ').trim(),first=(all.match(/^.*?[.?!](?=\s|$)/)?.[0]||all);
  return (first.length<=max?first:first.slice(0,max+1).replace(/\s+\S*$/,'')).replace(/[\s.,;:…]+$/,'');
 }
 const minutes=ms=>!Number.isFinite(ms)||ms<=0?'':ms<60000?'Under a minute':Math.round(ms/60000)===1?'1 minute':Math.round(ms/60000)+' minutes';
 /** The phone's recordings that still wait for a subject: written out, in no subject, from the last thirty days. */
 function waiting(recordings,taken,now=Date.now()){
  const free=(recordings||[]).filter(r=>r?.sourceId&&!taken.has(r.sourceId)&&!(now-Date.parse(r.recordedAt||0)>KEEP_DAYS*DAY));
  return {ready:free.filter(r=>r.state==='ready'&&r.first),coming:free.filter(r=>r.state==='transcribing').length};
 }
 const heading=n=>n===1?'A recording from your phone':n+' recordings from your phone';
 const pure={nameFrom,nameFromWords,minutes,waiting,heading};root.ArHomeStart=Object.freeze(pure);
 const v2=root.v2;if(!v2?.shared)return;

 const esc=v2.ui.esc,coss=o=>{try{return root.coss.button(o);}catch{return '';}};
 const PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
 const plural=(n,one)=>n===1?'1 '+one:n+' '+one+'s',HINT=root.matchMedia?.('(pointer:coarse)').matches?'Choose recordings, photographs or papers to start a subject.':'Drop recordings, photographs or papers anywhere on this page to start a subject.';// nothing is dropped on a phone
 const day=iso=>{const d=new Date(iso||NaN);return isNaN(d)?'':d.toLocaleDateString('en-GB',{day:'numeric',month:'long'});};
 v2.shared.startHere=function(el,ctx){
  if(!v2.isHuman()){el.hidden=true;return;}
  el.innerHTML=`<div class="h3-start-bar" data-start-bar><p data-start-hint>${HINT}</p><span class="h3-start-acts"><button type="button" class="${QUIET}" data-start="choose">Choose files</button><button type="button" class="${QUIET}" data-start="phone">Check the phone</button></span></div>
   <form class="h3-start-form" data-start-form hidden><p data-start-what></p><label for="h3-start-name">Subject name</label><div class="h3-start-line"><input id="h3-start-name" name="name" maxlength="${NAME_MAX}" required autocomplete="off"><span class="h3-start-acts"><button type="submit" class="${PRI}">Start the subject</button><button type="button" class="${QUIET}" data-start="cancel">Cancel</button></span></div></form>
   <p class="h3-start-said" role="status" data-start-said></p>
   <section class="h3-start-phone" data-start-phone hidden aria-labelledby="h3-start-ph"></section>
   <input type="file" multiple hidden data-start-files tabindex="-1" aria-hidden="true">`;
  const $=s=>el.querySelector(s),form=$('[data-start-form]'),field=form.elements.name;
  // begin: what the open form will start a subject with. {files} or {recording}, and the ids kept for a second press.
  let begin=null,found={ready:[],coming:0},all=false,drawn='',timer=0,over=0,count=0,away=0,own=false,from=null;
  const said=(text,bad=false)=>{const p=$('[data-start-said]');p.textContent=text;p.classList.toggle('bad',bad);};

  // ---------- the name, and the one press ----------
  function ask(what,name,back){
   begin=what;from=back||null;field.readOnly=false;form.querySelector('[type=submit]').disabled=false;
   $('[data-start-what]').textContent=what.files?(what.files.length===1?'“'+what.files[0].name+'” will be the first thing in it.':plural(what.files.length,'file')+' will be the first things in it.'):'The recording and its transcript will be the first thing in it.';
   form.hidden=false;said('');field.value=name;field.focus();field.select();form.scrollIntoView?.({block:'nearest'});
  }
  function close(){begin=null;form.hidden=true;const b=from&&el.querySelector(from)||$('[data-start="choose"]');b.focus({preventScroll:true});}
  form.addEventListener('submit',async e=>{
   e.preventDefault();const title=field.value.trim(),b=begin;if(!title||!b||b.busy)return;
   // The same identity is kept for a second press, so it never makes a second subject.
   b.intent||={parentStudyId:v2.uuid?.()||crypto.randomUUID(),title,operationId:crypto.randomUUID()};b.attach||=crypto.randomUUID();b.busy=true;field.readOnly=true;form.querySelector('[type=submit]').disabled=true;said('');
   try{
    const made=await v2.call('study-draft.create-collection',b.intent),bindingId=made?.binding?.id||made?.binding?.bindingId;
    const subject={parentStudyId:b.intent.parentStudyId,...(bindingId?{bindingId}:{}),title:b.intent.title};
    if(b.files)root.ArSubjectIntake.add(v2,subject,b.files);
    else await v2.call('study.material.attach',{bindingId,parentStudyId:subject.parentStudyId,sourceIds:[b.recording.sourceId],operationId:b.attach});
    if(!ctx.signal.aborted)v2.go('subject/:id',{id:subject.parentStudyId});
   }catch(error){b.busy=false;form.querySelector('[type=submit]').disabled=false;said((error?.message||'The subject could not be started.')+' Press Start the subject to try again.',true);}
  });
  form.addEventListener('keydown',e=>{if(e.key==='Escape'&&!begin?.busy){e.preventDefault();e.stopPropagation();close();}});

  // ---------- files ----------
  const take=(files,folder)=>{if(!files.length)return said('There were no files in that.');if(begin?.busy)return;ask({files},nameFrom(files.map(f=>f.name),folder));};
  $('[data-start-files]').addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';if(files.length)take(files,'');});
  // A card or a picture of Home's own being dragged is not a file he is bringing.
  const carries=e=>!own&&[...e.dataTransfer?.types||[]].includes('Files')&&!document.querySelector('dialog[open]');
  function drag(){const on=over>0;$('[data-start-bar]').classList.toggle('over',on);$('[data-start-hint]').textContent=on?'Let go to start a subject with '+(count?plural(count,'file'):'them')+'.':HINT;}
  const on=(name,fn)=>root.addEventListener(name,fn,{signal:ctx.signal}),letGo=ms=>{clearTimeout(away);away=setTimeout(()=>{over=0;drag();},ms);};
  on('dragstart',()=>{own=true;});on('dragend',()=>{own=false;});
  on('dragenter',e=>{if(!carries(e))return;e.preventDefault();letGo(1500);over=1;count=[...e.dataTransfer.items||[]].filter(i=>i.kind==='file').length;drag();});
  on('dragover',e=>{if(!carries(e))return;e.preventDefault();letGo(1500);e.dataTransfer.dropEffect='copy';});
  on('dragleave',e=>{if(over&&!e.relatedTarget)letGo(120);});
  on('drop',async e=>{
   if(!carries(e)){own=false;return;}e.preventDefault();clearTimeout(away);over=0;drag();
   const entries=[...e.dataTransfer.items||[]].map(i=>i.webkitGetAsEntry?.()).filter(Boolean),folder=entries.length===1&&entries[0].isDirectory?entries[0].name:'';
   try{take(await root.ArSubjectIntake.filesIn(e.dataTransfer),folder);}catch{said('Part of that could not be read, so nothing was started.',true);}
  });

  // ---------- the phone ----------
  async function read(){
   let got;try{got=(await v2.call('phone-pickup.recordings',{})).recordings||[];}catch{return;}
   let taken=new Set();if(got.length)try{taken=new Set(((await v2.call('library.source-projects',{})).projects||[]).flatMap(p=>p.sourceIds||[]));}catch{return;}// not known which are in a subject: offer none
   if(ctx.signal.aborted)return;found=waiting(got,taken);paint();
  }
  function paint(){
   const box=$('[data-start-phone]'),{ready,coming}=found,show=all?ready:ready.slice(0,SHOWN),more=ready.length-show.length;box.hidden=!ready.length&&!coming;
   const html=!ready.length?(coming?`<p class="h3-quiet">${coming===1?'A recording from your phone is':coming+' recordings from your phone are'} being written out.</p>`:''):`<div class="h3-sec-h"><h2 class="h3-title" id="h3-start-ph">${heading(ready.length)}</h2>${coming?`<span>${coming} more being written out</span>`:''}</div>
    <ul>${show.map(r=>`<li><div><p class="h3-start-words">${esc(r.first)}</p><small>${esc([day(r.recordedAt),minutes(r.durationMs)].filter(Boolean).join(', '))}</small></div><button type="button" class="${SEC}" data-start="make" data-source="${esc(r.sourceId)}">Make a subject</button></li>`).join('')}</ul>${more>0?`<button type="button" class="${QUIET}" data-start="all">Show ${more} more</button>`:''}`;
   if(html===drawn)return;drawn=html;const was=box.contains(document.activeElement)&&document.activeElement.dataset.source;box.innerHTML=html;if(was)(box.querySelector(`[data-source="${CSS.escape(was)}"]`)||$('[data-start="phone"]')).focus({preventScroll:true});
  }
  async function phone(button){
   if(button.getAttribute('aria-disabled')==='true')return;button.setAttribute('aria-disabled','true');said('Asking the phone.');
   try{const r=await v2.call('phone-pickup.check',{},{timeoutMs:180000});said(r?.state==='needs-key'?'The phone is not connected to this Mac yet.':r?.message||'Checked.',!['ok','busy'].includes(r?.state));}
   catch(error){said(error?.message||'The check could not run. Try again.',true);}
   finally{button.removeAttribute('aria-disabled');void read();}
  }
  el.addEventListener('click',e=>{
   const b=e.target.closest('[data-start]');if(!b||!el.contains(b))return;
   switch(b.dataset.start){
    case 'choose':$('[data-start-files]').click();break;
    case 'cancel':if(!begin?.busy)close();break;
    case 'phone':void phone(b);break;
    case 'all':all=true;paint();$('[data-start-phone]').querySelectorAll('[data-source]')[SHOWN]?.focus();break;
    case 'make':{const r=found.ready.find(x=>x.sourceId===b.dataset.source);if(r&&!begin?.busy)ask({recording:r},nameFromWords(r.first),`[data-source="${CSS.escape(r.sourceId)}"]`);}
   }
  });
  ctx.on({kinds:['phone-pickup*','recordings*','transcription*','study.material*','first-flow*']},()=>{clearTimeout(timer);timer=setTimeout(read,600);});
  ctx.signal.addEventListener('abort',()=>{clearTimeout(timer);clearTimeout(away);},{once:true});
  void read();
 };
})(typeof window!=='undefined'?window:globalThis);
