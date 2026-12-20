// The Teajia link: AR Create keeps what Claude threads hand to Teajia's waiting room, and offers finished pieces back.
// A fake Teajia connector and a fake Library stand in: no network, no real shop.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {startTeajia,KEY,PHOTO} from './helpers/fake-teajia.mjs';
import {createTeajiaLink,readKept,keptNote,normalise,SETUP,KEY_NAME,TEAJIA_INFISICAL_PROJECT_ID} from '../runtime/services/teajia-link.mjs';

function fakeLibrary(){
 const files=new Map();let n=0;
 return {files,
  async importFile({folder,name,bytes}){const id='src-'+(++n);files.set(id,{folder,name,bytes});return {id,hash:'h'.repeat(63)+n};},
  async readText(id){const f=files.get(id);if(!f)throw Object.assign(new Error('Source was not found.'),{status:404});return {text:f.bytes.toString('utf8'),hash:'hash-'+id,name:f.name};},
  async readBytes(id){const f=files.get(id);if(!f)throw Object.assign(new Error('Source was not found.'),{status:404});return {bytes:f.bytes,hash:'hash-'+id,name:f.name};},
 };
}

async function setup(t,{entries,key=KEY,keepDoor,acceptsArFields,acceptsWisdomClaims}={}){
 const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'ar-teajia-')));
 const teajia=await startTeajia({entries,keepDoor,acceptsArFields,acceptsWisdomClaims});
 const local=fakeLibrary();
 const link=createTeajiaLink({dataDir:dir,readKey:async()=>({key}),local,baseUrl:teajia.origin,now:()=>Date.parse('2026-12-16T05:00:00Z')});
 t.after(async()=>{await teajia.close();fs.rmSync(dir,{recursive:true,force:true});});
 return {dir,teajia,local,link};
}

const words={kept_id:'k-1',kind:'words',words:'The Gushu Red tastes like the forest after rain.\nI drank it with Max on the porch.',about:[{type:'tea',id:'p-7',name:'Gushu Red'},{type:'person',name:'Max'}],said_where:'Teajia project, thread Make Teajia a joyful content machine',said_at:'2026-12-16T04:00:59Z'};

test('no key: Teajia is not asked, and the answer says what to do',async t=>{
 const f=await setup(t,{key:null,entries:[words]});
 const result=await f.link.check();
 assert.equal(result.state,'needs-key');assert.equal(result.setup,SETUP);
 assert.equal(f.teajia.seen.calls.length,0);assert.equal(f.teajia.seen.unauthorised,0);
 assert.equal((await f.link.status()).state,'needs-key');
 assert.ok(SETUP.command.includes(KEY_NAME)&&SETUP.command.includes(TEAJIA_INFISICAL_PROJECT_ID));
 assert.ok(!/[–—]/.test(JSON.stringify(SETUP)),'no dashes in the copy');
});

test('his words kept in a Claude thread land whole in the Library, and Teajia is told so it can drop its copy',async t=>{
 const f=await setup(t,{entries:[words]});
 const result=await f.link.check();
 assert.equal(result.state,'checked');assert.equal(result.kept,1);assert.equal(result.taken,1);
 const [[id,file]]=[...f.local.files];
 assert.equal(file.folder,'Kept from Claude/2026-12');
 assert.match(file.name,/^The Gushu Red tastes like the forest after\.md$/);
 const note=file.bytes.toString('utf8');
 assert.ok(note.includes(words.words),'his words exactly as kept');
 assert.match(note,/about: "tea: Gushu Red; person: Max"/);
 const taken=f.teajia.seen.confirms.find(c=>c.name==='mark_kept_taken');
 assert.deepEqual(taken.args,{kept_id:'k-1',ar_source_id:id,ar_source_hash:'h'.repeat(63)+'1'});
 assert.equal(f.teajia.waiting.get('k-1').words,undefined,'Teajia dropped its copy');
 const again=await f.link.check();
 assert.equal(again.kept,0);assert.equal(f.local.files.size,1,'never kept twice');
 const [record]=f.link.kept();
 assert.equal(record.phase,'taken');assert.equal(record.source.id,id);
 assert.equal((await f.link.status()).kept.taken,1);
});

