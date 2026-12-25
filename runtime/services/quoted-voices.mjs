// Who is quoted in a subject's own words, read from the transcripts he put in use for it. A transcript names the voice that
// said each line, so a quoted passage found there has a person behind it. The consent desk asks this so that nobody
// is quoted without him having answered for them; it is read afresh each time and never stored.
// It knows only words inside double quote marks (or 「」『』), and in an interview the words under a speaker's name.
// A quote it can put no person to is handed back as `unknown`, so that the screen can say so: silence would read as
// nobody. Someone named, pictured or retold without quote marks is still his to list.
import {digest} from './files.mjs';
import {transcriptLines} from './study-quote-links.mjs';

const plain=raw=>String(raw??'').replace(/\\([\\`*_[\]<>#])/g,'$1');
const flat=text=>String(text??'').replace(/\s+/g,' ').trim();
/** A voice nobody has named yet: the transcript's own stand-in for a name. */
export const UNNAMED=/^(?:speaker(?: \d+)?|unknown(?: speaker)?|unassigned|)$/i;
/** Words without capitals or punctuation. Chinese and Japanese have no spaces, so there each letter counts for itself. */
const WORD=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{M}\p{N}])+(?:['’](?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{M}\p{N}])+)*/gu;
const words=text=>(String(text).toLowerCase().replace(/’/g,"'").match(WORD)||[]);
const weight=list=>list.reduce((n,w)=>n+(/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]$/u.test(w)?.5:1),0);
const joined=list=>'\u0000'+list.join('\u0000')+'\u0000';

/** The quoted passages of one paragraph, each as it reads there. A quote left open runs to the paragraph's end. */
export function quotedPassages(paragraph){
 return [...String(paragraph??'').matchAll(/“([^“”]+)(?:”|$)|"([^"]+)(?:"|$)|「([^「」]+)(?:」|$)|『([^『』]+)(?:』|$)/g)].map(m=>flat(m[1]??m[2]??m[3]??m[4])).filter(Boolean);
}
const TIME=String.raw`[\[(]?\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?(?:\s*[-–]+>?\s*\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?)?[\])]?`;
const LEAD_TIME=new RegExp('^'+TIME+'(?:\\s+[-–]\\s+|\\s+|$)'),ANY_TIME=/\[\d{1,2}:\d{2}(?::\d{2})?(?:[.,]\d+)?\]/g;
const NAME=String.raw`(?:[Ss]peaker(?: \d+)?|[Uu]nknown(?: [Ss]peaker)?|[Uu]nassigned|(?:\p{Lu}[\p{L}\p{M}'’.-]*|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}·]+)(?: (?:\p{Lu}[\p{L}\p{M}'’.-]*|\d+|de|da|van|von|bin|al)){0,3})`;
const BOLD=new RegExp(String.raw`^\*\*([^*\n]{1,80}?)(?:,?\s*${TIME})?\s*(?:[:：]\*\*(?:\s*${TIME})?|\*\*(?:\s*${TIME})?\s*[:：]|\*\*\s*${TIME}(?=\s|$))\s*(.*)$`,'u');
const PLAIN=new RegExp(String.raw`^(${NAME})(?:\s*\([^)\n]{1,60}\))?(?:,?\s*(${TIME}))?\s*[:：]\s*(.*)$`,'u');
/** The label at the head of a line, if it has one: who speaks, and what follows it. */
function labelled(line){
 const at=LEAD_TIME.exec(line),rest=at?line.slice(at[0].length):line,b=BOLD.exec(rest);
 if(b&&b[1].trim().split(/\s+/).length<=6)return {name:b[1],rest:b[2],sure:true};
 const p=PLAIN.exec(rest);return p?{name:p[1],rest:p[3],sure:!!at||!!p[2]||!p[3].trim()||UNNAMED.test(p[1])}:null;
}
/** "Ann (speaker?)" and "Ann Lee (host)" are Ann and Ann Lee: what stands in brackets is a remark about them. */
const calledBy=label=>flat(plain(label).replace(/\s*\([^)]*\)?\s*$/,'').replace(/[:：?\s]+$/,''));
/** The lines of any transcript with the voice that said each. This app writes a mark before every line of its own; others put
    the name before the words ("**Ann:** …", "[00:01:02] Ann: …") or alone on a line above them. Words with no name over them
    come back `nameless`: the transcript does not say who spoke. */
export function spokenLines(raw){
 raw=String(raw??'');const own=transcriptLines(raw);if(own.length)return own;
 const text=raw.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---[^\S\n]*(?:\r?\n|$)/,'').replace(/%%[\s\S]*?%%/g,' '),full=/^#+ +Full Transcript\b.*$/mi.exec(text),jobId=digest(raw);
 const lines=(full?text.slice(full.index+full[0].length):text).split(/\r?\n/).map(l=>l.replace(/^\s*(?:(?:[>+-]|\*(?!\*))\s*)*/,'').trim()).filter(Boolean).map(line=>({line,label:labelled(line)}));
 // A plain "Word:" may only open a sentence. It is a name when it stands where only a name does, or comes back.
 const times=new Map();for(const {label} of lines)if(label){const k=calledBy(label.name).toLowerCase();times.set(k,(times.get(k)||0)+(label.sure?2:1));}
 let speaker=null;const out=[],say=(quote)=>{quote=quote.replace(LEAD_TIME,'').replace(ANY_TIME,' ').replace(/\*\*/g,'');if(quote.trim())out.push({jobId,speaker:speaker??'',nameless:speaker===null,quote});};
 for(const {line,label} of lines){
  if(/^#+ /.test(line)){speaker=null;continue;}
  if(label&&times.get(calledBy(label.name).toLowerCase())>=2){speaker=calledBy(label.name);say(label.rest);}else say(line);
 }
 return out;
}
/** One voice speaking on: its lines in a row, as one run of words. */
function stretches(lines,mine=false){
 const out=[];let now=null;
 for(const line of lines){
  const said=plain(line.quote),speaker=flat(plain(line.speaker)),nameless=!!line.nameless;if(!said.trim())continue;
  if(!now||now.speaker!==speaker||now.nameless!==nameless){now={speaker,nameless,mine:mine&&nameless,jobId:line.jobId,words:[],sentences:new Set()};out.push(now);}
  now.words.push(...words(said));for(const s of said.split(/[.?!。？！]+/)){const w=words(s);if(w.length)now.sentences.add(joined(w));}
 }
 for(const s of out){s.text=joined(s.words);s.pairs=new Set(s.words.slice(1).map((w,i)=>s.words[i]+'\u0000'+w));}
 return out;
}
const voiceKey=s=>digest(UNNAMED.test(s.speaker)?'voice\0'+s.jobId+'\0'+s.speaker.toLowerCase():'name\0'+s.speaker.toLowerCase());
/** The stretches these words were said in: word for word, or, for a longer run he altered, the nearest by far in its words. */
function heard(w,all){
 // One or two words are only a quote of somebody when they are all of what was said: “tea” in quote marks is not.
 const run=joined(w),exact=all.filter(s=>weight(w)>=3?s.text.includes(run):s.sentences.has(run));
 if(exact.length||weight(w)<5)return exact;
 const pairs=w.slice(1).map((x,i)=>w[i]+'\u0000'+x),score=s=>pairs.filter(p=>s.pairs.has(p)).length/pairs.length;
 let best=0,near=[];for(const s of all){const n=score(s);if(n>best){best=n;near=[s];}else if(n===best)near.push(s);}
 return best>=.6?near:[];
}
function saidIn(passage,all){
 const found=new Set();
 for(const part of passage.split(/…|\.{3,}|\[[^\]]*\]/)){
  const w=words(part);if(!w.length)continue;let hits=heard(w,all);
  // A quote put together from different moments is nowhere as a whole; each of its sentences still is.
  if(!hits.length){const each=part.split(/[.?!。？！]+/).map(words).filter(x=>weight(x)>=3);if(each.length>1)hits=each.flatMap(x=>heard(x,all));}
  // The same recording can be kept twice, once with names and once as "Speaker 1" or with none: the name is who it was.
  const named=hits.filter(s=>!UNNAMED.test(s.speaker)),labelledOnes=hits.filter(s=>!s.nameless);
  if(named.length&&weight(w)>=5)hits=hits.filter(s=>named.includes(s)||!s.nameless&&named.some(n=>n.jobId===s.jobId));
  else if(labelledOnes.length)hits=labelledOnes;
  hits.forEach(s=>found.add(s));
 }
 return [...found];
}
/** What a piece quotes: {text, by?}. In an interview the words under "**Ann:**" are Ann's without quote marks. */
export function quotesOf(paragraphs){
 const out=[];let by='';
 for(const paragraph of paragraphs){
  const lines=String(paragraph??'').split('\n').map(l=>l.trim()).filter(Boolean),left=[];
  for(const line of lines){
   if(/^#+ /.test(line)){by='';continue;}
   const label=/^\*\*([^*]+?)(?::\*\*|\*\*:)\s*(.*)$/.exec(line);if(label){by=calledBy(label[1]);if(label[2])left.push(label[2]);continue;}
   if(!/^\*\*[^*]+\*\*$/.test(line))left.push(line.replace(/^>\s*/,''));
  }
  const text=left.join(' ').replace(/\*\*/g,''),marked=quotedPassages(text);
  if(marked.length)out.push(...marked.map(text=>({text})));else if(by&&weight(words(text))>=3)out.push({text:flat(text),by});
 }
 return out;
}
/** paragraphs: his words. transcripts: the raw text of each transcript in use. notes: his own notes, where words with no name
    over them are his. Returns each voice once with its quotes, and the quotes no voice was found for. */
export function matchQuotes(paragraphs,transcripts,notes=[]){
 const seen=new Set(),read=(raws,mine)=>raws.flatMap(raw=>{const id=digest(raw);if(seen.has(id))return [];seen.add(id);
  // What he quotes in his notes was said by somebody, so it is not taken for his.
  return stretches(mine?spokenLines(raw).map(l=>l.nameless?{...l,quote:quotedPassages(l.quote).reduce((t,q)=>t.replace(q,' … '),l.quote)}:l):spokenLines(raw),mine);});
 const all=[...read(transcripts,false),...read(notes,true)],voices=new Map(),unknown=[];
 const put=(key,name,label,text)=>{const v=voices.get(key)||{key,name,label,quotes:[]};if(!v.quotes.includes(text))v.quotes.push(text);voices.set(key,v);};
 for(const {text,by} of quotesOf(paragraphs)){
  const hits=saidIn(text,all),known=hits.filter(s=>!s.nameless);
  if(known.length)for(const s of known)put(voiceKey(s),UNNAMED.test(s.speaker)?'':s.speaker,s.speaker||'Someone in the recording',text);
  else if(by&&!UNNAMED.test(by))put(voiceKey({speaker:by}),by,by,text);
  else if(!hits.some(s=>s.mine)&&weight(words(text))>=3&&!unknown.includes(text))unknown.push(text);
 }
 return {voices:[...voices.values()],unknown};
}
export const matchVoices=(paragraphs,transcripts,notes)=>matchQuotes(paragraphs,transcripts,notes).voices;

/** A Magazine story's saved words and recordings. They stay in the Magazine folder and have no working copy, so the copies
    know nothing of them. Null for an id that is no story; a file that cannot be read throws, and is never taken for silence. */
export function storyMaterial(magazine,id){
 if(!/^mag-/.test(id))return null;
 let story;try{story=magazine.projects.project(id);}catch(error){if(error?.status===404)return null;throw error;}
 const text=rel=>{const r=magazine.read({path:rel});if(!r.exists||typeof r.text!=='string')throw Error('A file of this story cannot be read just now.');return r.text;};
 const kept=key=>[].concat(story.vaultRecords?.[key]||[]).map(r=>text(r.rel)),pieces=(story.pieces||[]).filter(p=>p.rel&&/^article/.test(p.kind)).map(p=>text(p.rel));
 if(!pieces.length)return null;
 const transcripts=[...kept('src'),...kept('raw')],notes=kept('context');
 return {signature:digest(JSON.stringify([pieces,transcripts,notes].map(list=>list.map(raw=>digest(raw))))),transcripts:()=>transcripts,notes:()=>notes,paragraphs:()=>pieces.flatMap(storyParagraphs)};
}
/** The words of a DEV file as the Magazine's own quote check reads them (magazine-vault/checks.mjs). */
export function storyParagraphs(raw){
 const parts=raw.replace(/%%[\s\S]*?%%/g,' ').replace(/==[\s\S]*?==/g,' … ').replace(/\[\[term:[^|\]]+\|([^\]]+)\]\]/g,'$1').split(/\n---\n/);
 return (parts.length>2?parts.slice(2):parts.slice(-1)).join('\n').split(/\n\s*\n/);
}
/** drafts.quotedMaterial(parentStudyId): a subject's paragraphs and the transcripts in use for them (study-draft-copies.mjs).
    story(id): the same for a Magazine story. Neither knowing the id is `looked: false`, which is not the same as nobody. */
export function createQuotedVoices({drafts,story=()=>null}){
 const kept=new Map();
 return function quotedIn(parentStudyId){
  const material=drafts.quotedMaterial(parentStudyId)||story(parentStudyId);if(!material)return {voices:[],unknown:[],looked:false};
  const last=kept.get(parentStudyId);if(last&&last.signature===material.signature)return structuredClone(last.found);
  const found={...matchQuotes(material.paragraphs(),material.transcripts(),material.notes?.()||[]),looked:true};
  if(kept.size>=200)kept.delete(kept.keys().next().value);
  kept.set(parentStudyId,{signature:material.signature,found});return structuredClone(found);
 };
}
