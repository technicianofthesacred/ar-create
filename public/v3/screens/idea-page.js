/* Version three: one idea on its own page. It opens with a box to write or talk in; then what he wrote and said there, and
   the moments he put in it from any recording, in his order: hear one, hear them all in a row, move them, take one out. His
   words are kept exactly as they are; a recording is written out by itself. Its name, angle, photos and stage are changed in
   its panel on the board (ideas.js). Groups, links and things found for it are drawn but not built. */
(function(v2){
 'use strict';
 const M=v2.shared.moments,{esc,icon,say,undo}=v2.ui;
 const STAGE={idea:'Idea',drafting:'Drafting',made:'Made',posted:'Posted'};
 const root=window,DRAFT='ar-idea-words:',LONG=700;
 // Words typed and not saved yet stay with their idea when he leaves the page and comes back.
 const drafts=new Map(),draftOf=id=>{if(drafts.has(id))return drafts.get(id);try{return root.sessionStorage.getItem(DRAFT+id)||'';}catch{return '';}};
 const keepDraft=(id,text)=>{drafts.set(id,text);try{text?root.sessionStorage.setItem(DRAFT+id,text):root.sessionStorage.removeItem(DRAFT+id);}catch{/* this tab keeps it */}};
 const day=iso=>{const d=new Date(iso);return iso&&!Number.isNaN(d.getTime())?d.toLocaleDateString('en-GB',{day:'numeric',month:'long',...(d.getFullYear()===new Date().getFullYear()?{}:{year:'numeric'})}):'';};
 const STATE={saved:'Not written out yet',queued:'Waiting to be written out',running:'Being written out',failed:'Could not be written out'};
 v2.screen({id:'idea',title:'Idea',route:'idea/:id',
  render:()=>'<div class="v3-moments m3-page" data-m3-page><p class="m3-quiet" role="status">Opening the idea…</p></div>',
  mount(el,ctx){const s=screen(el.querySelector('[data-m3-page]'),ctx);ctx.leaveIdea=s.leave;return s.ready;},unmount(el,ctx){ctx.leaveIdea?.();}});

 function screen(el,ctx){
  const id=ctx.params.id,S={gone:false,idea:null,moments:[],held:[],silent:new Set(),full:new Set(),words:new Map(),saving:false,tried:null};let off=null,chain=Promise.resolve();
  const $=q=>el.querySelector(q);
  const player=M.player({changed:tone,missing:p=>{S.silent.add(p.jobId);say('The sound of “'+(S.moments.find(m=>m.id===p.key)?.recording||'that recording')+'” is not here, only its words.',{tone:'warn'});paint();}});
  const piece=m=>({key:m.id,jobId:m.jobId,start:m.start,end:m.end,exact:m.exact});
  const pieceOf=key=>{if(!key.startsWith('s:'))return piece(S.moments.find(m=>m.id===key));const j=S.held.find(h=>'s:'+h.sourceId===key).job;return {key,jobId:j.id,start:0,...(j.durationSeconds?{end:j.durationSeconds}:{})};};
  const row=m=>`<li class="m3-card" data-m3-row="${esc(m.id)}"><span class="m3-grip" aria-hidden="true">${icon('grip')}</span><div><p>${esc(m.words)}</p>${m.note?`<small class="m3-note">${esc(m.note)}</small>`:''}<div class="m3-under"><button type="button" class="ar-icon m3-play" data-m3-play="${esc(m.id)}" data-name="Play this moment" aria-label="Play this moment"${S.silent.has(m.jobId)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span><span class="m3-long">${M.long(m.seconds)}</span><a href="${esc(v2.href('recordings/:id',{id:m.jobId},{moment:m.id}))}">${esc([m.recording,m.speaker].filter(Boolean).join(', '))}</a></div></div>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-out="${esc(m.id)}" aria-label="Take this moment out" title="Take this moment out">${icon('close')}</button>`:''}</li>`;
  // ---------- the box: his words, written or spoken ----------
  function frame(){
   el.innerHTML=`<div data-m3-head></div>${v2.isHuman()?`<form class="m3-box" data-m3-box><textarea data-m3-text rows="2" maxlength="20000" aria-label="Write in this idea" placeholder="Write, or press Talk and say it"></textarea><div><button type="button" class="ar-secondary" data-m3-talk>${icon('mic')}Talk</button><span class="m3-grow"></span><button type="submit" class="ar-primary" data-m3-save hidden>Save</button></div></form>`:''}<section class="m3-kept" data-m3-held></section><section data-m3-moments></section>`;
   const t=$('[data-m3-text]');if(!t)return;t.value=draftOf(id);boxed();
   t.addEventListener('input',()=>{keepDraft(id,t.value);boxed();});
   t.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)){e.preventDefault();void write();}});
   $('[data-m3-box]').addEventListener('submit',e=>{e.preventDefault();void write();});
  }
  /** The box is as tall as what is in it, and Save is there once there are words. */
  function boxed(){const t=$('[data-m3-text]'),b=$('[data-m3-save]');if(!t)return;b.hidden=!t.value.trim();b.disabled=S.saving;t.style.height='';if(t.scrollHeight>t.clientHeight)t.style.height=t.scrollHeight+'px';}
  async function write(){
   const t=$('[data-m3-text]'),words=t.value;if(S.saving||!words.trim())return;S.saving=true;boxed();
   // The same words sent again after a lost answer carry the same id, so they are kept once.
   if(S.tried?.words!==words)S.tried={words,operationId:root.V2Client.uuid()};
   try{
    const r=await change(()=>v2.call('ideas.put',{id,words,operationId:S.tried.operationId}));S.tried=null;
    if(draftOf(id)===words){keepDraft(id,'');t.value='';}
    S.held=keep(r.held);if(!S.gone){paint();if(r.sourceId)undo('Saved in this idea.',()=>takeAway(r.sourceId));}
   }catch(error){say((error?.message||'That could not be saved.')+' Your words are still in the box.',{tone:'bad'});}
   finally{S.saving=false;if(!S.gone)boxed();}
  }
  function talk(){
   player.stop();
   v2.capture({view:'speak',onSaved:async(source,written)=>{
    try{const r=await v2.call('ideas.put',{id,sourceId:source.id});S.held=keep(r.held);if(!S.gone)paint();}
    catch(error){say('The recording is saved in your Library, but it could not be put in this idea: '+(error?.message||'the app did not answer')+'.',{tone:'bad'});return;}
    const note=await written;if(/not|could/.test(note||''))say(note,{tone:'warn'});if(!S.gone)await load();
   }});
  }
  const takeAway=async sourceId=>{const r=await change(()=>v2.call('ideas.take',{id,sourceId}));S.held=keep(r.held);await load();};
  async function takeKept(sourceId){
   player.stop();
   try{await takeAway(sourceId);undo('Taken out of this idea. It stays in your Library.',async()=>{await change(()=>v2.call('ideas.put',{id,sourceId}));await load();});}
   catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});await load();}
  }

  // ---------- what he wrote and said here ----------
  const saidIn=h=>h.job?S.words.get(h.job.id)?.text:undefined;
  /** A Library file written with headings and bold reads as it was meant to; his own notes and what was said stay as they are.
      Only how it looks: the words on the page are the words in the file. */
  const MARKED=/^#{1,6}\s|\*\*[^*\n]+\*\*/m,RULE=/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/,ROW=/^\s*\|.*\|\s*$/,DASHES=/^[\s|:-]+$/;
  function formatted(text){
   const reader=root.studyReadableMarkdown,out=[];let kind='',part=[];
   const cells=l=>l.trim().slice(1,-1).split(/(?<!\\)\|/).map(c=>reader.inline(c.trim().replace(/\\\|/g,'|')));
   const end=()=>{
    if(kind==='row'){const [top,...rest]=part.filter(l=>!DASHES.test(l)).map(cells);if(top)out.push(`<div class="m3-table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${top.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rest.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);}
    // The page and this part of it have the headings above these.
    else if(part.length)out.push(reader.render(part.join('\n')).replace(/<(\/?)h([1-3])>/g,(_,close,n)=>`<${close}h${n==='3'?4:3}>`));
    part=[];};
   const fenced=/^\s*```/m.test(text);
   for(const line of text.replace(/\r\n?/g,'\n').replace(/\[\[(?!term:)(?:[^\]|\n]*\|)?([^\]|\n]+)\]\]/g,'$1').split('\n')){
    if(!fenced&&RULE.test(line)){end();kind='';out.push('<hr>');continue;}
    const now=!fenced&&ROW.test(line)?'row':'';if(now!==kind){end();kind=now;}part.push(line);}
   end();return out.join('');}
  /** The start of a marked text, ended at a whole line, so no mark is cut in two. */
  function opening(text){
   const lines=text.slice(0,LONG).split('\n');if(lines.length>1)lines.pop();while(lines.length>1&&(!lines.at(-1).trim()||/^#{1,6}\s/.test(lines.at(-1))||RULE.test(lines.at(-1))))lines.pop();
   const last=lines.at(-1);if(ROW.test(last))return lines.join('\n')+'\n\n…';
   lines[lines.length-1]=((last.split('**').length%2)?last:last.replace(/\*\*(?!.*\*\*)/,'')).replace(/\s+$/,'')+'…';return lines.join('\n');}
  function keptRow(h){
   const key='s:'+h.sourceId,j=h.job,words=h.kind==='words'?h.words:h.kind==='recording'?saidIn(h):'',long=words?.length>LONG,open=S.full.has(key),marked=h.kind==='words'&&!!root.studyReadableMarkdown&&MARKED.test(words||''),shown=long&&!open?marked?opening(words):words.slice(0,LONG).replace(/\s+\S*$/,'')+'…':words;
   const ready=j?.state==='done'&&j.transcriptReady!==false,where=h.missing?'No longer in your Library':h.kind==='recording'&&!ready?STATE[j?.state]||'Not written out yet':'';
   return `<li data-m3-row="${esc(key)}"><div>${shown?marked?`<div class="m3-text">${formatted(shown)}</div>`:`<p>${esc(shown)}</p>`:h.kind==='words'?'':`<p class="m3-wait">${esc(h.kind==='recording'?where||(words===''?'No words were heard in it.':'Reading its words…'):h.title)}</p>`}<div class="m3-under">${j?`<button type="button" class="ar-icon m3-play" data-m3-play="${esc(key)}" data-name="Play what you said" aria-label="Play what you said"${S.silent.has(j.id)?' disabled':''}>${M.PLAY}</button><span class="m3-line"><i></i></span>${j.durationSeconds?`<span class="m3-long">${M.long(j.durationSeconds)}</span>`:''}`:''}<time>${esc(day(h.at))}</time>${long?`<button type="button" class="ar-quiet" data-m3-full="${esc(key)}">${open?'Show less':'Show all of it'}</button>`:''}${ready?`<a href="${esc(v2.href('recordings/:id',{id:j.id}))}">Open the recording</a>`:''}</div></div>${v2.isHuman()?`<button type="button" class="ar-icon m3-gone" data-m3-off="${esc(h.sourceId)}" aria-label="Take this out" title="Take this out">${icon('close')}</button>`:''}</li>`;
  }
  /** The recordings among them, each with where its transcript stands, and its words once they are there. */
  async function withJobs(held){
   if(!held.some(h=>h.kind==='recording'))return held;
   const jobs=(await v2.call('recordings')).jobs||[];
   return held.map(h=>h.kind==='recording'?{...h,job:jobs.find(j=>j.sourceId===h.sourceId)||null}:h);
  }
  const keep=held=>held.map(h=>({...h,job:S.held.find(x=>x.sourceId===h.sourceId)?.job}));
  async function readWords(){
   for(const h of S.held){
    const j=h.job;if(!j||j.state!=='done'||j.transcriptReady===false||S.words.get(j.id)?.fresh)continue;
    try{const view=await v2.call('transcript-check.id',{id:j.id}),out=new Set(view.leftOut||[]);S.words.set(j.id,{fresh:true,text:view.segments.filter((_,i)=>!out.has(i)).map(s=>M.lineWords(s).join(' ')).filter(Boolean).join(' ')});if(S.gone)return;paint();}
    catch{/* its own page says why; the next read tries again */}
   }
  }
  // Writing out takes a while and says nothing when it is done, so a recording still on its way is asked about again.
  let soon=0;const waiting=()=>{clearTimeout(soon);if(!S.gone&&S.held.some(h=>['queued','running'].includes(h.job?.state)))soon=setTimeout(()=>void load(),5000);};

  function paint(){
   if(S.gone||!S.idea)return;const i=S.idea,n=S.moments.length,total=S.moments.reduce((t,m)=>t+m.seconds,0),can=S.moments.some(m=>!S.silent.has(m.jobId));
   const facts=[v2.shared.ideas.formsSay(i.forms),STAGE[i.stage],i.series?i.series.name+', part '+i.series.part:''].filter(Boolean);
   off?.();off=null;ctx.setTitle(i.name);if(!$('[data-m3-head]'))frame();
   $('[data-m3-head]').innerHTML=`<a class="ar-quiet m3-back" href="#/">${icon('back')}Ideas</a><header class="m3-top">${i.photos[0]?`<img src="${esc(M.blob(i.photos[0]))}" alt="">`:''}<div><h1>${esc(i.name)}</h1>${i.note?`<p>${esc(i.note)}</p>`:''}<p class="m3-quiet">${facts.map(esc).join(' <i>|</i> ')}</p><a class="ar-secondary" href="${esc(v2.href('',{},{idea:id}))}">Change its details</a></div></header>`;
   $('[data-m3-held]').innerHTML=S.held.length?`<h2>Written and said</h2><ol>${S.held.map(keptRow).join('')}</ol>`:'';
   $('[data-m3-moments]').innerHTML=`<div class="m3-order"><h2>In your order</h2>${n?`<span class="m3-quiet">${M.count(n,'moment')}, ${M.long(total)}</span>`:''}<span class="m3-grow"></span>${n?`<button type="button" class="ar-secondary m3-all" data-m3-all${can?'':' disabled'}>${M.PLAY}<span>Play in this order</span></button>`:''}<a class="${n?'ar-secondary':'ar-primary'}" href="${esc(v2.href('recordings'))}">Add from a recording</a></div>
 ${n?`<ol class="m3-cards" data-m3-cards>${S.moments.map(row).join('')}</ol>`:'<p class="m3-quiet m3-empty">Nothing here yet. Open a recording, select the words that belong to this idea, and add them.</p>'}`;
   if(n>1&&v2.isHuman())off=v2.ui.reorder($('[data-m3-cards]'),{item:'li',label:li=>'“'+li.querySelector('p').textContent.slice(0,40)+'”',onMove:move});
   tone(player.state());
  }
  function tone(s){
   if(S.gone)return;
   for(const n of el.querySelectorAll('[data-m3-row]')){const on=s.playing&&n.dataset.m3Row===s.key,b=n.querySelector('[data-m3-play]');if(!b)continue;n.classList.toggle('on',on);n.style.setProperty('--done',on?s.done:0);if(b.classList.contains('on')!==on){b.classList.toggle('on',on);b.setAttribute('aria-label',on?'Stop':b.dataset.name);}}
   const all=$('[data-m3-all]');if(all){const on=s.playing&&s.row;if(all.classList.contains('on')!==on){all.classList.toggle('on',on);all.querySelector('span').textContent=on?'Stop':'Play in this order';}}
  }
  /** One change at a time; only this idea's moments are read back. */
  const change=run=>{const next=chain.then(run);chain=next.catch(()=>{});return next;};
  async function load(){
   try{const [board,r,h]=await Promise.all([v2.call('ideas'),v2.call('moments',{ideaId:id}),v2.call('ideas.held',{id}).catch(e=>{if(e?.status===404)return {held:[]};throw e;})]),held=await withJobs(h.held);if(S.gone)return;S.held=held;S.idea=board.ideas.find(i=>i.id===id)||null;S.moments=r.moments;
    if(!S.idea){el.innerHTML=v2.ui.none({title:'This idea is not on the board',lines:['It may have been let go, or the link is old.'],actions:[{href:'#/',label:'Back to Ideas'}]});return;}for(const w of S.words.values())w.fresh=false;paint();waiting();void readWords();}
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
   if(d.m3Play)return b.classList.contains('on')?player.stop():player.toggle(pieceOf(d.m3Play));
   if('m3Talk' in d)return talk();
   if(d.m3Off)return void takeKept(d.m3Off);
   if(d.m3Full){S.full.has(d.m3Full)?S.full.delete(d.m3Full):S.full.add(d.m3Full);paint();return el.querySelector(`[data-m3-full="${d.m3Full}"]`)?.focus({preventScroll:true});}
   if(d.m3Out)return void takeOut(d.m3Out);
  });
  let later=0;const refresh=()=>{clearTimeout(later);later=setTimeout(()=>{void chain.then(()=>S.gone||el.querySelector('.v2-dragging')?null:load());},200);};
  ctx.on({kinds:['moments*','ideas*','research-topics*','transcript*','recordings*']},refresh);ctx.on({},e=>{if(e?.reset)refresh();});
  return {ready:load(),leave(){S.gone=true;clearTimeout(later);clearTimeout(soon);off?.();player.close();}};
 }
})(window.v2);
