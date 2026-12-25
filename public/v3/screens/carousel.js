/* A Carousel (#/carousel/<plan>): his slides in order, his photographs beside them, the words that go with them, and one
   press that saves the pictures. The slides come arranged from the lines he kept (runtime/services/instagram-kept.mjs), word
   for word; here he moves them, puts photographs on them and takes things off. Nothing here writes on a slide, and nothing
   here posts. A slide is drawn by the same page the saved picture is taken from, so what he sees is what he gets.
   A slide is dragged to its place and a photograph onto its slide, with the mouse or a held finger. From the keys: Enter
   picks up a photograph and Enter on a slide puts it there; Alt and an arrow key moves a slide.
   Two halves, as in the other screens: the pure half also runs under node --test (tests/v3-carousel.test.mjs). */
(function(root){
 'use strict';
 const FORMAT='carousel',W=1080,H=1350;
 const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const same=(a,b)=>a.lineId===b.lineId&&(a.text.includes(b.text)||b.text.includes(a.text));
 /** The kept lines with no slide: each could be added as one. */
 const waiting=(lines,frames)=>(lines||[]).filter(l=>l.state==='ready'&&!l.words.some(w=>frames.some(f=>f.words.some(x=>same(x,w)))));
 /** Why some kept lines cannot be put on a slide here, in one sentence. '' when all can. */
 function unfit(lines){
  const n=s=>(lines||[]).filter(l=>l.state===s).length,c=n('changed'),u=n('unused'),said=(k,one,many)=>k===1?'One line you kept '+one:k+' lines you kept '+many;
  return [c&&said(c,'was changed after its transcript was put in use.','were changed after their transcript was put in use.'),u&&said(u,'comes from a transcript this Carousel does not read.','come from a transcript this Carousel does not read.')].filter(Boolean).join(' ');
 }
 const wordsOf=f=>f.words.map(w=>w.text).join(' ');
 /** What the pictures line says. */
 function savedSays(s){
  if(!s)return null;const of=s.files,names=of.length>1?of[0]+' to '+of.at(-1):of[0];
  return {title:count(s.count,'picture')+' saved, '+names+'.',say:!s.here?'They are no longer where they were saved. Save them again.':s.current?'':'The slides changed after these were saved. Save them again to bring them up to date.',open:s.here};
 }
 const pure={waiting,unfit,savedSays,wordsOf};
 if(typeof module==='object'&&module.exports)module.exports=pure;
 if(!root.v2?.screen)return;

 const v2=root.v2,{esc}=v2.ui;
 const coss=o=>{try{return root.coss.button(o);}catch{return '';}},PRI=coss({variant:'default',size:'sm'}),SEC=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'});
 const b=(act,label,kind=QUIET,more='')=>`<button type="button" class="${kind}" data-car="${act}"${more}>${esc(label)}</button>`,link=(href,label,kind=QUIET)=>`<a class="${kind}" href="${esc(href)}">${esc(label)}</a>`;
 const clock=s=>root.ArSubjectTranscript?.clock?.(s)||'',transcript=subject=>v2.href('subject/:id',{id:subject},{read:'transcript'});
 const KEEP=id=>'ar-v3-carousel-caption:'+id;

 function mount(el,ctx){
  const id=ctx.params.id,page=el.querySelector('.car'),$=s=>page.querySelector(s),human=v2.isHuman(),gone=()=>ctx.signal.aborted;
  let plan=null,lines=[],pics=null,L=null,slides=[],uid=0,history=[],queue=Promise.resolve(),waits=0,making=false,pick=null,sel=null,drag=null,justDragged=false,capTimer=null;
  const layout=()=>plan.layouts?.[FORMAT]||null,photo=x=>plan.material.photos.find(p=>p.id===x),blob=p=>'/api/sources/blob?id='+encodeURIComponent(p?.sourceId||''),frames=()=>slides.map(s=>s.frame);
  const take=p=>{plan=p;const l=layout();if(l)slides=l.frames.map((frame,i)=>({uid:slides[i]?.uid??++uid,frame}));};

  // ---------- opening ----------
  async function load(){
   try{
    [plan,L]=await Promise.all([v2.call('instagram.plan.get',{id}),import('/lib/carousel-from-lines.js')]);if(gone())return;
    [lines,pics]=await Promise.all([v2.call('instagram.kept-lines',{id}).then(r=>r.lines),v2.call('instagram.pictures.get',{id}).then(r=>r.saved)]);if(gone())return;
   }catch(error){if(!gone()){const gone404=error?.status===404||/^(Name the plan by its id|No Instagram plan has that id)/.test(String(error?.message||''));page.innerHTML=v2.ui.none({...(gone404?{title:'No Carousel is open',lines:['Open a Carousel from its subject to see its slides.']}:{title:'This Carousel could not be opened',lines:[error?.message||'Try again in a moment.']}),attrs:'data-car-none',actions:[{href:v2.href('desk'),label:'Back to the Desk'}]});}return;}
   ctx.setTitle(plan.title||'Carousel');take(plan);draw();
  }
  const back=()=>plan.subject?`<a class="car-back" href="${esc(v2.href('subject/:id',{id:plan.subject}))}">${v2.ui.icon('back')}<span>Back to ${esc(plan.title||'the subject')}</span></a>`:'';
  function draw(){
   if(!layout()){empty();return;}
   page.innerHTML=`<header class="car-head"><div>${back()}<h1 tabindex="-1">Carousel</h1><p data-car-sub></p></div><div class="car-acts">${link(v2.href('slides/:id',{id}),'Layouts and look')}${human?b('save','Save the pictures',PRI):''}</div></header>
    <div class="car-saved" data-car-saved role="status"></div>
    <div class="car-work">
     <div class="car-tools" data-car-tools></div>
     <ol class="car-slides" data-car-slides aria-label="Slides, in order"></ol>
     <aside class="car-side"><section class="car-photos" aria-label="Photographs"><h2>Photographs</h2><div data-car-photos></div></section>
      <section data-car-left hidden></section>
      <section class="car-cap"><div class="car-line"><h2><label for="car-cap">Caption</label></h2>${b('copy','Copy')}</div><textarea id="car-cap" data-car-cap rows="5"${human?'':' readonly'}></textarea><p class="car-quiet" data-car-capsay aria-live="polite"></p></section></aside>
    </div>`;
   const cap=$('[data-car-cap]'),kept=human?recall():null;cap.value=kept??captionNow();if(kept!==null&&kept!==captionNow())void saveCaption();
   for(const s of slides)$('[data-car-slides]').append(cell(s));
   new ResizeObserver(size).observe($('[data-car-slides]'));paint();
  }
  /** Made, and nothing in it yet: the lines he kept fill it, or it says what comes first. */
  function empty(){
   const ready=lines.filter(l=>l.state==='ready').length,waits=!!plan.stories.length;
   page.innerHTML=`<header class="car-head"><div>${back()}<h1 tabindex="-1">Carousel</h1></div></header><div class="car-none"><p>${waits?'No slides are laid out for this story yet.':!lines.length?'No line is kept yet. The slides are made from the lines you keep as you read a transcript.':ready?count(ready,'line')+' kept. The slides are made from '+(ready===1?'it':'them')+', word for word.':esc(unfit(lines))}</p>
    <p>${waits?link(v2.href('slides/:id',{id}),'Layouts and look',SEC):ready&&human?b('make','Make the slides',PRI):plan.subject?link(transcript(plan.subject),'Open the transcript',PRI):''}</p></div>`;
  }

  // ---------- the slides ----------
  function cell(s){
   const li=document.createElement('li');li.className='car-slide';li.dataset.uid=s.uid;
   li.innerHTML=`<div class="car-view" aria-hidden="true"></div><button type="button" class="car-hit" data-car="slide"></button><span class="car-n" aria-hidden="true"></span>`;
   return li;
  }
  const cells=()=>[...page.querySelectorAll('.car-slide')],cellOf=u=>cells().find(c=>+c.dataset.uid===u);
  const size=()=>{for(const v of page.querySelectorAll('.car-view'))v.style.setProperty('--car-scale',v.clientWidth/W);};
  /** Each slide is drawn again only when what is on it changed, and the old drawing stays until the new one is ready. */
  function drawSlides(){
   const list=$('[data-car-slides]');
   for(const c of cells())if(!slides.some(s=>s.uid===+c.dataset.uid))c.remove();
   slides.forEach((s,i)=>{
    let c=cellOf(s.uid);if(!c)c=cell(s);
    if(list.children[i]!==c){const at=list.children[i]||null;if(c.isConnected&&typeof list.moveBefore==='function')list.moveBefore(c,at);else list.insertBefore(c,at);}
    const hit=c.querySelector('.car-hit'),ph=s.frame.photos.map(p=>photo(p.photoId)?.caption||'a photograph').join(' and ');
    c.querySelector('.car-n').textContent=i+1;hit.setAttribute('aria-label',`Slide ${i+1} of ${slides.length}: ${wordsOf(s.frame)}${ph?' With '+ph+'.':''}`);hit.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight');hit.setAttribute('aria-pressed',String(sel===s.uid));
    const saved=layout().frames[i],key=JSON.stringify([saved,i,slides.length,plan.drawnIn?.id,plan.account?.id]);
    if(!waits&&c.dataset.key!==key){c.dataset.key=key;void show(c,i,key);}
   });
   size();
  }
  async function show(c,i,key){
   let text='';try{const r=await v2.call('instagram.render',{id,format:FORMAT,frame:i,r:plan.revision});text=typeof r?.text==='string'?r.text:'';}catch{}
   if(gone()||!c.isConnected||c.dataset.key!==key)return;
   const view=c.querySelector('.car-view');if(!text){delete c.dataset.key;view.innerHTML='<span>This slide could not be drawn.</span>';return;}
   const f=document.createElement('iframe');f.setAttribute('sandbox','allow-same-origin');f.tabIndex=-1;f.title='Slide '+(i+1);f.width=W;f.height=H;f.className='new';
   f.addEventListener('load',()=>{if(c.dataset.key!==key){f.remove();return;}f.classList.remove('new');for(const x of [...view.children])if(x!==f)x.remove();c.dataset.drawn=key;},{once:true});f.srcdoc=text;view.append(f);
  }

  // ---------- what stands around them ----------
  function paint(){
   if(gone()||!layout())return;const n=slides.length,used=new Map();slides.forEach((s,i)=>s.frame.photos.forEach(p=>used.set(p.photoId,[...(used.get(p.photoId)||[]),i+1])));
   const left=waiting(lines,frames()),cannot=unfit(lines),on=lines.filter(l=>l.state==='ready').length-left.length;
   $('[data-car-sub]').textContent=count(n,'slide')+(on?', from '+count(on,'line')+' you kept':'')+'.';
   drawSlides();paintTools();
   const held=document.activeElement?.closest?.('[data-photo]')?.dataset.photo;
   $('[data-car-photos]').innerHTML=plan.material.photos.length?'<ul>'+plan.material.photos.map((p,i)=>{const at=used.get(p.id),say=at?(at.length===1?'Slide ':'Slides ')+at.join(', '):'Not used',name=p.caption||'Photograph '+(i+1);
     return `<li><button type="button" class="car-photo" data-car="photo" data-photo="${esc(p.id)}" aria-pressed="${pick===p.id}" aria-label="${esc(name+'. '+say)}"${human?'':' disabled'}><img src="${blob(p)}" alt="" draggable="false"></button><small>${say}</small></li>`;}).join('')+'</ul>':'<p class="car-quiet">This subject had no photographs when the Carousel was made.</p>';
   if(held)page.querySelector(`[data-photo="${CSS.escape(held)}"]`)?.focus({preventScroll:true});
   const box=$('[data-car-left]'),focused=box.contains(document.activeElement);box.hidden=!left.length&&!cannot;
   box.innerHTML=`<h2 tabindex="-1">Not on a slide</h2>${left.map(l=>`<div class="car-left"><p>${esc(l.text)}</p><div class="car-line"><small>${esc((l.speaker?l.speaker+', at ':'At ')+clock(l.start))}</small>${human?b('add','Add',QUIET,` data-line="${esc(l.id)}" aria-label="${esc('Add as a slide: '+l.text.slice(0,80))}"`):''}</div></div>`).join('')}${cannot?`<p class="car-quiet">${esc(cannot)} <a href="${esc(transcript(plan.subject))}">Open the transcript</a></p>`:''}`;
   if(focused)(box.querySelector('button')||cells().at(-1)?.querySelector('.car-hit'))?.focus({preventScroll:true});
   paintSaved();
  }
  /** One line over the slides: what he can do now. It keeps its height, so nothing under it moves. */
  function paintTools(){
   const box=$('[data-car-tools]');if(!human){box.innerHTML='<p>Only Adrian changes these slides.</p>';return;}
   const i=slides.findIndex(s=>s.uid===sel),s=slides[i],focus=box.contains(document.activeElement)?document.activeElement.dataset.car:'';
   box.innerHTML=(pick?`<p>Press a slide to put the photograph on it.</p>${b('drop','Let go')}`:s?`<p><b>Slide ${i+1}</b><span class="car-wide"> Alt and an arrow key moves it.</span></p>${s.frame.photos.length?b('nophoto','Remove photograph'):''}${slides.length>L.SLIDES.min?b('noslide','Remove slide'):''}`:'<p class="car-mouse">Drag a slide to move it. Drag a photograph onto a slide.</p><p class="car-touch">Hold a slide to move it. Press a photograph, then its slide.</p>')+`<span class="car-grow"></span>${b('undo','Undo',QUIET,history.length?'':' disabled')}`;
   if(focus)(box.querySelector(`[data-car="${focus}"]:not(:disabled)`)||cellOf(sel)?.querySelector('.car-hit'))?.focus({preventScroll:true});
  }
  function paintSaved(){
   const box=$('[data-car-saved]'),s=savedSays(pics&&{...pics,current:pics.current&&!waits}),btn=page.querySelector('[data-car="save"]');if(btn){btn.disabled=making;btn.textContent=making?'Saving the pictures':'Save the pictures';}
   const html=s?`<div><p><b>${esc(s.title)}</b>${s.say?' '+esc(s.say):''}</p><p class="car-path">${esc(pics.folder)}</p></div>${s.open&&human?b('open','Open the folder',SEC):''}`:'';
   if(box.dataset.html!==html){box.dataset.html=html;box.innerHTML=html;}
  }

  // ---------- changing them ----------
  /** One change: shown at once, then saved as the one before it left things. Refused, the slides go back to what is saved. */
  function send(body,fallback){
   waits++;const run=queue.then(async()=>{const l=layout();return v2.call('instagram.layout',{id,...v2.expect(plan),storyId:l.storyId,format:FORMAT,frames:l.frames,...body()});});
   queue=run.then(()=>{},()=>{});
   return run.then(p=>{waits--;plan=p;if(!waits)take(p);},error=>{waits--;fallback?.();if(gone())return;v2.ui.say(error?.kind==='stale'?'This Carousel was changed somewhere else. It is shown as it is now.':error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});throw error;})
    .catch(async error=>{if(error?.kind==='stale')try{plan=await v2.call('instagram.plan.get',{id});}catch{}if(!gone()&&!waits){slides=[];history=[];take(plan);}throw error;}).finally(()=>{if(!gone()&&!waits)void v2.call('instagram.pictures.get',{id}).then(r=>{if(!gone()){pics=r.saved;paintSaved();}},()=>{});if(!gone())paint();});
  }
  function change(next,{undo=false}={}){
   if(!human)return;if(!undo)history.push(slides);slides=next;if(!slides.some(s=>s.uid===sel))sel=null;
   const list=slides.map((s,i)=>({...s.frame,role:i===0?'cover':i===slides.length-1&&s.frame.role==='close'?'close':'inner'}));paint();
   send(()=>({frames:list})).catch(()=>{});
  }
  function move(from,to){
   if(from<0||to<0||to>=slides.length||to===from)return;const key=document.activeElement?.closest?.('.car-slide')?.dataset.uid,list=L.moved(frames(),from,to),order=[...slides],[one]=order.splice(from,1);order.splice(to,0,one);
   change(order.map((s,i)=>({uid:s.uid,frame:list[i]})));if(key)cellOf(+key)?.querySelector('.car-hit').focus({preventScroll:true});announce(`Slide moved to place ${to+1} of ${slides.length}.`);
  }
  const before=i=>slides.slice(0,i).map(s=>s.frame).filter(f=>f.photos.length).at(-1)?.templateId||'';
  async function put(u,photoId){
   const i=slides.findIndex(s=>s.uid===u);if(i<0)return;const f=slides[i].frame;pick=null;sel=null;if(photoId&&f.photos[0]?.photoId===photoId){paint();return;}
   // How many photographs its layout holds comes from the app's own list; a slide that cannot show one changes layout.
   let holds=f.photos.length;if(!holds)try{holds=(await layouts()).get(f.templateId)||0;}catch{}
   if(gone())return;const now=slides.findIndex(s=>s.uid===u);if(now<0)return;
   change(slides.map((s,k)=>k===now?{...s,frame:L.withPhoto(s.frame,photoId,{holds,first:now===0,before:before(now)})}:s));announce(photoId?`The photograph is on slide ${now+1}.`:`The photograph is off slide ${now+1}.`);
  }
  let listed=null;const layouts=()=>listed||=v2.call('instagram.templates').then(r=>new Map(r.templates.map(t=>[t.id,t.photos||0])));
  function add(lineId){
   const l=lines.find(x=>x.id===lineId);if(!l)return;const made=L.slidesOf(l.words);if(slides.length+made.length>L.SLIDES.max){v2.ui.say('A Carousel has room for '+L.SLIDES.max+' slides. Remove one first.',{tone:'warn'});return;}
   change([...slides,...made.map(words=>({uid:++uid,frame:L.frameOf(words,{credit:l.credit||''})}))]);announce('Added as slide '+slides.length+'.');
  }
  const announce=text=>{let n=$('[data-car-live]');if(!n){n=document.createElement('p');n.className='car-live';n.dataset.carLive='';n.setAttribute('role','status');page.append(n);}n.textContent=text;};

  // ---------- the caption ----------
  const captionNow=()=>layout()?.captionFinal??layout()?.caption?.text??'',recall=()=>{try{return root.localStorage.getItem(KEEP(id));}catch{return null;}},keep=t=>{try{t===null?root.localStorage.removeItem(KEEP(id)):root.localStorage.setItem(KEEP(id),t);}catch{}};
  const capSays=text=>{const n=$('[data-car-capsay]');if(n)n.textContent=text;};
  /** What he types is kept on this device at once and saved a moment later, so leaving the page loses nothing. */
  async function saveCaption(){
   clearTimeout(capTimer);capTimer=null;const text=recall();if(text===null)return;if(text===captionNow()){keep(null);capSays('Saved.');return;}
   try{await send(()=>({caption:text.trim()?{parts:[{kind:'draft',text}]}:{parts:[]}}));if(recall()===text){keep(null);if(!gone())capSays('Saved.');}}catch{if(!gone())capSays('Not saved yet. It is kept on this device.');}
  }

  // ---------- the pictures ----------
  async function save(){
   if(making)return;making=true;paintSaved();
   try{if(capTimer)await saveCaption();await queue;const r=await v2.call('instagram.pictures.post',{id,...v2.expect(plan)},{timeoutMs:180000});pics=r.saved;}
   catch(error){if(!gone())v2.ui.say(error?.message||'The pictures could not be saved.',{tone:'bad'});}
   finally{making=false;if(!gone()){paintSaved();page.querySelector('[data-car="save"]')?.focus({preventScroll:true});}}
  }

  // ---------- pressing ----------
  page.addEventListener('click',async e=>{
   if(justDragged){justDragged=false;e.preventDefault();return;}
   const t=e.target.closest('[data-car]');if(!t||t.disabled)return;const u=+(t.closest('.car-slide')?.dataset.uid||0);
   switch(t.dataset.car){
    case 'slide':if(!human)return;if(pick){void put(u,pick);return;}sel=sel===u?null:u;paint();return;
    case 'photo':pick=pick===t.dataset.photo?null:t.dataset.photo;sel=null;paint();if(pick)announce('Picked up. Press a slide to put it there.');return;
    case 'drop':pick=null;paint();return;
    case 'nophoto':{const at=sel;await put(at,null);sel=at;paint();return;}
    case 'noslide':{const i=slides.findIndex(s=>s.uid===sel),to=slides[i+1]||slides[i-1];change(slides.filter(s=>s.uid!==sel));cellOf(to.uid)?.querySelector('.car-hit').focus({preventScroll:true});announce('Slide removed.');return;}
    case 'undo':{const was=history.pop();if(was){pick=null;change(was,{undo:true});announce('Undone.');}return;}
    case 'add':add(t.dataset.line);return;
    case 'save':void save();return;
    case 'open':try{await v2.call('instagram.pictures.open',{id});}catch(error){v2.ui.say(error?.message||'The folder could not be opened.',{tone:'bad'});}return;
    case 'copy':{const text=$('[data-car-cap]').value;if(!text.trim()){capSays('Nothing is written yet.');return;}try{await root.navigator.clipboard.writeText(text);capSays('Copied.');}catch{$('[data-car-cap]').select();capSays('Press Command and C to copy it.');}return;}
    case 'make':t.disabled=true;try{plan=await v2.call('instagram.from-kept',{id,...v2.expect(plan)});if(gone())return;take(plan);draw();$('h1')?.focus({preventScroll:true});}catch(error){t.disabled=false;v2.ui.say(error?.message||'The slides could not be made.',{tone:'bad'});}return;
   }
  });
  page.addEventListener('input',e=>{if(!e.target.matches('[data-car-cap]'))return;keep(e.target.value);capSays('');clearTimeout(capTimer);capTimer=setTimeout(saveCaption,900);});
  page.addEventListener('focusout',e=>{if(e.target.matches?.('[data-car-cap]')&&capTimer)void saveCaption();});
  page.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&drag){e.preventDefault();drop(false);return;}if(e.key==='Escape'&&(pick||sel)){pick=null;sel=null;paint();return;}
   const by={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key],c=e.target.closest?.('.car-slide');if(!human||!e.altKey||!by||!c)return;e.preventDefault();const i=slides.findIndex(s=>s.uid===+c.dataset.uid);move(i,i+by);
  });

  // ---------- dragging: the mouse, or a finger held still for a moment ----------
  page.addEventListener('pointerdown',e=>{
   const hit=e.target.closest('.car-hit,.car-photo');if(!human||!hit||e.button||drag)return;justDragged=false;
   const d=drag={id:e.pointerId,x:e.clientX,y:e.clientY,at:[e.clientX,e.clientY],touch:e.pointerType==='touch',photo:hit.dataset.photo||null,cell:hit.closest('.car-slide'),on:false};if(d.touch)d.timer=setTimeout(()=>{if(drag===d)lift();},280);
  });
  const listen=(type,fn,o={})=>root.addEventListener(type,fn,{signal:ctx.signal,...o});
  listen('pointermove',e=>{
   if(!drag||e.pointerId!==drag.id)return;drag.at=[e.clientX,e.clientY];const far=Math.hypot(e.clientX-drag.x,e.clientY-drag.y);
   if(!drag.on){if(far<6)return;if(drag.touch){if(far>10){clearTimeout(drag.timer);drag=null;}return;}lift();}
   follow();
  });
  listen('pointerup',e=>{if(drag&&e.pointerId===drag.id)drop(true);});listen('pointercancel',e=>{if(drag&&e.pointerId===drag.id)drop(false);});listen('blur',()=>{if(drag)drop(false);});
  listen('touchmove',e=>{if(drag?.on)e.preventDefault();},{passive:false});page.addEventListener('contextmenu',e=>{if(drag?.touch)e.preventDefault();});
  function lift(){
   drag.on=true;page.classList.add('dragging');const from=drag.photo?page.querySelector(`[data-photo="${CSS.escape(drag.photo)}"]`):drag.cell,r=from.getBoundingClientRect();drag.r=r;
   if(drag.photo){const g=from.querySelector('img').cloneNode();g.className='car-ghost';g.style.cssText=`left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;page.append(g);drag.ghost=g;}else drag.cell.classList.add('lifted');
   drag.scroll=root.scrollY;const tick=()=>{if(!drag?.on)return;const y=drag.at[1],h=root.innerHeight,by=y<110?(y-110)/8:y>h-110?(y-h+110)/8:0;if(by){root.scrollBy(0,by);follow();}root.requestAnimationFrame(tick);};root.requestAnimationFrame(tick);follow();
  }
  function follow(){
   if(!drag?.on)return;const [x,y]=drag.at,dx=x-drag.x,dy=y-drag.y;
   if(drag.ghost)drag.ghost.style.transform=`translate(${dx}px,${dy}px)`;else drag.cell.style.transform=`translate(${dx}px,${dy+root.scrollY-drag.scroll}px)`;
   const over=document.elementsFromPoint(x,y).map(n=>n.closest?.('.car-slide')).find(c=>c&&c!==drag.cell)||null;drag.over=over;drag.after=false;
   if(over&&!drag.photo){const r=over.getBoundingClientRect();drag.after=x>r.left+r.width/2;}
   for(const c of cells()){c.classList.toggle('over',!!drag.photo&&c===over);c.classList.toggle('to-before',!drag.photo&&c===over&&!drag.after);c.classList.toggle('to-after',!drag.photo&&c===over&&drag.after);}
  }
  function drop(yes){
   const d=drag;drag=null;clearTimeout(d.timer);if(!d.on)return;page.classList.remove('dragging');d.ghost?.remove();if(d.cell){d.cell.style.transform='';d.cell.classList.remove('lifted');}for(const c of cells())c.classList.remove('over','to-before','to-after');
   justDragged=true;setTimeout(()=>{justDragged=false;},60);if(!yes||!d.over)return;
   const over=slides.findIndex(s=>s.uid===+d.over.dataset.uid);if(d.photo){void put(+d.over.dataset.uid,d.photo);return;}
   const from=slides.findIndex(s=>s.uid===+d.cell.dataset.uid);let to=over+(d.after?1:0);if(to>from)to--;move(from,to);
  }

  // Another window, or an assistant, changed this Carousel: shown as it is now, unless he is in the middle of something.
  let again=null;ctx.on({kinds:['instagram*','look*','account*']},()=>{clearTimeout(again);again=setTimeout(async()=>{if(gone()||waits||drag||making)return;try{const now=await v2.call('instagram.plan.get',{id});if(gone()||waits||drag||now.revision===plan.revision&&now.drawnIn?.id===plan.drawnIn?.id)return;const had=!!layout(),cap=$('[data-car-cap]'),typed=cap&&document.activeElement===cap;slides=[];history=[];sel=pick=null;take(now);if(!had){draw();return;}if(!typed&&recall()===null)cap.value=captionNow();paint();}catch{}},500);});
  ctx.signal.addEventListener('abort',()=>{if(drag)drag=null;if(capTimer)void saveCaption();},{once:true});
  return load();
 }
 v2.screen({id:'carousel',route:'carousel/:id',title:'Carousel',render:()=>'<div class="v2-page car" data-car-page><p role="status">Reading</p></div>',mount});
})(typeof window!=='undefined'?window:globalThis);
