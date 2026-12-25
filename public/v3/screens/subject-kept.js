/* The lines he keeps as he reads, for one subject: what is kept (asked once, then kept in step with each press), the card that
   says how many, and the full list over the page, each line heard from its own moment. The reading page (subject-transcript.js)
   presses Keep through this; the subject's page (subject-intake.js) draws the card. Two halves, as in those files: the pure
   half also runs under node --test (tests/v3-subject-kept.test.mjs).
   The words come from the app as they are now: a line he corrected since is shown corrected and says so, and one whose
   transcript can no longer be followed keeps the words he chose. An assistant reads the same list with nothing to press. */
(function(root){
 'use strict';
 const some=n=>n===1?'1 line kept':n+' lines kept';
 /** The kept lines that touch a passage. A passage can be cut differently after a correction, so any shared line counts. */
 const touching=(lines,job,indexes)=>(lines||[]).filter(l=>l.jobId===job&&l.indexes.some(i=>indexes.includes(i)));
 /** Where a line was said: "Mrs. Oda, at 0:29". */
 const placed=(line,clock)=>line.speaker?line.speaker+', at '+clock(line.start):'At '+clock(line.start);
 const lost=line=>!['kept','corrected'].includes(line.state);
 /** The card: how many, the first one's words, and where it is from; the recording is named only when there are several. */
 function card(lines,{clock,title}){
  if(!lines?.length)return null;
  const first=lines[0],many=new Set(lines.map(l=>l.jobId)).size>1,from=many?title(first.jobId):'',off=lines.filter(lost).length;
  return {title:some(lines.length),words:first.words,say:placed(first,clock)+(from?' in '+from:'')+'.'+(off?' '+(off===1?'1 no longer matches its transcript.':off+' no longer match their transcript.'):'')};
 }
 /** The list's groups: one for each recording, in the order the app gives. */
 function groups(lines){const out=[];for(const l of lines)if(out.at(-1)?.job===l.jobId)out.at(-1).lines.push(l);else out.push({job:l.jobId,lines:[l]});return out;}
 const pure={some,touching,placed,card,groups};

 const PLAY='<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path class="go" d="M5 3.2v9.6L12.6 8z"/><path class="stop" d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z"/></svg>';
 /** deps: v2, page, signal, id, subject() (its name), title(job), changed() (the card is to be drawn again), closed(), write() (the way on:
     {label, go()}, or null). */
 function create(deps){
  const {v2,page,signal,id}=deps,esc=v2.ui.esc,clock=s=>root.ArSubjectTranscript.clock(s);
  const coss=o=>{try{return root.coss.button(o);}catch{return '';}},QUIET=coss({variant:'ghost',size:'sm'}),PRI=coss({variant:'default',size:'sm'});
  let view=null,error='',asked=0,queue=Promise.resolve(),L=null;
  const take=now=>{if(signal.aborted)return;view=now;error='';deps.changed();follow();};
  async function load(){
   const mine=++asked;
   try{const now=await v2.call('subject-lines',{parentStudyId:id});if(mine===asked)take(now);}
   catch(e){if(mine===asked&&!signal.aborted){error=e?.message||'The lines you kept could not be read.';deps.changed();}}
  }
  /** One change at a time, each on the record as the one before left it. If another window changed it meanwhile it is read
      again, and the change goes on only when it is still to be made. */
  const change=(name,ask)=>{const run=queue.then(async()=>{
    if(!view)await load();if(!view)throw new Error(error||'The lines you kept could not be read.');
    const send=()=>{const rest=ask(view);return rest?v2.call('subject-lines.'+name,{parentStudyId:id,expectedRevision:view.revision,expectedHash:view.hash,...rest}):view;};
    let now;asked++;
    try{now=await send();}catch(e){if(e?.kind!=='stale')throw e;const was=view.revision;await load();if(!view||view.revision===was)throw e;asked++;now=await send();}
    take(now);
   });queue=run.catch(()=>{});return run;};
  const keep=(job,indexes,words)=>change('keep',now=>touching(now.lines,job,indexes).length?null:{jobId:job,indexes,words});
  const letGo=ids=>change('let-go',now=>{const here=ids.filter(x=>now.lines.some(l=>l.id===x));return here.length?{lineIds:here}:null;});
  const again=line=>change('keep',now=>now.lines.some(l=>l.id===line)?null:{lineId:line});

  // ---------- the full list ----------
  const live=l=>L===l&&!signal.aborted;
  const say=(text,bad=false)=>{const n=L?.el.querySelector('[data-kl-say]');if(n){n.textContent=text;n.classList.toggle('bad',bad);}};
  function row(l){
   const time=clock(l.start),off=L.off.has(l.id);
   return `<div class="subj-tr-row${off?' off':''}" data-id="${esc(l.id)}">${l.speaker?`<div class="subj-tr-who"><span>${esc(l.speaker)}</span></div>`:''}<button type="button" class="${QUIET} subj-tr-play" data-kl="play" disabled>${PLAY}<span>${time}</span></button>`
    +`<div class="subj-tr-words"><p>${esc(l.words)}</p>${l.note?`<small>${esc(l.note)}${l.kept?' It said: '+esc(l.kept):''}</small>`:''}</div>${v2.isHuman()?`<button type="button" class="${QUIET} subj-tr-keep" data-kl="turn"></button>`:''}</div>`;
  }
  /** What the list shows: every kept line, and those he has just let go, which stay in place until he leaves. */
  function follow(){
   if(!L)return;const here=(view?.lines||[]),ids=new Set(here.map(l=>l.id));for(const x of ids)L.off.delete(x);
   const all=[...here,...L.lines.filter(l=>!ids.has(l.id)).map(l=>{L.off.add(l.id);return l;})],order=[...new Set([...L.lines,...here].map(l=>l.jobId))];
   L.lines=all.sort((a,b)=>order.indexOf(a.jobId)-order.indexOf(b.jobId)||a.start-b.start);paint();
  }
  function paint(){
   const parts=groups(L.lines),many=parts.length>1,n=L.lines.length-L.off.size,sign=JSON.stringify(L.lines),sub=L.el.querySelector('[data-kl-sub]');
   sub.textContent=!view?'':!n?'No lines kept.':some(n)+(many?', from '+parts.length+' recordings.':', from '+(deps.title(parts[0].job)||'one recording')+'.');
   if(L.sign!==sign){L.sign=sign;const held=document.activeElement?.closest?.('.subj-tr-row')?.dataset.id,what=document.activeElement?.dataset?.kl;
    L.el.querySelector('[data-kl-list]').innerHTML=parts.map(g=>`<section${many?` aria-label="${esc(deps.title(g.job)||'Recording')}"`:''}>${many?`<h2>${esc(deps.title(g.job)||'Recording')}</h2>`:''}${g.lines.map(row).join('')}</section>`).join('');
    if(held&&what)find(held)?.querySelector(`[data-kl="${what}"]`)?.focus({preventScroll:true});}
   // The way on from here: the Article these lines go into, or saying what they will be.
   const on=n&&v2.isHuman()?deps.write?.():null,box=L.el.querySelector('[data-kl-on]');L.way=on;box.hidden=!on;if(L.wayLabel!==(on?.label||'')){L.wayLabel=on?.label||'';box.innerHTML=on?`<button type="button" class="${PRI}" data-kl="on">${esc(on.label)}</button>`:'';}
   for(const l of L.lines){const r=find(l.id),off=L.off.has(l.id),b=r.querySelector('[data-kl="turn"]'),time=clock(l.start);r.classList.toggle('off',off);
    if(b){b.textContent=off?'Keep again':'Let go';b.setAttribute('aria-label',(off?'Keep again: ':'Let go: ')+'the line at '+time);}}
   sound();
  }
  const find=x=>[...L.el.querySelectorAll('.subj-tr-row')].find(r=>r.dataset.id===x);
  /** A play button works when its own recording can be heard; until then its room is kept and nothing is shown in it. */
  function sound(){
   for(const job of new Set(L.lines.map(l=>l.jobId)))if(!L.audio.has(job)){
    const l=L,a=new root.Audio(),s={a,ok:false};L.audio.set(job,s);a.preload='metadata';
    const can=yes=>{s.ok=yes;if(live(l))hear();};a.addEventListener('loadedmetadata',()=>can(true));a.addEventListener('error',()=>can(false));
    for(const x of ['timeupdate','play','pause','ended'])a.addEventListener(x,()=>{if(!live(l))return;const now=l.lines.find(y=>y.id===l.on);if(now?.jobId===job&&(a.ended||!a.paused&&a.currentTime>=now.end+.15))a.pause();if(now?.jobId===job&&a.paused&&x!=='play')l.on=null;hear();});
    a.src='/transcription/'+encodeURIComponent(job)+'/audio';}
   hear();
  }
  function hear(){
   for(const l of L.lines){const r=find(l.id),b=r?.querySelector('.subj-tr-play'),ok=L.audio.get(l.jobId)?.ok,on=L.on===l.id;if(!b)continue;r.classList.toggle('heard',!!ok);r.classList.toggle('on',on);b.disabled=!ok;
    if(ok)b.setAttribute('aria-label',on?'Stop':'Play from '+clock(l.start));else b.removeAttribute('aria-label');}
  }
  function play(line){
   const on=L.on===line;for(const s of L.audio.values())s.a.pause();L.on=null;
   if(!on){const l=L.lines.find(x=>x.id===line),a=L.audio.get(l.jobId).a;a.currentTime=l.start;L.on=line;a.play().catch(()=>{if(L){L.on=null;hear();}});}
   hear();
  }
  async function turn(line){
   const l=L,off=l.off.has(line);if(l.busy)return;l.busy=true;say('');
   if(off)l.off.delete(line);else l.off.add(line);paint();
   try{await(off?again(line):letGo([line]));}catch(e){if(live(l)){if(off)l.off.add(line);else l.off.delete(line);paint();say((e?.message||'That was not saved.'),true);}}
   finally{l.busy=false;}
  }
  function close(){const l=L;if(!l)return;L=null;for(const s of l.audio.values()){s.a.pause();s.a.removeAttribute('src');}l.el.remove();document.documentElement.style.overflow='';root.scrollTo?.(0,l.y);deps.closed();}
  function open(){
   if(L)close();const el=document.createElement('section');el.className='subj-tr subj-kl';el.setAttribute('aria-labelledby','subj-kl-title');el.tabIndex=-1;
   el.innerHTML=`<div class="subj-tr-in"><button type="button" class="${QUIET} subj-tr-back" data-kl="close">${v2.ui.icon('back')}<span>Back to ${esc(deps.subject())}</span></button>
     <h1 id="subj-kl-title" tabindex="-1">Kept lines</h1><p class="subj-tr-sub" data-kl-sub></p><p class="subj-kl-say" role="status" data-kl-say></p><div data-tr-list data-kl-list></div><div class="subj-in-acts subj-kl-on" data-kl-on></div></div>`;
   L={el,lines:[],off:new Set(),audio:new Map(),on:null,busy:false,sign:null,y:root.scrollY||0};page.append(el);document.documentElement.style.overflow='hidden';el.querySelector('h1').focus({preventScroll:true});
   el.addEventListener('click',e=>{const b=e.target.closest('[data-kl]');if(!b||b.disabled)return;e.stopPropagation();const line=b.closest('.subj-tr-row')?.dataset.id;if(b.dataset.kl==='close')close();else if(b.dataset.kl==='on')L.way?.go();else if(b.dataset.kl==='play')play(line);else if(b.dataset.kl==='turn')turn(line);});
   el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}});
   follow();void load();
  }
  signal.addEventListener('abort',()=>{if(L){for(const s of L.audio.values())s.a.pause();L.el.remove();L=null;document.documentElement.style.overflow='';}});
  return {load,keep,letGo,open,get ready(){return !!view;},get error(){return error;},of:(job,indexes)=>touching(view?.lines,job,indexes),count:job=>(view?.lines||[]).filter(l=>l.jobId===job).length,
   card:()=>error&&!view?{title:'Kept lines',words:'',say:error,bad:true}:card(view?.lines,{clock,title:deps.title})};
 }

 const api=Object.freeze({create,...pure});
 root.ArSubjectKept=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
