import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {FOLDER,copyIdeas,options,pagesFor} from '../scripts/ideas-to-atelier.mjs';

// The one-way copy of the idea board into an Atelier portfolio. Invented ideas only.
const idea=(id,name,more={})=>({id:'p-'+id,name,note:'About '+name+'.',stream:'Tea',stage:'idea',series:null,forms:['article'],photos:['photo-secret'],status:'proposed',suggested:false,
 origin:{kind:'note',label:'Invented note',ref:{kind:'source',id:'src-1'}},...more});
const board=(more={})=>({schema:'ar-create.idea-board-view.v1',revision:1,ideas:[idea('a','The lid',{series:{name:'Lid & bowl',part:2}}),idea('b','The bowl',{series:{name:'Lid & bowl',part:1}}),idea('c','Rain')],places:{},links:[],streams:['Tea','Art'],...more});
function portfolio(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'atelier-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const git=(...a)=>execFileSync('git',['-C',root,...a],{encoding:'utf8'});
 git('init','-q');git('config','user.name','Test');git('config','user.email','test@example.invalid');
 fs.mkdirSync(path.join(root,'domain/tea'),{recursive:true});fs.writeFileSync(path.join(root,'domain/tea/one.md'),'tea\n');
 fs.writeFileSync(path.join(root,'atelier.project.json'),JSON.stringify({repos:[{path:'domain',readBoundary:'private'}]}));
 git('add','.');git('commit','-qm','start');
 return {root,git,at:f=>path.join(root,FOLDER,f),read:f=>fs.readFileSync(path.join(root,FOLDER,f),'utf8'),copy:(view,more={})=>copyIdeas({view,portfolio:root,write:true,save:true,check:()=>{},...more})};
}

test('each idea, its series and its note become private pages linked back to the portfolio, and nothing more is copied',()=>{
 const pages=pagesFor(board()),all=[...pages.values()].join('\n');
 assert.equal(pages.size,6);
 assert.match(pages.get('index.md'),/belongs_to: "portfolio:system"/);
 const lid=pages.get('ideas/p-a.md');
 assert.match(lid,/id: "ar-create:idea:p-a"/);assert.match(lid,/depends_on: \["ar-create:source:src-1"\]/);assert.match(lid,/"ar-create:series:lid-bowl-[0-9a-f]{8}"/);
 const series=[...pages].find(([f])=>f.startsWith('series/'))[1];assert.ok(series.indexOf('1. The bowl')<series.indexOf('2. The lid'));
 for(const text of pages.values())assert.match(text,/audience: private/);
 assert.doesNotMatch(all,/photo-secret/);assert.deepEqual([...pagesFor(board())],[...pages]);
 assert.throws(()=>pagesFor({ideas:[]}),/not an idea board/);
});

test('words cannot become links or headers, and what an assistant suggested stays a draft',()=>{
 const links=[{a:'p-c',b:'p-a',note:'Both [[wait]]',status:'proposed'},{a:'p-b',b:'p-c',note:'',status:'kept'}];
 const pages=pagesFor(board({ideas:[idea('a','A "quoted"\nkg: name'),idea('b','B',{suggested:true}),idea('c','C')],links}));
 assert.match(pages.get('ideas/p-a.md'),/^title: "A \\"quoted\\" kg: name"$/m);
 assert.match(pages.get('ideas/p-b.md'),/status: draft/);
 const line=pages.get('lines/p-a--p-c.md');assert.match(line,/status: draft/);assert.ok(line.includes('Both \\[\\[wait\\]\\]'));
 assert.match(line,/related: \["ar-create:idea:p-a","ar-create:idea:p-c"\]/);assert.match(pages.get('lines/p-b--p-c.md'),/status: active/);
 assert.throws(()=>pagesFor(board({ideas:[idea('../x','X')]})),/cannot be a page name/);
});

test('looking writes nothing; saving makes one change of its own folder; a second run changes nothing',t=>{
 const p=portfolio(t);
 assert.deepEqual(copyIdeas({view:board(),portfolio:p.root}),{added:6,changed:0,archived:0,same:0,written:false,saved:false});assert.ok(!fs.existsSync(p.at('')));
 fs.writeFileSync(path.join(p.root,'domain/tea/one.md'),'someone is editing\n');fs.writeFileSync(path.join(p.root,'staged.md'),'theirs\n');p.git('add','staged.md');
 assert.equal(p.copy(board()).saved,true);
 assert.ok(p.git('show','--name-only','--format=','HEAD').trim().split('\n').every(f=>f.startsWith(FOLDER+'/')));
 assert.equal(p.git('status','--porcelain'),' M domain/tea/one.md\nA  staged.md\n');
 assert.equal(p.copy(board()).written,false);assert.equal(p.git('rev-list','--count','HEAD').trim(),'2');
});

test('an idea let go is archived, and comes back when the board has it again',t=>{
 const p=portfolio(t),line=[{a:'p-a',b:'p-c',note:'Both wait',status:'kept'}];p.copy(board({links:line}));
 const less=board();less.ideas=less.ideas.filter(i=>i.id!=='p-c');
 assert.equal(p.copy(less).archived,2);assert.match(p.read('ideas/p-c.md'),/status: archived/);assert.match(p.read('lines/p-a--p-c.md'),/status: archived/);
 assert.equal(p.copy(less).written,false);
 assert.equal(p.copy(board({links:line})).changed,2);assert.match(p.read('ideas/p-c.md'),/status: active/);
});

test('a failed check puts the folder back, the first time and later',t=>{
 const p=portfolio(t),broken={check:()=>{throw Object.assign(new Error('x'),{stdout:'Unreachable record\n'});}};
 assert.throws(()=>p.copy(board(),broken),/put back as it was[\s\S]*Unreachable record/);assert.ok(!fs.existsSync(p.at('')));
 p.copy(board());const next=board();next.ideas[0].name='Changed';next.ideas.push(idea('d','New'));
 assert.throws(()=>p.copy(next,broken),/put back/);assert.equal(p.git('status','--porcelain'),'');
 const hook=path.join(p.root,'.git/hooks/pre-commit');fs.mkdirSync(path.dirname(hook),{recursive:true});fs.writeFileSync(hook,'#!/bin/sh\nexit 1\n',{mode:0o755});
 assert.throws(()=>p.copy(next),/did not save the change/);assert.equal(p.git('status','--porcelain'),'');
});

test('it stops at a page it did not write, unsaved edits and a folder that is not a portfolio',t=>{
 const p=portfolio(t);p.copy(board());
 fs.appendFileSync(p.at('ideas/p-a.md'),'my own words\n');assert.throws(()=>p.copy(board()),/not saved in Git/);p.git('checkout','--',FOLDER);
 fs.writeFileSync(p.at('mine.md'),'mine\n');p.git('add','.');p.git('commit','-qm','mine');assert.throws(()=>p.copy(board()),/was not written by AR Create/);
 assert.throws(()=>copyIdeas({view:board(),portfolio:os.tmpdir()}),/no Atelier portfolio/);
 assert.throws(()=>options(['--portfolio','x','--save']),/goes with --write/);assert.throws(()=>options(['--force']),/Use --portfolio/);
});
