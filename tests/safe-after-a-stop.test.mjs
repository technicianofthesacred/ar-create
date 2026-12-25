// What a sudden stop, a damaged file or a bad connection may never do: shut a piece, lose a recording or stop the app.
// Every word, file and folder here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createStudyDraftCopies} from '../runtime/services/study-draft-copies.mjs';
import {createLibrary} from '../runtime/services/library.mjs';
import {createServer} from '../runtime/server.mjs';
import {durableReplace,keepEarlier} from '../runtime/services/files.mjs';

const folder=(t,name)=>{const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),name)));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
const originals={catalog:()=>({drafts:[]}),readDraft:()=>null};
const OURS='machine: this-mac\nsince: 2026-12-25T00:00:00.000Z\ndoing: AR Create explicit project action\n';

async function piece(t){
 const dataDir=folder(t,'stopped-save-'),parentStudyId='invented-piece';
 const open=options=>createStudyDraftCopies({dataDir,originals,...options});
 const made=await open().createCollection({parentStudyId,title:'Invented piece',operationId:randomUUID()}),bindingId=made.binding.id;
 const copy=path.join(dataDir,'study-draft-copies/copies',bindingId);
 return {dataDir,open,id:{bindingId,parentStudyId},lock:path.join(copy,'metadata/ar-project-folder-bindings/adapter.lock'),run:path.join(copy,'workflow/Workflow/_mag-running.md')};
}
async function words(service,id,raw){const now=await service.read(id);return service.save({...id,expected:now.expected,operationId:randomUUID(),operations:[{kind:'insert',id:randomUUID(),beforeId:null,raw}]});}

test('busy marks left by a stopped run are cleared at the start and the piece opens again',async t=>{
 const p=await piece(t),before=await p.open().read(p.id);
 fs.writeFileSync(p.lock,'');fs.writeFileSync(p.run,OURS);
 await assert.rejects(p.open().read(p.id),e=>e.status===409,'this is how it stayed shut');
 const again=p.open(),settled=again.settleAfterStop();
 assert.deepEqual(settled[0].cleared,['adapter.lock','_mag-running.md']);assert.equal(settled[0].bindingId,p.id.bindingId);
 assert.equal((await again.read(p.id)).raw,before.raw);
 assert.deepEqual(again.settleAfterStop(),[],'nothing left to do the second time');
});

test('a save cut off half way is finished at the start, word for word',async t=>{
 for(const when of ['beforeCommit','afterCommit']){
  const p=await piece(t),cut=p.open({[when]:()=>{throw Error('Invented power cut');}});
  await assert.rejects(words(cut,p.id,'Invented words about clay.'));fs.writeFileSync(p.lock,'');fs.writeFileSync(p.run,OURS);
  const next=p.open(),[settled]=next.settleAfterStop();
  assert.equal(settled.finished.length,1,when);assert.deepEqual(settled.left,[]);
  assert.match((await next.read(p.id)).raw,/Invented words about clay\./);
  await words(next,p.id,'And a second line.');assert.match((await next.read(p.id)).raw,/clay\.[^]*And a second line|And a second line[^]*clay\./);
 }
});

test('a cut-off save whose file changed since is left alone: the newer words stay',async t=>{
 const p=await piece(t),cut=p.open({beforeCommit:()=>{throw Error('Invented power cut');}});
 await assert.rejects(words(cut,p.id,'Older words.'));
 const copy=path.dirname(path.dirname(p.run)),file=fs.readdirSync(copy,{recursive:true}).map(n=>path.join(copy,n)).find(n=>n.endsWith('.md')&&!n.includes('_mag')&&fs.statSync(n).isFile());
 fs.appendFileSync(file,'\nNewer words by hand.\n');
 const [settled]=p.open().settleAfterStop();
 assert.equal(settled.finished.length,0);assert.equal(settled.left.length,1);assert.match(fs.readFileSync(file,'utf8'),/Newer words by hand/);
});

test("a Magazine run's own mark is never taken away",async t=>{
 const p=await piece(t),theirs='machine: this-mac\ndoing: a Magazine session\n';fs.writeFileSync(p.run,theirs);
 p.open().settleAfterStop();assert.equal(fs.readFileSync(p.run,'utf8'),theirs);
});

test('one copy that cannot be read does not stop the others or the start',async t=>{
 const p=await piece(t),second=await p.open().createCollection({parentStudyId:'invented-two',title:'Second',operationId:randomUUID()});
 const area=path.join(p.dataDir,'study-draft-copies/copies',second.binding.id,'metadata/ar-project-folder-bindings');
 fs.writeFileSync(path.join(area,second.binding.id+'.json'),'{broken');fs.writeFileSync(p.lock,'');
 const settled=p.open().settleAfterStop();
 assert.ok(settled.find(s=>s.bindingId===second.binding.id).error);assert.equal((await p.open().read(p.id)).binding.id,p.id.bindingId);
});

