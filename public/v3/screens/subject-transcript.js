/* Reading a transcript: the conversation as it was said, one column, at full size over the subject's page. He hears any
   line from its own place in the recording, types over a wrong word, presses a name to change it, keeps a line he wants to
   use later with one press beside it (subject-kept.js; another press lets it go, and none is ever asked for), and presses Use this
   transcript once: that names the voices he left as they were, confirms the words as his, keeps the transcript with the
   subject and lets Check read it. Two halves, as in subject-intake.js: the pure half (also run under node --test,
   tests/v3-subject-transcript.test.mjs) and the half that draws.
   Every change goes through the recording's own correction boundary, which keeps the machine's words; nothing here
   changes a word he did not type. An assistant reads the same page with nothing to type in and nothing to press. */
(function(root){
 'use strict';
 const NUMBER=['no','one','two','three','four','five','six','seven','eight','nine'];
 const LONG=600;
 const clock=s=>{const n=Math.max(0,Math.floor(Number(s)||0)),h=Math.floor(n/3600),m=Math.floor(n/60)%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(n%60).padStart(2,'0');};
 const flat=text=>String(text??'').replace(/\s+/g,' ').trim();
 const plain=name=>/^Speaker \d+$/.test(name||'');
 /** The name a voice goes by: his, or its number. Which voice is his is not something a recording says, so none is guessed. */
 const nameOf=(speakers,id)=>{const i=(speakers||[]).findIndex(s=>s.id===id);return i<0?'':speakers[i].name||'Speaker '+(i+1);};
 /** "two voices", or their names once he has given every one of them. */
 function voices(speakers,count){
  const all=speakers||[],n=all.length||Number(count)||0;if(!n)return '';
  if(all.length&&all.every(s=>s.name&&!plain(s.name))&&n<4)return n===1?all[0].name:all.slice(0,-1).map(s=>s.name).join(', ')+' and '+all.at(-1).name;
  return n===1?'one voice':(NUMBER[n]||n)+' voices';
 }
 /** The lines as passages: a new one where the voice changes, where there was a long pause, and, in a long stretch by one
     voice, after a sentence has ended. Each is a run of the transcript's own lines, so what he types goes back to them. */
 function passages(view){
  const out=[];let before;
  for(const run of view.paragraphs||[]){
   let now=null;
   for(const i of run){
    const s=view.segments[i],last=now&&view.segments[now.indexes.at(-1)];
    if(!now||now.speaker!==s.speaker||now.size>LONG&&/[.?!…]["”’]?$/.test(flat(last.text))){now={indexes:[],speaker:s.speaker??null,start:s.start,size:0,named:out.length===0||before!==s.speaker};out.push(now);before=s.speaker;}
    now.indexes.push(i);now.end=s.end;now.size+=s.shown.length;
   }
  }
  return out.map(({size,...p})=>p);
 }
 /** What a passage says now, and any whole line of it that he took out. */
 function wordsOf(view,p){const out=new Set(view.leftOut||[]);return {text:flat(p.indexes.filter(i=>!out.has(i)).map(i=>view.segments[i].shown).join(' ')),out:p.indexes.filter(i=>out.has(i)).map(i=>flat(view.segments[i].text))};}
 /** The names to write before the words can be confirmed: each voice he left unnamed keeps the one he saw. */
 const missingNames=speakers=>Object.fromEntries((speakers||[]).filter(s=>!s.name).map(s=>[s.id,nameOf(speakers,s.id)]));
 const voiceless=view=>(view.segments||[]).filter(s=>s.speaker==null||!(view.speakers||[]).some(x=>x.id===s.speaker)).map(s=>s.index);
 /** The passage being said at a moment of the recording. */
 const at=(list,t)=>{let found=-1;for(let i=0;i<list.length&&list[i].start<=t+.05;i++)found=i;return found;};
 /** The line at the foot: whether it is in use, how many lines he has kept, and what he has changed. */
 function standing({edits=0,used=false,changed=false,kept=0}){
  const n=[kept?(kept===1?'1 line kept.':kept+' lines kept.'):'',edits?(edits===1?'1 correction saved.':edits+' corrections saved.'):''].filter(Boolean).join(' ');
  return used?'In use.'+(n?' '+n:''):changed?'Changed since you used it. Check reads the earlier words until you use it again.':n;
 }
 const pure={clock,nameOf,plain,voices,passages,wordsOf,missingNames,voiceless,at,standing};

 /**
  * One press, every step it needs, in order, each only when it is still to do, so pressing again after something failed
  * carries on from there. `attach(sourceId)` puts it with the subject; `scope()` names the subject's own draft, or null.
  */
 async function use({v2,job,attach,scope}){
  const rec=(action,input={})=>v2.call('.transcription.id.action',{id:job,action,...input});
  const look=await v2.call('.transcription.id.look',{id:job});
  if(!(look.reviewStatus==='reviewed'&&String(look.reviewedBy||'').startsWith('human:'))){
   let {expected}=await rec('recover');const names=missingNames(look.speakers);
   if(Object.keys(names).length)({expected}=await rec('speakers',{expected,names}));
   await rec('review',{expected,confirmed:true});
  }
  const {expected}=await v2.call('transcript-check.id',{id:job}),kept=await v2.call('recordings.source',{jobId:job,expected}),id=kept?.source?.id;
  if(!id)throw new Error('You have confirmed it, but it could not be kept as a source. Press Use this transcript again.');
  try{await attach(id);}catch{throw new Error('You have confirmed it, but it could not be put with this subject. Press Use this transcript again.');}
  const draft=scope();if(!draft)return {check:false};
  const list=await v2.call('study-draft.capture-sources.list',draft);
  if(list.canCapture===false||list.damaged)return {check:false};
  const row=(list.sources||[]).find(x=>x.id===id);
  // One he stopped comes back here because he is asking for it by name; the many-at-once press never does that.
  if(row&&(row.eligible||row.stopped&&row.confirmedByYou))await v2.call('study-draft.capture-sources',{...draft,expectedSourcesHash:list.sourcesHash??null,sources:[{sourceId:id,sourceHash:row.hash,...(row.stopped?{again:true}:{})}]});
  else if(!row?.capturedCurrent)throw new Error('You have confirmed it, but Check could not take it: '+(row?.reason||'it was not in the list.'));
  return {check:true};
 }

 const PLAY='<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path class="go" d="M5 3.2v9.6L12.6 8z"/><path class="stop" d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z"/></svg>';
 /** deps: v2, page, signal, kept (the lines he keeps, subject-kept.js), subject() (its name), job(id) (its record), title(id), stage(id), use(id), changed(id) (something was saved), closed(). */
 function create(deps){
  const {v2,page,signal}=deps,esc=v2.ui.esc;
  const coss=o=>{try{return root.coss.button(o);}catch{return '';}},PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
  let R=null;
  const live=r=>R===r&&!signal.aborted,$=s=>R?.el.querySelector(s)||null,mine=()=>v2.isHuman();
  const say=(text,bad=false)=>{const n=$('[data-tr-say]');if(!n)return;n.textContent=text;n.classList.toggle('bad',bad);};
  const resay=()=>{if(R&&!R.busy)say(standing({kept:deps.kept?.count(R.job)||0,edits:(R.view.edits||[]).length,used:used(),changed:R.view.reviewStatus!=='reviewed'&&deps.stage(R.job).held}));};
  const used=()=>R.view.reviewStatus==='reviewed'&&deps.stage(R.job).state==='done';

  function head(){
   const job=deps.job(R.job),long=Math.round((Number(job?.durationSeconds)||0)/60),facts=[long>0?long+(long===1?' minute':' minutes'):'',voices(R.view?.speakers,job?.speakerCount)].filter(Boolean).join(', ');
   const t=$('[data-tr-facts]');if(t)t.textContent=facts?facts.charAt(0).toUpperCase()+facts.slice(1)+'.':'';
  }
  const who=p=>{
   if(!p.named)return '';
   const name=nameOf(R.view.speakers,p.speaker);
   if(name)return `<div class="subj-tr-who" data-who="${esc(p.speaker)}">${mine()?`<button type="button" data-tr="name">${esc(name)}</button>`:`<span>${esc(name)}</span>`}</div>`;
   const all=R.view.speakers||[];
   return `<div class="subj-tr-who none"><span>Who says this?</span>${mine()?all.map(s=>`<button type="button" class="${SEC}" data-tr="says" data-who="${esc(s.id)}">${esc(nameOf(all,s.id))}</button>`).join(''):''}</div>`;
  };
  function row(p,i){
   const w=wordsOf(R.view,p),time=clock(p.start);p.text=w.text;
   return `<div class="subj-tr-row" data-i="${i}">${who(p)}<button type="button" class="${QUIET} subj-tr-play" data-tr="play"${R.heard?` aria-label="Play from ${time}"`:' disabled'}>${PLAY}<span>${time}</span></button>`
    +`<div class="subj-tr-words"><p ${mine()&&w.text?`contenteditable="${R.mode}" role="textbox" aria-multiline="true" spellcheck="true" aria-label="${esc((nameOf(R.view.speakers,p.speaker)||'Someone')+', at '+time)}" `:''}data-tr-words>${esc(w.text)}</p><small data-tr-out>${esc(w.out.length?'Left out: '+w.out.join(' '):'')}</small></div>${mine()?`<button type="button" class="${QUIET} subj-tr-keep" data-tr="keep" hidden></button>`:'<span class="subj-tr-keep" hidden>Kept</span>'}</div>`;
  }
  /** Each passage says whether he has kept it. A press shows at once; the record follows. */
  const isKept=p=>R.want.has(p)?R.want.get(p):!!deps.kept?.of(R.job,p.indexes).length;
  function tone(){
   if(!R?.view)return;const ready=!!deps.kept?.ready;
   R.list.forEach((p,i)=>{const n=$(`.subj-tr-row[data-i="${i}"]`),b=n.querySelector('.subj-tr-keep'),is=ready&&isKept(p),time=clock(p.start);n.classList.toggle('kept',is);b.hidden=!ready||!is&&(!mine()||!p.text);
    if(mine()){const word=is?'Kept':'Keep';if(b.textContent!==word)b.textContent=word;b.setAttribute('aria-label',is?'Kept, the line at '+time+'. Press to let it go':'Keep the line at '+time);}});
  }
  /** One press keeps a passage, one lets it go. What he typed in it is saved first, so the words kept are the words he sees. */
  function mark(i){
   const r=R,p=r.list[i],want=!isKept(p),turn=Symbol(),words=$(`.subj-tr-row[data-i="${i}"] [data-tr-words]`);r.want.set(p,want);p.press=turn;tone();
   keep(i).catch(()=>{});
   queue(async()=>{
    if(flat(words.textContent)!==p.text)throw new Error('Those words are not saved yet, so the line was not kept.');
    const now=deps.kept.of(r.job,p.indexes);
    if(want&&!now.length)await deps.kept.keep(r.job,p.indexes,p.text);else if(!want&&now.length)await deps.kept.letGo(now.map(l=>l.id));
   }).then(()=>'',error=>error?.message||'That was not saved. Press again to try once more.').then(bad=>{if(p.press===turn)r.want.delete(p);if(!live(r)){if(bad&&!signal.aborted)v2.ui.say(bad,{tone:'bad'});return;}tone();if(bad)say(bad,true);else foot();});
  }
  function paint(){
   R.list=passages(R.view);$('[data-tr-list]').innerHTML=R.list.map(row).join('')||'<p class="subj-tr-empty">There are no words in this recording.</p>';
   tone();head();foot();
  }
  /** After a change: the words on the page follow the record, except where he is typing. */
  function refill(){
   R.list.forEach((p,i)=>{
    const w=wordsOf(R.view,p),n=$(`.subj-tr-row[data-i="${i}"]`),words=n.querySelector('[data-tr-words]');
    const typing=words===document.activeElement||flat(words.textContent)!==p.text;p.text=w.text;
    if(!typing&&words.textContent!==w.text)words.textContent=w.text;
    const out=n.querySelector('[data-tr-out]'),left=w.out.length?'Left out: '+w.out.join(' '):'';if(out.textContent!==left)out.textContent=left;
   });
   tone();head();foot();
  }
  function foot(){
   const ok=mine()&&R.view.segments.length>0,go=$('[data-tr="use"]'),undo=$('[data-tr="undo"]');
   $('[data-tr-foot]').hidden=!mine()||!R.view.segments.length;
   go.hidden=!ok||used()||!(R.view.speakers||[]).length;undo.hidden=!ok||!(R.view.edits||[]).length;go.disabled=undo.disabled=R.busy;
   if(ok&&!(R.view.speakers||[]).length)say('The voices in this recording could not be told apart, so it cannot be used as it is.',true);else resay();
  }
  /** One save at a time, each on the record as the one before left it. */
  const queue=fn=>{const r=R;r.saving=r.saving.then(()=>fn(r),()=>fn(r));return r.saving;};
  const take=(r,view)=>{r.view={...r.view,...view};r.dirty=true;deps.changed(r.job);if(live(r))refill();};
  /** What he typed in one passage, kept. Refused words stay on the page as he typed them. */
  function keep(i){
   const r=R,p=r.list[i],n=$(`.subj-tr-row[data-i="${i}"] [data-tr-words]`);if(!n)return r.saving;
   return queue(async()=>{
    const text=flat(n.textContent);if(text===p.text)return;
    if(!text){n.textContent=p.text;if(live(r))say('A passage cannot be emptied, so its words are back.',true);return;}
    const send=()=>v2.call('transcript-check.id.edit',{id:r.job,indexes:p.indexes,text,expected:r.view.expected});
    try{
     let view;try{view=await send();}
     catch(error){
      // Something else about the transcript was saved meanwhile: read it again, and go on only if these words did not change under him.
      const now=error?.kind==='stale'?await v2.call('transcript-check.id',{id:r.job}):null;
      if(!now||wordsOf(now,p).text!==p.text)throw error;
      r.view=now;view=await send();
     }
     p.text=text;take(r,view);
    }catch(error){r.failed=true;if(live(r))say('Those words are not saved yet. '+(error?.message||'Press in them and out again to try once more.'),true);throw error;}
   });
  }
  const typed=()=>R.list.map((p,i)=>i).filter(i=>{const n=$(`.subj-tr-row[data-i="${i}"] [data-tr-words]`);return n&&flat(n.textContent)!==R.list[i].text;});
  /** Everything typed is kept, and whatever is still being saved has landed, before anything else is asked. */
  const keepAll=async()=>{await Promise.all(typed().map(keep));await R?.saving.catch(()=>{});};

  async function act(fn){
   const r=R;if(r.busy)return;r.busy=true;foot();
   try{await keepAll();await fn(r);}catch(error){if(live(r)){r.busy=false;foot();say(error?.message||'That could not be done. Nothing was changed.',true);return;}}
   r.busy=false;if(live(r))foot();
  }
  const reread=async r=>{r.view=await v2.call('transcript-check.id',{id:r.job});};
  // ---------- names ----------
  function rename(button){
   const box=button.closest('.subj-tr-who'),id=box.dataset.who,now=nameOf(R.view.speakers,id),r=R;
   box.innerHTML=`<input type="text" maxlength="120" autocomplete="off" aria-label="Who is ${esc(now)}?" placeholder="${esc(now)}" value="${esc(plain(now)?'':now)}"><button type="button" class="${QUIET}" data-tr="me">This is me</button>`;
   const input=box.querySelector('input');input.focus();input.select();let over=false;
   const back=()=>{over=true;box.innerHTML=`<button type="button" data-tr="name">${esc(nameOf(R.view.speakers,id))}</button>`;};
   const done=async(name,refocus)=>{
    if(over)return;over=true;name=flat(name);
    if(name&&name!==now)await queue(async()=>{
     try{const s=await v2.call('.transcription.id.action',{id:r.job,action:'speakers',expected:r.view.expected,names:{[id]:name}});
      r.view={...r.view,expected:s.expected,reviewStatus:s.reviewStatus,speakers:r.view.speakers.map(x=>x.id===id?{...x,name}:x)};r.dirty=true;deps.changed(r.job);}
     catch(error){if(live(r))setTimeout(()=>say(error?.message||'That name was not saved.',true));}
    });
    if(!live(r))return;
    for(const n of r.el.querySelectorAll('.subj-tr-who[data-who]'))if(n.dataset.who===id)n.innerHTML=`<button type="button" data-tr="name">${esc(nameOf(r.view.speakers,id))}</button>`;
    if(refocus)box.querySelector('button')?.focus({preventScroll:true});head();foot();
   };
   input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();done(input.value,true);}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();back();box.querySelector('button').focus({preventScroll:true});}});
   input.addEventListener('blur',e=>{if(!box.contains(e.relatedTarget))done(input.value,false);});
   const me=box.querySelector('[data-tr="me"]');me.addEventListener('pointerdown',e=>e.preventDefault());me.addEventListener('click',e=>{e.stopPropagation();done('Adrian',true);});
   me.addEventListener('blur',e=>{if(!box.contains(e.relatedTarget))done(input.value,false);});
  }
  /** Out of a passage by the keyboard: to its own play button, so the next key still belongs to this page. */
  const rest=words=>{const b=words.closest('.subj-tr-row').querySelector('.subj-tr-play');(b.disabled?R.el:b).focus({preventScroll:true});};
  const says=(i,speaker)=>act(async r=>{
   for(const index of r.list[i].indexes){const s=r.view.segments[index],now=await v2.call('.transcription.id.action',{id:r.job,action:'segment',index,text:s.text,speaker,expected:r.view.expected});r.view.expected=now.expected;}
   await reread(r);r.dirty=true;deps.changed(r.job);if(live(r)){const top=r.el.scrollTop;paint();r.el.scrollTop=top;$(`.subj-tr-row[data-i="${Math.min(i,r.list.length-1)}"] .subj-tr-play`)?.focus({preventScroll:true});}
  });
  // ---------- hearing it ----------
  function hear(){
   const a=R.audio,on=a&&!a.paused&&!a.ended?at(R.list,a.currentTime):-1;if(on===R.on)return;R.on=on;
   for(const n of R.el.querySelectorAll('.subj-tr-row')){const is=Number(n.dataset.i)===on,b=n.querySelector('.subj-tr-play'),time=clock(R.list[n.dataset.i].start);n.classList.toggle('on',is);if(b)b.setAttribute('aria-label',is?'Stop':'Play from '+time);}
  }
  function play(i){
   const a=R.audio;if(!a)return;
   if(!a.paused&&at(R.list,a.currentTime)===i){a.pause();return;}
   a.currentTime=R.list[i].start;a.play().catch(()=>{});
  }
  // ---------- the press ----------
  const press=()=>act(async r=>{
   const lost=voiceless(r.view);
   if(lost.length){const i=r.list.findIndex(p=>p.indexes.includes(lost[0])),n=$(`.subj-tr-row[data-i="${i}"]`);n.scrollIntoView({block:'center'});n.querySelector('.subj-tr-who button')?.focus({preventScroll:true});throw new Error('Say who is speaking at '+clock(r.list[i].start)+' first.');}
   r.audio?.pause();say('Putting it to use.');
   try{await deps.use(r.job);}catch(error){await reread(r).catch(()=>{});throw error;}
   if(live(r))close();
  });
  const undo=()=>act(async r=>{const last=(r.view.edits||[]).at(-1);if(!last)return;take(r,await v2.call('transcript-check.id.undo-edit',{id:r.job,editId:last.id,expected:r.view.expected}));});

  function close(){
   const r=R;if(!r)return;if(typed().length)keepAll().catch(()=>v2.ui.say('Some words you typed in the transcript were not saved.',{tone:'bad'}));
   r.audio?.pause();r.audio?.removeAttribute('src');r.el.remove();R=null;document.documentElement.style.overflow='';root.scrollTo?.(0,r.y);deps.closed(r.job);
  }
  async function open(job){
   if(R)close();
   const el=document.createElement('section');el.className='subj-tr';el.setAttribute('aria-labelledby','subj-tr-title');el.tabIndex=-1;
   el.innerHTML=`<div class="subj-tr-in"><button type="button" class="${QUIET} subj-tr-back" data-tr="close">${v2.ui.icon('back')}<span>Back to ${esc(deps.subject())}</span></button>
     <h1 id="subj-tr-title" tabindex="-1">${esc(deps.title(job)||'The transcript')}</h1><p class="subj-tr-sub"><span data-tr-facts></span>${mine()?' <span>Type over a wrong word. Press a name to change it. Keep the lines you want to use.</span>':''}</p>
     <div data-tr-list><p class="subj-tr-empty" role="status">Reading the transcript.</p></div></div>
    <div class="subj-tr-foot" data-tr-foot hidden><div><p role="status" data-tr-say></p><button type="button" class="${QUIET}" data-tr="undo" hidden>Undo last</button><button type="button" class="${PRI}" data-tr="use">Use this transcript</button></div></div>`;
   const r=R={job,el,view:null,list:[],want:new Map(),saving:Promise.resolve(),busy:false,on:-1,y:root.scrollY||0,audio:null,mode:plaintext()};
   page.append(el);document.documentElement.style.overflow='hidden';el.querySelector('h1').focus({preventScroll:true});
   el.addEventListener('click',e=>{
    const b=e.target.closest('[data-tr]');if(!b||!el.contains(b))return;e.stopPropagation();const i=Number(b.closest('.subj-tr-row')?.dataset.i);
    switch(b.dataset.tr){case 'close':close();return;case 'play':play(i);return;case 'keep':mark(i);return;case 'name':rename(b);return;case 'says':says(i,b.dataset.who);return;case 'undo':undo();return;case 'use':press();}
   });
   el.addEventListener('focusout',e=>{if(e.target.matches?.('[data-tr-words]'))keep(Number(e.target.closest('.subj-tr-row').dataset.i)).catch(()=>{});});
   el.addEventListener('keydown',e=>{
    const words=e.target.matches?.('[data-tr-words]');
    if(words&&e.key==='Enter'){e.preventDefault();rest(e.target);}// a passage is one run of speech: Enter keeps it
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(words){e.target.textContent=r.list[e.target.closest('.subj-tr-row').dataset.i].text;rest(e.target);}else close();}
   });
   const kept=deps.kept&&!deps.kept.ready?deps.kept.load():null;
   try{r.view=await v2.call('transcript-check.id',{id:job});}
   catch(error){if(live(r))$('[data-tr-list]').innerHTML=`<p class="subj-tr-empty" role="alert">${esc(error?.message||'The transcript could not be read.')}</p>`;return;}
   if(!live(r))return;paint();kept?.then(()=>{if(live(r)){tone();foot();}});
   // The play buttons appear when the recording can be heard, in room that is already theirs.
   const a=r.audio=new root.Audio();a.preload='metadata';
   const can=yes=>{if(!live(r)||!!r.heard===yes)return;r.heard=yes;el.classList.toggle('heard',yes);for(const b of el.querySelectorAll('.subj-tr-play')){b.disabled=!yes;if(yes)b.setAttribute('aria-label','Play from '+clock(r.list[b.closest('.subj-tr-row').dataset.i].start));else b.removeAttribute('aria-label');}};
   a.addEventListener('loadedmetadata',()=>can(true));a.addEventListener('error',()=>can(false));
   for(const x of ['timeupdate','play','pause','ended','seeked'])a.addEventListener(x,()=>live(r)&&hear());
   a.src='/transcription/'+encodeURIComponent(job)+'/audio';
  }
  signal.addEventListener('abort',()=>{if(R){const r=R;keepAll().catch(()=>{});r.audio?.pause();r.el.remove();R=null;document.documentElement.style.overflow='';}});
  root.addEventListener('beforeunload',e=>{if(R?.view&&typed().length){keepAll().catch(()=>{});e.preventDefault();e.returnValue='';}},{signal});
  return {open,close,get job(){return R?.job||null;},repaint:()=>{if(R?.view){tone();if(!R.want.size)resay();}}};
 }
 const plaintext=()=>{try{const d=document.createElement('div');d.contentEditable='plaintext-only';return 'plaintext-only';}catch{return 'true';}};

 const api=Object.freeze({create,use,...pure});
 root.ArSubjectTranscript=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
