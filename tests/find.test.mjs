// Find: half-remembered words lead back to the right piece, and to the passage. Every word here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {prepare,rank} from '../runtime/find-rank.mjs';
import {createFind} from '../runtime/services/find.mjs';
import {createServer} from '../runtime/server.mjs';
import {buildMagazineFixture,treeHashes} from './helpers/magazine-fixture.mjs';
import {planRegistration,INDEX_SCHEMA} from '../runtime/services/magazine-vault/projects.mjs';

const filler=n=>Array.from({length:n},(_,i)=>`Invented line ${i} about rope and boats.`).join(' ');
const PIECES=[
 {kind:'library',id:'lamp',title:'Invented lamp workshop',text:filler(40)+' A cracked lantern is worth keeping, said the glassblower, because it remembers the fall. '+filler(40)},
 {kind:'library',id:'boat',title:'Invented harbour walk',text:filler(60)},
 {kind:'story',id:'kiln',title:'Where the Ash Settles',names:['Kiln Keeper'],text:'Waiting is part of the firing.'},
 {kind:'idea',id:'crane',title:'The crane in the gate',text:''},
 {kind:'library',id:'han',title:'Invented label',text:'標籤寫著老茶壺三個字'},
].map(prepare);
const first=q=>rank(q,PIECES).results[0]?.id;

test('capitals, punctuation, word endings and word order do not matter',()=>{
 for(const q of ['cracked lantern','CRACKED LANTERN!','lanterns that crack','the glassblower who kept a lantern','lantern glassblower fall'])assert.equal(first(q),'lamp',q);
 assert.equal(first('the CRANE in the gate'),'crane');assert.equal(first('kiln keeper'),'kiln','a working name');
});
test('the passage shown is the one that holds the words, exactly as saved',()=>{
 const r=rank('glassblower remembers a fall',PIECES).results[0],text=PIECES[0].text;
 assert.equal(text.slice(r.start,r.start+r.quote.length),r.quote);assert.match(r.quote,/glassblower/);assert.match(r.quote,/remembers/);
 const exact=rank('worth keeping, said',PIECES).results[0];assert.match(exact.quote,/^worth keeping, said/);assert.equal(text.slice(exact.start,exact.start+exact.quote.length),exact.quote);
});
test('a title match still shows the piece\'s own words, a match at the very end shows what led to it, and hidden marks are not words',()=>{
 const p=[{kind:'library',id:'x',title:'Invented weir notes',text:'The heron waited by the weir. <!-- ar-segment:feed0001 --> Nobody spoke until the lamps were lit.'}].map(prepare);
 assert.match(rank('weir',p).results[0].quote,/weir/);
 const end=rank('lamps were lit',p).results[0];assert.ok(end.quote.length>40);assert.match(end.quote,/lamps were lit\.$/);assert.equal(p[0].text.slice(end.start,end.start+end.quote.length),end.quote);
 assert.deepEqual(rank('feed0001',p).results,[]);
});
test('part of a word, Chinese words and only common words behave; nothing shared finds nothing',()=>{
 assert.equal(first('glassblo'),'lamp');assert.equal(first('茶壺'),'han');
 for(const q of ['zebra','!!!','...'])assert.deepEqual(rank(q,PIECES).results,[],q);
 assert.equal(rank('rope',PIECES,{limit:1}).results.length,1);assert.equal(rank('rope',PIECES,{limit:1}).matched,2);
});
test('rare words outweigh common ones, and a long piece does not win by its length',()=>{
 const p=[{kind:'library',id:'long',title:'Invented log',text:filler(400)},{kind:'library',id:'short',title:'Invented note',text:'The rope was dyed with indigo.'}].map(prepare);
 assert.equal(rank('indigo rope',p).results[0].id,'short');
});

