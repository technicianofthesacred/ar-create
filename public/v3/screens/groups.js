/* Version three: Groups. Moments he puts together under a name of his own, and what one moment touches: the ideas it is in,
   the recording it came from, the moments he linked it to. One moment is in the middle and everything it touches is around
   it, with a line that says how. What an assistant suggests is drawn broken and waits for his Keep or Not this. Built from
   the drawing he liked on 25 December 2026. "Groups" is a working name. The record is runtime/services/moment-groups.mjs. */
(function(v2){
 'use strict';
 const M=v2.shared.moments,{esc,icon,say,undo}=v2.ui,root=window,doc=document;
 const kept={moments:null,board:null},SAID='same thought',AROUND=3;
 const short=(text,n=90)=>text.length>n?text.slice(0,n).replace(/\s+\S*$/,'')+'…':text;
 const hrefOf=(id,moment)=>v2.href('groups/:id',{id},moment?{moment}:null);
 const render=()=>`<div class="v3-moments m3-two m3-groups" data-m3-groups><aside class="m3-side" aria-label="Groups"><header><h1>Groups</h1><a class="ar-quiet" href="${esc(v2.href('recordings'))}">Recordings</a></header><div class="m3-jobs" data-m3-list></div></aside><section class="m3-map" data-m3-map></section><aside class="m3-about" data-m3-about aria-label="This moment" hidden></aside></div>`;
 const mount=(el,ctx)=>{const s=screen(el.querySelector('[data-m3-groups]'),ctx);ctx.leaveGroups=s.leave;return s.ready;},unmount=(el,ctx)=>ctx.leaveGroups?.();
 v2.screen({id:'groups',title:'Groups',route:'groups',render,mount,unmount});
 v2.screen({id:'group',title:'Group',route:'groups/:id',render,mount,unmount});

 function screen(el,ctx){
  const $=q=>el.querySelector(q),map=$('[data-m3-map]'),about=$('[data-m3-about]'),his=v2.isHuman(),S={gone:false};
  el.classList.toggle('open',!!ctx.params.id);
  const player=M.player({changed:tone,missing:()=>say('The sound of this recording is not here, only its words.',{tone:'warn'})});
  const all=()=>kept.moments,momentOf=id=>all().moments.find(m=>m.id===id),ideaOf=id=>kept.board.ideas.find(i=>i.id===id);
  const group=()=>all().groups.find(g=>g.id===(ctx.params.id||all().groups[0]?.id))||null;
  const now=()=>momentOf(ctx.query.moment)||momentOf(group()?.moments[0])||null;

  // ---------- what one moment touches ----------
  function around(m){
   const r=all(),out={ideas:m.ideas.map(ideaOf).filter(Boolean).map(i=>({kind:'Idea',name:i.name,photo:i.photos[0],href:v2.href('idea/:id',{id:i.id}),says:'in the idea'})),
    linked:r.links.filter(l=>l.a===m.id||l.b===m.id).map(l=>{const o=momentOf(l.a===m.id?l.b:l.a);return {kind:o.speaker||o.recording,words:o.words,id:o.id,link:l.id,why:l.why,says:SAID};}),
    maybe:r.suggestions.filter(s=>s.kind!=='group'&&(s.momentId===m.id||s.otherId===m.id)).map(s=>{
     if(s.kind==='idea'){const i=ideaOf(s.ideaId);return i&&{suggestion:s,kind:'Idea',name:i.name,photo:i.photos[0],href:v2.href('idea/:id',{id:i.id}),says:'might fit'};}
     const o=momentOf(s.momentId===m.id?s.otherId:s.momentId);return {suggestion:s,kind:o.speaker||o.recording,words:o.words,id:o.id,says:'might fit'};}).filter(Boolean)};
   out.recording={kind:'Recording',name:m.recording,href:v2.href('recordings/:id',{id:m.jobId},{moment:m.id}),says:'came from'};return out;
  }
  const goTo=n=>n.href||hrefOf(group()?.id||'',n.id);
  const node=n=>`<a class="m3-node${n.suggestion?' maybe':''}" data-says="${esc(n.says)}" href="${esc(goTo(n))}">${n.photo?`<img src="${esc(M.blob(n.photo))}" alt="">`:''}<span><small>${esc(n.kind)}</small>${n.words?`<q>${esc(short(n.words))}</q>`:`<b>${esc(n.name)}</b>`}</span></a>`;

  // ---------- the page ----------
  function paintList(){
   const r=all(),g=group(),waiting=r.suggestions.filter(s=>s.kind==='group');
   $('[data-m3-list]').innerHTML=r.groups.map(x=>`<a class="m3-job" href="${esc(hrefOf(x.id))}"${x===g?' aria-current="page"':''}><span><b>${esc(x.name)}</b></span><time>${x.moments.length}</time></a>`).join('')
    +(his?'<div class="m3-new"><button type="button" class="ar-secondary" data-m3-newgroup>New group</button></div>':'')
    +(waiting.length?`<h2 class="m3-found">AI found these together</h2>${waiting.map(s=>`<div class="m3-maybe"><b>${esc(s.name)}</b><p>${esc(s.why)}</p><small>${M.count(s.moments.length,'moment')}, ${M.count(new Set(s.moments.map(id=>momentOf(id)?.jobId)).size,'recording')}</small>${answers(s,'Keep')}</div>`).join('')}`:'');
  }
  const answers=(s,yes)=>his?`<div><button type="button" class="ar-secondary" data-m3-yes="${esc(s.id)}">${yes}</button><button type="button" class="ar-quiet" data-m3-no="${esc(s.id)}">Not this</button></div>`:'';
  function paintMap(){
   const g=group(),m=now();about.hidden=!m;
   if(!g){map.innerHTML=`<div class="m3-hollow"><h2>${ctx.params.id?'This group is not here':'No groups yet'}</h2><p class="m3-quiet">${ctx.params.id?'It may have been let go, or the link is old.':'Put moments from any recording together under a name of your own.'}</p></div>`;ctx.setTitle('Groups');return;}
   ctx.setTitle(g.name);const at=m?g.moments.indexOf(m.id):-1,n=g.moments.length,step=(d,name,sign)=>g.moments[at+d]&&at>=0?`<a class="ar-icon" href="${esc(hrefOf(g.id,g.moments[at+d]))}" aria-label="${name}">${icon(sign)}</a>`:`<span class="ar-icon" aria-hidden="true"></span>`;
   const head=`<a class="ar-quiet m3-back" href="${esc(v2.href('groups'))}">${icon('back')}Groups</a><header class="m3-mhead"><h2>${esc(g.name)}</h2>${his?'<button type="button" class="ar-quiet" data-m3-rename>Change</button>':''}<span class="m3-grow"></span>${n>1&&m?`<nav aria-label="Moments in this group">${step(-1,'The moment before','right')}<span class="m3-quiet">${at<0?'Not in this group':`Moment ${at+1} of ${n}`}</span>${step(1,'The next moment','right')}</nav>`:''}${his?`<button type="button" class="ar-secondary" data-m3-fill>Add moments</button>`:''}</header>`;
   if(!m){map.innerHTML=head+'<div class="m3-hollow"><p class="m3-quiet">Nothing in this group yet. Add moments you marked in any recording.</p></div>';return;}
   const a=around(m),low=[a.recording,...a.linked,...a.maybe],keep=low.length>AROUND?[a.recording,...(a.maybe.length&&a.linked.length?[a.linked[0],a.maybe[0]]:low.slice(1,AROUND))]:low;
   map.innerHTML=`${head}<div class="m3-web" data-m3-web><svg aria-hidden="true"></svg><div class="m3-ring">${a.ideas.slice(0,AROUND).map(node).join('')}</div><div class="m3-mid" data-m3-row="${esc(m.id)}"><p>${esc(m.words)}</p>${m.note?`<small class="m3-note">${esc(m.note)}</small>`:''}<div class="m3-under"><button type="button" class="ar-icon m3-play" data-m3-play aria-label="Play this moment">${M.PLAY}</button><span class="m3-line"><i></i></span><span class="m3-long">${M.long(m.seconds)}</span></div></div><div class="m3-ring">${keep.map(node).join('')}</div></div>`;
   about.innerHTML=`<p class="m3-quiet">${esc([m.speaker,m.recording,M.clock(m.start)].filter(Boolean).join(', '))}</p>
 <h2>In these groups</h2><div class="m3-chips">${all().groups.filter(x=>x.moments.includes(m.id)).map(x=>`<a class="ar-chip" href="${esc(hrefOf(x.id,m.id))}">${esc(x.name)}</a>`).join('')}${his?'<button type="button" class="ar-secondary" data-m3-into>Add</button>':''}</div>
 <h2>Linked to</h2><ul>${[...a.ideas,a.recording,...a.linked].map(x=>`<li><a href="${esc(goTo(x))}">${esc(x.name||short(x.words,60))}${x.why?`<small>${esc(x.why)}</small>`:''}</a><small>${x.link?'Same thought':x.kind}</small>${x.link&&his?`<button type="button" class="ar-icon" data-m3-unlink="${esc(x.link)}" aria-label="Take this link away" title="Take this link away">${icon('close')}</button>`:''}</li>`).join('')}</ul>${his?'<button type="button" class="ar-secondary" data-m3-tie>Link to something</button>':''}
 ${a.maybe.length?`<h2>AI suggests</h2>${a.maybe.map(x=>`<div class="m3-maybe"><b>${esc(x.name||short(x.words,60))}</b><p>${esc(x.suggestion.why)}</p>${answers(x.suggestion,'Link them')}</div>`).join('')}`:''}`;
   draw();tone(player.state());
  }
  /** The lines, measured from where everything ended up; each says how the two belong together, at its middle. */
  function draw(){
   const web=$('[data-m3-web]'),svg=web?.querySelector('svg');if(!svg)return;const box=web.getBoundingClientRect(),mid=web.querySelector('.m3-mid').getBoundingClientRect();
   svg.setAttribute('viewBox',`0 0 ${Math.max(1,box.width)} ${Math.max(1,box.height)}`);
   svg.innerHTML=[...web.querySelectorAll('.m3-node')].map(n=>{const b=n.getBoundingClientRect(),up=b.top<mid.top,x1=b.left+b.width/2-box.left,y1=(up?b.bottom:b.top)-box.top,c=mid.left+mid.width/2-box.left,x2=c+(x1-c)*Math.min(1,mid.width*.36/Math.max(1,Math.abs(x1-c))),y2=(up?mid.top:mid.bottom)-box.top,x=(x1+x2)/2,y=(y1+y2)/2,says=n.dataset.says,w=says.length*7.2+14;
    return `<line${n.classList.contains('maybe')?' class="maybe"':''} x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><rect x="${x-w/2}" y="${y-11}" width="${w}" height="22"/><text x="${x}" y="${y}">${esc(says)}</text>`;}).join('');
  }
  function paint(){if(S.gone||!all()||!kept.board)return;const held=doc.activeElement,at=held&&el.contains(held)?[...held.attributes].map(a=>a.name).find(n=>n.startsWith('data-m3-')):null;paintList();paintMap();if(at)el.querySelector(`[${at}]`)?.focus({preventScroll:true});}
  function tone(s){if(S.gone)return;const n=$('.m3-mid'),b=n?.querySelector('[data-m3-play]');if(!b)return;const on=s.playing&&s.key===n.dataset.m3Row;b.classList.toggle('on',on);n.style.setProperty('--done',on?s.done:0);b.setAttribute('aria-label',on?'Stop':'Play this moment');}
  async function load(){
   try{const [moments,board]=await Promise.all([v2.call('moments'),v2.call('ideas')]);kept.moments=moments;kept.board=board;paint();}
   catch(error){if(S.gone)return;if(all())say(error?.message||'Your groups could not be read again.',{tone:'bad'});else map.innerHTML=`<div class="m3-hollow"><p class="m3-quiet" role="alert">${esc(error?.message||'Your groups could not be read.')}</p></div>`;}
  }

  // ---------- changes ----------
  const change=async(name,input)=>{const r=await v2.call('moments.'+name,input);kept.moments=r;paint();return r;};
  const attempt=async fn=>{try{return await fn();}catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});return null;}};
  /** A sheet to find things and press them. rows(typed) is what there is; press(id) and make(typed) do the change. */
  function pick({title,find,rows,press,make,none,after}){
   const body=doc.createElement('div');body.className='v3-moments m3-choose';
   body.innerHTML=`<input class="ar-field" type="search" autocomplete="off" maxlength="120" aria-label="${esc(find)}" placeholder="${esc(find)}">${after||''}<div class="m3-ideas"></div>`;
   const sheet=v2.ui.sheet({title,body}),field=body.querySelector('input'),list=body.querySelector('.m3-ideas');let busy=false;
   const draw=()=>{const typed=field.value.replace(/\s+/g,' ').trim(),want=typed.toLocaleLowerCase().split(' '),seen=rows().filter(r=>want.every(w=>(r.name+' '+(r.sub||'')).toLocaleLowerCase().includes(w))).slice(0,80);
    list.innerHTML=seen.map(r=>`<button type="button" class="m3-idea" data-id="${esc(r.id)}"${r.on===undefined?'':` aria-pressed="${r.on}"`}>${r.photo?`<img src="${esc(M.blob(r.photo))}" alt="" loading="lazy">`:''}<span><b>${esc(short(r.name,110))}</b>${r.sub?`<small>${esc(r.sub)}</small>`:''}</span>${r.on?icon('check'):''}</button>`).join('')
     +(make&&typed&&!seen.some(r=>r.name.toLocaleLowerCase()===typed.toLocaleLowerCase())?`<button type="button" class="m3-idea new" data-make>${icon('plus')}<span>New group: <b>${esc(typed)}</b></span></button>`:'')||`<p class="m3-quiet">${esc(none)}</p>`;};
   const act=async fn=>{if(busy)return;busy=true;body.classList.add('busy');await attempt(fn);busy=false;body.classList.remove('busy');draw();};
   field.addEventListener('input',draw);list.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;void act(()=>'make' in b.dataset?make(field.value.trim(),sheet).then(()=>{field.value='';}):press(b.dataset.id,sheet,body));});
   draw();field.focus();return sheet;
  }
  const asRow=m=>({id:m.id,name:m.words,sub:[m.speaker,m.recording].filter(Boolean).join(', ')});
  /** Name a new group, or change the name of this one or let it go. */
  function naming(g){
   const body=doc.createElement('form');body.className='v3-moments m3-choose';
   body.innerHTML=`<input class="ar-field" name="name" maxlength="120" autocomplete="off" aria-label="The group's name" placeholder="A name of your own" value="${esc(g?.name||'')}"><div class="m3-foot">${g?'<button type="button" class="ar-quiet" data-letgo>Let this group go</button>':''}<span class="m3-grow"></span><button type="submit" class="ar-primary">${g?'Save':'Make it'}</button></div>`;
   const sheet=v2.ui.sheet({title:g?'Change this group':'New group',body}),field=body.querySelector('input');field.focus();field.select();
   body.addEventListener('submit',e=>{e.preventDefault();if(!field.value.trim())return field.focus();void attempt(async()=>{const r=await change('group',{name:field.value,...(g?{groupId:g.id}:{})});sheet.close();if(!g)root.location.hash=hrefOf(r.id);});});
   body.querySelector('[data-letgo]')?.addEventListener('click',()=>void attempt(async()=>{await change('group-let-go',{groupId:g.id});sheet.close();root.location.hash=v2.href('groups');undo('“'+g.name+'” let go. Its moments stay marked.',()=>attempt(()=>v2.call('moments.group-let-go',{groupId:g.id,again:true}).then(r=>{kept.moments=r;root.location.hash=hrefOf(g.id);})));}));
  }
  function fill(){
   const id=group().id,has=m=>all().groups.find(g=>g.id===id)?.moments.includes(m);
   pick({title:'Add moments',find:'Find a moment',none:all().moments.length?'No moment has those words.':'Nothing is marked yet. Open a recording and select the words that matter.',rows:()=>all().moments.map(m=>({...asRow(m),on:!!has(m.id)})),press:m=>change(has(m)?'group-take':'group-put',{groupId:id,momentId:m})});
  }
  function putInGroups(){
   const m=now().id,has=id=>all().groups.find(g=>g.id===id)?.moments.includes(m);
   pick({title:'Put in a group',find:'Find a group, or name a new one',none:'No groups yet. Type a name to start one.',rows:()=>all().groups.map(g=>({id:g.id,name:g.name,sub:M.count(g.moments.length,'moment'),on:!!has(g.id)})),press:id=>change(has(id)?'group-take':'group-put',{groupId:id,momentId:m}),make:name=>change('group',{name,momentId:m})});
  }
  function tie(){
   const m=now(),others=()=>{const done=new Set([m.id,...all().links.filter(l=>l.a===m.id||l.b===m.id).flatMap(l=>[l.a,l.b])]);return [...kept.board.ideas.filter(i=>!momentOf(m.id).ideas.includes(i.id)).map(i=>({id:'i:'+i.id,name:i.name,sub:'Idea',photo:i.photos[0]})),...all().moments.filter(x=>!done.has(x.id)).map(x=>({...asRow(x),id:'m:'+x.id}))];};
   pick({title:'Link to something',find:'Find an idea or a moment',none:'Nothing has that name.',rows:others,after:'<input class="ar-field" data-why maxlength="300" autocomplete="off" aria-label="Why two moments belong together" placeholder="Why two moments belong together, if you want to say">',
    press:async(id,sheet,body)=>{const to=id.slice(2);
     if(id[0]==='i'){await change('put',{momentId:m.id,ideaId:to});sheet.close();undo('Put in “'+ideaOf(to).name+'”.',()=>attempt(()=>change('take',{momentId:m.id,ideaId:to})));return;}
     const why=body.querySelector('[data-why]').value.trim(),r=await change('link',{momentId:m.id,otherId:to,...(why?{why}:{})});sheet.close();undo('Linked.',()=>attempt(()=>change('unlink',{linkId:r.id})));}});
  }
  async function reply(id,keep){
   const s=all().suggestions.find(x=>x.id===id),r=await attempt(()=>change('answer',{suggestionId:id,keep}));if(!r)return;
   if(!keep)undo('It will not be suggested again.',()=>attempt(()=>change('answer',{suggestionId:id,again:true})));
   else say(s.kind==='group'?'Kept as a group.':'Linked.',{tone:'good'});
  }
  el.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;const d=b.dataset;
   if('m3Newgroup' in d)return naming(null);if('m3Rename' in d)return naming(group());if('m3Fill' in d)return fill();if('m3Into' in d)return putInGroups();if('m3Tie' in d)return tie();
   if(d.m3Yes)return void reply(d.m3Yes,true);if(d.m3No)return void reply(d.m3No,false);
   if(d.m3Unlink)return void attempt(async()=>{await change('unlink',{linkId:d.m3Unlink});undo('Link taken away.',()=>attempt(()=>change('unlink',{linkId:d.m3Unlink,again:true})));});
   if('m3Play' in d){const m=now();player.toggle({key:m.id,jobId:m.jobId,start:m.start,end:m.end,exact:m.exact});}
  });
  const watch=root.ResizeObserver?new root.ResizeObserver(()=>draw()):null;watch?.observe(map);
  let later=0;const refresh=()=>{clearTimeout(later);later=setTimeout(()=>{if(!S.gone)void load();},250);};
  ctx.on({kinds:['moments*','ideas*','research-topics*','transcript*']},refresh);ctx.on({},e=>{if(e?.reset)refresh();});
  if(all()&&kept.board)paint();else map.innerHTML='<div class="m3-hollow"><p class="m3-quiet" role="status">Reading your groups…</p></div>';
  return {ready:load(),leave(){S.gone=true;clearTimeout(later);watch?.disconnect();player.close();}};
 }
})(window.v2);
