#!/usr/bin/env node
// Copy the idea board into Adrian's private Atelier portfolio, one way. AR Create stays the home of the ideas: every page
// written here says so, and the next run replaces it. Plan: docs/plans/2026-12-19-idea-board.md, "Atelier".
//
//   node scripts/ideas-to-atelier.mjs --portfolio <folder>            show what would change; writes nothing
//   node scripts/ideas-to-atelier.mjs --portfolio <folder> --write    write domain/ideas, run the portfolio's own checks
//   ... --write --save                                                then save that folder there as one Git change
//   ... --input <file or ->                                           a saved `ideas` answer instead of the running app
//
// It reads one thing, GET /api/ideas, and copies names, the one-line notes and the links. The words of the source notes,
// recordings, transcripts, photos and drafts are never read. It writes only domain/ideas, puts the folder back as it was
// when a check fails, and never sends the portfolio anywhere.
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

export const FOLDER='domain/ideas';
const VIEW='ar-create.idea-board-view.v1',INDEX='ar-create:index:ideas';
const OURS='<!-- Written by AR Create. Change the idea in AR Create: the next copy replaces this page. -->';
const STAGE={idea:'Idea',drafting:'Drafting',made:'Made',posted:'Posted'},FORM={article:'article',video:'video',reel:'reel',post:'Instagram post'};
const fail=message=>{throw new Error(message);};
const line=text=>String(text??'').replace(/\s+/g,' ').trim();
/** Plain words in a page body: nothing in them may turn into a link, a heading or markup that Atelier would read. */
const plain=text=>line(text).replace(/[\\`*_[\]<>#|]/g,'\\$&');
const safe=id=>/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id)?id:fail('This id cannot be a page name: '+id);
/** A series has no id of its own, only a name, so its page is named by a readable part and a short hash of the name. */
const slug=name=>[line(name).normalize('NFKD').replace(/[^A-Za-z0-9]+/g,'-').replace(/^-+|-+$/g,'').toLowerCase().slice(0,40),createHash('sha256').update(line(name)).digest('hex').slice(0,8)].filter(Boolean).join('-');

function page({id,type='document',title,summary,tags=[],status='active',relations,body=[]}){
 const q=JSON.stringify,rel=Object.entries(relations).filter(([,v])=>v&&v.length).map(([k,v])=>`    ${k}: ${q(v)}`);
 return ['---',`title: ${q(line(title))}`,`summary: ${q(line(summary))}`,`tags: ${q(['ar-create',...tags])}`,'kg:',`  id: ${q(id)}`,`  type: ${type}`,'  audience: private',`  status: ${status}`,'  relations:',...rel,'---','',OURS,'',`# ${plain(title)}`,'',...body.flatMap(p=>[p,'']) ].join('\n').trimEnd()+'\n';
}

/** Every page for a board, as {path under the folder: text}. The same board always gives the same bytes. */
export function pagesFor(view){
 if(view?.schema!==VIEW||!Array.isArray(view.ideas)||!Array.isArray(view.links))fail('This is not an idea board answer ('+VIEW+').');
 const pages=new Map(),put=(file,spec)=>{if(pages.has(file))fail('Two records want the page '+file+'.');pages.set(file,page(spec));};
 const ideaId=i=>'ar-create:idea:'+safe(i.id),names=new Map(view.ideas.map(i=>[i.id,i.name])),sources=new Map(),series=new Map();
 put('index.md',{id:INDEX,type:'index',title:'AR Create ideas',summary:'A read-only copy of the idea board. AR Create is the home of these ideas.',tags:['concept:collection'],
  relations:{belongs_to:'portfolio:system',related:'portfolio:product:ar-create'},body:['The ideas for articles, videos, reels and Instagram posts, with their series and the lines between them. The original notes, recordings, photos and drafts stay in AR Create.']});
 for(const i of view.ideas){
  const from=i.origin?.ref?.kind==='source'?i.origin.ref.id:null,inSeries=i.series?.name?'ar-create:series:'+slug(i.series.name):null;
  if(from)sources.set(from,sources.get(from)||line(i.origin.label)||'A note in AR Create');
  if(inSeries)series.set(i.series.name,[...(series.get(i.series.name)||[]),i]);
  const forms=(i.forms||[]).map(f=>FORM[f]||f);
  put(`ideas/${safe(i.id)}.md`,{id:ideaId(i),title:i.name,summary:i.note||i.name,tags:['idea',line(i.stream).toLowerCase(),'stage:'+i.stage].filter(Boolean),status:i.suggested?'draft':'active',
   relations:{belongs_to:[INDEX,...(inSeries?[inSeries]:[])],depends_on:from?['ar-create:source:'+safe(from)]:[]},
   body:[...(i.note?[plain(i.note)]:[]),`Stream: ${plain(i.stream)}. Stage: ${STAGE[i.stage]||plain(i.stage)}.${forms.length?` Could become: ${forms.join(', ')}.`:''}${i.piece?` About the piece ${plain(i.piece.name)}.`:''}`,...(i.suggested?['Suggested by an assistant. Adrian has not kept it.']:[])]});
 }
 for(const [id,title] of sources)put(`sources/${safe(id)}.md`,{id:'ar-create:source:'+id,title,summary:'Where ideas on the board came from. Its words stay in AR Create.',tags:['source'],relations:{belongs_to:INDEX},body:['Open it in the AR Create Library. Library source `'+id+'`.']});
 for(const [name,parts] of series){
  const ordered=[...parts].sort((a,b)=>a.series.part-b.series.part||a.name.localeCompare(b.name));
  put(`series/${slug(name)}.md`,{id:'ar-create:series:'+slug(name),type:'index',title:name,summary:'A series, in order: '+ordered.map(i=>line(i.name)).join(', ')+'.',tags:['series'],relations:{belongs_to:INDEX},body:[ordered.map(i=>`${i.series.part}. ${plain(i.name)}`).join('\n')]});
 }
 for(const l of view.links){
  if(!names.has(l.a)||!names.has(l.b))fail('A line on the board joins an idea that is not there.');
  const [a,b]=[l.a,l.b].sort(),title=line(names.get(a))+' and '+line(names.get(b));
  put(`lines/${safe(a)}--${safe(b)}.md`,{id:`ar-create:line:${a}--${b}`,title,summary:l.note||title,tags:['line'],status:l.status==='kept'?'active':'draft',
   relations:{belongs_to:INDEX,related:['ar-create:idea:'+a,'ar-create:idea:'+b]},body:[l.note?plain(l.note):'No reason written.',...(l.status==='kept'?[]:['Suggested by an assistant. Adrian has not kept it.'])]});
 }
 return pages;
}

/** What is in the folder now. A page this script did not write stops the run, so nobody's own page is ever replaced. */
export function readFolder(folder){
 const pages=new Map();if(!fs.existsSync(folder))return pages;
 const walk=at=>{for(const e of fs.readdirSync(path.join(folder,at),{withFileTypes:true})){
  const file=at?at+'/'+e.name:e.name;if(e.name==='.DS_Store')continue;
  if(e.isDirectory()){walk(file);continue;}
  const text=e.isFile()?fs.readFileSync(path.join(folder,file),'utf8'):'';
  if(!text.includes(OURS))fail(FOLDER+'/'+file+' was not written by AR Create. Nothing was changed.');
  pages.set(file,text);
 }};
 walk('');return pages;
}

/** The pages to write. One whose idea, line, series or note left the board is kept and marked archived, so what points at it still holds. */
export function changes(now,next){
 const write=new Map(),counts={added:0,changed:0,archived:0,same:0};
 for(const [file,text] of next){const kind=!now.has(file)?'added':now.get(file)===text?'same':'changed';counts[kind]++;if(kind!=='same')write.set(file,text);}
 for(const [file,text] of now)if(!next.has(file)){
  const old=text.replace(/^ {2}status: \w+$/m,'  status: archived');if(old===text)counts.same++;else{counts.archived++;write.set(file,old);}
 }
 return {write,counts};
}

const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
function portfolioAt(root){
 let config;try{config=JSON.parse(fs.readFileSync(path.join(root,'atelier.project.json'),'utf8'));}catch{fail('There is no Atelier portfolio at '+root+'.');}
 if(!config.repos?.some(r=>r.path==='domain'&&r.readBoundary==='private'))fail('This portfolio has no private domain folder. Nothing was changed.');
 for(const at of ['domain',FOLDER]){const full=path.join(root,at);if(fs.existsSync(full)&&!fs.lstatSync(full).isDirectory())fail(at+' is not a plain folder. Nothing was changed.');}
}
const portfolioChecks=root=>execFileSync('npm',['run','--silent','verify'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:64*1024*1024});

/** Bring the folder up to date. check: the portfolio's own verify; a throw puts every page back. */
export function copyIdeas({view,portfolio,write=false,save=false,check=portfolioChecks}){
 const root=path.resolve(portfolio),folder=path.join(root,FOLDER);portfolioAt(root);
 if(write&&git(root,'status','--porcelain','--untracked-files=all','--',FOLDER).trim())fail(FOLDER+' has changes that are not saved in Git. Nothing was changed.');
 const now=readFolder(folder),{write:pages,counts}=changes(now,pagesFor(view));
 if(!write||!pages.size)return {...counts,written:false,saved:false};
 const had=fs.existsSync(folder);
 const back=()=>{for(const file of pages.keys()){const full=path.join(folder,file);if(now.has(file))fs.writeFileSync(full,now.get(file));else fs.rmSync(full,{force:true});}
  for(const at of ['ideas','sources','series','lines',''])try{if(at||!had)fs.rmdirSync(path.join(folder,at));}catch{/* still holds pages */}};
 let what='take the pages';
 try{
  for(const [file,text] of pages){const full=path.join(folder,file);fs.mkdirSync(path.dirname(full),{recursive:true});fs.writeFileSync(full,text);}
  what='pass its checks';check(root);
  if(save){what='save the change';git(root,'add','--',FOLDER);git(root,'commit','--quiet','-m',`Copy AR Create ideas: ${counts.added} added, ${counts.changed} changed, ${counts.archived} archived`,'--only','--',FOLDER);}
 }catch(error){
  if(what==='save the change')try{git(root,'reset','--quiet','--',FOLDER);}catch{/* the pages still go back */}
  back();
  fail('The portfolio did not '+what+', so '+FOLDER+' was put back as it was.\n'+[error.stdout,error.stderr].filter(Boolean).map(t=>String(t).split('\n').filter(l=>l.length<400).slice(-12).join('\n')).join('\n').trim()+(error.stdout||error.stderr?'':error.message));
 }
 return {...counts,written:true,saved:save};
}

export function options(argv){
 const out={url:process.env.AR_CREATE_URL||'http://127.0.0.1:8841',write:false,save:false};
 for(let i=0;i<argv.length;i++){
  const a=argv[i];if(a==='--write'||a==='--save'){out[a.slice(2)]=true;continue;}
  if(!['--portfolio','--input','--url'].includes(a)||argv[i+1]===undefined)fail('Use --portfolio <folder> [--write [--save]] [--input <file or -> | --url <address>].');
  out[a.slice(2)]=argv[++i];
 }
 if(!out.portfolio)fail('Name the portfolio with --portfolio <folder>.');
 if(out.save&&!out.write)fail('--save goes with --write.');
 return out;
}
async function boardFrom({input,url}){
 if(input)return JSON.parse(fs.readFileSync(input==='-'?0:input,'utf8'));
 const at=new URL('/api/ideas',url);if(at.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(at.hostname))fail('AR Create is read on this Mac only.');
 const r=await fetch(at,{redirect:'error'});if(!r.ok)fail('AR Create answered '+r.status+'. Nothing was changed.');return r.json();
}
if(process.argv[1]&&import.meta.url===pathToFileURL(fs.realpathSync(process.argv[1])).href){
 try{const o=options(process.argv.slice(2));console.log(JSON.stringify(copyIdeas({...o,view:await boardFrom(o)})));}
 catch(error){console.error(error.message);process.exitCode=1;}
}
