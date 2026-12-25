// HTTP front of the Teajia link. One instance per data folder. Mount: one registration line in runtime/server.mjs hands
// requests here and returns false for any other path.
import {StateError} from '../store.mjs';
import {currentActor,requireWriteActor} from './actor.mjs';
import {createKeyReader} from './phone-pickup.mjs';
import {createTeajiaLink,KEY_NAME,TEAJIA_INFISICAL_PROJECT_ID} from './teajia-link.mjs';

const PREFIX='/api/teajia-link';
const instances=new Map();
const fail=(message,status=400)=>{throw new StateError(message,status);};

/** The link's view of this AR Create: the Library alone. */
export function libraryEngine({library}){
 return {
  async importFile({folder,name,bytes}){
   const result=await library.import({rootId:'library',folder,files:[{name,base64:bytes.toString('base64')}],urls:[]});
   const receipt=result.receipts?.[0];
   if(!receipt?.ok||!receipt.source)throw new Error(receipt?.error||'It could not be added to the Library.');
   return {id:receipt.source.id,hash:receipt.source.hash||(await library.blob(receipt.source.id)).source.hash};
  },
  /** Files sources under one top-level Library folder (made once if missing), so they show together on the Library screen. */
  async fileUnder(folderName,sourceIds){
   const {randomUUID}=await import('node:crypto');
   let view=await library.folders({domain:'library'});
   let folder=view.folders.find(f=>f.name===folderName&&f.parentId===null);
   if(!folder){view=await library.changeFolders({domain:'library',action:'create',operationId:randomUUID(),expectedRevision:view.revision,expectedHash:view.indexHash,name:folderName,parentId:null});folder=view.folders.find(f=>f.name===folderName&&f.parentId===null);}
   const missing=sourceIds.filter(id=>!folder.sourceIds.includes(id));
   if(missing.length)await library.changeFolders({domain:'library',action:'link',operationId:randomUUID(),expectedRevision:view.revision,expectedHash:view.indexHash,folderId:folder.id,sourceIds:missing});
  },
  async readText(sourceId){const read=await library.read(sourceId);return {text:read.text,hash:read.hash||(await library.blob(sourceId)).source.hash,name:read.name||read.rel_path||''};},
  async readBytes(sourceId){const {file,source}=await library.blob(sourceId);const fs=await import('node:fs');return {bytes:fs.readFileSync(file),hash:source.hash,name:source.rel_path||source.name||file};},
 };
}

/** `options` (tests only): readKey, fetcher, local, baseUrl, now. */
export function linkFor({dataDir,events,library,options={}}){
 let found=instances.get(dataDir);
 if(found)return found;
 const emit=(kind,detail={})=>{const who=currentActor();events?.emit({kind:'teajia-link.'+kind,scope:{kind:'teajia-link',id:detail.keptId||detail.sourceId||'link'},revision:null,actor:who?.actor||'import:teajia-link',client:who?.client||null,operationId:null});};
 found=createTeajiaLink({
  dataDir,emit,
  readKey:options.readKey||createKeyReader({name:KEY_NAME,projectId:TEAJIA_INFISICAL_PROJECT_ID}),
  fetcher:options.fetcher,baseUrl:options.baseUrl,now:options.now,
  local:options.local||libraryEngine({library}),
 });
 instances.set(dataDir,found);
 return found;
}
export function forgetLink(dataDir){instances.delete(dataDir);}

const readBody=request=>new Promise((resolve,reject)=>{let size=0;const chunks=[];request.on('data',c=>{size+=c.length;if(size>256*1024){reject(new StateError('The offer is too large.',413));request.destroy();}else chunks.push(c);});request.on('end',()=>{try{resolve(chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):{});}catch{reject(new StateError('Send JSON.',400));}});request.on('error',reject);});

/** Ideas he told Claude go on to the idea board once they are in the Library. A problem there is said, never lost: the
    Library already holds his words, and the next check tries the board again. */
async function withIdeas(result,link,ideas,library){
 if(typeof ideas!=='function')return result;
 try{
  const {keptWords}=await import('./idea-board-http.mjs');
  const r=await ideas(link.kept(),async sourceId=>keptWords((await library.read(sourceId)).text));
  return {...result,ideas:r.added,...(r.problems?{problems:[...(result.problems||[]),r.problems+' kept '+(r.problems===1?'idea is':'ideas are')+' in the Library but not on the idea board yet.']}:{})};
 }catch(error){console.error(error);return {...result,ideas:0,problems:[...(result.problems||[]),'The idea board could not take what was kept. It is in the Library.']};}
}

export async function handleTeajiaLink(request,response,{dataDir,events,library,checkWrite,options,ideas}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const link=linkFor({dataDir,events,library,options});
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  const route=url.pathname.slice(PREFIX.length);
  const reads={'':()=>link.status(),'/setup':()=>link.setup(),'/kept':()=>({kept:link.kept()}),'/offers':()=>({offers:link.offers()})};
  const writes=new Set(['/check','/offer']);
  if(request.method==='GET'||request.method==='HEAD'){
   if([...url.searchParams.keys()].length)fail('This read takes no parameters.');
   if(reads[route]){send(200,await reads[route]());return true;}
   if(writes.has(route)){response.setHeader('Allow','POST');fail('Use POST.',405);}
   fail('Unknown Teajia link action.',404);
  }
  if(!writes.has(route))fail(reads[route]?'Use GET.':'Unknown Teajia link action.',reads[route]?405:404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  const input=await readBody(request);
  request.arInput=input;
  if(route==='/check'){if(Object.keys(input).some(k=>k!=='operationId'))fail('check takes no fields.');send(200,await withIdeas(await link.check(),link,ideas,library));return true;}
  send(200,await link.offer(input));
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'The Teajia link could not run. Nothing was changed.'});}
 return true;
}
