// Whether a piece is out, and where: what Adrian says when he has published or posted it, one record per subject under
// data/subject-out/. The app never posts or publishes; nothing here reaches any address. It is the one record of "published"
// for every subject except a Magazine story, whose own draft in the Magazine says so and which is refused here, so the two can
// never disagree. Where a subject stands (subject-standing.mjs) reads it. Only he says it or takes it back; a press taken back
// stays in the record, marked.
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson} from './files.mjs';
import {currentActor,requireHuman,requireWriteActor} from './actor.mjs';
import {stableJson} from './library-folders.mjs';
import {subjectId} from './subject-places.mjs';

const RECORD='ar-create.subject-out.v1',VIEW='ar-create.subject-out-view.v1';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i,DAY=/^\d{4}-\d{2}-\d{2}$/,PLAIN_FILE=/^[a-z0-9][a-z0-9._-]{0,120}$/,FORM=/^(out|draft|ig):[^\x00-\x1f]{1,200}$/;
const MAX_WHERE=500,MAX_SAID=500,KEEP_OPS=50,MAX_BODY=16*1024;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const only=(input,allowed)=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('The request must be a JSON object.');const extra=Object.keys(input).filter(k=>!allowed.includes(k));if(extra.length)fail('Unsupported field '+extra[0]+'. Use only '+allowed.join(', ')+'.');};
const saidOk=s=>s&&UUID.test(s.id||'')&&FORM.test(s.form||'')&&typeof s.where==='string'&&DAY.test(s.on||'');
/** A web address, when that is all the words are; a few words about another place stay words. */
export function addressIn(where){
 const t=String(where||'').trim();if(/\s/.test(t))return null;
 try{const u=new URL(/^https?:\/\//i.test(t)?t:/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(t)?'https://'+t:'');return /^https?:$/.test(u.protocol)&&u.hostname.includes('.')&&!u.username&&!u.password?u.href:null;}catch{return null;}
}
const realDay=on=>{const d=new Date(on+'T00:00:00Z');return DAY.test(on||'')&&!isNaN(d)&&d.toISOString().slice(0,10)===on;};

/** `forms(id)` answers with the subject's pieces as they stand: {magazine, forms:[{key,kind,name}]}. */
export function createSubjectOut({dataDir,forms,now=()=>new Date()}={}){
 if(!dataDir||typeof forms!=='function')throw Error('What is out needs the data folder and the subject’s pieces.');
 const dir=()=>path.join(dataDir,'subject-out'),file=id=>path.join(dir(),(PLAIN_FILE.test(id)&&!id.endsWith('.tmp')?id:'_'+digest(id).slice(0,40))+'.json');
 let queue=Promise.resolve();const serial=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 function load(id){
  if(!fs.existsSync(file(id)))return {schema:RECORD,parentStudyId:id,revision:0,said:[],operations:[]};
  let v=null;try{v=readJson(file(id),null);}catch{}
  if(!v||v.schema!==RECORD||v.parentStudyId!==id||!Number.isSafeInteger(v.revision)||v.revision<1||!Array.isArray(v.operations)||!Array.isArray(v.said)||!v.said.every(saidOk))fail('The record of what is out for this subject cannot be read. The file was left as it is.',409);
  return v;
 }
 const live=record=>record.said.filter(s=>!s.takenBackAt);
 const view=record=>({schema:VIEW,parentStudyId:record.parentStudyId,revision:record.revision,said:live(record).map(s=>({id:s.id,form:s.form,kind:s.kind,name:s.name,where:s.where,url:addressIn(s.where),on:s.on,saidAt:s.saidAt,by:s.by}))});
 async function change(input,fields,what,work){
  only(input,['parentStudyId','operationId','expectedRevision',...fields]);const id=subjectId(input.parentStudyId);
  requireHuman('Saying that a piece is out');const a=currentActor();if(a&&a.client!=='ui')fail('Say that a piece is out in the app, not from '+(a.client||'a script')+'. Nothing was changed.',403);
  if(!UUID.test(input.operationId||''))fail('A change needs an operationId.');
  if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0)fail('A change needs the expectedRevision you read.');
  return serial(async()=>{
   const record=load(id),mark=digest(stableJson(input)),prior=record.operations.find(o=>o.operationId===input.operationId);
   if(prior){if(prior.fingerprint!==mark)fail('This operationId already belongs to a different change. Use a fresh one.',409);return {...view(record),replayed:true};}
   if(record.revision!==input.expectedRevision)fail('This changed since you read it. Read it again; nothing was changed.',409);
   const at=now().toISOString(),by=currentActor()?.actor||'unknown(in-process)',said=await work(record,{id,at,by});
   const next={schema:RECORD,parentStudyId:id,revision:record.revision+1,updatedAt:at,said,operations:[{operationId:input.operationId,revision:record.revision+1,actor:by,at,what,fingerprint:mark},...record.operations].slice(0,KEEP_OPS)};
   ensurePrivateDirectory(dataDir,'subject-out');atomicWrite(file(id),JSON.stringify(next,null,1)+'\n');return view(next);
  });
 }
 return {
  /** What stands now, for the rule that says where a subject is: read from the disk, never kept. */
  of:id=>live(load(id)).map(s=>({form:s.form,kind:s.kind,where:s.where,url:addressIn(s.where),on:s.on})),
  read(input={}){only(input,['parentStudyId']);const id=subjectId(input.parentStudyId);return serial(()=>view(load(id)));},
  /** One piece is out: which, where it went, and the day. */
  say(input){
   return change(input,['form','where','on'],'said out',async(record,{id,at,by})=>{
    const where=typeof input.where==='string'?input.where.trim():'';
    if(!where||where.length>MAX_WHERE||/[\x00-\x1f]/.test(where))fail('Say where it went: a web address, or a few words.');
    if(!realDay(input.on))fail('Say the day it went out.');
    if(Date.parse(input.on)>now().getTime()+864e5)fail('That day has not come yet. Say it once it is out.');
    if(!FORM.test(input.form||''))fail('Name the piece that is out.');
    const s=await forms(id);
    if(s.magazine)fail('The Magazine keeps its own record of what is published, so this story is marked there.',409);
    const piece=(s.forms||[]).find(f=>f.key===input.form);if(!piece)fail('That piece is not in this subject.',404);
    if(live(record).some(x=>x.form===input.form))fail('That piece is out already. Take it back first.',409);
    if(record.said.length>=MAX_SAID)fail('This record is full.',409);
    return [...record.said,{id:randomUUID(),form:piece.key,kind:piece.kind,name:piece.name,where,on:input.on,saidAt:at,by}];
   });
  },
  takeBack(input){
   return change(input,['id'],'taken back',(record,{at,by})=>{
    if(!live(record).some(s=>s.id===input.id))fail('That is not said to be out.',404);
    return record.said.map(s=>s.id===input.id?{...s,takenBackAt:at,takenBackBy:by}:s);
   });
  },
 };
}

const PREFIX='/api/subject-out';
/** One registration line in the server hands requests here; returns false for any other path. */
export async function handleSubjectOut(request,response,{out,checkWrite}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  if(!out)fail('This home keeps no subjects, so nothing can be said to be out.',503);
  const route=url.pathname.slice(PREFIX.length),writes={'/say':i=>out.say(i),'/take-back':i=>out.takeBack(i)};
  if(route===''){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   const query=Object.fromEntries(url.searchParams);if([...url.searchParams.keys()].length!==Object.keys(query).length)fail('Name each field once.');
   send(200,await out.read(query));return true;
  }
  if(!Object.hasOwn(writes,route))fail('Unknown action.',404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  if(!(request.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Use Content-Type: application/json.',415);
  const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>MAX_BODY)fail('That request is too large.',413);chunks.push(chunk);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Send the request as JSON.');}
  const i=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  request.arInput={operationId:i.operationId,...(Number.isSafeInteger(i.expectedRevision)?{expectedRevision:i.expectedRevision}:{}),...(typeof i.parentStudyId==='string'?{parentStudyId:i.parentStudyId}:{})};
  send(200,await writes[route](input));
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'What is out could not be read or saved. Nothing was changed.'});}
 return true;
}
