// Nobody is quoted without Adrian having answered for them. A quoted passage found in a transcript in use has a voice, the
// desk holds every way out until he has answered for it, and only he answers. Invented people and words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {matchVoices,matchQuotes,quotedPassages,createQuotedVoices,spokenLines,storyMaterial} from '../runtime/services/quoted-voices.mjs';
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
 assert.equal(quotedIn('none').looked,false,'an id it knows no words of is not the same as nobody quoted');quotedIn('s');assert.equal(quotedIn('s').voices.length,1);assert.equal(reads,1);
 words=[];signature='b';assert.deepEqual(quotedIn('s'),{voices:[],unknown:[],looked:true});assert.equal(reads,2);
});

const who=raw=>spokenLines(raw).map(l=>[l.nameless?null:l.speaker,l.quote.trim()]);
test('every way a transcript writes who is speaking is read; a sentence that opens with a word and a colon is not a name',()=>{
 assert.deepEqual(who('---\ntype: SRC\n---\n\n**Not this:** a note above\n\n## Full Transcript\n\n**Ann:**\n[00:01:02] We rinse it twice.\n\n[00:01:09] Then we wait.\n\n**Ben Ito (host):**\nWhy twice?'),[['Ann','We rinse it twice.'],['Ann','Then we wait.'],['Ben Ito','Why twice?']]);
 assert.deepEqual(who('**Ann (speaker?):** One.\n**Ben** [00:02]: Two.\n**Cy [0:03]:** Three.\n**Dee**: Four.\n**Eva** 0:09\nFive.'),[['Ann','One.'],['Ben','Two.'],['Cy','Three.'],['Dee','Four.'],['Eva','Five.']]);
 assert.deepEqual(who('Ann Lee:\nWe rinse it.\n\nAnd one more thing: patience.\n\nHere: this cup.\n\nBen, 0:12: Why?'),[['Ann Lee','We rinse it.'],['Ann Lee','And one more thing: patience.'],['Ann Lee','Here: this cup.'],['Ben','Why?']]);
 assert.deepEqual(who('[00:00:01] Ann: Hello.\n[00:00:04] Speaker 1: Hello to you.\nUnknown speaker: Tea?\n[00:00:09] Yes, tea.'),[['Ann','Hello.'],['Speaker 1','Hello to you.'],['Unknown speaker','Tea?'],['Unknown speaker','Yes, tea.']]);
 assert.deepEqual(who('Ann: One.\nBen: Two.\nAnn: Three.\nBen: Four.').map(l=>l[0]),['Ann','Ben','Ann','Ben']);
 assert.deepEqual(who('The kettle was warm.\n\n陳師傅：先洗茶。\n\n王:\n再等。'),[[null,'The kettle was warm.'],[null,'陳師傅：先洗茶。'],['王','再等。']]);
});
test('straight marks, blockquotes and a quote put together from different moments find the person',()=>{
 const raw='**Ann:**\n[00:00:01] The river was low that spring.\n\n**Ben:**\n[00:00:05] Really?\n\n**Ann:**\n[00:00:09] Nobody had seen the stones before.\n';
 assert.deepEqual(names(['> "The river was low that spring."'],raw),['Ann']);
 assert.deepEqual(names(['"The river was low that spring. Nobody had seen the stones before."'],raw),['Ann']);
 assert.deepEqual(names(['**Ann:**','The river was low that spring.','## After','The river was low that spring.'],raw),['Ann'],'an interview names its speaker without quote marks');
 assert.deepEqual(names(['**Zoe:** These words are in no recording at all.'],raw),['Zoe']);
});
test('a quote nobody can be put to is handed back, never dropped: no recording, no names in it, or not in it',()=>{
 const q='“The river was low that spring.”',words=[q.slice(1,-1)];
 assert.deepEqual(matchQuotes([q],[]),{voices:[],unknown:words});
 assert.deepEqual(matchQuotes([q],['The river was low that spring. I walked.']),{voices:[],unknown:words},'a recording with no names in it');
 assert.deepEqual(matchQuotes([q],[TALK]),{voices:[],unknown:words});
 assert.deepEqual(matchQuotes(['He liked “raw tea” and nothing else.'],[]),{voices:[],unknown:[]},'two words in quote marks are nobody\'s quote');
 assert.deepEqual(matchQuotes([q],[],['The river was low that spring.']),{voices:[],unknown:[]},'his own words from his own notes');
 assert.deepEqual(matchQuotes([q],[],['Ann said “The river was low that spring.”']).unknown,words,'words he quotes in his notes are somebody\'s');
});
test('the same recording kept twice is asked about once, under the name; a different Speaker 1 still counts',()=>{
 const named='**Ann:** The river was low that spring.',bare='[00:00:01] Speaker 1: The river was low that spring.\n[00:00:09] Speaker 1: Bring the other kettle over here.';
 assert.deepEqual(names(['“The river was low that spring.”'],named,bare),['Ann']);
 assert.deepEqual(names(['“The river was low that spring.” “Bring the other kettle over here.”'],named,bare),['Ann','Speaker 1']);
});
test('a Magazine story is read from its own files; one that cannot be read is not taken for silence',()=>{
 const files={dev:'---\ntype: DEV\n---\n\nplan "not a quote of the piece at all"\n\n---\n\nShe said, "The river was low that spring."\n\n%%photo: "a caption that is not said"%%\n\n---\n',src:'**Ann:** The river was low that spring.'};
 const magazine={projects:{project:id=>{if(id!=='mag-ann')throw Object.assign(Error('no'),{status:404});return {pieces:[{kind:'article',rel:'dev'},{kind:'social',rel:'post'}],vaultRecords:{src:[{rel:'src'}]}};}},read:({path})=>({exists:path in files,text:files[path]??null})};
 const quotedIn=createQuotedVoices({drafts:{quotedMaterial:()=>null},story:id=>storyMaterial(magazine,id)});
 assert.deepEqual(quotedIn('mag-ann').voices.map(v=>[v.name,v.quotes]),[['Ann',['The river was low that spring.']]]);assert.deepEqual(quotedIn('mag-ann').unknown,[]);
 assert.equal(quotedIn('mag-other').looked,false);assert.equal(quotedIn('other').looked,false);
 delete files.src;assert.throws(()=>quotedIn('mag-ann'),/cannot be read/);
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
test('a quote nobody can be put to is shown and holds nothing; an answer under the piece\'s other id is not asked for again',async t=>{
 const f=setup(t),quotedIn=()=>matchQuotes(['“Then we wait.” “Nobody ever wrote these words down.”'],[TALK]),desk=createConsentDesk({dataDir:f.dataDir,quotedIn,aliases:id=>id==='s'?['mag-s']:['s']});
 let d=await desk.read({parentStudyId:'s'});assert.deepEqual(d.quoted.unknown,['Nobody ever wrote these words down.']);assert.equal(d.quoted.pending.length,1);assert.ok(desk.holdFor([{parentStudyId:'mag-s'}]));
 await asAdrian(()=>desk.answerVoice({parentStudyId:'s',operationId:randomUUID(),expectedRevision:d.revision,expectedHash:d.hash,voiceKey:d.quoted.pending[0].key,as:'not-needed',reason:'She agreed'}));
 d=await desk.read({parentStudyId:'mag-s'});assert.deepEqual([d.quoted.pending,d.quoted.settled[0].elsewhere],[[],true]);assert.equal(desk.holdFor([{parentStudyId:'mag-s'}]),null);
});
