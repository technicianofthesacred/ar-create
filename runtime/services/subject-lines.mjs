// The lines Adrian keeps while he reads a transcript, for any subject: one record per subject under data/subject-lines/.
// A kept line is a place in a recording (its transcript, the transcript's own lines, their times) with the voice and the
// exact words as he read them when he pressed. Reading it goes back to that place, so a later correction shows at once and
// says so; when the place cannot be read, or no longer holds the same stretch of sound, the words he kept are shown and the
// reason is said. Nothing here changes a transcript, and a line he lets go stays in the record so it can be kept again.
// Only Adrian keeps a line or lets one go; assistants read them.
// The findings kept by study-derived-findings.mjs are another thing and are not touched here: they answer for three named
// projects, point into a saved source file by one exact hash, and are an assistant's reading, not his choice of words.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson} from './files.mjs';
import {currentActor,requireHuman,requireWriteActor} from './actor.mjs';
import {stableJson} from './library-folders.mjs';
import {subjectId} from './subject-places.mjs';
import {transcriptCheckFor} from './transcript-check-http.mjs';

const RECORD='ar-create.subject-lines.v1',VIEW='ar-create.subject-lines-view.v1';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,JOB=/^[a-f0-9-]{36}$/,HASH=/^[a-f0-9]{64}$/,PLAIN_FILE=/^[a-z0-9][a-z0-9._-]{0,120}$/;
const MAX_LINES=2000,MAX_RUN=400,MAX_WORDS=40000,KEEP_OPS=50,MAX_BODY=256*1024;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const flat=text=>String(text??'').replace(/\s+/g,' ').trim();
const only=(input,allowed)=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('The request must be a JSON object.');const extra=Object.keys(input).filter(k=>!allowed.includes(k));if(extra.length)fail('Unsupported field '+extra[0]+'. Use only '+allowed.join(', ')+'.');};
const hashOf=record=>digest(stableJson(record.lines));
const fingerprint=input=>digest(stableJson(input));
const empty=parentStudyId=>({schema:RECORD,parentStudyId,revision:0,lines:[],operations:[]});
const lineOk=l=>l&&UUID.test(l.id||'')&&JOB.test(l.jobId||'')&&Array.isArray(l.indexes)&&l.indexes.length>0&&l.indexes.every(Number.isInteger)&&HASH.test(l.times||'')&&typeof l.words==='string'&&typeof l.said==='string'&&Number.isFinite(l.start)&&Number.isFinite(l.end);

/** What a run of a transcript's lines says now: as he reads it, as it is stored, whose voice it is, and when it is said. */
export function passageAt(view,indexes){
 const segments=indexes.map(i=>view.segments?.[i]);if(segments.some(s=>!s))return null;
 const out=new Set(view.leftOut||[]),here=segments.filter(s=>!out.has(s.index)),all=view.speakers||[];
 const name=id=>{const i=all.findIndex(s=>s.id===id);return i<0?null:all[i].name||'Speaker '+(i+1);};
 return {words:flat(here.map(s=>s.shown).join(' ')),said:flat(here.map(s=>s.text).join(' ')),speaker:[...new Set((here.length?here:segments).map(s=>name(s.speaker)).filter(Boolean))].join(' and ')||null,
  start:segments[0].start,end:segments.at(-1).end,times:digest(stableJson(segments.map(s=>[s.start,s.end])))};
}
const NOTE=Object.freeze({
 corrected:'Corrected since you kept it.',
 'taken-out':'These words were taken out of the transcript after you kept them. They are shown as you kept them.',
 remade:'The recording was written out again, so these are the words as you kept them.',
 unreadable:'The transcript cannot be read now, so these are the words as you kept them.',
});
/** One kept line beside its transcript as it is now. `words` is always what to read and quote; `kept` is there when that differs. */
export function followed(line,view){
 const now=view?passageAt(view,line.indexes):null,same=now&&now.times===line.times;
 const state=!view?'unreadable':!same?'remade':!now.words?'taken-out':now.words!==line.words&&now.said!==line.said?'corrected':'kept',follows=state==='kept'||state==='corrected';
 return {id:line.id,jobId:line.jobId,indexes:[...line.indexes],start:line.start,end:line.end,speaker:(same?now.speaker:null)||line.speaker||null,words:follows?now.words:line.words,state,
  ...(state==='kept'?{}:{note:NOTE[state]}),...(state==='corrected'?{kept:line.words}:{}),keptAt:line.keptAt,keptBy:line.keptBy,...(line.letGoAt?{letGoAt:line.letGoAt}:{})};
}

