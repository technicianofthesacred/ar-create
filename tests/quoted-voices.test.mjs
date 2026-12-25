// Nobody is quoted without Adrian having answered for them. A quoted passage found in a transcript in use has a voice, the
// desk holds every way out until he has answered for it, and only he answers. Invented people and words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {matchVoices,quotedPassages,createQuotedVoices} from '../runtime/services/quoted-voices.mjs';
import {createConsentDesk} from '../runtime/services/consent-desk.mjs';
import {withActor} from '../runtime/services/actor.mjs';

const JOB='11111111-1111-4111-8111-111111111111',JOB2='22222222-2222-4222-8222-222222222222';
const transcript=(job,lines)=>lines.map(([who,text],i)=>`<!-- ar-segment:${job}:${i} -->\n**${who} [00:00:0${i}–00:00:0${i+1}]:** ${text}`).join('\n\n');
const TALK=transcript(JOB,[['Mrs Oda','The straw goes on twenty days before we pick.'],['Mrs Oda','Not nineteen.'],['Adrian','And if the rain comes early in the year?'],['Mrs Oda','Then we wait. You cannot hurry a leaf that is wet. Tea is patient.'],['Speaker 3','我們等到葉子乾了才採茶。']]);
const names=(paragraphs,...raws)=>matchVoices(paragraphs,raws.length?raws:[TALK]).map(v=>v.name||v.label);

test('a quote is matched to the voice that said it, across that voice\'s lines, and only inside quote marks',()=>{
 assert.deepEqual(quotedPassages('She said “Then we wait.” and "You cannot" and “left open'),['Then we wait.','You cannot','left open']);
 const [oda]=matchVoices(['“The straw goes on twenty days before we pick. Not nineteen.”','“Then we wait.”','Then she laughed.'],[TALK]);
 assert.equal(oda.name,'Mrs Oda');assert.deepEqual(oda.quotes,['The straw goes on twenty days before we pick. Not nineteen.','Then we wait.']);
 assert.deepEqual(names(['She told me then we wait, you cannot hurry a leaf.']),[],'retold without quote marks');
 assert.deepEqual(names(['The word “tea” is old, and so is “wet”.']),[],'a word in quote marks is nobody\'s quote');
 assert.deepEqual(names(['“Not nineteen.”']),['Mrs Oda'],'a short sentence said whole is');
 assert.deepEqual(names(['“The straw … a leaf that is wet”']),['Mrs Oda'],'a cut quote');
 assert.deepEqual(names(['“Somebody else entirely said these other words about boats”']),[]);
});
test('a quote he altered still has its person; Chinese works; the same words from two people name both',()=>{
 assert.deepEqual(names(['“You can never hurry a leaf that is wet”']),['Mrs Oda']);
 assert.deepEqual(names(['「我們等到葉子乾了才採茶」']),['Speaker 3']);
 assert.deepEqual(names(['“Then we wait for it.”'],transcript(JOB,[['Ana','Then we wait for it.'],['Ben','Yes. Then we wait for it.']])).sort(),['Ana','Ben']);
});
test('one person in two recordings is one; unnamed voices stay apart',()=>{
 const again=transcript(JOB2,[['Mrs Oda','Easier every year I think.'],['Speaker 3','The kettle was already warm.']]);
 const voices=matchVoices(['“Then we wait.” “Easier every year I think.” “The kettle was already warm.” 「我們等到葉子乾了才採茶」'],[TALK,again]);
 assert.deepEqual(voices.map(v=>[v.name,v.label]),[['Mrs Oda','Mrs Oda'],['','Speaker 3'],['','Speaker 3']]);
 assert.equal(new Set(voices.map(v=>v.key)).size,3);
});
test('the words are read again only when they or the transcripts change',()=>{
 let reads=0,signature='a',words=['“Then we wait.”'];
 const quotedIn=createQuotedVoices({drafts:{quotedMaterial:id=>id==='none'?null:{signature,paragraphs:()=>{reads++;return words;},transcripts:()=>[TALK]}}});
 assert.deepEqual(quotedIn('none'),[]);quotedIn('s');assert.equal(quotedIn('s').length,1);assert.equal(reads,1);
 words=[];signature='b';assert.deepEqual(quotedIn('s'),[]);assert.equal(reads,2);
});

