import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createStudyQuoteLinks} from '../runtime/services/study-quote-links.mjs';
import {digest} from '../runtime/services/files.mjs';
import {withActor} from '../runtime/services/actor.mjs';

test('exact quote receipts replay safely, never mutate words, and refuse revision, range, source and scope drift',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quote-link-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const bindingId=randomUUID(),scope={bindingId,parentStudyId:'invented-cup'},quote='Keep the crack.',raw='Mira: '+quote+' A seam remains.',blockHash=digest(quote),sourceId='source-1';
 let doc={binding:{id:bindingId,parentStudyId:scope.parentStudyId},raw:quote,expected:{workflow:{draft:digest(quote),edits:'1'}},projection:[{id:'p1',words:quote,blockHash,safe:true}],context:{records:[{id:sourceId,role:'source',raw,copiedHash:digest(raw),sourcePath:'SRC - Invented.md'}]}};
 const owner={read:async s=>{assert.deepEqual(s,scope);return structuredClone(doc);}};
 const links=createStudyQuoteLinks({dataDir:dir,drafts:owner});
 const input={...scope,operationId:randomUUID(),expected:doc.expected,paragraph:{id:'p1',blockHash,from:0,to:quote.length,text:quote},source:{id:sourceId,hash:digest(raw),from:6,to:6+quote.length,quote}};
 const actor={actor:'agent:codex',client:'cli'},create=i=>withActor(actor,()=>links.create(i));
 const before=structuredClone(doc);
 await assert.rejects(links.create(input),/X-AR-Actor/);
 assert.equal((await create(input)).link.active,true);assert.equal((await create(input)).replay,true);assert.deepEqual(doc,before);
 assert.equal((await links.source({...scope,id:input.operationId})).source.quote,quote);
 await assert.rejects(create({...input,source:{...input.source,from:5}}),/different quote link/);
 await assert.rejects(create({...input,operationId:randomUUID(),source:{...input.source,from:5}}),/source revision or exact passage/);
 await assert.rejects(create({...input,operationId:randomUUID(),paragraph:{...input.paragraph,to:quote.length-1}}),/paragraph or exact words/);
 doc.expected={workflow:{draft:'newer',edits:'2'}};
 assert.equal((await links.list(scope)).links[0].active,false);
 await assert.rejects(links.source({...scope,id:input.operationId}),/draft revision changed/);
 doc=structuredClone(before);
 const capturePath=path.join(dir,'added-source.md');fs.writeFileSync(capturePath,raw);
 doc.context.records=[];doc.addedSources={records:[{id:sourceId,role:'source',copiedPath:capturePath,copiedHash:digest(raw),sourcePath:'Original external path is not read'}]};
 assert.equal((await links.source({...scope,id:input.operationId})).source.quote,quote,'added capture path is read through owner metadata');
 fs.writeFileSync(capturePath,'Changed captured bytes');
 await assert.rejects(links.source({...scope,id:input.operationId}),/source revision or exact passage/);
 doc=structuredClone(before);doc.context.records[0].raw='Changed source';
 assert.equal((await links.list(scope)).links[0].active,false);
 await assert.rejects(links.source({...scope,id:input.operationId}),/source revision or exact passage/);
 await assert.rejects(links.source({...scope,parentStudyId:'other',id:input.operationId}),/unavailable/);
});

test('HTTP uses existing captured source bytes and exact native projection without changing manuscript',async t=>{
 const {coherentFixture,op,words}=await import('./helpers/coherent-journey-fixture.mjs');
 const f=await coherentFixture(t),d=await f.native(),row=d.projection.find(r=>r.safe!==false&&r.words?.includes(words.phrase)),source=d.context.records.find(r=>r.role==='source'&&r.raw?.includes(words.phrase));
 assert.ok(row&&source);
 const from=row.words.indexOf(words.phrase),start=source.raw.indexOf(words.phrase);
 const input={...f.scope,operationId:op(),expected:d.expected,paragraph:{id:row.id,blockHash:row.blockHash,from,to:from+words.phrase.length,text:words.phrase},source:{id:source.id,hash:source.copiedHash,from:start,to:start+words.phrase.length,quote:words.phrase}};
 const created=await f.request('/api/study-draft/quote-link',input);assert.equal(created.link.active,true);
 const result=await f.request('/api/study-draft/quote-link/source?'+new URLSearchParams({...f.scope,id:input.operationId}));assert.equal(result.source.quote,words.phrase);assert.deepEqual(result.expected,d.expected);
 const listed=await f.request('/api/study-draft/quote-link?'+new URLSearchParams(f.scope));assert.deepEqual(listed.expected,d.expected);
 assert.equal((await f.native()).raw,d.raw);
});

test('a quote from a transcript in use remembers its moment; every other quote, and an older receipt, is as it was',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quote-moment-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const job=randomUUID(),bindingId=randomUUID(),scope={bindingId,parentStudyId:'invented-garden'},a='The straw goes on.',b='Then we wait.',line=(i,when,words)=>`<!-- ar-segment:${job}:${i} -->\n**Mrs. Oda [${when}]:** ${words}`;
 const raw='# A talk\n\n'+line(0,'00:00:00–00:00:09',a)+'\n\n'+line(1,'01:02:13–01:02:18',b)+'\n',note='Mira: Keep the crack.',words='\u201c'+b+'\u201d Keep the crack.';
 const doc={binding:{id:bindingId,parentStudyId:scope.parentStudyId},expected:{workflow:{draft:'1'}},projection:[{id:'p1',words,blockHash:digest(words),safe:true}],context:{records:[{id:'talk',role:'source',title:'A talk',raw,copiedHash:digest(raw)},{id:'note',role:'source',raw:note,copiedHash:digest(note)},{id:'seen',role:'context',raw,copiedHash:digest(raw)}]}};
 const links=createStudyQuoteLinks({dataDir:dir,drafts:{read:async()=>structuredClone(doc)}});
 const places=await links.places(scope);assert.equal(places.recordings.length,1,'only a transcript in use, and not the note');
 const r=places.recordings[0],l=r.lines[1];assert.deepEqual([r.jobId,r.id,r.title,l.index,l.start,l.end,l.quote,raw.slice(l.from,l.to)],[job,'talk','A talk',1,3733,3738,b,b]);
 const make=(quote,source)=>withActor({actor:'human:adrian',client:'ui'},()=>links.create({...scope,operationId:randomUUID(),expected:doc.expected,paragraph:{id:'p1',blockHash:digest(words),from:words.indexOf(quote),to:words.indexOf(quote)+quote.length,text:quote},source}));
 const tied=(await make(b,{id:r.id,hash:r.hash,from:l.from,to:l.to,quote:b})).link;assert.deepEqual(tied.moment,{jobId:job,index:1,start:3733,end:3738});
 const plain=(await make('Keep the crack.',{id:'note',hash:digest(note),from:6,to:note.length,quote:'Keep the crack.'})).link;assert.equal('moment' in plain,false);
 assert.equal('raw' in (await links.source({...scope,id:tied.id})).source,false,'the whole file is never sent with a passage');
 doc.expected={workflow:{draft:'2'}};const later=(await links.list(scope)).links.find(x=>x.id===tied.id);assert.equal(later.active,false);assert.deepEqual(later.moment,tied.moment,'a later save keeps the moment');
});
