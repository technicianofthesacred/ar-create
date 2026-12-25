// Find's ranking, pure: which pieces share the most telling words with what was typed, and the passage that does.
// No files, no network, no model. A piece is {id, kind, title, names?, text?}; kind and id are handed back as given.
// - Capitals, accents, punctuation and common word endings are ignored, and the words may be in any order.
// - A rare word counts for more than a common one (BM25 over passages, k1 1.2 and b 0.75, the usual values).
// - A piece is as good as its best passage, so a long transcript never wins by length.
// - Holding the whole phrase, or part of a word being typed, adds to the score, so exact words still come first.
const STOP=new Set('a an the of to in on at and or is are was were be been it its this that i you he she we they me my his her for with from as by do did does what who where when why how about not no so but if im thats there their our your had has have would could can'.split(' '));
const PASSAGE=600,STEP=300,SHOWN=200,K=1.2,B=.75;
const fold=c=>c.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const HAN=/\p{Script=Han}/u,WORD=/[\p{L}\p{N}]/u;
const stem=w=>w.length<4||HAN.test(w)?w:w.replace(/(ing|edly|ed|ies|es|s|ly)$/,m=>m==='ies'?'y':'').replace(/(.)\1$/,'$1').replace(/e$/,'');
/** The words of a text with where each stands in it. Each Chinese character is a word of its own. */
function words(text){
 const out=[];let w='',from=0;
 const end=to=>{if(w)out.push({w,from,to});w='';};
 let i=0;for(const c of String(text??'')){
  const f=fold(c);
  if(/['’]/.test(c)&&w){i+=c.length;continue;}
  if(!WORD.test(f)){end(i);i+=c.length;continue;}
  if(HAN.test(c)){end(i);out.push({w:c,from:i,to:i+c.length});i+=c.length;continue;}
  if(!w)from=i;w+=f;i+=c.length;
 }
 end(i);return out;
}
const flat=list=>list.map(x=>x.w).join(' ');
/** One piece made ready to be searched. Keep it while the piece has not changed; it holds no reference to the file. */
export function prepare(piece){
 const text=String(piece.text??''),title=words(piece.title),names=words((piece.names||[]).join(' \n ')),body=words(text.replace(/<!--[\s\S]*?-->/g,m=>' '.repeat(m.length))),passages=[]; // hidden marks are not words, and every place stays the same
 const bag=list=>{const tf=new Map();let n=0;for(const x of list){if(STOP.has(x.w))continue;const s=stem(x.w);tf.set(s,(tf.get(s)||0)+1);n++;}return {tf,n};};
 const head=[...title,...names];if(head.length)passages.push({at:null,...bag(head)});
 let a=0;for(let at=0;body.length&&(at===0||at<text.length-STEP/2);at+=STEP){
  while(a<body.length&&body[a].from<at)a++;
  let b=a;while(b<body.length&&body[b].from<at+PASSAGE)b++;
  if(b>a)passages.push({at,end:at+PASSAGE,...bag(body.slice(a,b))});
 }
 return {id:piece.id,kind:piece.kind,title:piece.title,text,passages,head:' '+flat(title)+' | '+flat(names)+' ',whole:' '+flat(body)+' ',body};
}
/** The stretch of a passage to show: the one holding the most of the wanted words, starting at a whole word. */
function shown(p,want,weight,at,end){
 const inside=p.body.filter(x=>x.from>=at&&x.from<end);if(!inside.length)return null;
 let best=0,score=-1;
 for(let i=0;i<inside.length;i++){
  if(i&&!want.has(stem(inside[i].w)))continue;
  const held=new Set();for(let j=i;j<inside.length&&inside[j].to<=inside[i].from+SHOWN;j++){const s=stem(inside[j].w);if(want.has(s))held.add(s);}
  let sum=0;for(const s of held)sum+=weight(s);if(sum>score){score=sum;best=i;}
 }
 if(p.text.length-inside[best].from<SHOWN/2)return around(p,inside[best].from);
 const start=inside[best].from;let last=inside[best].to;for(let j=best;j<p.body.length;j++){const x=inside[j];if(!x||x.to>start+SHOWN)break;last=x.to;}
 return {start,quote:p.text.slice(start,last)};
}
/** Rank prepared pieces against what was typed. Same input, same order: ties keep the order given. */
export function rank(query,pieces,{limit=10}={}){
 const typed=words(query);if(!typed.length)return {matched:0,results:[]};
 let telling=typed.filter(x=>!STOP.has(x.w)).map(x=>stem(x.w));
 const want=new Set(telling),phrase=flat(typed),all=pieces.flatMap(p=>p.passages),df=new Map();
 let length=0;for(const x of all){length+=x.n;for(const w of want)if(x.tf.has(w))df.set(w,(df.get(w)||0)+1);}
 const avg=length/(all.length||1)||1,weight=w=>df.has(w)?Math.log(1+(all.length-df.get(w)+.5)/(df.get(w)+.5)):0;
 const most=[...want].reduce((n,w)=>n+weight(w),0);
 const rows=[];
 for(const [order,p] of pieces.entries()){
  let score=0,said=null,heard=0;
  for(const x of p.passages){let s=0;for(const w of want){const f=x.tf.get(w);if(f)s+=weight(w)*f*(K+1)/(f+K*(1-B+B*x.n/avg));}if(s>score)score=s;if(x.at!==null&&s>heard){heard=s;said=x;}}
  // The whole phrase. Part of a word counts only from three letters (one Chinese character is enough).
  const long=phrase.length>2||HAN.test(phrase),inHead=long&&p.head.includes(phrase),at=long?p.whole.indexOf(phrase):-1;
  let place=null;
  if(inHead||at>=0){
   score+=1+most/2;
   if(at>=0&&!inHead){const first=p.body[p.whole.slice(1,at+1).split(' ').length-1]||p.body[0];place=around(p,first.from);}
  }
  if(score<=0)continue;
  if(!place&&said)place=shown(p,want,weight,said.at,said.end);
  rows.push({order,score,row:{kind:p.kind,id:p.id,title:p.title,...(place?place:{start:null,quote:''})}});
 }
 rows.sort((a,b)=>b.score-a.score||a.order-b.order);
 return {matched:rows.length,results:rows.slice(0,limit).map(r=>r.row)};
}
/** The words from a place on; near the end of a text it starts earlier, so there is always something to read. */
function around(p,from){
 let start=from;if(p.text.length-from<SHOWN/2){const near=p.body.find(x=>x.from>=from-SHOWN/2);start=near?near.from:from;}
 let to=Math.min(p.text.length,start+SHOWN);if(to<p.text.length&&WORD.test(p.text[to]))while(to>start+SHOWN/2&&WORD.test(p.text[to-1]))to--;
 return {start,quote:p.text.slice(start,to).trimEnd()};
}
