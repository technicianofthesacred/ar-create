import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {run} from '../agents/cli/ar-create.mjs';
import {derivedId,ideaHints,nameFrom} from '../runtime/services/idea-board.mjs';
import {startTeajia,KEY} from './helpers/fake-teajia.mjs';

// The idea board: ideas are research topics under the Ideas folder; the board holds where they stand, sit and touch.
// Invented words only.
const repo=path.resolve(import.meta.dirname,'..');
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
async function setup(t,{entries=[]}={}){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8')),teajia=await startTeajia({entries});
 const server=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,teajiaLink:{readKey:async()=>({key:KEY}),baseUrl:teajia.origin}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await teajia.close();fs.rmSync(fixture.dir,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+server.address().port;
 const page=async(route,body)=>{const r=await fetch(url+route,body?{method:'POST',headers:{'Content-Type':'application/json',Origin:url},body:JSON.stringify(body)}:{});return {status:r.status,body:await r.json()};};
 const cli=async(name,input={},actor='agent:claude-code')=>run(['--url',url,'--actor',actor,'call',name,'--input','-'],{stdin:async()=>JSON.stringify(input)});
 const add=async(words,more={})=>{const r=await page('/api/ideas/add',{operationId:randomUUID(),words,...more});assert.equal(r.status,200,JSON.stringify(r.body));return r.body;};
 const find=(b,name)=>b.ideas.find(i=>i.name===name);
 return {url,page,cli,add,find,board:async()=>(await page('/api/ideas')).body,dataDir:config.dataDir,capabilities:await (await fetch(url+'/api/capabilities')).json()};
}
const expect=t=>({expectedRevision:t.revision,expectedHash:t.hash});

test('small rules: the name is the first line cut at a word, and a kept idea says its stream and forms plainly',()=>{
 assert.equal(nameFrom('  Why the kettle sings\nMore words'),'Why the kettle sings');
 const long=nameFrom('word '.repeat(40));assert.ok(long.length<=80&&long.endsWith('word…'));
 assert.deepEqual(ideaHints('art/reel+post'),{stream:'Art',forms:['reel','post']});
 assert.deepEqual(ideaHints('art/video+article'),{stream:'Art',forms:['article','video']});
 assert.deepEqual(ideaHints('something else'),{stream:'Tea'});assert.deepEqual(ideaHints(undefined),{stream:'Tea'});
 assert.match(derivedId('x'),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('an idea names the piece it is about and where its finished video is, and refuses what is neither',async t=>{
 const f=await setup(t),b=await f.add('How the layers meet',{stream:'Art',forms:['video'],piece:{name:'Art of Living',id:'UL-100'}});let idea=b.ideas[0];
 assert.deepEqual([idea.forms,idea.piece,idea.videoLink],[['video'],{name:'Art of Living',id:'UL-100'},null]);
 const save=async fields=>{const r=await f.page('/api/research-topics/save',{id:idea.id,operationId:randomUUID(),...expect(idea),...fields});idea=(await f.board()).ideas[0];return r;};
 for(const bad of [{piece:{name:''}},{piece:{name:'x',id:'../a'}},{piece:'x'},{piece:{name:'x',price:1}},{videoLink:'javascript:alert(1)'},{videoLink:'http://example.com/a'},{videoLink:'https://me:pw@example.com/a'},{videoLink:'film'}])assert.equal((await save(bad)).status,400,JSON.stringify(bad));
 assert.equal((await save({videoLink:'https://example.com/film'})).status,200);assert.deepEqual([idea.piece.id,idea.videoLink],['UL-100','https://example.com/film']);
 await save({piece:null,videoLink:null});assert.deepEqual([idea.piece,idea.videoLink],[null,null]);
});

test('the commands are in the registry, and an empty board answers without writing anything',async t=>{
 const f=await setup(t),by=Object.fromEntries(f.capabilities.commands.map(c=>[c.name,c]));
 for(const n of ['ideas','ideas.add','ideas.move','ideas.place','ideas.link']){assert.ok(by[n],n);assert.equal(by[n].section,'research');}
 const b=await f.board();assert.deepEqual([b.ideas,b.links,b.places,b.streams],[[],[],{},['Tea','Art']]);
 assert.equal(fs.existsSync(path.join(f.dataDir,'research-topics','board.json')),false);
});

test('adding saves his exact words as a Library note first, makes the stream\'s group once, and a retry adds nothing',async t=>{
 const f=await setup(t),op=randomUUID(),words='Why the kettle sings\nIt sings before it boils, and nobody asks why.';
 const first=await f.page('/api/ideas/add',{operationId:op,words,forms:['reel','article']});assert.equal(first.status,200,JSON.stringify(first.body));
 const idea=first.body.ideas[0];
 assert.deepEqual([idea.name,idea.stream,idea.stage,idea.forms,idea.status,idea.suggested],['Why the kettle sings','Tea','idea',['article','reel'],'kept',false]);
 assert.equal(idea.note,'It sings before it boils, and nobody asks why.');
 assert.equal(await (await fetch(f.url+'/api/sources/blob?id='+idea.origin.ref.id)).text(),words);
 const again=await f.page('/api/ideas/add',{operationId:op,words,forms:['reel','article']});assert.equal(again.body.replayed,true);assert.equal(again.body.ideas.length,1);
 const two=await f.add('A second thought');assert.equal(two.ideas.length,2);
 await f.add('The deer',{stream:'Art'});
 assert.deepEqual((await f.page('/api/research-topics/groups')).body.groups.map(g=>[g.name,g.folder]),[['Art ideas',['Ideas','Art']],['Tea ideas',['Ideas','Tea']]]);
 for(const bad of [{},{words:'x',stream:'Coffee'},{words:'x',forms:['film']},{sourceId:randomUUID()}])assert.notEqual((await f.page('/api/ideas/add',{operationId:randomUUID(),...bad})).status,200);
});

test('an assistant adds an idea for him to keep; what it becomes and its photos stay on the idea',async t=>{
 const f=await setup(t),r=await f.cli('ideas.add',{operationId:randomUUID(),words:'His words about the well.',name:'The well'});
 assert.equal(r.exitCode,0,JSON.stringify(r.result));let idea=r.result.ideas[0];assert.equal(idea.status,'proposed');assert.equal(idea.suggested,false,'his own note is not marked as a suggestion');
 const photo=(await f.page('/api/sources/import',{rootId:'library',folder:'',files:[{name:'well.png',base64:PNG}]})).body.receipts[0].source.id;
 const saved=await f.page('/api/research-topics/save',{id:idea.id,operationId:randomUUID(),...expect(idea),forms:['post'],photos:[photo]});
 assert.equal(saved.status,200,JSON.stringify(saved.body));
 idea=(await f.board()).ideas[0];assert.deepEqual([idea.forms,idea.photos],[['post'],[photo]]);
 assert.equal((await f.page('/api/research-topics/save',{id:idea.id,operationId:randomUUID(),...expect(idea),photos:[randomUUID()]})).status,404);
 const cleared=(await f.page('/api/research-topics/save',{id:idea.id,operationId:randomUUID(),...expect(idea),forms:[],photos:[]})).body;assert.deepEqual([cleared.forms,cleared.photos],[[],[]]);
});

test('moving: a lane and a place in it, a series whole, and a stale lane is refused',async t=>{
 const f=await setup(t);
 for(const n of ['One','Two','Three'])await f.add(n);
 for(const [i,n] of ['The spring','The kettle'].entries())await f.add(n,{series:{name:'Water',part:i+1}});
 let b=await f.board();const id=n=>f.find(b,n).id;
 const move=async(name,stage,more={})=>f.page('/api/ideas/move',{operationId:randomUUID(),id:id(name),stage,...more});
 assert.equal((await move('One','drafting',{from:'idea'})).status,200);
 assert.equal((await move('One','made',{from:'idea'})).status,409,'it moved since he looked');
 b=(await move('Three','drafting',{before:id('One')})).body;
 assert.deepEqual(b.ideas.filter(i=>i.stage==='drafting').map(i=>i.name),['Three','One']);
 b=(await move('The kettle','drafting',{before:id('One')})).body;
 assert.deepEqual(b.ideas.filter(i=>i.stage==='drafting').map(i=>i.name),['Three','The spring','The kettle','One'],'both parts moved together');
 b=(await move('One','idea',{before:id('Two')})).body;assert.deepEqual(b.ideas.filter(i=>i.stage==='idea').map(i=>i.name),['One','Two']);
 const op=randomUUID(),body={operationId:op,id:id('Two'),stage:'made'};await f.page('/api/ideas/move',body);
 assert.equal((await f.page('/api/ideas/move',body)).body.replayed,true);
 assert.equal((await f.page('/api/ideas/move',{...body,stage:'posted'})).status,409);
});

test('cards keep their place, and lines between ideas are his to keep or take away',async t=>{
 const f=await setup(t);await f.add('One');await f.add('Two',{series:{name:'Water',part:1}});
 let b=await f.board();const one=f.find(b,'One').id,two=f.find(b,'Two').id;
 b=(await f.page('/api/ideas/place',{operationId:randomUUID(),places:{[one]:{x:10.4,y:-3},'series:Water':{x:300,y:200}}})).body;
 assert.deepEqual(b.places,{[one]:{x:10,y:-3},'series:Water':{x:300,y:200}});
 assert.deepEqual((await f.page('/api/ideas/place',{operationId:randomUUID(),places:{[one]:null}})).body.places,{'series:Water':{x:300,y:200}});
 assert.equal((await f.page('/api/ideas/place',{operationId:randomUUID(),places:{nobody:{x:1,y:1}}})).status,404);
 assert.equal((await f.page('/api/ideas/place',{operationId:randomUUID(),places:{[one]:{x:'far',y:1}}})).status,400);
 const suggested=await f.cli('ideas.link',{operationId:randomUUID(),a:one,b:two,note:'Both begin with water.'});
 assert.equal(suggested.result.links[0].status,'proposed');
 b=(await f.page('/api/ideas/link',{operationId:randomUUID(),a:two,b:one})).body;
 assert.equal(b.links.length,1);assert.deepEqual([b.links[0].status,b.links[0].note],['kept','Both begin with water.']);
 assert.notEqual((await f.cli('ideas.link',{operationId:randomUUID(),a:one,b:two,remove:true})).exitCode,0);
 assert.deepEqual((await f.page('/api/ideas/link',{operationId:randomUUID(),a:one,b:two,remove:true})).body.links,[]);
});

test('an idea told to Claude lands on the board once, in his words, pointing at what was kept',async t=>{
 const f=await setup(t,{entries:[
  {kept_id:'k-idea',kind:'words',words:'I want to show the deer in the wheel.\nSlowly.',about:[{type:'idea',id:'art/reel+post',name:'The deer in the wheel'}],said_at:'2026-12-16T04:00:00Z'},
  {kept_id:'k-sit',kind:'words',words:'A sit on the porch.',about:[{type:'sit',name:'Porch sit'}],said_at:'2026-12-16T04:00:00Z'}]});
 const checked=(await f.page('/api/teajia-link/check',{})).body;assert.deepEqual([checked.kept,checked.ideas],[2,1],JSON.stringify(checked));
 const b=await f.board();assert.equal(b.ideas.length,1);const [idea]=b.ideas;
 assert.deepEqual([idea.name,idea.stream,idea.forms,idea.note],['The deer in the wheel','Art',['reel','post'],'I want to show the deer in the wheel. Slowly.']);
 await f.page('/api/research-topics/let-go',{id:idea.id,operationId:randomUUID(),...expect(idea)});
 assert.equal((await f.page('/api/teajia-link/check',{})).body.ideas,0,'one he let go does not come back');
 assert.equal((await f.board()).ideas.length,0);
});

test('what he says and writes in an idea: his exact words once, a recording from the Library, and taking one out',async t=>{
 const f=await setup(t),id=(await f.add('Water for tea.',{stream:'Tea',note:'Why it changes the cup.'})).id,held=async()=>{const r=await f.page('/api/ideas/held?id='+id);assert.equal(r.status,200,JSON.stringify(r.body));return r.body.held;};
 assert.deepEqual(await held(),[],'the words it was made from are its name, and are not said twice');
 const words='The spring behind the house,\nand the rain barrel.\n\n---\n\nWhich one is softer?',body={operationId:randomUUID(),id,words};
 const first=await f.page('/api/ideas/put',body);assert.equal(first.status,200,JSON.stringify(first.body));
 assert.equal((await f.page('/api/ideas/put',body)).body.replayed,true);
 const [note,...more]=await held();assert.deepEqual(more,[]);assert.deepEqual([note.kind,note.words,note.sourceId,note.missing],['words',words,first.body.sourceId,false]);assert.ok(Date.parse(note.at));
 assert.equal((await f.board()).ideas[0].name,'Water for tea.');assert.equal((await f.board()).ideas[0].note,'Why it changes the cup.');
 const r=await fetch(f.url+'/api/sources/import',{method:'POST',headers:{'Content-Type':'application/json',Origin:f.url},body:JSON.stringify({rootId:'library',folder:'',files:[{name:'Recording.wav',base64:Buffer.from('RIFF0000WAVE').toString('base64')}],urls:[]})}),sound=(await r.json()).receipts[0].source.id;
 await f.page('/api/ideas/put',{operationId:randomUUID(),id,sourceId:sound});assert.deepEqual((await held()).map(h=>h.kind).sort(),['recording','words']);
 const out=await f.page('/api/ideas/take',{operationId:randomUUID(),id,sourceId:note.sourceId});assert.deepEqual(out.body.held.map(h=>h.sourceId),[sound]);
 await f.page('/api/ideas/put',{operationId:randomUUID(),id,sourceId:note.sourceId});assert.equal((await held()).find(h=>h.kind==='words').words,words,'it stayed in the Library, and comes back whole');
 for(const [bad,status] of [[{id,words:'  '},400],[{id,words:'a',sourceId:sound},400],[{id,sourceId:'nothing'},404],[{id:'nobody',words:'a'},404]])assert.equal((await f.page('/api/ideas/put',{operationId:randomUUID(),...bad})).status,status,JSON.stringify(bad));
 assert.notEqual((await f.cli('ideas.put',{operationId:randomUUID(),id,words:'An assistant\'s words.'})).exitCode,0);assert.equal((await f.cli('ideas.held',{id})).result.held.length,2);
});

test('a list several ideas were made from is not shown as written in each of them, and stays tied to them all',async t=>{
 const f=await setup(t),first=await f.add('My list: water, and the cup.',{stream:'Tea'}),list=(await f.page('/api/research-topics/read?id='+first.id)).body.origin.ref.id,held=async id=>(await f.page('/api/ideas/held?id='+id)).body.held;
 const from=async name=>{const r=await f.page('/api/ideas/add',{operationId:randomUUID(),sourceId:list,name,stream:'Tea'});assert.equal(r.status,200,JSON.stringify(r.body));return r.body.id;};
 const one=await from('Water'),two=await from('The cup');assert.deepEqual([await held(one),await held(two)],[[],[]]);
 await f.page('/api/ideas/put',{operationId:randomUUID(),id:two,words:'Thin walls.'});assert.deepEqual((await held(two)).map(h=>h.words),['Thin walls.']);
 assert.deepEqual((await f.board()).ideas.map(i=>i.sourceCount).sort(),[1,1,2]);
});

test('a conversation put in two ideas is shown in both, even when one of them was made from it',async t=>{
 const f=await setup(t),one=(await f.add('The pot',{stream:'Tea'})).id,two=(await f.add('Water',{stream:'Tea'})).id,held=async id=>(await f.page('/api/ideas/held?id='+id)).body.held.map(h=>h.words);
 const words='An invented potter: a small pot suits one person.',talk=(await f.page('/api/ideas/put',{operationId:randomUUID(),id:one,words})).body.sourceId;
 await f.page('/api/ideas/put',{operationId:randomUUID(),id:two,sourceId:talk});assert.deepEqual([await held(one),await held(two)],[[words],[words]]);
 const made=await f.page('/api/ideas/add',{operationId:randomUUID(),sourceId:talk,name:'What a flaw is for',stream:'Tea'});assert.equal(made.status,200,JSON.stringify(made.body));
 assert.deepEqual([await held(one),await held(two),await held(made.body.id)],[[words],[words],[words]]);
});
