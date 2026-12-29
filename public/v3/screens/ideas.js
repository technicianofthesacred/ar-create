/* Version three: Ideas, the first screen. Every idea for an article, a video, a reel or an Instagram post in one place: a canvas
   of cards he can move, link and give photos, over four lanes (Idea, Drafting, Made, Posted). The cards on the canvas
   are the ideas still in his hands (Idea and Drafting); what is made or posted rests in its lane. A series is one box
   and moves whole. On a phone the lanes are tabs over one list. An open idea (?idea=<id>) is a panel beside the board.
   Every record comes from the ideas and research-topics commands (runtime/services/idea-board.mjs); this file keeps only
   the last answer, so coming back draws at once. Every class is i3- and every rule in ideas.css starts with .v3-ideas. */
(function(v2){
 'use strict';
 const {esc,icon,say,undo}=v2.ui,works=v2.shared.works,root=window,doc=document;
 const STAGES=[['idea','Idea'],['drafting','Drafting'],['made','Made'],['posted','Posted']],FORMS=[['article','Article'],['video','Video'],['reel','Reel'],['post','Instagram post']];
 const EMPTY={idea:'Say or type the next one above',drafting:'Drag the next one here',made:'Nothing made yet',posted:'Nothing posted yet'};
 const ON_CANVAS=new Set(['idea','drafting']),PICK_UP_EVERY=10*60*1000,LANE_ROWS=3;
 const blob=id=>'/api/sources/blob?id='+encodeURIComponent(id);
 const seriesKey=name=>'series:'+name,cardKey=i=>i.series?seriesKey(i.series.name):i.id;
 const hrefOf=id=>v2.href('',{},id?{idea:id}:null);

 // ---------- pure helpers (also used by the tests) ----------
 /** "Article, reel": what an idea becomes, as one line. */
 function formsSay(forms){const names=FORMS.filter(([k])=>forms.includes(k)).map(([,n],i)=>i?(n==='Instagram post'?n:n.toLowerCase()):n);return names.join(', ');}
 const formMatches=(i,form)=>!form||(form==='article'||form==='video'?i.forms.includes(form):i.forms.includes('reel')||i.forms.includes('post'));
 const shown=(ideas,f)=>ideas.filter(i=>(!f.stream||i.stream===f.stream)&&formMatches(i,f.form));
 /** Ideas as cards: one per idea, or one per series holding its parts in order. */
 function cardsOf(ideas){
  const out=[],by=new Map();
  for(const i of ideas){
   if(!i.series){out.push({key:i.id,ideas:[i]});continue;}
   const key=seriesKey(i.series.name);if(!by.has(key)){const c={key,series:i.series.name,ideas:[]};by.set(key,c);out.push(c);}by.get(key).ideas.push(i);
  }
  for(const c of by.values())c.ideas.sort((a,b)=>a.series.part-b.series.part);
  return out;
 }
 const CARD_W=220,PART_W=180,ROW=222,COLS=[40,395,745,1120],SERIES_AT={x:300,y:236};
 const seriesWidth=n=>24+Math.min(n,4)*PART_W+(Math.min(n,4)-1)*10+2;
 /** Where every card on the canvas sits: where he left it, else the first open spot, four across with each series in the
     middle and a card on either side. The first time he moves, sorts or adds one, the rest are kept where they are too
     (pin, below), so nothing he has placed or is looking at shifts by itself. */
 function layout(ideas,places={}){
  const at=i=>String(i.origin?.at||''),cards=cardsOf(ideas.filter(i=>ON_CANVAS.has(i.stage)||places[cardKey(i)]).sort((a,b)=>at(a).localeCompare(at(b))||a.id.localeCompare(b.id))).filter(c=>c.ideas.some(i=>ON_CANVAS.has(i.stage)));
  const size=c=>c.series?{w:seriesWidth(c.ideas.length),h:200*Math.ceil(c.ideas.length/4)}:{w:CARD_W,h:180},out={},taken=[];
  const free=(p,z)=>!taken.some(t=>p.x<t.x+t.w&&t.x<p.x+z.w&&p.y<t.y+t.h&&t.y<p.y+z.h),sit=(c,p)=>{out[c.key]={x:p.x,y:p.y};taken.push({...out[c.key],...size(c)});};
  for(const c of cards)if(places[c.key])sit(c,places[c.key]);
  for(const c of cards.filter(c=>c.series&&!out[c.key])){let y=SERIES_AT.y;while(!free({x:SERIES_AT.x,y},size(c)))y+=ROW;sit(c,{x:SERIES_AT.x,y});}
  for(const c of cards.filter(c=>!c.series&&!out[c.key]))for(let row=0,done=false;!done;row++)for(const x of COLS){const p={x,y:row?20+row*ROW:20};if(free(p,size(c))){sit(c,p);done=true;break;}}
  return out;
 }
 /** The line between two cards: straight down or across where they face each other, else between their near sides. */
 function linePath(a,b){
  const face=(p,pw,q,qw)=>{const from=Math.max(p,q),to=Math.min(p+pw,q+qw);return to-from>16?(from+to)/2:null;};
  const x=face(a.x,a.w,b.x,b.w);if(x!==null){const [up,low]=a.y<b.y?[a,b]:[b,a];return `M${x} ${up.y+up.h}V${low.y}`;}
  const y=face(a.y,a.h,b.y,b.h);if(y!==null){const [l,r]=a.x<b.x?[a,b]:[b,a];return `M${l.x+l.w} ${y}H${r.x}`;}
  const [l,r]=a.x<b.x?[a,b]:[b,a],up=l.y<r.y;return `M${l.x+l.w/2} ${up?l.y+l.h:l.y}L${r.x+r.w/2} ${up?r.y:r.y+r.h}`;
 }

 // ---------- what is kept between visits: the last answer, the filter, where the canvas stands ----------
 const kept={data:null,stream:'',form:'',lane:'idea',view:null,more:new Set(),pickedUp:0};
 const wideNow=()=>!root.matchMedia||!root.matchMedia('(max-width:850px)').matches;

 v2.screen({id:'ideas',title:'Ideas',route:'',
  render:()=>`<div class="v3-ideas" data-ideas><header class="i3-head"><h1>Ideas</h1><div class="i3-filters" data-i3-filters></div>
 <form class="i3-say" data-i3-say><div class="h3-find i3-field"><input name="words" autocomplete="off" maxlength="4000" aria-label="Say or type an idea" placeholder="Say or type an idea"><button type="button" class="ar-icon" data-i3-mic aria-label="Say an idea" title="Say an idea">${icon('mic')}</button></div></form></header>
 <p class="i3-quiet i3-note" data-i3-note hidden></p><div class="i3-body" data-i3-body></div><aside class="i3-panel" data-i3-panel hidden></aside></div>`,
  mount(el,ctx){const s=screen(el.querySelector('[data-ideas]'),ctx);ctx.leaveIdeas=s.leave;return s.ready;},
  unmount(el,ctx){ctx.leaveIdeas?.();},
 });

 function screen(el,ctx){
  const $=q=>el.querySelector(q),body=$('[data-i3-body]'),panel=$('[data-i3-panel]');
  const S={open:ctx.query.idea||null,held:null,pushed:false,drag:null,fresh:null,gone:false,detail:null,linking:false,stale:false,problem:''};
  let wide=wideNow(),chain=Promise.resolve(),waitingFor=0,places={};
  const ideas=()=>kept.data?.ideas||[],find=id=>ideas().find(i=>i.id===id);
  const visible=()=>shown(ideas(),{stream:kept.stream,form:kept.form});

  // ---------- reading and changing ----------
  const take=data=>{if(data?.ideas)kept.data=data;if(!S.gone&&!waitingFor)paint();};
  async function load(){
   try{S.problem='';take(await v2.call('ideas'));}
   catch(error){S.problem=error?.message||'Your ideas could not be read.';if(!S.gone&&!kept.data)paint();else if(!S.gone)say(S.problem,{tone:'bad'});}
  }
  /** One change at a time, in the order he makes them. draw() shows it at once; a refusal reads the board again. */
  function change(run,draw){
   if(draw){draw();paint();}
   // Only the answer to the last change waiting is drawn, so an earlier answer never takes a later move back for a moment.
   waitingFor++;
   const next=chain.then(async()=>{try{const r=await run();waitingFor--;if(r?.ideas)take(r);else await load();return r;}catch(error){waitingFor--;await load();say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});return null;}});
   chain=next.catch(()=>{});return next;
  }
  const saveIdea=(id,fields)=>change(()=>{const i=find(id);if(!i)throw new Error('This idea is no longer on the board.');return v2.call('research-topics.save',{id,...v2.expect(i),...fields});},()=>{const i=find(id);if(i)for(const k of ['name','note','forms','photos','piece','videoLink'])if(k in fields)i[k]=fields[k];});
  function move(id,stage,before=null){
   const i=find(id);if(!i||(i.stage===stage&&!before))return;
   pin();const from=i.stage,parts=i.series?ideas().filter(x=>x.series?.name===i.series.name):[i];
   return change(()=>v2.call('ideas.move',{id,stage,from,...(before?{before}:{})}),()=>{
    const rest=ideas().filter(x=>!parts.includes(x));for(const p of parts)p.stage=stage;
    const at=before?rest.findIndex(x=>x.id===before):-1;rest.splice(at<0?rest.length:at,0,...parts);kept.data.ideas=rest;});
  }
  const place=(key,x,y)=>{pin(key);return change(()=>v2.call('ideas.place',{places:{[key]:{x,y}}}),()=>{kept.data.places={...kept.data.places,[key]:{x,y}};});};
  /** Keep every card where it is drawn now, so moving, sorting or adding one leaves the others alone. */
  function pin(but=null){
   if(!kept.data)return;const now=layout(ideas(),kept.data.places),missing=Object.fromEntries(Object.entries(now).filter(([k])=>k!==but&&!kept.data.places[k]));
   if(Object.keys(missing).length)change(()=>v2.call('ideas.place',{places:missing}),()=>{kept.data.places={...kept.data.places,...missing};});
  }
  function link(a,b,more={}){
   const A=find(a),B=find(b);if(!A||!B||a===b||(A.series&&A.series.name===B.series?.name))return;
   return change(()=>v2.call('ideas.link',{a,b,...more}),()=>{const same=l=>(l.a===a&&l.b===b)||(l.a===b&&l.b===a),rest=kept.data.links.filter(l=>!same(l));kept.data.links=more.remove?rest:[...rest,{a,b,note:'',status:'kept'}];});
  }
  async function letGo(id){
   const i=find(id);if(!i)return;close();
   const r=await change(()=>v2.call('research-topics.let-go',{id,...v2.expect(find(id)||i)}),()=>{kept.data.ideas=ideas().filter(x=>x.id!==id);});
   if(r)undo('“'+i.name+'” was let go.',()=>change(async()=>{const now=await v2.call('research-topics.read',{id});return v2.call('research-topics.undo',{id,...v2.expect(now),undoOperationId:r.operationId});}));
  }
  const filterForms=()=>kept.form==='article'||kept.form==='video'?[kept.form]:kept.form==='post'?['post']:null;
  const intoFilter=()=>({...(kept.stream?{stream:kept.stream}:{}),...(filterForms()?{forms:filterForms()}:{})});
  async function add(input){
   pin();
   const r=await change(()=>v2.call('ideas.add',{...input,...intoFilter()}));if(!r)return null;
   S.fresh=r.id;kept.lane='idea';paint();show(r.id);return r.id;
  }
  /** What he told Claude elsewhere is brought in when the board opens: quietly, now and then, and only for him. */
  async function pickUp(){
   if(!v2.isHuman()||Date.now()-kept.pickedUp<PICK_UP_EVERY)return;kept.pickedUp=Date.now();
   try{
    const r=await v2.call('teajia-link.check',{},{timeoutMs:120000});if(S.gone)return;
    if(r?.ideas){await load();say(r.ideas===1?'One idea you told Claude is here now.':r.ideas+' ideas you told Claude are here now.',{tone:'good'});}
    else if(r?.state==='needs-key'||r?.state==='key-refused')note('Ideas you tell Claude cannot come in yet: '+(r.state==='needs-key'?'AR Create is not connected to Teajia.':'Teajia did not accept the key.')+' Ask Claude to connect it.');
   }catch{/* Teajia could not be reached now; the next visit asks again. */}
  }
  const note=text=>{const n=$('[data-i3-note]');n.textContent=text;n.hidden=!text;};

  // ---------- drawing ----------
  const photo=(i,cls)=>i.photos[0]?`<span class="i3-ph ${cls}"><img src="${esc(blob(i.photos[0]))}" alt="" loading="lazy" decoding="async" draggable="false"></span>`:'';
  const lineOf=i=>[formsSay(i.forms),i.suggested?'Suggested':''].filter(Boolean).join(' · ');
  const dot='<span class="i3-dot" data-i3-dot title="Drag to another idea to join them" aria-hidden="true"></span>';
  function cardHtml(i,{part=false,at=null}={}){
   const sub=[!part&&lineOf(i),!part&&i.stage==='drafting'?'Drafting':''].filter(Boolean).join(' · ');
   return `<a class="i3-card${part?' part':''}${i.id===S.open?' on':''}${i.id===S.fresh?' fresh':''}" href="${esc(hrefOf(i.id))}" draggable="false" data-i3-idea="${esc(i.id)}"${part?'':` data-i3-key="${esc(i.id)}" style="left:${at.x}px;top:${at.y}px"`}>${photo(i,part?'low':'')||`<span class="i3-ph none${part?' low':''}">Add a photo</span>`}<b>${part?i.series.part+'. ':''}${esc(i.name)}</b>${sub?`<small>${esc(sub)}</small>`:''}${part?'':dot}</a>`;
  }
  const boxHtml=(c,at)=>`<div class="i3-series" data-i3-key="${esc(c.key)}" data-i3-idea="${esc(c.ideas[0].id)}" style="left:${at.x}px;top:${at.y}px;width:${seriesWidth(c.ideas.length)}px"><span>${esc(c.series)}</span><div>${c.ideas.map(i=>cardHtml(i,{part:true})).join('')}</div>${dot}</div>`;
  function rowHtml(c){
   const i=c.ideas.find(x=>x.photos[0])||c.ideas[0],name=c.series?`${c.series}, ${c.ideas.length===1?'1 part':c.ideas.length+' parts'}`:i.name,forms=[...new Set(c.ideas.flatMap(x=>x.forms))];
   return `<a class="i3-row${c.ideas.some(x=>x.id===S.open)?' on':''}" href="${esc(hrefOf(c.ideas[0].id))}" draggable="false" data-i3-idea="${esc(c.ideas[0].id)}">${photo(i,'thumb')||'<span class="i3-ph none thumb"></span>'}<span><b>${esc(name)}</b><small>${esc(formsSay(forms)||' ')}</small></span></a>`;
  }
  function laneHtml([stage,name]){
   const all=cardsOf(visible().filter(i=>i.stage===stage)),open=kept.more.has(stage),rows=open?all:all.slice(0,LANE_ROWS),left=all.length-LANE_ROWS;
   return `<section class="i3-lane${open?' open':''}" data-i3-lane="${stage}" aria-label="${name}"><h2>${name}<i>${all.length||''}</i></h2><div class="i3-rows">${rows.map(rowHtml).join('')||`<p class="i3-quiet">${EMPTY[stage]}</p>`}</div>${left>0?`<button type="button" class="ar-quiet i3-more" data-i3-more="${stage}" aria-expanded="${open}">${open?'Show fewer':left+' more'}</button>`:''}</section>`;
  }
  function paintFilters(){
   const tab=(kind,value,label,on)=>`<button type="button" class="ar-tab" data-i3-${kind}="${esc(value)}" aria-pressed="${on}">${esc(label)}</button>`;
   const streams=kept.data?.streams||['Tea','Art'];
   $('[data-i3-filters]').innerHTML=`<div role="group" aria-label="Which ideas">${tab('stream','','All',!kept.stream)}${streams.map(s=>tab('stream',s,s,kept.stream===s)).join('')}</div><div role="group" aria-label="What they become">${tab('form','article','Articles',kept.form==='article')}${tab('form','video','Videos',kept.form==='video')}${tab('form','post','Instagram',kept.form==='post')}</div><a class="ar-tab i3-recs" href="${esc(v2.href('recordings'))}">Recordings</a>`;
  }
  function paint(){
   if(S.drag){S.stale=true;return;}
   const focus=doc.activeElement?.closest?.('[data-i3-body]')&&doc.activeElement.dataset.i3Idea,filter=doc.activeElement?.closest?.('[data-i3-filters]')&&doc.activeElement;
   const again=filter&&[...filter.attributes].find(a=>a.name.startsWith('data-i3-'));
   paintFilters();if(again)$(`[${again.name}="${again.value}"]`)?.focus({preventScroll:true});
   if(!kept.data){body.innerHTML=S.problem?`<div class="i3-empty"><p>${esc(S.problem)}</p><button type="button" class="ar-secondary" data-i3-retry>Try again</button></div>`:'<div class="i3-empty"><p class="i3-quiet">Reading your ideas…</p></div>';return;}
   if(wide)paintBoard();else paintList();
   paintPanel();
   if(focus)body.querySelector(`[data-i3-idea="${root.CSS?.escape?root.CSS.escape(focus):focus}"]`)?.focus({preventScroll:true});
  }
  function paintBoard(){
   places=layout(ideas(),kept.data.places);
   const cards=cardsOf(visible().filter(i=>ON_CANVAS.has(i.stage)));
   if(!$('[data-i3-canvas]'))body.innerHTML=`<div class="i3-canvas" data-i3-canvas><div class="i3-world" data-i3-world></div><div class="i3-zoom" role="group" aria-label="Zoom"><button type="button" class="ar-icon" data-i3-zoom="out" aria-label="Zoom out" title="Zoom out"><svg class="v2-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button><button type="button" class="ar-quiet" data-i3-zoom="fit" title="Show every idea">Fit</button><button type="button" class="ar-icon" data-i3-zoom="in" aria-label="Zoom in" title="Zoom in">${icon('plus')}</button></div></div><div class="i3-lanes" data-i3-lanes></div>`;
   $('[data-i3-world]').innerHTML=`<svg class="i3-lines" aria-hidden="true"></svg>`+cards.map(c=>c.series?boxHtml(c,places[c.key]):cardHtml(c.ideas[0],{at:places[c.key]})).join('')+(cards.length?'':`<p class="i3-none">${ideas().length?'Nothing here with this filter.':'Your ideas gather here. Say or type the first one above.'}</p>`);
   $('[data-i3-lanes]').innerHTML=STAGES.map(laneHtml).join('');
   if(!kept.view||kept.view.auto)fit();else applyView();
   paintLines();
  }
  const rectOf=n=>({x:n.offsetLeft,y:n.offsetTop,w:n.offsetWidth,h:n.offsetHeight});
  const cardNode=key=>[...el.querySelectorAll('[data-i3-world] [data-i3-key]')].find(n=>n.dataset.i3Key===key);
  function paintLines(live=null){
   const svg=$('.i3-lines');if(!svg)return;const seen=new Set(),out=[];
   for(const l of kept.data.links){
    const a=find(l.a),b=find(l.b);if(!a||!b)continue;const ka=cardKey(a),kb=cardKey(b),id=[ka,kb].sort().join('\u0000');if(ka===kb||seen.has(id))continue;seen.add(id);
    const na=cardNode(ka),nb=cardNode(kb);if(na&&nb)out.push(`<path d="${linePath(rectOf(na),rectOf(nb))}"${l.status==='proposed'?' class="soft"':''}/>`);
   }
   if(live)out.push(`<path class="live" d="M${live.x1} ${live.y1}L${live.x2} ${live.y2}"/>`);
   svg.innerHTML=out.join('');
  }
  function paintList(){
   const all=visible(),n=k=>cardsOf(all.filter(i=>i.stage===k)).length,cards=cardsOf(all.filter(i=>i.stage===kept.lane));
   const one=i=>`<a class="i3-item${i.id===S.fresh?' fresh':''}" href="${esc(hrefOf(i.id))}" data-i3-idea="${esc(i.id)}">${photo(i,'side')||'<span class="i3-ph none side">Add a photo</span>'}<span><b>${i.series?i.series.part+'. ':''}${esc(i.name)}</b><small>${esc(lineOf(i))}</small></span></a>`;
   body.innerHTML=`<div class="i3-stages" role="group" aria-label="Where they stand">${STAGES.map(([k,name])=>`<button type="button" class="ar-tab" data-i3-tab="${k}" aria-pressed="${k===kept.lane}">${name}${n(k)?`<small>${n(k)}</small>`:''}</button>`).join('')}</div><div class="i3-list">${cards.map(c=>c.series?`<section class="i3-set"><h2>${esc(c.series)}</h2>${c.ideas.map(one).join('')}</section>`:one(c.ideas[0])).join('')||`<p class="i3-quiet">${{idea:'Nothing here yet. Say or type an idea above.',drafting:'Nothing being drafted. Open an idea and choose Drafting.'}[kept.lane]||EMPTY[kept.lane]+'.'}</p>`}</div>`;
  }

  // ---------- the canvas: where it stands ----------
  const canvas=()=>$('[data-i3-canvas]');
  function applyView(){const w=$('[data-i3-world]');if(w&&kept.view)w.style.transform=`translate(${kept.view.x}px,${kept.view.y}px) scale(${kept.view.k})`;}
  /** Everything in sight; when the board opens it stays large enough to read, and he pans to the rest. */
  function fit(least=.75){
   const nodes=[...el.querySelectorAll('[data-i3-world] [data-i3-key]')].map(rectOf),c=canvas();if(!c)return;
   if(!nodes.length||!c.clientWidth){kept.view={x:0,y:0,k:1,auto:true};return applyView();}
   const x0=Math.min(...nodes.map(r=>r.x)),y0=Math.min(...nodes.map(r=>r.y)),x1=Math.max(...nodes.map(r=>r.x+r.w)),y1=Math.max(...nodes.map(r=>r.y+r.h)),pad=20;
   const k=Math.max(least,Math.min(1,(c.clientWidth-2*pad)/(x1-x0),(c.clientHeight-2*pad)/(y1-y0)));
   kept.view={k,x:Math.round(Math.max(pad,(c.clientWidth-(x1-x0)*k)/2)-x0*k),y:Math.round(pad-y0*k),auto:true};applyView();
  }
  function zoom(by,cx,cy){
   const c=canvas(),v=kept.view;if(!c||!v)return;const k=Math.max(.35,Math.min(2,v.k*by)),px=cx??c.clientWidth/2,py=cy??c.clientHeight/2;
   kept.view={k,x:px-(px-v.x)*k/v.k,y:py-(py-v.y)*k/v.k};applyView();
  }
  /** Bring one card into sight, moving the canvas as little as it can. */
  function show(id){
   const i=find(id);if(!i)return;
   if(!wide)return el.querySelector(`[data-i3-idea="${id}"]`)?.scrollIntoView?.({block:'nearest'});
   const n=cardNode(cardKey(i)),c=canvas(),v=kept.view;if(!n||!c||!v)return;
   const r=rectOf(n),room=panel.hidden?0:panel.offsetWidth,left=r.x*v.k+v.x,top=r.y*v.k+v.y,w=r.w*v.k,h=r.h*v.k;
   const dx=left<12?12-left:left+w>c.clientWidth-room-12?Math.max(12-left,c.clientWidth-room-12-left-w):0,dy=top<12?12-top:top+h>c.clientHeight-12?Math.max(12-top,c.clientHeight-12-top-h):0;
   if(dx||dy){kept.view={k:v.k,x:v.x+dx,y:v.y+dy};applyView();}
  }

  // ---------- moving things by hand: a card, a lane row, a line, the canvas itself ----------
  function down(e){
   if(!wide||e.button||S.drag||e.target.closest('button,input'))return;
   const dotted=e.target.closest('[data-i3-dot]'),inLane=e.target.closest('.i3-row'),card=e.target.closest('[data-i3-world] [data-i3-key]'),c=canvas();
   if(!dotted&&!inLane&&!card&&!e.target.closest('[data-i3-canvas]'))return;
   const node=inLane||card,box=node?.getBoundingClientRect();
   S.drag={kind:dotted?'line':node?'card':'pan',id:e.pointerId,node,idea:node?.dataset.i3Idea,key:card?.dataset.i3Key,sx:e.clientX,sy:e.clientY,ox:box?e.clientX-box.left:0,oy:box?e.clientY-box.top:0,view:{...kept.view},cr:c.getBoundingClientRect(),moved:false,ghost:null};
   if(S.drag.kind!=='card')e.preventDefault();
   root.addEventListener('pointermove',moveTo);root.addEventListener('pointerup',up);root.addEventListener('pointercancel',cancel);
  }
  const world=(d,x,y)=>({x:(x-d.cr.left-kept.view.x)/kept.view.k,y:(y-d.cr.top-kept.view.y)/kept.view.k});
  const under=(x,y,q)=>doc.elementsFromPoint?.(x,y).map(n=>n.closest?.(q)).find(n=>n&&el.contains(n))||null;
  function mark(node){for(const n of el.querySelectorAll('.i3-over'))if(n!==node)n.classList.remove('i3-over');node?.classList.add('i3-over');}
  function moveTo(e){
   const d=S.drag;if(!d||e.pointerId!==d.id)return;
   if(!d.moved){if(Math.hypot(e.clientX-d.sx,e.clientY-d.sy)<5)return;d.moved=true;el.classList.add('i3-dragging');
    if(d.kind==='card'){const g=d.node.cloneNode(true),b=d.node.getBoundingClientRect(),k=d.key?kept.view.k:1;g.removeAttribute('data-i3-key');g.removeAttribute('data-i3-idea');g.classList.add('i3-ghost');g.style.cssText=`width:${b.width/k}px;transform-origin:0 0`;d.k=k;d.ghost=g;el.append(g);d.node.classList.add('i3-lifted');}}
   if(d.kind==='pan'){kept.view={k:d.view.k,x:d.view.x+e.clientX-d.sx,y:d.view.y+e.clientY-d.sy};return applyView();}
   if(d.kind==='line'){const r=rectOf(d.node),p=world(d,e.clientX,e.clientY),t=under(e.clientX,e.clientY,'[data-i3-world] [data-i3-key]');mark(t&&t!==d.node?t:null);return paintLines({x1:r.x+r.w/2,y1:r.y+r.h,x2:p.x,y2:p.y});}
   d.ghost.style.transform=`translate(${e.clientX-d.ox}px,${e.clientY-d.oy}px) scale(${d.k})`;
   mark(under(e.clientX,e.clientY,'[data-i3-lane]'));
  }
  function end(){
   const d=S.drag;S.drag=null;root.removeEventListener('pointermove',moveTo);root.removeEventListener('pointerup',up);root.removeEventListener('pointercancel',cancel);
   d?.ghost?.remove();d?.node?.classList.remove('i3-lifted');mark(null);el.classList.remove('i3-dragging');
   if(d?.moved){S.quiet=true;setTimeout(()=>{S.quiet=false;},0);}
   return d;
  }
  const settle=()=>{if(S.stale){S.stale=false;paint();}};
  const cancel=()=>{end();if(kept.data&&wide)paintLines();settle();};
  function up(e){
   const d=S.drag;if(!d||e.pointerId!==d.id)return;
   const lane=d.moved&&d.kind==='card'?under(e.clientX,e.clientY,'[data-i3-lane]'):null,row=lane?under(e.clientX,e.clientY,'.i3-row'):null,target=d.moved&&d.kind==='line'?under(e.clientX,e.clientY,'[data-i3-world] [data-i3-key]'):null;
   end();S.stale=false;
   if(!d.moved){if(d.kind==='pan'&&S.open)close();return;}
   if(d.kind==='line'){if(target&&target!==d.node)link(d.idea,target.dataset.i3Idea);else paint();return;}
   if(lane){
    const b=row&&row!==d.node?row.getBoundingClientRect():null,rows=[...lane.querySelectorAll('.i3-row')].filter(n=>n!==d.node),next=b?(e.clientY<b.top+b.height/2?row:rows[rows.indexOf(row)+1]):null;
    if(next||find(d.idea)?.stage!==lane.dataset.i3Lane)move(d.idea,lane.dataset.i3Lane,next?.dataset.i3Idea||null);else paint();return;
   }
   if(d.key){const inside=e.clientX>d.cr.left&&e.clientX<d.cr.right&&e.clientY>d.cr.top&&e.clientY<d.cr.bottom;if(inside){const p=world(d,e.clientX-d.ox,e.clientY-d.oy);if(kept.view)kept.view.auto=false;place(d.key,Math.round(p.x),Math.round(p.y));return;}}
   paint();
  }

  // ---------- the open idea ----------
  function open(id){
   if(S.open===id&&!panel.hidden)return;
   S.open=id;S.detail=null;const url=hrefOf(id);
   if(S.pushed)root.history.replaceState(null,'',url);else{root.history.pushState(null,'',url);S.pushed=true;}
   paint();if(wide)show(id);panel.scrollTop=0;panel.querySelector('[data-i3-close]')?.focus({preventScroll:true});readDetail(id);
  }
  function close(){
   if(!S.open)return;const id=S.open;S.open=null;S.detail=null;if(S.pushed)root.history.back();else root.history.replaceState(null,'',hrefOf(null));
   S.pushed=false;panel.innerHTML='';panel.hidden=true;paint();el.querySelector(`[data-i3-body] [data-i3-idea="${id}"]`)?.focus({preventScroll:true});
  }
  async function readHeld(id){try{const r=await v2.call('moments',{ideaId:id});if(S.open===id&&!S.gone){S.held={id,n:r.moments.length,seconds:r.moments.reduce((t,m)=>t+m.seconds,0)};paintPanel();}}catch{/* the page itself says what is wrong */}}
  async function readDetail(id){void readHeld(id);try{const t=await v2.call('research-topics.read',{id});if(S.open===id&&!S.gone){S.detail=t;paintPanel();}}catch{/* the panel already shows what the board knows */}}
  const pressed=(on,attr,label)=>`<button type="button" class="ar-chip" ${attr} aria-pressed="${on}">${esc(label)}</button>`;
  /** The artwork an idea is about: its name, opening its page on the art site when the site has one. */
  function pieceHtml(i){
   const at=works.pageOf(i.piece);
   return i.piece?`<div class="i3-f"><span>Piece</span><ul class="i3-links i3-piece"><li>${at?`<a href="${esc(at)}" target="_blank" rel="noopener" data-i3-out>${esc(i.piece.name)}</a>`:`<b>${esc(i.piece.name)}</b>`}<button type="button" class="ar-icon" data-i3-unpiece aria-label="${esc('Take away '+i.piece.name)}">${icon('close')}</button></li></ul></div>`
    :`<label class="i3-f"><span>Piece</span><input data-i3-piece data-i3-hold="piece" maxlength="120" list="i3-works" autocomplete="off" placeholder="The artwork it is about"><datalist id="i3-works">${works.names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist></label>`;
  }
  /** Where the finished video is: asked for once a video or a reel is posted, and kept in sight while there is one. */
  function videoHtml(i){
   if(i.videoLink)return `<div class="i3-f"><span>Finished video</span><ul class="i3-links i3-piece"><li><a href="${esc(i.videoLink)}" target="_blank" rel="noopener" data-i3-out>${esc(i.videoLink.replace(/^https:\/\/(www\.)?/,''))}</a><button type="button" class="ar-icon" data-i3-unvideo aria-label="Take away the video link">${icon('close')}</button></li></ul></div>`;
   return i.stage==='posted'&&(i.forms.includes('video')||i.forms.includes('reel'))?`<label class="i3-f"><span>Finished video</span><input type="url" data-i3-video data-i3-hold="video" maxlength="500" autocomplete="off" placeholder="Paste its link"></label>`:'';
  }
  function paintPanel(){
   const i=S.open&&find(S.open);
   if(!i){panel.hidden=true;panel.innerHTML='';return;}
   // Words he is in the middle of, and a button he is pressing, are never drawn over; the panel is drawn again after.
   if(!panel.hidden&&panel.dataset.idea===i.id&&(S.pressing||(panel.contains(doc.activeElement)&&/^(INPUT|TEXTAREA)$/.test(doc.activeElement.tagName)&&doc.activeElement.type!=='file'))){S.waiting=true;return;}
   const at=panel.scrollTop,held=panel.contains(doc.activeElement)?doc.activeElement.getAttribute('data-i3-hold'):null;S.waiting=false;
   const links=kept.data.links.filter(l=>l.a===i.id||l.b===i.id).map(l=>({...l,other:find(l.a===i.id?l.b:l.a)})),free=ideas().filter(x=>x.id!==i.id&&!links.some(l=>l.other===x)&&!(i.series&&x.series?.name===i.series.name));
   const names=[...new Set(ideas().filter(x=>x.series).map(x=>x.series.name))],sound=(S.detail?.sources||[]).filter(s=>/audio|record/i.test(s.kind||''));
   panel.hidden=false;panel.dataset.idea=i.id;panel.setAttribute('aria-label',i.name);
   panel.innerHTML=`<header><span class="i3-quiet">${esc(i.stream)} idea</span><button type="button" class="ar-icon" data-i3-close data-i3-hold="close" aria-label="Close">${icon('close')}</button></header>
 <div class="i3-photos">${i.photos[0]?`<span class="i3-ph big"><img src="${esc(blob(i.photos[0]))}" alt="${esc('Photo for '+i.name)}"></span>`:''}
  ${i.photos.length>1?`<div class="i3-strip">${i.photos.slice(1).map(p=>`<button type="button" class="i3-thumb" data-i3-front="${esc(p)}" aria-label="Put this photo in front" title="Put this photo in front"><img src="${esc(blob(p))}" alt=""></button>`).join('')}</div>`:''}
  <div class="i3-acts"><label class="ar-secondary i3-file">${icon('photo')}${i.photos.length?'Add photos':'Add a photo'}<input type="file" accept="image/*" multiple data-i3-files></label>${i.photos.length?`<button type="button" class="ar-quiet" data-i3-unphoto="${esc(i.photos[0])}" data-i3-hold="unphoto">Take this one off</button>`:''}</div></div>
 <a class="ar-primary i3-own" href="${esc(v2.href('idea/:id',{id:i.id}))}" data-i3-hold="own">Open this idea</a>${S.held?.id===i.id&&S.held.n?`<small class="i3-quiet i3-held">${S.held.n===1?'1 moment':S.held.n+' moments'}, ${v2.shared.moments.long(S.held.seconds)}</small>`:''}
 <label class="i3-f"><span>Idea</span><textarea rows="2" maxlength="200" data-i3-text="name">${esc(i.name)}</textarea></label>
 <label class="i3-f"><span>Angle</span><textarea rows="3" maxlength="280" data-i3-text="note" placeholder="What it is really about, in a line">${esc(i.note)}</textarea></label>
 ${sound.map(s=>`<audio controls preload="none" src="${esc(blob(s.id))}" aria-label="What you said"></audio>`).join('')}
 ${pieceHtml(i)}
 <div class="i3-f" role="group" aria-label="Becomes"><span>Becomes</span><div class="i3-chips">${FORMS.map(([k,n])=>pressed(i.forms.includes(k),`data-i3-becomes="${k}" data-i3-hold="f-${k}"`,n)).join('')}</div></div>
 <div class="i3-f" role="group" aria-label="Where it stands"><span>Where it stands</span><div class="i3-chips">${STAGES.map(([k,n])=>pressed(i.stage===k,`data-i3-stage="${k}" data-i3-hold="s-${k}"`,n)).join('')}</div>${i.series?`<small class="i3-quiet">All of ${esc(i.series.name)} moves together.</small>`:''}</div>${videoHtml(i)}
 <div class="i3-f" role="group" aria-label="Kind"><span>Kind</span><div class="i3-chips">${kept.data.streams.map(s=>pressed(i.stream===s,`data-i3-kind="${esc(s)}" data-i3-hold="k-${esc(s)}"`,s)).join('')}</div></div>
 <form class="i3-f" data-i3-series><span>Series</span><div class="i3-ser"><input name="name" maxlength="80" list="i3-series" autocomplete="off" aria-label="Series name" placeholder="None" value="${esc(i.series?.name||'')}"><datalist id="i3-series">${names.map(n=>`<option value="${esc(n)}">`).join('')}</datalist><input name="part" type="number" min="1" max="99" aria-label="Part" placeholder="Part" value="${i.series?.part||''}"></div></form>
 <div class="i3-f"><span>Touches</span>${links.length?`<ul class="i3-links">${links.map(l=>`<li><a href="${esc(hrefOf(l.other.id))}" data-i3-idea="${esc(l.other.id)}">${esc(l.other.name)}</a>${l.status==='proposed'?`<button type="button" class="ar-quiet" data-i3-keepline="${esc(l.other.id)}">Keep</button>`:''}<button type="button" class="ar-icon" data-i3-unlink="${esc(l.other.id)}" aria-label="${esc('Take away the line to '+l.other.name)}">${icon('close')}</button>${l.note?`<small class="i3-quiet">${esc(l.note)}</small>`:''}</li>`).join('')}</ul>`:''}
  ${free.length?`<select data-i3-join data-i3-hold="join" aria-label="Join to another idea"><option value="">Join to another idea</option>${free.map(x=>`<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('')}</select>`:''}</div>
 <footer>${i.usedIn.map(u=>`<a class="ar-secondary" href="${esc(v2.href('subject/:id',{id:u.parentStudyId}))}">Open ${esc(u.title)}</a>`).join('')}<a class="ar-secondary" href="${esc(v2.href('research/topic/:id',{id:i.id}))}">Open in Research</a>${v2.isHuman()?`${i.status==='proposed'?'<button type="button" class="ar-secondary" data-i3-keep data-i3-hold="keep">Keep</button>':''}<button type="button" class="ar-quiet" data-i3-letgo data-i3-hold="letgo">Let it go</button>`:''}</footer>`;
   panel.scrollTop=at;if(held)panel.querySelector(`[data-i3-hold="${held}"]`)?.focus({preventScroll:true});
  }
  async function addPhotos(id,files){
   const list=[...files].filter(f=>f.type.startsWith('image/')||/\.(heic|jpe?g|png|webp)$/i.test(f.name));if(!list.length)return;
   const saved=[];say(list.length===1?'Saving the photo.':'Saving '+list.length+' photos.');
   for(const f of list)try{const r=await v2.upload(f,{name:f.name||'Photo.jpg'}).done;if(!r?.source?.id)throw new Error(r?.error);saved.push(r.source.id);}catch(error){say((f.name||'A photo')+' was not added. '+(error?.message||''),{tone:'bad'});}
   if(!saved.length)return;const i=find(id);if(!i)return;
   if(await saveIdea(id,{photos:[...new Set([...i.photos,...saved])]}))say(saved.length===1?'Photo added.':saved.length+' photos added.',{tone:'good'});
  }
  async function toStream(id,stream){
   const had=ideas().find(i=>i.stream===stream);
   await change(async()=>{
    const {groups}=await v2.call('research-topics.groups'),g=groups.find(x=>x.folder[0]==='Ideas'&&x.folder[1]===stream)||await v2.call('research-topics.group.save',{name:stream+' ideas',folder:['Ideas',stream],expectedRevision:0});
    return v2.call('research-topics.save',{id,...v2.expect(find(id)),groupId:g.id});
   },()=>{const i=find(id);if(i)i.stream=stream;});return had;
  }
  function speak(){
   v2.capture({view:'speak',onSaved:async source=>{
    const id=await add({sourceId:source.id,name:'Spoken idea, '+new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})});
    if(id&&!S.gone){open(id);const n=panel.querySelector('[data-i3-text="name"]');n?.focus();n?.select?.();}
   }});
  }

  // ---------- events ----------
  el.addEventListener('pointerdown',down);
  panel.addEventListener('pointerdown',()=>{S.pressing=true;});
  const released=()=>{if(S.pressing)setTimeout(()=>{S.pressing=false;if(S.waiting&&!S.gone)paintPanel();},0);};
  root.addEventListener('pointerup',released);root.addEventListener('pointercancel',released);
  el.addEventListener('click',e=>{
   if(S.quiet){e.preventDefault();e.stopPropagation();return;}
   const b=e.target.closest('button,a,[data-i3-idea]');if(!b)return;const d=b.dataset,id=S.open;
   if('i3Stream' in d){kept.stream=d.i3Stream;if(kept.view)kept.view.auto=true;return paint();}
   if('i3Form' in d){kept.form=kept.form===d.i3Form?'':d.i3Form;if(kept.view)kept.view.auto=true;return paint();}
   if('i3Mic' in d)return speak();
   if('i3Retry' in d)return void load();
   if('i3Tab' in d){kept.lane=d.i3Tab;return paint();}
   if('i3More' in d){kept.more.has(d.i3More)?kept.more.delete(d.i3More):kept.more.add(d.i3More);paint();return el.querySelector(`[data-i3-more="${d.i3More}"]`)?.focus({preventScroll:true});}
   if('i3Zoom' in d)return d.i3Zoom==='fit'?fit(.35):zoom(d.i3Zoom==='in'?1.2:1/1.2);
   if(b.classList.contains('i3-own')||b.classList.contains('i3-recs'))return;
   if('i3Out' in d)return;
   if('i3Close' in d)return close();
   if('i3Unpiece' in d)return void saveIdea(id,{piece:null});
   if('i3Unvideo' in d)return void saveIdea(id,{videoLink:null});
   if('i3Front' in d){const i=find(id);return void saveIdea(id,{photos:[d.i3Front,...i.photos.filter(p=>p!==d.i3Front)]});}
   if('i3Unphoto' in d)return void saveIdea(id,{photos:find(id).photos.filter(p=>p!==d.i3Unphoto)});
   if('i3Becomes' in d){const f=find(id).forms;return void saveIdea(id,{forms:FORMS.map(([k])=>k).filter(k=>k===d.i3Becomes?!f.includes(k):f.includes(k))});}
   if('i3Stage' in d)return void move(id,d.i3Stage);
   if('i3Kind' in d)return void toStream(id,d.i3Kind);
   if('i3Keepline' in d)return void link(id,d.i3Keepline);
   if('i3Unlink' in d)return void link(id,d.i3Unlink,{remove:true});
   if('i3Keep' in d)return void change(()=>v2.call('research-topics.keep',{id,...v2.expect(find(id))}));
   if('i3Letgo' in d)return void letGo(id);
   if(d.i3Idea&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey){e.preventDefault();open(d.i3Idea);}
  });
  el.addEventListener('submit',e=>{
   e.preventDefault();
   if(e.target.matches('[data-i3-say]')){const f=e.target.elements.words,words=f.value.trim();if(!words)return;f.value='';void add({words}).then(id=>{if(!id&&!f.value)f.value=words;});}
   else if(e.target.matches('[data-i3-series]'))doc.activeElement?.blur?.();
  });
  el.addEventListener('change',e=>{
   const t=e.target,id=S.open;
   if(t.matches('[data-i3-files]')){const files=[...t.files];t.value='';return void addPhotos(id,files);}
   if(t.matches('[data-i3-join]')){if(t.value)link(id,t.value);return;}
   if(t.matches('[data-i3-text]')){const k=t.dataset.i3Text,value=t.value.replace(/\s+/g,' ').trim(),i=find(id);if(!i||value===i[k])return;if(k==='name'&&!value){t.value=i.name;return;}return void saveIdea(id,{[k]:value});}
   if(t.matches('[data-i3-piece]')){const piece=works.pieceOf(t.value);if(piece)void saveIdea(id,{piece});return;}
   if(t.matches('[data-i3-video]')){const typed=t.value.trim();if(typed)void saveIdea(id,{videoLink:/^https?:\/\//i.test(typed)?typed.replace(/^http:/i,'https:'):'https://'+typed});return;}
   const form=t.closest('[data-i3-series]');
   if(form){const i=find(id),name=form.elements.name.value.trim(),used=ideas().filter(x=>x.series?.name===name&&x.id!==id).map(x=>x.series.part),part=Number(form.elements.part.value)||Math.max(0,...used)+1;
    if(name===(i.series?.name||'')&&part===i.series?.part)return;if(!name&&!i.series)return;
    void saveIdea(id,{series:name?{name,part}:null});}
  });
  el.addEventListener('focusout',()=>setTimeout(()=>{if(S.waiting&&!S.gone)paintPanel();},0));
  el.addEventListener('focusin',e=>{const n=e.target.closest?.('[data-i3-world] [data-i3-key]');if(n&&!S.drag){const c=canvas();c.scrollTop=c.scrollLeft=0;if(e.target.matches(':focus-visible'))show(e.target.dataset.i3Idea);}});
  el.addEventListener('keydown',e=>{
   if(e.key==='Escape'){if(S.drag)cancel();else if(S.open&&!e.target.closest('[data-i3-say]'))close();}
   else if(e.key==='Enter'&&e.target.matches?.('textarea[data-i3-text],[data-i3-piece],[data-i3-video]')&&!e.isComposing){e.preventDefault();e.target.blur();}
  });
  el.addEventListener('wheel',e=>{
   const c=e.target.closest?.('[data-i3-canvas]');if(!c||!kept.view)return;e.preventDefault();
   if(e.ctrlKey||e.metaKey){const r=c.getBoundingClientRect();zoom(Math.exp(-e.deltaY*.01),e.clientX-r.left,e.clientY-r.top);}
   else{kept.view={k:kept.view.k,x:kept.view.x-e.deltaX,y:kept.view.y-e.deltaY};applyView();}
  },{passive:false});
  // A photo dropped on a card goes to that idea.
  const files=e=>[...(e.dataTransfer?.types||[])].includes('Files'),cardAt=e=>e.target.closest?.('[data-i3-body] [data-i3-idea],[data-i3-panel]');
  el.addEventListener('dragover',e=>{if(files(e)){e.preventDefault();mark(cardAt(e));}});
  el.addEventListener('dragleave',e=>{if(!el.contains(e.relatedTarget))mark(null);});
  el.addEventListener('drop',e=>{if(!files(e))return;e.preventDefault();mark(null);const n=cardAt(e),id=n?.dataset.i3Idea||n?.dataset.idea;if(id)void addPhotos(id,e.dataTransfer.files);else say('Drop the photo on the idea it belongs to.');});
  // A photo this browser cannot draw leaves its place, not a broken picture.
  el.addEventListener('error',e=>{if(e.target.tagName==='IMG'&&e.target.closest('.i3-ph')){const p=e.target.closest('.i3-ph');p.classList.add('none');p.textContent=p.classList.contains('thumb')?'':'This photo cannot be shown here';}},true);

  const resized=()=>{const now=wideNow();if(now!==wide){wide=now;body.innerHTML='';paint();}else if(wide&&kept.view?.auto){fit();}};
  root.addEventListener('resize',resized);
  let later=0;ctx.on({kinds:['ideas*','research-topics*']},()=>{clearTimeout(later);later=setTimeout(()=>{void chain.then(()=>S.gone?null:load());},150);});
  ctx.on({},e=>{if(e?.reset)void load();});
  paint();if(S.open)readDetail(S.open);
  return {ready:load().then(()=>{if(S.open&&find(S.open)&&!S.gone)show(S.open);void pickUp();}),leave(){S.gone=true;clearTimeout(later);end();root.removeEventListener('resize',resized);root.removeEventListener('pointerup',released);root.removeEventListener('pointercancel',released);}};
 }
 v2.shared.ideas=Object.freeze({formsSay,cardsOf,layout,linePath,shown,kept});
})(window.v2);
