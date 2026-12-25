/* A subject's page: everything he has, one card, and what each thing is doing; then what is done, the one thing that needs
   him, and the rest in two lines of quiet buttons (which step is which is decided in subject-steps.js). Files are dropped anywhere
   on the page (or chosen, recorded, pasted) and worked on without another press; a row says in plain words where each one
   is. Two halves, as in /v2/screens/subject.js, which mounts this: the pure half turns the records into rows and words (it
   also runs under node --test, tests/v3-subject-intake.test.mjs); the second half draws and listens.
   What a row says comes from the app's own records: the Library (tree), the recordings and their progress, and the files
   on their way from this window. A figure the app does not have is left out, never guessed. Files on their way belong to
   the window, not to the page, so going to another screen and back does not stop them. */
(function(root){
 'use strict';
 const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const NUMBER=['no','one','two','three','four','five','six','seven','eight','nine'];
 const word=n=>NUMBER[n]||String(n);
 const MAX=4*1024**3;

 // =====================================================================================================
 // The pure half.
 // =====================================================================================================
 const ext=name=>(/\.([a-z0-9]{1,8})$/i.exec(String(name||''))||[])[1]?.toLowerCase()||'';
 const OF=Object.freeze({recording:['mp3','wav','m4a','aac','aiff','aif','flac','ogg','opus','mp4','mov','webm','mkv'],photo:['jpg','jpeg','png','gif','webp'],document:['pdf','doc','docx','rtf','rtfd','odt'],note:['md','markdown','txt']});
 /** What a file is, from its name, in the page's own five kinds. */
 const typeOfName=name=>{const e=ext(name);return Object.keys(OF).find(k=>OF[k].includes(e))||'other';};
 /** What one of the subject's records is. */
 function typeOf(item){
  if(item.document){const t=typeOfName(item.rel_path);return t==='document'?'document':'other';}
  if(item.kind==='links')return 'link';
  if(item.sourceKind==='transcript'||item.recordingId)return 'transcript';
  if(item.sourceKind==='audio')return 'recording';
  const t=typeOfName(item.rel_path);
  if(t==='document')return 'document';
  if(item.kind==='photos')return t==='photo'||!item.rel_path?'photo':'other';
  if(item.kind==='recordings')return 'recording';
  return item.sourceKind==='other'?'other':'note';
 }
 /** Whole minutes, as he would say them. '' when the length is not known. */
 const minutes=sec=>!(sec>0)?'':sec<60?'under a minute':plural(Math.round(sec/60),'minute');
 const documentName=path=>ext(path)==='pdf'?'PDF':['doc','docx'].includes(ext(path))?'Word file':'Document';
 const SAFE='The recording itself is safe.';

 /** A recording, from the job the app holds for it. `state`: ready, working, needs (he can act), kept (nothing more can be
     done and nothing is lost), idle (he may start it). `bar`: how far, true when it works with no figure, null for none. */
 function recordingRow(job,capability,known=true){
  const long=minutes(job?.durationSeconds||job?.progress?.durationSeconds),what='Recording'+(long?', '+long:'');
  if(!job)return known?{state:'idle',say:'Recording. Kept. It is not written out.'}:{state:'working',say:'Recording',bar:null};
  const off=!capability?.ready,notRunning={state:'needs',say:'The part that writes out recordings is not running. '+SAFE};
  if(job.state==='saved')return off?{...notRunning,act:'start'}:{state:'idle',say:what+'. It has not been written out yet.',act:'start'};
  if(job.state==='queued')return {state:'working',say:what+'. Waiting for the one before it.',bar:null};
  if(job.state==='running'){
   const p=job.progress||{},done=p.doneSeconds>=60?plural(Math.floor(p.doneSeconds/60),'minute')+' done':'';
   if(!p.durationSeconds)return {state:'working',say:what+'. Getting it ready to write out.',bar:true};
   return done?{state:'working',say:what+'. Writing it out: '+done+'.',bar:Math.min(1,p.doneSeconds/p.durationSeconds)}:{state:'working',say:what+'. Writing it out.',bar:true};
  }
  if(job.state==='failed'){
   const why=String(job.error||'');
   if(/no speech/i.test(why))return {state:'kept',say:'There is no speech in this recording, so nothing was written out. It is kept.'};
   if(/no audio|does not contain any stream|matches no streams/i.test(why))return {state:'kept',say:'This file has no sound in it. It is kept as it is.'};
   if(/could not decode/i.test(why))return {state:'kept',say:'This file could not be played, so it was not written out. It is kept as it is.'};
   if(off)return {...notRunning,act:'retry'};
   const at=Math.floor((job.progress?.doneSeconds||0)/60);
   return {state:'needs',say:(at?'The writing out stopped at minute '+at+'. ':'The writing out stopped. ')+SAFE,act:'retry'};
  }
  if(job.state==='done'&&job.transcriptReady){const n=job.speakerCount;return {state:'ready',say:what+'. Written out'+(n>0?', '+(n===1?'one voice':word(n)+' voices'):''),job:job.id};}
  return {state:'kept',say:'The saved recording cannot be reached.'};
 }
 function documentRow(item){
  const d=item.document,what=documentName(item.rel_path)+(d?.pages?', '+plural(d.pages,'page'):'');
  if(!d)return {state:'idle',say:what+'. It has not been read yet.',act:'read'};
  if(d.state==='read')return {state:'ready',say:what};
  return d.state==='failed'?{state:'needs',say:d.message,act:'read'}:{state:'kept',say:d.message};
 }
 const KIND_SAY={recording:'Recording',photo:'Photograph',note:'Note',link:'Link',other:'File'};
 /** A file on its way from this window. */
 function uploadRow(up){
  const what=up.type==='document'?documentName(up.name):KIND_SAY[up.type]||'File';
  if(up.state==='failed')return {state:'needs',say:up.message,act:up.final?null:'again',drop:true};
  if(up.state==='waiting')return {state:'working',say:what+'. Waiting to be added.',bar:null};
  if(up.sent===1||up.sent==null)return {state:'working',say:what+(up.type==='document'?'. Reading it.':'. Adding it.'),bar:true};
  return {state:'working',say:what+'. Adding it.',bar:up.sent};
 }

 /** The photographs' one row, once they are all here: what it is, or the first by name and how many more. */
 const photoSay=(photos,count)=>count===1?'Photograph':photos[0]?.title?photos[0].title+', and '+word(count-1)+' more':'Photographs';
 const ORDER=['recording','photo','document','link','note','other'];
 /** Every row of the card, in one fixed order so nothing moves when a file finishes: recordings, the photographs as one,
     documents, links, notes, anything else. `keys` gives a file that has just arrived the row it already had. */
 function rowsOf({items=[],jobs=null,uploads=[],keys=new Map()}={}){
  const byJob=new Map((jobs?.jobs||[]).map(j=>[j.sourceId,j])),listed=new Set(items.filter(x=>typeOf(x)==='recording').map(x=>byJob.get(x.id)?.id).filter(Boolean));
  const rows=[],photos=[],arriving=uploads.filter(u=>u.type==='photo'&&u.state!=='failed'),here=new Set(items.map(x=>x.id));
  for(const item of items){
   const type=typeOf(item);
   if(type==='photo'){photos.push(item);continue;}
   if(type==='transcript'){if(listed.has(item.recordingId))continue;rows.push({key:'s:'+item.id,type:'note',name:item.title,id:item.id,item,state:'ready',say:'Transcript'});continue;}
   const part=type==='recording'?recordingRow(byJob.get(item.id),jobs?.capability,!!jobs):type==='document'?documentRow(item):type==='other'?{state:'kept',say:item.document?.message||'Kept as it is. The app cannot read this kind of file.'}:{state:'ready',say:KIND_SAY[type]};
   const job=byJob.get(item.id);
   rows.push({key:keys.get(item.id)||'s:'+item.id,type,name:item.title,id:item.id,item,...(job?{job:job.id}:{}),...part});
  }
  for(const up of uploads){
   if(up.type==='photo'&&up.state!=='failed'||up.sourceId&&here.has(up.sourceId))continue;
   rows.push({key:'u:'+up.id,type:up.type,name:up.title,upload:up.id,...uploadRow(up)});
  }
  const coming=arriving.filter(u=>!(u.sourceId&&here.has(u.sourceId))),count=photos.length+coming.length;
  if(count){
   const moving=arriving.length>0&&coming.length>0,total=arriving.length,added=total-coming.length;
   rows.push({key:'photos',type:'photo',name:count===1?(photos[0]?.title||coming[0].title):plural(count,'photograph'),photos,count,
    ...(moving?{state:'working',say:total===1?'Photograph. Adding it.':'Adding them: '+added+' of '+total+' done.',bar:total===1?true:(added+coming.reduce((n,u)=>n+(u.sent||0),0))/total}:{state:'ready',say:photoSay(photos,count)})});
  }
  const name=r=>String(r.name||'');
  return rows.sort((a,b)=>ORDER.indexOf(a.type)-ORDER.indexOf(b.type)||name(a).localeCompare(name(b),undefined,{numeric:true})||a.key.localeCompare(b.key));
 }
 /** The card's one line: how many are ready, and how many need him. `you` colours it. */
 function tally(rows){
  const n=s=>rows.filter(r=>r.state===s).length,total=rows.length,ready=n('ready'),needs=n('needs'),working=n('working'),kept=n('kept');
  if(!total)return {say:'',you:false};
  if(needs)return {say:(working?ready+' of '+total+' ready':ready+' ready')+', '+needs+(needs===1?' needs you':' need you'),you:true};
  if(ready===total)return {say:total===1?'Ready':total===2?'Both ready':'All '+total+' ready',you:false};
  if(kept&&ready+kept===total)return {say:ready+' ready, '+kept+' kept as '+(kept===1?'it is':'they are'),you:false};
  return {say:ready+' of '+total+' ready',you:false};
 }
 /** The line under the name: what he has, counted. */
 function contents(rows){
  const n=t=>rows.filter(r=>r.type===t&&r.type!=='photo').length,photos=rows.filter(r=>r.type==='photo').reduce((s,r)=>s+(r.count||1),0);
  return [[n('recording'),'recording'],[photos,'photograph'],[n('document'),'document'],[n('link'),'link'],[n('note'),'note'],[n('other'),'other file']].filter(x=>x[0]).map(([c,one])=>plural(c,one)).join(', ');
 }
 /** The first words of a transcript for the card: the first speaker's opening, a few sentences at most. */
 function opening(look,max=220){
  const segs=(look?.segments||[]).filter(s=>String(s.text||'').trim());if(!segs.length)return null;
  const first=segs[0].speaker;let text='';
  for(const s of segs){if(s.speaker!==first)break;const next=(text?text+' ':'')+String(s.text).trim();if(text&&next.length>max)break;text=next;}
  if(text.length>max*1.6)text=text.slice(0,max).replace(/\s+\S*$/,'')+' …';
  const speakers=look.speakers||[],i=speakers.findIndex(s=>s.id===first),named=speakers[i]?.name;
  return {who:named||(i>=0&&speakers.length>1?'Speaker '+(i+1):'The first words'),named:!!named||i>=0&&speakers.length>1,text};
 }
 /** Is a typed line a web address and nothing else? */
 const asLink=text=>{const t=String(text||'').trim();if(/\s/.test(t))return null;try{const u=new URL(/^https?:\/\//i.test(t)?t:/^[\w-]+(\.[\w-]+)+(\/|$)/.test(t)?'https://'+t:'');return /^https?:$/.test(u.protocol)&&u.hostname.includes('.')?u.href:null;}catch{return null;}};
 /** A note's file name: its first words. */
 const noteName=text=>(String(text).trim().split('\n')[0].replace(/^#+\s*/,'').replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').replace(/\s+/g,' ').trim().slice(0,60).trim().replace(/^\.+|\.+$/g,'')||'Note')+'.md';
 /** "the transcript, the facts, and the piece itself": each with a link's marker left to the caller. */
 const listed=parts=>parts.length<2?parts.join(''):parts.length===2?parts.join(' and '):parts.slice(0,-1).join(', ')+', and '+parts.at(-1);
 /** Files he already had, said once for the whole drop. */
 const twice=names=>names.length===1?'“'+names[0]+'” is already here, so it was not added twice.':plural(names.length,'file')+' were already here, so they were not added twice.';
 const pure={photoSay,twice,typeOfName,typeOf,minutes,recordingRow,documentRow,uploadRow,rowsOf,tally,contents,opening,asLink,noteName,listed,MAX};

 // =====================================================================================================
 // Files on their way. Kept for the window, one list for each subject.
 // =====================================================================================================
 const stores=new Map(),AT_ONCE=2;let going=0,number=0;
 function storeFor(subject){
  if(!stores.has(subject))stores.set(subject,{subject,uploads:[],keys:new Map(),said:'',twice:[],watchers:new Set()});
  return stores.get(subject);
 }
 const tell=(store,arrived=null)=>{for(const f of [...store.watchers])f(arrived);};
 const title=name=>String(name).replace(/\.[a-z0-9]{1,8}$/i,'')||String(name);
 function add(v2,subject,files){
  const store=storeFor(subject.parentStudyId);store.said='';store.twice=[];
  for(const file of files){
   const up={id:++number,file,name:file.name,title:title(file.name),type:typeOfName(file.name),state:'waiting',sent:0,subject};
   if(file.size>MAX)Object.assign(up,{state:'failed',final:true,message:'This file is over 4 GB, which is more than the app takes in one piece.'});
   else if(!file.size)Object.assign(up,{state:'failed',final:true,message:'This file is empty, so there was nothing to add.'});
   store.uploads.push(up);
  }
  tell(store);pump(v2);
 }
 function pump(v2){
  while(going<AT_ONCE){
   const store=[...stores.values()].find(s=>s.uploads.some(u=>u.state==='waiting'));if(!store)return;
   const up=store.uploads.find(u=>u.state==='waiting');going++;up.state='sending';up.sent=0;
   const sent=v2.upload(up.file,{name:up.name,...up.subject},part=>{up.sent=part;tell(store);});
   tell(store);
   sent.done.then(r=>{
    const id=r?.source?.id;
    if(r?.same){store.uploads=store.uploads.filter(u=>u!==up);store.twice.push(up.name);store.said=twice(store.twice);}
    else{up.state='arrived';up.sourceId=id;up.file=null;if(id&&up.type!=='photo')store.keys.set(id,'u:'+up.id);if(r?.recordingError)store.said='“'+up.name+'” is kept, but it could not be written out: '+r.recordingError;}
    going--;tell(store,id||true);pump(v2);
   },error=>{up.state='failed';up.message=error?.message||'This was not added.';up.final=[400,413].includes(error?.status);going--;tell(store);pump(v2);});
  }
 }
 const sending=()=>[...stores.values()].some(s=>s.uploads.some(u=>u.state==='waiting'||u.state==='sending'));
 if(typeof root.addEventListener==='function')root.addEventListener('beforeunload',e=>{if(sending()){e.preventDefault();e.returnValue='';}});

 /** The files in a drop, folders opened all the way down. Hidden files (a folder's own .DS_Store) are left behind. */
 async function filesIn(data){
  const entries=[...data.items||[]].filter(i=>i.kind==='file').map(i=>i.webkitGetAsEntry?.()||i.getAsFile()).filter(Boolean),out=[];
  const walk=async e=>{
   if(e instanceof root.File){out.push(e);return;}
   if(e.name?.startsWith('.'))return;
   if(e.isFile){out.push(await new Promise((ok,no)=>e.file(ok,no)));return;}
   if(e.isDirectory){const reader=e.createReader();for(;;){const some=await new Promise((ok,no)=>reader.readEntries(ok,no));if(!some.length)break;for(const x of some)await walk(x);}}
  };
  for(const e of entries)await walk(e);
  return out.filter(f=>!f.name.startsWith('.'));
 }

 // =====================================================================================================
 // The page.
 // =====================================================================================================
 const PATHS={
  recording:'<rect x="6" y="1.5" width="4" height="8" rx="2"/><path d="M3.5 7.5a4.5 4.5 0 0 0 9 0M8 12v2.5"/>',
  document:'<path d="M4 1.5h5l3 3v10H4zM9 1.5v3h3M6 8h4M6 10.5h4"/>',note:'<path d="M3 2.5h10v11H3zM5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>',
  photo:'<rect x="2" y="3" width="12" height="10" rx="1.5"/><path d="M2.5 11l3.5-3.5 3 3 2-2 2.5 2.5"/><circle cx="10.5" cy="6" r="1"/>',
  link:'<path d="M6.5 9.5l3-3M7.5 4.5l1-1a2.83 2.83 0 0 1 4 4l-1 1M8.5 11.5l-1 1a2.83 2.83 0 0 1-4-4l1-1"/>',other:'<path d="M4 1.5h5l3 3v10H4zM9 1.5v3h3"/>'};
 const sign=type=>`<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">${PATHS[type]||PATHS.other}</svg>`;
 const THUMBS=6;
 /** deps: v2, page, signal, id, standing(), items() (null until read), jobs(), stage(job) (where a transcript stands: read,
     use, done or unknown), look(job), again(keys), refresh(), openStep(id), readTranscript(job), useTranscript(job), addForm(), kept (the lines he keeps, subject-kept.js), lookedUp (the facts, subject-facts.js), out (what is out, subject-out.js), lessons (what he rewrote, subject-lessons.js); and for its steps:
     steps() {form, steps, forms, apart, o: what subject-steps.js asks for}, href(step) (a step with a screen of its own),
     settled() (the records the steps are told from have been read), magazine() (where a story's own place is, or null). */
 function create(deps){
  const {v2,page,signal,id}=deps,esc=v2.ui.esc,store=storeFor(id);
  const coss=o=>{try{return root.coss.button(o);}catch{return '';}},PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
  const el=document.createElement('div');el.className='subj-in';el.hidden=true;
  el.innerHTML=`<h1 tabindex="-1" data-in-title></h1><p class="subj-in-sub" data-in-sub></p><p class="subj-in-story" data-in-story hidden></p>
   <section class="subj-in-card first" data-in-card aria-labelledby="subj-in-have"><div class="subj-in-head"><h2 id="subj-in-have">What you have</h2><span data-in-tally></span></div>
    <div data-in-body></div>
    <form class="subj-in-word" data-in-form hidden><label for="subj-in-text">Paste a link, or write a note</label><textarea id="subj-in-text" rows="3" data-in-text></textarea><div class="subj-in-acts"><button type="submit" class="${PRI}">Add</button><button type="button" class="${QUIET}" data-in="unword">Cancel</button></div></form>
    <p class="subj-in-said" role="status" data-in-said></p></section>
   <section class="subj-in-card done" data-in-kept hidden aria-label="Kept lines"></section>
   <section class="subj-in-card done" data-in-facts hidden aria-label="The facts"></section>
   <section class="subj-in-card done" data-in-done hidden aria-label="Done"></section>
   <section class="subj-in-card now" data-in-now hidden aria-labelledby="subj-in-next"></section>
   <section class="subj-in-card done" data-in-out hidden aria-label="Published"></section>
   <section class="subj-in-card done" data-in-lessons hidden aria-label="What you changed"></section>
   <p class="subj-in-then" data-in-then></p>
   <div class="subj-in-then" data-in-then></div>
   <input type="file" multiple hidden data-in-files tabindex="-1" aria-hidden="true">`;
  page.prepend(el);
  const $=s=>el.querySelector(s),last=new Map(),S=root.ArSubjectSteps;let over=0,mode=null,timer=null,rows=[],lead=null,weights={done:[],later:[],away:[]};
  /** Set a part's words only when they changed, so nothing he is on is drawn again under him. */
  const put=(node,html)=>{if(!node||last.get(node)===html)return;last.set(node,html);const held=node.contains(document.activeElement);node.innerHTML=html;if(held)node.querySelector('button')?.focus({preventScroll:true});};
  const subject=()=>{const f=deps.standing()?.facts||{};return {parentStudyId:id,...(f.bindingId?{bindingId:f.bindingId}:{}),title:deps.standing()?.title||''};};
  const b=(act,label,kind=SEC,more='')=>`<button type="button" class="${kind}" data-in="${act}"${more}>${label}</button>`;

  const firstIn=()=>!lead&&['next','todo',undefined].includes((deps.steps().steps||[]).find(x=>x.id==='have')?.state);
  function empty(){
   return `<div class="subj-in-none">${b('files','Add files',firstIn()?PRI:SEC)}${b('record','Record')}${b('word','Link or note')}<span data-in-hint>or drop them anywhere on this page</span></div>
    <p class="subj-in-foot">Recordings, photographs, PDFs, Word files, notes or a whole folder. Recordings are written out and documents are read without you asking.</p>`;
  }
  const filled=()=>`<div data-in-rows role="list"></div><div class="subj-in-more">${b('files','Add files')}${b('record','Record')}${b('word','Link or note')}<span data-in-hint>or drop them anywhere on this page</span></div>`;

  const ACT={start:'Write it out',retry:'Try again',read:'Read it',again:'Try again'};
  function acts(r){
   const out=[];
   if(r.act)out.push(b('row',r.state==='needs'?'Try again':ACT[r.act],lead?.kind==='row'&&lead.row.key===r.key?PRI:SEC,` aria-label="${esc((r.state==='needs'?'Try again':ACT[r.act])+': '+r.name)}"`));
   if(r.drop)out.push(b('drop','Leave it out',QUIET,` aria-label="${esc('Leave out '+r.name)}"`));
   else if(!r.upload&&(r.state==='ready'||r.state==='kept'||r.state==='idle'&&!r.act)&&(!r.photos||r.photos.length))out.push(b('open','Open',QUIET+' subj-in-open',` aria-label="${esc('Open '+r.name)}"`));
   return out.join('');
  }
  function thumbs(r){
   if(!r.photos?.length)return '';
   const more=r.photos.length-THUMBS;
   return r.photos.slice(0,more>0?THUMBS-1:THUMBS).map(p=>`<img src="/api/sources/blob?id=${encodeURIComponent(p.id)}" alt="${esc(p.title)}" loading="lazy">`).join('')+(more>0?`<span>+${more+1}</span>`:'');
  }
  function paintRows(){
   const box=$('[data-in-rows]');if(!box)return;
   const had=new Map([...box.children].map(n=>[n.dataset.key,n]));let at=box.firstElementChild;
   for(const r of rows){
    let n=had.get(r.key);had.delete(r.key);
    if(!n){n=document.createElement('div');n.className='subj-in-row';n.dataset.key=r.key;n.setAttribute('role','listitem');n.innerHTML=`<span class="ic">${sign(r.type)}</span><div class="w"><p class="nm"></p><p class="say"></p><div class="bar" hidden><i></i></div><div class="thumbs" hidden></div></div><div class="acts"></div>`;}
    if(n!==at)box.insertBefore(n,at);else at=at.nextElementSibling;
    const q=s=>n.querySelector(s),bar=q('.bar'),pics=thumbs(r);
    n.dataset.state=r.state;n.toggleAttribute('data-lead',lead?.kind==='row'&&lead.row.key===r.key);const nm=q('.nm');if(nm.textContent!==r.name){nm.textContent=r.name;nm.title=r.name;}
    put(q('.say'),esc(r.say));
    bar.hidden=r.bar==null;bar.classList.toggle('some',r.bar===true);bar.firstElementChild.style.width=typeof r.bar==='number'?Math.round(r.bar*100)+'%':'';
    q('.thumbs').hidden=!pics;put(q('.thumbs'),pics);put(q('.acts'),acts(r));
   }
   for(const n of had.values())n.remove();
  }
  const factsOf=r=>{const job=(deps.jobs()?.jobs||[]).find(j=>j.id===r.job),long=minutes(job?.durationSeconds),who=root.ArSubjectTranscript.voices(deps.look(r.job)?.speakers,job?.speakerCount),facts=[long,who].filter(Boolean).join(', ');return facts?facts.charAt(0).toUpperCase()+facts.slice(1)+'. ':'';};
  const talks=()=>rows.filter(r=>r.type==='recording'&&r.state==='ready'&&r.job);
  /** The first transcript he has not read, or one he confirmed that is not in use yet. */
  function talkNext(){
   for(const r of talks()){
    const s=deps.stage(r.job),look=deps.look(r.job);
    if(s.state==='use'||s.state==='read'&&!(look&&!look.__error&&!(look.segments||[]).length))return {kind:s.state,row:r,look,changed:s.state==='read'&&s.held};
   }
   return null;
  }
  /** The one thing that needs him. Before there is a form: a transcript to read, a file that stopped, then the next step, once
      nothing is being worked on. With a form, its own next step comes first. Never more than one. */
  function next(){
   const stuck=rows.find(r=>r.state==='needs'&&(r.act||r.drop)),row=stuck?{kind:'row',row:stuck}:null;
   if(!v2.isHuman())return row;
   const {form,steps,o}=deps.steps(),step=()=>{const s=deps.settled()&&S.choose(steps,form,o);return s?{kind:'step',step:s}:null;},talk=talkNext();
   if(form?.out)return row;
   if(form)return step()||talk||row;
   return talk||row||(!rows.length||rows.some(r=>r.state==='working')?null:step());
  }
  const link=(href,label,kind,more='')=>`<a class="${kind}" href="${esc(href)}"${more}>${label}</a>`;
  /** A quiet way into a step: its own screen when it has one, else the step opened over the page. */
  const into=(step,label='Open',kind=QUIET,more='')=>{const href=deps.href(step),aria=label==='Open'?` aria-label="${esc('Open: '+step.name)}"`:'';return href?link(href,label,kind,` data-step="${esc(step.id)}"${aria}${more}`):b('step',label,kind,` data-step="${esc(step.id)}"${aria}${more}`);};
  const did=(title,say,button='',words='')=>`<div class="subj-in-did"><div><h2>${esc(title)}</h2>${words?`<p class="his">${esc(words)}</p>`:''}${say?`<p>${esc(say)}</p>`:''}</div>${button}</div>`;
  /** What is done, one row each with its result: the transcripts in use, the steps behind him, and what it will be. */
  function paintDone(){
   const box=$('[data-in-done]'),used=talks().map(r=>({r,s:deps.stage(r.job)})).filter(x=>x.s.state==='done'),many=rows.filter(r=>r.type==='recording').length>1;
   const {form,forms,apart,o}=deps.steps(),early=['transcript','facts','dish'],step=s=>{const r=S.result(s,o);return did(r.title,r.say,into(s),r.words);};
   const heard=used.map(({r,s})=>did('The transcript',(many?r.name+(/[.?!]$/.test(r.name)?' ':'. '):'')+factsOf(r)+s.say,b('read','Open',QUIET,` data-job="${esc(r.job)}" aria-label="${esc('Open the transcript'+(many?': '+r.name:''))}"`))).join('');
   const done=weights.done.filter(s=>s.id==='transcript'?!talks().length:s.id!=='publish'||!deps.out),magazine=deps.magazine();
   const more=magazine?'':`<button type="button" class="${QUIET}" data-subj-add>Add a form</button>`;
   // What it will be: its forms as plain tabs, the one shown underlined, and under them what is done of that one.
   const tab=(f,i)=>{const on=f.key===form?.key,name=f.name+(apart[i]?', '+apart[i]:'');return `<button type="button" data-subj-form="${esc(f.key)}" aria-pressed="${on}"${on?' aria-current="true"':''}>${esc(name)}</button>`;};
   const mine=done.filter(s=>!early.includes(s.id)),to=form?.to?'for '+form.to:'';
   const first=s=>{const r=S.result(s,o),say=to&&r.say?r.say.replace(/[.?!]$/,'')+', '+to+'.':r.say;return did(r.title,say,into(s),r.words);};
   const pieces=!forms.length?'':`<div class="subj-in-did"><div><h2 id="subj-in-be">What it will be</h2></div>${more}</div><nav class="subj-in-forms" aria-labelledby="subj-in-be">${forms.map(tab).join('')}</nav>`
    +(mine[0]?.id==='words'?first(mine[0])+mine.slice(1).map(step).join(''):(to?`<p class="subj-in-for">${esc(to.charAt(0).toUpperCase()+to.slice(1))}.</p>`:'')+mine.map(step).join(''));
   const html=heard+done.filter(s=>early.includes(s.id)).map(step).join('')+pieces;
   box.hidden=!html;put(box,html);
  }
  /** The lines he kept as he read: how many, and the first in its own words. */
  function paintKept(){
   const box=$('[data-in-kept]'),c=deps.kept?.card();box.hidden=!c;put(box,c?did(c.title,c.say,c.bad?'':b('kept','Open',QUIET,' aria-label="Open the kept lines"'),c.words):'');
  }
  /** The facts: what was looked up and is waiting, or the one press that looks them up. It is never the thing that needs him. */
  function paintFacts(){
   const box=$('[data-in-facts]'),f=deps.lookedUp,c=deps.magazine()?null:f?.card();box.hidden=!c;
   put(box,c?did('The facts',c.say,c.act==='open'?b('facts','Open',QUIET,' aria-label="Open the facts"'):c.act==='look'?b('look',c.again?'Try again':'Look up the facts',SEC,f.busy?' disabled':''):''):'');
  }
  /** The end of the page: what he said is out, where it went and when. */
  function paintOut(){
   const box=$('[data-in-out]'),list=deps.out?.cards()||[];box.hidden=!list.length;
   put(box,list.map(c=>`<div class="subj-in-did"><div><h2>${esc(c.title)}</h2>${c.where?`<p class="so-where">${esc(c.form)}${deps.out.place(c.where,c.url)}</p>`:`<p>${esc(c.say)}</p>`}</div>${c.key?`<button type="button" class="${QUIET}" data-in="out" data-key="${esc(c.key)}" aria-label="${esc('Open: '+c.title)}">Open</button>`:''}</div>`).join(''));
  }
  /** After it: the paragraphs he rewrote from a suggestion. */
  function paintLessons(){const box=$('[data-in-lessons]'),c=deps.lessons?.card();box.hidden=!c;put(box,c?did(c.title,c.say,b('lessons','See them',SEC)):'');}
  function paintNow(n){
   const box=$('[data-in-now]');if(n?.kind==='row')n=null;box.hidden=!n;if(!n){put(box,'');return;}
   if(n.kind==='step'){
    const c=S.card(n.step,deps.steps().form,deps.steps().o),words=n.step.id==='dish'&&deps.steps().o.sentence;
    put(box,`<div class="subj-in-head"><h2 id="subj-in-next">${esc(c.title)}</h2><span class="you">Needs you</span></div><p class="body">${esc(c.body)}</p>${words?`<p class="words"><span>Your direction so far</span>${esc(words)}</p>`:''}<div class="subj-in-acts">${n.step.id==='form'?b('form',c.go,PRI+' subj-in-wide'):into(n.step,c.go,PRI+' subj-in-wide')}</div>`);return;
   }
   const head=`<div class="subj-in-head"><h2 id="subj-in-next">The transcript</h2><span class="you">Needs you</span></div>`,many=rows.filter(r=>r.type==='recording').length>1?esc(n.row.name)+'. ':'';
   if(n.kind==='use'){put(box,head+`<p class="body">${many}You have read it through, and it is not in use yet. After this your quotes and Check rest on it.</p><div class="subj-in-acts">${b('use','Use this transcript',PRI+' subj-in-wide',` data-job="${esc(n.row.job)}"`)}</div>`);return;}
   const open=opening(n.look);
   put(box,head+`<p class="body">${many}${esc(factsOf(n.row))}${n.changed?'It changed since you used it. Check reads the earlier words until you use it again.':'Read it through once. After that your quotes and Check rest on it.'}</p>${open?`<p class="words"><span>${esc(open.named?open.who+', at the start':open.who)}</span>${esc(open.text)}</p>`:''}<div class="subj-in-acts">${b('read','Read the transcript',PRI+' subj-in-wide',` data-job="${esc(n.row.job)}"`)}</div>`);
  }
  /** Under the cards: what is going on, in a sentence; then two labelled lines of quiet buttons, what comes after the one
      thing that needs him ("Then") and what is done in another place ("In Advanced", or "In the Magazine" for a story). */
  function paintThen(n){
   const bare=deps.items()&&!rows.length,{form,steps}=deps.steps(),at=s=>` data-step="${esc(s.id)}"`;
   const go=s=>s.id==='form'?b('form',esc(S.label(s)),QUIET):deps.href(s)?link(deps.href(s),esc(S.label(s)),QUIET,at(s)):b('step',esc(S.label(s)),QUIET,at(s));
   const talkers=rows.filter(r=>r.type==='recording'),readAll=talkers.length&&talkers.every(r=>r.state==='kept'||r.state==='ready'&&deps.stage(r.job).state==='done');
   const coming=rows.some(r=>r.type==='recording'&&r.state!=='kept')&&!readAll&&n?.kind!=='read'&&n?.kind!=='use',has=weights.later.some(s=>s.id==='transcript');
   // The transcript is said from where its recordings stand; a subject with no recording has none to wait for.
   const later=weights.later.filter(s=>s.id!=='transcript'||s.state==='flag'||coming),first=!has&&(coming||!form&&bare)?[{id:'transcript',name:'The transcript'}]:[];
   const gone=weights.away.filter(s=>s.id!=='facts'||$('[data-in-facts]').hidden),parts=[...first,...later].map(go),away=gone.map(go),where=deps.magazine()?'In the Magazine':'In Advanced';
   const working=rows.some(r=>r.state==='working'),quiet=working&&!n,writing=rows.some(r=>r.type==='recording'&&r.state==='working');
   const now=!working?'':sending()?(quiet?'Nothing needs you yet. ':'')+'Keep this window open until everything is added. ':quiet?'Nothing needs you yet. This carries on if you leave the page'+(writing?', and the transcript appears here when it is made. ':'. '):'';
   const asks=deps.standing()?.asks||0,line=(name,list,more='')=>list.length?`<div class="subj-in-line"${more}${deps.magazine()?' data-wide':''}><span>${name}</span>${list.join('')}</div>`:'';
   put($('[data-in-then]'),(now?`<p>${now}</p>`:'')+(asks?`<p><a href="#/needs-you">${plural(asks,'question')}</a> about this subject ${asks===1?'is':'are'} waiting for you.</p>`:'')
    +(!parts.length&&!n&&form&&!working&&!rows.some(r=>r.state==='needs')?'<p>'+(asks?'Nothing else here needs you.':away.length?'Nothing here needs you.':S.behind(steps,form)?'This is out. The words have changed since they were checked.':'Everything is done.')+'</p>':'')
    +(deps.magazine()&&weights.away.some(s=>s.id==='words')?'<p data-in-nodraft>Nothing is written yet. The first draft is written with an assistant, in the Magazine. When it is there you can read and check it here.</p>':'')
    +line('Then',parts,' data-in-later')+line(where,away,' data-in-away'));
  }
  /** A Magazine story keeps its material in the Magazine: what is there, counted, and the way to it. */
  function kept(){
   const m=deps.standing()?.facts?.material,row=(type,name)=>`<div class="subj-in-row" role="listitem"><span class="ic">${sign(type)}</span><div class="w"><p class="nm">${esc(name)}</p><p class="say">Kept in the Magazine</p></div></div>`;
   const list=[m?.recordings&&row('recording',plural(m.recordings,'recording')),m?.notes&&row('note',plural(m.notes,'written source')),m?.links&&row('link',plural(m.links,'link')),m?.photos&&row('photo',plural(m.photos,'photograph'))].filter(Boolean).join('');
   return `${list?`<div data-in-rows role="list">${list}</div>`:'<p class="subj-in-foot">Nothing is kept for this story yet.</p>'}<div class="subj-in-more">${link(deps.magazine(),'Open the Magazine',SEC,' data-subj-handoff="addMaterial"')}<span>Material for this story is added there</span></div>`;
  }
  const keptLine=()=>{const m=deps.standing()?.facts?.material;return [[m?.recordings,'recording'],[m?.notes,'written source'],[m?.links,'link'],[m?.photos,'photograph']].filter(x=>x[0]).map(([c,one])=>plural(c,one)).join(', ');};
  function paint(){
   const s=deps.standing();if(!s||signal.aborted)return;
   const items=deps.items(),jobs=deps.jobs();
   if(items){const here=new Set(items.map(x=>x.id)),gone=store.uploads.filter(u=>u.sourceId&&here.has(u.sourceId));
    // A photograph that has arrived stays counted until the last of its group is here, so the count goes up and never back.
    if(gone.length&&!store.uploads.some(u=>u.type==='photo'&&['waiting','sending'].includes(u.state)))store.uploads=store.uploads.filter(u=>!gone.includes(u));}
   const magazine=deps.magazine(),known=!!items&&!!jobs;
   rows=magazine?[]:rowsOf({items:items||[],jobs,uploads:store.uploads,keys:store.keys});
   lead=magazine||known?next():null;{const {form,steps,o}=deps.steps();weights=S.weigh(steps,form,{...o,held:lead?.kind!=='step'});}
   put($('[data-in-title]'),esc(s.title));
   // The living page of this subject (story.js): one way in, under the title. A Magazine story has none.
   {const way=$('[data-in-story]'),to=!magazine&&v2.shared.story?.href?.(id);way.hidden=!to;if(to&&!way.firstChild)way.innerHTML=`<a class="subj-link" href="${esc(to)}">The story so far, and the one thing now<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 3.5l4.5 4.5L6 12.5"/></svg></a>`;}
   put($('[data-in-sub]'),esc(magazine?keptLine()||'Nothing added yet':rows.length?contents(rows):items?'Nothing added yet':'Reading'));
   $('[data-in-card]').toggleAttribute('data-lead',!!items&&!rows.length&&!magazine&&firstIn());
   const want=magazine?'kept':rows.length?'rows':items?(firstIn()?'empty first':'empty'):'wait';
   if(mode!==want){mode=want;last.delete($('[data-in-body]'));put($('[data-in-body]'),want==='kept'?kept():want==='rows'?filled():want!=='wait'?empty():'');}
   const t=tally(rows);put($('[data-in-tally]'),esc(t.say));$('[data-in-tally]').classList.toggle('you',t.you);
   put($('[data-in-said]'),esc(store.said));
   if(magazine){put($('[data-in-body]'),kept());}else paintRows();
   paintKept();paintFacts();paintDone();paintOut();paintLessons();paintNow(lead);if(magazine||known)paintThen(lead);drag();watch();
  }
  // ---------- keeping up: while something is being written out, ask how far it is ----------
  function watch(){
   const busy=rows.some(r=>r.type==='recording'&&!r.upload&&r.state==='working');
   if(!busy||timer||el.hidden)return;
   const was=new Set(rows.filter(r=>r.state==='working'&&r.job).map(r=>r.job));
   timer=setTimeout(async()=>{
    timer=null;if(signal.aborted)return;
    if(!document.hidden){await deps.again(['recordings']);if(signal.aborted)return;
     // One has ended: the Library holds its transcript now and the subject stands somewhere else.
     if((deps.jobs()?.jobs||[]).some(j=>was.has(j.id)&&!['queued','running'].includes(j.state))){deps.again(['tree']);deps.refresh();}}
    paint();watch();
   },2000);
  }
  let settle=null;
  const heard=arrived=>{if(signal.aborted)return;paint();
   if(arrived){clearTimeout(settle);settle=setTimeout(()=>{deps.again(['tree','brief','recordings']).then(()=>deps.refresh());},150);}};
  store.watchers.add(heard);
  signal.addEventListener('abort',()=>{store.watchers.delete(heard);clearTimeout(timer);clearTimeout(settle);});

  // ---------- dropping, anywhere on the page ----------
  let count=0,away=null;
  const carries=e=>[...e.dataTransfer?.types||[]].some(t=>t==='Files'||t==='text/uri-list')&&!el.hidden&&!el.inert&&!deps.magazine()&&!document.querySelector('dialog[open]');
  function drag(){
   const on=over>0;$('[data-in-card]').classList.toggle('over',on);
   const what=count?plural(count,'file'):'them',h=$('[data-in-hint]');
   if(h)h.textContent=on?'Let go to add '+what:'or drop them anywhere on this page';
  }
  const on=(name,fn)=>root.addEventListener(name,fn,{signal});
  // A drag given up with Escape sends nothing at all. While files are held the browser keeps saying so, many times a second,
  // so a silence of a second and a half means they have gone.
  const letGo=ms=>{clearTimeout(away);away=setTimeout(()=>{over=0;drag();},ms);};
  on('dragenter',e=>{if(!carries(e))return;e.preventDefault();letGo(1500);over=1;count=[...e.dataTransfer.items||[]].filter(i=>i.kind==='file').length;drag();});
  on('dragover',e=>{if(!carries(e))return;e.preventDefault();letGo(1500);e.dataTransfer.dropEffect='copy';});
  // Moving between parts of the page also says "left"; it has really left when nothing is held over the page a moment later.
  on('dragleave',e=>{if(!over||e.relatedTarget)return;letGo(120);});
  on('drop',async e=>{
   if(!carries(e))return;e.preventDefault();clearTimeout(away);over=0;drag();
   const link=e.dataTransfer.getData('text/uri-list'),taken=filesIn(e.dataTransfer);// both are asked now: a drop's contents are gone after this turn
   try{const files=await taken;if(files.length)add(v2,subject(),files);else if(link)await words(link.split('\n').find(l=>l&&!l.startsWith('#'))||'');else{store.said='There were no files in that.';paint();}}
   catch{store.said='Part of that could not be read, so it was not added.';paint();}
  });
  // ---------- pressing ----------
  async function words(text){
   const url=asLink(text),r=await v2.call('sources.import',{rootId:'library',subject:subject(),...(url?{urls:[url]}:{files:[{name:noteName(text),content:String(text).trim()+'\n'}]})},{timeoutMs:60000});
   const bad=(r?.receipts||[]).find(x=>!x.ok);if(bad||!r?.receipts?.length)throw new Error(bad?.error||'That was not added.');
   store.said='';await deps.again(['tree','brief']);deps.refresh();paint();
  }
  function word_(on){const f=$('[data-in-form]');f.hidden=!on;if(on)$('[data-in-text]').focus();else el.querySelector('[data-in="word"]')?.focus({preventScroll:true});}
  $('[data-in-files]').addEventListener('change',e=>{const files=[...e.target.files];e.target.value='';if(files.length)add(v2,subject(),files);});
  $('[data-in-form]').addEventListener('submit',async e=>{
   e.preventDefault();e.stopPropagation();const t=$('[data-in-text]'),go=e.target.querySelector('[type=submit]');if(!t.value.trim()){t.focus();return;}if(go.disabled)return;
   go.disabled=true;try{await words(t.value);t.value='';word_(false);}catch(error){store.said=(error?.message||'That was not added.')+' Your words are still here.';paint();}finally{go.disabled=false;}
  });
  $('[data-in-form]').addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();word_(false);}else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();e.currentTarget.requestSubmit();}});
  el.addEventListener('click',e=>{
   const t=e.target.closest('[data-in]');if(!t)return;e.stopPropagation();
   const r=rows.find(x=>x.key===t.closest('.subj-in-row')?.dataset.key);
   switch(t.dataset.in){
    case 'files':$('[data-in-files]').click();return;
    case 'word':word_($('[data-in-form]').hidden);return;
    case 'unword':word_(false);return;
    case 'record':{const f=deps.standing()?.facts||{},name=deps.standing()?.title||'';v2.capture({subject:{id,name,title:name,bindingId:f.bindingId||null,projectId:f.projectId||null},view:'speak'});return;}
    case 'step':deps.openStep(t.dataset.step);return;
    case 'form':deps.addForm();return;
    case 'read':deps.readTranscript(t.dataset.job);return;
    case 'kept':deps.kept.open();return;
    case 'facts':deps.lookedUp.open();return;
    case 'out':deps.out.open(t.dataset.key);return;
    case 'lessons':deps.lessons.open();return;
    case 'look':if(!t.disabled)void deps.lookedUp.look();return;
    case 'use':if(!t.disabled){t.disabled=true;deps.useTranscript(t.dataset.job).finally(()=>{t.disabled=false;});}return;
    case 'drop':store.uploads=store.uploads.filter(u=>u.id!==r?.upload);paint();return;
    case 'open':if(r)open(r);return;
    case 'row':if(r)again(r,t);return;
   }
  });
  async function again(r,button){
   if(r.act==='again'){const u=store.uploads.find(x=>x.id===r.upload);if(u)Object.assign(u,{state:'waiting',sent:0,message:''});tell(store);pump(v2);return;}
   if(button.disabled)return;button.disabled=true;store.said='';
   try{
    if(r.act==='read')await v2.call('sources.read-document',{sourceId:r.id,subject:subject()},{timeoutMs:120000});
    else await v2.call('.transcription.id.action',{id:r.job,action:r.act});
    await deps.again(['tree','brief','recordings']);deps.refresh();
   }catch(error){store.said=error?.message||'That could not be done. Nothing was changed.';}
   finally{button.disabled=false;paint();}
  }
  /** One thing he has, opened over the page and closed back to the same place: a sheet with its name, what it is beside the
      name, and then the thing itself (his words in the face his words have; photographs as a grid with their names). */
  async function open(r){
   const blob=x=>'/api/sources/blob?id='+encodeURIComponent(x);
   if(r.type==='photo'){sheet(r.name,`<div class="subj-in-pics" data-n="${Math.min(r.photos.length,4)}">${r.photos.map(p=>`<figure><img src="${blob(p.id)}" alt="${esc(p.title)}" loading="lazy">${r.photos.length>1?`<figcaption>${esc(p.title)}</figcaption>`:''}</figure>`).join('')}</div>`);return;}
   const file=r.type!=='note'&&r.type!=='link'?`<p><a class="subj-link" href="${blob(r.id)}" target="_blank" rel="noopener">Open the file itself</a></p>`:'';
   if(r.type==='recording'){const s=sheet(r.name,`<div class="subj-in-pad"><audio controls preload="metadata" src="${blob(r.id)}"></audio><p class="subj-quiet">${esc(r.say)}</p>${r.state==='ready'?`<div class="subj-in-acts">${b('go','Read the transcript',PRI)}</div>`:''}</div>`,'Recording');
    s.body.querySelector('[data-in="go"]')?.addEventListener('click',()=>{s.close();deps.readTranscript(r.job);});return;}
   const textId=r.item?.document?r.item.document.textSourceId:r.id,kind=r.item&&typeOf(r.item)==='transcript'?'Transcript':r.type==='document'?documentName(r.item?.rel_path):KIND_SAY[r.type]||'';
   if(!textId){sheet(r.name,`<div class="subj-in-pad"><p>${esc(r.say)}</p>${file}</div>`,kind);return;}
   const s=sheet(r.name,'<div class="subj-in-pad"><p class="subj-quiet" role="status">Reading</p></div>',kind);
   try{const f=await v2.call('sources.file.get',{id:textId}),text=String(f?.text||f?.body||'').trim(),url=/^https?:\/\//.test(f?.url||'')?f.url:'';
    s.body.innerHTML=(url||file?`<div class="subj-in-pad">${url?`<p><a class="subj-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></p>`:''}${file}</div>`:'')+(text?`<div class="subj-in-text">${text.split(/\n{2,}/).map(p=>`<p>${esc(p)}</p>`).join('')}</div>`:'<div class="subj-in-pad"><p class="subj-quiet">There are no words in this one.</p></div>');}
   catch(error){s.body.innerHTML=`<div class="subj-in-pad"><p role="alert">${esc(error?.message||'This could not be read.')}</p>${file}</div>`;}
  }
  function sheet(name,body,kind=''){const s=v2.ui.sheet({title:name,body});s.el.classList.add('subj-in-sheet');if(kind)s.el.querySelector('h2')?.insertAdjacentHTML('afterend',`<span class="subj-in-kind">${esc(kind)}</span>`);signal.addEventListener('abort',()=>s.close(),{once:true});return s;}
  return {paint,show(on){if(el.hidden===!on)return;el.hidden=!on;page.toggleAttribute('data-intake',on);},
   /** A step is open over the page: what is under it is out of reach, and out of sight. */
   cover(on){el.inert=on;el.style.visibility=on?'hidden':'';},
   /** Back from a step: to what he pressed, or to the name of the subject. */
   back:step=>([...el.querySelectorAll('[data-step]')].find(x=>x.dataset.step===step)||$('[data-in-title]')).focus({preventScroll:true}),
   focus:()=>$('[data-in-title]').focus({preventScroll:true}),
   /** Is this step the one thing that needs him? Its paper keeps the warm edge when it is opened. */
   needs:sid=>lead?.kind==='step'&&lead.step.id===sid,
   /** He chose another form: he stays on its tab. */
   tab:key=>([...el.querySelectorAll('[data-subj-form]')].find(x=>x.dataset.subjForm===key)||$('[data-in-title]')).focus({preventScroll:true}),
   /** Photographs added from a step go to the subject itself, as a drop on the page does. */
   addFiles:files=>add(v2,subject(),files),
   /** Back from the kept lines: to the button that opened them, or to the name of the subject when none is left. */
   backToKept:()=>($('[data-in="kept"]')||$('[data-in-title]')).focus({preventScroll:true}),
   backToOut:()=>($('[data-in="out"]')||$('[data-in="step"][data-step="publish"]')||$('[data-in-title]')).focus({preventScroll:true}),
   backToLessons:()=>($('[data-in="lessons"]')||$('[data-in-title]')).focus({preventScroll:true}),
   backToFacts:()=>($('[data-in="facts"]')||$('[data-in="look"]')||$('[data-in-title]')).focus({preventScroll:true}),
   /** Back from a transcript: to its own button, wherever its card is now, or to the name of the subject. */
   backTo:job=>([...el.querySelectorAll('[data-in][data-job]')].find(x=>x.dataset.job===job)||$('[data-in-title]')).focus({preventScroll:true})};
 }

 const api=Object.freeze({create,add,filesIn,...pure});// add and filesIn: Home starts a subject with them (home-start.js)
 root.ArSubjectIntake=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