test('files the Library cannot read any more: the copy from the last save is used and the damaged one is kept',async t=>{
 const dataDir=folder(t,'spare-index-'),library=createLibrary({dataDir});
 await library.import({rootId:'library',folder:'',files:[{name:'Invented notes.md',content:'Invented words about a bowl.'}],urls:[]});
 const index=path.join(dataDir,'library-index.json'),good=fs.readFileSync(index,'utf8');
 for(const damaged of ['',good.slice(0,good.length>>1)]){
  fs.writeFileSync(index,damaged);
  const names=(await createLibrary({dataDir}).tree()).sources.map(s=>s.rel_path);
  assert.ok(names.some(n=>n.endsWith('Invented notes.md')));
  assert.ok(fs.readdirSync(dataDir).filter(n=>n.startsWith('library-index.damaged-')).some(n=>fs.readFileSync(path.join(dataDir,n),'utf8')===damaged));
 }
 fs.writeFileSync(index,'{broken');fs.writeFileSync(path.join(dataDir,'library-index.backup.json'),'');
 assert.throws(()=>createLibrary({dataDir}));assert.equal(fs.readFileSync(index,'utf8'),'{broken','with nothing to go back to, the file is left as it is');
});

test('showing a photograph reads that file and not every folder; a changed file is still noticed',async t=>{
 const dataDir=folder(t,'one-photo-'),library=createLibrary({dataDir});
 const files=Array.from({length:6},(_,i)=>({name:`photo ${i}.png`,base64:Buffer.from([137,80,78,71,13,10,26,10,i]).toString('base64')}));
 const {receipts}=await library.import({rootId:'library',folder:'',files,urls:[]}),source=receipts[0].source;
 const first=await library.blob(source.id);
 const scan=t.mock.method(fs,'readdirSync');
 assert.equal((await library.blob(source.id)).source.hash,first.source.hash);assert.equal(scan.mock.callCount(),0);
 scan.mock.restore();
 fs.appendFileSync(first.file,'more');
 assert.notEqual((await library.blob(source.id)).source.hash,first.source.hash);
});

test('a small record is replaced whole, and its earlier versions stay, newest forty',t=>{
 const dir=folder(t,'earlier-'),file=path.join(dir,'board.json');
 assert.equal(keepEarlier(file),null,'nothing to keep yet');
 for(let i=0;i<45;i++){keepEarlier(file,{now:()=>1000});durableReplace(file,JSON.stringify({i}));}
 const kept=fs.readdirSync(path.join(dir,'history/board')).sort().map(n=>JSON.parse(fs.readFileSync(path.join(dir,'history/board',n),'utf8')).i);
 assert.deepEqual(kept,Array.from({length:40},(_,i)=>i+4));
 assert.deepEqual(fs.readdirSync(dir).sort(),['board.json','history'],'no spare files are left behind');
});

test('the app settles a stopped save before it answers, shows saved pages on their own, and keeps the whole record his',async t=>{
 const dataDir=folder(t,'settled-start-'),publicDir=path.resolve('public');
 const vaultRoot=folder(t,'invented-vault-'),filesRoot=folder(t,'invented-files-');
 const start=async()=>{const server=await createServer({dataDir,publicDir,sharedArticles:true,researchEnabled:false,studyOriginalRoots:{vaultRoot,filesRoot,catalog:{projects:{},drafts:{}}}});await new Promise(r=>server.listen(0,'127.0.0.1',r));return {server,base:'http://127.0.0.1:'+server.address().port,stop:()=>new Promise(r=>{server.closeAllConnections?.();server.close(r);})};};
 let app=await start();t.after(()=>app.stop());
 const send=(route,body,{method='POST',actor='human:adrian'}={})=>fetch(app.base+route,{method,headers:{'Content-Type':'application/json','X-AR-Actor':actor,'X-AR-Client':'http'},body:JSON.stringify(body)});
 const made=await (await send('/api/study-draft/create-collection',{parentStudyId:'invented-piece',title:'Invented piece',operationId:randomUUID()})).json();
 const id=made.binding.id,read=()=>fetch(app.base+`/api/study-draft/read?bindingId=${id}&parentStudyId=invented-piece`);
 assert.equal((await read()).status,200);await app.stop();
 const area=path.join(dataDir,'study-draft-copies/copies',id);
 fs.writeFileSync(path.join(area,'metadata/ar-project-folder-bindings/adapter.lock'),'');fs.writeFileSync(path.join(area,'workflow/Workflow/_mag-running.md'),OURS);
 app=await start();assert.equal((await read()).status,200);

 const files=[['page.html','<p>Invented</p>'],['drawing.svg','<svg xmlns="http://www.w3.org/2000/svg"/>'],['code.js','1'],['photo.png','not really a photo']].map(([name,text])=>({name,base64:Buffer.from(text).toString('base64')}));
 const {receipts}=await (await send('/api/sources/import',{rootId:'library',folder:'',files,urls:[]})).json();
 const shown=await Promise.all(receipts.map(r=>fetch(app.base+'/api/sources/blob?id='+encodeURIComponent(r.source.id))));
 for(const answer of shown.slice(0,3))assert.match(answer.headers.get('content-security-policy'),/^sandbox; default-src 'none'/);
 assert.match(shown[2].headers.get('content-type'),/^text\/plain/);
 assert.doesNotMatch(shown[3].headers.get('content-security-policy')||'',/sandbox/);assert.equal(shown[3].headers.get('content-type'),'image/png');

 const state=await (await fetch(app.base+'/api/state')).json();
 assert.equal((await send('/api/state',state,{method:'PUT',actor:'agent:codex'})).status,403);
 assert.notEqual((await send('/api/state',state,{method:'PUT'})).status,403);
});