/** `transcript(jobId)` answers with a recording's transcript as it reads now (transcript-check.mjs, view), or throws. */
export function createSubjectLines({dataDir,transcript}={}){
 if(!dataDir||typeof transcript!=='function')throw Error('Kept lines need the data folder and the transcripts.');
 const dir=()=>ensurePrivateDirectory(dataDir,'subject-lines');
 // A readable name where the id allows one; ids with capitals take a digest, because this Mac's disk does not tell "Abc" from "abc".
 const file=id=>path.join(dir(),(PLAIN_FILE.test(id)&&!id.endsWith('.tmp')?id:'_'+digest(id).slice(0,40))+'.json');
 let queue=Promise.resolve();
 const serial=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 function load(id){
  const at=file(id);if(!fs.existsSync(at))return empty(id);
  let value=null;try{value=readJson(at,null);}catch{}
  if(!value||value.schema!==RECORD||value.parentStudyId!==id||!Number.isSafeInteger(value.revision)||value.revision<1||!Array.isArray(value.operations)||!Array.isArray(value.lines)||!value.lines.every(lineOk))fail('The lines kept for this subject cannot be read. The file was left as it is.',409);
  return value;
 }
 const read=jobId=>{try{return transcript(jobId);}catch{return null;}};
 /** The live lines, recording by recording in the order he first kept one, each in the order it is said. */
 function view(record,{jobId=null}={}){
  const live=record.lines.filter(l=>!l.letGoAt),jobs=[...new Set(live.map(l=>l.jobId))],wanted=jobs.filter(j=>!jobId||j===jobId),seen=new Map(wanted.map(j=>[j,read(j)]));
  const lines=live.filter(l=>seen.has(l.jobId)).sort((a,b)=>jobs.indexOf(a.jobId)-jobs.indexOf(b.jobId)||a.start-b.start||a.indexes[0]-b.indexes[0]).map(l=>followed(l,seen.get(l.jobId)));
  return {schema:VIEW,parentStudyId:record.parentStudyId,revision:record.revision,hash:hashOf(record),count:live.length,lines};
 }
 function change(input,fields,what,work){
  only(input,['parentStudyId','operationId','expectedRevision','expectedHash',...fields]);const id=subjectId(input.parentStudyId);
  // As for his corrections: his own press on the page, so the record can say he chose these words.
  requireHuman('Keeping a line');const a=currentActor();if(a&&a.client!=='ui')fail('Keep lines and let them go in the app, not from '+(a.client||'a script')+'. Nothing was changed.',403);
  if(!UUID.test(input.operationId||''))fail('Every change needs a fresh operationId (a UUID).');
  if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||!HASH.test(input.expectedHash||''))fail('A change needs the expectedRevision and expectedHash you read.');
  return serial(()=>{
   const record=load(id),prior=record.operations.find(o=>o.operationId===input.operationId);
   if(prior){if(prior.fingerprint!==fingerprint(input))fail('This operationId already belongs to a different change. Use a fresh one.',409);return {...view(record),replayed:true};}
   if(record.revision!==input.expectedRevision||hashOf(record)!==input.expectedHash)fail('The kept lines changed since you read them. Read them again; nothing was changed.',409);
   const at=new Date().toISOString(),by=currentActor()?.actor||'unknown(in-process)',lines=work(record,{at,by});
   const next={schema:RECORD,parentStudyId:id,revision:record.revision+1,updatedAt:at,updatedBy:by,lines,operations:[{operationId:input.operationId,revision:record.revision+1,actor:by,client:currentActor()?.client||null,at,what,fingerprint:fingerprint(input)},...record.operations].slice(0,KEEP_OPS)};
   atomicWrite(file(id),JSON.stringify(next,null,1)+'\n');return view(next);
  });
 }
 const clash=(lines,jobId,indexes)=>lines.some(l=>!l.letGoAt&&l.jobId===jobId&&l.indexes.some(i=>indexes.includes(i)));
 return {
  read(input={}){only(input,['parentStudyId','jobId']);const id=subjectId(input.parentStudyId);if(input.jobId!==undefined&&!JOB.test(input.jobId))fail('jobId is the recording\'s own id.');return serial(()=>view(load(id),{jobId:input.jobId||null}));},
  /** Keep a passage as he reads it (jobId, indexes, words), or keep again one he let go (lineId). */
  keep(input){
   const again=input&&Object.hasOwn(input,'lineId');
   return change(input,again?['lineId']:['jobId','indexes','words'],again?'kept again':'kept',(record,{at,by})=>{
    if(again){
     const line=record.lines.find(l=>l.id===input.lineId);if(!line)fail('That line is not in this subject.',404);if(!line.letGoAt)fail('That line is kept already.',409);
     if(clash(record.lines,line.jobId,line.indexes))fail('Part of that is kept already.',409);
     return record.lines.map(l=>{if(l!==line)return l;const {letGoAt,letGoBy,...rest}=l;return rest;});
    }
    const {jobId,indexes,words}=input;
    if(!JOB.test(jobId||''))fail('jobId is the recording\'s own id.');
    if(!Array.isArray(indexes)||!indexes.length||indexes.length>MAX_RUN||indexes.some((i,k)=>!Number.isInteger(i)||i<0||k&&i!==indexes[k-1]+1))fail('Choose lines that follow each other.');
    if(typeof words!=='string'||!flat(words)||words.length>MAX_WORDS)fail('Send the words as they read on the page.');
    const now=passageAt(transcript(jobId),indexes);if(!now)fail('Those lines are not in this transcript.',404);
    if(now.words!==flat(words))fail('Those words changed since you read them. Read the transcript again; nothing was kept.',409);
    if(clash(record.lines,jobId,indexes))fail('Part of that is kept already.',409);
    if(record.lines.filter(l=>!l.letGoAt).length>=MAX_LINES)fail('This subject holds '+MAX_LINES+' kept lines, which is as many as it takes.',409);
    return [...record.lines,{id:randomUUID(),jobId,indexes:[...indexes],start:now.start,end:now.end,times:now.times,speaker:now.speaker,words:now.words,said:now.said,keptAt:at,keptBy:by}];
   });
  },
  letGo(input){
   return change(input,['lineIds'],'let go',(record,{at,by})=>{
    const ids=input.lineIds;if(!Array.isArray(ids)||!ids.length||ids.length>MAX_LINES||new Set(ids).size!==ids.length)fail('lineIds names the kept lines to let go.');
    if(ids.some(id=>!record.lines.some(l=>l.id===id&&!l.letGoAt)))fail('One of those lines is not kept.',404);
    return record.lines.map(l=>ids.includes(l.id)?{...l,letGoAt:at,letGoBy:by}:l);
   });
  },
 };
}

