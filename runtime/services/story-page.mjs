// The living page of a subject: one record per subject under data/story-pages/. The page always has the same three parts:
// what the story is about (one line), the one thing now (a moment: something to look at and answer out loud), and the story
// so far in his words. Under them, what it has become (a post, a carousel, an article, a video from his own clips).
//
// Who does what. Assistants turn the page (`turn`): they set the line it is about, arrange the story, put the one thing in
// front of him and add what it has become. He answers (`answer`): a choice, a recording he just spoke, or "skip". An answer
// is his alone and is made in the app.
//
// His words stay his. A story line is either a place in one of his recordings (jobId and the transcript's own lines), and
// then its words must be the words said there, in order, with nothing added (capitals and punctuation aside); or words he
// said somewhere else that an assistant carries in exactly (`dictated:true`), and the record says who carried them. A line
// that is neither is refused. A clip of the video is always a place in a recording, so its times are the recording's own.
// Nothing here writes a piece, publishes or changes a transcript.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson} from './files.mjs';
import {currentActor,requireHuman,requireWriteActor} from './actor.mjs';
import {stableJson} from './library-folders.mjs';
import {subjectId} from './subject-places.mjs';
import {passageAt} from './subject-lines.mjs';
import {transcriptCheckFor} from './transcript-check-http.mjs';

const RECORD='ar-create.story-page.v1',VIEW='ar-create.story-page-view.v1';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,JOB=/^[a-f0-9-]{36}$/,HASH=/^[a-f0-9]{64}$/,SOURCE=/^[A-Za-z0-9][A-Za-z0-9._:-]{0,160}$/,PLAIN_FILE=/^[a-z0-9][a-z0-9._-]{0,120}$/;
const MAX_BODY=512*1024,MAX_LINES=400,MAX_LINE=2000,MAX_PANELS=4,MAX_PANEL=900,MAX_PAST=60,MAX_SPOKEN=400,MAX_ANSWERS=20,MAX_BECOMES=40,MAX_CLIPS=40,MAX_RUN=400,KEEP_OPS=50,HEARD=600;
export const LAYOUTS=Object.freeze(['ask','words','covers','clips']);
export const TONES=Object.freeze(['dark','light','warm']);
export const KINDS=Object.freeze(['post','carousel','article','video','other']);
const fail=(message,status=400)=>{throw new StateError(message,status);};
const flat=text=>String(text??'').replace(/\s+/g,' ').trim();
const only=(input,allowed,what='The request')=>{if(!input||typeof input!=='object'||Array.isArray(input))fail(what+' must be a JSON object.');const extra=Object.keys(input).filter(k=>!allowed.includes(k));if(extra.length)fail('Unsupported field '+extra[0]+'. Use only '+allowed.join(', ')+'.');};
const text=(value,max,what,{optional=false}={})=>{if(value===undefined||value===null||value==='')return optional?'':fail(what+' is missing.');if(typeof value!=='string')fail(what+' must be text.');const t=flat(value);if(!t&&!optional)fail(what+' is missing.');if(t.length>max)fail(what+' is longer than '+max+' letters.');if(/—/.test(t))fail(what+' has an em dash. Write it without one.');return t;};
const body=record=>({about:record.about,now:record.now,story:record.story,becomes:record.becomes,spoken:record.spoken.length,past:record.past.length});
const hashOf=record=>digest(stableJson(body(record)));
const fingerprint=input=>digest(stableJson(input));
const empty=parentStudyId=>({schema:RECORD,parentStudyId,revision:0,about:null,now:null,past:[],story:{lines:[],turnedAt:null,before:null},spoken:[],becomes:[],operations:[]});

