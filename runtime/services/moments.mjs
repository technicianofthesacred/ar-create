// Moments: a part of a recording Adrian marked, down to the word, that any idea can hold. One record for the home,
// data/moments/moments.json: the moments, and for each idea the moments he put in it, in his order.
// A moment has its own id and belongs to no subject, so the same words in two ideas are one moment in two places. It
// holds the recording, the transcript's own lines, which words of them, the exact words as he read them, and when they are
// said. The sound never moves, so its times are fixed when he marks it: from the word times where the transcript has them,
// else reckoned from the length of the line and said to be (`exact: false`). A later correction of those words shows at
// once and says so, and one beside them changes nothing; when the place cannot be followed, the words he marked are shown.
// Nothing here changes a transcript, and a moment let go stays in the record so it can come back to the same places.
// Marking, placing and letting go are his; assistants read. The lines kept for one subject (subject-lines.mjs) are another
// record and are not touched here.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson,regular} from './files.mjs';
import {currentActor,requireHuman} from './actor.mjs';
import {stableJson} from './library-folders.mjs';
import {GROUP_CHANGES,SUGGEST_FIELDS,groupsNow,groupsOk,suggest} from './moment-groups.mjs';

const RECORD='ar-create.moments.v1',VIEW='ar-create.moments-view.v1';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,JOB=/^[a-f0-9-]{36}$/;
const MAX_MOMENTS=10000,MAX_LINES=200,MAX_IN_IDEA=200,MAX_WORDS=20000,MAX_ALIGN=1500,KEEP_OPS=100;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const split=text=>String(text??'').split(/\s+/).filter(Boolean);
const round=n=>Math.round(n*100)/100;
const only=(input,allowed)=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('The request must be a JSON object.');const extra=Object.keys(input).filter(k=>!allowed.includes(k));if(extra.length)fail('Unsupported field '+extra[0]+'. Use only '+allowed.join(', ')+'.');};
const fingerprint=input=>digest(stableJson(input));

/** The words of one transcript line, as they are shown when that is word for word the stored line, else as stored. The
    page counts words the same way (public/v3/screens/moments.js), so a place he presses is the place kept here. */
