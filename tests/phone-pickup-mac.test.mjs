// The phone pickup with this Mac's own half as it really is: the Library, the recording jobs and their runner files. Only
// the phone site, the key and the speech engine are invented, so nothing leaves this machine. It guards the two ways the
// pickup was found never to finish: a key store that does not answer, and a Mac restarted while it was listening.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {createKeyReader} from '../runtime/services/phone-pickup.mjs';
import {startPhoneSite,KEY} from './helpers/fake-phone-site.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';

const headers={'X-AR-Actor':'human:adrian','X-AR-Client':'ui','Content-Type':'application/json'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,what,ms=20000){for(const end=performance.now()+ms;performance.now()<end;await wait(100)){const v=await fn();if(v)return v;}throw Error('Never: '+what);}

async function mac(t,{segments=[{id:randomUUID()}],readKey=async()=>({key:KEY,source:'environment'}),...more}={}){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8')),home=path.dirname(fixture.config);
 const engine=fakeTranscriber(path.join(home,'engine'),{}),site=await startPhoneSite({segments});let server,url;
 const start=async()=>{
  server=await createServer({dataDir:config.dataDir,publicDir:path.resolve(import.meta.dirname,'../public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,transcriptionRuntime:{python:engine.python},phonePickup:{readKey,baseUrl:site.origin,watchMs:200,...more}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));url='http://127.0.0.1:'+server.address().port;
 };
 const stop=()=>new Promise(r=>{server.close(r);server.closeAllConnections?.();});
 await start();t.after(async()=>{await stop();await site.close();fs.rmSync(home,{recursive:true,force:true});});
 const read=async(route='')=>{const r=await fetch(url+'/api/phone-pickup'+route,{headers});assert.equal(r.status,200);return r.json();};
 return {site,engine,config,start,stop,read,check:async()=>(await fetch(url+'/api/phone-pickup/check',{method:'POST',headers,body:'{}'})).json()};
}

test('each kind of recording a phone makes is fetched, written out here and sent back, and stands in the local list with its first words',{timeout:60000},async t=>{
 const f=await mac(t,{segments:['audio/mp4','audio/webm;codecs=opus','audio/ogg'].map((mimeType,i)=>({id:randomUUID(),mimeType,recordedAt:`2026-11-0${i+1}T08:00:00.000Z`}))});
 assert.deepEqual((await f.read('/recordings')).recordings,[]);
 const checked=await f.check();assert.equal(checked.state,'ok');assert.equal(checked.found,3);
 await until(()=>f.site.seen.posts.length===3,'three sent back');assert.ok(f.site.seen.posts.every(p=>p.body.outcome==='improved'));
 const lists=f.site.seen.lists,{recordings}=await f.read('/recordings');
 assert.deepEqual(recordings.map(r=>r.recordedAt.slice(0,10)),['2026-11-03','2026-11-02','2026-11-01'],'newest first');
 for(const r of recordings){assert.equal(r.state,'ready');assert.match(r.first,/^The straw goes on twenty days before we pick\./);assert.ok(r.first.length<170);assert.ok(r.sourceId&&r.jobId);}
 assert.equal(f.site.seen.lists,lists,'reading the list asks the phone nothing');
});

test('a Mac restarted while it listens goes on from there: the recording is never given up, and it finishes',{timeout:60000},async t=>{
 const f=await mac(t);f.engine.say({mode:'hold',chunks:1});await f.check();
 const jobs=path.join(f.config.dataDir,'recordings/.transcription-jobs'),job=()=>{for(const root of [jobs,...fs.readdirSync(f.config.dataDir).map(n=>path.join(f.config.dataDir,n,'.transcription-jobs'))])try{for(const n of fs.readdirSync(root).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n))){const file=path.join(root,n),v=JSON.parse(fs.readFileSync(file,'utf8'));if(v.state==='running'&&v.pid)return {file,v};}}catch{/* another folder */}return null;};
 const {v}=await until(job,'the runner is listening');assert.equal((await f.read('/recordings')).recordings[0].state,'transcribing');
 await f.stop();process.kill(v.pid,'SIGKILL');await wait(300);
 f.engine.say({mode:'done'});await f.start();const again=await f.check();assert.equal(again.skipped,0);assert.equal(again.transcribing,1);
 await until(()=>f.site.seen.posts.length===1,'sent back after the restart');assert.equal(f.site.seen.posts[0].body.outcome,'improved','never told to stop offering it');
 assert.equal((await f.read('/recordings')).recordings[0].state,'ready');
});

test('a key store that never answers holds nothing up: the state says so, and a check says nothing was asked',{timeout:30000},async t=>{
 let asked=0;const readKey=createKeyReader({env:{},waitMs:600,run:()=>{asked++;return new Promise(()=>{});}}),f=await mac(t,{readKey,statusWaitMs:150}),began=performance.now();
 const status=await f.read();assert.ok(performance.now()-began<2500);assert.equal(status.state,'key-slow');assert.match(status.message,/has not answered yet/);assert.doesNotMatch(status.message,/Needs a pickup key/,'not the same as having none');
 const checked=await f.check();assert.equal(checked.state,'key-slow');assert.match(checked.message,/Nothing was asked of the phone/);assert.equal(f.site.seen.lists,0);assert.equal(asked,1,'one read, shared by everyone who waits');
});

test('the default key lookup deadline reports no answer after exactly 15 seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const readKey = createKeyReader({ env: {}, run: () => new Promise(() => {}) });
  let outcome;
  readKey().then(result => { outcome = result; });

  t.mock.timers.tick(14_999);
  await new Promise(setImmediate);
  assert.equal(outcome, undefined);

  t.mock.timers.tick(1);
  await new Promise(setImmediate);
  assert.deepEqual(outcome, { key: null, source: null, slow: true });
});

test('the real key program is stopped when it hangs, and no key is told apart from no answer',{timeout:40000},async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ar-key-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 assert.deepEqual(await createKeyReader({env:{},run:async()=>''})(),{key:null,source:null});
 assert.deepEqual(await createKeyReader({env:{},run:async()=>{throw Error('no');}})(),{key:null,source:null});
 const program=path.join(dir,'stuck'),said=path.join(dir,'pid'),before=process.env.INFISICAL_BIN;fs.writeFileSync(program,`#!/bin/sh\ntrap "" TERM\necho $$ > "${said}"\nwhile :; do sleep 1; done\n`,{mode:0o755});
 process.env.INFISICAL_BIN=program;t.after(()=>{if(before===undefined)delete process.env.INFISICAL_BIN;else process.env.INFISICAL_BIN=before;});
 assert.deepEqual(await createKeyReader({env:{}})(),{key:null,source:null,slow:true});
 const pid=Number(fs.readFileSync(said,'utf8'));await until(()=>{try{process.kill(pid,0);return false;}catch{return true;}},'the hung program is gone',5000);
});
