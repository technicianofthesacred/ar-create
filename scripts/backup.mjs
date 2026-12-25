#!/usr/bin/env node
// A second copy of the home's saved work, and a way back from it.
//
//   node scripts/backup.mjs save    --home <home> --to <folder> [--disk <disk>] [--keep 30] [--full]
//   node scripts/backup.mjs measure --home <home> [--to <folder>] [--disk <disk>]     (how big; copies nothing)
//   node scripts/backup.mjs schedule --home <home> --to <folder> --disk <disk> [--at 13:00]     (prints; switches nothing on)
//   node scripts/backup.mjs list    --to <folder>
//   node scripts/backup.mjs verify  --to <folder> [--snapshot <name>]
//   node scripts/backup.mjs restore --to <folder> --into <new empty folder> [--snapshot <name>]
//
// What it copies: everything under <home>/data except what can be downloaded or rebuilt
// (recordings/models, recordings/cache) and the marker of the running app, plus RELEASE.json so a copy names the release that wrote it,
// plus the home's settings file, so a restored home knows its folders. The private relocation proof beside it is not copied.
//
// How it keeps them: each file's bytes are stored once under <folder>/objects/<first two>/<sha256>, and each
// run writes one list, <folder>/snapshots/<time>.json, of every path and the hash of its bytes. A recording
// that has not changed is therefore stored once however many copies are taken. No hard links are made
// anywhere: the app refuses a data file with more than one link.
//
// What it never does: it never writes inside <home>, never follows a link out of it, and restore never
// writes over anything; it fills a new, empty folder, checks every byte, and leaves moving it into place
// to a person. Saving while the app is running is safe: the app replaces its files whole, and a file that
// changes while it is being copied is copied again.
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {mkdir,readdir,lstat,statfs,readFile,writeFile,copyFile,rename,rm,open,realpath} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const SNAPSHOT_SCHEMA='ar-create.backup-snapshot.v1';
// article-owner.json marks the running app, not saved work; a copy that carried it could refuse to start.
export const DEFAULT_SKIP=['recordings/models','recordings/cache','article-owner.json'];
export const SETTINGS=['config/local.json'];
export const SCHEDULE_LABEL='com.i64os.ar-create.backup';
const RETRIES=3;

