/* What he changed, at the end of a piece: every paragraph that came from a suggestion and stands in his words now, the
   machine's words beside his own, with "Keep as a lesson" and "Leave". Keeping puts it with his voice lessons on this Mac
   (runtime/services/voice-corrections.mjs); his voice files are never opened and nothing is sent. The card stands on the
   subject's page once the article is checked, or is out: before that he is still writing it. An assistant sees neither.
   Two halves, as in the files beside this one; the pure half also runs under node --test (tests/v3-subject-lessons.test.mjs). */
(function(root){
 'use strict';
 const key=item=>item.requestId+' '+item.paragraphId;
 /** The article is finished enough to look back on: checked, or said to be out. */
 const finished=standing=>!standing?.facts?.magazine&&(standing?.forms||[]).some(f=>f.kind==='article'&&(f.out||(f.steps||[]).some(s=>s.id==='check'&&s.state==='done')));
 const count=n=>n===1?'You rewrote a paragraph a suggestion had written.':'You rewrote '+n+' paragraphs a suggestion had written.';
 /** The machine's words with what he took out struck through. With little in common, all of it is. */
 function struck(before,after,compare,esc){
  const d=compare?.(before,after),cut=d?.close?d.cut:[[0,before.length]];let out='',at=0;
  for(const [a,b] of cut){out+=esc(before.slice(at,a))+'<del>'+esc(before.slice(a,b))+'</del>';at=b;}return out+esc(before.slice(at));
 }
 const pure={key,finished,count,struck};

 /** deps: v2, page, signal, id, standing(), scope() ({bindingId,parentStudyId} or null), changed(), closed(). */
 function create(deps){
  const {v2,page,signal}=deps,esc=v2.ui.esc,coss=o=>{try{return root.coss.button(o);}catch{return '';}},SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
  let items=[],L=null,run=0;const settled=new Map(),busy=new Set();
  async function load(){
   const scope=deps.scope(),mine=++run;if(!v2.isHuman()||!scope||!finished(deps.standing())){if(items.length){items=[];deps.changed();}return;}
   try{const r=await v2.call('voice-corrections.rewrites.get',scope);if(mine!==run||signal.aborted)return;items=r.items||[];deps.changed();draw();}catch{/* what was there stays until it can be read again */}
  }
  const say=text=>{const n=L?.el.querySelector('[data-sl-say]');if(n)n.textContent=text;};
  function row(item){
   const k=key(item),done=settled.get(k),off=busy.has(k)?' disabled':'';
   return `<li data-sl="${esc(k)}"><div class="sl-pair"><div><h2>The suggestion</h2><p class="sl-was">${struck(item.before,item.after,root.ArWriteAsk?.compare,esc)}</p></div><div><h2>Your words</h2><p class="sl-his">${esc(item.after)}</p></div></div>
    <div class="sl-acts">${done?`<span>${done==='keep'?'Kept as a lesson.':'Left.'}</span><button type="button" class="${QUIET}" data-sl-do="undo"${off}>Undo</button>`:`<button type="button" class="${SEC}" data-sl-do="keep"${off}>Keep as a lesson</button><button type="button" class="${QUIET}" data-sl-do="leave"${off}>Leave</button>`}</div></li>`;
  }
  function draw(focus){
   if(!L)return;const box=L.el.querySelector('[data-sl-in]');
   // What he settled while this page is open keeps its place, so the next one never jumps under his hand.
   for(const item of items)if(!L.shown.some(x=>key(x)===key(item)))L.shown.push(item);
   const html=L.shown.map(row).join('');if(L.drawn===html)return;L.drawn=html;const at=document.activeElement?.closest?.('[data-sl]')?.dataset.sl;box.innerHTML=html;
   if(focus||at)[...box.children].find(x=>x.dataset.sl===(focus||at))?.querySelector('button')?.focus({preventScroll:true});
  }
  async function settle(k,decision){
   const item=L?.shown.find(x=>key(x)===k),scope=deps.scope();if(!item||!scope||busy.has(k))return;busy.add(k);say('');draw();
   try{await v2.call('voice-corrections.rewrites.post',{...scope,requestId:item.requestId,paragraphId:item.paragraphId,after:item.after,title:deps.standing()?.title||undefined,decision});if(decision==='undo')settled.delete(k);else settled.set(k,decision);}
   catch(error){const moved=error?.status===409;if(moved&&L)L.shown=L.shown.filter(x=>key(x)!==k);say(moved?'Those words changed since. They are read again here.':error?.message||'That could not be kept. Nothing was changed.');}
   finally{busy.delete(k);draw(k);await load();}
  }
  function close(){const l=L;if(!l)return;L=null;settled.clear();l.el.remove();document.documentElement.style.overflow='';root.scrollTo?.(0,l.y);deps.changed();deps.closed();}
  function open(){
   if(L)close();const el=document.createElement('section');el.className='subj-tr subj-sl';el.setAttribute('aria-labelledby','subj-sl-title');el.tabIndex=-1;
   el.innerHTML=`<div class="subj-tr-in"><button type="button" class="${QUIET} subj-tr-back" data-sl-do="close">${v2.ui.icon('back')}<span>Back to ${esc(deps.standing()?.title||'the subject')}</span></button><h1 id="subj-sl-title" tabindex="-1">What you changed</h1><p class="subj-tr-sub">Keep the ones that sound like you.</p><p class="subj-kl-say" role="status" data-sl-say></p><ul class="sl-list" data-sl-in></ul></div>`;
   L={el,y:root.scrollY||0,shown:[],drawn:null};page.append(el);document.documentElement.style.overflow='hidden';draw();el.querySelector('h1').focus({preventScroll:true});
   el.addEventListener('click',e=>{const b=e.target.closest('[data-sl-do]');if(!b)return;e.stopPropagation();if(b.dataset.slDo==='close')close();else void settle(b.closest('[data-sl]').dataset.sl,b.dataset.slDo);});
   el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}});
  }
  signal.addEventListener('abort',()=>{if(L){L.el.remove();L=null;document.documentElement.style.overflow='';}});
  return {open,load,card:()=>items.length?{title:'What you changed',say:count(items.length)}:null};
 }
 const api=Object.freeze({create,...pure});root.ArSubjectLessons=api;
})(typeof window!=='undefined'?window:globalThis);
