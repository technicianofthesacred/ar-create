// Who is quoted in a subject's own words, read from the transcripts he put in use for it. Every line of a transcript names
// the voice that said it, so a quoted passage found there has a person behind it. The consent desk asks this so that nobody
// is quoted without him having answered for them; it is read afresh each time and never stored.
// It knows only words inside double quote marks (or 「」『』) and only transcripts in use: someone named, pictured or
// retold without quote marks is still his to list.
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
/** One voice speaking on: its lines in a row, as one run of words. */
function stretches(lines){
 const out=[];let now=null;
 for(const line of lines){
  const said=plain(line.quote),speaker=flat(plain(line.speaker));if(!said.trim())continue;
  if(!now||now.speaker!==speaker){now={speaker,jobId:line.jobId,words:[],sentences:new Set()};out.push(now);}
  now.words.push(...words(said));for(const s of said.split(/[.?!。？！]+/)){const w=words(s);if(w.length)now.sentences.add(joined(w));}
 }
 for(const s of out){s.text=joined(s.words);s.pairs=new Set(s.words.slice(1).map((w,i)=>s.words[i]+'\u0000'+w));}
 return out;
}
const voiceKey=s=>digest(UNNAMED.test(s.speaker)?'voice\0'+s.jobId+'\0'+s.speaker.toLowerCase():'name\0'+s.speaker.toLowerCase());
/** The stretches a passage was said in: word for word, or, for a longer one he altered, the nearest by far in its words. */
function saidIn(passage,all){
 const found=new Set();
 for(const part of passage.split(/…|\.{3,}|\[[^\]]*\]/)){
  const w=words(part);if(!w.length)continue;const run=joined(w);
  // One or two words are only a quote of somebody when they are all of what was said: “tea” in quote marks is not.
  const exact=all.filter(s=>weight(w)>=3?s.text.includes(run):s.sentences.has(run));
  if(exact.length){exact.forEach(s=>found.add(s));continue;}
  if(weight(w)<5)continue;
  const pairs=w.slice(1).map((x,i)=>w[i]+'\u0000'+x),score=s=>pairs.filter(p=>s.pairs.has(p)).length/pairs.length;
  let best=0,near=[];for(const s of all){const n=score(s);if(n>best){best=n;near=[s];}else if(n===best)near.push(s);}
  if(best>=.6)near.forEach(s=>found.add(s));
 }
 return [...found];
}
/** paragraphs: his words. transcripts: the raw text of each transcript in use. Returns each voice once, with its quotes. */
export function matchVoices(paragraphs,transcripts){
 const seen=new Set(),all=transcripts.flatMap(raw=>{const lines=transcriptLines(raw),id=lines.length?digest(raw):'';if(!id||seen.has(id))return [];seen.add(id);return stretches(lines);}),voices=new Map();
 if(!all.length)return [];
 for(const paragraph of paragraphs)for(const passage of quotedPassages(paragraph))for(const s of saidIn(passage,all)){
  const key=voiceKey(s),v=voices.get(key)||{key,name:UNNAMED.test(s.speaker)?'':s.speaker,label:s.speaker||'Someone in the recording',quotes:[]};
  if(!v.quotes.includes(passage))v.quotes.push(passage);voices.set(key,v);
 }
 return [...voices.values()];
}
/** drafts.quotedMaterial(parentStudyId): a subject's paragraphs and the transcripts in use for them (study-draft-copies.mjs). */
export function createQuotedVoices({drafts}){
 const kept=new Map();
 return function quotedIn(parentStudyId){
  const material=drafts.quotedMaterial(parentStudyId);if(!material)return [];
  const last=kept.get(parentStudyId);if(last&&last.signature===material.signature)return structuredClone(last.voices);
  const voices=matchVoices(material.paragraphs(),material.transcripts());
  if(kept.size>=200)kept.delete(kept.keys().next().value);
  kept.set(parentStudyId,{signature:material.signature,voices});return structuredClone(voices);
 };
}
