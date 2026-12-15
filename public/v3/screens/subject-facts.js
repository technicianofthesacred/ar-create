/* The facts looked up for one subject: the card on the subject's page that says what is waiting, and the page over it with
   every finding beside its source, his Keep or Leave out, and a place to ask. Two halves, as in the files beside this one:
   the pure half also runs under node --test (tests/v3-subject-facts.test.mjs).
   Nothing is looked up by itself. "Look up the facts" starts one run for each transcript in use, and a question starts one:
   each uses his Codex sign-in, so each is a press, and the page says when it ran and what it read. A finding is a sentence
   with the exact words of its source, held against that source by the app before it is shown (runtime/services/subject-facts.mjs).
   An assistant reads the same page with nothing to press. */
(function(root){
 'use strict';
 const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many),listed=a=>a.length<2?a.join(''):a.slice(0,-1).join(', ')+' and '+a.at(-1);
 /** The findings to show, in order: from each transcript's latest finished look, with those he kept from an earlier one. */
 function findings(view){
  const done=(view?.runs||[]).filter(r=>r.kind==='facts'&&r.state==='done'),last=new Map(done.map(r=>[r.jobId,r.id])),out=[],seen=new Set();
  for(const r of [...done].reverse())for(const f of r.findings){const now=last.get(r.jobId)===r.id;if(!now&&f.answer?.keep!==true||seen.has(f.words))continue;seen.add(f.words);out.push({...f,run:r.id,from:r.read.find(x=>x.key===f.source)||null});}
  return out;
 }
 const questions=view=>(view?.runs||[]).filter(r=>r.kind==='question').reverse().map(r=>({...r,findings:r.findings.map(f=>({...f,run:r.id,from:r.read.find(x=>x.key===f.source)||null}))}));
 const open=list=>list.filter(f=>!f.answer).length;
 const kept=view=>[...findings(view),...questions(view).flatMap(q=>q.findings)].filter(f=>f.answer?.keep===true);
 /** Which transcripts in use would be looked into by a press now: those not looked into, or whose words or sources are new. */
 function toLook(view,used,material){
  return (used||[]).filter(u=>{const r=(view?.runs||[]).filter(x=>x.kind==='facts'&&x.jobId===u.jobId&&x.state!=='failed').at(-1);if(!r)return true;if(r.state==='running')return false;
   const had=new Set([...r.read,...r.notRead||[]].map(x=>x.id));return r.read.some(x=>x.kind==='transcript'&&x.hash!==u.hash)||(material||[]).some(m=>!had.has(m.id));});
 }
 /** What a run will read, in a sentence's words. */
 const reads=(used,material,atlas)=>listed([used>1?count(used,'transcript'):'the transcript',...(material?[count(material,'document or note','documents and notes')]:[]),...(atlas?['the Tea Atlas']:[])]);
 /** The source under a finding: what it is called, and where in it. */
 const named=f=>!f.from?'':f.from.kind==='atlas'?[f.from.title,f.from.by,f.from.from,f.from.page!=null?'page '+f.from.page:''].filter(Boolean).join(', '):f.from.title;
 /** The card. `act`: look, open or none; null when there is nothing to say yet. */
 function card(view,{used,material,human,when}){
  if(!view)return null;
  const runs=view.runs.filter(r=>r.kind==='facts'),busy=runs.filter(r=>r.state==='running'),list=findings(view),todo=toLook(view,used,material),last=runs.at(-1),finished=runs.filter(r=>r.state==='done').at(-1);
  if(!used?.length&&!runs.length)return null;
  if(busy.length)return {say:'Looking since '+when(busy[0].startedAt)+'. This carries on if you leave the page.'+(list.length?' '+count(list.length,'finding')+' so far.':''),act:list.length?'open':'',busy:true};
  if(list.length){const n=open(list);return {say:count(list.length,'finding')+(n?', '+n+' to look at':'')+'. Looked up '+when(finished.finishedAt)+'.'+(last.state==='failed'?' The last look did not finish. '+last.say:''),act:'open'};}
  if(last?.state==='failed')return {say:last.say,act:human&&view.runner.ready?'look':'',again:true};
  if(finished)return {say:'Nothing was found for this talk. Looked up '+when(finished.finishedAt)+'.',act:'open'};
  if(!view.runner.ready)return {say:view.runner.say,act:''};
  if(!material.length&&!view.atlas)return {say:'Add a document or a note first, so there is something to look in.',act:''};
  return todo.length&&human?{say:'Not looked up yet. One press reads '+reads(used.length,material.length,view.atlas)+', with your Codex sign-in.',act:'look'}:{say:'Not looked up yet.',act:''};
 }
 const pure={findings,questions,open,kept,toLook,reads,named,card};

 /** deps: v2, page, signal, id, subject() (its name), scope() ({bindingId,parentStudyId} or null), material() (the documents
     and notes to read, [{id,title}], or null until they are known), changed() (the card is to be drawn again), closed(). */
 function create(deps){
  const {v2,page,signal,id}=deps,esc=v2.ui.esc,clock=s=>root.ArSubjectTranscript.clock(s);
  const coss=o=>{try{return root.coss.button(o);}catch{return '';}},PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
  let view=null,error='',used=[],timer=null,L=null,busy=false,asked=0;
  const when=at=>{const d=new Date(at),now=new Date(),time=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');return d.toDateString()===now.toDateString()?time:d.getDate()+' '+d.toLocaleString('en',{month:'long'})+', '+time;};
  const material=()=>deps.material()||[];
  const take=now=>{if(signal.aborted)return;view=now;error='';deps.changed();paint();clearTimeout(timer);if(view.runs.some(r=>r.state==='running'))timer=setTimeout(()=>{void load();},3000);};
  async function load(){
   const mine=++asked,scope=deps.scope();
   const [now,places]=await Promise.all([v2.call('subject-facts',{parentStudyId:id}).catch(e=>({__error:e?.message||'The facts could not be read.'})),scope?v2.call('study-draft.quote-link.places',scope).catch(()=>null):null]);
   if(mine!==asked||signal.aborted)return;
   if(places)used=places.recordings.map(r=>({jobId:r.jobId,hash:r.hash,title:r.title}));
   if(now.__error){error=now.__error;deps.changed();paint();}else take(now);
  }
  async function send(name,input){
   if(busy)return false;busy=true;say('');paint();
   try{const now=await v2.call('subject-facts.'+name,{parentStudyId:id,...input},{timeoutMs:60000});asked++;take(now);return true;}
   catch(e){if(L)say(e?.message||'That could not be done.',true);else v2.ui.say(e?.message||'That could not be done.',{tone:'bad'});return false;}
   finally{busy=false;if(!signal.aborted){deps.changed();paint();}}
  }
  const look=()=>{const s=deps.scope();return s&&send('look',{bindingId:s.bindingId,sourceIds:material().map(m=>m.id)});};
  const ask=question=>{const s=deps.scope();return s&&send('ask',{bindingId:s.bindingId,sourceIds:material().map(m=>m.id),question});};

  // ---------- the page ----------
  function say(text,bad=false){const n=L?.el.querySelector('[data-sf-say]');if(n){n.textContent=text;n.classList.toggle('bad',bad);}}
  function item(f){
   const shown=L.shown.has(f.id),a=f.answer?.keep,human=v2.isHuman(),file=f.from?.kind==='document'?`<a class="subj-link" href="${esc(f.from.url||'/api/sources/blob?id='+encodeURIComponent(f.from.id))}" target="_blank" rel="noopener">Open it</a>`:'';
   return `<article class="sf-one${a===false?' off':''}" data-id="${esc(f.id)}" data-run="${esc(f.run)}">${f.said?`<p class="sf-said"><span>${esc([f.said.speaker,clock(f.said.start)].filter(Boolean).join(', '))}</span>${esc(f.said.words)}</p>`:''}<p class="sf-words">${esc(f.words)}</p>
    <p class="sf-from"><button type="button" class="${QUIET}" data-sf="source" aria-expanded="${shown}">${esc(named(f))}</button></p>${shown?`<blockquote class="sf-where"><p>${esc(f.before)}<mark>${esc(f.quote)}</mark>${esc(f.after)}</p>${file}</blockquote>`:''}
    ${a!=null?`<div class="sf-acts"><span>${a?'Kept':'Left out'}</span>${human?`<button type="button" class="${QUIET}" data-sf="undo">Take back</button>`:''}</div>`:human?`<div class="sf-acts"><button type="button" class="${SEC}" data-sf="keep">Keep</button><button type="button" class="${QUIET}" data-sf="leave">Leave out</button></div>`:''}</article>`;
  }
  function group(list){const stay=list.filter(f=>f.answer?.keep!==false),off=list.filter(f=>f.answer?.keep===false);return stay.map(item).join('')+(off.length?`<details class="sf-off"${L.off?' open':''}><summary>${count(off.length,'finding')} left out</summary>${off.map(item).join('')}</details>`:'');}
  function readList(){
   const runs=(view?.runs||[]).filter(r=>r.state==='done').reverse();if(!runs.length)return '';
   const name=x=>x.kind==='atlas'?'The Tea Atlas: '+x.title+(x.page!=null?', page '+x.page:''):x.title;
   return `<details class="sf-read"${L.read?' open':''}><summary>What was read</summary>${runs.map(r=>`<section><h3>${esc(r.kind==='question'?r.question:'The facts')}</h3><p>${esc(when(r.startedAt))}</p><ul>${r.read.map(x=>`<li>${esc(name(x))}</li>`).join('')}${(r.notRead||[]).map(x=>`<li class="no">${esc(x.title)}. ${esc(x.why)}</li>`).join('')}</ul>${r.dropped?`<p>${r.dropped===1?'1 sentence is':r.dropped+' sentences are'} not shown, because the words of the source could not be found.</p>`:''}</section>`).join('')}</details>`;
  }
  function paint(){
   if(!L||signal.aborted)return;const $=s=>L.el.querySelector(s),human=v2.isHuman(),list=findings(view),c=card(view,{used,material:material(),human,when}),todo=toLook(view,used,material()),running=view?.runs.some(r=>r.kind==='facts'&&r.state==='running'),ready=!!view?.runner.ready&&!!deps.material();
   $('[data-sf-sub]').textContent=error||(!view?'Reading':c?.say||'Put a transcript to use first. The facts are looked up from what was said.');
   const go=human&&ready&&used.length&&todo.length&&!running&&(material().length||view.atlas),html=(go?`<div class="sf-go"><button type="button" class="${list.length?SEC:PRI}" data-sf="look"${busy?' disabled':''}>${view.runs.some(r=>r.kind==='facts')?'Look again':'Look up the facts'}</button>${list.length?'<span>Something was added or changed since.</span>':''}</div>`:'')+group(list)
     +[...(view?.runs||[])].filter(r=>r.kind==='facts'&&r.state==='done'&&r.missing).slice(-1).map(r=>`<p class="sf-missing">${esc(r.missing)}</p>`).join('');
   put($('[data-sf-list]'),html);
   $('[data-sf-ask]').hidden=!(human&&ready&&used.length);$('[data-sf-go]').disabled=busy;
   $('[data-sf-reads]').textContent='One question reads '+reads(used.length,material().length,view?.atlas)+' once, with your Codex sign-in.';
   put($('[data-sf-answers]'),questions(view).map(q=>`<section class="sf-q"><h2>${esc(q.question)}</h2>${q.state==='running'?'<p class="sf-quiet" role="status">Looking. This carries on if you leave the page.</p>':q.state==='failed'?`<p class="sf-quiet">${esc(q.say)}</p>`:group(q.findings)+(q.missing||!q.findings.length?`<p class="sf-missing">${esc(q.missing||'Your sources do not answer this.')}</p>`:'')}</section>`).join(''));
   put($('[data-sf-readbox]'),readList());
  }
  const drawn=new WeakMap();
  function put(node,html){
   if(drawn.get(node)===html)return;const at=document.activeElement,one=node.contains(at)?at.closest('.sf-one')?.dataset.id:null,what=at?.dataset?.sf;drawn.set(node,html);node.innerHTML=html;
   if(one){const here=[...node.querySelectorAll('.sf-one')].find(n=>n.dataset.id===one);(here?.querySelector(`[data-sf="${what}"]`)||here?.querySelector('.sf-acts button')||L.el.querySelector('h1')).focus({preventScroll:true});}
  }
  function close(){const l=L;if(!l)return;L=null;l.el.remove();document.documentElement.style.overflow='';root.scrollTo?.(0,l.y);deps.closed();}
  function show(){
   if(L)close();const el=document.createElement('section');el.className='subj-tr subj-sf';el.setAttribute('aria-labelledby','subj-sf-title');el.tabIndex=-1;
   el.innerHTML=`<div class="subj-tr-in"><button type="button" class="${QUIET} subj-tr-back" data-sf="close">${v2.ui.icon('back')}<span>Back to ${esc(deps.subject())}</span></button>
     <h1 id="subj-sf-title" tabindex="-1">The facts</h1><p class="subj-tr-sub" role="status" data-sf-sub></p><p class="subj-kl-say" role="status" data-sf-say></p><div data-sf-list></div>
     <form class="sf-ask" data-sf-ask hidden><label for="subj-sf-q">Ask about this</label><textarea id="subj-sf-q" rows="2" maxlength="600"></textarea><div><button type="submit" class="${SEC}" data-sf-go>Ask</button><span data-sf-reads></span></div></form><div data-sf-answers></div><div data-sf-readbox></div></div>`;
   L={el,shown:new Set(),off:false,read:false,y:root.scrollY||0};page.append(el);document.documentElement.style.overflow='hidden';el.querySelector('h1').focus({preventScroll:true});
   el.addEventListener('click',e=>{const b=e.target.closest('[data-sf]');if(!b||b.disabled)return;e.stopPropagation();const one=b.closest('.sf-one'),act=b.dataset.sf;
    if(act==='close')close();else if(act==='look')void look();
    else if(act==='source'){const k=one.dataset.id;if(L.shown.has(k))L.shown.delete(k);else L.shown.add(k);paint();}
    else if(['keep','leave','undo'].includes(act))void send('decide',{runId:one.dataset.run,findingId:one.dataset.id,keep:act==='undo'?null:act==='keep'});});
   el.addEventListener('toggle',e=>{if(L&&e.target.matches?.('.sf-off'))L.off=e.target.open;if(L&&e.target.matches?.('.sf-read'))L.read=e.target.open;},true);
   el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&e.target.closest('[data-sf-ask]')){e.preventDefault();el.querySelector('[data-sf-ask]').requestSubmit();}});
   el.querySelector('[data-sf-ask]').addEventListener('submit',async e=>{e.preventDefault();const box=el.querySelector('textarea'),q=box.value.trim();if(!q){box.focus();return;}if(await ask(q)&&L)box.value='';});
   paint();void load();
  }
  signal.addEventListener('abort',()=>{clearTimeout(timer);if(L){L.el.remove();L=null;document.documentElement.style.overflow='';}});
  return {load,look,open:show,get busy(){return busy;},card:()=>error&&!view?{say:error,act:''}:deps.material()===null?null:card(view,{used,material:material(),human:v2.isHuman(),when})};
 }
 const api=Object.freeze({create,...pure});
 root.ArSubjectFacts=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
