// The idea board: every idea for an article, a video, a reel or an Instagram post in one place, the app's first screen
// (public/v3/screens/ideas.js). An idea is a research topic (research-topics.mjs) in a group filed under the Ideas
// folder; its second folder name is its stream (Tea, Art). The topic holds its name, stage, series, what it becomes and
// its photos, the piece it is about and where its finished video is. This file adds only what belongs to the board and not to one idea: where the cards sit, the order inside
// each lane, and the lines between ideas that touch, in one small record (data/research-topics/board.json).
//
// One door adds an idea, for him and for what Claude threads hand over (docs/TEAJIA-LINK.md): the exact words are saved
// as a Library note first, and the idea points at that note. An assistant may add an idea and suggest a line between two;
// keeping a suggested line or taking one away is his.
import fs from 'node:fs';
import path from 'node:path';
import {StateError} from '../store.mjs';
import {atomicWrite,digest,ensurePrivateDirectory,readJson,regular} from './files.mjs';
import {currentActor,isHuman} from './actor.mjs';
import {stableJson} from './library-folders.mjs';
import {FORMS,STAGES} from './research-topics.mjs';

const BOARD='ar-create.idea-board.v1',VIEW='ar-create.idea-board-view.v1';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const STREAMS=Object.freeze(['Tea','Art']);
const KEEP_OPS=100,MAX_LINKS=500,MAX_WORDS=20000,MAX_NAME=80,MAX_NOTE=280,FAR=20000;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const actorNow=()=>currentActor()?.actor||'unknown(in-process)';
const humanNow=()=>{const ctx=currentActor();return !ctx||isHuman(ctx.actor);};
const only=(input,allowed)=>{if(!input||typeof input!=='object'||Array.isArray(input))fail('The request must be a JSON object.');const extra=Object.keys(input).filter(k=>!allowed.includes(k));if(extra.length)fail('Unsupported field '+extra[0]+'. Use only '+allowed.join(', ')+'.');};
/** A stable id for a second change made from the first one's id, so a retry makes the same one. */
export function derivedId(seed){const h=digest(seed);return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);}
/** The name of an idea from his words: the first line, cut at a word. */
export function nameFrom(words){
 const first=String(words).split('\n').map(l=>l.trim()).find(Boolean)||'';const plain=first.replace(/\s+/g,' ');
 if(plain.length<=MAX_NAME)return plain;
 const cut=plain.slice(0,MAX_NAME-1),at=cut.lastIndexOf(' ');return (at>20?cut.slice(0,at):cut).replace(/[\s,;:.]+$/,'')+'…';
}
const short=text=>text.length>MAX_NOTE?text.slice(0,MAX_NOTE-1).trimEnd()+'…':text;
const seriesKey=name=>'series:'+name;
/** How an idea is named in the lanes and on the canvas: its series when it has one, so the parts travel together. */
const cardKey=idea=>idea.series?seriesKey(idea.series.name):idea.id;

/**
 * topics: the shared research topics service. saveNote({name,text}) -> source id. sources(ids) -> [{id,title,missing}].
 * source(id) -> {kind,at,text?}: what one Library source is, when it came, and a note's words.
 */
