/* Version three: one idea on its own page. It opens with its picture and a box to write or talk in; then its interviews and
   other long texts, one at a time beside their list (on a phone, under a bar that switches them); then short notes, and
   the moments he put in it from any recording, in his order: hear one, hear them all in a row, move them, take one out. His
   words are kept exactly as they are; a recording is written out by itself. Its name is changed by pressing it; under the
   top are the ideas it goes with, each with why, to keep or take away. Its angle, photos and stage are changed in its panel
   on the board (ideas.js). Groups and things found for it are drawn but not built. */
(function(v2){
 'use strict';
 const M=v2.shared.moments,R=v2.shared.reading,{esc,icon,say,undo}=v2.ui;
 const STAGE={idea:'Idea',drafting:'Drafting',made:'Made',posted:'Posted'};
 const root=window,DRAFT='ar-idea-words:',LONG=R.LONG;
 // Which text he was reading in each idea, how far down each one he was, and which are open to the end.
 const chosen=new Map(),places=new Map(),opened=new Set();
 // Words typed and not saved yet stay with their idea when he leaves the page and comes back.
 const drafts=new Map(),draftOf=id=>{if(drafts.has(id))return drafts.get(id);try{return root.sessionStorage.getItem(DRAFT+id)||'';}catch{return '';}};
 const keepDraft=(id,text)=>{drafts.set(id,text);try{text?root.sessionStorage.setItem(DRAFT+id,text):root.sessionStorage.removeItem(DRAFT+id);}catch{/* this tab keeps it */}};
 const day=iso=>{const d=new Date(iso);return iso&&!Number.isNaN(d.getTime())?d.toLocaleDateString('en-GB',{day:'numeric',month:'long',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):'';};
 const STATE={saved:'Not written out yet',queued:'Waiting to be written out',running:'Being written out',failed:'Could not be written out'};
 v2.screen({id:'idea',title:'Idea',route:'idea/:id',
  render:()=>'<div class="v3-moments m3-page" data-m3-page><p class="m3-quiet" role="status">Opening the idea…</p></div>',
  mount(el,ctx){const s=screen(el.querySelector('[data-m3-page]'),ctx);ctx.leaveIdea=s.leave;return s.ready;},unmount(el,ctx){ctx.leaveIdea?.();}});

 function screen(el,ctx){
  const id=ctx.params.id,S={gone:false,idea:null,ideas:[],links:[],naming:false,moments:[],held:[],silent:new Set(),words:new Map(),saving:false,tried:null};let off=null,chain=Promise.resolve();
  const $=q=>el.querySelector(q);
  const player=M.player({changed:tone,missing:p=>{S.silent.add(p.jobId);say('The sound of “'+(S.moments.find(m=>m.id===p.key)?.recording||'that recording')+'” is not here, only its words.',{tone:'warn'});paint();}});
  const piece=m=>({key:m.id,jobId:m.jobId,start:m.start,end:m.end,exact:m.exact});
  const pieceOf=key=>{if(!key.startsWith('s:'))return piece(S.moments.find(m=>m.id===key));const j=S.held.find(h=>'s:'+h.sourceId===key).job;return {key,jobId:j.id,start:0,...(j.durationSeconds?{end:j.durationSeconds}:{})};};
  const row=m=>`<li class="m3-card" data-m3-row="${esc(m.id)}"><span class="m3-grip" aria-hidden="true">${icon('grip')}</span><div><p>${esc(m.words)}</p>${m.note?`<small class="m3-note">${esc(m.note)}</small>`:''}<div class="m3-under"><button type="button" class="ar-icon m3-play" data-m3-play="${esc(m.id)}" data-name="Play this moment" aria-label="Play this moment"${S.silent.has(m.jobId)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span><span class="m3-long">${M.long(m.seconds)}</span><a href="${esc(v2.href('recordings/:id',{id:m.jobId},{moment:m.id}))}">${esc([m.recording,m.speaker].filter(Boolean).join(', '))}</a></div></div>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-out="${esc(m.id)}" aria-label="Take this moment out" title="Take this moment out">${icon('close')}</button>`:''}</li>`;
  // ---------- the box: his words, written or spoken ----------
  function frame(){
   el.innerHTML=`<div data-m3-head></div>${v2.isHuman()?`<form class="m3-box" data-m3-box><textarea data-m3-text rows="1" maxlength="20000" aria-label="Write in this idea" placeholder="Write, or press Talk and say it"></textarea><div><button type="button" class="ar-secondary" data-m3-talk>${icon('mic')}Talk</button><button type="submit" class="ar-primary" data-m3-save hidden>Save</button></div></form>`:''}<section class="m3-goes" data-m3-goes hidden></section><section class="m3-reading" data-m3-reading hidden></section><section class="m3-kept" data-m3-held></section><section data-m3-moments></section>`;
   const t=$('[data-m3-text]');if(!t)return;t.value=draftOf(id);boxed();
   t.addEventListener('input',()=>{keepDraft(id,t.value);boxed();});
   t.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();void write();}});
   $('[data-m3-box]').addEventListener('submit',e=>{e.preventDefault();void write();});
  }
  /** The box is as tall as what is in it, and Save is there once there are words. */
  function boxed(){const t=$('[data-m3-text]'),b=$('[data-m3-save]');if(!t)return;b.hidden=!t.value.trim();b.disabled=S.saving;t.style.height='';if(t.scrollHeight>t.clientHeight)t.style.height=t.scrollHeight+'px';}
  async function write(){
   const t=$('[data-m3-text]'),words=t.value;if(S.saving||!words.trim())return;S.saving=true;boxed();
   // The same words sent again after a lost answer carry the same id, so they are kept once.
   if(S.tried?.words!==words)S.tried={words,operationId:root.V2Client.uuid()};
   try{
    const r=await change(()=>v2.call('ideas.put',{id,words,operationId:S.tried.operationId}));S.tried=null;
    if(draftOf(id)===words){keepDraft(id,'');t.value='';}
    S.held=keep(r.held);if(!S.gone){paint();if(r.sourceId)undo('Saved in this idea.',()=>takeAway(r.sourceId));}
   }catch(error){say((error?.message||'That could not be saved.')+' Your words are still in the box.',{tone:'bad'});}
   finally{S.saving=false;if(!S.gone)boxed();}
  }
  function talk(){
   player.stop();
   v2.capture({view:'speak',onSaved:async(source,written)=>{
    try{const r=await v2.call('ideas.put',{id,sourceId:source.id});S.held=keep(r.held);if(!S.gone)paint();}
    catch(error){say('The recording is saved in your Library, but it could not be put in this idea: '+(error?.message||'the app did not answer')+'.',{tone:'bad'});return;}
    const note=await written;if(/not|could/.test(note||''))say(note,{tone:'warn'});if(!S.gone)await load();
   }});
  }
  const takeAway=async sourceId=>{const r=await change(()=>v2.call('ideas.take',{id,sourceId}));S.held=keep(r.held);await load();};
  async function takeKept(sourceId){
   player.stop();
   try{await takeAway(sourceId);undo('Taken out of this idea. It stays in your Library.',async()=>{await change(()=>v2.call('ideas.put',{id,sourceId}));await load();});}
   catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});await load();}
  }

  // ---------- what he wrote and said here ----------
  const saidIn=h=>h.job?S.words.get(h.job.id)?.text:undefined;
  const wordsOf=h=>h.kind==='words'?h.words:h.kind==='recording'?saidIn(h):'';
  // ---------- the long texts: a list, and the one he is reading ----------
  const laid=new Map();
  const readings=()=>S.held.filter(h=>(wordsOf(h)||'').length>LONG);
  const layout=h=>{const words=wordsOf(h),was=laid.get(h.sourceId);if(was?.words===words)return was.r;const r=R.read(h,words);laid.set(h.sourceId,{words,r});return r;};
  const current=()=>{const all=readings();return all.find(h=>h.sourceId===chosen.get(id))||all[0]||null;};
  const listed=(all,at)=>all.map(h=>{const r=layout(h);return `<button type="button" class="m3-text-pick" data-m3-read="${esc(h.sourceId)}"${h===at?' aria-current="true"':''}><span>${esc(r.name)}</span><small>${esc(r.kind)}, ${r.minutes} minute read</small></button>`;}).join('');
  let drawn='';
  function paintReading(){
   const el2=$('[data-m3-reading]'),all=readings(),h=current();el2.hidden=!h;if(!h){drawn='';el2.innerHTML='';return;}
   const r=layout(h),n=all.indexOf(h),next=all[(n+1)%all.length],key='s:'+h.sourceId,j=h.job,ready=j?.state==='done'&&j.transcriptReady!==false,b=R.body(r,opened.has(h.sourceId)),facts=[r.sub,[r.kind,r.date||(j?day(h.at):'')].filter(Boolean).join(', ')].filter(Boolean),about='About this '+(r.kind==='Interview'?'interview':r.kind==='Conversation'?'conversation':'text');
   const html=`${all.length>1?`<nav class="m3-texts" aria-label="Interviews and texts">${listed(all,h)}</nav><button type="button" class="m3-switch" data-m3-switch aria-haspopup="dialog" aria-label="${esc(r.name)}, ${n+1} of ${all.length}. Change text"><b>${esc(r.name)}</b><small>${n+1} of ${all.length}</small>${icon('back')}</button>`:''}<article class="m3-sheet" data-m3-row="${esc(key)}" aria-label="${esc(r.name)}"><div class="m3-in"><header><h2>${esc(r.name)}</h2><p class="m3-quiet">${facts.map(esc).join('. ')}</p>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-off="${esc(h.sourceId)}" aria-label="Take this out" title="Take this out">${icon('close')}</button>`:''}${j?`<div class="m3-under"><button type="button" class="ar-icon m3-play" data-m3-play="${esc(key)}" data-name="Play what you said" aria-label="Play what you said"${S.silent.has(j.id)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span>${j.durationSeconds?`<span class="m3-long">${M.long(j.durationSeconds)}</span>`:''}${ready?`<a href="${esc(v2.href('recordings/:id',{id:j.id}))}">Open the recording</a>`:''}</div>`:''}${r.about?`<details class="m3-aboutit"><summary>${about}</summary><div class="m3-text">${R.formatted(r.about)}</div></details>`:''}</header><div class="m3-text m3-long-text" data-m3-words>${b.html}</div>${b.more?`<button type="button" class="ar-secondary" data-m3-full="${esc(h.sourceId)}">Keep reading</button>`:opened.has(h.sourceId)?`<button type="button" class="ar-quiet" data-m3-full="${esc(h.sourceId)}">Show less</button>`:''}${all.length>1?`<button type="button" class="m3-next" data-m3-read="${esc(next.sourceId)}"><small>Next</small><span>${esc(layout(next).name)}</span></button>`:''}</div></article>`;
   if(html===drawn)return;drawn=html;el2.classList.toggle('one',all.length<2);el2.innerHTML=html;
  }
  /** Another text, at the place he left it; the page moves only when he is already down in the reading. */
  function readOne(sourceId){
   const sec=$('[data-m3-reading]'),was=current(),band=parseFloat(root.getComputedStyle(sec).scrollMarginTop)||0,top=sec.getBoundingClientRect().top+root.scrollY-band;
   if(was?.sourceId===sourceId)return;if(was)places.set(was.sourceId,root.scrollY-top);player.stop();chosen.set(id,sourceId);paintReading();tone(player.state());
   if(root.scrollY>top||(places.get(sourceId)||0)>0)root.scrollTo(0,top+Math.max(0,places.get(sourceId)||0));
  }
  function switchText(){
   const body=document.createElement('div');body.className='v3-moments m3-texts';body.innerHTML=listed(readings(),current());
   const sheet=v2.ui.sheet({title:'Read another',body});body.addEventListener('click',e=>{const b=e.target.closest('[data-m3-read]');if(b){sheet.close();readOne(b.dataset.m3Read);}});
  }
  function keptRow(h){
   const key='s:'+h.sourceId,j=h.job,words=wordsOf(h),shown=words,marked=h.kind==='words'&&/^#{1,6}\s|\*\*[^*\n]+\*\*/m.test(words||'');
   const ready=j?.state==='done'&&j.transcriptReady!==false,where=h.missing?'No longer in your Library':h.kind==='recording'&&!ready?STATE[j?.state]||'Not written out yet':'';
   return `<li data-m3-row="${esc(key)}"><div>${shown?marked?`<div class="m3-text">${R.formatted(shown)}</div>`:`<p>${esc(shown)}</p>`:h.kind==='words'?'':`<p class="m3-wait">${esc(h.kind==='recording'?where||(words===''?'No words were heard in it.':'Reading its words…'):h.title)}</p>`}<div class="m3-under">${j?`<button type="button" class="ar-icon m3-play" data-m3-play="${esc(key)}" data-name="Play what you said" aria-label="Play what you said"${S.silent.has(j.id)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span>${j.durationSeconds?`<span class="m3-long">${M.long(j.durationSeconds)}</span>`:''}`:''}<time>${esc(day(h.at))}</time>${ready?`<a href="${esc(v2.href('recordings/:id',{id:j.id}))}">Open the recording</a>`:''}</div></div>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-off="${esc(h.sourceId)}" aria-label="Take this out" title="Take this out">${icon('close')}</button>`:''}</li>`;
  }
  /** The recordings among them, each with where its transcript stands, and its words once they are there. */
  async function withJobs(held){
   if(!held.some(h=>h.kind==='recording'))return held;
   const jobs=(await v2.call('recordings')).jobs||[];
   return held.map(h=>h.kind==='recording'?{...h,job:jobs.find(j=>j.sourceId===h.sourceId)||null}:h);
  }
  const keep=held=>held.map(h=>({...h,job:S.held.find(x=>x.sourceId===h.sourceId)?.job}));
  async function readWords(){
   for(const h of S.held){
    const j=h.job;if(!j||j.state!=='done'||j.transcriptReady===false||S.words.get(j.id)?.fresh)continue;
    try{const view=await v2.call('transcript-check.id',{id:j.id}),out=new Set(view.leftOut||[]);S.words.set(j.id,{fresh:true,text:view.segments.filter((_,i)=>!out.has(i)).map(s=>M.lineWords(s).join(' ')).filter(Boolean).join(' ')});if(S.gone)return;paint();}
    catch{/* its own page says why; the next read tries again */}
   }
  }
  // Writing out takes a while and says nothing when it is done, so a recording still on its way is asked about again.
  let soon=0;const waiting=()=>{clearTimeout(soon);if(!S.gone&&S.held.some(h=>['queued','running'].includes(h.job?.state)))soon=setTimeout(()=>void load(),5000);};

  // ---------- its name, its series, and the ideas it goes with ----------
  const hrefOf=other=>esc(v2.href('idea/:id',{id:other}));
  function seriesOf(i){
   if(!i.series)return '';const parts=S.ideas.filter(x=>x.series?.name===i.series.name).sort((a,b)=>a.series.part-b.series.part);
   return parts.length<2?`Part ${i.series.part} of ${esc(i.series.name)}`:esc(i.series.name)+': '+parts.map(x=>{const says=x.series.part+' '+esc(x.name);return x.id===id?says:`<a href="${hrefOf(x.id)}">${says}</a>`;}).join(', ');
  }
  /** Each idea joined to this one, and why. A suggestion waits for his Keep; one with no photo borrows this idea's, and stands last. */
  function paintGoes(){
   const box=$('[data-m3-goes]'),all=S.links.filter(l=>l.a===id||l.b===id).map(l=>({...l,other:S.ideas.find(x=>x.id===(l.a===id?l.b:l.a))})).filter(l=>l.other).sort((a,b)=>!a.other.photos[0]-!b.other.photos[0]);
   box.hidden=!all.length;
   const held=box.contains(document.activeElement)?document.activeElement.dataset.m3Keep||document.activeElement.dataset.m3Unlink:null;
   box.innerHTML=all.length?`<h2>Goes with</h2><ul>${all.map(({other:o,note,status})=>{
    const why=(note||'').replace(/^(?:Supports|Challenges|Inspires): */,''),pic=o.photos[0]||S.idea.photos[0],waits=status==='proposed';
    return `<li><a href="${hrefOf(o.id)}">${pic?`<img src="${esc(M.blob(pic))}" alt="">`:''}<span><b>${esc(o.name)}</b>${why?`<small>${esc(why[0].toUpperCase()+why.slice(1))}</small>`:''}</span></a>${v2.isHuman()?`<div>${waits?`<button type="button" class="ar-quiet" data-m3-keep="${esc(o.id)}" aria-label="${esc('Keep '+o.name)}">Keep</button>`:''}<button type="button" class="ar-quiet" data-m3-unlink="${esc(o.id)}" aria-label="${esc((waits?'Not this one: ':'Take away ')+o.name)}">${waits?'Not this one':'Take away'}</button></div>`:''}</li>`;}).join('')}</ul>`:'';
   if(held)box.querySelector(`[data-m3-unlink="${held}"]`)?.focus({preventScroll:true});
  }
  async function join(other,more,done){
   try{await change(()=>v2.call('ideas.link',{a:id,b:other,...more}));await load();done?.();}
   catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});await load();}
  }
  function unlink(other){
   const was=S.links.find(l=>(l.a===id&&l.b===other)||(l.b===id&&l.a===other)),o=S.ideas.find(x=>x.id===other);if(!was)return;
   return join(other,{remove:true},()=>undo('“'+o.name+'” no longer goes with this idea.',()=>join(other,was.note?{note:was.note}:{})));
  }
  const rename=async name=>{await change(()=>v2.call('research-topics.save',{id,...v2.expect(S.idea),name}));await load();};
  /** The name becomes a field where it stands. Enter or leaving it saves; Escape leaves the name as it was. */
  function nameIt(){
   if(S.naming)return;const h=$('.m3-top h1'),was=S.idea.name;S.naming=true;let busy=false;
   h.innerHTML=`<textarea class="m3-naming" rows="1" maxlength="200" aria-label="Name of this idea">${esc(was)}</textarea>`;
   const t=h.firstChild,fit=()=>{t.style.height='';t.style.height=t.scrollHeight+2+'px';},shut=focus=>{S.naming=false;if(S.gone)return;paint();if(focus)$('[data-m3-name]')?.focus();};
   fit();t.focus();t.select();
   const save=async focus=>{
    if(busy||!S.naming)return;const name=t.value.replace(/\s+/g,' ').trim();if(!name||name===was)return shut(focus);busy=true;
    try{await rename(name);shut(focus);undo('The name is changed.',()=>rename(was));}
    catch(error){busy=false;say((error?.message||'The name could not be saved.')+' Your new name is still in the box.',{tone:'bad'});await load();}
   };
   t.addEventListener('input',fit);t.addEventListener('blur',()=>void save(false));
   t.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void save(true);}else if(e.key==='Escape'){e.preventDefault();shut(true);}});
  }

  function paint(){
   if(S.gone||!S.idea)return;const i=S.idea,n=S.moments.length,total=S.moments.reduce((t,m)=>t+m.seconds,0),can=S.moments.some(m=>!S.silent.has(m.jobId));
   const facts=[v2.shared.ideas.formsSay(i.forms).replace(/, ([^,]*)$/,' and $1'),i.stage==='idea'?'':STAGE[i.stage].toLowerCase()].filter(Boolean).join(', '),line=[facts?esc(facts[0].toUpperCase()+facts.slice(1)):'',seriesOf(i)].filter(Boolean).join('. '),note=R.note(i.note);
   off?.();off=null;ctx.setTitle(i.name);if(!$('[data-m3-head]'))frame();
   // A name he is in the middle of is never drawn over.
   if(!S.naming)$('[data-m3-head]').innerHTML=`<a class="ar-quiet m3-back" href="#/">${icon('back')}Ideas</a><header class="m3-top">${i.photos[0]?`<img src="${esc(M.blob(i.photos[0]))}" alt="">`:''}<div><h1>${v2.isHuman()?`<button type="button" class="m3-name" data-m3-name title="Change the name">${esc(i.name)}</button>`:esc(i.name)}</h1>${note.html?`<p class="m3-angle">${note.html}</p>`:''}${line?`<p class="m3-quiet m3-facts">${line}</p>`:''}<div class="m3-acts">${note.research?`<a class="ar-link" href="${esc(note.research)}" target="_blank" rel="noopener">Read the research</a>`:''}<a class="ar-quiet" href="${esc(v2.href('',{},{idea:id}))}" aria-label="Edit this idea">Edit</a></div></div></header>`;
   paintGoes();paintReading();const long=new Set(readings()),short=S.held.filter(h=>!long.has(h));
   $('[data-m3-held]').innerHTML=short.length?`<h2>Written and said</h2><ol>${short.map(keptRow).join('')}</ol>`:'';
   $('[data-m3-moments]').innerHTML=`<div class="m3-order"><h2>In your order</h2>${n?`<span class="m3-quiet">${M.count(n,'moment')}, ${M.long(total)}</span>`:''}<span class="m3-grow"></span>${n?`<button type="button" class="ar-secondary m3-all" data-m3-all${can?'':' disabled'}>${M.PLAY}<span>Play in this order</span></button>`:''}<a class="${n?'ar-secondary':'ar-primary'}" href="${esc(v2.href('recordings'))}">Add from a recording</a></div>
 ${n?`<ol class="m3-cards" data-m3-cards>${S.moments.map(row).join('')}</ol>`:'<p class="m3-quiet m3-empty">Nothing here yet. Open a recording, select the words that belong to this idea, and add them.</p>'}`;
   if(n>1&&v2.isHuman())off=v2.ui.reorder($('[data-m3-cards]'),{item:'li',label:li=>'“'+li.querySelector('p').textContent.slice(0,40)+'”',onMove:move});
   tone(player.state());
  }
  function tone(s){
   if(S.gone)return;
   for(const n of el.querySelectorAll('[data-m3-row]')){const on=s.playing&&n.dataset.m3Row===s.key,b=n.querySelector('[data-m3-play]');if(!b)continue;n.classList.toggle('on',on);n.style.setProperty('--done',on?s.done:0);if(b.classList.contains('on')!==on){b.classList.toggle('on',on);b.setAttribute('aria-label',on?'Stop':b.dataset.name);}}
   const all=$('[data-m3-all]');if(all){const on=s.playing&&s.row;if(all.classList.contains('on')!==on){all.classList.toggle('on',on);all.querySelector('span').textContent=on?'Stop':'Play in this order';}}
  }
  /** One change at a time; only this idea's moments are read back. */
  const change=run=>{const next=chain.then(run);chain=next.catch(()=>{});return next;};
  async function load(){
   try{const [board,r,h]=await Promise.all([v2.call('ideas'),v2.call('moments',{ideaId:id}),v2.call('ideas.held',{id}).catch(e=>{if(e?.status===404)return {held:[]};throw e;})]),held=await withJobs(h.held);if(S.gone)return;S.held=held;S.ideas=board.ideas;S.links=board.links||[];S.idea=board.ideas.find(i=>i.id===id)||null;S.moments=r.moments;
    if(!S.idea){el.innerHTML=v2.ui.none({title:'This idea is not on the board',lines:['It may have been let go, or the link is old.'],actions:[{href:'#/',label:'Back to Ideas'}]});return;}for(const w of S.words.values())w.fresh=false;paint();waiting();void readWords();}
   catch(error){if(S.gone)return;if(S.idea)say(error?.message||'This idea could not be read again.',{tone:'bad'});else el.innerHTML=v2.ui.none({title:'This idea could not be read',lines:[error?.message||''],actions:[{href:'#/',label:'Back to Ideas'}]});}
  }
  function move(from,to){
   const list=S.moments.slice(),[m]=list.splice(from,1);list.splice(to,0,m);const was=S.moments;S.moments=list;player.stop();
   return change(()=>v2.call('moments.put',{momentId:m.id,ideaId:id,before:list[to+1]?.id??null})).catch(error=>{S.moments=was;throw error;});
  }
  async function takeOut(momentId){
   const at=S.moments.findIndex(m=>m.id===momentId),next=S.moments[at+1]?.id??null;if(at<0)return;player.stop();
   try{await change(()=>v2.call('moments.take',{momentId,ideaId:id}));S.moments=S.moments.filter(m=>m.id!==momentId);paint();undo('Taken out of this idea. It stays marked in its recording.',async()=>{await change(()=>v2.call('moments.put',{momentId,ideaId:id,before:next}));await load();});}
   catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});await load();}
  }
  el.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;const d=b.dataset;
   if('m3All' in d)return b.classList.contains('on')?player.stop():player.toggle(S.moments.filter(m=>!S.silent.has(m.jobId)).map(piece));
   if(d.m3Play)return b.classList.contains('on')?player.stop():player.toggle(pieceOf(d.m3Play));
   if('m3Talk' in d)return talk();
   if('m3Name' in d)return nameIt();
   if(d.m3Keep)return void join(d.m3Keep);
   if(d.m3Unlink)return void unlink(d.m3Unlink);
   if(d.m3Off)return void takeKept(d.m3Off);
   if(d.m3Read)return readOne(d.m3Read);
   if('m3Switch' in d)return switchText();
   if(d.m3Full){
    const more=!opened.has(d.m3Full),shown=$('[data-m3-words]').children.length;more?opened.add(d.m3Full):opened.delete(d.m3Full);paintReading();tone(player.state());
    // Reading on starts at the first new words; folding it away goes back to where it begins.
    const to=more?$('[data-m3-words]').children[shown]:$('[data-m3-reading]');if(to){to.tabIndex=-1;to.focus({preventScroll:more});if(!more)to.scrollIntoView?.();}return;}
   if(d.m3Out)return void takeOut(d.m3Out);
  });
  let later=0;const refresh=()=>{clearTimeout(later);later=setTimeout(()=>{void chain.then(()=>S.gone||el.querySelector('.v2-dragging')?null:load());},200);};
  ctx.on({kinds:['moments*','ideas*','research-topics*','transcript*','recordings*']},refresh);ctx.on({},e=>{if(e?.reset)refresh();});
  return {ready:load(),leave(){S.gone=true;clearTimeout(later);clearTimeout(soon);off?.();player.close();}};
 }
})(window.v2);
