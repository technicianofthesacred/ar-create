/* Version three: Check, his sentence beside what was said. A quote the check did not find word for word is looked for in the
   recordings he put in use for this piece (study-draft.quote-link.places); when one of them says nearly the same, the paper
   shows both, with only the differing words marked, the moment to hear, and two ways to settle it: use the recording's
   words, or keep his. Only words inside quote marks ever come here, because only those are checked. Nothing changes until
   he presses; the one change there is puts the words he was shown in place of his, in a save of its own with an Undo, and
   ties them to their moment so Write shows where they come from. No likeness is guessed at: too little in common, and the
   paper says only that the words were not found.
   Two halves: the pure half (window.ArCheckWords, tests/v3-check-words.test.mjs) and the half check.js calls with its open
   screen (K). */
(function(root){
 'use strict';
 const unescaped=raw=>String(raw??'').replace(/\\([\\`*_[\]<>#])/g,'$1');// the transcript's file marks these so they stay plain words
 /** The words of a text with their places, read as the check reads them: no capitals, no punctuation. */
 const tokens=text=>[...String(text).matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)].map(m=>({w:m[0].toLowerCase().replace(/’/g,"'"),from:m.index,to:m.index+m[0].length}));
 /** The whole quoted words a finding is about: the check names only the first 140 letters of a long quote. null when those
     words stand in the paragraph twice, or not at all, so no place is guessed. */
 function quoteAt(words,passage,truncated=false){
  const text=String(words??''),p=String(passage??'');if(!p)return null;
  const from=text.indexOf(p);if(from<0||text.indexOf(p,from+1)>=0)return null;
  let to=from+p.length;if(truncated){const rest=/["“”…]|\.\.\./.exec(text.slice(to));to=rest?to+rest.index:text.length;}
  const open=text.slice(0,from).search(/["“][^"“”]*$/);if(open<0)return null;// only words inside quote marks
  while(to>from&&/\s/.test(text[to-1]))to--;
  return {from,to,text:text.slice(from,to)};
 }
 /** One voice speaking on: its lines in a row, one space apart, with the place of each line in the joined words. */
 function stretches(recording){
  const out=[];let now=null,last=null;
  for(const line of recording.lines||[]){
   const said=unescaped(line.quote);if(!said.trim())continue;
   if(!now||line.speaker!==now.speaker||last&&line.index<=last.index){now={recording,speaker:line.speaker||'',text:'',lines:[]};out.push(now);}
   if(now.text)now.text+=' ';now.lines.push({line,from:now.text.length,to:now.text.length+said.length});now.text+=said;last=line;
  }
  return out;
 }
 /** The closest stretch of `said` to `mine`, word for word: the fewest words to change, add or leave out. */
 function align(mine,said){
  const n=mine.length,m=said.length,W=m+1,step=new Uint8Array((n+1)*W);let prev=new Int32Array(W),cur=new Int32Array(W);
  for(let i=1;i<=n;i++){
   cur[0]=i;step[i*W]=2;
   for(let j=1;j<=m;j++){
    const hit=mine[i-1].w===said[j-1].w,d=prev[j-1]+(hit?0:1),up=prev[j]+1,left=cur[j-1]+1;
    if(d<=up&&d<=left){cur[j]=d;step[i*W+j]=hit?0:1;}else if(up<=left){cur[j]=up;step[i*W+j]=2;}else{cur[j]=left;step[i*W+j]=3;}
   }
   [prev,cur]=[cur,prev];
  }
  let end=0;for(let j=1;j<=m;j++)if(prev[j]<prev[end])end=j;
  while(end<m&&prev[end+1]===prev[end])end++;// as near as it was, and it says more of what was said
  let i=n,j=end,hits=0;const a=new Array(n).fill(true),b=new Set();let first=end;
  while(i>0){const s=step[i*W+j];
   if(j>0&&s<=1){i--;j--;first=j;if(s===0){a[i]=false;hits++;}else b.add(j);}else if(s===2||j===0)i--;else{j--;first=j;b.add(j);}}
  return {cost:prev[end],hits,first,last:end-1,mine:a,said:b};
 }
 /** Marked stretches of a text: the differing words, neighbours joined. */
 function marks(list,differs,base=0){
  const out=[];list.forEach((t,i)=>{if(!differs(i))return;const last=out.at(-1);if(last&&last.i===i-1){last.to=t.to-base;last.i=i;}else out.push({from:t.from-base,to:t.to-base,i});});
  return out.map(({from,to})=>({from,to}));
 }
 /** How far into the transcript's own line, which marks some letters with a backslash, a place in its plain words is. */
 const rawAt=(raw,n)=>{let i=0;for(let k=0;k<n;k++)i+=/^\\[\\`*_[\]<>#]/.test(raw.slice(i,i+2))?2:1;return i;};
 /** What was said where his quote comes from, or null when no recording says nearly that. `mine` and `said` are the two
     texts with the differing words marked ([from,to]); `from`..`to` is the part of his quote the recording's words stand for
     (its closing mark stays his); `ties` are the transcript's own lines the words come from, each with its exact place. */
 function beside(quote,recordings){
  const mine=tokens(quote);if(mine.length<2)return null;
  let best=null;
  for(const r of recordings||[])for(const s of stretches(r)){
   const said=s.tokens||=tokens(s.text);if(!said.length)continue;
   const a=align(mine,said);if(a.last<a.first)continue;
   if(!best||a.cost<best.a.cost||a.cost===best.a.cost&&a.hits>best.a.hits)best={a,s,said};
  }
  // Half his words and no fewer than two in their order, or it is another sentence and not this one misquoted.
  if(!best||best.a.hits<2||best.a.cost>mine.length/2)return null;
  const {a,s,said}=best,from=said[a.first].from,to=said[a.last].to,text=s.text.slice(from,to),part=said.slice(a.first,a.last+1);
  const ties=s.lines.filter(l=>l.from<to&&l.to>from).map(l=>{const x=Math.max(from,l.from),y=Math.min(to,l.to);return {line:l.line,quote:s.text.slice(x,y),at:rawAt(l.line.quote,x-l.from),within:x-from};});
  return {text,speaker:unescaped(s.speaker),recording:s.recording,start:ties[0].line.start,end:ties.at(-1).line.end,ties,from:mine[0].from,to:mine.at(-1).to,
   mineMarks:marks(mine,i=>a.mine[i]),saidMarks:marks(part,i=>a.said.has(a.first+i),from)};
 }
 /** Marks the page's own save refuses in plain words: a recording with one can be read and heard here, not put in. */
 const KEEPS=text=>!/[[\]*_`<>={}\\#]|%%/.test(text);
 const pure={unescaped,tokens,quoteAt,stretches,align,beside,KEEPS};root.ArCheckWords=Object.freeze(pure);
 const v2=root.v2;if(!v2?.shared)return;

 v2.shared['check-words']=function(K){
  const {st,esc,page,human,scope,aborted,uuid,B,BP}=K;
  const clock=s=>{const t=Math.floor(Number(s)||0);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
  let places=null,asked=0,cache=new Map(),audio=null,on=null;
  /** The recordings in use for this piece. Without them a finding is shown as it always was. */
  async function load(){
   if(st.story||!st.loc?.bindingId)return;const mine=++asked;
   let got=null;try{got=await v2.call('study-draft.quote-link.places',scope());}catch{got=null;}
   if(mine!==asked||aborted())return;
   places=got?.recordings||[];cache=new Map();
  }
  /** His quote and what was said, for a finding that stands in one place on the page now. */
  function of(f){
   if(!f?.onPage||!places?.length||!String(f.issue?.message||'').startsWith('NOT FOUND:'))return null;
   const row=st.rows.find(r=>r.id===f.native),loc=f.issue.locator||{},key=f.native+'\0'+(loc.passage||'')+'\0'+row?.words;
   if(cache.has(key))return cache.get(key);
   const quote=row&&quoteAt(row.words,loc.passage,!!loc.truncated),said=quote&&beside(quote.text,places),both=said?{row,quote,said}:null;
   cache.set(key,both);return both;
  }
  const marked=(text,list)=>{let at=0,out='';for(const m of list){out+=esc(text.slice(at,m.from))+'<mark class="ck3-diff">'+esc(text.slice(m.from,m.to))+'</mark>';at=m.to;}return out+esc(text.slice(at));};
  const block=(label,html,kind)=>`<div class="ck3-wd" data-ck-side="${kind}"><p class="ck3-quiet">${esc(label)}</p><p class="ck3-words">${html}</p></div>`;
  const key=both=>both.said.recording.jobId+':'+both.said.start+':'+both.said.text;
  /** The paper's two sentences and its row of buttons. */
  function paper({n},both,{busy=false,unsaved=false}={}){
   const {quote,said}=both,at=clock(said.start),playing=on===key(both),can=human&&row(both)&&KEEPS(said.text);
   return {title:'A quote that differs from the recording',quiet:[said.speaker,said.recording.title].filter(Boolean).join(', '),
    more:block('What you wrote',marked(quote.text,said.mineMarks),'mine')+block('What was said',marked(said.text,said.saidMarks),'said')
     +(human&&unsaved?'<p class="ck3-says">Save the words you have open in Write first, then the recording’s words can go in.</p>':human&&!KEEPS(said.text)?'<p class="ck3-says">The recording’s words hold a mark the page cannot keep, so change these in Write.</p>':''),
    acts:(can?`<button type="button" class="${BP}" data-ck="use" data-n="${n}"${busy||unsaved?' disabled':''}>Use the recording’s words</button>`:'')+(human?keepButton(n,busy):'')
     +`<button type="button" class="${B}" data-ck="hear" data-n="${n}" aria-pressed="${playing}">${playing?'Stop':'Hear it at '+at}</button>`};
  }
  const row=both=>both.row.safe!==false;
  const keepButton=(n,busy)=>`<button type="button" class="${B}" data-ck="keep" data-n="${n}"${busy?' disabled':''}>Keep mine</button>`;

  // ---------- hearing the moment ----------
  function stop(){const was=on;on=null;if(was&&audio)audio.pause();}
  function hear(both){
   const k=key(both),again=on===k;stop();K.paintRun();if(again)return;
   audio||=new root.Audio();const a=audio,src='/transcription/'+encodeURIComponent(both.said.recording.jobId)+'/audio',end=both.said.end+1;
   const failed=()=>{if(on!==k)return;on=null;K.note('The recording could not be played just now.');};
   on=k;K.paintRun();
   a.ontimeupdate=()=>{if(on===k&&a.currentTime>=end){stop();K.paintRun();}};a.onended=()=>{if(on===k){stop();K.paintRun();}};a.onerror=failed;
   const begin=()=>{if(on!==k)return;a.currentTime=both.said.start;Promise.resolve(a.play()).catch(failed);};
   if(a.dataset.src===src&&a.readyState>=1)begin();else{a.onloadedmetadata=begin;a.dataset.src=src;a.src=src;}
  }

  // ---------- using the recording's words ----------
  /** Puts exactly the words he was shown in place of his. Answers the save's operation, or throws. */
  async function use(both){
   const {row,quote,said}=both,from=quote.from+said.from,to=quote.from+said.to,operationId=uuid();st.mine.add(operationId);
   const saved=await v2.call('study-draft.save',{...scope(),operationId,expected:st.read.expected,operations:[{kind:'text',id:row.id,from,to,insert:said.text,seenBlockHash:row.hash}]});
   return {saved,operationId,tied:await tie(saved,row.id,from,said)};
  }
  /** Each line of the transcript the words come from, tied at its exact place, as a line placed in Write is. */
  async function tie(saved,rowId,from,said){
   const block=(saved?.projection||[]).find(r=>r.id===rowId),rec=said.recording;if(!block||block.words.slice(from,from+said.text.length)!==said.text)return false;
   try{for(const t of said.ties){
    const a=from+t.within,operationId=uuid();st.mine.add(operationId);
    await v2.call('study-draft.quote-link.post',{...scope(),operationId,expected:saved.expected,paragraph:{id:rowId,blockHash:block.blockHash,from:a,to:a+t.quote.length,text:t.quote},source:{id:rec.id,hash:rec.hash,from:t.line.from+t.at,to:t.line.from+t.at+t.quote.length,quote:t.quote}});
   }return true;}catch{return false;}
  }
  function leave(){stop();if(audio){audio.onerror=null;audio.removeAttribute('src');audio=null;}}
  return {load,of,paper,hear,use,leave,stop,keepButton,get ready(){return places!==null;}};
 };
})(window);