export function lineWords(segment){const shown=split(segment.shown),stored=split(segment.text);return shown.length===stored.length?shown:stored;}
/** When one word of a line is said, and whether the transcript timed it. Without word times it is reckoned by its letters. */
function timeOf(segment,at){
 const words=lineWords(segment),timed=segment.words;
 // Word times that do not lie inside their own line are not this line's.
 if(Array.isArray(timed)&&timed.length===words.length&&timed[at][0]>=segment.start-1&&timed[at][1]<=segment.end+1)return {start:timed[at][0],end:timed[at][1],exact:true};
 const size=words.map(w=>w.length+1),all=size.reduce((a,b)=>a+b,0),before=size.slice(0,at).reduce((a,b)=>a+b,0),long=segment.end-segment.start;
 return {start:segment.start+long*before/all,end:segment.start+long*(before+size[at])/all,exact:at===0&&at===words.length-1};
}
/** Where old words [from,to) are among the new ones: a word replaced inside stays inside, one added outside stays outside. */
export function follow(before,after,from,to){
 let head=0;while(head<before.length&&head<after.length&&before[head]===after[head])head++;
 let tail=0;while(tail<before.length-head&&tail<after.length-head&&before[before.length-1-tail]===after[after.length-1-tail])tail++;
 const pair=new Array(before.length).fill(-1);
 for(let i=0;i<head;i++)pair[i]=i;for(let i=1;i<=tail;i++)pair[before.length-i]=after.length-i;
 const n=before.length-head-tail,m=after.length-head-tail;
 if(n&&m&&n<=MAX_ALIGN&&m<=MAX_ALIGN){
  const dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=before[head+i]===after[head+j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
  for(let i=0,j=0;i<n&&j<m;)if(before[head+i]===after[head+j])pair[head+i++]=head+j++;else if(dp[i+1][j]>=dp[i][j+1])i++;else j++;
 }
 const last=at=>{for(let i=at-1;i>=0;i--)if(pair[i]>=0)return i;return -1;},next=at=>{for(let i=at;i<before.length;i++)if(pair[i]>=0)return i;return before.length;};
 const old=i=>i<0?-1:i>=before.length?after.length:pair[i];
 // The unmatched words on his side of each edge are his; those on the other side are not.
 const p=last(from),q=next(from),start=q===from?old(q):Math.min(old(q),old(p)+1+(from-p-1));
 const r=last(to),s=next(to),end=r===to-1?old(r)+1:Math.max(old(r)+1,old(s)-(s-to));
 return end>start?[start,end]:null;
}
const linesOf=(view,indexes)=>{const all=indexes.map(i=>view.segments?.[i]);return all.some(s=>!s)?null:all;};
const timesOf=segments=>digest(stableJson(segments.map(s=>[s.start,s.end])));
function speakerOf(view,segments){const all=view.speakers||[],name=id=>{const i=all.findIndex(s=>s.id===id);return i<0?null:all[i].name||'Speaker '+(i+1);};return [...new Set(segments.map(s=>name(s.speaker)).filter(Boolean))].join(' and ')||null;}
/** The words from one place in the transcript to another, both [line, word] and both included, with when they are said. */
export function passageOf(view,from,to){
 const spot=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&n>=0);
 if(!spot(from)||!spot(to)||from[0]>to[0]||from[0]===to[0]&&from[1]>to[1])fail('from and to are [line, word], the first word and the last.');
 if(to[0]-from[0]>=MAX_LINES)fail('That is too long for one moment. Mark a shorter part.');
 const indexes=Array.from({length:to[0]-from[0]+1},(_,i)=>from[0]+i),lines=linesOf(view,indexes);if(!lines)fail('Those words are not in this transcript.',404);
 const words=lines.map(lineWords),out=new Set(view.leftOut||[]);if(from[1]>=words[0].length||to[1]>=words.at(-1).length)fail('Those words are not in this transcript.',404);
 const ahead=words.slice(0,-1).reduce((n,w)=>n+w.length,0),a=from[1],b=ahead+to[1]+1;
 const kept=words.flatMap((w,i)=>w.map((word,k)=>({word,out:out.has(lines[i].index)}))).slice(a,b).filter(w=>!w.out);
 const first=timeOf(lines[0],from[1]),final=timeOf(lines.at(-1),to[1]);
 return {indexes,at:[a,b],words:kept.map(w=>w.word).join(' '),run:lines.flatMap(l=>split(l.text)).join(' '),start:round(first.start),end:round(Math.max(final.end,first.start+.2)),exact:first.exact&&final.exact,times:timesOf(lines),speaker:speakerOf(view,lines.filter(l=>!out.has(l.index)))};
}
export const NOTE=Object.freeze({
 corrected:'Corrected since you marked it.',
 'taken-out':'These words were taken out of the transcript after you marked them. They are shown as you marked them.',
 remade:'The recording was written out again, so these are the words as you marked them.',
 unreadable:'The transcript cannot be read now, so these are the words as you marked them.',
});
/** One moment beside its transcript as it is now. `words` is always what to read and quote; `marked` is there when that differs. */
export function momentNow(m,view){
 const lines=view?linesOf(view,m.indexes):null;let state=!view?'unreadable':!lines||timesOf(lines)!==m.times?'remade':'kept',words=m.words,at=m.at;
 if(state==='kept'){
  const run=lines.flatMap(l=>split(l.text)),before=split(m.run),same=run.join(' ')===m.run,out=new Set(view.leftOut||[]);
  const now=same?m.at:follow(before,run,...m.at);at=now;
  const said=now?lines.flatMap(l=>{const shown=lineWords(l);return shown.map(w=>out.has(l.index)?null:w);}).slice(...now).filter(w=>w!==null).join(' '):'';
  const was=before.slice(...m.at).join(' '),is=now?run.slice(...now).join(' '):'';
  if(!said)state='taken-out';else if(is!==was||split(said).length!==split(m.words).length){state='corrected';words=said;}else words=said;
 }
 const spots=(state==='kept'||state==='corrected')&&at?place(lines,at):null;
 return {id:m.id,jobId:m.jobId,start:m.start,end:m.end,seconds:round(m.end-m.start),exact:m.exact,speaker:(state==='kept'||state==='corrected'?speakerOf(view,lines):null)||m.speaker||null,words,state,
  ...(spots||{}),...(state==='kept'?{}:{note:NOTE[state]}),...(state==='corrected'?{marked:m.words}:{}),markedAt:m.markedAt,markedBy:m.markedBy};
}
/** A stretch of a run of lines as its first and last word, [line, word] each. */
function place(lines,[a,b]){
 let from=null,to=null,n=0;for(const l of lines){const size=split(l.text).length;if(!from&&a<n+size)from=[l.index,a-n];if(b-1<n+size){to=[l.index,b-1-n];break;}n+=size;}
 return from&&to?{from,to}:null;
}
const momentOk=m=>m&&UUID.test(m.id||'')&&JOB.test(m.jobId||'')&&Array.isArray(m.indexes)&&m.indexes.length>0&&Array.isArray(m.at)&&typeof m.words==='string'&&typeof m.run==='string'&&Number.isFinite(m.start)&&Number.isFinite(m.end);