/** The words of some text, as said: lower case, with no punctuation. */
export const saidWords=value=>flat(value).toLowerCase().normalize('NFKC').replace(/[’']/g,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Whether `words` are words of `passage`, in order and with none between them added or left out. */
export function within(words,passage){
 const a=saidWords(words),b=saidWords(passage);if(!a.length||a.length>b.length)return false;
 for(let i=0;i+a.length<=b.length;i++){let k=0;while(k<a.length&&b[i+k]===a[k])k++;if(k===a.length)return true;}
 return false;
}

/** `transcript(jobId)`: a recording's transcript as it reads now. `heard(sourceId)`: {jobId,state,ready} of a recording kept
    in the Library, or null. `changed(id)`: tells open pages. */
export function createStoryPages({dataDir,transcript,heard=async()=>null,changed=()=>{}}={}){
 if(!dataDir||typeof transcript!=='function')throw Error('Story pages need the data folder and the transcripts.');
 const dir=()=>ensurePrivateDirectory(dataDir,'story-pages');
 const file=id=>path.join(dir(),(PLAIN_FILE.test(id)&&!id.endsWith('.tmp')?id:'_'+digest(id).slice(0,40))+'.json');
 let queue=Promise.resolve();
 const serial=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 function load(id){
  const at=file(id);if(!fs.existsSync(at))return empty(id);
  let value=null;try{value=readJson(at,null);}catch{}
  if(value?.schema!==RECORD||value.parentStudyId!==id||!Number.isSafeInteger(value.revision)||value.revision<1||!Array.isArray(value.story?.lines)||!Array.isArray(value.past)||!Array.isArray(value.spoken)||!Array.isArray(value.becomes)||!Array.isArray(value.operations))fail('The page of this subject cannot be read. The file was left as it is.',409);
  return value;
 }
 const read=jobId=>{try{return transcript(jobId);}catch{return null;}};
 const who=()=>currentActor()?.actor||'unknown(in-process)';

 /** A place in a recording, checked: the words there now, whose voice, and when. `words` (optional) must be words of it. */
 function place(entry,what){
  const {jobId,indexes}=entry;
  if(!JOB.test(jobId||''))fail(what+': jobId is the recording\'s own id.');
  if(!Array.isArray(indexes)||!indexes.length||indexes.length>MAX_RUN||indexes.some((i,k)=>!Number.isInteger(i)||i<0||k&&i!==indexes[k-1]+1))fail(what+': indexes are lines of the transcript that follow each other.');
  const view=read(jobId);if(!view)fail(what+': that recording has no transcript to read.',404);
  const now=passageAt(view,indexes);if(!now)fail(what+': those lines are not in this transcript.',404);
  if(!now.words)fail(what+': those lines were taken out of the transcript.',409);
  return {jobId,indexes:[...indexes],start:now.start,end:now.end,speaker:now.speaker||null,said:now.words};
 }
 const wordsAt=(entry,max,what)=>{
  const from=place(entry,what),words=entry.words===undefined?from.said:text(entry.words,max,what);
  if(words.length>max)fail(what+' is longer than '+max+' letters. Choose fewer lines.');
  if(!within(words,from.said))fail(what+': these are not the words said at that place. Send the words as they were said, or fewer of them. Nothing was changed.',409);
  const {said,...rest}=from;return {words,from:rest};
 };

 function lineOf(entry,n,before,at){
  const what='Line '+(n+1);only(entry,['words','jobId','indexes','dictated','quote'],what);
  let made;
  if(entry.jobId!==undefined||entry.indexes!==undefined){
   if(entry.dictated)fail(what+' names a recording, so it is not carried in. Leave dictated out.');
   made=wordsAt(entry,MAX_LINE,what);
  }else{
   if(entry.dictated!==true)fail(what+' needs its place in a recording (jobId and indexes), or dictated:true when he said these exact words somewhere else. Nothing was changed.');
   const actor=who();if(/^(cron|import):/.test(actor))fail('A scheduled job or an import cannot carry his words. Nothing was changed.',403);
   made={words:text(entry.words,MAX_LINE,what),dictated:true,carriedBy:actor};
  }
  if(entry.quote!==undefined&&typeof entry.quote!=='boolean')fail(what+': quote is true when someone else is speaking.');
  const key=stableJson([made.words,made.from?.jobId||null,made.from?.indexes||null]),old=before.get(key);
  // A line that was carried in keeps who carried it first.
  return {id:old?.id||randomUUID(),...made,...(made.dictated&&old?.carriedBy?{carriedBy:old.carriedBy}:{}),...(entry.quote?{quote:true}:{}),addedAt:old?.addedAt||at};
 }

 function momentOf(input,at){
  only(input,['kicker','question','layout','pick','panels','hint'],'now');
  const layout=input.layout===undefined?(input.panels?.length?'words':'ask'):input.layout;if(!LAYOUTS.includes(layout))fail('now.layout is one of '+LAYOUTS.join(', ')+'.');
  const panels=input.panels===undefined?[]:input.panels;if(!Array.isArray(panels)||panels.length>MAX_PANELS)fail('now.panels holds up to '+MAX_PANELS+' things to look at.');
  if(layout==='ask'&&panels.length)fail('A question by itself (layout ask) has no panels.');
  if(layout!=='ask'&&!panels.length)fail('Give now.panels: the things he looks at.');
  if(input.pick!==undefined&&typeof input.pick!=='boolean')fail('now.pick is true when he chooses one panel.');
  const pick=layout==='covers'?input.pick!==false:input.pick===true&&panels.length>1;
  return {id:randomUUID(),kicker:text(input.kicker,80,'now.kicker',{optional:true}),question:text(input.question,240,'now.question'),layout,pick,
   panels:panels.map((p,i)=>{
    const what='Panel '+(i+1);only(p,['label','words','face','tone','foot','jobId','indexes'],what);
    const placed=p.jobId!==undefined||p.indexes!==undefined;
    if(layout==='clips'&&!placed)fail(what+': a clip is a place in a recording (jobId and indexes).');
    const got=placed?wordsAt(p,MAX_PANEL,what):{words:text(p.words,MAX_PANEL,what+' words')};
    if(p.face!==undefined&&!['voice','plain'].includes(p.face))fail(what+': face is voice (spoken or written words) or plain (a fact, a note).');
    if(p.tone!==undefined&&!TONES.includes(p.tone))fail(what+': tone is one of '+TONES.join(', ')+'.');
    return {...(pick?{key:'ABCD'[i]}:{}),label:text(p.label,80,what+' label',{optional:true}),...got,face:p.face||'voice',...(layout==='covers'?{tone:p.tone||TONES[i%TONES.length]}:{}),...(p.foot?{foot:text(p.foot,80,what+' foot')}:{})};
   }),
   hint:text(input.hint,200,'now.hint',{optional:true}),shownAt:at,shownBy:who(),answers:[]};
 }

 function becomesOf(list,before,at){
  if(!Array.isArray(list)||list.length>MAX_BECOMES)fail('becomes holds up to '+MAX_BECOMES+' things.');
  return list.map((b,i)=>{
   const what='Becomes '+(i+1);only(b,['id','kind','title','words','link','clips'],what);
   if(!KINDS.includes(b.kind))fail(what+': kind is one of '+KINDS.join(', ')+'.');
   const old=b.id!==undefined?before.find(x=>x.id===b.id):null;if(b.id!==undefined&&!old)fail(what+': that id is not on this page. Leave id out for a new one.',404);
   if(b.link!==undefined&&(typeof b.link!=='string'||!/^#\/[A-Za-z0-9/_:.?=&%-]{1,300}$/.test(b.link)))fail(what+': link is a place inside the app, such as #/read/<subject>?piece=<id>.');
   if(b.clips!==undefined&&(b.kind!=='video'||!Array.isArray(b.clips)||!b.clips.length||b.clips.length>MAX_CLIPS))fail(what+': clips belong to a video, up to '+MAX_CLIPS+' of them.');
   const clips=b.clips?.map((c,k)=>{const w=what+', clip '+(k+1);only(c,['jobId','indexes','words'],w);return wordsAt(c,MAX_PANEL,w);});
   const made={kind:b.kind,title:text(b.title,120,what+' title'),...(b.words?{words:String(b.words).replace(/\r\n?/g,'\n').trim().slice(0,6000)}:{}),...(b.link?{link:b.link}:{}),...(clips?{clips,seconds:Math.round(clips.reduce((n,c)=>n+Math.max(0,c.from.end-c.from.start),0))}:{})};
   if(made.words&&/—/.test(made.words))fail(what+' has an em dash. Write it without one.');
   const same=old&&stableJson({...old,id:0,by:0,at:0})===stableJson({...made,id:0,by:0,at:0});
   return {id:old?.id||randomUUID(),...made,by:same?old.by:who(),at:same?old.at:at};
  });
 }

 /** What one recording he spoke is now: being written out, or written, with its first words. */
 async function heardOf(sourceId){
  let job=null;try{job=await heard(sourceId);}catch{}
  if(!job)return {state:'saved'};
  // A recording that is kept but whose transcript was never started (no transcriber here) is said as kept, not as on its way.
  if(!job.ready)return {state:/fail|error/.test(job.state||'')?'failed':job.state==='saved'?'saved':'writing',jobId:job.jobId};
  const view=read(job.jobId);if(!view)return {state:'writing',jobId:job.jobId};
  const out=new Set(view.leftOut||[]),words=flat((view.segments||[]).filter(s=>!out.has(s.index)).map(s=>s.shown).join(' '));
  return {state:'written',jobId:job.jobId,lines:(view.segments||[]).length,words:words.length>HEARD?words.slice(0,HEARD).replace(/\s+\S*$/,'')+' …':words};
 }
 async function view(record){
  const seen=new Map(),hear=async id=>{if(!seen.has(id))seen.set(id,heardOf(id));return seen.get(id);};
  const answers=async list=>Promise.all((list||[]).map(async a=>a.recording?{...a,heard:await hear(a.recording)}:a));
  const lines=record.story.lines,fresh=record.story.turnedAt?lines.filter(l=>l.addedAt===record.story.turnedAt).map(l=>l.id):[];
  return {schema:VIEW,parentStudyId:record.parentStudyId,revision:record.revision,hash:hashOf(record),updatedAt:record.updatedAt||null,updatedBy:record.updatedBy||null,
   about:record.about,now:record.now?{...record.now,answers:await answers(record.now.answers)}:null,
   // New lines are the ones the last turn added; with none, nothing is marked. `since` is the turn before it.
   story:{lines,words:lines.reduce((n,l)=>n+saidWords(l.words).length,0),fresh:fresh.length===lines.length&&!record.story.before?[]:fresh,since:record.story.before},
   spoken:await Promise.all(record.spoken.slice(-12).map(async s=>({...s,heard:await hear(s.sourceId)}))),spokenCount:record.spoken.length,
   becomes:record.becomes,past:record.past.slice(-8).map(m=>({id:m.id,kicker:m.kicker,question:m.question,shownAt:m.shownAt,answers:m.answers||[]}))};
 }
 function commit(input,what,work,{expect=true}={}){
  if(!UUID.test(input.operationId||''))fail('Every change needs a fresh operationId (a UUID).');
  if(expect&&(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||!HASH.test(input.expectedHash||'')))fail('A change needs the expectedRevision and expectedHash you read.');
  const id=subjectId(input.parentStudyId);
  return serial(async()=>{
   const record=load(id),prior=record.operations.find(o=>o.operationId===input.operationId);
   if(prior){if(prior.fingerprint!==fingerprint(input))fail('This operationId already belongs to a different change. Use a fresh one.',409);return {...await view(record),replayed:true};}
   if(expect&&(record.revision!==input.expectedRevision||hashOf(record)!==input.expectedHash))fail('The page changed since you read it. Read it again; nothing was changed.',409);
   const at=new Date().toISOString(),by=who(),next=structuredClone(record);
   work(next,{at,by});
   Object.assign(next,{revision:record.revision+1,updatedAt:at,updatedBy:by,operations:[{operationId:input.operationId,revision:record.revision+1,actor:by,client:currentActor()?.client||null,at,what,fingerprint:fingerprint(input)},...record.operations].slice(0,KEEP_OPS)});
   atomicWrite(file(id),JSON.stringify(next,null,1)+'\n');try{changed(id);}catch{/* a page that missed it asks again */}
   return view(next);
  });
 }
 return {
  read(input={}){only(input,['parentStudyId']);const id=subjectId(input.parentStudyId);return serial(()=>view(load(id)));},
  /** One turn of the page: any of the line it is about, the story's lines (all of them, in order), the one thing now
      (null takes it away) and what it has become (all of it). What is left out stays as it is. */
  turn(input){
   only(input,['parentStudyId','operationId','expectedRevision','expectedHash','about','lines','now','becomes']);
   if(!['about','lines','now','becomes'].some(k=>input[k]!==undefined))fail('A turn changes at least one of about, lines, now, becomes.');
   return commit(input,'turned',(record,{at,by})=>{
    if(input.about!==undefined){const words=text(input.about,200,'about',{optional:true});if(words!==(record.about?.words||''))record.about=words?{words,by,at}:null;}
    if(input.lines!==undefined){
     if(!Array.isArray(input.lines)||input.lines.length>MAX_LINES)fail('lines holds the story, up to '+MAX_LINES+' lines.');
     const before=new Map(record.story.lines.map(l=>[stableJson([l.words,l.from?.jobId||null,l.from?.indexes||null]),l]));
     const lines=input.lines.map((l,i)=>lineOf(l,i,before,at)),added=lines.some(l=>l.addedAt===at);
     if(new Set(lines.map(l=>l.id)).size!==lines.length)fail('The same line is in the story twice.');
     record.story={lines,turnedAt:added?at:record.story.turnedAt,before:added?record.story.turnedAt:record.story.before};
    }
    if(input.now!==undefined){
     if(record.now)record.past=[...record.past,record.now].slice(-MAX_PAST);
     record.now=input.now===null?null:momentOf(input.now,at);
    }
    if(input.becomes!==undefined)record.becomes=becomesOf(input.becomes,record.becomes,at);
   });
  },
  /** His answer to the one thing now: the panel he chose, a recording he just spoke (its Library source), or skip. A
      recording with nothing on the page to answer is kept too: it is something he said about this subject. */
  answer(input){
   only(input,['parentStudyId','operationId','momentId','choice','recording','skip']);
   requireHuman('Answering the page');const a=currentActor();if(a&&a.client!=='ui')fail('The page is answered in the app, not from '+(a.client||'a script')+'. Nothing was changed.',403);
   const given=['choice','recording','skip'].filter(k=>input[k]!==undefined);if(given.length!==1)fail('An answer is one of choice, recording or skip.');
   if(input.recording!==undefined&&!SOURCE.test(input.recording||''))fail('recording is the Library source of what he just said.');
   if(input.skip!==undefined&&input.skip!==true)fail('skip is true.');
   if(input.momentId!==undefined&&!UUID.test(input.momentId||''))fail('momentId is the id of the thing being answered.');
   if(input.recording===undefined&&!input.momentId)fail('Say which thing this answers (momentId).');
   return commit(input,'answered',(record,{at,by})=>{
    const now=record.now;
    if(input.momentId&&now?.id!==input.momentId){if(input.recording===undefined)fail('The page has moved on since you looked. Nothing was changed.',409);}
    const here=now&&(!input.momentId||now.id===input.momentId)?now:null;
    if(input.choice!==undefined){if(!here.pick||!here.panels.some(p=>p.key===input.choice))fail('That is not one of the choices on the page.');}
    // One choice stands: choosing again takes the place of the choice before it.
    if(here&&input.choice!==undefined)here.answers=here.answers.filter(x=>x.choice===undefined);
    if(here){if(here.answers.length>=MAX_ANSWERS)fail('This has '+MAX_ANSWERS+' answers already. The next thing will come.',409);here.answers.push({...(input.choice!==undefined?{choice:input.choice}:input.recording!==undefined?{recording:input.recording}:{skipped:true}),at,by});}
    if(input.recording!==undefined){if(record.spoken.some(s=>s.sourceId===input.recording))fail('That recording is on this page already.',409);record.spoken=[...record.spoken,{id:randomUUID(),sourceId:input.recording,at,...(here?{momentId:here.id}:{})}].slice(-MAX_SPOKEN);}
   },{expect:false});
  },
 };
}

const instances=new Map(),PREFIX='/api/story-page';
/** The story pages of this data folder: one owner, whoever asks first. */
export function storyPagesFor({dataDir,recordings,events}){
 if(!instances.has(dataDir)){
  const owner={},jobs=new Map();
  const heard=async sourceId=>{
   const known=jobs.get(sourceId);if(known?.ready)return known;
   const all=await owner.recordings.list(),job=(all.jobs||[]).find(j=>j.sourceId===sourceId);if(!job)return null;
   const got={jobId:job.id,state:job.state,ready:!!job.transcriptReady};jobs.set(sourceId,got);return got;
  };
  instances.set(dataDir,{owner,pages:createStoryPages({dataDir,transcript:id=>transcriptCheckFor({dataDir,...owner}).view(id),heard,
   changed:id=>owner.events?.emit({kind:'story-page.changed',scope:{kind:'subject',id},revision:null,actor:currentActor()?.actor||null,client:null,operationId:null})})});
 }
 const {owner,pages}=instances.get(dataDir);Object.assign(owner,{recordings,events});return pages;
}
/** One registration line in the server hands requests here; returns false for any other path. */
export async function handleStoryPage(request,response,{dataDir,recordings,events,checkWrite}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const pages=storyPagesFor({dataDir,recordings,events});
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  const route=url.pathname.slice(PREFIX.length),writes={'/turn':i=>pages.turn(i),'/answer':i=>pages.answer(i)};
  if(route===''){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   const query=Object.fromEntries(url.searchParams);if([...url.searchParams.keys()].length!==Object.keys(query).length)fail('Name each field once.');
   send(200,await pages.read(query));return true;
  }
  if(!Object.hasOwn(writes,route))fail('Unknown page action.',404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  if(!(request.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Use Content-Type: application/json.',415);
  const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>MAX_BODY)fail('That request is too large.',413);chunks.push(chunk);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Send the request as JSON.');}
  const i=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  // The journal names the subject and the change; the words stay in the record.
  request.arInput={operationId:i.operationId,...(Number.isSafeInteger(i.expectedRevision)?{expectedRevision:i.expectedRevision}:{}),...(typeof i.expectedHash==='string'?{expectedHash:i.expectedHash}:{}),...(typeof i.parentStudyId==='string'?{parentStudyId:i.parentStudyId}:{})};
  send(200,await writes[route](input));
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'The page could not be read or saved. Nothing was changed.'});}
 return true;
}