test('a photo is kept as the photo itself, with his words about it beside it; a film is kept as its link',async t=>{
 const f0=await setup(t,{entries:[]});
 const media=f0.teajia.origin+'/media/cup.jpg';
 const f=await setup(t,{entries:[{kept_id:'k-2',kind:'photo',media_url:media.replace('http:','https:'),words:'First pour at the new space.'},{kept_id:'k-3',kind:'film',media_url:'https://youtu.be/HR_BSDiCcqU',words:''}]});
 // The fake photo host is plain http on loopback; the link only accepts https, so point the fetcher at it.
 const link=createTeajiaLink({dataDir:f.dir,readKey:async()=>({key:KEY}),local:f.local,baseUrl:f.teajia.origin,now:()=>Date.parse('2026-12-16T05:00:00Z'),fetcher:(url,init)=>fetch(String(url).replace(/^https:\/\/127/,'http://127'),init)});
 const result=await link.check();
 assert.equal(result.kept,2);
 const names=[...f.local.files.values()].map(x=>x.name);
 assert.ok(names.some(n=>n.endsWith(".jpg")),'the picture itself');
 assert.ok(names.some(n=>n.endsWith(".md")&&n.includes("First pour")),'his words beside it');
 const film=[...f.local.files.values()].find(x=>x.bytes.toString().includes("youtu.be"));
 assert.ok(film.bytes.toString('utf8').includes('https://youtu.be/HR_BSDiCcqU'));
 assert.ok(PHOTO.equals([...f.local.files.values()].find(x=>x.name.endsWith('.jpg')).bytes),'true bytes, not re-graded');
});

test('Teajia without its keep door: said plainly, nothing kept',async t=>{
 const f=await setup(t,{entries:[words],keepDoor:false});
 const result=await f.link.check();
 assert.equal(result.state,'teajia-not-ready');assert.equal(f.local.files.size,0);
});

test('an entry it cannot read stays on Teajia; one it could not file is tried again, then set aside',async t=>{
 const f=await setup(t,{entries:[{kept_id:'k-9',kind:'shout',words:'x'},words]});
 let failures=0;const real=f.local.importFile;f.local.importFile=async input=>{if(failures++<3)throw new Error('disk full');return real(input);};
 for(let i=0;i<3;i++)await f.link.check();
 assert.equal(f.local.files.size,0);
 const [record]=f.link.kept();
 assert.equal(record.phase,'set-aside');
 assert.ok(f.teajia.waiting.get('k-9').words,'unreadable entry left on Teajia');
 assert.ok(f.teajia.waiting.get('k-1').words,'Teajia keeps its copy until AR Create has one');
});

test('a photo from the Library is offered to a tea, with where it came from',async t=>{
 const f=await setup(t);
 const {id}=await f.local.importFile({folder:'Photos',name:'pour.jpg',bytes:PHOTO});
 const operationId=randomUUID();
 const done=await f.link.offer({operationId,kind:'photo',sourceId:id,productId:'p-7'});
 assert.equal(done.phase,'offered');assert.equal(done.teajia.photograph_id,'ph-1');
 const sent=f.teajia.seen.confirms.find(c=>c.name==='offer_photograph').args;
 assert.equal(sent.product_id,'p-7');assert.equal(sent.share,'offered');assert.equal(sent.mime_type,'image/jpeg');assert.equal(sent.ar_source_id,id);assert.equal(sent.ar_source_hash,'hash-'+id);
 assert.ok(Buffer.from(sent.image_base64,'base64').equals(PHOTO));
 const again=await f.link.offer({operationId,kind:'photo',sourceId:id,productId:'p-7'});
 assert.equal(again.replayed,true);assert.equal(f.teajia.seen.confirms.filter(c=>c.name==='offer_photograph').length,1,'offered once');
 await assert.rejects(f.link.offer({operationId,kind:'photo',sourceId:id,productId:'p-8'}),/already offered something else/);
 assert.equal(f.link.offers().length,1);
});

