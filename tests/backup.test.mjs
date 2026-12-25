// The second copy of the home's saved work: it holds every byte, keeps unchanged files once, never writes
// into the home, never restores over anything, and the app starts from what it restores.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,symlink,lstat,appendFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {save,verify,restore,listSnapshots} from '../scripts/backup.mjs';
import {createStore} from '../runtime/store.mjs';

const run=promisify(execFile),script=fileURLToPath(new URL('../scripts/backup.mjs',import.meta.url));
async function place(t){
 const root=await mkdtemp(path.join(os.tmpdir(),'ar-backup-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const home=path.join(root,'home'),to=path.join(root,'second copy');
 await mkdir(path.join(home,'data','recordings','models'),{recursive:true});
 await mkdir(path.join(home,'data','articles'),{recursive:true});
 await writeFile(path.join(home,'data','state.json'),'{"words":"first"}');
 await writeFile(path.join(home,'data','articles','story.md'),'An invented story.\n');
 await writeFile(path.join(home,'data','recordings','talk.m4a'),Buffer.alloc(70000,7));
 await writeFile(path.join(home,'data','recordings','models','large.bin'),Buffer.alloc(5000,1));
 await writeFile(path.join(home,'RELEASE.json'),JSON.stringify({commit:'abc',tag:'v-test'}));
 return {root,home,to};
}
async function tree(dir,relative=''){
 const out={};
 for(const entry of await readdir(path.join(dir,relative),{withFileTypes:true})){
  const rel=relative?relative+'/'+entry.name:entry.name;
  if(entry.isDirectory())Object.assign(out,await tree(dir,rel));else out[rel]=(await readFile(path.join(dir,rel))).toString('base64');
 }
 return out;
}
const at=n=>new Date(Date.UTC(2026,11,16,6,0,n));

test('a copy holds every byte, leaves out what can be rebuilt, and restores into a new folder',async t=>{
 const {root,home,to}=await place(t),before=await tree(home);
 const saved=await save({home,to,now:at(1)});
 assert.equal(saved.counts.files,3);
 assert.deepEqual(saved.left.map(l=>l.path),['recordings/models']);
 assert.equal(saved.release.tag,'v-test');
 assert.deepEqual(await tree(home),before,'saving changes nothing in the home');
 assert.deepEqual((await verify({to})).bad,[]);
 const into=path.join(root,'restored');
 const back=await restore({to,into});
 assert.equal(back.files,4);
 const restored=await tree(into);
 for(const [rel,bytes] of Object.entries(before))if(!rel.includes('models/'))assert.equal(restored[rel],bytes,rel);
 assert.ok(!Object.keys(restored).some(rel=>rel.includes('models/')));
 assert.equal((await lstat(path.join(into,'data','state.json'))).nlink,1,'restored files have one link, as the app requires');
});

test('an unchanged recording is stored once, and a changed file gets a new copy while the old one stays restorable',async t=>{
 const {root,home,to}=await place(t);
 const first=await save({home,to,now:at(1)});
 await writeFile(path.join(home,'data','state.json'),'{"words":"second, and longer"}');
 const second=await save({home,to,now:at(2)});
 assert.equal(second.counts.newFiles,1,'only the changed file is copied again');
 const old=path.join(root,'old'),fresh=path.join(root,'fresh');
 await restore({to,into:old,snapshot:first.name});await restore({to,into:fresh});
 assert.equal(await readFile(path.join(old,'data','state.json'),'utf8'),'{"words":"first"}');
 assert.equal(await readFile(path.join(fresh,'data','state.json'),'utf8'),'{"words":"second, and longer"}');
});

test('older copies beyond the number kept are removed, with only the bytes nothing else needs',async t=>{
 const {home,to}=await place(t);
 await save({home,to,now:at(1)});
 await writeFile(path.join(home,'data','state.json'),'{"words":"two"}');await save({home,to,now:at(2),keepCount:2});
 await writeFile(path.join(home,'data','state.json'),'{"words":"three"}');const last=await save({home,to,now:at(3),keepCount:2});
 assert.equal(last.dropped.length,1);assert.equal(last.removedObjects,1);
 const all=await listSnapshots(to);assert.equal(all.length,2);
 for(const {name} of all)assert.deepEqual((await verify({to,snapshot:name})).bad,[]);
});

test('restore refuses a folder that already holds something, and verify names a damaged file',async t=>{
 const {root,home,to}=await place(t);
 await save({home,to,now:at(1)});
 await assert.rejects(restore({to,into:path.join(home,'data')}),/only fills a new, empty folder/);
 assert.equal(await readFile(path.join(home,'data','state.json'),'utf8'),'{"words":"first"}');
 const objects=path.join(to,'objects');
 for(const shard of await readdir(objects))for(const name of await readdir(path.join(objects,shard))){const file=path.join(objects,shard,name);if((await lstat(file)).size===70000)await appendFile(file,'x');}
 assert.deepEqual((await verify({to})).bad,['data/recordings/talk.m4a']);
 await assert.rejects(restore({to,into:path.join(root,'again')}),/damaged/);
});

test('the copy cannot be placed inside the data, and links are reported, never followed',async t=>{
 const {root,home,to}=await place(t);
 await assert.rejects(save({home,to:path.join(home,'data','copies')}),/cannot live inside the data/);
 await writeFile(path.join(root,'outside.txt'),'not his');
 await symlink(path.join(root,'outside.txt'),path.join(home,'data','link.txt'));
 const saved=await save({home,to,now:at(1)});
 assert.ok(saved.left.some(l=>l.path==='link.txt'&&l.why==='a link'));
 const into=path.join(root,'restored');await restore({to,into});
 assert.ok(!(await readdir(path.join(into,'data'))).includes('link.txt'));
});

test('the app starts from a restored copy with the same saved work',async t=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'ar-backup-app-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const home=path.join(root,'home'),to=path.join(root,'copy'),into=path.join(root,'restored');
 await mkdir(path.join(home,'data'),{recursive:true});
 const store=await createStore({dataDir:path.join(home,'data'),sharedArticles:true});
 const original=await store.read();
 await save({home,to,now:at(1)}); // taken while the app is running
 await store.close();
 await restore({to,into});
 const again=await createStore({dataDir:path.join(into,'data'),sharedArticles:true});
 try{assert.deepEqual(await again.read(),original);}finally{await again.close();}
});

test('the command line saves, lists, verifies and restores',async t=>{
 const {root,home,to}=await place(t);
 const saved=await run(process.execPath,[script,'save','--home',home,'--to',to]);
 assert.match(saved.stdout,/Saved copy .*3 files/);
 assert.match((await run(process.execPath,[script,'list','--to',to])).stdout,/3 files.*release v-test/);
 assert.match((await run(process.execPath,[script,'verify','--to',to])).stdout,/is whole/);
 assert.match((await run(process.execPath,[script,'restore','--to',to,'--into',path.join(root,'out')])).stdout,/Nothing in the app's home was touched/);
 await assert.rejects(run(process.execPath,[script,'restore','--to',to,'--into',path.join(root,'out')]),/only fills a new, empty folder/);
});

test("a copy carries the home's settings, and leaves out the proof that is private to this Mac",async t=>{
 const {root,home,to}=await place(t);await mkdir(path.join(home,'config'));
 await writeFile(path.join(home,'config','local.json'),'{"port":8841}');await writeFile(path.join(home,'config','local-owned-relocation.json'),'{"private":true}');
 await save({home,to,now:at(1)});assert.deepEqual((await verify({to})).bad,[]);
 const into=path.join(root,'restored');await restore({to,into});
 assert.equal(await readFile(path.join(into,'config','local.json'),'utf8'),'{"port":8841}');
 assert.deepEqual(await readdir(path.join(into,'config')),['local.json']);
});