const owners=()=>{
 const texts={a:'The heron stood by the invented weir.',b:'Nothing of note.'};
 return {texts,library:{tree:async()=>({sources:[{id:'a',cardEligibility:{eligible:true}},{id:'b',cardEligibility:{eligible:true}},{id:'no',cardEligibility:{eligible:false},title:'heron kept private'},{id:'p',kind:'image',name:'heron-at-dusk.jpg'}]}),snapshot:async id=>({id,title:'Invented '+id,hash:texts[id],text:texts[id],raw:texts[id]})},
  standing:{all:async()=>({subjects:[{id:'s',title:'Heron days'},{id:'old',title:'Heron archive',archived:true}]}),stories:async()=>[]},topics:{list:async()=>({topics:[{id:'t',name:'A heron idea',note:''}]})},magazine:{read:()=>({})}};
};
test('one search covers subjects, ideas, Library text and photo names; archived and unready ones stay out',async()=>{
 const o=owners(),{find}=createFind(o),r=await find({query:'heron'});
 assert.deepEqual(r.results.map(x=>x.kind+':'+x.id).sort(),['idea:t','library:a','photo:p','subject:s']);assert.equal(r.unread,0);assert.deepEqual(r.missing,[]);
 o.texts.b='A second heron arrived.';assert.ok((await find({query:'second heron arrived'})).results[0].id==='b','changed words are found at once');
 o.texts.a='Gone.';assert.ok(!(await find({query:'weir'})).results.length,'and old words are not');
});
test('a part that cannot be read is said, and never hides the rest',async()=>{
 const o=owners();o.topics.list=async()=>{throw Error('invented fault');};const snap=o.library.snapshot;o.library.snapshot=async id=>{if(id==='b')throw Object.assign(Error('gone'),{status:404});return snap(id);};
 const r=await createFind(o).find({query:'heron'});assert.deepEqual(r.missing,['ideas']);assert.equal(r.unread,1);assert.equal(r.results.length,3);
 for(const bad of [{},{query:' '},{query:'x',limit:0},{query:'x',limit:21},{query:'x',path:'/etc'},{query:'x'.repeat(2000)}])await assert.rejects(createFind(o).find(bad),e=>e.status===400);
});

test('through the app: a story is found by its working name and its words, opens its subject, and searching writes nothing',{timeout:120000},async t=>{
 const f=buildMagazineFixture({});t.after(f.cleanup);
 const plan=planRegistration({vault:f.vault,files:f.files,archived:['UI-flow-part-01']});fs.mkdirSync(path.join(f.data,'magazine/projects'),{recursive:true});
 fs.writeFileSync(path.join(f.data,'magazine/index.json'),JSON.stringify({schema:INDEX_SCHEMA,vaultRoot:f.vault,filesRoot:f.files,stories:plan.stories.map(p=>({storyId:p.storyId,name:p.name,number:p.number,archived:p.archived}))}));
 for(const p of plan.stories)fs.writeFileSync(path.join(f.data,'magazine/projects',p.storyId+'.json'),JSON.stringify(p));
 const start=async drafts=>{const server=await createServer({dataDir:f.data,publicDir:path.resolve('public'),researchEnabled:false,studyOriginalRoots:{vaultRoot:f.vault,filesRoot:f.files,catalog:{projects:{},drafts}},magazineVault:{vaultRoot:f.vault,filesRoot:f.files,writable:true}});
  await new Promise(r=>server.listen(0,'127.0.0.1',r));const stop=()=>new Promise(r=>{server.closeAllConnections?.();server.close(r);});
  return {stop,get:async p=>{const r=await fetch('http://127.0.0.1:'+server.address().port+p,{headers:{'X-AR-Actor':'agent:claude-code'}});return {status:r.status,value:await r.json()};}};};
 const h=await start({});await h.get('/api/find?query=warm');
 const vault=treeHashes(f.vault),data=treeHashes(f.data);
 const r=await h.get('/api/find?query='+encodeURIComponent('clay TEACHER'));assert.equal(r.status,200,JSON.stringify(r.value));
 assert.deepEqual([r.value.results[0].kind,r.value.results[0].id,r.value.results[0].title],['story','mag-clay-teacher','The Fire Was Kind']);assert.deepEqual(r.value.missing,[]);
 assert.equal((await h.get('/api/find?query=')).status,400);assert.equal((await h.get('/api/find?query=a&query=b')).status,400);
 assert.deepEqual(treeHashes(f.vault),vault);assert.deepEqual(treeHashes(f.data),data,'nothing about a search is kept');
 await h.stop();
 const g=await start({clay:{parentStudyKey:'clay-subject',partKey:'article',title:'Clay original',path:'Workflow/3-Develop/DEV - Clay Teacher (story).md',support:[]}});t.after(g.stop);
 const own=(await g.get('/api/find?query='+encodeURIComponent('clay teacher'))).value;assert.equal(own.results[0].id,'clay-subject','a story that is a subject\'s original opens that subject');assert.equal(own.results.filter(x=>x.id==='mag-clay-teacher').length,0,'and is listed once');
});
