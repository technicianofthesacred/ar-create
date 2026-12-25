/* Version three: moments, the parts of recordings he marked (runtime/services/moments.mjs). What the recordings page, an
   idea's own page and the board share: how words are counted and timed, one player that plays an exact stretch or several
   in a row, and the place where he chooses the idea a moment goes in. Nothing here draws a page of its own; the pages are
   recordings.js and idea-page.js, and every class is m3- under .v3-moments (moments.css). */
(function(v2){
 'use strict';
 const {esc,icon,say,undo}=v2.ui,root=window,doc=document;
 const split=text=>String(text??'').split(/\s+/).filter(Boolean);
 const clock=s=>{const n=Math.max(0,Math.floor(Number(s)||0)),h=Math.floor(n/3600),m=Math.floor(n/60)%60;return (h?h+':'+String(m).padStart(2,'0'):m)+':'+String(n%60).padStart(2,'0');};
 /** How long a moment is: never 0:00, since something is always said. */
 const long=s=>clock(Math.max(1,Math.round(Number(s)||0)));
 const count=(n,one,many=one+'s')=>n===1?'1 '+one:n+' '+many;
 /** The words of one transcript line, counted exactly as the record counts them (lineWords in runtime/services/moments.mjs). */
 function lineWords(segment){const shown=split(segment.shown),stored=split(segment.text);return shown.length===stored.length?shown:stored;}
 function timeOf(segment,at){
  const words=lineWords(segment),timed=segment.words;
  if(Array.isArray(timed)&&timed.length===words.length&&timed[at][0]>=segment.start-1&&timed[at][1]<=segment.end+1)return {start:timed[at][0],end:timed[at][1],exact:true};
  const size=words.map(w=>w.length+1),all=size.reduce((a,b)=>a+b,0),before=size.slice(0,at).reduce((a,b)=>a+b,0),span=segment.end-segment.start;
  return {start:segment.start+span*before/all,end:segment.start+span*(before+size[at])/all,exact:at===0&&at===words.length-1};
 }
 /** The words between two places, [line, word] each and both included, with when they are said. */
 function stretch(view,from,to){
  const out=new Set(view.leftOut||[]),words=[];
  for(let l=from[0];l<=to[0];l++){if(out.has(l))continue;const w=lineWords(view.segments[l]);words.push(...w.slice(l===from[0]?from[1]:0,l===to[0]?to[1]+1:w.length));}
  const a=timeOf(view.segments[from[0]],from[1]),b=timeOf(view.segments[to[0]],to[1]);
  return {from,to,words:words.join(' '),start:a.start,end:Math.max(b.end,a.start+.2),exact:a.exact&&b.exact};
 }
 const before=(a,b)=>a[0]-b[0]||a[1]-b[1];
 /** One line's words as runs: each run is plain, or inside the moments named. */
 function runsOf(line,size,moments){
  const here=moments.filter(m=>m.from&&m.to&&m.from[0]<=line&&m.to[0]>=line).map(m=>({id:m.id,a:m.from[0]===line?m.from[1]:0,b:m.to[0]===line?m.to[1]+1:size}));
  const cuts=[...new Set([0,size,...here.flatMap(h=>[h.a,h.b])])].filter(n=>n>=0&&n<=size).sort((a,b)=>a-b),out=[];
  for(let i=0;i<cuts.length-1;i++)out.push({a:cuts[i],b:cuts[i+1],ids:here.filter(h=>h.a<=cuts[i]&&h.b>=cuts[i+1]).map(h=>h.id)});
  return out;
 }

 // ---------- the sound ----------
 const PLAY='<svg class="m3-pl" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path class="go" d="M5 3.2v9.6L12.6 8z"/><path class="stop" d="M4.500 3.500h2.400v9H4.500zM9.100 3.500h2.400v9H9.100z"/></svg>';
 const soundOf=job=>'/transcription/'+encodeURIComponent(job)+'/audio';
 /** One player for a page. Each piece is {key, jobId, start, end?, exact?}; several are played one after another. changed()
     is told what is playing and where; missing(piece) that a recording has no sound here, and the next one goes on. */
 function player({changed=()=>{},missing=()=>{}}={}){
  const audio=new root.Audio();audio.preload='auto';let list=[],at=-1,loaded=null,timer=0,ready=null,turn=0;
  const now=()=>at>=0?list[at]:null,edges=p=>({from:Math.max(0,p.start-(p.exact===false?.35:.06)),to:p.end===undefined?Infinity:p.end+(p.exact===false?.35:.12)});
  const tell=()=>changed(state());
  const state=()=>{const p=now();return {key:p?.key??null,jobId:p?.jobId??null,playing:!!p&&!audio.paused,time:audio.currentTime||0,done:p&&p.end!==undefined?Math.max(0,Math.min(1,(audio.currentTime-p.start)/Math.max(.1,p.end-p.start))):0,row:list.length>1};};
  const watch=()=>{clearInterval(timer);timer=setInterval(()=>{const p=now();if(!p)return clearInterval(timer);if(audio.currentTime>=edges(p).to||audio.ended)return next();tell();},40);};
  function load(job){
   if(loaded===job&&ready)return ready;loaded=job;
   ready=new Promise((ok,no)=>{const off=()=>{audio.removeEventListener('loadedmetadata',yes);audio.removeEventListener('error',bad);},yes=()=>{off();ok();},bad=()=>{off();loaded=null;ready=null;no(new Error('no sound'));};audio.addEventListener('loadedmetadata',yes);audio.addEventListener('error',bad);audio.src=soundOf(job);audio.load?.();});
   return ready;
  }
  async function go(i){
   const p=list[i],mine=++turn;at=i;clearInterval(timer);audio.pause();tell();
   try{await load(p.jobId);if(mine!==turn)return;audio.currentTime=edges(p).from;await audio.play();if(mine!==turn)return;watch();tell();}
   catch(error){if(mine!==turn||error?.name==='AbortError')return;missing(p);if(mine===turn)next();}
  }
  function next(){if(at+1<list.length)return void go(at+1);stop();}
  function stop(){turn++;clearInterval(timer);audio.pause();list=[];at=-1;tell();}
  return {state,stop,
   /** Press once to hear it, again to stop. */
   toggle(pieces){const all=[].concat(pieces),same=now()&&list.length===all.length&&list.every((p,i)=>p.key===all[i].key);if(same)return stop();if(!all.length)return;list=all;void go(0);},
   /** Whether a recording can be heard, and how long it is. */
   async hear(job){try{await load(job);return audio.duration||0;}catch{return null;}},
   close(){stop();audio.removeAttribute('src');loaded=null;ready=null;}};
 }

 // ---------- where it goes ----------
 const blob=id=>'/api/sources/blob?id='+encodeURIComponent(id);
 const matches=(ideas,words)=>{const want=split(words.toLocaleLowerCase());return ideas.filter(i=>want.every(w=>(i.name+' '+(i.series?.name||'')).toLocaleLowerCase().includes(w)));};
 /**
  * Choose the ideas a moment is in. moment: one already marked, whose ideas are ticked and change with each press; or
  * place: words not marked yet ({jobId, from, to, words}), marked with the first idea he presses, or on their own.
  * changed(answer) is told after every change.
  */
 async function choose({moment=null,place=null,changed=()=>{}}){
  const body=doc.createElement('div');body.className='v3-moments m3-choose';
  let board=null,now=moment,busy=false;
  const words=(moment||place).words,quote=words.length>220?words.slice(0,219).trimEnd()+'…':words;
  body.innerHTML=`<p class="m3-quote">${esc(quote)}</p><input class="ar-field" name="find" type="search" autocomplete="off" maxlength="80" aria-label="Find an idea, or name a new one" placeholder="Find an idea, or name a new one"><div class="m3-ideas" data-m3-list><p class="m3-quiet">Reading your ideas…</p></div>${moment?'':'<div class="m3-foot"><button type="button" class="ar-quiet" data-m3-only>Only mark it</button></div>'}`;
  const sheet=v2.ui.sheet({title:'Add to an idea',body}),field=body.querySelector('input'),list=body.querySelector('[data-m3-list]');field.focus();
  const paint=()=>{
   if(!board)return;const typed=field.value.replace(/\s+/g,' ').trim(),rows=matches(board.ideas,typed),held=doc.activeElement?.dataset?.m3Idea;
   list.innerHTML=rows.map(i=>{const on=!!now?.ideas?.includes(i.id);return `<button type="button" class="m3-idea" data-m3-idea="${esc(i.id)}" aria-pressed="${on}">${i.photos[0]?`<img src="${esc(blob(i.photos[0]))}" alt="" loading="lazy">`:'<i></i>'}<span><b>${esc(i.name)}</b>${i.series?`<small>${esc(i.series.name)}, part ${i.series.part}</small>`:''}</span>${on?icon('check'):''}</button>`;}).join('')
    +(typed&&!rows.some(i=>i.name.toLocaleLowerCase()===typed.toLocaleLowerCase())?`<button type="button" class="m3-idea new" data-m3-new>${icon('plus')}<span>New idea: <b>${esc(typed)}</b></span></button>`:'')||'<p class="m3-quiet">No ideas yet. Type a name to start the first one.</p>';
   if(held)list.querySelector(`[data-m3-idea="${held}"]`)?.focus({preventScroll:true});
  };
  const run=async fn=>{if(busy)return;busy=true;body.classList.add('busy');try{await fn();}catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});}finally{busy=false;body.classList.remove('busy');}};
  const mark=ideaId=>v2.call('moments.mark',{jobId:place.jobId,from:place.from,to:place.to,words:place.words,...(ideaId?{ideaId}:{})});
  async function press(id){
   const name=board.ideas.find(i=>i.id===id)?.name||'the idea';
   if(!now){
    const r=await mark(id);sheet.close();changed(r);
    const was=place.known?.includes(r.momentId);
    undo('Added to “'+name+'”.',async()=>changed(was?await v2.call('moments.take',{momentId:r.momentId,ideaId:id}):await v2.call('moments.let-go',{momentId:r.momentId})));return;
   }
   const r=await v2.call(now.ideas.includes(id)?'moments.take':'moments.put',{momentId:now.id,ideaId:id});now=r.moments.find(m=>m.id===now.id)||now;paint();changed(r);
  }
  field.addEventListener('input',paint);
  field.addEventListener('keydown',e=>{if(e.key!=='Enter')return;e.preventDefault();const only=list.querySelectorAll('button');if(only.length===1)only[0].click();});
  body.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return;
   if(b.dataset.m3Idea)void run(()=>press(b.dataset.m3Idea));
   else if('m3New' in b.dataset)void run(async()=>{const r=await v2.call('ideas.add',{words:field.value.replace(/\s+/g,' ').trim()});board=r;field.value='';await press(r.id);});
   else if('m3Only' in b.dataset)void run(async()=>{const r=await mark(null);sheet.close();changed(r);const known=place.known?.includes(r.momentId);if(known)say('This part is marked already.');else undo('Marked.',async()=>changed(await v2.call('moments.let-go',{momentId:r.momentId})));});
  });
  try{board=await v2.call('ideas');paint();}catch(error){list.innerHTML=`<p class="m3-quiet" role="alert">${esc(error?.message||'Your ideas could not be read.')}</p>`;}
  return sheet;
 }
 /** Let a moment go from everywhere, with Undo. */
 async function letGo(id,changed){
  try{changed(await v2.call('moments.let-go',{momentId:id}));undo('Moment let go.',async()=>changed(await v2.call('moments.let-go',{momentId:id,again:true})));}
  catch(error){say(error?.message||'That could not be saved. Nothing was changed.',{tone:'bad'});}
 }
 v2.shared.moments=Object.freeze({PLAY,clock,long,count,lineWords,timeOf,stretch,before,runsOf,matches,player,choose,letGo,blob});
})(window.v2);