test('where Teajia has not added the trace fields yet, the offer goes without them rather than failing',async t=>{
 const f=await setup(t,{acceptsArFields:false});
 const {id}=await f.local.importFile({folder:'Photos',name:'pour.jpg',bytes:PHOTO});
 const done=await f.link.offer({operationId:randomUUID(),kind:'photo',sourceId:id,productId:'p-7'});
 assert.equal(done.phase,'offered');
 assert.equal('ar_source_id' in f.teajia.seen.confirms[0].args,false);
});

test('an article offer carries only his words from the source it names',async t=>{
 const f=await setup(t);
 const {id}=await f.local.importFile({folder:'Kept from Claude/2026-12',name:'talk.md',bytes:Buffer.from('---\nkept: "k"\n---\n\nThe Gushu Red tastes like the forest   after rain.\nI drank it with Max on the porch.\n')});
 const operationId=randomUUID();
 await assert.rejects(f.link.offer({operationId,kind:'article',sourceId:id,title:'After rain',blocks:[{type:'paragraph',text:'A stunning tea with notes of forest.'}]}),e=>e.status===422&&/not in his words/.test(e.message));
 assert.equal(f.teajia.seen.calls.filter(c=>c.name==='create_article_draft').length,0,'nothing reached Teajia');
 const done=await f.link.offer({operationId:randomUUID(),kind:'article',sourceId:id,title:'After rain',blocks:[{type:'section_heading',text:'The porch'},{type:'paragraph',text:'The Gushu Red tastes like the forest after rain.'},{type:'quote',text:'I drank it with Max on the porch.'}]});
 assert.equal(done.phase,'offered');assert.equal(done.teajia.article_id,'art-9');
 const sent=f.teajia.seen.confirms.find(c=>c.name==='create_article_draft').args;
 assert.equal(sent.body.length,3);assert.equal(sent.ar_source_id,id);
 await assert.rejects(f.link.offer({operationId:randomUUID(),kind:'article',sourceId:id,title:'x',blocks:[{type:'paragraph',text:'x'.repeat(601)}]}),/longer than 600/);
 await assert.rejects(f.link.offer({operationId:randomUUID(),kind:'shout',sourceId:id}),/kind is photo, note or article/);
 await assert.rejects(f.link.offer({operationId:'nope',kind:'photo',sourceId:id,productId:'p'}),/fresh operationId/);
});

test('a wrong key is said plainly; the key never appears in an answer or a record',async t=>{
 const f=await setup(t,{key:'w'.repeat(40),entries:[words]});
 const result=await f.link.check();
 assert.equal(result.state,'key-refused');
 const everything=JSON.stringify([result,await f.link.status(),f.link.kept(),f.link.offers()])+fs.readdirSync(f.dir,{recursive:true}).map(String).join();
 assert.ok(!everything.includes('w'.repeat(40)));
});

test('readKept refuses unknown kinds and non-https media; the note keeps line breaks',()=>{
 assert.equal(readKept({kept_id:'a',kind:'shout',words:'x'}),null);
 assert.equal(readKept({kept_id:'a',kind:'photo',media_url:'http://x/y.jpg'}),null);
 const k=readKept(words);
 assert.ok(keptNote(k).includes('rain.\nI drank'));
 assert.equal(normalise('a’b  \n c'),"a'b c");
});