const instances=new Map(),PREFIX='/api/subject-lines';
/** The kept lines of this data folder, for the app's own services too: one owner, whoever asks first. */
export function subjectLinesFor({dataDir,recordings,events}){
 if(!instances.has(dataDir)){const owner={};instances.set(dataDir,{owner,lines:createSubjectLines({dataDir,transcript:id=>transcriptCheckFor({dataDir,...owner}).view(id)})});}
 const {owner,lines}=instances.get(dataDir);Object.assign(owner,{recordings,events});return lines;
}
/** One registration line in the server hands requests here; returns false for any other path. */
export async function handleSubjectLines(request,response,{dataDir,recordings,events,checkWrite}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const lines=subjectLinesFor({dataDir,recordings,events});
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  const route=url.pathname.slice(PREFIX.length),writes={'/keep':i=>lines.keep(i),'/let-go':i=>lines.letGo(i)};
  if(route===''){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   const query=Object.fromEntries(url.searchParams);if([...url.searchParams.keys()].length!==Object.keys(query).length)fail('Name each field once.');
   send(200,await lines.read(query));return true;
  }
  if(!Object.hasOwn(writes,route))fail('Unknown kept line action.',404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  if(!(request.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Use Content-Type: application/json.',415);
  const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>MAX_BODY)fail('That request is too large.',413);chunks.push(chunk);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Send the request as JSON.');}
  const i=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  // The journal names the subject and the change; the words stay in the record.
  request.arInput={operationId:i.operationId,...(Number.isSafeInteger(i.expectedRevision)?{expectedRevision:i.expectedRevision}:{}),...(typeof i.expectedHash==='string'?{expectedHash:i.expectedHash}:{}),...(typeof i.parentStudyId==='string'?{parentStudyId:i.parentStudyId}:{})};
  send(200,await writes[route](input));
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'The kept lines could not be read or saved. Nothing was changed.'});}
 return true;
}
