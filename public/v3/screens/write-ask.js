/* Version three: Write, a second opinion on one paragraph. He puts his cursor in a paragraph and presses Ask; the margin
   beside it asks what he wants of it, and one press sends that paragraph to his own assistant (study-ai.prepare, then
   study-ai.run, with his Codex sign-in). He goes on writing. What comes back stands in the margin, beside his own words,
   with what is new marked in it and what it leaves out marked in his paragraph. "Use this" puts it in and one Undo takes it
   out; "Leave it" leaves everything as it was; nothing else changes his words. He can change the words before he uses them,
   and what he changed is kept as his (study-ai.finish, as every read-through).
   One paragraph at a time, never the whole piece. Only he can ask, and only he can use what comes back.
   Two halves: the pure half (window.ArWriteAsk, tests/v3-write-ask.test.mjs) and the half write.js calls with the open
   page's shared state (W). */
(function(root){
 'use strict';
 /** What he can ask for in one press, and the sentence that goes with it. */
 const KINDS=Object.freeze({
  tighter:Object.freeze({label:'Tighter',instruction:'Make this paragraph tighter. Keep its meaning, its voice and every fact, name and number. Leave any words in quotation marks exactly as they are. Cut what it can do without, and add nothing.'}),
  opening:Object.freeze({label:'A stronger opening',instruction:'Give this paragraph a stronger opening: rewrite its first sentence, or begin from its strongest detail. Keep its meaning, its voice and every fact, name and number. Leave any words in quotation marks exactly as they are, and change as little of the rest as you can.'}),
 });
 const asked=instruction=>Object.values(KINDS).find(k=>k.instruction===instruction)?.label||String(instruction||'');
 /** One line of plain words for the assistant, or why it cannot be sent. */
 function own(text){
  const words=String(text??'').replace(/\s+/g,' ').trim();
  return !words?{why:'Say what you want of this paragraph first.'}:words.length>1000?{why:'Say it in fewer words.'}:{words};
 }
 const WHY=Object.freeze({
  'executable-missing':'Codex is not on this Mac, so there is nobody to ask.',
  'authentication-required':'Codex is not signed in. Sign in to it, then ask again.',
  'model-unavailable':'The chosen model is not available through your Codex sign-in.',
  'permission-denied':'Codex was not allowed to run. Nothing was changed.',
  'transient-failure':'Codex is busy or could not be reached. Try again in a while.',
  'timed-out':'This took too long and was stopped. Nothing was changed.',
  'interrupted':'This was stopped before it finished. Nothing was changed.',
  'stale-context':'You changed this paragraph while it was being read, so the answer was set aside.',
  'invalid-response':'What came back left it as it was, or could not be read. There is nothing to show.',
 });
 const why=code=>WHY[code]||'This did not finish. Nothing was changed.';
 const pieces=text=>[...String(text).matchAll(/[\p{L}\p{N}\p{M}]+(?:[’'-][\p{L}\p{N}\p{M}]+)*|[^\s\p{L}\p{N}\p{M}]/gu)].map(m=>({t:m[0],from:m.index,to:m.index+m[0].length}));
 const runs=(list,common)=>{const out=[];let open=null;list.forEach((p,i)=>{if(common.has(i)){open=null;return;}if(open)open[1]=p.to;else out.push(open=[p.from,p.to]);});return out;};
 /** Where two versions of a paragraph differ, word by word: `cut` places in the first, `fresh` places in the second. When
     little is shared, marks would cover nearly everything and say nothing, so there are none and `close` is false. */
 function compare(before,after){
  const a=pieces(before),b=pieces(after),n=a.length,m=b.length,at=Array.from({length:n+1},()=>new Uint16Array(m+1)),inA=new Set(),inB=new Set();
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)at[i][j]=a[i].t===b[j].t?at[i+1][j+1]+1:Math.max(at[i+1][j],at[i][j+1]);
  for(let i=0,j=0;i<n&&j<m;)if(a[i].t===b[j].t){inA.add(i++);inB.add(j++);}else if(at[i+1][j]>=at[i][j+1])i++;else j++;
  const close=n+m>0&&inA.size*2/(n+m)>=.45;
  return close?{close,cut:runs(a,inA),fresh:runs(b,inB)}:{close,cut:[],fresh:[]};
 }
 const marked=(text,places,esc)=>{let out='',at=0;for(const [a,b] of places){out+=esc(text.slice(at,a))+'<mark class="wr-new">'+esc(text.slice(a,b))+'</mark>';at=b;}return out+esc(text.slice(at));};
 const pure={KINDS,asked,own,why,compare,marked};root.ArWriteAsk=Object.freeze(pure);
 const v2=root.v2;if(!v2?.shared)return;

 const doc=root.document,coss=o=>{try{return root.coss.button(o);}catch{return '';}};
 const FILLED=coss({variant:'default',size:'sm'}),PLAIN=coss({variant:'outline',size:'sm'}),QUIET=coss({variant:'ghost',size:'sm'}),CUT='wr-cut';
 v2.shared['write-ask']=function(W){
  const {esc}=W.lib,{st,clk,page,ctx,$,scope,say}=W;
  // open: the paragraph being asked about and the words he is typing. mine: what was asked from this page, so a failure can
  // be told once and asked again. changing: the suggestions he is rewriting before he uses them.
  let open=null,runner=null,last=null,looks=[],timer=null;const mine=new Map(),changing=new Set();
  const gone=()=>clk.gone||ctx.signal.aborted,rowEl=rid=>page.querySelector(`[data-row="${CSS.escape(rid)}"]`);
  const note=e=>{const el=e.target?.closest?.('[data-ed]');if(el&&page.contains(el))last=el.dataset.ed;};
  page.addEventListener('focusin',note);

  // ---------- asking ----------
  async function press(){
   if(!st.human||!st.bindingId)return;
   const now=doc.activeElement?.closest?.('[data-ed]')?.dataset.ed||last,row=now&&rowEl(now)&&W.order().find(r=>r.id===now);
   if(!row||!String(row.text).trim())return void say('Put your cursor in the paragraph you want a second opinion on, then press Ask.','info');
   const here=st.props.find(p=>one(p)&&p.replacements[0].id===now)||looks.find(l=>l.rid===now);
   if(here){rowEl(now).querySelector('.wr-margin [data-wr-op]')?.scrollIntoView({block:'nearest'});return void say('There is already an answer beside this paragraph.','info');}
   if(looks.some(l=>l.state==='running'))return void say('One paragraph at a time. The last one is still being read.','info');
   const kind=st.rows.find(r=>r.id===now);
   if(kind&&(!kind.safe||kind.kind==='heading'))return void say('Choose a plain paragraph. This one is kept as it is.','info');
   open={rid:now,text:'',why:'',busy:false};W.paintNotes();
   const box=rowEl(now)?.querySelector('[data-wr-ask]');box?.querySelector('button')?.focus({preventScroll:true});box?.scrollIntoView({block:'nearest'});
   try{const c=(await v2.call('study-ai.read',scope())).aiExecution;runner={ready:!!c?.available,code:c?.available?c.readiness?.code||'':'executable-missing'};}catch{runner=null;}
   if(open&&!gone()&&runner&&(!runner.ready||runner.code))W.paintNotes();
  }
  function close(back=true){const rid=open?.rid;open=null;W.paintNotes();if(back&&rid)rowEl(rid)?.querySelector('[data-ed]')?.focus({preventScroll:true});}
  async function send(rid,instruction){
   const trouble=text=>{if(gone())return;open={rid,text:open?.rid===rid?open.text:'',why:text,busy:false};W.paintNotes();};
   if(open)open.busy=true;W.paintNotes();
   if(!await W.settle())return trouble('Your words are not saved yet, so nothing was asked. Try again when they are.');
   try{
    const made=await v2.call('study-ai.prepare',{...scope(),purpose:'scoped-revision',instruction,targetParagraphIds:[rid],sourceIds:['author-page:'+st.bindingId]});
    mine.set(made.id,{rid,instruction});
    const run=await v2.call('study-ai.run.post',{...scope(),requestId:made.id,operationId:W.lib.uuid()});
    if(gone())return;looks=[...looks.filter(l=>l.rid!==rid),{id:made.id,rid,instruction,state:run.state,operationId:run.operationId}];open=null;W.paintNotes();void W.loadProps();
   }catch(error){trouble(error.status===503?why('executable-missing'):/plain paragraphs|formatting/.test(error.message)?'This paragraph has formatting that is kept as it is, so it cannot be changed from here.':error.message||why());}
  }

  // ---------- what is being read, and what did not come back ----------
  /** From the same list the suggestions come from: one line for each paragraph still being read, wherever he asked. */
  async function take(items){
   const out=[];
   for(const i of items){
    const run=i.execution;if(i.purpose!=='scoped-revision'||i.status!=='prepared'||!run)continue;
    if(run.state!=='running'&&!mine.has(i.id))continue;// a failure is told once, on the page that asked
    let m=mine.get(i.id);
    if(!m){const r=await v2.call('study-ai.review',{...scope(),requestId:i.id}).catch(()=>null),ids=r?.request?.targetParagraphIds||[];if(ids.length!==1)continue;m={rid:ids[0],instruction:r.instruction||''};}
    if(!m.seen)out.push({id:i.id,...m,state:run.state,code:run.errorCode,operationId:run.operationId});
   }
   if(gone())return;looks=out;
   clearTimeout(timer);if(looks.some(l=>l.state==='running'))timer=setTimeout(()=>{if(!gone())void W.loadProps();},4000);// the app says when it is done; this is for a word that was missed
  }
  async function stop(id){const l=looks.find(x=>x.id===id);if(!l)return;drop(id);try{await v2.call('study-ai.cancel',{...scope(),requestId:id,operationId:l.operationId});say('Stopped. Nothing was changed.','info');}catch(error){say(error.message,'bad');}void W.loadProps();}
  function drop(id){mine.set(id,{...(mine.get(id)||{}),seen:true});looks=looks.filter(l=>l.id!==id);W.paintNotes();}

  // ---------- drawing ----------
  const one=p=>p.reads&&p.purpose==='scoped-revision'&&p.replacements.length===1;
  /** A suggestion for one paragraph, beside it. */
  function opinion(p,by,before){
   const r=p.replacements[0],said=W.reading(p).words[r.id],words=String(said??r.words),edit=st.human&&(changing.has(p.id)||said!==undefined&&said!==r.words),d=compare(before,r.words);
   const body=edit?`<textarea class="wr-dt" rows="3" data-rt="${esc(p.id)}" data-rid="${esc(r.id)}" aria-label="The suggestion. Change any words before you use it." spellcheck="true">${esc(words)}</textarea>`:`<p class="wr-op-w">${marked(r.words,d.fresh,esc)}</p>`;
   const how=edit?'':!d.close?'Mostly new words.':[d.fresh.length?'Marked here: what is new.':'',d.cut.length?'Marked in yours: what it leaves out.':''].filter(Boolean).join(' ');
   return `<div class="wr-note wr-op" data-prop="${esc(p.id)}" data-wr-op role="group" aria-label="${esc(by+'’s version of this paragraph')}"><p class="wr-note-h">${esc(by+' suggests')}</p>${p.instruction?`<p class="wr-dim">${esc('Asked: '+asked(p.instruction))}</p>`:''}${body}${how?`<p class="wr-dim">${how}</p>`:''}<div class="wr-row-btns"><button type="button" class="${FILLED} pri" data-act="finish" data-id="${esc(p.id)}">Use this</button><button type="button" class="${QUIET} v2-ghost" data-act="leave" data-id="${esc(p.id)}">Leave it</button>${edit||!st.human?'':`<button type="button" class="${QUIET} v2-ghost" data-wa="change" data-id="${esc(p.id)}">Change it first</button>`}</div></div>`;
  }
  function askHTML(){
   const off=runner&&(!runner.ready||runner.code),hold=open.busy?' aria-disabled="true"':'';
   const head='<p class="wr-note-h">A second opinion</p>',shut=`<button type="button" class="${QUIET} v2-ghost" data-wa="close">Close</button>`;
   if(off&&!runner.ready)return `<div class="wr-note wr-op" data-wr-ask role="group" aria-label="A second opinion on this paragraph">${head}<p class="wr-dim" role="status">${esc(why(runner.code))}</p><div class="wr-row-btns">${shut}</div></div>`;
   return `<div class="wr-note wr-op" data-wr-ask role="group" aria-label="A second opinion on this paragraph">${head}<p class="wr-dim">On this paragraph only, with your Codex sign-in. Your words stay as they are until you use what comes back.</p>
    <div class="wr-row-btns">${Object.entries(KINDS).map(([k,v])=>`<button type="button" class="${PLAIN}" data-wa="kind" data-kind="${k}"${hold}>${esc(v.label)}</button>`).join('')}</div>
    <form class="wr-op-own" data-wa-own><label for="wr-op-own">Or say what you want</label><textarea id="wr-op-own" rows="2" maxlength="1000">${esc(open.text)}</textarea><div class="wr-row-btns"><button type="submit" class="${PLAIN}" data-wa="send"${hold}>Ask</button>${shut}</div></form>
    <p class="wr-dim" role="status">${esc(open.busy?'Sending this paragraph.':open.why||(off?why(runner.code):''))}</p></div>`;
  }
  const lookHTML=l=>l.state==='running'
   ?`<div class="wr-note wr-op" data-wr-op data-wa-look="${esc(l.id)}"><p class="wr-note-h" role="status">Codex is reading this paragraph</p><p class="wr-dim">${esc('Asked: '+asked(l.instruction))}</p><p class="wr-dim">Go on writing. If you change this paragraph, the answer is set aside.</p>${st.human?`<div class="wr-row-btns"><button type="button" class="${QUIET} v2-ghost" data-wa="stop" data-id="${esc(l.id)}">Stop</button></div>`:''}</div>`
   :`<div class="wr-note wr-op" data-wr-op data-wa-look="${esc(l.id)}"><p class="wr-note-h">No answer</p><p class="wr-dim" role="status">${esc(why(l.code))}</p><div class="wr-row-btns"><button type="button" class="${PLAIN}" data-wa="again" data-id="${esc(l.id)}">Ask again</button><button type="button" class="${QUIET} v2-ghost" data-wa="drop" data-id="${esc(l.id)}">Close</button></div></div>`;
  /** What is held while the margin is drawn again: which control he is on. */
  const held=()=>{const el=doc.activeElement,box=el?.closest?.('[data-wr-ask]');return box&&page.contains(box)?{own:el.id==='wr-op-own'?[el.selectionStart,el.selectionEnd]:null,wa:el.dataset?.wa,kind:el.dataset?.kind}:null;};
  function paint(was){
   if(open&&!rowEl(open.rid))open=null;
   for(const l of looks)if(open?.rid!==l.rid)rowEl(l.rid)?.querySelector('.wr-margin')?.insertAdjacentHTML('beforeend',lookHTML(l));
   if(open)rowEl(open.rid).querySelector('.wr-margin').insertAdjacentHTML('afterbegin',askHTML());
   if(was&&open){const box=page.querySelector('[data-wr-ask]'),t=was.own?box.querySelector('#wr-op-own'):box.querySelector(`[data-wa="${was.wa}"]${was.kind?`[data-kind="${was.kind}"]`:''}`)||box.querySelector('button');t?.focus({preventScroll:true});if(was.own)t?.setSelectionRange(...was.own);}
   cuts();
  }
  /** What a suggestion leaves out, marked in his own paragraph without touching it: the browser paints it over the words. */
  function cuts(){
   const H=root.CSS?.highlights;if(!H||!root.Highlight)return;H.delete(CUT);const all=[];
   for(const p of st.props)if(one(p)&&!changing.has(p.id)){
    const r=p.replacements[0],el=rowEl(r.id)?.querySelector('[data-ed]');if(!el?.isContentEditable&&el?.getAttribute('contenteditable')===null||!el||el.tagName==='TEXTAREA')continue;
    for(const [a,b] of compare(el.value,r.words).cut)try{const x=doc.createRange();x.setStart(...W.pointAt(el,a));x.setEnd(...W.pointAt(el,b));all.push(x);}catch{/* the words moved: nothing is marked */}
   }
   if(all.length)H.set(CUT,new root.Highlight(...all));
  }

  // ---------- events ----------
  page.addEventListener('click',e=>{
   const b=e.target.closest?.('[data-wa]');if(!b||!page.contains(b))return;const {wa,id}=b.dataset;if(wa==='send')return;e.stopPropagation();
   if(b.getAttribute('aria-disabled')==='true')return;
   if(wa==='close')close();
   else if(wa==='kind'&&open)void send(open.rid,KINDS[b.dataset.kind].instruction);
   else if(wa==='stop')void stop(id);
   else if(wa==='drop')drop(id);
   else if(wa==='again'){const l=looks.find(x=>x.id===id);if(!l)return;drop(id);open={rid:l.rid,text:Object.values(KINDS).some(k=>k.instruction===l.instruction)?'':l.instruction,why:'',busy:false};void send(l.rid,l.instruction);}
   else if(wa==='change'){changing.add(id);W.paintNotes();page.querySelector(`textarea[data-rt="${CSS.escape(id)}"]`)?.focus({preventScroll:true});}
  });
  page.addEventListener('submit',e=>{if(!e.target.matches?.('[data-wa-own]'))return;e.preventDefault();if(!open||open.busy)return;const t=own(open.text);if(t.why){open.why=t.why;W.paintNotes();page.querySelector('#wr-op-own')?.focus({preventScroll:true});return;}void send(open.rid,t.words);});
  page.addEventListener('input',e=>{if(e.target.id==='wr-op-own'&&open)open.text=e.target.value;});
  page.addEventListener('keydown',e=>{if(e.key==='Escape'&&open&&e.target.closest?.('[data-wr-ask]')){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Enter'&&(e.metaKey||e.ctrlKey)&&e.target.id==='wr-op-own'){e.preventDefault();e.target.form.requestSubmit();}});
  ctx.signal.addEventListener?.('abort',()=>{clearTimeout(timer);root.CSS?.highlights?.delete(CUT);},{once:true});
  return {pressAsk:press,takeLooks:take,isOpinion:one,opinionHTML:opinion,heldOpinion:held,paintOpinions:paint};
 };
})(typeof window!=='undefined'?window:globalThis);