test('Teajia already took it (a reply lost on the way back): counted as told, not an error',async t=>{
 const f=await setup(t,{entries:[words]});
 const real=f.teajia.seen;let drop=true;
 // First check: AR Create keeps it, but pretend Teajia's answer to mark_kept_taken never arrived.
 const link=createTeajiaLink({dataDir:f.dir,readKey:async()=>({key:KEY}),local:f.local,baseUrl:f.teajia.origin,fetcher:async(url,init)=>{const r=await fetch(url,init);if(drop&&String(init?.body||'').includes('"confirm"')&&String(init.body).includes('mark_kept_taken')){drop=false;throw new Error('lost');}return r;}});
 const first=await link.check();
 assert.equal(first.kept,1);assert.equal(first.taken,0);
 assert.equal(link.kept()[0].phase,'kept');
 const second=await link.check();
 assert.equal(second.taken,1);assert.equal(link.kept()[0].phase,'taken');
 assert.equal(f.local.files.size,1,'kept once');assert.ok(real.calls.length>0);
});

test('his words on a tea go to his own tasting journal there, only if they are his words',async t=>{
 const f=await setup(t);
 const {id}=await f.local.importFile({folder:'Kept from Claude/2026-12',name:'n.md',bytes:Buffer.from('The Gushu Red tastes like the forest after rain.')});
 await assert.rejects(f.link.offer({operationId:randomUUID(),kind:'note',sourceId:id,productId:'p-7',words:'Bright and floral.'}),e=>e.status===422);
 const done=await f.link.offer({operationId:randomUUID(),kind:'note',sourceId:id,productId:'p-7',words:'tastes like the forest after rain.'});
 assert.equal(done.teajia.journal_entry_id,'j-3');
 const sent=f.teajia.seen.confirms.find(c=>c.name==='offer_tea_note').args;
 assert.equal(sent.product_id,'p-7');assert.equal(sent.ar_source_id,id);
});

test('a reviewed article offers claim references without sending the unselected source text', async t => {
  const f = await setup(t, { acceptsWisdomClaims: true });
  const text = 'One reviewed sentence.';
  const privateLine = 'This other sentence stays in the private Library.';
  const source = await f.local.importFile({ name: 'Source.md', bytes: Buffer.from(text + '\n' + privateLine) });
  const citation = { block_index: 0, claim_id: 'menghai-county:mengsong-naka', rev_used: 2, use_kind: 'prose' };
  const offer = { operationId: randomUUID(), kind: 'article', sourceId: source.id, title: 'Mengsong', blocks: [{ type: 'paragraph', text }] };
  await assert.rejects(f.link.offer({ ...offer, wisdomClaimUses: [{ ...citation, quote: privateLine }] }), /unexpected field/i);
  await assert.rejects(f.link.offer({ ...offer, wisdomClaimUses: [{ ...citation, block_index: 1 }] }), /existing body block/i);
  assert.equal(f.teajia.seen.calls.length, 0);
  assert.equal((await f.link.offer({ ...offer, wisdomClaimUses: [citation] })).phase, 'offered');
  const sent = f.teajia.seen.confirms.find(call => call.name === 'create_article_draft').args;
  assert.deepEqual(sent.wisdom_claim_uses, [citation]);
  assert.deepEqual(sent.body, offer.blocks);
  assert.equal(JSON.stringify(sent).includes(privateLine), false);
});

test('a connector without claim support refuses the cited offer before creating a draft', async t => {
  const f = await setup(t);
  const text = 'One reviewed sentence.';
  const source = await f.local.importFile({ name: 'Source.md', bytes: Buffer.from(text) });
  const offer = { operationId: randomUUID(), kind: 'article', sourceId: source.id, title: 'Mengsong', blocks: [{ type: 'paragraph', text }] };
  await assert.rejects(f.link.offer({ ...offer, wisdomClaimUses: [{ block_index: 0, claim_id: 'menghai-county:mengsong-naka', rev_used: 2, use_kind: 'prose' }] }), /cannot receive Wisdom claim references/i);
  assert.equal(f.teajia.seen.calls.length, 0);
  assert.equal((await f.link.offer(offer)).phase, 'offered');
  assert.equal('wisdom_claim_uses' in f.teajia.seen.confirms[0].args, false);
});
