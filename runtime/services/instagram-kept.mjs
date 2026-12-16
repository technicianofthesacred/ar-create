// A Carousel from the lines he kept, for the Instagram studio: the first arrangement, which kept lines are on a slide, and the
// finished pictures in a folder. No AI anywhere in it. The arrangement is a proposal like any other layout: his words are exact
// slices of the transcript, in the order they were said, and he moves, replaces and takes off what he likes. The pictures are
// the studio's own (the same page he sees, drawn by the same local Chrome), numbered in slide order. Nothing is posted or sent.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson,resolveInside} from './files.mjs';
import {currentActor,requireHuman} from './actor.mjs';
import {transcriptLines} from './study-quote-links.mjs';
import {openInFinder} from './material-folder.mjs';
import {arrange,SLIDES} from '../../public/lib/carousel-from-lines.js';

const FORMAT='carousel',WIDTH=1080,HEIGHT=1350,FOLDER='carousel-pictures',AT_ONCE=3;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const flat=text=>String(text??'').replace(/\s+/g,' ').trim();

/**
 * Each kept line beside a plan made from his transcripts. `ready`: its exact words are in the transcript the plan reads, as
 * `words` [{lineId, text}], each a slice of a plan line. `changed`: that transcript reads differently there. `unused`: the
 * recording's transcript is not one the plan was made from.
 */
export async function placeKept({kept,lines,transcripts,library}){
 const read=[];
 for(const t of transcripts){
  let s=null;try{s=await library.snapshot(t.sourceId,{includeBody:true});}catch{}
  if(!s||typeof s.text!=='string'||s.hash!==t.sourceHash)continue;
  const jobs=new Map();for(const l of transcriptLines(s.text)){if(!jobs.has(l.jobId))jobs.set(l.jobId,new Map());jobs.get(l.jobId).set(l.index,l);}
  read.push({jobs,lines:lines.filter(l=>l.sourceId===t.sourceId)});
 }
 return kept.map(k=>{
  const base={id:k.id,jobId:k.jobId,start:k.start,speaker:k.speaker||null,text:k.words},mine=read.filter(r=>r.jobs.has(k.jobId));
  for(const r of mine){
   const parts=k.indexes.map(i=>r.jobs.get(k.jobId).get(i));
   if(parts.some(p=>!p)||flat(parts.map(p=>p.quote).join(' '))!==flat(k.words))continue;
   const words=[];
   for(const p of parts)for(const l of r.lines){const from=Math.max(p.from,l.start),to=Math.min(p.to,l.end);if(to<=from)continue;const text=l.text.slice(from-l.start,to-l.start).trim();if(text)words.push({lineId:l.id,text});}
   if(flat(words.map(w=>w.text).join(' '))===flat(k.words))return {...base,state:'ready',words};
  }
  return {...base,state:mine.length?'changed':'unused',words:[]};
 });
}
/** A voice he named is on the slide; "Speaker 1" is not a name. */
const credit=k=>k.speaker&&!/^Speaker \d+( and Speaker \d+)*$/.test(k.speaker)&&k.speaker.length<=60?k.speaker:'';

