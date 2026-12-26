// The doors to moments (moments.mjs). One registration line in the server hands requests here.
import path from 'node:path';
import {StateError} from '../store.mjs';
import {requireWriteActor} from './actor.mjs';
import {readJson} from './files.mjs';
import {createMoments} from './moments.mjs';
import {recordingTitle} from './recording-attention.mjs';
import {sharedIdeaBoard} from './idea-board-http.mjs';
import {transcriptCheckFor} from './transcript-check-http.mjs';

const PREFIX='/api/moments',MAX_BODY=256*1024,instances=new Map();
const fail=(message,status=400)=>{throw new StateError(message,status);};
/** One owner for each data folder, whoever asks first. */
export function momentsFor({dataDir,recordings,events,services}){
 if(!instances.has(dataDir)){
  const owner={},view=id=>transcriptCheckFor({dataDir,...owner}).view(id);
  instances.set(dataDir,{owner,moments:createMoments({dataDir,transcript:view,
   title:id=>recordingTitle(readJson(path.join(dataDir,'recordings/.transcription-jobs',id+'.json'),null)),
   ideas:async()=>(await sharedIdeaBoard({dataDir,services}).read()).ideas})});
 }
 const {owner,moments}=instances.get(dataDir);Object.assign(owner,{recordings,events});return moments;
}
/** Returns false for any path that is not a moments route. */
export async function handleMoments(request,response,{dataDir,recordings,events,checkWrite,...services}){
 const url=new URL(request.url||'/','http://local.invalid');
 if(url.pathname!==PREFIX&&!url.pathname.startsWith(PREFIX+'/'))return false;
 const send=(status,body)=>{response.arResult=body;response.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});response.end(JSON.stringify(body));};
 try{
  const moments=momentsFor({dataDir,recordings,events,services:{...services,events}}),route=url.pathname.slice(PREFIX.length),writes={'/mark':moments.mark,'/put':moments.put,'/take':moments.take,'/let-go':moments.letGo,...Object.fromEntries(['group','group-put','group-take','group-let-go','link','unlink','suggest','answer'].map(a=>['/'+a,moments[a]]))};
  if(route===''){
   if(request.method!=='GET'){response.setHeader('Allow','GET');fail('Use GET.',405);}
   const query=Object.fromEntries(url.searchParams);if([...url.searchParams.keys()].length!==Object.keys(query).length)fail('Name each field once.');
   send(200,await moments.read(query));return true;
  }
  if(!Object.hasOwn(writes,route))fail('Unknown moment action.',404);
  if(request.method!=='POST'){response.setHeader('Allow','POST');fail('Use POST.',405);}
  checkWrite?.();requireWriteActor();
  if(!(request.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Use Content-Type: application/json.',415);
  const chunks=[];let size=0;for await(const chunk of request){size+=chunk.length;if(size>MAX_BODY)fail('That request is too large.',413);chunks.push(chunk);}
  let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Send the request as JSON.');}
  const i=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
  // The journal names the change; the words stay in the record.
  request.arInput={operationId:i.operationId,scope:{kind:'moments',id:[i.groupId,i.ideaId,i.momentId,i.jobId].find(v=>typeof v==='string')||'moments'}};
  send(200,await writes[route](input));
 }catch(error){send(Number.isInteger(error.status)&&error.status>=400&&error.status<600?error.status:500,{error:error.status?error.message:'The moments could not be read or saved. Nothing was changed.'});if(!error.status)console.error(error);}
 return true;
}
