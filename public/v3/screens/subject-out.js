/* Saying that a piece is out: the page over the subject where he looks at it as a reader will, finds the finished file, and says
   where it went and on which day; and the card that stands at the end of the subject's page once he has. The app posts and
   publishes nothing: pressing keeps a record, which he can take back (runtime/services/subject-out.mjs). A Magazine story is not
   said here; the Magazine keeps its own record. Two halves, as in the files beside this one; the pure half also runs under
   node --test (tests/v3-subject-out.test.mjs). */
(function(root){
 'use strict';
 const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
 /** A day in words: "15 December", with the year when it is another one. */
 function dayWords(on,now=new Date()){const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(on||'');return m?Number(m[3])+' '+MONTHS[Number(m[2])-1]+(Number(m[1])===now.getFullYear()?'':' '+m[1]):'';}
 /** Today on this Mac, for the day field. */
 const today=(now=new Date())=>now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
 /** A web address as it is read: without its scheme, or a closing slash. */
 const short=where=>String(where||'').replace(/^https?:\/\/(www\.)?/i,'').replace(/\/$/,'');
 /** The cards: one for each form that is out, or the one line the Magazine's own record allows. */
 function cards(standing,now=new Date()){
  if(standing?.facts?.magazine)return standing.published===true?[{title:'Published',say:'The Magazine has it as published.'}]:[];
  const out=(standing?.forms||[]).filter(f=>f.out);
  return out.map(f=>({key:f.key,title:'Published '+dayWords(f.out.on,now),form:(standing.forms.length>1?f.name+'. ':''),where:f.out.where,url:f.out.url||null}));
 }
 const low=s=>s.charAt(0).toLowerCase()+s.slice(1);
 /** What is still open before it goes out, said as it is: nothing here stops him. */
 function before(steps){
  const names=(steps||[]).filter(s=>['words','check','slides','posttext','yes'].includes(s.id)&&s.state!=='done').map(s=>s.id==='check'?'the check':low(s.name));
  return names.length?'Not done yet: '+(names.length<2?names[0]:names.slice(0,-1).join(', ')+' and '+names.at(-1))+'.':'';
 }
 const pure={dayWords,today,short,cards,before};

 /** deps: v2, page, signal, id, standing(), form() and steps() (the form on the page), links(form) ([{label,href}], its ways to be
     looked at and saved), refresh(), closed(). */
 function create(deps){
  const {v2,page,signal,id}=deps,esc=v2.ui.esc;
  const coss=o=>{try{return root.coss.button(o);}catch{return '';}},PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
  let L=null,busy=false;
  const say=(text,bad=false)=>{const n=L?.el.querySelector('[data-so-say]');if(n){n.textContent=text;n.classList.toggle('bad',bad);}};
  const place=(where,url)=>url?`<a class="subj-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(short(where))}</a>`:esc(where);
  function draw(){
   if(!L)return;const s=deps.standing(),form=(s?.forms||[]).find(f=>f.key===L.key);if(!form){close();return;}
   const human=v2.isHuman(),out=form.out,links=deps.links(form),open=before(form.steps),box=L.el.querySelector('[data-so-in]'),key=JSON.stringify([out,links,open,human]);if(L.drawn===key)return;
   const held=box.contains(document.activeElement),typed=box.querySelector('#subj-so-where')?.value,day=box.querySelector('#subj-so-on')?.value;L.drawn=key;
   box.innerHTML=`<p class="subj-tr-sub">${esc(form.name+(form.to?', for '+form.to:'')+'.')}${!out&&open?' '+esc(open):''}</p>
     ${links.length?`<p class="so-links">${links.map(l=>`<a class="subj-link" href="${esc(l.href)}">${esc(l.label)}</a>`).join('')}</p>`:''}
     ${out?`<p class="so-at">Published ${esc(dayWords(out.on))}<span>${place(out.where,out.url)}</span></p>${human?`<button type="button" class="${SEC}" data-so="back">Take it back</button>`:''}`
      :human?`<form class="so-form" data-so-form><label for="subj-so-where">Where it went</label><input id="subj-so-where" type="text" maxlength="500" autocomplete="off" spellcheck="false" aria-describedby="subj-so-hint"><p id="subj-so-hint">Its web address, or a few words.</p><label for="subj-so-on">The day</label><input id="subj-so-on" type="date" max="${today()}" value="${today()}"><div class="so-go"><button type="submit" class="${PRI}">It is out</button><span>This keeps a record. Nothing is sent.</span></div></form>`:'<p class="so-links">Not out yet.</p>'}`;
   const w=box.querySelector('#subj-so-where');if(w){w.value=typed??L.last?.where??'';if(day||L.last?.on)box.querySelector('#subj-so-on').value=day||L.last.on;}
   if(held)(w||box.querySelector('[data-so]')||L.el.querySelector('h1')).focus({preventScroll:true});
  }
  async function send(name,input){
   if(busy)return false;busy=true;say('');
   try{const now=await v2.call('subject-out',{parentStudyId:id});await v2.call('subject-out.'+name,{parentStudyId:id,expectedRevision:now.revision,...(typeof input==='function'?input(now):input)});await deps.refresh();return true;}
   catch(e){say(e?.message||'That could not be kept.',true);return false;}finally{busy=false;draw();}
  }
  function close(){const l=L;if(!l)return;L=null;l.el.remove();document.documentElement.style.overflow='';root.scrollTo?.(0,l.y);deps.closed();}
  /** Open the page for one form, or the one on the page. */
  function show(key=deps.form()?.key){
   if(!key)return;if(L)close();const el=document.createElement('section');el.className='subj-tr subj-so';el.setAttribute('aria-labelledby','subj-so-title');el.tabIndex=-1;
   el.innerHTML=`<div class="subj-tr-in"><button type="button" class="${QUIET} subj-tr-back" data-so="close">${v2.ui.icon('back')}<span>Back to ${esc(deps.standing()?.title||'the subject')}</span></button><h1 id="subj-so-title" tabindex="-1">Out in the world</h1><div data-so-in></div><p class="subj-kl-say" role="status" data-so-say></p></div>`;
   L={el,key,y:root.scrollY||0,last:null};page.append(el);document.documentElement.style.overflow='hidden';draw();el.querySelector('h1').focus({preventScroll:true});
   el.addEventListener('click',e=>{const b=e.target.closest('[data-so]');if(!b)return;e.stopPropagation();if(b.dataset.so==='close')close();
    else if(b.dataset.so==='back')void send('take-back',now=>{const x=now.said.find(s=>s.form===key)||now.said.find(s=>s.form.startsWith('draft:'));if(L)L.last={where:x?.where,on:x?.on};return {id:x?.id};});});
   el.addEventListener('submit',async e=>{e.preventDefault();const where=el.querySelector('#subj-so-where'),on=el.querySelector('#subj-so-on');
    if(!where.value.trim()){say('Say where it went first.',true);where.focus();return;}if(!on.value){say('Say the day it went out.',true);on.focus();return;}
    if(await send('say',{form:key,where:where.value.trim(),on:on.value})&&L)close();});
   el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}});
  }
  signal.addEventListener('abort',()=>{if(L){L.el.remove();L=null;document.documentElement.style.overflow='';}});
  return {open:show,repaint:draw,place,cards:()=>cards(deps.standing())};
 }
 const api=Object.freeze({create,...pure});
 root.ArSubjectOut=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
