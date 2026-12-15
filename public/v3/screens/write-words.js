/* Version three: Write, his own spoken words beside the page. The Sources column holds the lines he kept first, then each
   transcript, then whatever else is attached; every line is heard from its own moment, and one press sets a line into the
   page as a quote where his cursor is. The column starts closed, remembers on this device whether he left it open, and on a
   phone is a sheet.
   A line is placed in one save of its own (study-draft.save), after his unsaved words have been saved in theirs, so one Undo
   takes back that line and nothing else. It is then tied, line by line, to its exact place in the transcript he put in use
   (study-draft.quote-link.post), which is also where its moment comes from. The tie holds while those exact words stand in
   the page: typed over or taken back, the words are only words again. Nothing is placed without his press, and his own
   words are never changed: a cursor inside a word, or inside a quote already placed, places the line just after it.
   Two halves: the pure half (window.ArWriteWords, tests/v3-write-words.test.mjs) and the half write.js calls with the open
   page's shared state (W). */
(function(root){
 'use strict';
 const flat=text=>String(text??'').replace(/\s+/g,' ').trim();
 const unescaped=raw=>String(raw).replace(/\\([\\`*_[\]<>#])/g,'$1');// the transcript's file marks these so they stay plain words
 /** Where a line goes into a paragraph: {text, from, to}, the quoted words standing at from..to. `held` is the quotes
     already there ([from,to] with their marks). Every letter that was there is still there, in the same order. */
 function setIn(text,at,words,held=[]){
  let n=Math.max(0,Math.min(Number.isInteger(at)?at:text.length,text.length));
  const inside=held.find(([a,b])=>n>a&&n<b);if(inside)n=inside[1];
  const part=c=>!!c&&/[\p{L}\p{N}\p{M}’'\-\uD800-\uDFFF]/u.test(c);
  if(n>0&&part(text[n-1]))while(n<text.length&&part(text[n]))n++;
  // After a word the mark that closes it stays with it: "wait|." becomes "wait. “…”".
  if(n>0&&!/\s/.test(text[n-1]))while(n<text.length&&/[.,;:!?…)\]”"]/.test(text[n]))n++;
  const before=text.slice(0,n),after=text.slice(n),lead=before&&!/[\s(\[—–]$/.test(before)?' ':'',trail=after&&!/^[\s.,;:!?…)\]”]/.test(after)?' ':'';
  const from=n+lead.length+1;
  return {text:before+lead+'“'+words+'”'+trail+after,from,to:from+words.length};
 }
 /** The ties that were made together are one quote again: neighbouring lines of one recording, one space apart. */
 function quotes(links){
  const all=(links||[]).filter(l=>l.moment).sort((a,b)=>a.paragraph.id<b.paragraph.id?-1:a.paragraph.id>b.paragraph.id?1:a.paragraph.blockHash<b.paragraph.blockHash?-1:a.paragraph.blockHash>b.paragraph.blockHash?1:a.paragraph.from-b.paragraph.from),out=[];
  for(const l of all){
   const last=out.at(-1),p=l.paragraph,m=l.moment;
   if(last&&last.paragraph===p.id&&last.blockHash===p.blockHash&&last.jobId===m.jobId&&p.from===last.to+1&&m.index>last.index){last.text+=' '+p.text;last.to=p.to;last.index=m.index;last.end=m.end;last.indexes.push(m.index);}
   else out.push({id:l.id,paragraph:p.id,blockHash:p.blockHash,from:p.from,to:p.to,text:p.text,jobId:m.jobId,index:m.index,indexes:[m.index],start:m.start,end:m.end});
  }
  return out;
 }
 /** Where each quote stands on the page now, by paragraph: in its own paragraph, or, when a paragraph was split, joined or
     put back, in the only other place that holds those exact words. Words said twice and not where they were placed mark nothing. */
 function standing(list,rows){
  const out=new Map(),taken=[],at=(row,text)=>{const found=[];for(let i=row.text.indexOf(text);i>=0;i=row.text.indexOf(text,i+1))found.push(i);return found;};
  for(const q of list){
   const own=rows.find(r=>r.id===q.paragraph),here=own?at(own,q.text):[];
   let row=own,from=here.includes(q.from)?q.from:here.length===1?here[0]:-1;
   if(from<0&&!here.length){const all=rows.flatMap(r=>at(r,q.text).map(i=>[r,i]));if(all.length===1)[row,from]=all[0];}
   if(from<0||taken.some(t=>t.row===row&&from<t.to&&from+q.text.length>t.from))continue;
   const to=from+q.text.length;taken.push({row,from,to});if(!out.has(row.id))out.set(row.id,[]);out.get(row.id).push({...q,from,to});
  }
  for(const l of out.values())l.sort((a,b)=>a.from-b.from);
  return out;
 }
 /** The marks the writing page's own save refuses in plain words (draft-correspondence.mjs), and # which the transcript's
     file writes differently: a line with one is heard and read here, and is never sent to fail. */
 const MARKS=/[[\]*_`<>={}\\#]|%%/;
 /** Whether a line can be tied: 'yes' with its places, 'unused' when its transcript is not in use, 'changed' when the
     transcript in use says something else, or 'marks' when the page could not hold it word for word. */
 function tiesFor(recording,indexes,words){
  if(!recording)return {state:'unused',ties:[]};
  const lines=indexes.map(i=>recording.lines.find(l=>l.index===i)).filter(Boolean),said=lines.filter(l=>flat(unescaped(l.quote)));
  // A line he took out of the transcript is an empty line there, and is not part of what he reads either.
  if(flat(said.map(l=>unescaped(l.quote)).join(' '))!==words)return {state:'changed',ties:[]};
  if(MARKS.test(words))return {state:'marks',ties:[]};
  return {state:'yes',ties:said};
 }
 const pure={flat,setIn,quotes,standing,tiesFor};root.ArWriteWords=Object.freeze(pure);
 const v2=root.v2;if(!v2?.shared)return;

 const doc=root.document,OPEN='ar-v3-write-sources',WIDE='(min-width:851px)';
 const coss=o=>{try{return root.coss.button(o);}catch{return '';}},QUIET=coss({variant:'ghost',size:'sm'}),CLOSE=coss({variant:'ghost',size:'icon-sm'});
 const PLAY='<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path class="go" d="M5 3.2v9.6L12.6 8z"/><path class="stop" d="M4.5 3.5h2.4v9H4.5zM9.1 3.5h2.4v9H9.1z"/></svg>';
 const wide=()=>!root.matchMedia||root.matchMedia(WIDE).matches;
 v2.shared['write-words']=function(W){
  const {esc,uuid}=W.lib,{st,clk,page,ctx,id,$,scope,dirty,say}=W;
  const clock=s=>root.ArSubjectTranscript.clock(s),subject=()=>v2.href('subject/:id',{id});
  let D=null,asked=0,places=null,marks=new Map(),links=[],caret=null,on=null;
  const shut=new Set(),audio=new Map();
  const gone=()=>clk.gone||ctx.signal.aborted;

  // ---------- open or closed ----------
  const remembered=()=>{try{return wide()&&root.localStorage.getItem(OPEN)==='open';}catch{return false;}};
  function show(yes,{keep=true}={}){
   st.src=yes;const w=$('.wr-work');if(w)w.dataset.src=yes?'open':'closed';
   page.querySelectorAll('[data-wr="src"][aria-pressed]').forEach(x=>x.setAttribute('aria-pressed',String(yes)));
   if(keep&&wide())try{root.localStorage.setItem(OPEN,yes?'open':'closed');}catch{/* it starts closed next time */}
   if(yes){if(!D)void load();else paint();}else stop();
  }
  function toggle(from){const yes=!st.src;show(yes);if(!yes&&from?.closest?.('[data-wr-src]'))[...page.querySelectorAll('[data-wr="src"][aria-pressed]')].find(b=>b.getClientRects().length)?.focus({preventScroll:true});}

  // ---------- what is beside him ----------
  const kindOf=s=>{const k=String(s.kind||s.role||'').toLowerCase();return /record|audio|voice|video|transcript/.test(k)?'Recording':/note/.test(k)?'Your note':/photo|image/.test(k)?'Photograph':/link|web/.test(k)?'Link':'Source';};
  async function load(){
   // Just after a page is saved the app can refuse a read for a moment, so one refused that way is asked again.
   const mine=++asked,read=(...a)=>v2.call(...a).catch(e=>{if(e?.kind!=='stale')throw e;return new Promise(r=>setTimeout(r,400)).then(()=>v2.call(...a));}),quiet=p=>p.then(v=>v,()=>null);
   if(!D)paint();
   const [lines,places_,inUse,jobs,cat,looked]=await Promise.all([read('subject-lines',{parentStudyId:id}).then(v=>v,error=>({error})),quiet(read('study-draft.quote-link.places',scope())),quiet(read('study-draft.capture-sources.list',scope())),quiet(read('recordings',{})),quiet(read('study-ai.read',scope())),quiet(read('subject-facts',{parentStudyId:id}))]);
   if(mine!==asked||gone())return;
   places=places_?.recordings||[];
   const sources=inUse?.sources||[],ids=new Set(sources.map(s=>s.id)),kept=lines?.lines||[],byId=new Map((jobs?.jobs||[]).map(j=>[j.id,j])),had=new Map((D?.recordings||[]).map(r=>[r.job,r])),recs=[];
   const add=(job,title)=>{if(job&&!recs.some(r=>r.job===job))recs.push({...(had.get(job)||{view:null,error:''}),job,title:title||byId.get(job)?.title||'Recording'});};
   for(const j of jobs?.jobs||[])if(ids.has(j.sourceId)&&j.state==='done'&&j.transcriptReady)add(j.id,j.title);
   for(const p of places)add(p.jobId,p.title);for(const l of kept)add(l.jobId);
   const own=new Set([...(jobs?.jobs||[]).filter(j=>recs.some(r=>r.job===j.id)).map(j=>j.sourceId),...sources.filter(s=>s.kind==='transcript').map(s=>s.id)]);
   const other=(cat?.sourceCatalog||[]).filter(s=>!/^author-page:/.test(String(s.id))&&s.title&&s.id!=='collection-initial-edition'&&!s.missing&&!own.has(s.sourceId||s.id)&&!/^added:/.test(String(s.id))).map(s=>({title:String(s.title),kind:kindOf(s)})).filter(s=>jobs||s.kind!=='Recording');// without the list of recordings, which of them are already above is not known
   if(!D)recs.forEach((r,i)=>{if(i)shut.add(r.job);});
   D={kept,keptError:lines?.error?lines.error.message||'The lines you kept could not be read.':'',recordings:recs,other,facts:looked&&root.ArSubjectFacts?root.ArSubjectFacts.kept(looked):[]};
   paint();
   // A transcript is read when it is open, so a subject with many recordings opens as quickly as one with none.
   await Promise.all(recs.filter(r=>!shut.has(r.job)).map(r=>readTalk(r,true)));
  }
  async function readTalk(r,again=false){
   if(r.view&&!again)return;
   try{r.view=await v2.call('transcript-check.id',{id:r.job});r.error='';}catch(error){if(!r.view)r.error=error?.message||'This transcript could not be read.';}
   if(!gone()&&D?.recordings.some(x=>x.job===r.job)){const at=D.recordings.findIndex(x=>x.job===r.job);D.recordings[at]=r;paint();}
  }
  /** Every line the column shows, as one kind of thing: a key, its recording, its transcript lines, its words and its moment. */
  const keptRow=l=>({key:'k:'+l.id,job:l.jobId,indexes:l.indexes,words:flat(l.words),speaker:l.speaker,start:l.start,end:l.end,kept:true,lost:!['kept','corrected'].includes(l.state),note:l.note?l.note+(l.kept?' It said: '+l.kept:''):''});
  function talkRows(r){
   const T=root.ArSubjectTranscript,out=[];let last=null;
   T.passages(r.view).forEach(p=>{const w=T.wordsOf(r.view,p).text,who=T.nameOf(r.view.speakers,p.speaker);if(!w)return;out.push({key:'t:'+r.job+':'+p.indexes[0],job:r.job,indexes:p.indexes.filter(i=>!(r.view.leftOut||[]).includes(i)),words:w,speaker:who===last?'':who,start:p.start,end:p.end});last=who;});
   return out;
  }
  let rows=new Map();
  function line(l){
   rows.set(l.key,l);const time=clock(l.start),tie=tiesFor(places?.find(p=>p.jobId===l.job),l.indexes,l.words),can=st.human&&places&&!l.lost&&tie.state==='yes';
   const why=st.human&&!l.lost&&tie.state==='changed'?`<small>The transcript in use has other words here. <a href="${esc(subject())}">Use it again</a> to place this line.</small>`:st.human&&!l.lost&&tie.state==='marks'?'<small>It holds a mark the page cannot keep, so it cannot be placed.</small>':'';
   return `<li class="wr-say" data-line="${esc(l.key)}"><div class="wr-say-h"><button type="button" class="${QUIET} wr-say-p" data-ws="play" aria-label="Play from ${time}">${PLAY}<span>${time}</span></button><span class="wr-say-w">${esc(l.speaker||'')}</span>${can?`<button type="button" class="${QUIET} wr-say-b" data-ws="place" aria-label="Place the line at ${time} in the page">Place</button>`:''}</div><p>${esc(l.words)}</p>${l.note?`<small>${esc(l.note)}</small>`:''}${why}</li>`;
  }
  const unused=job=>st.human&&places&&!places.some(p=>p.jobId===job);
  const useFirst=`<p class="wr-dim">To place these lines, <a href="${esc(subject())}">use this transcript</a> first.</p>`;
  function paint(){
   const box=$('[data-wr-src]');if(!box||box.querySelector('[data-quote-close]'))return;
   const head=`<div class="wr-src-h"><h2>Sources</h2><span>${D?D.recordings.length+D.other.length:''}</span><button type="button" class="${CLOSE} v2-ghost v2-icon-btn wr-src-x" data-wr="src" aria-label="Close sources">${v2.ui.icon('close')}</button></div>`;
   let body='';
   if(!D)body='<p class="wr-dim" role="status">Reading the sources</p>';
   else{
    rows=new Map();const parts=[],K=D.kept.map(keptRow),many=D.recordings.length>1;
    if(D.keptError)parts.push(`<section><h3>Kept lines</h3><p class="wr-dim" role="status">${esc(D.keptError)}</p></section>`);
    else if(K.length){const off=K.some(l=>!l.lost&&unused(l.job));parts.push(`<section aria-label="Kept lines"><h3>${esc(K.length===1?'1 kept line':K.length+' kept lines')}</h3>${off&&K.every(l=>l.lost||unused(l.job))?useFirst:off?`<p class="wr-dim">Some of these are from a transcript that is <a href="${esc(subject())}">not in use yet</a>, so they cannot be placed.</p>`:''}<ul class="wr-says-l">${K.map(line).join('')}</ul></section>`);}
    else if(D.recordings.length)parts.push(`<section><h3>Kept lines</h3><p class="wr-dim">None yet. Keep a line while you <a href="${esc(subject())}">read the transcript</a> and it stands here first.</p></section>`);
    for(const r of D.recordings){
     const closed=many&&shut.has(r.job),name=esc(many?r.title:'The transcript');
     parts.push(`<section aria-label="${name}"><h3>${many?`<button type="button" class="${QUIET}" data-ws="talk" data-job="${esc(r.job)}" aria-expanded="${!closed}">${name}</button>`:name}</h3>${closed?'':r.error?`<p class="wr-dim" role="status">${esc(r.error)}</p>`:!r.view?'<p class="wr-dim" role="status">Reading the transcript</p>':`${unused(r.job)?useFirst:''}<ul class="wr-says-l">${talkRows(r).map(line).join('')}</ul>`}</section>`);
    }
    // What he kept of the facts, to write from. They are not anyone's words, so they are read here and never placed as a quote.
    if(D.facts.length)parts.push(`<section aria-label="Facts you kept"><h3>${D.facts.length===1?'1 fact you kept':D.facts.length+' facts you kept'}</h3><ul class="wr-src-l">${D.facts.map(f=>`<li data-ws-fact><span>${esc(f.words)}<small>${esc(root.ArSubjectFacts.named(f))}</small></span></li>`).join('')}</ul></section>`);
    if(D.other.length)parts.push(`<section><h3>Also here</h3><ul class="wr-src-l">${D.other.map(s=>`<li><span><b>${esc(s.title)}</b><small>${esc(s.kind)}</small></span></li>`).join('')}</ul></section>`);
    body=parts.join('')||'<p class="wr-dim">No material is attached to this subject yet.</p>';
   }
   const html=head+body;if(box._wrHtml===html){hear();return;}
   const held=doc.activeElement?.closest?.('.wr-say')?.dataset.line,what=doc.activeElement?.dataset?.ws,top=box.scrollTop;
   box.innerHTML=html;box._wrHtml=html;box.scrollTop=top;
   if(held&&what)[...box.querySelectorAll('.wr-say')].find(n=>n.dataset.line===held)?.querySelector(`[data-ws="${what}"]`)?.focus({preventScroll:true});
   hear();
  }

  // ---------- hearing ----------
  /** The exact start and end of a run of lines when its transcript is open here; else the whole seconds the tie holds. */
  function moment(job,indexes,start,end){
   const s=D?.recordings.find(r=>r.job===job)?.view?.segments,a=s?.[indexes[0]],b=s?.[indexes.at(-1)];
   return a&&b&&Math.abs(a.start-start)<1.01?[a.start,b.end]:[start,end+1];
  }
  function player(job){
   if(audio.has(job))return audio.get(job);
   const a=new root.Audio();a.preload='metadata';audio.set(job,a);
   for(const x of ['timeupdate','pause','ended'])a.addEventListener(x,()=>{if(on?.job!==job)return;if(!a.paused&&!a.ended&&a.currentTime<on.end+.15)return;if(!a.paused)a.pause();on=null;hear();});
   a.src='/transcription/'+encodeURIComponent(job)+'/audio';return a;
  }
  function stop(){const was=on;on=null;if(was)audio.get(was.job)?.pause();hear();}
  function play(key,job,start,end){
   const again=on?.key===key;stop();if(again)return;
   const a=player(job);on={key,job,end};hear();
   const begin=()=>{if(on?.key!==key)return;a.currentTime=start;a.play().catch(()=>failed());},failed=()=>{if(on?.key!==key)return;on=null;hear();say('The recording could not be played just now.','bad');};
   if(a.readyState>=1)begin();else{a.addEventListener('loadedmetadata',begin,{once:true});a.addEventListener('error',failed,{once:true});if(a.error||a.networkState===3)a.load();}
  }
  function hear(){
   page.querySelectorAll('.wr-say').forEach(n=>{const now=on?.key===n.dataset.line,l=rows.get(n.dataset.line);n.classList.toggle('on',now);n.querySelector('[data-ws="play"]')?.setAttribute('aria-label',now?'Stop':'Play from '+clock(l?.start));});
   page.querySelectorAll('[data-quote-moment]').forEach(n=>{const now=on?.key==='q:'+n.dataset.quoteMoment;n.classList.toggle('on',now);const q=find(n.dataset.quoteMoment);n.title=now?'Press to stop':'Press to hear it from '+clock(q?.start)+', or Command Enter with the cursor in it';});
  }

  // ---------- the quotes on the page ----------
  const find=x=>{for(const l of marks.values()){const q=l.find(y=>y.id===x);if(q)return q;}return null;};
  /** The ties as the app holds them now. Marks are worked out again from the words on the page each time it is drawn. */
  function take(all){const before=JSON.stringify(links);links=quotes(all);return JSON.stringify(links)!==before;}
  const look=all=>{marks=links.length?standing(links,all):new Map();return marks;};
  function pressQuote(x){const q=find(x);if(!q)return;const [a,b]=moment(q.jobId,q.indexes,q.start,q.end);play('q:'+x,q.jobId,a,b);}

  // ---------- placing ----------
  const still=async()=>{for(let i=0;i<600&&(st.saving||st.creating||st.making)&&!gone();i++)await new Promise(r=>setTimeout(r,50));};
  /** His unsaved words go first, in a save of their own, so what Undo takes back afterwards is the line alone. */
  async function settle(){
   for(let i=0;i<8;i++){
    await still();if(gone()||st.conflict||st.stopped)return false;
    if(!dirty())return true;
    clearTimeout(clk.timer);if(!await W.save({quiet:true,hold:null,placing:true})&&dirty()&&st.fail)return false;
   }
   return !dirty();
  }
  async function place(key){
   const l=rows.get(key);if(!l||!st.human||st.placing||gone())return;
   if(st.conflict||st.recovered){say('Choose which words to keep first, then place the line.','warn');return;}
   const tie=tiesFor(places?.find(p=>p.jobId===l.job),l.indexes,l.words);if(tie.state!=='yes')return;
   const where=caret&&{...caret},prev=where&&W.order().findIndex(r=>r.id===where.id),before=where&&prev>0?W.order()[prev-1].id:null;
   st.placing=true;paintPlacing();let pid=null,at=0,sent=false;
   try{
    if(!await settle()){say('Your words are not saved yet, so the line was not placed. Try again when they are.','bad');return;}
    const row=where&&st.rows.find(r=>r.id===where.id),into=row&&row.safe&&row.kind!=='heading';
    if(into){
     const q=setIn(row.words,where.at,l.words,(look(W.order()).get(row.id)||[]).map(x=>[x.from-1,x.to+1]));
     pid=row.id;at=q.to+1;st.edits.set(pid,{text:q.text,orig:row.words,at:Date.now()});
    }else{
     // An empty paragraph takes the line; a heading, or a passage kept as it is, is followed by it; with no cursor it goes last.
     W.ensureTail();const empty=where&&st.added.find(a=>a.id===where.id&&!String(a.text).trim())||(!where||!row&&!before)&&st.added.find(a=>!String(a.text).trim());
     const a=empty||{id:uuid(),afterId:row?row.id:before,text:''};if(!empty)st.added.push(a);
     a.text='“'+l.words+'”';pid=a.id;at=a.text.length;
    }
    W.paintText();W.stash();
    sent=await W.save({hold:null,placing:true,undoText:'Line placed.',focus:where&&wide()?{id:pid,at}:null});
    if(!sent){if(!gone())say(st.conflict?'A newer version of this piece was saved meanwhile. The line waits with your words.':'The line is on the page and is not saved yet. It is kept on this device.','bad');return;}
    await still();
    if(!await tieUp(pid,l.words,tie.ties))say('The line is on the page, but it could not be tied to its moment. Undo takes it back.','bad');
    await W.loadQuoteLinks({again:true});
    if(!wide())show(false,{keep:false});
    [...page.querySelectorAll('[data-row]')].find(n=>n.dataset.row===pid)?.scrollIntoView?.({block:'nearest'});
   }finally{st.placing=false;paintPlacing();W.paintSaved();if(!gone()&&dirty())W.schedule(300);}
  }
  function paintPlacing(){page.querySelectorAll('[data-ws="place"]').forEach(b=>b.setAttribute('aria-disabled',String(!!st.placing)));}
  /** One tie for each line of the transcript the quote is made of, each at its exact place in the saved paragraph. */
  async function tieUp(pid,words,ties){
   const row=st.rows.find(r=>r.id===pid),rec=ties.length&&places.find(p=>p.lines.includes(ties[0])),start=row?row.words.indexOf('“'+words+'”')+1:0;
   if(!row||!rec||!start)return false;
   const expected=st.base.expected;let cursor=start;const made=[];
   for(const t of ties){
    const from=row.words.indexOf(t.quote,cursor);if(!t.quote||from<0||from+t.quote.length>start+words.length)continue;cursor=from+t.quote.length;
    made.push({...scope(),operationId:uuid(),expected,paragraph:{id:pid,blockHash:row.hash,from,to:cursor,text:t.quote},source:{id:rec.id,hash:rec.hash,from:t.from,to:t.to,quote:t.quote}});
   }
   if(!made.length)return false;
   for(const m of made){try{await v2.call('study-draft.quote-link.post',m);}catch(error){if(error?.kind!=='failed')return false;try{await v2.call('study-draft.quote-link.post',m);}catch{return false;}}}
   return true;
  }

  // ---------- events ----------
  const note=()=>{const el=doc.activeElement;if(el?.matches?.('[data-ed]')&&page.contains(el))caret={id:el.dataset.ed,at:el.selectionEnd};};
  doc.addEventListener('selectionchange',note);page.addEventListener('keyup',note);page.addEventListener('focusin',note);
  // The press keeps his cursor where it is: the paragraph does not lose it, and on a phone the keyboard does not jump.
  page.addEventListener('pointerdown',e=>{if(e.target.closest?.('[data-ws="place"]')){note();e.preventDefault();}});
  page.addEventListener('mousedown',e=>{if(e.target.closest?.('[data-ws="place"]'))e.preventDefault();});
  page.addEventListener('click',e=>{
   const b=e.target.closest?.('[data-ws]');if(!b||!page.contains(b))return;e.stopPropagation();
   if(b.dataset.ws==='talk'){const j=b.dataset.job;if(shut.has(j))shut.delete(j);else shut.add(j);paint();if(!shut.has(j))void readTalk(D.recordings.find(r=>r.job===j));return;}
   const key=b.closest('.wr-say')?.dataset.line,l=rows.get(key);if(!l)return;
   if(b.dataset.ws==='play'){const [a,z]=l.kept?[l.start,l.end]:moment(l.job,l.indexes,l.start,l.end);play(key,l.job,a,z);}else void place(key);
  });
  page.addEventListener('keydown',e=>{if(e.key==='Escape'&&st.src&&e.target.closest?.('[data-wr-src]')){e.preventDefault();e.stopPropagation();toggle(e.target);}});
  let later=null;const changed=()=>{clearTimeout(later);later=setTimeout(()=>{if(gone())return;if(st.src)void load();else D=null;},300);};
  ctx.on({kinds:['subject-lines*','transcript*','recordings*','study-draft.capture-sources*']},changed);
  function leaveWords(){clearTimeout(later);doc.removeEventListener('selectionchange',note);on=null;for(const a of audio.values()){a.pause();a.removeAttribute('src');}audio.clear();}
  ctx.signal.addEventListener?.('abort',leaveWords,{once:true});
  return {settle,paintSources:paint,loadSources:load,showSources:show,toggleSources:toggle,sourcesRemembered:remembered,takeTies:take,lookQuotes:look,hasQuotes:()=>links.length>0,quotesIn:rid=>marks.get(rid)||[],pressQuote,placing:()=>!!st.placing,hearQuotes:hear,place,leaveWords,playing:()=>on?.key||null};
 };
})(typeof window!=='undefined'?window:globalThis);
