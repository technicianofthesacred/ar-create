// The history of who did what: adding a line never reads or rewrites the lines before it, and a cut-off line harms nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createJournal} from '../runtime/services/journal.mjs';

const at=new Date('2026-12-25T10:00:00Z'),line=n=>({operationId:'op-'+n,actor:'agent:codex',client:'cli',kind:'invented.save',status:'committed',scope:{kind:'project',id:'p'}});
function made(t,before=''){
 const dataDir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'journal-append-')));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 fs.mkdirSync(path.join(dataDir,'journal'));const file=path.join(dataDir,'journal/2026-12.jsonl');if(before)fs.writeFileSync(file,before,{mode:0o600});
 return {dataDir,file,journal:createJournal({dataDir,now:()=>at})};
}
const ids=async journal=>(await journal.read({limit:1000})).lines.map(row=>row.operationId).reverse();

test('a line is added to the same file, private, in order, and once',async t=>{
 const {file,journal,dataDir}=made(t);
 await Promise.all([1,2,3].map(n=>journal.append(line(n))));const inode=fs.statSync(file).ino;
 await journal.append(line(4));await journal.append(line(4));
 assert.equal(fs.statSync(file).ino,inode);assert.equal(fs.statSync(file).mode&0o777,0o600);
 assert.deepEqual(await ids(journal),['op-1','op-2','op-3','op-4']);
 assert.equal((await createJournal({dataDir,now:()=>at}).appendOnce(line(2))).created,false,'also after a restart');
 assert.deepEqual(fs.readdirSync(path.dirname(file)),['2026-12.jsonl']);
});

test('adding to a long history does not read it again',async t=>{
 const {file,journal}=made(t,Array.from({length:3000},(_,i)=>JSON.stringify({ts:at.toISOString(),...line('old-'+i)})).join('\n')+'\n');
 await journal.append(line(1));
 const reads=t.mock.method(fs,'readFileSync');for(let n=2;n<12;n++)await journal.append(line(n));
 assert.equal(reads.mock.calls.filter(call=>call.arguments[0]===file).length,0);reads.mock.restore();
 assert.equal((await ids(journal)).at(-1),'op-11');
});

test('a line cut short by a power cut stays apart from the next one',async t=>{
 const {file,journal}=made(t,JSON.stringify({ts:at.toISOString(),...line(1)})+'\n{"ts":"2026-12-25T09:');
 await journal.append(line(2));
 assert.deepEqual(await ids(journal),['op-1','op-2']);assert.match(fs.readFileSync(file,'utf8'),/\n\{"ts":"2026-12-25T09:\n\{/);
});

test('when the file is swapped for another while a line is added, the line is in the new one too, once',async t=>{
 const {file,journal}=made(t,JSON.stringify({ts:at.toISOString(),...line(1)})+'\n');
 const real=fs.fsyncSync;let swapped=false;
 const mock=t.mock.method(fs,'fsyncSync',fd=>{real(fd);if(swapped)return;swapped=true;fs.writeFileSync(file+'.new',JSON.stringify({ts:at.toISOString(),...line('release')})+'\n');fs.renameSync(file+'.new',file);});
 await journal.append(line(2));mock.mock.restore();
 assert.deepEqual(await ids(journal),['op-release','op-2']);
});

test('a link in place of the history file is refused',async t=>{
 const {file,journal,dataDir}=made(t),other=path.join(dataDir,'other');fs.writeFileSync(other,'');fs.symlinkSync(other,file);
 await assert.rejects(journal.append(line(1)));assert.equal(fs.readFileSync(other,'utf8'),'');
});