const fail=message=>{throw new Error(message);};
export function hashFile(file){
 return new Promise((resolve,reject)=>{const hash=createHash('sha256');createReadStream(file).on('error',reject).on('data',chunk=>hash.update(chunk)).on('end',()=>resolve(hash.digest('hex')));});
}
const objectPath=(to,hash)=>path.join(to,'objects',hash.slice(0,2),hash);
const snapshotsDir=to=>path.join(to,'snapshots');
async function exists(file){try{return await lstat(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
async function syncFile(file){const handle=await open(file,'r');try{await handle.sync();}finally{await handle.close();}}
async function syncDir(dir){try{await syncFile(dir);}catch(error){if(!['EISDIR','EPERM','EINVAL'].includes(error.code))throw error;}}
const inside=(parent,child)=>{const relative=path.relative(parent,child);return relative===''||(!relative.startsWith('..')&&!path.isAbsolute(relative));};

/** Every ordinary file under root, as paths with forward slashes. Links and other kinds are reported, not followed. */
async function walk(root,skip){
 const files=[],left=[];
 async function visit(dir,relative){
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name<b.name?-1:1)){
   const rel=relative?relative+'/'+entry.name:entry.name,full=path.join(dir,entry.name);
   if(skip.some(s=>rel===s||rel.startsWith(s+'/'))){left.push({path:rel,why:'not saved work'});continue;}
   if(entry.isDirectory())await visit(full,rel);
   else if(entry.isFile())files.push(rel);
   else left.push({path:rel,why:entry.isSymbolicLink()?'a link':'not an ordinary file'});
  }
 }
 await visit(root,'');
 return {files,left};
}

async function store(to,source,expected){
 const target=objectPath(to,expected.hash),have=await exists(target);
 if(have&&have.size===expected.size)return false;
 await mkdir(path.dirname(target),{recursive:true,mode:0o700});
 const temp=target+'.'+process.pid+'.part';
 try{
  await copyFile(source,temp);
  if(await hashFile(temp)!==expected.hash)return null; // the file changed while it was being copied
  await syncFile(temp);await rename(temp,target);await syncDir(path.dirname(target));
 }finally{await rm(temp,{force:true});}
 return true;
}

/** Read one file's identity, and place its bytes in the store. Tries again when the file changes underneath. */
async function keep(to,source,previous,full){
 for(let attempt=0;attempt<RETRIES;attempt++){
  let before;try{before=await lstat(source);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  if(!before.isFile())return null;
  const reuse=!full&&previous&&previous.size===before.size&&previous.mtimeMs===before.mtimeMs&&(await exists(objectPath(to,previous.hash)))?.size===before.size;
  let hash;try{hash=reuse?previous.hash:await hashFile(source);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  const entry={size:before.size,mtimeMs:before.mtimeMs,hash};
  let stored;try{stored=reuse?false:await store(to,source,entry);}catch(error){if(error.code==='ENOENT')return null;throw error;}
  if(stored===null)continue;
  const after=await exists(source);
  if(after&&after.size===before.size&&after.mtimeMs===before.mtimeMs)return {entry,stored};
 }
 fail('A file kept changing while it was being copied: '+source);
}

export async function listSnapshots(to){
 let names;try{names=await readdir(snapshotsDir(to));}catch(error){if(error.code==='ENOENT')return [];throw error;}
 const out=[];
 for(const name of names.filter(n=>n.endsWith('.json')).sort()){
  try{const snapshot=JSON.parse(await readFile(path.join(snapshotsDir(to),name),'utf8'));if(snapshot.schema===SNAPSHOT_SCHEMA&&snapshot.complete===true)out.push({name:name.slice(0,-5),snapshot});}catch{/* an unreadable list is not a copy */}
 }
 return out;
}

async function readSnapshot(to,name){
 const all=await listSnapshots(to);if(!all.length)fail('No complete copy was found in '+to);
 const found=name?all.find(s=>s.name===name):all.at(-1);
 return found||fail('No copy named '+name+'. Run list to see the names.');
}

/** A copy meant for an outside disk stops when that disk is not connected, instead of filling a folder of the same name on this Mac. */
export async function diskReady(disk,to){
 disk=path.resolve(disk);
 if(!inside(disk,path.resolve(to)))fail('The copy folder is not on the disk named with --disk: '+disk);
 const here=await exists(disk),above=await exists(path.dirname(disk));
 if(!here?.isDirectory()||here.dev===above?.dev)fail('The disk is not connected: '+disk+'. No copy was made.');
}
const freeBytes=async folder=>{const s=await statfs(folder);return Number(s.bavail)*Number(s.bsize);};

/** How big a copy would be, from names and sizes alone: no saved file is opened and nothing is written. */
export async function measure({home,skip=DEFAULT_SKIP}){
 if(!home)fail('measure needs --home.');
 const data=path.join(await realpath(path.resolve(home)),'data');
 if(!(await exists(data))?.isDirectory())fail('There is no data folder in '+home);
 const {files}=await walk(data,skip);let bytes=0;
 for(const rel of files)bytes+=(await exists(path.join(data,...rel.split('/'))))?.size||0;
 return {files:files.length,bytes};
}

const xml=v=>String(v).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
/** The daily schedule as macOS reads it. It is returned as text; putting it in place is a person's step. */
export function schedule({home,to,disk,at='13:00',node=process.execPath,log=path.join(os.homedir(),'Library/Logs/ar-create-backup.log')}){
 if(!home||!to||!disk)fail('schedule needs --home, --to and --disk.');
 const time=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(at);if(!time)fail('--at must be a time such as 13:00.');
 home=path.resolve(home);
 const args=[node,path.join(home,'service/scripts/backup.mjs'),'save','--home',home,'--to',path.resolve(to),'--disk',path.resolve(disk)];
 return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>${SCHEDULE_LABEL}</string>
 <key>ProgramArguments</key><array>
${args.map(a=>'  <string>'+xml(a)+'</string>').join('\n')}
 </array>
 <key>StartCalendarInterval</key><dict><key>Hour</key><integer>${Number(time[1])}</integer><key>Minute</key><integer>${Number(time[2])}</integer></dict>
 <key>ProcessType</key><string>Background</string>
 <key>LowPriorityIO</key><true/>
 <key>StandardOutPath</key><string>${xml(log)}</string>
 <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>
`;
}

/** Remove stored bytes that no kept list names any more. */
async function sweep(to,kept){
 const wanted=new Set();for(const {snapshot} of kept)for(const file of Object.values(snapshot.files))wanted.add(file.hash);
 let removed=0;
 for(const shard of await readdir(path.join(to,'objects')).catch(()=>[])){
  const dir=path.join(to,'objects',shard);if(!(await lstat(dir)).isDirectory())continue;
  for(const name of await readdir(dir))if(/^[a-f0-9]{64}$/.test(name)&&!wanted.has(name)){await rm(path.join(dir,name));removed++;}
 }
 return removed;
}

export async function save({home,to,disk,free=freeBytes,keepCount=30,full=false,skip=DEFAULT_SKIP,now=new Date()}){
 if(!home||!to)fail('save needs --home and --to.');
 home=await realpath(path.resolve(home));const data=path.join(home,'data');
 if(!(await exists(data))?.isDirectory())fail('There is no data folder in '+home);
 to=path.resolve(to);
 if(disk)await diskReady(disk,to);
 await mkdir(to,{recursive:true,mode:0o700});to=await realpath(to);
 if(inside(data,to))fail('The copy cannot live inside the data it copies. Choose a folder outside '+data);
 if(!Number.isSafeInteger(keepCount)||keepCount<1)fail('--keep must be a whole number, 1 or more.');
 await mkdir(snapshotsDir(to),{recursive:true,mode:0o700});await mkdir(path.join(to,'objects'),{recursive:true,mode:0o700});
 const earlier=await listSnapshots(to),previous=earlier.at(-1)?.snapshot.files||{};
 const {files,left}=await walk(data,skip);
 let needed=0;
 for(const rel of files){
  const stat=await exists(path.join(data,...rel.split('/'))),old=previous['data/'+rel];
  if(stat&&!(old&&old.size===stat.size&&old.mtimeMs===stat.mtimeMs))needed+=stat.size;
 }
 const room=await free(to);
 if(needed>room)fail(`There is not enough room for this copy: up to ${size(needed)} is needed and ${size(room)} is free. No copy was made.`);
 const out={},counts={files:0,bytes:0,newFiles:0,newBytes:0,gone:0};
 for(const rel of files){
  const result=await keep(to,path.join(data,...rel.split('/')),previous['data/'+rel],full);
  if(!result){counts.gone++;continue;} // removed while the copy ran
  out['data/'+rel]=result.entry;counts.files++;counts.bytes+=result.entry.size;
  if(result.stored){counts.newFiles++;counts.newBytes+=result.entry.size;}
 }
 for(const rel of SETTINGS){
  const source=path.join(home,...rel.split('/'));if(!(await exists(source))?.isFile())continue;
  const result=await keep(to,source,previous[rel],full);if(result)out[rel]=result.entry;
 }
 let release=null;
 const releaseFile=path.join(home,'RELEASE.json');
 if((await exists(releaseFile))?.isFile()){
  const result=await keep(to,releaseFile,previous['RELEASE.json'],full);
  if(result){out['RELEASE.json']=result.entry;try{const parsed=JSON.parse(await readFile(releaseFile,'utf8'));release={commit:parsed.commit??null,tag:parsed.tag??null};}catch{release=null;}}
 }
 const sameDisk=(await lstat(to)).dev===(await lstat(data)).dev;
 let name=now.toISOString().replace(/[:.]/g,'-');
 while(await exists(path.join(snapshotsDir(to),name+'.json')))name+='-1';
 const snapshot={schema:SNAPSHOT_SCHEMA,complete:true,takenAt:now.toISOString(),release,sameDisk,skipped:skip,left,counts,files:out};
 const file=path.join(snapshotsDir(to),name+'.json'),temp=file+'.part';
 await writeFile(temp,JSON.stringify(snapshot,null,1),{mode:0o600});await syncFile(temp);await rename(temp,file);await syncDir(snapshotsDir(to));
 const all=await listSnapshots(to),drop=all.slice(0,Math.max(0,all.length-keepCount));
 for(const old of drop)await rm(path.join(snapshotsDir(to),old.name+'.json'));
 const removedObjects=drop.length?await sweep(to,all.slice(drop.length)):0;
 return {name,to,counts,left,sameDisk,dropped:drop.map(d=>d.name),removedObjects,release};
}

export async function verify({to,snapshot:name}){
 if(!to)fail('verify needs --to.');to=path.resolve(to);
 const {name:found,snapshot}=await readSnapshot(to,name);
 const bad=[];let bytes=0;
 for(const [rel,file] of Object.entries(snapshot.files)){
  const target=objectPath(to,file.hash),stat=await exists(target);
  if(!stat||stat.size!==file.size||await hashFile(target)!==file.hash)bad.push(rel);else bytes+=file.size;
 }
 return {name:found,files:Object.keys(snapshot.files).length,bytes,bad};
}

export async function restore({to,into,snapshot:name}){
 if(!to||!into)fail('restore needs --to and --into.');to=path.resolve(to);into=path.resolve(into);
 const {name:found,snapshot}=await readSnapshot(to,name);
 const there=await exists(into);
 if(there&&(!there.isDirectory()||(await readdir(into)).length))fail('Restore only fills a new, empty folder, so nothing is ever written over. '+into+' is not empty.');
 await mkdir(into,{recursive:true,mode:0o700});
 let bytes=0;
 for(const [rel,file] of Object.entries(snapshot.files)){
  const parts=rel.split('/');if(parts.some(p=>!p||p==='.'||p==='..'))fail('The list names a path that is not safe to write: '+rel);
  const target=path.join(into,...parts);if(!inside(into,target))fail('The list names a path outside the folder: '+rel);
  await mkdir(path.dirname(target),{recursive:true,mode:0o700});
  await copyFile(objectPath(to,file.hash),target);
  if(await hashFile(target)!==file.hash)fail('A restored file does not match its saved bytes: '+rel+'. The copy in '+to+' is damaged; try an earlier one.');
  await syncFile(target);bytes+=file.size;
 }
 return {name:found,into,files:Object.keys(snapshot.files).length,bytes,release:snapshot.release,takenAt:snapshot.takenAt};
}

const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';
function options(argv){
 const out={};
 for(let i=0;i<argv.length;i++){
  const arg=argv[i];if(!arg.startsWith('--'))fail('Unexpected word: '+arg);
  const key=arg.slice(2);if(key==='full'){out.full=true;continue;}
  if(!['home','to','into','snapshot','keep','disk','at'].includes(key))fail('Unknown option: '+arg);
  const value=argv[++i];if(value===undefined||value.startsWith('--'))fail(arg+' needs a value.');out[key]=value;
 }
 return out;
}

async function main(argv){
 const [command,...rest]=argv,o=options(rest);
 if(command==='save'){
  const r=await save({home:o.home,to:o.to,disk:o.disk,full:!!o.full,keepCount:o.keep===undefined?30:Number(o.keep)});
  console.log(`Saved copy ${r.name}: ${r.counts.files} files, ${size(r.counts.bytes)} (${r.counts.newFiles} new or changed, ${size(r.counts.newBytes)}).`);
  if(r.left.length)console.log(`Left out: ${r.left.map(l=>l.path+' ('+l.why+')').join(', ')}.`);
  if(r.dropped.length)console.log(`Removed ${r.dropped.length} older ${r.dropped.length===1?'copy':'copies'} beyond the number kept.`);
  if(r.sameDisk)console.log('This copy is on the same disk as the original. It protects against a mistake or a bad release, not against the disk failing.');
 }else if(command==='measure'){
  const r=await measure({home:o.home});
  console.log(`A first copy would hold ${r.files} files, ${size(r.bytes)}. Nothing was copied.`);
  if(o.disk){await diskReady(o.disk,o.to||o.disk);console.log(`Free on ${path.resolve(o.disk)}: ${size(await freeBytes(o.disk))}.`);}
 }else if(command==='schedule'){
  process.stdout.write(schedule({home:o.home,to:o.to,disk:o.disk,at:o.at}));
 }else if(command==='list'){
  if(!o.to)fail('list needs --to.');
  const all=await listSnapshots(path.resolve(o.to));
  if(!all.length)console.log('No copies yet.');
  for(const {name,snapshot} of all)console.log(`${name}  ${snapshot.counts.files} files  ${size(snapshot.counts.bytes)}${snapshot.release?.tag?'  release '+snapshot.release.tag:''}`);
 }else if(command==='verify'){
  const r=await verify({to:o.to,snapshot:o.snapshot});
  if(r.bad.length){console.error(`Copy ${r.name} is damaged: ${r.bad.length} of ${r.files} files do not match.\n`+r.bad.slice(0,20).join('\n'));process.exitCode=1;}
  else console.log(`Copy ${r.name} is whole: ${r.files} files, ${size(r.bytes)}, every byte checked.`);
 }else if(command==='restore'){
  const r=await restore({to:o.to,into:o.into,snapshot:o.snapshot});
  console.log(`Restored copy ${r.name} (taken ${r.takenAt}) into ${r.into}: ${r.files} files, ${size(r.bytes)}, every byte checked.\nNothing in the app's home was touched. Stop the app before putting this data folder in place of the one there.`);
 }else{
  console.log('Usage:\n  backup.mjs save    --home <home> --to <folder> [--disk <disk>] [--keep 30] [--full]\n  backup.mjs measure --home <home> [--disk <disk>]\n  backup.mjs schedule --home <home> --to <folder> --disk <disk> [--at 13:00]\n  backup.mjs list    --to <folder>\n  backup.mjs verify  --to <folder> [--snapshot <name>]\n  backup.mjs restore --to <folder> --into <new empty folder> [--snapshot <name>]');
  if(command&&command!=='help')process.exitCode=1;
 }
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main(process.argv.slice(2)).catch(error=>{console.error(error.message);process.exitCode=1;});
