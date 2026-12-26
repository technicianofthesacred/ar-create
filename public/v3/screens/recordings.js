/* Version three: Recordings. Every recording he has beside the one he is reading. He reads it as it was said, hears any
   passage from its own place, selects the words that matter and puts them in any idea; what is marked stays marked in the
   text. "Recordings" and "Moments" are working names; he has not chosen them yet. Words are corrected on the transcript
   check, never here. The record is runtime/services/moments.mjs; what is shared with an idea's page is moments.js. */
(function(v2){
 'use strict';
 const M=v2.shared.moments,{esc,icon,say}=v2.ui,root=window,doc=document,T=()=>root.ArSubjectTranscript;
 const kept={jobs:null,find:'',counts:{}};
 const STATE={saved:'Not written out yet',queued:'Waiting to be written out',running:'Being written out',failed:'Could not be written out'};
 const readable=j=>j.state==='done'&&j.transcriptReady!==false;
 const day=iso=>{const d=new Date(iso);return iso&&!Number.isNaN(d.getTime())?d.toLocaleDateString('en-GB',{day:'numeric',month:'long',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):'';};
 const nameOf=j=>String(j.story||'').trim()||'Untitled recording';
 const hrefOf=(id,query=null)=>v2.href('recordings/:id',{id},query);

 const render=()=>`<div class="v3-moments m3-two" data-m3-recordings><aside class="m3-side" aria-label="Recordings"><header><h1>Recordings</h1><a class="ar-quiet" href="${v2.href('groups')}">Groups</a></header><input class="ar-field" type="search" data-m3-find autocomplete="off" maxlength="80" aria-label="Find a recording" placeholder="Find a recording"><div class="m3-jobs" data-m3-jobs></div></aside><section class="m3-read" data-m3-read></section></div>`;
 const mount=(el,ctx)=>{const s=screen(el.querySelector('[data-m3-recordings]'),ctx);ctx.leaveRecordings=s.leave;return s.ready;},unmount=(el,ctx)=>ctx.leaveRecordings?.();
 v2.screen({id:'recordings',title:'Recordings',route:'recordings',render,mount,unmount});
 v2.screen({id:'recording',title:'Recording',route:'recordings/:id',render,mount,unmount});

 function screen(el,ctx){
  const $=q=>el.querySelector(q),id=ctx.params.id||null,read=$('[data-m3-read]'),side=$('[data-m3-jobs]'),find=$('[data-m3-find]');
  const S={gone:false,view:null,list:[],moments:[],names:new Map(),tab:'words',heard:null,pick:null,problem:''};
  el.classList.toggle('open',!!id);find.value=kept.find;
  const job=()=>(kept.jobs||[]).find(j=>j.id===id);
  const player=M.player({changed:tone,missing:()=>say('The sound of this recording is not here, only its words.',{tone:'warn'})});

  // ---------- the list ----------
  function paintJobs(){
   if(!kept.jobs){side.innerHTML=S.problem?`<p class="m3-quiet" role="alert">${esc(S.problem)}</p>`:'<p class="m3-quiet">Reading your recordings…</p>';return;}
   const want=kept.find.trim().toLocaleLowerCase(),rows=kept.jobs.filter(j=>!want||nameOf(j).toLocaleLowerCase().includes(want));
   side.innerHTML=rows.map(j=>{
    const n=kept.counts[j.id]||0,sub=[readable(j)?T().voices(null,j.speakerCount).replace(/^./,c=>c.toUpperCase()):STATE[j.state]||'Not ready to read',n?M.count(n,'moment'):'',day(j.recordedAt||j.started)].filter(Boolean).join(', '),inside=`<span><b>${esc(nameOf(j))}</b><small>${esc(sub)}</small></span>${j.durationSeconds?`<time>${M.clock(j.durationSeconds)}</time>`:''}`;
    return readable(j)?`<a class="m3-job" href="${esc(hrefOf(j.id))}"${j.id===id?' aria-current="page"':''}>${inside}</a>`:`<div class="m3-job off">${inside}</div>`;}).join('')||`<p class="m3-quiet">${kept.jobs.length?'No recording has that name.':'Nothing recorded yet. Press Capture and speak.'}</p>`;
  }
  async function loadJobs(){
   try{const [r,m]=await Promise.all([v2.call('recordings'),v2.call('moments')]);
    kept.jobs=(r.jobs||[]).slice().sort((a,b)=>String(b.recordedAt||b.started||'').localeCompare(String(a.recordedAt||a.started||'')));kept.counts=m.recordings||{};S.problem='';}
   catch(error){S.problem=error?.message||'Your recordings could not be read.';}
   if(!S.gone){paintJobs();if(id)head();}
  }

  // ---------- the one he is reading ----------
  const frame=()=>{
   read.innerHTML=id?`<a class="ar-quiet m3-back" href="${esc(v2.href('recordings'))}">${icon('back')}Recordings</a><header class="m3-head"><h2 data-m3-title></h2><p class="m3-quiet" data-m3-facts></p></header>
 <div class="m3-tabs" role="group" aria-label="What is shown"><button type="button" class="ar-tab" data-m3-tab="words">Whole transcript</button><button type="button" class="ar-tab" data-m3-tab="moments">Moments<small data-m3-n></small></button></div>
 <p class="m3-quiet m3-how" data-m3-how></p><div data-m3-body><p class="m3-quiet" role="status">Reading it…</p></div><div class="m3-bar" data-m3-bar role="group" aria-label="The words you chose" hidden></div>`
   :'<p class="m3-quiet m3-none">Choose a recording to read and hear it.</p>';
  };
  function head(){
   const t=$('[data-m3-title]');if(!t)return;const j=job(),name=j?nameOf(j):S.moments[0]?.recording||'Recording';t.textContent=name;ctx.setTitle(name);
   $('[data-m3-facts]').textContent=[j?.durationSeconds?M.clock(j.durationSeconds):'',S.view?T().voices(S.view.speakers,j?.speakerCount).replace(/^./,c=>c.toUpperCase()):'',day(j?.recordedAt||j?.started),S.heard===false?'The sound is not here, only the words':''].filter(Boolean).join(', ');
   $('[data-m3-n]').textContent=S.moments.length||'';
   for(const b of el.querySelectorAll('[data-m3-tab]'))b.setAttribute('aria-pressed',String(b.dataset.m3Tab===S.tab));
   $('[data-m3-how]').textContent=S.view&&S.tab==='words'&&v2.isHuman()&&S.list.length?'Select any words to hear them or add them to an idea.':'';
  }
  const playButton=(key,name)=>`<button type="button" class="ar-icon m3-play" data-m3-play="${esc(key)}" data-name="${esc(name)}" aria-label="${esc(name)}">${M.PLAY}</button>`;
  function lineHtml(l){
   const words=M.lineWords(S.view.segments[l]);
   return M.runsOf(l,words.length,S.moments).map(r=>{const text=esc(words.slice(r.a,r.b).join(' ')),spot=`data-l="${l}" data-w="${r.a}"`;return r.ids.length?`<mark ${spot} data-m3-mark="${esc(r.ids.at(-1))}">${text}</mark>`:`<span ${spot}>${text}</span>`;}).join(' ');
  }
  function paintWords(){
   const out=new Set(S.view.leftOut||[]);S.list=T().passages(S.view).map(p=>({...p,indexes:p.indexes.filter(i=>!out.has(i)&&M.lineWords(S.view.segments[i]).length)})).filter(p=>p.indexes.length);
   $('[data-m3-body]').innerHTML=S.list.map((p,i)=>{const who=p.named?T().nameOf(S.view.speakers,p.speaker):'';
    return `<div class="m3-pass" data-i="${i}">${who?`<b class="m3-who">${esc(who)}</b>`:''}<div class="m3-at">${playButton('p'+i,'Play from '+M.clock(p.start))}<time>${M.clock(p.start)}</time></div><p data-m3-words>${p.indexes.map(lineHtml).join(' ')}</p>${v2.isHuman()?`<button type="button" class="ar-quiet m3-add" data-m3-whole="${i}" aria-label="Add the passage at ${M.clock(p.start)} to an idea">Add to…</button>`:''}</div>`;}).join('')||'<p class="m3-quiet">There are no words in this recording.</p>';
  }
  function paintMoments(){
   $('[data-m3-body]').innerHTML=S.moments.map(m=>`<div class="m3-moment" data-m3-row="${esc(m.id)}">${playButton(m.id,'Play this moment, '+M.long(m.seconds))}<div><p>${esc(m.words)}</p>${m.note?`<small class="m3-note">${esc(m.note)}</small>`:''}<div class="m3-under"><time>${M.clock(m.start)}</time><span class="m3-line"><i></i></span><span class="m3-long">${M.long(m.seconds)}</span>${m.ideas.filter(i=>S.names.has(i)).map(i=>`<a class="ar-chip" href="${esc(v2.href('idea/:id',{id:i}))}">${esc(S.names.get(i))}</a>`).join('')}${v2.isHuman()?`<button type="button" class="ar-secondary" data-m3-to="${esc(m.id)}">Add to…</button><button type="button" class="ar-icon m3-gone" data-m3-letgo="${esc(m.id)}" aria-label="Let this moment go" title="Let this moment go">${icon('close')}</button>`:''}</div></div></div>`).join('')||'<p class="m3-quiet">Nothing marked yet. In the whole transcript, select the words you want to keep.</p>';
  }
  function paint(){
   if(!S.view||S.gone)return;const held=doc.activeElement&&read.contains(doc.activeElement)?['data-m3-to','data-m3-whole','data-m3-play'].map(a=>doc.activeElement.hasAttribute(a)&&`[${a}="${doc.activeElement.getAttribute(a)}"]`).find(Boolean):null;
   S.tab==='words'?paintWords():paintMoments();el.classList.toggle('silent',S.heard===false);head();tone(player.state());if(held)$(held)?.focus({preventScroll:true});
  }
  /** What is being played, on whatever is drawn. */
  function tone(s){
   if(S.gone||!S.view)return;const passage=s.playing&&s.key?.[0]==='p'&&s.jobId===id?T().at(S.list,s.time):-1;
   for(const b of el.querySelectorAll('[data-m3-play]')){const on=s.playing&&(b.dataset.m3Play===s.key||b.dataset.m3Play==='p'+passage);if(b.classList.contains('on')===on)continue;b.classList.toggle('on',on);b.setAttribute('aria-label',on?'Stop':b.dataset.name);b.closest('.m3-pass,.m3-moment')?.classList.toggle('on',on);}
   for(const n of el.querySelectorAll('mark'))n.classList.toggle('on',s.playing&&n.dataset.m3Mark===s.key);
   for(const n of el.querySelectorAll('.m3-moment'))n.style.setProperty('--done',s.playing&&n.dataset.m3Row===s.key?s.done:0);
   const bar=$('[data-m3-hear]');if(bar)bar.classList.toggle('on',s.playing&&s.key==='chosen');
  }
  const take=answer=>{S.moments=answer.moments.filter(m=>m.jobId===id).sort((a,b)=>a.start-b.start||a.end-b.end);kept.counts=answer.recordings||kept.counts;if(S.gone)return;paintJobs();paint();};
  const takeAll=answer=>{take(answer);void names();};
  async function names(){try{const b=await v2.call('ideas');S.names=new Map(b.ideas.map(i=>[i.id,i.name]));if(!S.gone&&S.tab==='moments')paint();}catch{/* the chips wait for the next read */}}
  async function loadOne(){
   try{const [view,moments]=await Promise.all([v2.call('transcript-check.id',{id}),v2.call('moments',{jobId:id}),names()]);if(S.gone)return;S.view=view;S.moments=moments.moments;if(moments.recordings)kept.counts=moments.recordings;paint();arrive();}
   catch(error){if(S.gone)return;const b=$('[data-m3-body]');if(!S.view)b.innerHTML=`<p class="m3-quiet" role="alert">${esc(error?.status===404?'This recording could not be found.':error?.message||'This recording could not be read.')}</p>`;else say(error?.message||'This recording could not be read again.',{tone:'bad'});}
  }
  /** He came for one moment (?moment=): it is in the middle of the page and in sight. */
  function arrive(){const want=ctx.query.moment;if(!want||S.arrived)return;S.arrived=true;const n=$(`mark[data-m3-mark="${root.CSS?.escape?root.CSS.escape(want):want}"]`);n?.scrollIntoView?.({block:'center'});n?.classList.add('come');}

  // ---------- choosing words ----------
  /** The whole words inside his selection: the first and the last, as [line, word]. */
  function chosen(){
   const sel=doc.getSelection?.();if(!sel||sel.isCollapsed||!sel.rangeCount||S.tab!=='words')return null;const range=sel.getRangeAt(0),body=$('[data-m3-body]');if(!body||!range.intersectsNode(body))return null;
   let from=null,to=null;
   for(const n of body.querySelectorAll('[data-l]')){
    if(!range.intersectsNode(n))continue;const text=n.textContent,offset=(node,o)=>{const r=doc.createRange();r.selectNodeContents(n);r.setEnd(node,o);return r.toString().length;};
    const a=n.contains(range.startContainer)?offset(range.startContainer,range.startOffset):0,b=n.contains(range.endContainer)?offset(range.endContainer,range.endOffset):text.length;
    let c=0;text.split(' ').forEach((w,i)=>{const s=c,e=c+w.length;c=e+1;if(e>a&&s<b){const spot=[Number(n.dataset.l),Number(n.dataset.w)+i];from||=spot;to=spot;}});
   }
   return from&&to?{...M.stretch(S.view,from,to),jobId:id,rect:range.getBoundingClientRect()}:null;
  }
  function offer(){
   const bar=$('[data-m3-bar]');if(!bar)return;if(bar.contains(doc.activeElement))return;
   const c=v2.isHuman()?chosen():null;S.pick=c;if(!c){if(!bar.hidden){bar.hidden=true;if(player.state().key==='chosen')player.stop();}return;}
   bar.innerHTML=`${S.heard===false?'':`<button type="button" class="ar-quiet" data-m3-hear>${M.PLAY}${M.long(c.end-c.start)}</button>`}<button type="button" class="ar-primary" data-m3-chosen>Add to…</button>`;bar.hidden=false;
   const w=bar.offsetWidth,h=bar.offsetHeight,edge=read.getBoundingClientRect(),up=c.rect.top-h-8,top=up>60?up:Math.min(c.rect.bottom+8,root.innerHeight-h-12);
   bar.style.left=Math.round(Math.max(edge.left+8,Math.min(c.rect.left+c.rect.width/2-w/2,edge.right-w-8)))+'px';bar.style.top=Math.round(top)+'px';
  }
  let soon=0;const later=()=>{clearTimeout(soon);soon=setTimeout(()=>{if(!S.gone)offer();},160);};
  const clear=()=>{doc.getSelection?.()?.removeAllRanges();const bar=$('[data-m3-bar]');if(bar)bar.hidden=true;S.pick=null;};
  const put=c=>{if(c.to[0]-c.from[0]>=200)return say('That is too long for one moment. Choose a shorter part.',{tone:'warn'});player.stop();void M.choose({place:{jobId:id,from:c.from,to:c.to,words:c.words,known:S.moments.map(m=>m.id)},changed:r=>{clear();takeAll(r);}});};

  // ---------- events ----------
  find.addEventListener('input',()=>{kept.find=find.value;paintJobs();});
  // Pressing the bar must not take his selection away before it is read.
  el.addEventListener('pointerdown',e=>{if(e.target.closest('[data-m3-bar]'))e.preventDefault();});
  el.addEventListener('click',e=>{
   const b=e.target.closest('button,mark');if(!b)return;const d=b.dataset;
   if(b.tagName==='MARK'){if(!doc.getSelection?.()?.isCollapsed)return;const m=S.moments.find(x=>x.id===d.m3Mark);if(m&&S.heard!==false)player.toggle({key:m.id,...m});return;}
   if(d.m3Tab){S.tab=d.m3Tab;clear();player.stop();return paint();}
   if('m3Hear' in d)return void(S.pick&&player.toggle({key:'chosen',jobId:id,start:S.pick.start,end:S.pick.end,exact:S.pick.exact}));
   if('m3Chosen' in d)return void(S.pick&&put(S.pick));
   if(d.m3Whole){const p=S.list[Number(d.m3Whole)],a=p.indexes[0],z=p.indexes.at(-1);return put(M.stretch(S.view,[a,0],[z,M.lineWords(S.view.segments[z]).length-1]));}
   if(d.m3To)return void M.choose({moment:S.moments.find(m=>m.id===d.m3To),changed:takeAll});
   if(d.m3Letgo)return void M.letGo(d.m3Letgo,takeAll);
   if(d.m3Play){if(b.classList.contains('on'))return player.stop();const k=d.m3Play;if(k[0]==='p'&&/^p\d+$/.test(k))return player.toggle({key:k,jobId:id,start:S.list[Number(k.slice(1))].start});const m=S.moments.find(x=>x.id===k);if(m)player.toggle({key:k,...m});}
  });
  doc.addEventListener('selectionchange',later);
  const scrolled=()=>{const bar=$('[data-m3-bar]');if(bar&&!bar.hidden)later();};root.addEventListener('scroll',scrolled,true);
  const escape=e=>{if(e.key==='Escape'&&S.pick&&!doc.querySelector('dialog[open]'))clear();};doc.addEventListener('keydown',escape);
  let again=0;const refresh=()=>{clearTimeout(again);again=setTimeout(()=>{if(S.gone)return;void loadJobs();if(id&&!S.pick)void loadOne();},300);};
  ctx.on({kinds:['moments*','transcript*','recordings*']},refresh);ctx.on({},e=>{if(e?.reset)refresh();});

  frame();paintJobs();if(id){head();void player.hear(id).then(d=>{if(S.gone)return;S.heard=d!==null;el.classList.toggle('silent',!S.heard);head();});}
  return {ready:Promise.all([loadJobs(),id?loadOne():null]),leave(){S.gone=true;clearTimeout(soon);clearTimeout(again);player.close();doc.removeEventListener('selectionchange',later);doc.removeEventListener('keydown',escape);root.removeEventListener('scroll',scrolled,true);}};
 }
})(window.v2);