const asAdrian=fn=>withActor({actor:'human:adrian',client:'ui'},fn),asAgent=fn=>withActor({actor:'agent:claude-code',client:'cli'},fn);
function setup(t){
 const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'quoted-'));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
 const now={s:['“Then we wait.”'],raw:TALK,broken:false};
 const make=withQuotes=>createConsentDesk({dataDir,...(withQuotes?{quotedIn:id=>{if(now.broken)throw Error('unreadable');return matchVoices(now[id]||[],[now.raw]);}}:{})});
 const desk=make(true);
 const write=async(d,method,body,as=asAdrian,id='s')=>{const r=await d.read({parentStudyId:id});return as(()=>d[method]({parentStudyId:id,operationId:randomUUID(),expectedRevision:r.revision,expectedHash:r.hash,...body}));};
 const yes=async(d,id='s')=>{for(const question of ['comfort','accuracy'])await write(d,'shareAnswer',{question,answer:'yes'},asAdrian,id);return write(d,'release',{},asAdrian,id);};
 return {dataDir,desk,now,make,yes,read:(id='s')=>desk.read({parentStudyId:id}),write:(m,b,as,id)=>write(desk,m,b,as,id),held:(id='s')=>desk.holdFor([{parentStudyId:id}])};
}
test('someone quoted holds the yes and every way out until he answers; asking them then waits for their answer',async t=>{
 const f=setup(t);let d=await f.read();const [voice]=d.quoted.pending;
 assert.equal(voice.name,'Mrs Oda');assert.equal(f.held().summary,'Mrs Oda is quoted and has not been asked.');
 assert.throws(()=>f.desk.assertNotHeld([{parentStudyId:'s'}],'Publishing'),e=>e.status===423&&/Mrs Oda/.test(e.message));
 await assert.rejects(f.yes(f.desk),/Answer for whoever is quoted at the top of Check/);
 await assert.rejects(f.write('answerVoice',{voiceKey:voice.key,as:'person'},asAgent),e=>e.status===403);
 d=await f.write('answerVoice',{voiceKey:voice.key,as:'person'});
 assert.deepEqual(d.quoted.pending,[]);assert.deepEqual(d.people.map(p=>[p.name,p.appears,p.consent.state]),[['Mrs Oda',['quoted'],'not-asked']]);
 assert.equal(f.held().summary,'Mrs Oda has not been asked yet.');
 await f.write('answer',{personId:d.people[0].id,state:'yes'});assert.equal(f.held(),null);
 assert.equal((await f.yes(f.desk)).release.released.current,true);
});
test('no need to ask wants a reason, can be taken back, and his own voice is remembered for every subject',async t=>{
 const f=setup(t);f.now.s=['“Then we wait.” “And if the rain comes early in the year?”'];f.now.other=['“And if the rain comes early in the year?”'];
 let d=await f.read();const [oda,me]=d.quoted.pending;assert.equal(me.name,'Adrian');
 await assert.rejects(f.write('answerVoice',{voiceKey:oda.key,as:'not-needed'}),/Why they do not need asking/);
 await f.write('answerVoice',{voiceKey:oda.key,as:'not-needed',reason:'She said so on the recording'});
 d=await f.write('answerVoice',{voiceKey:me.key,as:'me'});assert.deepEqual(d.quoted.pending,[]);assert.equal(f.held(),null);
 assert.equal(f.held('other'),null,'his voice is known in another subject');
 d=await f.write('answerVoice',{voiceKey:oda.key,as:'open'});assert.deepEqual(d.quoted.pending.map(v=>v.name),['Mrs Oda']);
 await f.write('answerVoice',{voiceKey:me.key,as:'open'});assert.ok(f.held('other'),'and forgotten again when he takes it back');
});
test('an unnamed voice needs a name; someone listed under another name, or only as named, is not listed twice',async t=>{
 const f=setup(t);f.now.s=['「我們等到葉子乾了才採茶」'];let d=await f.read();const [v]=d.quoted.pending;assert.equal(v.name,'');
 await assert.rejects(f.write('answerVoice',{voiceKey:v.key,as:'person'}),/Name/);
 d=await f.write('recordPerson',{person:{name:'Lin',appears:['named']}});await f.write('answer',{personId:d.people[0].id,state:'yes'});
 d=await f.write('answerVoice',{voiceKey:v.key,as:'person',personId:d.people[0].id});
 assert.deepEqual(d.people.map(p=>[p.name,p.appears]),[['Lin',['named','quoted']]]);assert.match(f.held().summary,/Lin agreed before they also appeared as quoted/);
});
test('listing the person by hand answers for them too; taking them off while still quoted asks again',async t=>{
 const f=setup(t);let d=await f.write('recordPerson',{person:{name:'mrs  oda',appears:['quoted']}},asAgent);assert.deepEqual(d.quoted.pending,[]);assert.ok(f.held(),'still held: she has not been asked');
 d=await f.write('removePerson',{personId:d.people[0].id,reason:'A mistake'});assert.equal(d.quoted.pending.length,1);
});
test('a quote added after his yes makes that yes old; someone new holds everything again; an override covers only who it named',async t=>{
 const f=setup(t);let d=await f.read();await f.write('answerVoice',{voiceKey:d.quoted.pending[0].key,as:'not-needed',reason:'Agreed'});await f.yes(f.desk);
 f.now.s=['“Then we wait.” “Tea is patient.”'];d=await f.read();assert.equal(d.release.released.current,false);assert.equal(f.held(),null);
 f.now.s.push('“And if the rain comes early in the year?”');assert.ok(f.held());
 await f.write('override',{reason:'He told me himself'});assert.equal(f.held(),null);
 f.now.s.push('「我們等到葉子乾了才採茶」');assert.match(f.held().summary,/Speaker 3/);
});
test('a yes given before the app looked at quotes stands as it was, until the record changes',async t=>{
 const f=setup(t),before=f.make(false);await f.yes(before);
 // As an older release wrote it: nothing about quotes.
 const dir=path.join(f.dataDir,'consent-desk'),file=path.join(dir,fs.readdirSync(dir)[0],fs.readdirSync(path.join(dir,fs.readdirSync(dir)[0]))[0]),kept=JSON.parse(fs.readFileSync(file,'utf8'));
 delete kept.share.release.quotes;fs.writeFileSync(file,JSON.stringify(kept,null,1)+'\n');
 let d=await f.read();assert.equal(d.release.released.current,true);assert.deepEqual(d.quoted.pending,[]);assert.equal(f.held(),null);
 d=await f.write('shareAnswer',{question:'accuracy',answer:'not-yet'});assert.equal(d.quoted.pending.length,1);assert.ok(f.held());
});
test('quotes that cannot be read hold like someone unanswered, and say so',async t=>{
 const f=setup(t);f.now.broken=true;const d=await f.read();assert.equal(d.quoted.unread,true);assert.equal(f.held().summary,'The app could not see who is quoted just now.');
});
