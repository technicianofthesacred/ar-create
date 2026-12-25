/* Version three: one idea on its own page. What it is, and the moments he put in it from any recording, in his order: hear
   one, hear them all in a row, move them, take one out. Its name, angle, photos and stage are changed in its panel on the
   board (ideas.js). The drawing he approved also has talking, writing and things found for it here; those come later. */
(function(v2){
 'use strict';
 const M=v2.shared.moments,{esc,icon,say,undo}=v2.ui;
 const STAGE={idea:'Idea',drafting:'Drafting',made:'Made',posted:'Posted'};
 v2.screen({id:'idea',title:'Idea',route:'idea/:id',
  render:()=>'<div class="v3-moments m3-page" data-m3-page><p class="m3-quiet" role="status">Opening the idea…</p></div>',
  mount(el,ctx){const s=screen(el.querySelector('[data-m3-page]'),ctx);ctx.leaveIdea=s.leave;return s.ready;},unmount(el,ctx){ctx.leaveIdea?.();}});

 function screen(el,ctx){
  const id=ctx.params.id,S={gone:false,idea:null,moments:[],silent:new Set()};let off=null,chain=Promise.resolve();
  const $=q=>el.querySelector(q);
  const player=M.player({changed:tone,missing:p=>{S.silent.add(p.jobId);say('The sound of “'+(S.moments.find(m=>m.id===p.key)?.recording||'that recording')+'” is not here, only its words.',{tone:'warn'});paint();}});
  const piece=m=>({key:m.id,jobId:m.jobId,start:m.start,end:m.end,exact:m.exact});
  const row=m=>`<li class="m3-card" data-m3-row="${esc(m.id)}"><span class="m3-grip" aria-hidden="true">${icon('grip')}</span><div><p>${esc(m.words)}</p>${m.note?`<small class="m3-note">${esc(m.note)}</small>`:''}<div class="m3-under"><button type="button" class="ar-icon m3-play" data-m3-play="${esc(m.id)}" data-name="Play this moment" aria-label="Play this moment"${S.silent.has(m.jobId)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span><span class="m3-long">${M.long(m.seconds)}</span><a href="${esc(v2.href('recordings/:id',{id:m.jobId},{moment:m.id}))}">${esc([m.recording,m.speaker].filter(Boolean).join(', '))}</a></div></div>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-out="${esc(m.id)}" aria-label="Take this moment out" title="Take this moment out">${icon('close')}</button>`:''}</li>`;
  function paint(){
   if(S.gone||!S.idea)return;const i=S.idea,n=S.moments.length,total=S.moments.reduce((t,m)=>t+m.seconds,0),can=S.moments.some(m=>!S.silent.has(m.jobId));
   const facts=[v2.shared.ideas.formsSay(i.forms),STAGE[i.stage],i.series?i.series.name+', part '+i.series.part:''].filter(Boolean);
   off?.();off=null;ctx.setTitle(i.name);
   el.innerHTML=`<a class="ar-quiet m3-back" href="#/">${icon('back')}Ideas</a><header class="m3-top">${i.photos[0]?`<img src="${esc(M.blob(i.photos[0]))}" alt="">`:''}<div><h1>${esc(i.name)}</h1>${i.note?`<p>${esc(i.note)}</p>`:''}<p class="m3-quiet">${facts.map(esc).join(' <i>|</i> ')}</p><a class="ar-secondary" href="${esc(v2.href('',{},{idea:id}))}">Change its details</a></div></header>
 <div class="m3-order"><h2>In your order</h2>${n?`<span class="m3-quiet">${M.count(n,'moment')}, ${M.long(total)}</span>`:''}<span class="m3-grow"></span>${n?`<button type="button" class="ar-secondary m3-all" data-m3-all${can?'':' disabled'}>${M.PLAY}<span>Play in this order</span></button>`:''}<a class="${n?'ar-secondary':'ar-primary'}" href="${esc(v2.href('recordings'))}">Add from a recording</a></div>
 ${n?`<ol class="m3-cards" data-m3-cards>${S.moments.map(row).join('')}</ol>`:'<p class="m3-quiet m3-empty">Nothing here yet. Open a recording, select the words that belong to this idea, and add them.</p>'}`;
   if(n>1&&v2.isHuman())off=v2.ui.reorder($('[data-m3-cards]'),{item:'li',label:li=>'“'+li.querySelector('p').textContent.slice(0,40)+'”',onMove:move});
   tone(player.state());
  }
  function tone(s){
   if(S.gone)return;
   for(const n of el.querySelectorAll('[data-m3-row]')){const on=s.playing&&n.dataset.m3Row===s.key,b=n.querySelector('[data-m3-play]');n.classList.toggle('on',on);n.style.setProperty('--done',on?s.done:0);if(b.classList.contains('on')!==on){b.classList.toggle('on',on);b.setAttribute('aria-label',on?'Stop':b.dataset.name);}}
   const all=$('[data-m3-all]');if(all){const on=s.playing&&s.row;if(all.classList.contains('on')!==on){all.classList.toggle('on',on);all.querySelector('span').textContent=on?'Stop':'Play in this order';}}
  }
  /** One change at a time; only this idea's moments are read back. */
  const change=run=>{const next=chain.then(run);chain=next.catch(()=>{});return next;};
  async function load(){
   try{const [board,r]=await Promise.all([v2.call('ideas'),v2.call('moments',{ideaId:id})]);if(S.gone)return;S.idea=board.ideas.find(i=>i.id===id)||null;S.moments=r.moments;
    if(!S.idea){el.innerHTML=v2.ui.none({title:'This idea is not on the board',lines:['It may have been let go, or the link is old.'],actions:[{href:'#/',label:'Back to Ideas'}]});return;}paint();}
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
   if(d.m3Play)return b.classList.contains('on')?player.stop():player.toggle(piece(S.moments.find(m=>m.id===d.m3Play)));
   if(d.m3Out)return void takeOut(d.m3Out);
  });
  let later=0;const refresh=()=>{clearTimeout(later);later=setTimeout(()=>{void chain.then(()=>S.gone||el.querySelector('.v2-dragging')?null:load());},200);};
  ctx.on({kinds:['moments*','ideas*','research-topics*','transcript*']},refresh);ctx.on({},e=>{if(e?.reset)refresh();});
  return {ready:load(),leave(){S.gone=true;clearTimeout(later);off?.();player.close();}};
 }
})(window.v2);
