// After a crash or a power cut the owner record stays behind. Its process number may by then belong to any other
// program, and the app must still start. A record whose owner is truly still running keeps the refusal.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import {createStore} from '../runtime/store.mjs';
import {processStart} from '../runtime/article-persistence.mjs';

const schema='ar-create.article-owner.v1';
async function home(t){const dir=await mkdtemp(path.join(os.tmpdir(),'ar-owner-'));t.after(()=>rm(dir,{recursive:true,force:true}));return dir;}
async function other(t){
 const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
 t.after(()=>child.kill());
 await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
 return child.pid;
}
const leave=(dir,record)=>writeFile(path.join(dir,'article-owner.json'),JSON.stringify(record),{mode:0o600});

test('a leftover record whose process number now belongs to another program does not block starting',async t=>{
 const dir=await home(t),pid=await other(t);
 await leave(dir,{schema,pid,id:'11111111-1111-4111-8111-111111111111',startedAt:Date.now()-3*24*60*60*1000});
 const store=await createStore({dataDir:dir,sharedArticles:true});
 try{
  const record=JSON.parse(await readFile(path.join(dir,'article-owner.json'),'utf8'));
  assert.equal(record.pid,process.pid);
  assert.ok(Number.isFinite(record.startedAt),'the new record carries its own start time');
 }finally{await store.close();}
});

test('a record whose owner is still running keeps the refusal',async t=>{
 const dir=await home(t),pid=await other(t),startedAt=await processStart(pid);
 assert.ok(Number.isFinite(startedAt),'ps reports when the other program started');
 await leave(dir,{schema,pid,id:'22222222-2222-4222-8222-222222222222',startedAt});
 await assert.rejects(createStore({dataDir:dir,sharedArticles:true}),/already have a cooperating store owner/);
});

test('an older record with no start time keeps the refusal while its number is in use',async t=>{
 const dir=await home(t),pid=await other(t);
 await leave(dir,{schema,pid,id:'33333333-3333-4333-8333-333333333333'});
 await assert.rejects(createStore({dataDir:dir,sharedArticles:true}),/already have a cooperating store owner/);
});

test('a record whose process is gone is replaced, as before',async t=>{
 const dir=await home(t);
 await leave(dir,{schema,pid:2147483646,id:'44444444-4444-4444-8444-444444444444',startedAt:1});
 const store=await createStore({dataDir:dir,sharedArticles:true});
 try{assert.equal(JSON.parse(await readFile(path.join(dir,'article-owner.json'),'utf8')).pid,process.pid);}
 finally{await store.close();}
});