export function createIdeaBoard({dataDir,topics,saveNote,sources=async()=>[],source=async()=>null}={}){
 if(!dataDir||!topics)throw Error('The idea board needs the data folder and the research topics.');
 const file=()=>path.join(ensurePrivateDirectory(dataDir,'research-topics'),'board.json');
 let queue=Promise.resolve();
 const serial=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
 function load(){
  const f=file();if(!fs.existsSync(f))return {schema:BOARD,revision:0,places:{},order:{},links:[],operations:[]};
  regular(f);const value=readJson(f,null);
  if(value?.schema!==BOARD||!Array.isArray(value.links)||!Array.isArray(value.operations))fail('The idea board record is not readable; its bytes were kept.',409);
  return value;
 }
 const fingerprint=input=>digest(stableJson(input));
 function begin(input,fields){only(input,['operationId',...fields]);if(!UUID.test(input.operationId||''))fail('Every change needs a fresh operationId (a UUID).');}
 function replayed(board,input){
  const prior=board.operations.find(o=>o.operationId===input.operationId);if(!prior)return false;
  if(prior.fingerprint!==fingerprint(input))fail('This operationId already belongs to a different change. Use a fresh one.',409);
  return true;
 }
 function commit(board,input,what){
  const at=new Date().toISOString();
  const next={...board,revision:board.revision+1,updatedAt:at,updatedBy:actorNow(),operations:[{operationId:input.operationId,fingerprint:fingerprint(input),actor:actorNow(),at,what},...board.operations].slice(0,KEEP_OPS)};
  atomicWrite(file(),JSON.stringify(next,null,1)+'\n');return next;
 }

 /** The whole board: ideas in lane order, where cards sit, and the lines between them. */
 async function read(input={}){
  only(input,[]);
  const {groups,topics:rows}=await topics.ideas(),board=load(),rank=new Map();
  for(const stage of STAGES)(board.order[stage]||[]).forEach((k,i)=>rank.set(stage+'\u0000'+k,i));
  const place=i=>rank.get(i.stage+'\u0000'+cardKey(i))??Infinity;
  const ideas=rows.map(t=>({id:t.id,name:t.name,note:t.note,stream:t.stream,stage:t.stage,stageSet:t.stageSet,series:t.series,forms:t.forms,photos:t.photos,piece:t.piece,videoLink:t.videoLink,status:t.status,
   suggested:t.status==='proposed'&&t.origin.kind!=='note',origin:t.origin,usedIn:t.usedIn,sourceCount:t.sourceCount,revision:t.revision,hash:t.hash}))
   .sort((a,b)=>place(a)-place(b)||(a.series&&b.series&&a.series.name===b.series.name?a.series.part-b.series.part:0)||String(a.origin.at).localeCompare(String(b.origin.at))||a.name.localeCompare(b.name));
  const ids=new Set(ideas.map(i=>i.id));
  return {schema:VIEW,revision:board.revision,ideas,places:board.places,links:board.links.filter(l=>ids.has(l.a)&&ids.has(l.b)),
   streams:[...new Set([...STREAMS,...groups.map(g=>g.stream)])]};
 }
 const answer=async extra=>({...await read(),...extra});

 async function groupFor(stream,operationId){
  const {groups}=await topics.ideas(),had=groups.find(g=>g.stream===stream);if(had)return had.id;
  return (await topics.saveGroup({operationId:derivedId(operationId+':group'),name:stream+' ideas',folder:['Ideas',stream],expectedRevision:0})).id;
 }
 /** Add an idea. words: his exact words, saved as a Library note before anything else; or sourceId, a Library source
     that already holds them (a recording, a kept thing). name: what the card says, else the first line of the words. */
 async function add(input){
  begin(input,['words','sourceId','name','note','stream','forms','series','photos','piece']);
  const words=input.words===undefined?'':typeof input.words==='string'?input.words.trim():fail('words is plain text.');
  if(words.length>MAX_WORDS)fail('An idea holds up to '+MAX_WORDS+' characters.');
  if(!words&&!input.sourceId)fail('Say what the idea is (words), or name the Library source that holds it (sourceId).');
  if(input.stream!==undefined&&!STREAMS.includes(input.stream))fail('stream is '+STREAMS.join(' or ')+'.');
  if(input.forms!==undefined&&(!Array.isArray(input.forms)||input.forms.some(f=>!FORMS.includes(f))))fail('forms is a list of '+FORMS.join(', ')+'.');
  const name=nameFrom(input.name||words);if(!name)fail('Give the idea a name.');
  // The rest of his words, under the name; all of them are in the note.
  const flat=words.replace(/\s+/g,' '),note=input.note!==undefined?input.note:short(flat.startsWith(name)?flat.slice(name.length).trim():flat);
  return serial(async()=>{
   const id='p-'+input.operationId.toLowerCase();
   // A retry of the same add answers with the idea already made, also when he has since let it go.
   let known=null;try{known=await topics.read({id});}catch(error){if(error?.status!==404)throw error;}
   if(known)return answer({id,replayed:true});
   let sourceId=input.sourceId;
   if(sourceId){const [s]=await sources([sourceId]);if(!s||s.missing)fail('There is no Library source '+sourceId+'.',404);}
   else{if(typeof saveNote!=='function')fail('The Library cannot take the words in this home. Nothing was added.',503);sourceId=await saveNote({name,text:words});}
   const groupId=await groupFor(input.stream||STREAMS[0],input.operationId);
   await topics.propose({operationId:input.operationId,name,origin:{kind:'note',label:'',ref:{kind:'source',id:sourceId}},sourceIds:[sourceId],note,groupId,...(input.forms?{forms:input.forms}:{}),...(input.series?{series:input.series}:{}),...(input.photos?{photos:input.photos}:{}),...(input.piece?{piece:input.piece}:{})});
   return answer({id});
  });
 }
 /** Move an idea to a lane, and to a place in it (before another card's idea; the end when not said). A series moves whole. */
 function move(input){
  begin(input,['id','stage','from','before']);
  if(!STAGES.includes(input.stage))fail('stage is one of '+STAGES.join(', ')+'.');
  return serial(async()=>{
   const board=load();if(replayed(board,input))return answer({replayed:true});
   const view=await read(),idea=view.ideas.find(i=>i.id===input.id);if(!idea)fail('There is no idea '+input.id+'.',404);
   if(input.from!==undefined&&idea.stage!==input.from)fail('This idea moved since you looked. Read the board again; nothing was changed.',409);
   const target=input.before===undefined||input.before===null?null:view.ideas.find(i=>i.id===input.before);if(input.before&&!target)fail('There is no idea '+input.before+'.',404);
   const parts=idea.series?view.ideas.filter(i=>i.series?.name===idea.series.name):[idea];
   for(const p of parts)if(p.stage!==input.stage||!p.stageSet)await topics.save({id:p.id,operationId:derivedId(input.operationId+':'+p.id),expectedRevision:p.revision,expectedHash:p.hash,stage:input.stage});
   const key=cardKey(idea),lane=[...new Set(view.ideas.filter(i=>i.stage===input.stage).map(cardKey))].filter(k=>k!==key),at=target&&target.stage===input.stage?lane.indexOf(cardKey(target)):-1;
   lane.splice(at<0?lane.length:at,0,key);
   const order=Object.fromEntries(STAGES.map(s=>[s,s===input.stage?lane:(board.order[s]||[]).filter(k=>k!==key)]));
   commit({...board,order},input,'moved to '+input.stage);
   return answer({});
  });
 }
 /** Where cards sit on the canvas: {key: {x, y}}, a key being an idea's id or series:<name>. null puts one back. */
 function place(input){
  begin(input,['places']);
  const entries=input.places&&typeof input.places==='object'&&!Array.isArray(input.places)?Object.entries(input.places):[];
  if(!entries.length||entries.length>200)fail('places holds from 1 to 200 cards.');
  for(const [k,v] of entries)if(k.length>200||(v!==null&&![v?.x,v?.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=FAR)))fail('Each place is {x, y}, two plain numbers.');
  return serial(async()=>{
   const board=load();if(replayed(board,input))return answer({replayed:true});
   const {topics:rows}=await topics.ideas(),keys=new Set(rows.map(cardKey)),gone=entries.find(([k])=>!keys.has(k));if(gone)fail('There is no card '+gone[0]+'.',404);
   const places=Object.fromEntries(Object.entries(board.places).filter(([k])=>keys.has(k)));
   for(const [k,v] of entries)if(v===null)delete places[k];else places[k]={x:Math.round(v.x),y:Math.round(v.y)};
   commit({...board,places},input,'placed');
   return answer({});
  });
 }
 /** A line between two ideas that touch. His is kept at once and an assistant's waits; taking a kept one away is his. */
 function link(input){
  begin(input,['a','b','note','remove']);
  if(input.a===input.b)fail('A line joins two different ideas.');
  if(input.note!==undefined&&(typeof input.note!=='string'||input.note.length>MAX_NOTE||/[\u0000-\u001f\u007f]/.test(input.note)))fail('note is one plain line of up to '+MAX_NOTE+' characters.');
  return serial(async()=>{
   const board=load();if(replayed(board,input))return answer({replayed:true});
   const {topics:rows}=await topics.ideas();for(const id of [input.a,input.b])if(!rows.some(t=>t.id===id))fail('There is no idea '+id+'.',404);
   const [a,b]=[input.a,input.b].sort(),had=board.links.find(l=>l.a===a&&l.b===b),rest=board.links.filter(l=>l!==had),human=humanNow();
   if(input.remove){
    if(!had)fail('There is no line between these two.',404);
    if(!human&&(had.status==='kept'||had.by!==actorNow()))fail('Only Adrian takes away a line. An assistant may take back only its own suggestion.',403);
    commit({...board,links:rest},input,'line taken away');return answer({});
   }
   if(rest.length>=MAX_LINKS)fail('The board holds up to '+MAX_LINKS+' lines.');
   const note=input.note!==undefined?input.note.trim():had?.note||'';
   if(had&&!human&&had.status==='kept')fail('Adrian already keeps this line.',409);
   commit({...board,links:[...rest,{a,b,note,status:human?'kept':'proposed',by:had?.by||actorNow(),at:had?.at||new Date().toISOString()}]},input,'line');
   return answer({});
  });
 }

 // ---------- what he said and wrote in an idea ----------
 const his=()=>{if(!humanNow())fail('What is said and written in an idea is Adrian\'s. An assistant may read it.',403);};
 const theIdea=async id=>{const {topics:rows}=await topics.ideas();if(typeof id!=='string'||!rows.some(t=>t.id===id))fail('There is no such idea on the board.',404);return topics.read({id});};
 const setSources=(t,operationId,sourceIds)=>topics.save({id:t.id,operationId:derivedId(operationId+':sources'),expectedRevision:t.revision,expectedHash:t.hash,sourceIds});
 /** What an idea holds besides its photos: his notes in his exact words, and the recordings, newest first. The words it
     was made from are left out while its name and its line already say them, and so is a list several ideas were made
     from: he did not write it in each of them. A conversation or interview he put in several ideas shows in each. */
 async function held(input={}){
  only(input,['id']);const t=await theIdea(input.id),made=new Map();for(const x of (await topics.ideas()).topics)if(x.origin?.ref?.id)made.set(x.origin.ref.id,(made.get(x.origin.ref.id)||0)+1);
  const photos=new Set(t.photos||[]),flat=v=>String(v||'').replace(/\s+/g,' ').trim(),out=[];
  for(const s of t.sources||[]){
   if(photos.has(s.id))continue;
   const more=s.missing?null:await source(s.id),kind=more?.kind==='audio'?'recording':typeof more?.text==='string'?'words':'file';
   if(kind==='words'&&made.get(s.id)>1)continue;
   if(kind==='words'&&s.id===t.origin?.ref?.id&&[flat(t.name),flat(t.name+' '+(t.note||'')),flat(t.note)].includes(flat(more.text)))continue;
   out.push({sourceId:s.id,kind,title:s.title,at:more?.at||null,missing:!!s.missing,...(kind==='words'?{words:more.text}:{})});
  }
  return {schema:'ar-create.idea-held.v1',id:t.id,held:out.sort((a,b)=>String(b.at||'').localeCompare(String(a.at||'')))};
 }
 /** Put something in an idea: his words, saved as a Library note before anything else, or a Library source (a recording). */
 function put(input){
  begin(input,['id','words','sourceId']);his();
  const words=input.words===undefined?'':typeof input.words==='string'?input.words.trim():fail('words is plain text.');
  if(words.length>MAX_WORDS)fail('One note holds up to '+MAX_WORDS+' characters.');
  if(!!words===!!input.sourceId)fail('Send his words, or name the Library source that holds them (sourceId).');
  return serial(async()=>{
   const board=load();if(replayed(board,input))return {...await held({id:input.id}),replayed:true};
   await theIdea(input.id);let sourceId=input.sourceId;
   if(sourceId){const [s]=await sources([sourceId]);if(!s||s.missing)fail('There is no Library source '+sourceId+'.',404);}
   else{if(typeof saveNote!=='function')fail('The Library cannot take the words in this home. Nothing was added.',503);sourceId=await saveNote({name:nameFrom(words),text:words});}
   const t=await theIdea(input.id),had=(t.sources||[]).map(s=>s.id);
   if(!had.includes(sourceId))await setSources(t,input.operationId,[...had,sourceId]);
   commit(board,input,'put in an idea');return {...await held({id:input.id}),sourceId};
  });
 }
 /** Take one thing out of an idea. It stays in the Library, so it can be put back. */
 function take(input){
  begin(input,['id','sourceId']);his();
  return serial(async()=>{
   const board=load();if(replayed(board,input))return {...await held({id:input.id}),replayed:true};
   const t=await theIdea(input.id),had=(t.sources||[]).map(s=>s.id);if(!had.includes(input.sourceId))fail('That is not in this idea.',404);
   await setSources(t,input.operationId,had.filter(id=>id!==input.sourceId));
   commit(board,input,'taken out of an idea');return held({id:input.id});
  });
 }

 /** Ideas he told Claude: every kept thing said to be about an idea becomes one, pointing at the Library source it was
     kept as. kept: the Teajia link's records; words(sourceId) -> his exact words. Safe to run again: each makes one idea. */
 async function pickUp({kept,words}){
  const out={added:0,problems:0};
  for(const record of kept)for(const about of record.source?.id?(record.about||[]).filter(a=>a.type==='idea'):[]){
   const operationId=derivedId('kept:'+record.keptId+':'+about.name),said=ideaHints(about.id);
   try{
    const text=record.kind==='words'?await words(record.source.id):'',photo=record.kind==='photo'?{photos:[record.source.id]}:{};
    const note=short(String(text||'').replace(/\s+/g,' ').trim());
    const r=await add({operationId,sourceId:record.source.id,name:about.name,note,...said,...photo});if(!r.replayed)out.added++;
   }catch(error){if(!Number.isInteger(error?.status))throw error;out.problems++;}
  }
  return out;
 }

 const methods={read,add,move,place,link,held,put,take,pickUp};
 return Object.freeze(Object.fromEntries(Object.entries(methods).map(([k,fn])=>[k,async input=>fn(input)])));
}

/** What a kept idea's id says about it: "art/reel+post" is the Art stream, a reel and an Instagram post. Anything
    unknown is passed over, so a plain name still lands as a Tea idea. */
export function ideaHints(id){
 const [stream='',forms='']=String(id||'').toLowerCase().split('/'),known=forms.split('+').map(f=>f.trim()).filter(f=>FORMS.includes(f));
 return {stream:STREAMS.find(s=>s.toLowerCase()===stream.trim())||STREAMS[0],...(known.length?{forms:FORMS.filter(f=>known.includes(f))}:{})};
}