/** transcript(jobId) answers with a recording's transcript as it reads now, or throws; title(jobId) names it; ideas() lists the ideas on the board ({id, name}). */
export function createMoments({dataDir,transcript,title=()=>'',ideas}={}){
 if(!dataDir||typeof transcript!=='function'||typeof ideas!=='function')throw Error('Moments need the data folder, the transcripts and the ideas.');
 const file=()=>path.join(ensurePrivateDirectory(dataDir,'moments'),'moments.json');
 let queue=Promise.resolve();
 const serial=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 function load(){
  const f=file();if(!fs.existsSync(f))return {schema:RECORD,revision:0,moments:[],ideas:{},operations:[]};
  regular(f);let v=null;try{v=readJson(f,null);}catch{}
  if(v?.schema!==RECORD||!Number.isSafeInteger(v.revision)||!Array.isArray(v.operations)||!Array.isArray(v.moments)||!v.moments.every(momentOk)||!v.ideas||typeof v.ideas!=='object'||!Object.values(v.ideas).every(Array.isArray)||!groupsOk(v))fail('The moments cannot be read. The file was left as it is.',409);
  return v;
 }
 const safe=(fn,fallback)=>{try{return fn();}catch{return fallback;}};
 /** Every live moment, or one recording's in the order they are said, or one idea's in his order. */
 function view(record,{jobId=null,ideaId=null}={}){
  const live=new Map(record.moments.filter(m=>!m.letGoAt).map(m=>[m.id,m])),seen=new Map(),held=new Map();
  for(const [idea,list] of Object.entries(record.ideas))for(const id of list){if(!held.has(id))held.set(id,[]);held.get(id).push(idea);}
  const look=id=>{if(!seen.has(id))seen.set(id,{view:safe(()=>transcript(id),null),title:safe(()=>title(id),'')||'Untitled recording'});return seen.get(id);};
  let list=ideaId?(record.ideas[ideaId]||[]).map(id=>live.get(id)).filter(Boolean):[...live.values()];
  if(jobId)list=list.filter(m=>m.jobId===jobId).sort((a,b)=>a.start-b.start||a.end-b.end);
  const counts={},seconds={};
  for(const [idea,ids] of Object.entries(record.ideas)){const here=ids.filter(id=>live.has(id));if(here.length){counts[idea]=here.length;seconds[idea]=round(here.reduce((n,id)=>n+live.get(id).end-live.get(id).start,0));}}
  const recordings={};for(const m of live.values())recordings[m.jobId]=(recordings[m.jobId]||0)+1;
  return {schema:VIEW,revision:record.revision,moments:list.map(m=>{const at=look(m.jobId);return {...momentNow(m,at.view),recording:at.title,ideas:held.get(m.id)||[]};}),counts,seconds,recordings,...groupsNow(record)};
 }
 const known=async id=>{const all=await ideas();if(typeof id!=='string'||!all.some(i=>i.id===id))fail('There is no such idea on the board.',404);};
 function change(input,fields,what,work,{his=true}={}){
  only(input,['operationId',...fields]);
  // His own press on the page, so the record can say he chose these words. Only a suggestion may come from an assistant.
  if(his)requireHuman('Marking a moment');const a=currentActor();if(his&&a&&a.client!=='ui')fail('Mark, place and let go of moments in the app, not from '+(a.client||'a script')+'. Nothing was changed.',403);
  if(!UUID.test(input.operationId||''))fail('Every change needs a fresh operationId (a UUID).');
  return serial(async()=>{
   const record=load(),prior=record.operations.find(o=>o.operationId===input.operationId);
   if(prior){if(prior.fingerprint!==fingerprint(input))fail('This operationId already belongs to a different change. Use a fresh one.',409);return {...view(record),momentId:prior.momentId,id:prior.momentId,replayed:true};}
   const at=new Date().toISOString(),by=currentActor()?.actor||'unknown(in-process)',next=structuredClone(record),momentId=await work(next,{at,by});
   Object.assign(next,{revision:record.revision+1,updatedAt:at,updatedBy:by,operations:[{operationId:input.operationId,momentId,actor:by,at,what,fingerprint:fingerprint(input)},...record.operations].slice(0,KEEP_OPS)});
   atomicWrite(file(),JSON.stringify(next,null,1)+'\n');return {...view(next),momentId,id:momentId};
  });
 }
 const one=(record,id)=>record.moments.find(m=>m.id===id&&!m.letGoAt)||fail('That moment is not here.',404);
 function into(record,ideaId,momentId,before=null){
  const live=new Set(record.moments.filter(m=>!m.letGoAt).map(m=>m.id)),list=(record.ideas[ideaId]||[]).filter(id=>id!==momentId),at=before===null?-1:list.indexOf(before);
  if(before!==null&&at<0)fail('This idea changed since you looked. Read it again; nothing was changed.',409);
  if(list.filter(id=>live.has(id)).length>=MAX_IN_IDEA)fail('An idea holds up to '+MAX_IN_IDEA+' moments.',409);
  list.splice(at<0?list.length:at,0,momentId);record.ideas[ideaId]=list;
 }
 const intoIdea=record=>async(ideaId,momentId)=>{await known(ideaId);if(!(record.ideas[ideaId]||[]).includes(momentId))into(record,ideaId,momentId);};
 return Object.freeze({
  // Groups, links and his answers to suggestions (moment-groups.mjs), each one change to the same record.
  ...Object.fromEntries(Object.entries(GROUP_CHANGES).map(([name,c])=>[name,input=>change(input,c.fields,c.what,(record,now)=>c.work(record,input,now,{intoIdea:intoIdea(record)}))])),
  suggest(input){return change(input,SUGGEST_FIELDS,'suggested',async(record,now)=>suggest(record,input,now,{ideas:new Set((await ideas()).map(i=>i.id))}),{his:false});},
  read(input={}){only(input,['jobId','ideaId']);if(input.jobId!==undefined&&!JOB.test(input.jobId))fail('jobId is the recording\'s own id.');return serial(()=>view(load(),input));},
  /** Mark words in a recording, from one word to another, and put them in an idea when one is named. The same words marked again are the same moment. */
  mark(input){
   return change(input,['jobId','from','to','words','ideaId'],'marked',async(record,{at,by})=>{
    if(!JOB.test(input.jobId||''))fail('jobId is the recording\'s own id.');
    if(typeof input.words!=='string'||!input.words.trim()||input.words.length>MAX_WORDS)fail('Send the words as they read on the page.');
    if(input.ideaId!==undefined)await known(input.ideaId);
    const seen=transcript(input.jobId),now=passageOf(seen,input.from,input.to);
    if(!now.words)fail('Those words were taken out of the transcript.',409);
    if(now.words!==split(input.words).join(' '))fail('Those words changed since you read them. Read the recording again; nothing was marked.',409);
    // Where each marked moment is now, through every correction: the same words are the same moment, with the times it already has.
    const here=x=>{const n=momentNow(x,seen);return !!n.from&&stableJson([n.from,n.to])===stableJson([input.from,input.to]);};
    let m=record.moments.find(x=>!x.letGoAt&&x.jobId===input.jobId&&here(x));
    if(!m){
     if(record.moments.length>=MAX_MOMENTS)fail('There are '+MAX_MOMENTS+' moments, which is as many as this holds.',409);
     m={id:randomUUID(),jobId:input.jobId,...now,markedAt:at,markedBy:by};record.moments.push(m);
    }
    if(input.ideaId!==undefined&&!(record.ideas[input.ideaId]||[]).includes(m.id))into(record,input.ideaId,m.id);
    return m.id;
   });
  },
  /** Put a moment in an idea, or move it there: before another of the idea's moments, or at the end. */
  put(input){return change(input,['momentId','ideaId','before'],'put in an idea',async record=>{one(record,input.momentId);await known(input.ideaId);if(input.before!==undefined&&input.before!==null&&(input.before===input.momentId||typeof input.before!=='string'))fail('before is another moment in this idea.');into(record,input.ideaId,input.momentId,input.before??null);return input.momentId;});},
  /** Take a moment out of one idea. It stays marked, and stays in the others. */
  take(input){return change(input,['momentId','ideaId'],'taken out of an idea',record=>{const list=record.ideas[input.ideaId]||[];if(!list.includes(input.momentId))fail('That moment is not in this idea.',404);record.ideas[input.ideaId]=list.filter(id=>id!==input.momentId);return input.momentId;});},
  /** Let a moment go from everywhere, or bring one back to the places it had. */
  letGo(input){return change(input,['momentId','again'],input?.again?'brought back':'let go',(record,{at,by})=>{
   const m=record.moments.find(x=>x.id===input.momentId);if(!m||!!m.letGoAt!==(input.again===true))fail('That moment is not here.',404);
   if(input.again===true){delete m.letGoAt;delete m.letGoBy;}else Object.assign(m,{letGoAt:at,letGoBy:by});return m.id;});},
 });
}
