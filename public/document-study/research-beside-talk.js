/* Research beside the talk. The talk reads down the left; each finding sits beside the turn it came from.
   Owners keep their work: ResearchStandard holds findings and the saved plan, ArResearchWorkTools holds questions.
   Everything else the page had stays in the page, behind More. */
(()=>{
 const model=window.ResearchBesideTalkModel,states=new Map();let view=null;
 if(!model||!window.ResearchStandard?.talk)return;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const state=id=>{if(!states.has(id))states.set(id,{filter:'all',open:undefined,mode:'',more:false,wide:new Set(),message:'',error:''});return states.get(id);};
 const here=()=>{const p=typeof current==='function'?current():null;return p&&p.view==='record'&&Number(p.viewedStage)===3?p:null;};
 const who=name=>model.mine(name)?'You':name;
 const inFilter=(s,f)=>s.filter==='all'||f.group===s.filter;

 function words(turn,s,byId){
  let html='',at=0;const plain=(from,to)=>{let out='',p=from;for(const b of turn.breaks)if(b>=from&&b<=to){out+=esc(turn.text.slice(p,b))+'\n\n';p=b;}return out+esc(turn.text.slice(p,to));};
  for(const mark of turn.marks){if(!inFilter(s,byId.get(mark.id)))continue;
   html+=plain(at,mark.from)+`<mark class="${mark.group}${s.open===mark.id?' on':''}" role="button" tabindex="0" data-rbt-open="${esc(mark.id)}" data-rbt-key="mark:${esc(mark.id)}" aria-label="${esc(turn.text.slice(mark.from,mark.to)+'. Show what was found')}">${esc(turn.text.slice(mark.from,mark.to))}</mark>`;at=mark.to;}
  return (html+plain(at,turn.text.length)).split(/\n\s*\n/).filter(p=>p.trim()).map(p=>`<p>${p}</p>`).join('');
 }
 function sourceLine(f){
  if(!f.sources.length)return '<p class="rbt-src">No outside source is recorded for this.</p>';
  return `<p class="rbt-src">From ${f.sources.map(text=>{const src=model.source(text),label=esc(src.name);return (src.link?label.replace(esc(src.link),`<a href="https://${esc(src.link)}" target="_blank" rel="noopener noreferrer">${esc(src.link)}</a>`):label)+(src.grade?', '+src.grade:'');}).join('; ')}.</p>`;
 }
 function planForm(id,f){
  const plan=window.ResearchStandard.plan(id,f.id);
  if(!plan)return '<p role="alert">This finding changed. Reopen Research.</p>';
  const choose=plan.bindings.length>1?`<label>Which text<select data-rbt-binding data-rbt-key="binding"><option value="">Choose one</option>${plan.bindings.map(b=>`<option value="${esc(b.id)}" ${b.id===plan.bindingId?'selected':''}>${esc(b.title)}</option>`).join('')}</select></label>`:'';
  if(!plan.ready)return choose+`<p role="status">${esc(plan.reason)}</p>${plan.needsDraft?'<button type="button" class="ar-secondary" data-research-open-draft data-rbt-key="draft">Open my text</button>':''}`;
  return choose+`<label>What you want to say<textarea rows="4" data-rbt-narration data-rbt-key="narration" placeholder="Say it your way">${esc(plan.narration)}</textarea></label>
   <label>Put it after<select data-rbt-anchor data-rbt-key="anchor"><option value="">Decide later</option>${plan.paragraphs.map(p=>`<option value="${esc(p.id)}" ${p.id===plan.anchorId?'selected':''}>${esc(p.text.slice(0,90))}</option>`).join('')}</select></label>
   <p class="rbt-src">This goes into your plan for the text. The text itself stays as it is until you change it.</p>
   <div class="rbt-acts"><button type="button" class="ar-primary" data-rbt-decide="include" data-rbt-key="include">Add to my plan</button><button type="button" class="ar-secondary" data-rbt-decide="leave-out" data-rbt-key="leave">Leave it out</button></div>`;
 }
 function note(id,f,s){
  const open=s.open===f.id,plan=window.ResearchStandard.plan(id,f.id),planned=plan?.saved==='include'?', in your plan':plan?.saved==='leave-out'?', left out':'';
  const head=`<button type="button" class="rbt-head" aria-expanded="${open}" data-rbt-open="${esc(f.id)}" data-rbt-key="note:${esc(f.id)}"><span class="rbt-status ${f.group}">${esc(f.status+planned)}</span><span class="rbt-title">${esc(f.title)}</span></button>`;
  if(!open)return `<article class="rbt-note" data-rbt-note="${esc(f.id)}">${head}</article>`;
  const mode=(key,label,kind)=>`<button type="button" class="${kind}" data-rbt-mode="${key}" data-rbt-key="mode:${key}" aria-expanded="${s.mode===key}">${label}</button>`;
  return `<article class="rbt-note open" data-rbt-note="${esc(f.id)}">${head}${f.found.map(t=>`<p>${esc(t)}</p>`).join('')}${f.todo.length?`<h3>What to do</h3>${f.todo.map(t=>`<p>${esc(t)}</p>`).join('')}`:''}${sourceLine(f)}
   <div class="rbt-acts">${mode('use','Use in my text','ar-primary')}${mode('ask','Ask about this','ar-secondary')}${mode('look','Look further','ar-secondary')}</div>
   ${s.message?`<p role="status">${esc(s.message)}</p>`:''}${s.error?`<p role="alert">${esc(s.error)}</p>`:''}
   ${s.mode==='use'?`<div class="rbt-work">${planForm(id,f)}</div>`:s.mode?`<div class="rbt-work" data-rbt-tools="${s.mode}"></div>`:''}</article>`;
 }
 function html(p,data,s){
  const byId=new Map(data.findings.map(f=>[f.id,f])),title=data.name||p.title||p.name||'',sub=esc(title)+(data.checked?`<span>${title?', ':''}checked ${esc(data.checked)}</span>`:'');
  const head=`<header><h1>Research</h1><p>${sub}</p><button type="button" class="ar-secondary" data-rbt-more data-rbt-key="more">${s.more?'Back to the findings':'More'}</button></header>`;
  if(s.more)return head;
  const groups=data.groups.filter(g=>g.count),filters=groups.length<2?'':`<div class="rbt-filters" role="group" aria-label="Show">${[{key:'all',label:'All',count:data.findings.length},...groups].map(g=>`<button type="button" class="ar-secondary" data-rbt-filter="${g.key}" data-rbt-key="filter:${g.key}" aria-pressed="${s.filter===g.key}">${esc(g.label)} ${g.count}</button>`).join('')}</div>`;
  const shown=ids=>ids.map(id=>byId.get(id)).filter(f=>f&&inFilter(s,f)).map(f=>note(p.id,f,s)).join('');
  // A long stretch with nothing found in it folds to one line, so the next finding is never pages away.
  const turnHTML=t=>`<section class="rbt-turn"><div class="rbt-said"><h2>${esc(who(t.speaker))} <span>${esc(model.clock(t.at))}</span></h2>${words(t,s,byId)}</div><div class="rbt-notes">${shown(t.findings)}</div></section>`;
  let turns='',quiet=[];const settle=()=>{if(quiet.length>2&&!s.wide.has(quiet[0].index))turns+=`<div class="rbt-quiet-row"><button type="button" class="ar-secondary rbt-quiet" data-rbt-wide="${quiet[0].index}" data-rbt-key="wide:${quiet[0].index}">Show ${quiet.length} turns without findings</button></div>`;else turns+=quiet.map(turnHTML).join('');quiet=[];};
  for(const t of data.turns){if(t.findings.some(id=>inFilter(s,byId.get(id)))){settle();turns+=turnHTML(t);}else if(s.filter==='all')quiet.push(t);}settle();
  const loose=shown(data.findings.filter(f=>f.turn===null).map(f=>f.id));
  return head+filters+turns+(loose?`<section class="rbt-turn rbt-loose">${data.turns.length?'<div class="rbt-said"><h2>Not tied to one moment in the talk</h2></div>':''}<div class="rbt-notes">${loose}</div></section>`:'');
 }

 // The question tools keep their own panel. It is moved into the open note, never rebuilt here.
 function adopt(ws,s){
  const slot=view.root.querySelector('[data-rbt-tools]');if(!slot||slot.firstChild)return;
  const point=[...ws.querySelectorAll('.research-standard [data-research-point]')].find(n=>n.dataset.researchPoint===s.open),tools=point?.querySelector('.research-work-tools');
  const button=tools?.querySelector(s.mode==='ask'?'[data-research-ask-point]':'[data-research-work-tool="depth"]'),panel=tools?.querySelector('.research-work-panel')||view.panel;
  if(!button||!panel){slot.textContent='The question tools are not connected here yet. The finding above stays readable.';return;}
  view.panel=panel;slot.append(panel);button.click();if(s.mode==='look')panel.querySelector('[data-rpb-tool="atlas"]:not(:disabled)')?.click();
 }
 function giveBack(){const panel=view?.panel;if(!panel)return;const ws=view.root.parentElement;view.panel=null;const home=[...(ws?.querySelectorAll('.research-standard .research-work-tools')||[])].find(n=>!n.querySelector('.research-work-panel'));
  if(home){home.append(panel);home.open=false;}else panel.remove();}

 function draw(anchor){
  const {root,data,p}=view,s=state(p.id),active=root.contains(document.activeElement)?document.activeElement.dataset?.rbtKey:'',find=key=>key&&[...root.querySelectorAll('[data-rbt-key]')].find(n=>n.dataset.rbtKey===key),before=anchor&&find(anchor)?.getBoundingClientRect().top;
  const ws=root.parentElement;giveBack();root.innerHTML=html(p,data,s);ws?.classList.toggle('rbt-more',s.more);
  if(ws&&s.mode&&s.mode!=='use')adopt(ws,s);
  const same=find(active);same?.focus?.({preventScroll:true});
  const moved=anchor&&find(anchor);if(moved&&before!==undefined)root.scrollTop+=moved.getBoundingClientRect().top-before;
 }
 function sync(){
  const ws=document.getElementById('workspace'),p=here(),talk=p&&window.ResearchStandard.talk(p.id);
  if(!ws||!talk?.points.length||!ws.querySelector('.research-standard [data-research-point]')){ws?.classList.remove('rbt-on','rbt-more');if(view&&!p){view.root.remove();view=null;}return;}
  const s=state(p.id),planKey=JSON.stringify(talk.points.map(n=>window.ResearchStandard.plan(p.id,n.id)).map(n=>n&&[n.ready,n.saved,n.reason,n.bindingId,n.anchorId,n.paragraphs.length]));
  let fresh=false;
  if(!view||view.p.id!==p.id||view.talk!==talk.key){
   const root=view?.root||document.createElement('div');root.className='rbt';
   const data=model.build({points:talk.points,units:window.ResearchStandardAdapter.talk(talk.records),checked:model.checkedOn(talk.records)});
   data.name=model.named(talk.records);
   view={root,p,data,talk:talk.key,plan:'',panel:null};fresh=true;
   if(s.open===undefined||s.open&&!data.findings.some(f=>f.id===s.open))s.open=(data.findings.find(f=>f.group==='off')||[...data.findings].sort((a,b)=>(a.turn??1e6)-(b.turn??1e6))[0])?.id||'';
   if(s.filter!=='all'&&!data.findings.some(f=>f.group===s.filter))s.filter='all';
  }
  if(!view.root.onclick)wire(view.root);
  ws.classList.add('rbt-on');
  if(view.root.parentElement!==ws){const top=view.root.scrollTop||view.top||0;ws.prepend(view.root);view.root.scrollTop=top;fresh=true;}
  if(fresh||view.plan!==planKey){view.plan=planKey;const top=view.top||0;draw();if(top)view.root.scrollTop=top;}
  ws.classList.toggle('rbt-more',s.more);
 }
 function change(fn,anchor){const s=state(view.p.id);fn(s);draw(anchor);}
 function open(id){
  if(!view?.root.isConnected)return false;const f=view.data.findings.find(f=>f.ids.includes(id));if(!f)return false;
  change(s=>{s.open=f.id;s.mode='';s.message=s.error='';s.more=false;if(!inFilter(s,f))s.filter='all';});
  const target=[...view.root.querySelectorAll('[data-rbt-note]')].find(n=>n.dataset.rbtNote===f.id);target?.scrollIntoView?.({block:'center'});target?.querySelector('button')?.focus({preventScroll:true});return true;
 }
 function wire(root){
  root.onclick=event=>{
   const t=event.target.closest('[data-rbt-open],[data-rbt-wide],[data-rbt-filter],[data-rbt-more],[data-rbt-mode],[data-rbt-decide]');if(!t||!root.contains(t))return;const key=t.dataset.rbtKey,id=view.p.id;
   if(t.matches('[data-rbt-open]')){const next=t.dataset.rbtOpen,mark=t.matches('mark');change(s=>{s.open=s.open===next&&!mark?'':next;s.mode=s.message=s.error='';},key);
    if(mark&&matchMedia('(max-width:900px)').matches)[...root.querySelectorAll('[data-rbt-note]')].find(n=>n.dataset.rbtNote===next)?.scrollIntoView?.({block:'nearest'});}
   else if(t.matches('[data-rbt-filter]'))change(s=>{s.filter=t.dataset.rbtFilter;const fits=view.data.findings.filter(f=>inFilter(s,f));if(!fits.some(f=>f.id===s.open)){s.open=fits.sort((a,b)=>(a.turn??1e6)-(b.turn??1e6))[0]?.id||'';s.mode=s.message=s.error='';}});
   else if(t.matches('[data-rbt-wide]'))change(s=>{s.wide.add(Number(t.dataset.rbtWide));});
   else if(t.matches('[data-rbt-more]'))change(s=>{s.more=!s.more;});
   else if(t.matches('[data-rbt-mode]'))change(s=>{s.mode=s.mode===t.dataset.rbtMode?'':t.dataset.rbtMode;s.message=s.error='';},key);
   else{const s=state(id),point=s.open,scope=window.ResearchStandard.snapshot(id)?.scope,decision=t.dataset.rbtDecide;t.disabled=true;
    window.ResearchStandard.decide({scope,pointId:point,decision}).then(()=>{s.mode='';s.error='';s.message=decision==='include'?'Added to your plan. Your text is unchanged.':'Left out. You can change your mind here.';},error=>{s.error=error.message;}).finally(()=>{if(view?.p.id===id)draw();});}
  };
  root.onkeydown=event=>{if(event.target.matches('mark[data-rbt-open]')&&(event.key==='Enter'||event.key===' ')){event.preventDefault();event.target.click();}};
  root.oninput=event=>{if(event.target.matches('[data-rbt-narration]'))window.ResearchStandard.setPlan(view.p.id,state(view.p.id).open,{narration:event.target.value});};
  root.onchange=event=>{const t=event.target,id=view.p.id;if(t.matches('[data-rbt-anchor]'))window.ResearchStandard.setPlan(id,state(id).open,{anchorId:t.value});else if(t.matches('[data-rbt-binding]'))void window.ResearchStandard.selectPart(id,t.value);};
  root.addEventListener('scroll',()=>{if(root.isConnected)view.top=root.scrollTop;},{passive:true});
 }
 window.researchBesideTalk={sync,open};
 window.c3Shell?.register('research-beside-talk',sync,{order:95,ignore:'.rbt'});
})();
