/* Version three: Needs you, in the approved look (design/2026-11-write/NOTES.md, third pass). These are the only things
   in the app that only Adrian can do, so each one is a piece of paper of its own: the question as the title, one quiet
   line (its subject as a link, who asked and when), then its answers as ordinary buttons under a hairline, with
   "Answer later" as the quiet one. A task that is not a yes or no has one main button that takes him there.
   The same paper item is drawn on Home (screens/home.js) through v2.shared.needs, so both answer with one call,
   needs-you.answer, and both stay off for an assistant in the same way.
   Every class here starts with n3-, and every rule in needs-you.css starts with .v3-ny. */
(function(v2){
 'use strict';

 // coss ui's button look (window.coss, from /ui/kit/coss-classes.js): primary for the one main action, outline for the
 // ordinary ones, ghost for the quiet one. If the script did not load, the classes are empty and needs-you.css draws them.
 const coss=o=>{try{return window.coss.button(o);}catch{return '';}};
 const CP=coss({variant:'default'}),CB=coss({variant:'outline'}),CQ=coss({variant:'ghost',size:'sm'});
 if(!v2)return;
 const {esc,icon}=v2.ui;
 const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const quiet=p=>p.then(v=>v,()=>null);
 const REASON='Only Adrian answers these.';

 const isRecordingAsk=ask=>['recording-words','recording-check'].includes(ask.scope?.kind);
 /** Where an ask sends him: the recording's own review pages, or the link it was raised with. Only addresses inside the app. */
 function askLinks(ask){
  const recording=isRecordingAsk(ask);
  const links=recording?[
   {href:ask.recording?.wordsHref||ask.wordsHref,label:'Check words'},
   {href:ask.recording?.transcriptHref||ask.transcriptHref,label:'Check passages'},
  ].filter(link=>link.href):[];
  if(!links.length&&ask.link)links.push({href:ask.link.href,label:recording?'Go through them':ask.link.label||'Open'});
  return links.map(link=>({
   ...link,href:typeof link.href==='string'&&link.href.startsWith('#')?'/document-study/index.html'+link.href:link.href,
  })).filter(link=>typeof link.href==='string'&&/^\/(?![/\\])/.test(link.href));
 }
 /** A task is an ask that is not a yes or no: it has somewhere to go, and nothing to choose but "Done". */
 const isTask=(ask,links=askLinks(ask))=>links.length>0&&(isRecordingAsk(ask)||(ask.choices||[]).every(choice=>choice==='Done'));
 function carryingOn(leases){
  const working=new Map();
  for(const l of leases||[])if(String(l.actor||'').startsWith('agent:')&&Date.parse(l.expiresAt||0)>Date.now()){
   const name=v2.actorName(l.actor);working.set(name,(working.get(name)||0)+1);
  }
  return [...working].map(([name,count])=>`${name} is carrying on with ${plural(count,'thing')} by itself.`).join(' ');
 }
 const sameDay=(a,b)=>a.toDateString()===b.toDateString();
 function dayOf(iso,now=Date.now()){
  const t=Date.parse(iso||'');if(!Number.isFinite(t))return '';
  const d=new Date(t),today=new Date(now),yesterday=new Date(now);yesterday.setDate(yesterday.getDate()-1);
  if(sameDay(d,today))return 'today';
  if(sameDay(d,yesterday))return 'yesterday';
  return 'on '+d.toLocaleDateString('en-GB',{day:'numeric',month:'short',...(d.getFullYear()!==today.getFullYear()?{year:'numeric'}:{})});
 }
 function dueAt(iso){const t=Date.parse(iso||'');if(!Number.isFinite(t))return 'soon';const clock=new Date(t).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}),day=dayOf(iso);return day==='today'?'at '+clock:day+' at '+clock;}
 /** "this morning", "yesterday", "on 3 Dec": when it was asked, in the words he would use. */
 function askedWhen(iso,now=Date.now()){
  const day=dayOf(iso,now);if(day!=='today')return day;
  const hour=new Date(Date.parse(iso)).getHours();
  return hour<12?'this morning':hour<18?'this afternoon':'this evening';
 }
 /** The title of the paper and, for a task that says more than one sentence, the rest as a plain line under it.
     A question is never cut: "The Article says twelve rings. Is it twelve or thirteen?" stays whole. */
 function wording(ask,task){
  const question=String(ask.question||'').trim();
  if(!task)return {title:question,says:''};
  const cut=question.search(/[.?!]\s+(?=[A-Z0-9“"'])/);
  if(cut<0)return {title:question,says:''};
  return {title:question.slice(0,cut+1).replace(/\.$/,''),says:question.slice(cut+1).trim()};
 }
 const subjectOf=ask=>ask.scope?.kind==='project'&&typeof ask.scope.id==='string'?ask.scope.id:'';

 /** One ask as a piece of paper.
     o.human: answers are his; an assistant sees every button off, with the reason as its title.
     o.done: what was answered (here, or by default). o.changing: he asked to change it. o.saving: an answer is on its way.
     o.now: the first one waiting, with the accent border. o.home: the short form Home shows (no "who asked", no "Answer later").
     o.subject: the title of its subject when it is known to be one, so the quiet line can link to it. */
 function paper(a,o={}){
  const off=o.human?(o.saving?' disabled':''):` disabled title="${REASON}"`;
  const links=askLinks(a),task=isTask(a,links),{title,says}=wording(a,task),h=o.home?'h3':'h2';
  const sid=subjectOf(a),about=String(a.about||'').trim()||o.subject||'';
  const where=!about?'':o.subject?`<a class="n3-link" href="${esc(v2.href('subject/:id',{id:sid}))}">${esc(about)}</a>`:esc(about);
  const who=o.home||!a.raisedBy?'':esc(`${v2.actorName(a.raisedBy)} asked ${askedWhen(a.raisedAt)}`.trim());
  const line=[where,who].filter(Boolean).join(' · ');
  const head=`<${h} class="n3-title">${esc(title)}</${h}>${line?`<p class="n3-quiet">${line}</p>`:''}`;
  if(o.done&&!o.changing){
   return `<section class="n3-ask n3-done" data-ask="${esc(a.id)}" tabindex="-1"><div class="n3-q"><p class="n3-quiet n3-state">${icon('check')}${o.done.auto?'Applied by default':'Answered'}</p>${head}<p class="n3-said">${esc(o.done.choice||o.done.text||'')}</p></div><div class="n3-a"><button type="button" class="${CB} n3-btn" data-ask-change="${esc(a.id)}"${off}>Change it</button></div></section>`;
  }
  const current=o.done?.choice;
  const choices=isRecordingAsk(a)?'':(a.choices||[]).map(c=>`<button type="button" class="${CB} n3-btn" data-ask-id="${esc(a.id)}" data-ask-choice="${esc(c)}"${current===c?' aria-pressed="true"':''}${off}>${esc(task&&c==='Done'?'I have done it':c)}${a.default===c&&!current?'<small>default</small>':''}</button>`).join('');
  // A task's "Done" is said as what it means, "I have done it", beside the main button that takes him there.
  // A task has one main button, the place it is done; a question that also has somewhere to look keeps that as an ordinary one.
  const go=links.map(({href,label},i)=>task&&i===0?`<a class="${CP} n3-pri" href="${esc(href)}">${esc(label)}</a>`:`<a class="${CB} n3-btn" href="${esc(href)}">${esc(label)}${icon('right')}</a>`).join('');
  const due=a.band==='steer'&&a.applyAt&&a.status==='open'?`<p class="n3-quiet n3-due">Takes its default ${esc(dueAt(a.applyAt))} unless you choose.</p>`:'';
  const later=o.home||a.status!=='open'||o.changing?'':`<span class="n3-grow"></span><button type="button" class="${CQ} n3-ghost" data-ask-later="${esc(a.id)}"${off}>Answer later</button>`;
  const acts=task?go+choices:choices+go;
  return `<section class="n3-ask${o.now?' n3-now':''}" data-ask="${esc(a.id)}" tabindex="-1"><div class="n3-q">${head}${says?`<p class="n3-says">${esc(says)}</p>`:''}${due}</div>${acts||later?`<div class="n3-a">${acts}${later}</div>`:''}</section>`;
 }

 /** The asks in one place (the Needs you page, or Home's first three), with their answering.
     slot: the element they are drawn in. signal: the screen's own, so nothing is drawn after it has gone.
     home: the short form. limit: how many are drawn. focusFallback: where focus goes when its control is gone.
     after: called after each paint, so the screen can say how many wait. */
 function askList(slot,{signal,home=false,limit=Infinity,focusFallback=()=>null,after=()=>{}}={}){
  const answeredHere=new Map(),changing=new Set(),saving=new Set(),later=new Set(),order=[],book=new Map();
  let subjects=new Map();
  const gone=()=>!!signal?.aborted;
  /** The asks waiting, in the order they first appeared. One answered here keeps its place; one that is gone from the
      list because something else settled it drops out. */
  function sync(needs){
   const fresh=new Map((needs?.asks||[]).filter(a=>a.status==='open'||a.status==='defaulted').map(a=>[a.id,a]));
   for(const [id,a] of fresh){book.set(id,a);if(!order.includes(id))order.push(id);}
   for(let i=order.length-1;i>=0;i--){const id=order[i];if(!fresh.has(id)&&!answeredHere.has(id)&&!changing.has(id)&&!saving.has(id)){order.splice(i,1);book.delete(id);later.delete(id);}}
  }
  const doneOf=a=>answeredHere.get(a.id)||(a.status==='defaulted'?{choice:a.resolution?.choice||a.default,auto:true}:null);
  const all=()=>order.map(id=>book.get(id)).filter(Boolean);
  // limit counts only the asks still to answer: one he has just answered here keeps its place with "Change it", and the
  // next one comes up under it, so Home can show one question at a time.
  const shown=()=>{let n=0;return all().filter(a=>!later.has(a.id)&&((answeredHere.has(a.id)&&!changing.has(a.id))||n++<limit));};
  /** Still his to answer: open, not answered here, not put off. */
  const waiting=()=>all().filter(a=>a.status==='open'&&!answeredHere.has(a.id)&&!later.has(a.id));
  const steering=()=>all().filter(a=>a.status==='open'&&a.band==='steer'&&a.default&&!answeredHere.has(a.id)).length;
  const find=id=>[...slot.querySelectorAll('[data-ask]')].find(item=>item.dataset.ask===id);
  function paint(){
   if(gone())return;
   const human=v2.isHuman(),list=shown(),first=list.find(a=>a.status==='open'&&!answeredHere.has(a.id))?.id;
   const active=slot.ownerDocument.activeElement,focused=slot.contains(active)?active:null;
   const was=focused?{id:focused.closest('[data-ask]')?.dataset.ask,choice:focused.dataset.askChoice,change:focused.dataset.askChange,later:focused.dataset.askLater,href:focused.getAttribute('href'),item:focused.matches('[data-ask]'),show:focused.hasAttribute('data-ask-show')}:null;
   const put=later.size&&!home?`<p class="n3-quiet n3-later">${plural(later.size,'question')} put off for now. <button type="button" class="${CQ} n3-ghost" data-ask-show>${later.size===1?'Show it':'Show them'}</button></p>`:'';
   slot.innerHTML=(list.length?`<div class="n3-list${home?' n3-three':''}">${list.map(a=>paper(a,{human,home,done:doneOf(a),changing:changing.has(a.id),saving:saving.has(a.id),now:!home&&a.id===first,subject:subjects.get(subjectOf(a))||''})).join('')}</div>`:'')+put;
   after();
   if(!was||focused.isConnected)return;
   const next=[...slot.querySelectorAll('[data-ask] button:not(:disabled),[data-ask] a')].find(b=>
    b.closest('[data-ask]').dataset.ask===was.id&&b.dataset.askChoice===was.choice&&b.dataset.askChange===was.change&&
    b.dataset.askLater===was.later&&b.getAttribute('href')===was.href);
   (next||(was.item?find(was.id):null)||(was.show?slot.querySelector('[data-ask-show]'):null)||focusFallback())?.focus({preventScroll:true});
  }
  async function answer(id,choice){
   if(!v2.isHuman()||!book.has(id)||saving.has(id))return;
   saving.add(id);
   const mine=()=>[...slot.querySelectorAll('[data-ask] button')].filter(b=>b.closest('[data-ask]').dataset.ask===id);
   for(const b of mine())b.disabled=true;
   try{
    const saved=await v2.call('needs-you.answer',{id,choice});
    answeredHere.set(id,{choice:saved?.resolution?.choice||choice});changing.delete(id);
    if(gone())return;
    if(saved?.id===id)book.set(id,saved);saving.delete(id);paint();
    [...slot.querySelectorAll('[data-ask-change]')].find(b=>b.dataset.askChange===id)?.focus({preventScroll:true});
    v2.needs.refresh();
   }catch(error){if(!gone())v2.ui.say(error.message,{tone:'bad'});}
   finally{saving.delete(id);if(!gone())for(const b of mine())b.disabled=false;}
  }
  /** "Answer later" only closes it for now, on this page: nothing is sent, nothing is answered, and it is back when the
      page is opened again or he asks to see it. */
  function putOff(id){
   if(!v2.isHuman()||!book.has(id))return;
   const items=[...slot.querySelectorAll('[data-ask]')],at=items.findIndex(item=>item.dataset.ask===id);
   later.add(id);paint();
   const left=[...slot.querySelectorAll('[data-ask]')];
   (left[Math.min(Math.max(at,0),left.length-1)]||slot.querySelector('[data-ask-show]')||focusFallback())?.focus({preventScroll:true});
  }
  slot.addEventListener('click',e=>{
   const t=e.target.closest?.('button');
   if(!t||t.disabled||!slot.contains(t))return;
   if(t.dataset.askChoice)return void answer(t.dataset.askId,t.dataset.askChoice);
   if(t.dataset.askLater)return putOff(t.dataset.askLater);
   if(t.hasAttribute('data-ask-show')){const first=[...later][0];later.clear();paint();return void find(first)?.focus({preventScroll:true});}
   if(t.dataset.askChange&&v2.isHuman()){
    const id=t.dataset.askChange;changing.add(id);paint();
    [...slot.querySelectorAll('[data-ask-choice]')].find(b=>b.dataset.askId===id)?.focus();
   }
  });
  return {sync,paint,find,shown,waiting,steering,
   count:()=>all().length,putOff:()=>later.size,
   /** The subjects that are known to exist (id to title), so an ask about one links to it. */
   subjects(map){subjects=map instanceof Map?map:new Map();}};
 }
 /** "4 questions only you can answer", in the words for whoever is looking. */
 const onlyYou=n=>n?`${plural(n,'question')} only ${v2.isHuman()?'you':'Adrian'} can answer`:'';

 const sharedApi=Object.freeze({isRecordingAsk,askLinks,isTask,carryingOn,askList,onlyYou,REASON});
 try{let shared=v2.shared;if(!shared){try{v2.shared={};}catch{}shared=v2.shared;}if(shared&&typeof shared==='object')shared.needs=sharedApi;}catch{}

 /* ======================= the screen ======================= */
 v2.screen({id:'needs',title:'Needs you',route:'needs-you',
  render:()=>`<div class="v2-page v3-ny n3-page" data-needs-page>
 <a class="${CQ} n3-ghost n3-back" href="${esc(v2.href('desk'))}">${icon('back')}Desk</a>
 <div class="n3-head"><i class="n3-dot" data-needs-dot aria-hidden="true" hidden></i><h1 class="n3-title" tabindex="-1">Needs you</h1><span class="n3-quiet" data-needs-count></span></div>
 <div data-needs-fail hidden></div>
 <div data-needs-list><p class="n3-quiet" role="status">Reading what needs you…</p></div>
 <div class="n3-foot" data-needs-foot></div>
</div>`,
  async mount(el,ctx){
   const root=el.querySelector('[data-needs-page]'),slot=root.querySelector('[data-needs-list]'),fail=root.querySelector('[data-needs-fail]'),foot=root.querySelector('[data-needs-foot]');
   let leases=[],failed=false,loading=false,again=false,read=false;
   let requestedAsk=ctx.query.ask;
   const list=askList(slot,{signal:ctx.signal,focusFallback:()=>root.querySelector('h1'),after:around});
   /** What stands around the papers: how many wait, the empty page, and the quiet lines under them. */
   function around(){
    const human=v2.isHuman(),n=list.waiting().length,any=list.count()>0,steer=list.steering();
    root.querySelector('[data-needs-count]').textContent=onlyYou(n);
    root.querySelector('[data-needs-dot]').hidden=!n;
    fail.hidden=!failed;
    fail.innerHTML=failed?`<div class="n3-empty"><p role="status">The list could not be read.</p><button type="button" class="${CB} n3-btn" data-ask-retry>Try again</button></div>`:'';
    if(!any&&!failed&&read)slot.innerHTML=`<div class="n3-empty"><p>Nothing needs you.</p><a class="${CB} n3-btn" href="${esc(v2.href('desk'))}">Back to the Desk</a></div>`;
    const carrying=[carryingOn(leases),steer?`${plural(steer,'question')} will take ${steer===1?'its':'their'} default unless you choose.`:''].filter(Boolean).join(' ');
    // Nothing changes until he answers, unless one of them has a default with a time on it: then the line above says so.
    const yours=!any?'':human?`<p class="n3-quiet">Only you answer these.${steer?'':' Nothing changes until you do.'}</p>`:`<p class="n3-quiet n3-reason">${REASON}</p>`;
    foot.innerHTML=(carrying?`<p class="n3-quiet">${esc(carrying)}</p>`:'')+yours;
   }
   async function load(){
    if(loading){again=true;return;}
    loading=true;
    try{
     const [needs,work]=await Promise.all([v2.call('needs-you',{status:'pending'}),quiet(v2.call('leases',{}))]);
     if(ctx.signal.aborted)return;
     list.sync(needs);leases=work?.leases||[];failed=false;read=true;
    }catch{failed=true;}
    finally{loading=false;}
    if(ctx.signal.aborted)return;
    list.paint();
    if(requestedAsk&&!failed){
     const item=list.find(requestedAsk);
     requestedAsk=null;
     if(item&&(document.activeElement===el||document.activeElement===document.body)){
      item.focus({preventScroll:true});
      item.scrollIntoView?.({block:'nearest'});
     }
    }
    if(again){again=false;await load();}
   }
   /** Which asks are about a subject that exists, so their quiet line can link to it. One quiet read; without it the
       line is plain text. */
   async function readSubjects(){
    const standing=await quiet(v2.call('subjects.standing',{}));
    if(ctx.signal.aborted||!standing)return;
    list.subjects(new Map((standing.subjects||[]).filter(s=>s&&typeof s.id==='string'&&s.id).map(s=>[s.id,String(s.title||'').trim()||'Untitled subject'])));
    if(read)list.paint();
   }
   root.addEventListener('click',e=>{
    const t=e.target.closest?.('button');
    if(t&&!t.disabled&&t.hasAttribute('data-ask-retry')){t.disabled=true;void load();}
   });
   ctx.on({kinds:['needs-you*','lease*']},e=>{if(!e?.reset)void load();});
   ctx.on({},e=>{if(e?.reset&&!loading)void load();});
   ctx.setAdvanced({section:'home'});
   await load();
   void readSubjects();
  }
 });
})(window.v2);
