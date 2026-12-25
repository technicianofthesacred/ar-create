// The doors to the idea board (runtime/services/idea-board.mjs). It shares the research topics instance, so an idea
// changed here and one changed in Research wait in one line. One registration line in the server hands requests here.
import {StateError} from '../store.mjs';
import {requireWriteActor} from './actor.mjs';
import {createIdeaBoard} from './idea-board.mjs';
import {researchOwners,sharedResearchTopics} from './research-topics-http.mjs';

const PREFIX='/api/ideas',MAX_BODY=256*1024;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const fileName=name=>name.replace(/[\u0000-\u001f\u007f\\/:*?"<>|#^[\]]+/g,' ').replace(/\s+/g,' ').replace(/^[.\s]+/,'').slice(0,60).trim()||'Idea';

const instances=new Map();
export function sharedIdeaBoard({dataDir,services}){
 if(!instances.has(dataDir)){
  const {library}=services;
  instances.set(dataDir,createIdeaBoard({dataDir,topics:sharedResearchTopics({dataDir,services}),
   ...(library?{sources:ids=>researchOwners({dataDir,library}).sources(ids),
    async source(id){
     const s=(await library.tree()).sources.find(x=>x.id===id);if(!s)return null;
     const out={kind:s.kind||null,at:s.provenance?.capturedAt||s.modified_at||null};
     return /\.(md|txt)$/i.test(s.rel_path||'')?{...out,text:keptWords((await library.read(id)).text)}:out;
    },
    async saveNote({name,text}){
     const receipt=(await library.import({rootId:'library',folder:'',files:[{name:fileName(name)+'.md',content:text}],urls:[]})).receipts?.[0];
     if(!receipt?.ok||!receipt.source?.id)fail(receipt?.error||'The Library did not take the words. Nothing was added.',502);
     return receipt.source.id;
    }}:{})}));
 }
 return instances.get(dataDir);
}
/** The words of a kept note without the lines about where it came from (keptNote in teajia-link.mjs writes those). */
export const keptWords=text=>String(text||'').replace(/^---\n[\s\S]*?\n---\n+/,'').trim();

/** Returns false for any path that is not an idea board route. */
export async function handleIdeaBoard(request,response,{dataDir,checkWrite,...services}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  const board=sharedIdeaBoard({dataDir,services}),route=url.pathname.slice(PREFIX.length);
  const writes={'/add':board.add,'/move':board.move,'/place':board.place,'/link':board.link,'/put':board.put,'/take':board.take};
  if(route===''){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   if([...url.searchParams.keys()].length)fail('This read takes no parameters.');
   send(200,await board.read());return true;
  }
  if(route==='/held'){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   if([...url.searchParams.keys()].some(k=>k!=='id'))fail('This read takes id, the idea.');
   send(200,await board.held({id:url.searchParams.get('id')||''}));return true;
  }
  if(!Object.hasOwn(writes,route))fail('Unknown idea board action.',404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  if(!(request.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Use Content-Type: application/json.',415);
  const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>MAX_BODY)fail('That request is too large.',413);chunks.push(chunk);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Send the request as JSON.');}
  const i=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  request.arInput={operationId:i.operationId,scope:{kind:'idea-board',id:typeof i.id==='string'?i.id:'board'}};
  const result=await writes[route](input);
  if(route==='/add'&&result.id)request.arInput.scope.id=result.id;
  send(200,result);
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'The ideas could not be read or saved. Nothing was changed.'});if(!error.status)console.error(error);}
 return true;
}
