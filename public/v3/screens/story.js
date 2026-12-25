/* Version three: the living page of a subject. Address: #/story/<subject>. One wide page, the same three parts every time,
   read from top to bottom: what the story is about (one line), the one thing now (something to look at and answer out
   loud), and the story so far in his words. Under them, what it has become. One bar at the foot: Speak.
   The record is runtime/services/story-page.mjs: an assistant turns the page (story-page.turn); he answers it
   (story-page.answer) by speaking, or by pressing the choice he would have said. What he speaks goes to the subject as a
   recording through the same door as a dropped file (sources.upload), so its transcript starts by itself, and the page
   says what it heard. Nothing here writes a piece or publishes.
   EASY TO CHANGE: each kind of "one thing" is one small function in LAYOUT below (ask, words, covers, clips); a new kind
   is one more entry and one block of rules in story.css. The page never keeps a copy of the record past what it shows.
   Two halves: the pure half also runs under node --test (tests/v3-story.test.mjs). Every class is st3-. */
(function(root){
 'use strict';
 const MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
 const pad=n=>String(n).padStart(2,'0');
 const clock=s=>{const n=Math.max(0,Math.floor(Number(s)||0));return Math.floor(n/60)+':'+pad(n%60);};
 const plural=(n,one,many)=>n===1?'1 '+one:n+' '+many;
 const sameDay=(a,b)=>a.getFullYear()===b.getFullYear()&&a.getMonth()===b.getMonth()&&a.getDate()===b.getDate();
 /** "since earlier today", "since yesterday", "since 12 December"; '' when there is no earlier turn. */
 function sinceWords(since,now=new Date()){
  const t=new Date(since||'');if(!since||Number.isNaN(t.getTime()))return '';
  if(sameDay(t,now))return 'since earlier today';
  const y=new Date(now);y.setDate(y.getDate()-1);if(sameDay(t,y))return 'since yesterday';
  return 'since '+t.getDate()+' '+MONTHS[t.getMonth()];
 }
 /** The quiet line at the right of the story: what is new, or how long it is. */
 function storyNote(story,now=new Date()){
  const n=story?.fresh?.length||0;if(n)return [plural(n,'new line','new lines'),sinceWords(story.since,now)].filter(Boolean).join(' ');
  const w=story?.words||0;return w?plural(w,'word','words'):'';
 }
 /** The small line over the one thing: the assistant's own, or one that says where it comes from. */
 const kickerOf=now=>now?.kicker||(now?.layout==='covers'||now?.layout==='clips'?'Ready when you are':'For you');
 /** What one of his answers says, for the line under the one thing. */
 function answerWords(a){
  if(a.choice)return 'You chose '+a.choice+'.';
  if(a.skipped)return 'You skipped this.';
  const h=a.heard||{};
  if(h.state==='written')return h.words?'You said: “'+h.words+'”':'You spoke, and nothing could be made out.';
  if(h.state==='writing')return 'You spoke. It is being written out.';
  if(h.state==='failed')return 'You spoke. The recording is kept, but it could not be written out.';
  return 'You spoke. The recording is kept; it is not written out yet.';
 }
 /** What the bar says beside Speak. */
 function barWords({rec,last,human}){
  if(!human)return 'Only Adrian speaks here. You are reading the page.';
  if(rec?.problem)return rec.problem;
  if(rec?.state==='asking')return 'Waiting for the microphone.';
  if(rec?.state==='recording')return 'Listening. Press Stop when you have said it.';
  if(rec?.state==='saving')return 'Keeping what you said.';
  if(last)return answerWords({heard:last.heard});
  return 'Listening happens here. Nothing else on the page needs pressing.';
 }
 const KIND={post:'Post',carousel:'Carousel',article:'Article',video:'Video, from your own clips',other:'Piece'};
 /** One line under a thing it has become. */
 function becomeNote(b){
  if(b.kind==='video'&&b.clips)return plural(b.clips.length,'clip','clips')+', '+clock(b.seconds)+' in all';
  if(b.words){const n=(b.words.match(/\S+/g)||[]).length;return plural(n,'word','words');}
  return '';
 }
 const WHO={'agent:claude-code':'Claude','agent:claude-design':'Claude','agent:chatgpt':'ChatGPT','agent:codex':'Codex','agent:hermes':'Hermes','agent:grok':'Grok'};
 /** Who put something together, as he would say it. */
 const whoWords=by=>/^human:/.test(by||'')?'you':WHO[by]||'an assistant';
 const audioExt=mime=>{const m=String(mime||'').toLowerCase();return m.includes('mp4')||m.includes('m4a')||m.includes('aac')?'.m4a':m.includes('ogg')?'.ogg':m.includes('wav')?'.wav':'.webm';};
 const audioName=(date,mime)=>'Spoken '+date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+' '+pad(date.getHours())+'.'+pad(date.getMinutes())+'.'+pad(date.getSeconds())+audioExt(mime);
 const pure={clock,plural,sinceWords,storyNote,kickerOf,answerWords,barWords,becomeNote,whoWords,audioName};
 root.ArStory=Object.freeze(pure);
 if(typeof module==='object'&&module.exports)module.exports=pure;
 const v2=root.v2;if(!v2?.screen)return;

 const {esc,icon}=v2.ui,doc=root.document;
 const MAX_MS=20*60*1000;
 const from=p=>p.from?`<span class="st3-from">${esc([p.from.speaker,clock(p.from.start)+' to '+clock(p.from.end)].filter(Boolean).join(', '))}</span>`:'';
 const lettered=(p,inner,can,chosen)=>p.key
  ?`<button type="button" class="st3-panel st3-pick${chosen===p.key?' st3-on':''}" data-st-choice="${esc(p.key)}" aria-pressed="${chosen===p.key}"${can?'':' disabled'}>${inner}</button>`
  :`<div class="st3-panel">${inner}</div>`;
 const badge=p=>p.key?`<span class="st3-key" aria-hidden="true">${esc(p.key)}</span>`:'';
 /** How each kind of "one thing" is drawn. `now` is the moment, `can` whether he may press, `chosen` his last choice. */
 const LAYOUT={
  ask:()=>'',
  words:(now,can,chosen)=>`<div class="st3-panels st3-n${Math.min(now.panels.length,2)}">${now.panels.map(p=>lettered(p,
   `<span class="st3-lab">${badge(p)}<span>${esc(p.label||(p.key?'Choice '+p.key:''))}</span></span><span class="st3-w st3-${p.face==='plain'?'plain':'voice'}">${esc(p.words)}</span>${p.label||!p.from?.speaker?'':`<span class="st3-from">${esc(p.from.speaker)}</span>`}`,can,chosen)).join('')}</div>`,
  covers:(now,can,chosen)=>`<div class="st3-covers st3-c${now.panels.length}">${now.panels.map(p=>`<div class="st3-cv">${lettered(p,
   `<span class="st3-cover st3-${esc(p.tone||'dark')}"><span class="st3-cw">${esc(p.words)}</span>${p.foot?`<span class="st3-cf">${esc(p.foot)}</span>`:''}</span>`,can,chosen)}<span class="st3-lab">${badge(p)}<span>${esc(p.label||'')}</span></span></div>`).join('')}</div>`,
  clips:now=>`<ol class="st3-clips">${now.panels.map((p,i)=>`<li><span class="st3-num" aria-hidden="true">${i+1}</span><span class="st3-clip"><span class="st3-w st3-voice">${esc(p.words)}</span>${from(p)}${p.label?`<span class="st3-from">${esc(p.label)}</span>`:''}</span></li>`).join('')}</ol>`,
 };

 function nowHTML(page,human){
  const now=page.now;
  if(!now){
   const any=page.story.lines.length||page.spokenCount;
   return `<section class="st3-now st3-rest" data-st-now aria-label="The one thing now"><p class="st3-kick">${any?'Nothing is waiting for you':'A new page'}</p>
    <h2 class="st3-q">${any?'Say more whenever you like.':'Start by talking about it.'}</h2>
    <p class="st3-hint">${any?'What you say is kept with this subject, and the next thing to look at will appear here.':'Where it began, what you noticed, who it is for: anything, in any order. What you say is kept with this subject, and the first thing to look at will appear here.'}</p></section>`;
  }
  const chosen=[...now.answers].reverse().find(a=>a.choice)?.choice||null,can=human&&now.pick;
  const said=now.answers.length?`<ul class="st3-said" data-st-said>${now.answers.slice(-3).map(a=>`<li>${esc(answerWords(a))}</li>`).join('')}</ul><p class="st3-hint">The next thing will appear here once it has been read.</p>`:'';
  return `<section class="st3-now${now.answers.length?' st3-answered':''}" data-st-now data-st-moment="${esc(now.id)}" aria-label="The one thing now">
   <p class="st3-kick"><span class="st3-dot" aria-hidden="true"></span>${esc(kickerOf(now))}</p>
   <h2 class="st3-q">${esc(now.question)}</h2>
   ${(LAYOUT[now.layout]||LAYOUT.words)(now,can,chosen)}
   ${now.hint&&!now.answers.length?`<p class="st3-hint">${esc(now.hint)}</p>`:''}${said}</section>`;
 }
 function storyHTML(page,title){
  const s=page.story,fresh=new Set(s.fresh||[]),note=storyNote(s);
  if(!s.lines.length)return `<article class="st3-story st3-none" data-st-story><div class="st3-txt"><p class="st3-meta"><span>The story so far, in your words</span></p><p class="st3-empty">Nothing yet. It grows here, in your own words, as you speak.</p></div></article>`;
  return `<article class="st3-story" data-st-story><div class="st3-txt">
   <p class="st3-meta"><span>The story so far, in your words</span>${note?`<span data-st-note>${esc(note)}</span>`:''}</p>
   ${s.lines.length>3?`<h2 class="st3-title">${esc(title)}</h2>`:''}
   ${s.lines.map(l=>`<p class="st3-line${l.quote?' st3-quote':''}" data-st-line="${esc(l.id)}">${l.quote&&l.from?.speaker?`<span class="st3-by">${esc(l.from.speaker)}</span>`:''}<span class="${fresh.has(l.id)?'st3-new':''}">${esc(l.words)}</span></p>`).join('')}
  </div></article>`;
 }
 function becomesHTML(page,forms,id){
  const made=page.becomes.map(b=>{
   const note=becomeNote(b),inner=b.clips?`<ol class="st3-clips">${b.clips.map((c,i)=>`<li><span class="st3-num" aria-hidden="true">${i+1}</span><span class="st3-clip"><span class="st3-w st3-voice">${esc(c.words)}</span>${from(c)}</span></li>`).join('')}</ol>`:b.words?`<div class="st3-bw">${esc(b.words)}</div>`:'';
   const head=`<span class="st3-bk">${esc(KIND[b.kind]||KIND.other)}</span><span class="st3-bt">${esc(b.title)}</span><span class="st3-bn">${esc([note,'put together by '+whoWords(b.by)].filter(Boolean).join(', '))}</span>`;
   return inner?`<details class="st3-b" data-st-become="${esc(b.id)}"><summary>${head}<span class="st3-open">Look</span></summary>${inner}${b.link?`<p><a class="st3-link" href="${esc(b.link)}">Open it${icon('right')}</a></p>`:''}</details>`
    :`<div class="st3-b" data-st-become="${esc(b.id)}"><div class="st3-brow">${head}${b.link?`<a class="st3-open" href="${esc(b.link)}">Open</a>`:''}</div></div>`;
  });
  // The pieces the subject already holds (its forms), so the page shows everything this has become in one place.
  const linked=new Set(page.becomes.map(b=>b.link).filter(Boolean));
  const pieces=(forms||[]).filter(f=>f.id&&f.kind!=='instagram').map(f=>({href:v2.href('read/:id',{id},{piece:f.id}),f})).filter(x=>!linked.has(x.href))
   .map(({href,f})=>`<div class="st3-b"><div class="st3-brow"><span class="st3-bk">${esc(f.name)}</span><span class="st3-bt">${esc(f.title||'')}</span><span class="st3-bn">${esc(f.to?'for '+f.to:'')}</span><a class="st3-open" href="${esc(href)}">Read</a></div></div>`);
  if(!made.length&&!pieces.length)return '';
  return `<section class="st3-becomes" data-st-becomes aria-label="What it has become"><h2 class="st3-h">What it has become</h2>${made.join('')}${pieces.join('')}</section>`;
 }

 let live=null;
 v2.screen({id:'story',route:'story/:id',title:'Story',
  render:()=>'<div class="v2-page st3" data-st><p class="st3-wait" role="status">Opening the page.</p></div>',
  mount(el,ctx){live=open(el.querySelector('[data-st]'),ctx);return live.ready;},
  unmount(){live?.leave();live=null;}});

 function open(el,ctx){
  const id=ctx.params.id,human=v2.isHuman();
  const st={page:null,standing:null,rec:{state:'idle',problem:''},last:null,failed:''};
  let gone=false,mic=null,tick=null,poll=null,busy=false,looks=0;
  const $=s=>el.querySelector(s);
  const title=()=>st.standing?.title||'This subject';
  const say=(text,bad)=>v2.ui.say(text,bad?{tone:'bad'}:undefined);

  function paint(){
   if(gone)return;
   if(!st.page&&st.failed){el.innerHTML=st.failed;return;}
   if(!st.page){el.innerHTML=`<header class="st3-head"><h1>${esc(title())}</h1></header><p class="st3-wait" role="status">Opening the page.</p>`;return;}
   const p=st.page,held=doc.activeElement?.getAttribute?.('data-st-choice');
   el.innerHTML=`<header class="st3-head"><a class="st3-back" href="${esc(v2.href('subject/:id',{id}))}">${icon('back')}<span>Everything gathered for this subject</span></a>
     <h1>${esc(title())}</h1>${p.about?`<p class="st3-about" data-st-about>${esc(p.about.words)}</p>`:''}</header>
    ${nowHTML(p,human)}${storyHTML(p,title())}${becomesHTML(p,st.standing?.forms,id)}
    <div class="st3-bar" data-st-bar></div>`;
   paintBar();
   if(held)el.querySelector(`[data-st-choice="${CSS.escape(held)}"]`)?.focus({preventScroll:true});
  }
  function paintBar(){
   const bar=$('[data-st-bar]');if(!bar)return;
   const r=st.rec,going=r.state==='recording';
   bar.innerHTML=`<div class="st3-barin">${human?`<button type="button" class="st3-speak${going?' st3-live':''}" data-st-speak${r.state==='asking'||r.state==='saving'?' disabled':''}><span class="st3-red" aria-hidden="true"></span><span>${going?'Stop':'Speak'}</span>${going?`<span class="st3-time" data-st-time>0:00</span>`:''}</button>`:''}
    <p class="st3-heard${r.problem?' bad':''}" data-st-heard role="status">${esc(barWords({rec:r,last:st.last,human}))}</p></div>`;
  }

  async function load({quiet=false}={}){
   try{
    const [page,standing]=await Promise.all([v2.call('story-page',{parentStudyId:id}),st.standing&&quiet?st.standing:v2.call('subject.standing',{parentStudyId:id}).catch(error=>{if(v2.ui.subjectGone(error))throw error;return null;})]);
    if(gone)return;st.page=page;st.standing=standing;st.failed='';
    if(standing?.title)ctx.setTitle(standing.title);
    const mine=st.last&&page.spoken.find(s=>s.sourceId===st.last.sourceId);if(mine)st.last=mine;
    // Only the part that changed is drawn again while he is speaking, so the bar and its clock stay as they are.
    if(st.rec.state==='recording'||st.rec.state==='saving'){for(const [sel,html] of [['[data-st-now]',nowHTML(page,human)],['[data-st-story]',storyHTML(page,title())]]){const n=$(sel);if(n)n.outerHTML=html;}}
    else paint();
    watch();
   }catch(error){if(gone)return;if(!st.page){st.failed=v2.ui.none({...(v2.ui.subjectGone(error)?v2.ui.NO_SUBJECT:{title:'This page could not be opened',lines:[error?.message||'Try again in a moment.']}),actions:[{href:v2.href('desk'),label:'Back to the Desk'}]});paint();}}
  }
  /** While something he said is still being written out, look again now and then; stop when it is written or he leaves. */
  function watch(){
   clearTimeout(poll);poll=null;
   const waiting=[...(st.page?.spoken||[]),...(st.page?.now?.answers||[])].some(x=>x.heard?.state==='writing');
   if(waiting&&!gone&&looks++<80)poll=setTimeout(()=>load({quiet:true}),6000);
  }

  // ---------- his answers ----------
  async function answer(input){
   if(busy)return;busy=true;
   try{st.page=await v2.call('story-page.answer',{parentStudyId:id,...(st.page?.now?{momentId:st.page.now.id}:{}),...input});if(!gone)paint();}
   catch(error){say(error?.message||'That could not be kept.',true);await load({quiet:true});}
   finally{busy=false;}
  }
  function stopMic(){const m=mic;if(!m)return;try{if(m.recorder.state!=='inactive')m.recorder.stop();else m.recorder.onstop?.();}catch{m.recorder.onstop?.();}}
  async function speak(){
   if(st.rec.state==='recording'){stopMic();return;}
   if(st.rec.state!=='idle')return;
   if(!root.navigator?.mediaDevices?.getUserMedia||!root.MediaRecorder){st.rec={state:'idle',problem:'This browser cannot record. Add a recording from the subject’s own page instead.'};paintBar();return;}
   st.rec={state:'asking',problem:''};paintBar();
   let stream;try{stream=await root.navigator.mediaDevices.getUserMedia({audio:true});}catch(error){
    const refused=/NotAllowed|Security/i.test(error?.name||''),missing=/NotFound|Overconstrained/i.test(error?.name||'');
    st.rec={state:'idle',problem:refused?'The microphone was not allowed. Allow it in your browser, then press Speak again.':missing?'No microphone was found.':'The microphone could not start.'};if(!gone)paintBar();return;
   }
   if(gone){for(const t of stream.getTracks())t.stop();return;}
   const type=['audio/webm;codecs=opus','audio/webm','audio/mp4','audio/ogg;codecs=opus'].find(t=>root.MediaRecorder.isTypeSupported?.(t));
   let recorder;try{recorder=new root.MediaRecorder(stream,type?{mimeType:type}:undefined);}catch{for(const t of stream.getTracks())t.stop();st.rec={state:'idle',problem:'The microphone could not start.'};paintBar();return;}
   const m={recorder,chunks:[],t0:Date.now(),done:false};mic=m;
   recorder.ondataavailable=e=>{if(e.data?.size)m.chunks.push(e.data);};
   recorder.onerror=()=>stopMic();
   recorder.onstop=()=>{
    if(m.done)return;m.done=true;clearInterval(tick);tick=null;clearTimeout(m.cap);for(const t of stream.getTracks())t.stop();if(mic===m)mic=null;
    if(!m.chunks.length){st.rec={state:'idle',problem:'Nothing was recorded. Press Speak and try again.'};if(!gone)paintBar();return;}
    const mime=recorder.mimeType||type||'audio/webm',blob=new Blob(m.chunks,{type:mime});
    void keep(blob,audioName(new Date(m.t0),mime));
   };
   m.cap=setTimeout(stopMic,MAX_MS);
   try{recorder.start(1000);}catch{st.rec={state:'idle',problem:'The microphone could not start.'};m.done=true;for(const t of stream.getTracks())t.stop();mic=null;paintBar();return;}
   st.rec={state:'recording',problem:''};paintBar();
   tick=setInterval(()=>{const n=$('[data-st-time]');if(n)n.textContent=clock((Date.now()-m.t0)/1000);},500);
   $('[data-st-speak]')?.focus({preventScroll:true});
  }
  /** What he said becomes a recording of this subject (its transcript starts by itself), then his answer on the page. A
      recording that was kept but could not be put on the page is still with the subject, and that is said. */
  async function keep(blob,name){
   st.rec={state:'saving',problem:''};if(!gone)paintBar();
   let source=null;
   try{
    const r=await v2.upload(blob,{name,parentStudyId:id,title:title()}).done;source=r?.source;
    if(!r?.ok||!source?.id)throw new Error(r?.error||'The recording was not kept.');
   }catch(error){st.rec={state:'idle',problem:'That was not kept: '+(error?.message||'the app did not answer')+' Press Speak to say it again.'};if(!gone)paintBar();return;}
   st.last={sourceId:source.id,heard:{state:'saved'}};st.rec={state:'idle',problem:''};
   try{st.page=await v2.call('story-page.answer',{parentStudyId:id,...(st.page?.now?{momentId:st.page.now.id}:{}),recording:source.id});const mine=st.page.spoken.find(s=>s.sourceId===source.id);if(mine)st.last=mine;}
   catch(error){st.rec.problem='Your recording is kept with this subject, but the page could not note it: '+(error?.message||'the app did not answer');}
   if(!gone){paint();watch();}
  }

  el.addEventListener('click',e=>{
   const c=e.target.closest('[data-st-choice]');if(c&&!c.disabled){void answer({choice:c.dataset.stChoice});return;}
   if(e.target.closest('[data-st-speak]'))void speak();
  });
  ctx.on({kinds:['story-page*']},()=>{void load({quiet:true});});
  ctx.on({},e=>{if(e?.reset)void load({quiet:true});});
  return {ready:load(),leave(){gone=true;clearTimeout(poll);clearInterval(tick);if(mic)stopMic();}};
 }
 v2.shared.story=Object.freeze({...pure,href:id=>v2.href('story/:id',{id})});
})(typeof window!=='undefined'?window:globalThis);