export function createInstagramKept({dataDir,library,studio,keptLines,picture,openFolder=openInFinder}){
 const record=id=>path.join(ensurePrivateDirectory(dataDir,'instagram-plans'),id+'.pictures.json');
 const idOf=input=>{if(!UUID.test(input?.id||''))fail('Name the plan by its id.');return input.id;};
 const laid=plan=>{const l=plan.layouts?.[FORMAT];if(!l)fail('No slides are laid out yet.',404);return l;};
 /** What the pictures show: the slides and the look they are drawn in. The caption is not in them. */
 const drawn=plan=>digest(JSON.stringify({frames:laid(plan).frames,look:plan.drawnIn?.id||null}));

 /** Only the transcripts his kept lines come from, so a subject with many recordings still fits one plan, and its first 60 photographs. */
 async function wanted(material,kept){
  if(!material||!Array.isArray(material.transcripts))return material;
  const jobs=new Set(kept.map(k=>k.jobId)),mine=[];
  for(const t of material.transcripts){let s=null;try{s=await library.snapshot(t?.sourceId,{includeBody:true});}catch{}if(typeof s?.text==='string'&&transcriptLines(s.text).some(l=>jobs.has(l.jobId)))mine.push(t);}
  return {transcripts:mine,photos:(Array.isArray(material.photos)?material.photos:[]).slice(0,60)};
 }
 async function fromKept(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('Send a JSON object.');
  const extra=Object.keys(input).find(k=>!['id','operationId','expectedRevision','expectedHash','subject','title','material'].includes(k));if(extra)fail('Unsupported field '+extra+'.');
  // A Carousel that was made and never filled is filled, not made twice. One with a story or slides in it is left alone.
  const held=input.id===undefined?null:await studio.read({id:idOf(input)}),subject=held?held.subject:input.subject;
  if(held&&(held.stories.length||Object.keys(held.layouts||{}).length))fail('This Carousel already has something in it. Nothing was changed.',409);
  if(typeof subject!=='string'||!subject)fail('Name the subject.');
  const kept=(await keptLines(subject)).lines;
  if(!kept.length)fail('No line is kept yet. Read the transcript and press Keep beside a line.',409);
  const send={operationId:input.operationId,title:input.title,material:await wanted(input.material,kept),...(held?{id:held.id,expectedRevision:input.expectedRevision,expectedHash:input.expectedHash}:{subject})};
  return studio.propose(send,{arrange:async({lines,material})=>{
   const all=await placeKept({kept,lines,transcripts:material.transcripts,library}),ready=all.filter(k=>k.state==='ready');
   if(!ready.length)fail(all.some(k=>k.state==='changed')?'The lines you kept were changed after the transcript was put in use. Open the transcript and press Use this transcript again.':'The transcript your lines come from is not in use yet. Open it and press Use this transcript.',409);
   const made=arrange({lines:ready.map(k=>({id:k.id,words:k.words,credit:credit(k)})),photoIds:material.photos.map(p=>p.id)});
   if(!made)fail('A Carousel needs at least '+SLIDES.min+' slides, and the line you kept makes one. Keep another line.',409);
   const on=ready.filter(k=>!made.left.includes(k.id)),spine=[...new Set(on.flatMap(k=>k.words.map(w=>w.lineId)))];
   return {frames:made.frames,story:{title:'The lines you kept',dish:'The lines you kept, word for word.',readback:'The lines you kept, in the order they were said.',format:FORMAT,spine:spine.slice(0,24)}};
  }});
 }
 async function lines(input){
  const plan=await studio.read({id:idOf(input)}),kept=plan.subject?(await keptLines(plan.subject)).lines:[];
  const all=await placeKept({kept,lines:plan.lines,transcripts:plan.material.transcripts,library});
  return {id:plan.id,subject:plan.subject,lines:all.map(k=>({...k,credit:credit(k)}))};
 }

 const shown=(plan,r)=>{
  if(!r)return {id:plan.id,saved:null};
  let here=false;try{here=fs.readdirSync(resolveInside(dataDir,r.folder,{directory:true})).filter(n=>/^\d\d\.png$/.test(n)).length===r.files.length;}catch{}
  return {id:plan.id,saved:{at:r.at,by:r.by,count:r.files.length,files:r.files.map(f=>f.name),folder:path.join(dataDir,r.folder),here,current:!!plan.layouts?.[FORMAT]&&r.drawn===drawn(plan)}};
 };
 async function pictures(input){const plan=await studio.read({id:idOf(input)});return shown(plan,readJson(record(plan.id),null));}
 /** A folder name he can read: the Carousel's title and when, with nothing in it a Mac cannot hold; a second one the same minute is numbered. */
 function folderName(root,title,now){
  const clean=flat(String(title||'').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]/g,' ')).replace(/^[.\s]+|[.\s]+$/g,'').slice(0,80).trim()||'Carousel',two=n=>String(n).padStart(2,'0');
  const name=clean+', '+now.getFullYear()+'-'+two(now.getMonth()+1)+'-'+two(now.getDate())+' '+two(now.getHours())+'.'+two(now.getMinutes());
  for(let n=1;;n++){const one=n===1?name:name+' ('+n+')';if(!fs.existsSync(path.join(root,one)))return one;}
 }
 const busy=new Set();
 /** Every slide as a numbered picture, all of them or none, in a new folder each time; nothing already saved is replaced. */
 async function save(input){
  requireHuman('Saving the pictures');const id=idOf(input);
  if(!UUID.test(input.operationId||''))fail('Every write needs a fresh operationId (a UUID).');
  const prior=readJson(record(id),null);if(prior?.operationId===input.operationId)return {...shown(await studio.read({id}),prior),replayed:true};
  const plan=await studio.read({id}),l=laid(plan);
  if(plan.revision!==input.expectedRevision||plan.hash!==input.expectedHash)fail('These slides changed since you read them. Look at them again; nothing was saved.',409);
  await studio.assertPostable({id},'Saving the pictures');
  if(busy.has(id))fail('The pictures of this Carousel are being saved already.',409);busy.add(id);
  const root=ensurePrivateDirectory(dataDir,FOLDER),part=path.join(root,'.part-'+crypto.randomUUID());
  try{
   for(const [i,f] of l.frames.entries())for(const ph of f.photos){const source=plan.material.photos.find(p=>p.id===ph.photoId);try{await library.snapshot(source.sourceId);}catch{fail('The photograph on slide '+(i+1)+' cannot be read now. Put another one there, or take it off. Nothing was saved.',409);}}
   fs.mkdirSync(part,{mode:0o700});const files=new Array(l.frames.length);let next=0;
   await Promise.all(Array.from({length:Math.min(AT_ONCE,files.length)},async()=>{
    while(next<files.length){const i=next++,bytes=await picture({id,format:FORMAT,frame:i});
     if(bytes.length<33||bytes.toString('latin1',1,4)!=='PNG'||bytes.readUInt32BE(16)!==WIDTH||bytes.readUInt32BE(20)!==HEIGHT)fail('Slide '+(i+1)+' did not come out as a whole picture. Nothing was saved.',500);
     const name=String(i+1).padStart(2,'0')+'.png';fs.writeFileSync(path.join(part,name),bytes,{mode:0o600});files[i]={name,hash:digest(bytes)};}
   }));
   if(drawn(await studio.read({id}))!==drawn(plan))fail('The slides changed while the pictures were being made. Nothing was saved. Press it again.',409);
   const now=new Date(),name=folderName(root,plan.title,now);fs.renameSync(part,path.join(root,name));
   const r={schema:'ar-create.carousel-pictures.v1',id,operationId:input.operationId,folder:FOLDER+'/'+name,files,drawn:drawn(plan),at:now.toISOString(),by:currentActor()?.actor||'human:adrian'};
   atomicWrite(record(id),JSON.stringify(r,null,1)+'\n');return shown(await studio.read({id}),r);
  }finally{busy.delete(id);fs.rmSync(part,{recursive:true,force:true});}
 }
 async function open(input){
  requireHuman('Opening the folder');const r=readJson(record(idOf(input)),null);if(!r)fail('No pictures are saved yet.',404);
  let folder;try{folder=resolveInside(dataDir,r.folder,{directory:true});}catch{fail('That folder is no longer where it was saved. Save the pictures again.',404);}
  await openFolder(folder);return {opened:true,id:r.id,folder};
 }
 return {fromKept,lines,pictures,save,open};
}
