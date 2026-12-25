/* Version three: Research. The list (route research) is version three's own, in the approved look
   (design/2026-11-write/NOTES.md): one centred column, one wide Find field, the views as plain-text tabs with their
   counts, each group a headed piece of paper, and each row the name once, where it comes from, and an arrow. Its
   controls take the app's master classes (ar-primary, ar-secondary, ar-quiet, ar-icon, ar-tab; the Find field is
   h3-find, the master field that holds an icon and a bare input); every other class of the list is r3-, and every rule
   in research.css starts with .v3-research.
   A group (research/group/:id) and a topic (research/topic/:id) are carried over from version two's research.js as they
   are, in version two's look (their rs- styles still come from /v2/screens/research.css), because one file registers
   all three routes and two files may never claim one route. Their redo is a later piece.
   Every record comes from the research-topics commands; nothing here keeps a copy past what it shows. The Find field
   finds exact words. An answer written in sentences is a later piece: findResult() is the one place it is drawn. */
(function(v2){
 'use strict';
 // coss ui's button look (window.coss, from /ui/kit/coss-classes.js) where version three loads it: primary for the
 // main action, outline for ordinary ones, ghost for quiet and icon buttons. Version two does not load the script, so
 // there the classes are empty and every button keeps its own look.
 const coss=o=>{try{return window.coss.button(o);}catch{return '';}};
 const CP=coss({variant:'default',size:'sm'}),CB=coss({variant:'outline',size:'sm'}),CQ=coss({variant:'ghost',size:'sm'}),CI=coss({variant:'ghost',size:'icon-sm'});
 const {esc,icon,say,undo,sheet}=v2.ui;
 const topicHref=id=>v2.href('research/topic/:id',{id}),groupHref=id=>v2.href('research/group/:id',{id});
 const VIEWS={week:'Made for you this week',saying:'Has something to read',none:'Not in a group',gone:'Let go'};
 const ORIGIN_KIND={conversation:'talk','fact-check':'check',saved:'saves',note:'note',started:'you',subject:'subject',library:'library'};
 const plural=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const fail=error=>say(error?.message||'That could not be done. Nothing was changed.',{tone:'bad'});
 const origin=o=>o?.say?`<span class="rs-or"><i data-k="${esc(ORIGIN_KIND[o.kind]||'library')}" aria-hidden="true"></i><span>${esc(o.say)}</span></span>`:'';
 const stateMark=t=>t.stateSay?`<em class="rs-state${t.state==='quiet'?' quiet':t.state==='ready'?' ready':''}">${esc(t.stateSay)}</em>`:'';
 /* Small kind icons for a source (the shell's set has none for these); drawn the same way as its own. */
 const KIND_PATH={mic:'M9 3h6v11H9zM5 11a7 7 0 0 0 14 0M12 18v3',note:'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h5',film:'M3 5h18v14H3zM10 9l5 3-5 3z',book:'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z',photo:'M3 5h18v14H3zM8.5 10h.01M21 15l-5-5-8 9',layers:'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',play:'M7 5l12 7-12 7z'};
 const kindIcon=k=>{const t=String(k||'').toLowerCase(),n=/record|transcript|audio|voice|speech/.test(t)?'mic':/video|film/.test(t)?'film':/book|pdf|document/.test(t)?'book':/photo|image|picture/.test(t)?'photo':/subject|atlas/.test(t)?'layers':'note';return `<svg class="rs-ki" viewBox="0 0 24 24" aria-hidden="true"><path d="${KIND_PATH[n]}"/></svg>`;};

 const ARROW='<svg class="v2-ic rs-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5"/></svg>';

 /* ---------- shared: the rail, a topic row, the ask, the pickers ---------- */
 /** The rail of groups. On a phone it folds into one control that opens the list in place. */
 function rail(list,current){
  const c=list?.counts||{},link=(href,label,n,on)=>`<a class="rs-rl${on?' on':''}" href="${esc(href)}"${on?' aria-current="page"':''}><span>${esc(label)}</span><small>${n??''}</small></a>`;
  const g=(list?.groups||[]).find(x=>x.id===current);
  const here=current==='all'?['All topics',c.all]:VIEWS[current]?[VIEWS[current],c[current]]:[g?.name||'Group',g?.count];
  const view=k=>v2.href('research',{},{show:k});
  return `<aside class="rs-rail" data-rs-rail>
 <button type="button" class="rs-railtog" data-rs-railtog aria-expanded="false" aria-controls="rs-railin"><span>${esc(here[0])}</span><small>${here[1]??''}</small>${ARROW}</button>
 <nav class="rs-railin" id="rs-railin" aria-label="Research">
  ${link(v2.href('research'),'All topics',c.all,current==='all')}${link(view('week'),VIEWS.week,c.week,current==='week')}${link(view('saying'),VIEWS.saying,c.saying,current==='saying')}
  <p class="rs-label">Groups</p>
  ${groupLinks(list?.groups||[],current,link)}
  ${link(view('none'),VIEWS.none,c.none,current==='none')}
  ${c.gone?link(view('gone'),VIEWS.gone,c.gone,current==='gone'):''}
  <button type="button" class="${CQ} v2-ghost rs-add" data-rs-newgroup>${icon('plus')}<span>New group</span></button>
 </nav>
</aside>`;
 }
 /** The first few groups (those with something to say first, and the one open now), then a quiet "All groups" for the rest. */
 const RAIL_GROUPS=8;
 function groupLinks(groups,current,link){
  const order=[...groups].sort((a,b)=>(b.saying||0)-(a.saying||0)||a.name.localeCompare(b.name));
  const first=order.slice(0,RAIL_GROUPS),here=order.find(g=>g.id===current);if(here&&!first.includes(here))first.push(here);
  const rest=order.filter(g=>!first.includes(g));
  return first.map(g=>link(groupHref(g.id),g.name,g.count,current===g.id)).join('')
   +(rest.length?`<button type="button" class="${CQ} v2-ghost rs-more" data-rs-allgroups aria-expanded="false" aria-controls="rs-moregroups">All groups · ${rest.length} more</button><div class="rs-moregroups" id="rs-moregroups" hidden>${rest.map(g=>link(groupHref(g.id),g.name,g.count,false)).join('')}</div>`:'');
 }
 function wireRail(el){
  const tog=el.querySelector('[data-rs-railtog]'),r=el.querySelector('[data-rs-rail]');
  const more=el.querySelector('[data-rs-allgroups]');
  more?.addEventListener('click',()=>{const box=el.querySelector('.rs-moregroups'),open=box.hidden;box.hidden=!open;more.setAttribute('aria-expanded',String(open));more.textContent=open?'Fewer groups':more.textContent;if(!open)more.textContent='All groups · '+box.children.length+' more';});
  tog?.addEventListener('click',()=>{const open=!r.classList.contains('open');r.classList.toggle('open',open);tog.setAttribute('aria-expanded',String(open));});
 }
 function row(t,{groups=[],made=false}={}){
  const g=groups.find(x=>x.id===t.groupId),sug=t.suggestedGroupId?groups.find(x=>x.id===t.suggestedGroupId):null;
  const side=made?`<span class="rs-side">${sug?`<span class="rs-sug">Put in <b>${esc(sug.name)}</b>?<button type="button" class="${CQ} v2-ghost" data-rs-group="${esc(t.id)}" data-rs-to="${esc(sug.id)}">Yes</button></span>`:`<span class="rs-in">${esc(g?.name||'No group yet')}</span>`}${t.status==='let-go'?'':`<button type="button" class="${CI} v2-ghost v2-icon-btn rs-x" data-rs-letgo="${esc(t.id)}" aria-label="Let ${esc(t.name)} go" title="Let it go">${icon('close')}</button>`}</span>`:'';
  return `<li class="rs-li${made?' made':''}" data-rs-topicrow="${esc(t.id)}"><a class="rs-tr" href="${esc(topicHref(t.id))}"><b>${esc(t.name)}</b>${origin(t.origin)}<small>${plural(t.sourceCount,'source')}${made?' found':''}</small>${stateMark(t)}</a>${side}</li>`;
 }
 /** A group's ask box (version two's look). It finds exact words, and its field says so. */
 function askBox(groupId){
  const where=groupId?'the ticked sources':'everything you have gathered';
  return `<form class="rs-ask" data-rs-ask role="search"><div data-rs-answer aria-live="polite"></div><div class="rs-askbox">${icon('search')}<input name="q" type="search" autocomplete="off" maxlength="256" aria-label="Find exact words in ${esc(where)}" placeholder="Find exact words in ${esc(where)}"><button class="${CP} pri" type="submit">Find</button></div></form>`;
 }
 function wireAsk(el,groupId){
  const form=el.querySelector('[data-rs-ask]');if(!form)return;
  form.addEventListener('submit',async e=>{
   e.preventDefault();const q=form.querySelector('[name=q]').value.trim(),out=form.querySelector('[data-rs-answer]');if(!q)return;
   out.innerHTML='<p class="rs-meta">Looking…</p>';
   try{
    const a=await v2.call('research-topics.ask',{query:q,...(groupId?{groupId}:{})});
    const items=[...a.found.map(f=>({title:f.title,quote:f.quote,spoken:!!f.spoken})),...(a.atlas||[]).map(f=>({title:f.title+' · Atlas',quote:f.quote,spoken:false}))];
    out.innerHTML=`<div class="rs-turn"><p class="rs-you">${esc(q)}</p><p>${esc(a.said)}</p>${items.length?`<ol class="rs-found">${items.map((f,i)=>`<li><span class="rs-n">${i+1}</span><p${f.spoken?' class="v2-speech"':''}>${esc(f.quote)}</p><small>${esc(f.title)}</small></li>`).join('')}</ol>`:''}</div>`;
   }catch(error){out.innerHTML='';fail(error);}
  });
 }
 /** Choose Library sources: a find field over the Library, with ticks. Resolves with the ids chosen, or null. */
 async function pickSources({title='Add from the Library',have=[]}={}){
  let tree;try{tree=await v2.call('sources.tree');}catch(error){fail(error);return null;}
  const name=x=>String(x.title||x.name||'Source');
  const all=(tree.sources||[]).filter(s=>!have.includes(s.id)).sort((a,b)=>name(a).localeCompare(name(b)));
  return new Promise(resolve=>{
   let done=false;const chosen=new Set();
   const s=sheet({title,body:`<div class="rs-pick"><label class="rs-field"><span>Find</span><input type="search" data-rs-find autocomplete="off" placeholder="A word in the title"></label><ul class="rs-picklist" data-rs-list></ul><div class="rs-row end"><button type="button" class="${CQ} v2-ghost" data-v2-close>Cancel</button><button type="button" class="${CP} pri" data-rs-add disabled>Add</button></div></div>`,onClose:()=>{if(!done)resolve(null);}});
   const list=s.body.querySelector('[data-rs-list]'),find=s.body.querySelector('[data-rs-find]'),add=s.body.querySelector('[data-rs-add]');
   const paint=()=>{const q=find.value.trim().toLocaleLowerCase(),rows=all.filter(x=>!q||name(x).toLocaleLowerCase().includes(q)).slice(0,40);
    list.innerHTML=rows.length?rows.map(x=>`<li><label><input type="checkbox" value="${esc(x.id)}"${chosen.has(x.id)?' checked':''}><span><b>${esc(name(x))}</b><small>${esc(x.kind||'Source')}</small></span></label></li>`).join(''):'<li class="rs-meta">Nothing in the Library matches.</li>';};
   list.addEventListener('change',e=>{const b=e.target.closest('input[type=checkbox]');if(!b)return;if(b.checked)chosen.add(b.value);else chosen.delete(b.value);add.disabled=!chosen.size;add.textContent=chosen.size?'Add '+chosen.size:'Add';});
   find.addEventListener('input',paint);paint();
   add.addEventListener('click',()=>{done=true;resolve([...chosen]);s.close();});
  });
 }
 /** Choose one subject. The list comes from subjects.standing (one fast read of every subject's name); nothing here asks
     each subject anything, so it is ready at once however many subjects there are. */
 async function chooseSubject(){
  let cat;try{cat=await v2.call('subjects.standing');}catch(error){fail(error);return null;}
  const all=(cat.subjects||[]).filter(c=>!c.archived&&c.id).sort((a,b)=>String(a.title).localeCompare(String(b.title)));
  return new Promise(resolve=>{
   let done=false;
   const s=sheet({title:'Use for a subject',body:`<div class="rs-pick"><label class="rs-field"><span>Find</span><input type="search" data-rs-find autocomplete="off" placeholder="A word in its name"></label><ul class="rs-picklist" data-rs-list></ul></div>`,onClose:()=>{if(!done)resolve(null);}});
   const list=s.body.querySelector('[data-rs-list]'),find=s.body.querySelector('[data-rs-find]');
   const paint=()=>{const q=find.value.trim().toLocaleLowerCase();list.innerHTML=all.filter(c=>!q||String(c.title).toLocaleLowerCase().includes(q)).slice(0,40).map(c=>`<li><button type="button" class="${CQ} v2-ghost rs-pickone" data-id="${esc(c.id)}">${esc(c.title||c.id)}</button></li>`).join('')||'<li class="rs-meta">No subject matches.</li>';};
   list.addEventListener('click',e=>{const b=e.target.closest('[data-id]');if(!b)return;done=true;resolve(b.dataset.id);s.close();});
   find.addEventListener('input',paint);paint();
  });
 }
 function newGroup(){
  const s=sheet({title:'New group',body:`<form class="rs-pick"><label class="rs-field"><span>Name</span><input name="name" required maxlength="200" autocomplete="off" placeholder="For example, Tea: growing"></label><div class="rs-row end"><button type="button" class="${CQ} v2-ghost" data-v2-close>Cancel</button><button class="${CP} pri" type="submit">Make the group</button></div></form>`});
  s.body.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const name=e.target.querySelector('[name=name]').value.trim();if(!name)return;
   try{const g=await v2.call('research-topics.group.save',{name,expectedRevision:0});s.close();v2.go('research/group/:id',{id:g.id});}catch(error){fail(error.status===409&&error.body?.error?{message:error.body.error}:error);}});
 }
 function newTopic(groups){
  const picked=new Set();
  const s=sheet({title:'New topic',body:`<form class="rs-pick">
 <label class="rs-field"><span>What do you want to understand?</span><input name="name" required maxlength="200" autocomplete="off"></label>
 <div class="rs-field"><span>Add what you already have</span><button type="button" data-rs-pick>${icon('plus')}Choose from the Library</button><small class="rs-meta" data-rs-picked></small></div>
 <fieldset class="rs-field rs-chips"><legend>Group</legend>${groups.map(g=>`<label><input type="radio" name="group" value="${esc(g.id)}"><span>${esc(g.name)}</span></label>`).join('')}<label><input type="radio" name="group" value="" checked><span>No group</span></label></fieldset>
 <div class="rs-row end"><button type="button" class="${CQ} v2-ghost" data-v2-close>Cancel</button><button class="${CP} pri" type="submit">Start it</button></div></form>`});
  const form=s.body.querySelector('form');
  form.querySelector('[data-rs-pick]').addEventListener('click',async()=>{const ids=await pickSources({have:[...picked]});if(ids)ids.forEach(id=>picked.add(id));form.querySelector('[data-rs-picked]').textContent=picked.size?plural(picked.size,'source')+' added':'';});
  form.addEventListener('submit',async e=>{e.preventDefault();const name=form.name.value.trim();if(!name)return;const group=form.querySelector('input[name=group]:checked')?.value;
   try{const t=await v2.call('research-topics.start',{name,sourceIds:[...picked],...(group?{groupId:group}:{})});s.close();v2.go('research/topic/:id',{id:t.id});}catch(error){fail(error);}});
 }
 /** Let a topic go, with Undo. */
 async function letGo(id,after){
  try{
   const t=await v2.call('research-topics.read',{id}),r=await v2.call('research-topics.let-go',{id,...v2.expect(t)});await after?.();
   undo('“'+t.name+'” was let go. It will not be opened again.',async()=>{try{const now=await v2.call('research-topics.read',{id});await v2.call('research-topics.undo',{id,...v2.expect(now),undoOperationId:r.operationId});await after?.();}catch(error){fail(error);}});
  }catch(error){fail(error);}
 }
 async function fileIn(id,groupId,after){try{const t=await v2.call('research-topics.read',{id});await v2.call('research-topics.save',{id,...v2.expect(t),groupId});await after?.();}catch(error){fail(error);}}
 /** A topic or group that is not there, or could not be read: the way back is always Research. */
 const missing=(error,what)=>{const gone=error?.status===404||/^That is not a (topic|group) id/.test(String(error?.message||''));return v2.ui.none({title:gone?`This ${what} could not be found`:`This ${what} could not be opened`,lines:[gone?'It may have been let go, or the link is old.':error?.message||'Try again in a moment.'],actions:[{href:v2.href('research'),label:'Back to Research'}]});};
 const problem=error=>`<p class="v2-msg" data-tone="bad">${esc(error?.message||'Research could not be read.')}</p>`;

 /* ---------- the list: version three's own ---------- */
 const TABS=[['all','All topics','All topics'],['week',VIEWS.week,'Made for you'],['saying',VIEWS.saying,'To read']];
 const EMPTY={week:'Nothing new this week. Topics an assistant opens from your work appear here for you to keep or let go.',saying:'Nothing is waiting for you to read.',none:'Every topic is in a group.',gone:'Nothing was let go.'};
 const CHEV='<svg class="v2-ic r3-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>';
 const viewHref=k=>k==='all'?v2.href('research'):v2.href('research',{},{show:k});
 /** A row says the name once. A topic the app makes from a subject's research is named "<subject>: research" and
     comes "From the research for <subject>", which says the subject twice: the row shows the subject's name, then
     where the topic comes from. Any other topic keeps its own name and its own origin line. */
 function naming(t){
  const o=t.origin||{},name=String(t.name||'Topic');
  if(o.kind==='subject'&&o.label&&name===o.label+': research')return {name:o.label,from:''};// the header line says once where such topics come from
  return {name,from:o.say||''};
 }
 /** What a topic is waiting on, in a few words. Only something waiting for him takes the accent. */
 function standing(t){
  if(!t.stateSay)return '';
  const say=t.state==='ready'&&!t.waiting?VIEWS.saying:t.stateSay;
  return `<span class="r3-st${t.waiting?' r3-need':''}">${esc(say)}</span>`;
 }
 /** One topic. made: an assistant opened it for him, so the row also carries where to file it and Let it go. */
 function topicRow(t,{groups=[],made=false}={}){
  const n=naming(t),g=groups.find(x=>x.id===t.groupId),sug=t.suggestedGroupId?groups.find(x=>x.id===t.suggestedGroupId):null;
  const side=made?`<span class="r3-side">${sug?`<span class="r3-quiet">Put in <b>${esc(sug.name)}</b>?</span><button type="button" class="ar-quiet" data-rs-group="${esc(t.id)}" data-rs-to="${esc(sug.id)}">Yes</button>`:`<span class="r3-quiet">${esc(g?.name||'No group yet')}</span>`}${t.status==='let-go'?'':`<button type="button" class="ar-icon" data-rs-letgo="${esc(t.id)}" aria-label="Let ${esc(t.name)} go" title="Let it go">${icon('close')}</button>`}</span>`:'';
  return `<li class="r3-row${made?' r3-made':''}" data-rs-topicrow="${esc(t.id)}"><a class="r3-open" href="${esc(topicHref(t.id))}"><span class="r3-name">${esc(n.name)}</span><span class="r3-from"><span>${esc(n.from)}</span>${standing(t)}</span>${CHEV}</a>${side}</li>`;
 }
 /** A headed piece of paper holding rows: a group, "Not in a group", or one view's list. */
 function paper(title,rows,{href='',count=rows.length,opts={}}={}){
  // With no title (every topic, when he has no groups) the paper is the rows alone: "Not in a group" said nothing then.
  const head=title?`<header class="r3-gh"><h2 class="r3-title">${href?`<a href="${esc(href)}">${esc(title)}</a>`:esc(title)}</h2><span class="r3-quiet">${count}</span>${href?`<span class="r3-grow"></span><a class="ar-quiet r3-act" href="${esc(href)}">Open the group${CHEV}</a>`:''}</header>`:'<h2 class="r3-sr">Your topics</h2>';
  return `<section class="r3-item${title?'':' r3-bare'}">${head}${rows.length?`<ul class="r3-rows">${rows.map(t=>topicRow(t,opts)).join('')}</ul>`:''}</section>`;
 }
 /** The views, as plain-text tabs with their counts. "Let go" is drawn only when something was let go. */
 function tabsHTML(counts,show){
  const every=counts?.gone||show==='gone'?[...TABS,['gone',VIEWS.gone,VIEWS.gone]]:TABS;
  // A view with nothing in it is not offered (it only said 0); the one open is always drawn. One view alone needs no tabs.
  const all=counts?every.filter(([k])=>k==='all'||k===show||counts[k]):every;
  if(counts&&all.length<2)return '';
  return all.map(([k,label,short])=>`<a class="ar-tab r3-tab" href="${esc(viewHref(k))}" data-rs-view="${k}"${k===show?' aria-current="page"':''}>${label===short?`<span>${esc(label)}</span>`:`<span class="r3-lg">${esc(label)}</span><span class="r3-sm">${esc(short)}</span>`}${counts?` <small>${counts[k]??0}</small>`:''}</a>`).join('');
 }
 /** The Find field: one wide field and its main button. The field itself says what it does. */
 const FIND_SAYS='Find exact words you have gathered';
 function findField(){
  return `<form class="r3-find" data-rs-ask role="search"><label class="h3-find r3-field">${icon('search')}<input name="q" type="search" autocomplete="off" maxlength="256" aria-label="${FIND_SAYS}" placeholder="${FIND_SAYS}"></label><button class="ar-primary" type="submit">Find</button></form><div class="r3-found" data-rs-answer aria-live="polite"></div>`;
 }
 /** What Find gave back, as one piece of paper: what he looked for, what the app says about it, then each place the
     words stand with its source. This is the one place results are drawn: an answer written in sentences (when the
     app can ask for one) goes in the `said` line or as a part above the list, and nothing else here needs to move. */
 function findResult(q,a){
  const items=[...(a.found||[]).map(f=>({title:f.title,quote:f.quote,spoken:!!f.spoken})),...(a.atlas||[]).map(f=>({title:f.title+' · Atlas',quote:f.quote,spoken:false}))];
  return `<section class="r3-item r3-answer" data-rs-result><header class="r3-gh"><h2 class="r3-title">${esc(q)}</h2><span class="r3-quiet">${items.length}</span><span class="r3-grow"></span><button type="button" class="ar-quiet" data-rs-clear>Clear</button></header>${a.said?`<p class="r3-said">${esc(a.said)}</p>`:''}${items.length?`<ol class="r3-hits">${items.map(f=>`<li><p${f.spoken?' class="v2-speech"':''}>${esc(f.quote)}</p><small class="r3-quiet">${esc(f.title)}</small></li>`).join('')}</ol>`:''}</section>`;
 }
 function wireFind(el,signal){
  const form=el.querySelector('[data-rs-ask]'),out=el.querySelector('[data-rs-answer]');if(!form||!out)return;
  let turn=0;
  form.addEventListener('submit',async e=>{
   e.preventDefault();const q=form.querySelector('[name=q]').value.trim();if(!q)return;
   const mine=++turn;out.innerHTML='<p class="r3-quiet" role="status">Looking…</p>';
   try{const a=await v2.call('research-topics.ask',{query:q});if(mine===turn&&!signal.aborted)out.innerHTML=findResult(q,a);}
   catch(error){if(mine===turn)out.innerHTML='';fail(error);}
  },{signal});
  out.addEventListener('click',e=>{if(e.target.closest('[data-rs-clear]')){turn++;out.innerHTML='';form.querySelector('[name=q]').focus();}},{signal});
 }
 const NEW_GROUP=`<button type="button" class="ar-quiet" data-rs-newgroup>${icon('plus')}New group</button>`;
 v2.screen({id:'research',route:'research',title:'Research',
  render:ctx=>{const show=ctx.query.show in VIEWS?ctx.query.show:'all';
   return `<div class="v2-page v3-research" data-rs-home>
 <header class="r3-hh"><div><h1 class="r3-title">Research</h1><p class="r3-quiet" data-rs-count role="status">Reading your research…</p></div><button type="button" class="ar-secondary" data-rs-new>${icon('plus')}New topic</button></header>
 ${findField()}
 <div class="r3-ctl"><nav class="r3-tabs" aria-label="Views" data-rs-tabs>${tabsHTML(null,show)}</nav><span class="r3-grow"></span><span class="r3-end">${NEW_GROUP}</span></div>
 <div class="r3-list" data-rs-list></div>
 <div class="r3-foot">${NEW_GROUP}</div>
</div>`;},
  async mount(el,ctx){
   const show=ctx.query.show in VIEWS?ctx.query.show:'all';
   ctx.setAdvanced({section:'research'});if(show!=='all')ctx.setTitle(VIEWS[show]);
   let groups=[];
   wireFind(el,ctx.signal);
   const paint=async()=>{
    let list,gone=null;const host=el.querySelector('[data-rs-list]'),count=el.querySelector('[data-rs-count]');
    try{list=await v2.call('research-topics');if(show==='gone')gone=await v2.call('research-topics',{gone:true});}catch(error){
     if(!ctx.signal.aborted){count.textContent='';host.innerHTML=problem(error);}
     return;
    }
    if(ctx.signal.aborted)return;
    groups=list.groups;const topics=list.topics;
    count.textContent=list.counts.all?plural(list.counts.all,'topic')+'. Most are made from your subjects’ research: what you gather, record and check.':'Topics are made from your subjects’ research: what you gather, record and check.';
    el.querySelector('[data-rs-tabs]').innerHTML=tabsHTML(list.counts,show);
    let body='';
    if(show==='all'){
     for(const g of groups)body+=paper(g.name,topics.filter(t=>t.groupId===g.id),{href:groupHref(g.id),opts:{groups}});
     const loose=topics.filter(t=>!t.groupId);
     if(loose.length)body+=paper(groups.length?VIEWS.none:'',loose,{opts:{groups}});
     if(!topics.length)body+='<p class="r3-quiet" data-rs-empty>No topics yet.</p>';
    }else{
     const rows=show==='gone'?gone.topics:show==='week'?topics.filter(t=>t.madeForYou):show==='saying'?topics.filter(t=>t.hasSomethingToSay):topics.filter(t=>!t.groupId);
     body=rows.length?paper(VIEWS[show],rows,{opts:{groups,made:show==='week'}}):`<p class="r3-quiet" data-rs-empty>${EMPTY[show]}</p>`;
    }
    host.innerHTML=body;
   };
   el.addEventListener('click',e=>{
    if(e.target.closest('[data-rs-newgroup]'))return newGroup();
    if(e.target.closest('[data-rs-new]'))return newTopic(groups);
    const x=e.target.closest('[data-rs-letgo]');if(x){e.preventDefault();return letGo(x.dataset.rsLetgo,paint);}
    const g=e.target.closest('[data-rs-group]');if(g){e.preventDefault();return fileIn(g.dataset.rsGroup,g.dataset.rsTo,paint);}
   },{signal:ctx.signal});
   ctx.on({kinds:['research-topics*','inquiries*']},()=>paint());
   ctx.on({},e=>{if(e.reset)paint();});
   await paint();
  }});

 /* ---------- a group: sources with ticks, the ask, the topics inside, where it is used, how it works ---------- */
 v2.screen({id:'research-group',route:'research/group/:id',title:'Research group',
  render:ctx=>`<div class="rs-lay" data-rs-groupscreen><div class="rs-railhost" data-rs-railhost>${rail(null,ctx.params.id)}</div><div class="v2-page rs-main rs-grp" data-rs-main><p class="rs-meta">Reading the group…</p></div></div>`,
  async mount(el,ctx){
   const id=ctx.params.id;ctx.setAdvanced({section:'research'});
   el.addEventListener('click',e=>{if(e.target.closest('[data-rs-newgroup]'))newGroup();},{signal:ctx.signal});
   let g=null;const showAll={src:false,top:false};
   const paint=async()=>{
    let list;
    try{[g,list]=await Promise.all([v2.call('research-topics.group',{id}),v2.call('research-topics')]);}catch(error){
     if(!ctx.signal.aborted)el.querySelector('[data-rs-main]').innerHTML=missing(error,'group');
     return;
    }
    if(ctx.signal.aborted)return;
    ctx.setTitle(g.name);
    el.querySelector('[data-rs-railhost]').innerHTML=rail(list,id);wireRail(el);
    const ticked=g.sources.filter(s=>s.ticked).length,SRC=8,TOP=4,srcs=showAll.src?g.sources:g.sources.slice(0,SRC),tops=showAll.top?g.topics:g.topics.slice(0,TOP);
    const how=g.settings.opensTopics==='off'?'Only when you start one':'Assistants propose them for you to keep',later='Not built yet. It needs a research provider.';
    el.querySelector('[data-rs-main]').innerHTML=`
<section class="rs-g-src" data-rs-sources><div class="rs-sec-h"><h2>Sources</h2><span>${g.sources.length}</span><button type="button" class="rs-push" data-rs-addsrc>${icon('plus')}Add</button></div>
 <p class="rs-meta">Ticked sources are the ones it looks in.</p>
 ${g.sources.length?`<ul class="rs-src">${srcs.map(s=>`<li><button type="button" aria-pressed="${s.ticked}" data-rs-tick="${esc(s.id)}"><i class="rs-tick" aria-hidden="true"></i>${kindIcon(s.kind)}<span><b>${esc(s.title)}</b><small>${esc(s.missing?'No longer in the Library':s.from==='topic'?'From a topic inside':s.kind||'Source')}</small></span></button></li>`).join('')}${g.sources.length>SRC?`<li><button type="button" class="rs-morebtn" data-rs-more="src">${showAll.src?'Fewer sources':plural(g.sources.length-SRC,'more source')}</button></li>`:''}</ul>`:'<p class="rs-meta">No sources yet.</p>'}
 <button type="button" class="rs-dropz" data-rs-addsrc>${icon('plus')}Choose from the Library</button>
 <p class="rs-meta">Dropping files and pasting links are not built yet.</p>
</section>
<section class="rs-g-ask"><div class="rs-g-h"><p class="rs-label">Research group</p><h1>${esc(g.name)}</h1><p class="rs-meta">${plural(g.topics.length,'topic')} · ${plural(g.sources.length,'source')} · used in ${plural(g.usedIn.length,'subject')}</p><p class="rs-path" title="Where this group is filed">${esc(g.folder.join(' / '))}</p></div>
 ${g.sources.length&&!ticked?'<p class="rs-meta">Tick at least one source to look in.</p>':''}
 ${askBox(id)}
</section>
<section class="rs-g-side">
 <div class="rs-sec-h"><h2>Topics inside</h2><span>${g.topics.length}</span></div>
 ${g.topics.length?`<ul class="rs-g-t">${tops.map(t=>`<li><a href="${esc(topicHref(t.id))}"><b>${esc(t.name)}</b>${origin(t.origin)}${stateMark(t)}</a></li>`).join('')}${g.topics.length>TOP?`<li><button type="button" class="rs-morebtn" data-rs-more="top">${showAll.top?'Fewer topics':plural(g.topics.length-TOP,'more topic')}</button></li>`:''}</ul>`:'<p class="rs-meta">None yet.</p>'}
 <div class="rs-sec-h"><h2>Made from this group</h2></div>
 <p class="rs-meta">Not built yet: a briefing to listen to, and the notes you kept from questions.</p>
 <div class="rs-sec-h"><h2>Used in</h2></div>
 ${g.usedIn.length?`<ul class="rs-g-m">${g.usedIn.map(u=>`<li><a class="rs-gm" href="${esc(v2.href('subject/:id',{id:u.parentStudyId}))}">${kindIcon('subject')}<span><b>${esc(u.title)}</b><small>Subject</small></span></a></li>`).join('')}</ul>`:'<p class="rs-meta">None yet.</p>'}
 <div class="rs-sec-h"><h2>How this group works</h2><button type="button" class="rs-link rs-push" data-rs-change>Change</button></div>
 <dl class="rs-how"><dt>Filed in</dt><dd>${esc(g.folder.join(' / '))}</dd><dt>Looks for new material</dt><dd>${later}</dd><dt>Voices it trusts</dt><dd>Not built yet.</dd><dt>Viewpoints</dt><dd>Not built yet.</dd><dt>Opens new topics</dt><dd>${how}</dd></dl>
</section>`;
    wireAsk(el,id);
   };
   el.addEventListener('click',async e=>{
    const t=e.target.closest('[data-rs-tick]');
    if(t&&g){e.preventDefault();const on=t.getAttribute('aria-pressed')==='true';try{await v2.call('research-topics.group.sources',{id,...v2.expect(g),action:on?'untick':'tick',sourceIds:[t.dataset.rsTick]});}catch(error){fail(error);}await paint();return;}
    const more=e.target.closest('[data-rs-more]');if(more){showAll[more.dataset.rsMore]=!showAll[more.dataset.rsMore];await paint();return;}
    if(e.target.closest('[data-rs-addsrc]')&&g){const ids=await pickSources({have:g.sources.map(s=>s.id)});if(!ids?.length)return;try{await v2.call('research-topics.group.sources',{id,...v2.expect(g),action:'add',sourceIds:ids});}catch(error){fail(error);}await paint();return;}
    if(e.target.closest('[data-rs-change]')&&g){
     const s=sheet({title:'How this group works',body:`<form class="rs-pick"><label class="rs-field"><span>Name</span><input name="name" required maxlength="200" value="${esc(g.name)}"></label><label class="rs-field"><span>Filed in</span><input name="folder" maxlength="400" value="${esc(g.folder.join(' / '))}"><small class="rs-meta">Folders, with a slash between them.</small></label><fieldset class="rs-field rs-chips"><legend>New topics</legend><label><input type="radio" name="opens" value="propose"${g.settings.opensTopics!=='off'?' checked':''}><span>Assistants propose them</span></label><label><input type="radio" name="opens" value="off"${g.settings.opensTopics==='off'?' checked':''}><span>Only when I start one</span></label></fieldset><div class="rs-row end"><button type="button" class="${CQ} v2-ghost" data-v2-close>Cancel</button><button class="${CP} pri" type="submit">Save</button></div></form>`});
     s.body.querySelector('form').addEventListener('submit',async ev=>{ev.preventDefault();const f=ev.target,opens=f.querySelector('input[name=opens]:checked')?.value||'propose';try{await v2.call('research-topics.group.save',{id,...v2.expect(g),name:f.name.value.trim(),folder:f.folder.value.split('/').map(x=>x.trim()).filter(Boolean),settings:{opensTopics:opens}});s.close();await paint();}catch(error){fail(error);}});
    }
   },{signal:ctx.signal});
   ctx.on({kinds:['research-topics*','inquiries*']},()=>paint());
   ctx.on({},e=>{if(e.reset)paint();});
   await paint();
  }});

 /* ---------- a topic: Read, Decide, Sources ---------- */
 /** The learning record as a calm page: headings and paragraphs, with no markup shown. */
 function prose(body){
  const blocks=String(body||'').replace(/\r/g,'').split(/\n{2,}/).map(b=>b.trim()).filter(Boolean);
  let first=true;
  return blocks.map((b,i)=>{
   if(/^#{1,6}\s/.test(b)){const text=b.replace(/^#{1,6}\s+/,'');return i===0?'':`<h2>${esc(text)}</h2>`;}
   const clean=s=>esc(s.replace(/\*\*|__|`/g,''));
   if(b.split('\n').every(l=>/^\s*[-*]\s+/.test(l)))return `<ul class="rs-bul">${b.split('\n').map(l=>`<li>${clean(l.replace(/^\s*[-*]\s+/,''))}</li>`).join('')}</ul>`;
   const lead=first;first=false;return `<p${lead?' class="rs-lead"':''}>${clean(b.replace(/\n/g,' '))}</p>`;
  }).join('');
 }
 function readTab(t,groups){
  const used=t.usedIn.filter(u=>u.status==='used'),human=v2.isHuman();
  const dot='<span class="rs-dot" aria-hidden="true">·</span>',usedIn=used.length?`<span>used in ${used.map(u=>`<a href="${esc(v2.href('subject/:id',{id:u.parentStudyId}))}">${esc(u.title)}</a>`).join(', ')}</span>`:'';
  const crumbs=[t.group?`<a class="rs-grp-link" href="${esc(groupHref(t.group.id))}">${esc(t.group.name)}</a>${origin(t.origin)||usedIn?'<span aria-hidden="true">/</span>':''}`:'',origin(t.origin)].filter(Boolean).join('')+(usedIn?((t.group||origin(t.origin))?dot:'')+usedIn:'');
  return `<article class="rs-read">
 <p class="rs-crumbs">${crumbs}</p>
 <h1>${esc(t.name)}</h1>
 ${t.learning?.body?.trim()?prose(t.learning.body):'<p class="rs-lead rs-quietp">Nothing is written down about it yet.</p>'}
 ${t.note?`<p class="rs-meta">${esc(t.note)}</p>`:''}
 ${t.said.length?`<h2>What people say</h2><ul class="rs-say">${t.said.map(s=>`<li><p>${esc(s.text)}</p>${s.from==='relationships'&&(s.agree.length||s.dispute.length)?`<small>${s.agree.length?'Supported by: '+esc(s.agree.join(', ')):''}${s.agree.length&&s.dispute.length?' · ':''}${s.dispute.length?'Challenged by: '+esc(s.dispute.join(', ')):''}</small>`:''}${s.supported?`<small>Supported: ${esc(s.supported)}</small>`:''}${s.uncertain?`<small>Uncertain: ${esc(s.uncertain)}</small>`:''}</li>`).join('')}</ul>`:''}
 ${t.spoken.length?`<h2>In their words</h2><ol class="rs-talk">${t.spoken.map(s=>`<li><p class="v2-speech">“${esc(s.quote)}”</p><small>${esc([s.speaker,s.location].filter(Boolean).join(' · '))}</small></li>`).join('')}</ol>`:''}
 <section class="rs-take" data-rs-takebox><h2>In one line, what do you take from this?</h2>
  ${human?`<button type="button" class="rs-fieldbox${t.take?.text?'':' empty'}" data-rs-write aria-label="${t.take?.text?'Change your line':'Write your line'}">${esc(t.take?.text||'Not written yet. Press here to write it.')}</button>
  <form class="rs-takeform" data-rs-take hidden><label class="rs-vh" for="rs-take-text">Your line</label><textarea id="rs-take-text" name="take" rows="2" maxlength="400">${esc(t.take?.text||'')}</textarea>
   <div class="rs-row"><button type="submit" class="${CP} pri">Keep my line</button><button type="button" class="${CQ} v2-ghost" data-rs-cancel>Cancel</button></div></form>
  <p class="rs-meta">Only you write here. That is all Research asks of you.</p>`
  :`<p class="rs-fieldbox${t.take?.text?'':' empty'}">${esc(t.take?.text||'Adrian has not written it yet.')}</p><p class="rs-meta">Only Adrian writes here.</p>`}
 </section>
</article>`;
 }
 function decideTab(t){
  const w=t.waitingNow[0];
  if(!w)return `<div class="rs-decwrap"><article class="rs-dec done">${icon('check')}<h2>Nothing needs you here.</h2>${t.waitingLeft.length?`<p class="rs-meta">${plural(t.waitingLeft.length,'thing')} left for later.</p><button type="button" data-rs-again="${esc(t.waitingLeft[0].key)}">Show it again</button>`:''}</article></div>`;
  const label={keep:'Keep','let-go':'Let it go',yes:'Yes','not-now':'Not now'};
  return `<div class="rs-decwrap"><article class="rs-dec" data-rs-waiting="${esc(w.key)}"><p class="rs-label">1 of ${t.waitingNow.length}</p><h2>${esc(w.title)}</h2>${w.detail?`<p class="rs-dec-s">${esc(w.detail)}</p>`:''}
  <div class="rs-row">${w.choices.map((c,i)=>`<button type="button"${i===0?' class="${CP} pri"':c==='not-now'?' class="${CQ} v2-ghost"':''} data-rs-choice="${esc(c)}">${esc(label[c]||c)}</button>`).join('')}</div>
  </article></div>`;
 }
 function sourcesTab(t,groups){
  return `<article class="rs-read rs-srcs"><div class="rs-row"><h1 class="small">Where this comes from</h1><span class="rs-grow"></span>${t.status!=='let-go'?`<button type="button" data-rs-addsrc>${icon('plus')}Add a source</button>`:''}</div>
 <p class="rs-meta">${plural(t.sources.length,'source')}</p>
 ${t.sources.length?`<ul class="rs-src wide">${t.sources.map(s=>`<li><span><b>${esc(s.title)}</b><small>${esc(s.missing?'No longer in the Library':s.kind||'Source')}</small></span></li>`).join('')}</ul>`:'<p class="rs-meta">No sources yet.</p>'}
 ${t.answers.length?`<h2>Questions asked</h2><ul class="rs-src wide">${t.answers.map(a=>`<li><span><b>${esc(a.question)}</b><small>${esc(a.keptAt?'Kept':a.status||'')}</small></span></li>`).join('')}</ul>`:''}
 ${t.usedIn.length?`<h2>Used in</h2><ul class="rs-src wide">${t.usedIn.map(u=>`<li><a href="${esc(v2.href('subject/:id',{id:u.parentStudyId}))}"><b>${esc(u.title)}</b><small>${u.status==='used'?'Subject':'Waiting for your yes'}</small></a></li>`).join('')}</ul>`:''}
 ${t.status==='let-go'?'':`<h2>About this topic</h2><div class="rs-file"><label class="rs-field inline"><span>Group</span><select data-rs-groupset><option value="">No group</option>${groups.map(g=>`<option value="${esc(g.id)}"${g.id===t.groupId?' selected':''}>${esc(g.name)}</option>`).join('')}</select></label><button type="button" data-rs-link>${icon('plus')}Use for a subject</button>${t.kind!=='subject'?'<button type="button" class="${CQ} v2-ghost" data-rs-letgo-topic>Let it go</button>':''}</div>`}
</article>`;
 }
 v2.screen({id:'research-topic',route:'research/topic/:id',title:'Research topic',
  render:()=>`<div class="rs-topic v3-research v3-rt" data-rs-topic><div class="rs-bar"><a class="rs-back" href="${esc(v2.href('research'))}" title="Back to Research" aria-label="Back to Research">${icon('back')}<span>Research</span></a><nav class="rs-tabs" aria-label="Topic" data-rs-tabs></nav><span class="rs-sp"></span></div><div class="rs-topic1" data-rs-body><p class="rs-meta rs-pad">Reading the topic…</p></div></div>`,
  async mount(el,ctx){
   const id=ctx.params.id,tab=['read','decide','sources'].includes(ctx.query.tab)?ctx.query.tab:'read';let t=null,groups=[];
   const paint=async()=>{
    try{const [topic,list]=await Promise.all([v2.call('research-topics.read',{id}),v2.call('research-topics.groups')]);t=topic;groups=list.groups;}catch(error){
     if(!ctx.signal.aborted)el.querySelector('[data-rs-body]').innerHTML=missing(error,'topic');
     return;
    }
    if(ctx.signal.aborted)return;
    ctx.setTitle(t.name);ctx.setAdvanced({section:'research',...(t.usedIn[0]?{subject:t.usedIn[0].parentStudyId}:{})});
    // Decide is a tab only while something there waits for him (or he was sent to it): an empty one only said so.
    const tabs=[['read','Read'],...(t.waitingNow.length||tab==='decide'?[['decide',t.waitingNow.length?'Decide · '+t.waitingNow.length:'Decide']]:[]),['sources','Sources · '+t.sources.length]];
    el.querySelector('[data-rs-tabs]').innerHTML=tabs.map(([k,l])=>`<a href="${esc(v2.href('research/topic/:id',{id},k==='read'?null:{tab:k}))}"${k===tab?' aria-current="page"':''} data-rs-tab="${k}">${esc(l)}</a>`).join('');
    el.querySelector('[data-rs-body]').innerHTML=(t.status==='let-go'?'<p class="rs-gone">This topic was let go. It is not opened or suggested again.</p>':'')+(tab==='decide'?decideTab(t):tab==='sources'?sourcesTab(t,groups):readTab(t,groups));
   };
   const save=async input=>{try{await v2.call('research-topics.save',{id,...v2.expect(t),...input});}catch(error){fail(error);}await paint();};
   el.addEventListener('submit',async e=>{
    const f=e.target.closest('[data-rs-take]');if(!f)return;e.preventDefault();
    // His own words: on a newer version the screen shows it and never merges for him.
    const text=f.querySelector('textarea').value.trim();
    try{await v2.call('research-topics.take',{id,...v2.expect(t),text});say('Your line is kept.',{tone:'good'});await paint();}
    catch(error){fail(error);if(error.kind==='stale'){const mine=f.querySelector('textarea').value;await paint();const form=el.querySelector('[data-rs-take]');if(form){form.hidden=false;form.querySelector('textarea').value=mine;say('This topic changed since you opened it. Your line was not kept; it is still in the box.',{tone:'warn'});}}}
   },{signal:ctx.signal});
   el.addEventListener('change',e=>{const s=e.target.closest('[data-rs-groupset]');if(s)save({groupId:s.value||null});},{signal:ctx.signal});
   el.addEventListener('click',async e=>{
    if(!t)return;
    if(e.target.closest('[data-rs-letgo-topic]')){e.preventDefault();return letGo(id,paint);}
    if(e.target.closest('[data-rs-write]')){const f=el.querySelector('[data-rs-take]');f.hidden=false;e.target.closest('[data-rs-write]').hidden=true;f.querySelector('textarea').focus();return;}
    if(e.target.closest('[data-rs-cancel]')){const f=el.querySelector('[data-rs-take]');f.hidden=true;el.querySelector('[data-rs-write]').hidden=false;return;}
    if(e.target.closest('[data-rs-link]')){const sid=await chooseSubject();if(!sid)return;say('Linking it to the subject. You can keep reading.',{timeout:0});try{await v2.call('research-topics.link',{id,...v2.expect(t),parentStudyId:sid});say(v2.isHuman()?'It is used there now.':'Linked. It waits for Adrian\'s yes.',{tone:'good'});}catch(error){fail(error);}await paint();return;}
    if(e.target.closest('[data-rs-addsrc]')){const have=t.sources.map(s=>s.id),ids=await pickSources({have});if(ids?.length)await save({sourceIds:[...have,...ids]});return;}
    const again=e.target.closest('[data-rs-again]');if(again)return save({unleave:again.dataset.rsAgain});
    const c=e.target.closest('[data-rs-choice]');if(!c)return;
    const w=t.waitingNow[0],choice=c.dataset.rsChoice;if(!w)return;
    if(choice==='not-now')return save({leave:w.key});
    if(w.kind==='keep'&&choice==='let-go')return letGo(id,paint);
    try{
     if(w.kind==='keep')await v2.call('research-topics.keep',{id,...v2.expect(t)}),say('Kept. It is one of your topics now.',{tone:'good'});
     else if(w.kind==='group')await v2.call('research-topics.save',{id,...v2.expect(t),groupId:w.groupId});
     else if(w.kind==='use')await v2.call('research-topics.link',{id,...v2.expect(t),parentStudyId:w.parentStudyId});
    }catch(error){fail(error);}
    await paint();
   },{signal:ctx.signal});
   ctx.on({kind:'research-topic',id},()=>paint());
   ctx.on({kinds:['inquiries*']},()=>paint());
   ctx.on({},e=>{if(e.reset)paint();});
   await paint();
  }});

 // For other screens (a subject can show the topics it uses): read-only helpers, on v2.shared when the shell allows it.
 try{if(!v2.shared)v2.shared={};}catch{}
 try{if(v2.shared&&!v2.shared.research)v2.shared.research=Object.freeze({topicHref,groupHref,topicsFor:parentStudyId=>v2.call('research-topics.subject',{parentStudyId})});}catch{}
})(window.v2);
