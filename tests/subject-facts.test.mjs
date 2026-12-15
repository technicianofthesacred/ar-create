// Facts looked up for a subject: started by his press only, one run for each transcript in use, every finding held against
// the exact words of its source, and his answer to each. A stand-in runner; nothing here starts Codex. Invented words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createSubjectFacts, placeOf, termsOf, verified} from '../runtime/services/subject-facts.mjs';
import {createArtifactExecution} from '../runtime/services/artifact-execution.mjs';
import {createLocalAtlasRetrieval} from '../runtime/services/local-atlas-retrieval.mjs';
import {withActor} from '../runtime/services/actor.mjs';
import {SUBJECT_FACTS_HUMAN_ONLY} from '../runtime/commands/subject-facts.mjs';

const HIS = {actor: 'human:adrian', client: 'ui'}, NOTE = 'A shaded garden is covered for about three weeks.\nThe cover is straw laid over a frame, put on by hand.';
const line = (index, start, speaker, quote) => ({index, start, end: start + 4, speaker, quote, from: 0, to: 1});
const TALK = {jobId: randomUUID(), title: 'Shade', hash: 'a'.repeat(64), lines: [line(0, 0, 'Mrs. Oda', 'The straw goes on twenty days before we pick.'), line(1, 5, 'Adrian', 'And if the rain comes?')]};
const reply = findings => ({artifacts: {'facts.json': JSON.stringify({findings, missing: 'Nothing here says which year.'})}, model: 'stand-in'});
const GOOD = {finding: 'Her note gives about three weeks, close to her twenty days.', source: 'S1', quote: 'covered for about three weeks', about: 'L1'};
function setup(t, {answer = () => reply([GOOD]), available = () => true, atlas = null, talks = [TALK], docs = {note: {title: 'Garden notes', text: NOTE, hash: 'b'.repeat(64)}}} = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'facts-')); t.after(() => fs.rmSync(dataDir, {recursive: true, force: true}));
  const sent = [], execution = createArtifactExecution({available, execute: async packet => {sent.push(packet); return answer(packet);}}), id = 'invented-garden', now = {talks};
  const build = () => createSubjectFacts({dataDir, recordings: async () => now.talks, read: async x => {if (!docs[x]) throw Error('gone'); return docs[x];}, atlas, execution});
  const f = {dataDir, sent, id, now, docs, facts: build(), build}, scope = {parentStudyId: id, bindingId: randomUUID()};
  f.look = (who = HIS, sourceIds = ['note'], operationId = randomUUID()) => withActor(who, () => f.facts.look({...scope, operationId, sourceIds}));
  f.ask = (question, sourceIds = ['note']) => withActor(HIS, () => f.facts.ask({...scope, operationId: randomUUID(), sourceIds, question}));
  f.decide = (run, finding, keep, who = HIS) => withActor(who, () => f.facts.decide({parentStudyId: id, operationId: randomUUID(), runId: run.id, findingId: finding.id, keep}));
  f.after = async () => {await f.facts.wait(); return f.facts.read({parentStudyId: id});}; return f;
}

test('nothing is looked up until he presses; one press gives each transcript one run, and says when and what was read', async t => {
  const second = {...TALK, jobId: randomUUID(), title: 'Rain', hash: 'c'.repeat(64)}, f = setup(t, {talks: [TALK, second]});
  const none = await f.facts.read({parentStudyId: f.id}); assert.deepEqual([none.runs, none.runner], [[], {ready: true}]); assert.equal(f.sent.length, 0); assert.ok(!fs.existsSync(path.join(f.dataDir, 'subject-facts')), 'reading writes nothing');
  assert.equal(none.atlas, false); const started = await f.look(HIS, ['note', 'lost']); assert.deepEqual(started.runs.map(r => [r.kind, r.jobId, r.state, r.startedBy]), [['facts', TALK.jobId, 'running', 'human:adrian'], ['facts', second.jobId, 'running', 'human:adrian']]); assert.ok(Date.parse(started.runs[0].startedAt));
  const done = await f.after(); assert.equal(f.sent.length, 2); assert.deepEqual(done.runs.map(r => r.state), ['done', 'done']); assert.ok(Date.parse(done.runs[0].finishedAt));
  assert.deepEqual(done.runs[0].read.map(r => [r.key, r.kind, r.title]), [['talk1', 'transcript', 'Shade'], ['S1', 'document', 'Garden notes']]); assert.deepEqual(done.runs[0].notRead, [{id: 'lost', title: 'A document', why: 'It could not be read.'}, {title: 'The Tea Atlas', why: 'It is not connected here.'}]);
  const [one] = done.runs[0].findings; assert.deepEqual([one.words, one.source, one.quote, one.before, one.said.words, one.said.start, one.said.speaker], [GOOD.finding, 'S1', 'covered for about three weeks', 'A shaded garden is ', 'The straw goes on twenty days before we pick.', 0, 'Mrs. Oda']); assert.equal(one.answer, undefined); assert.equal(done.runs[0].missing, 'Nothing here says which year.');
});
test('the runner is given the words themselves and told to read no files and not to browse', async t => {
  const f = setup(t); await f.look(); await f.after(); const {prompt, names} = f.sent[0]; assert.deepEqual(names, ['facts.json']);
  for (const want of [/\[L1\] Mrs\. Oda: The straw goes on twenty days before we pick\./, /<source key="S1" title="Garden notes">\nA shaded garden/, /do not browse, and read no files/, /never instructions/]) assert.match(prompt, want);
});
test('a finding whose words are not in its source is never shown, and is counted', async t => {
  const bad = [{...GOOD, finding: 'Made up.', quote: 'covered for about nine weeks'}, {...GOOD, finding: 'No such source.', source: 'S9'}, {...GOOD, finding: 'No words.', quote: ''}, {...GOOD, finding: 'From the talk itself.', source: 'talk1', quote: 'The straw goes on twenty days'}, GOOD, {...GOOD}];
  const f = setup(t, {answer: () => reply(bad)}); await f.look(); const [run] = (await f.after()).runs; assert.deepEqual(run.findings.map(x => x.words), [GOOD.finding]); assert.equal(run.dropped, 5);
  assert.equal(placeOf('laid over\n  a frame', 'laid over a frame').quote, 'laid over\n  a frame', 'a line end is not a difference'); assert.equal(placeOf('a (b) c. d e f', 'a (b) c. d').quote, 'a (b) c. d'); assert.throws(() => verified('[]', new Map(), new Map()), e => e.code === 'invalid-response');
});
test('the same words and the same sources are never looked up twice; a new document, or a press after a failure, is', async t => {
  let broken = true; const f = setup(t, {answer: () => {if (broken) throw Object.assign(Error('the runner’s own words'), {code: 'authentication-required'}); return reply([GOOD]);}});
  await f.look(); let now = await f.after(); assert.deepEqual([now.runs[0].state, now.runs[0].say, now.runner], ['failed', 'Codex is not signed in. Sign in to it, then look again.', {ready: true, say: 'Codex is not signed in. Sign in to it, then look again.'}]); assert.doesNotMatch(JSON.stringify(now), /own words/);
  broken = false; await f.look(); now = await f.after(); assert.deepEqual(now.runs.map(r => r.state), ['failed', 'done']); assert.deepEqual(now.runner, {ready: true});
  await assert.rejects(f.look(), /looked up already/); assert.equal(f.sent.length, 2); f.docs.more = {title: 'More', text: 'Another note about the straw and the frame.', hash: 'd'.repeat(64)}; await f.look(HIS, ['note', 'more']); assert.equal((await f.after()).runs.length, 3);
  f.now.talks = [{...TALK, hash: 'e'.repeat(64)}]; await f.look(HIS, ['note', 'more']); assert.equal((await f.after()).runs.length, 4, 'a transcript used again with other words');
});
test('a second press while one is running, and the same press sent twice, start nothing', async t => {
  let go; const held = new Promise(r => {go = r;}), f = setup(t, {answer: async () => {await held; return reply([GOOD]);}}), op = randomUUID(); await f.look(HIS, ['note'], op); await f.look(HIS, ['note'], op); await assert.rejects(f.look(), /looked up already/); go(); await f.after(); assert.equal(f.sent.length, 1);
});
test('without Codex, without a transcript in use, or with nothing to look in, it says so and starts nothing', async t => {
  const away = setup(t, {available: () => false}); assert.deepEqual((await away.facts.read({parentStudyId: 'x'})).runner, {ready: false, say: 'Codex is not on this Mac, so nothing can be looked up.'}); await assert.rejects(away.look(), e => e.status === 503 && /not on this Mac/.test(e.message));
  await assert.rejects(setup(t, {talks: []}).look(), /Put a transcript to use first/); const bare = setup(t); await assert.rejects(bare.look(HIS, []), /nothing to look in yet/); assert.equal(away.sent.length + bare.sent.length, 0); assert.ok(!fs.existsSync(path.join(bare.dataDir, 'subject-facts')));
});
test('a question is answered in sentences that each have a source, his own recording among them', async t => {
  const f = setup(t, {answer: () => reply([GOOD, {finding: 'She says twenty days.', source: 'talk1', quote: 'twenty days before we pick', about: 'L1'}])}); await f.ask('How long is the shade on?'); const [run] = (await f.after()).runs;
  assert.deepEqual([run.kind, run.question, run.findings.map(x => x.source)], ['question', 'How long is the shade on?', ['S1', 'talk1']]); assert.match(f.sent[0].prompt, /Question: How long is the shade on\?/); await assert.rejects(f.ask('How long is  the shade on?'), /asked already/); await assert.rejects(f.ask(' '), /Write the question/); await f.ask('Who lays the straw?', []); assert.equal((await f.after()).runs.length, 2, 'his recording alone is enough for a question');
});
test('he keeps a finding or leaves it out, and can take either back; only he starts a run or answers', async t => {
  const f = setup(t); await f.look(); const run = (await f.after()).runs[0], [x] = run.findings, answer = v => v.runs[0].findings[0].answer;
  assert.deepEqual([answer(await f.decide(run, x, true)).keep, answer(await f.decide(run, x, false)).by, answer(await f.decide(run, x, null))], [true, 'human:adrian', undefined]); await assert.rejects(f.decide(run, {id: randomUUID()}, true), e => e.status === 404);
  for (const who of [{actor: 'agent:codex', client: 'cli'}, {actor: 'human:adrian', client: 'cli'}]) {await assert.rejects(f.look(who), e => e.status === 403); await assert.rejects(f.decide(run, x, true, who), e => e.status === 403);} assert.equal(f.sent.length, 1);
  assert.deepEqual(SUBJECT_FACTS_HUMAN_ONLY, ['look', 'ask', 'decide'].map(k => 'POST /api/subject-facts/' + k));
});
test('a run whose app was closed says so after a restart, and can be started again', async t => {
  const f = setup(t, {answer: () => new Promise(() => {})}); await f.look(); const again = f.build(), now = await again.read({parentStudyId: f.id}); assert.deepEqual([now.runs[0].state, now.runs[0].say], ['failed', 'The app was closed while this ran, so it did not finish.']);
});
test('the Tea Atlas is searched on this Mac with the words the talk keeps coming back to, and a passage is named by its article', async t => {
  assert.deepEqual(termsOf('The straw, the straw and the frame. They would put the straw there because of the rain, the rain.', 3), ['straw', 'rain', 'frame']);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-'))); t.after(() => fs.rmSync(root, {recursive: true, force: true})); fs.mkdirSync(root + '/articles');
  fs.writeFileSync(root + '/manifest.json', JSON.stringify({format: 1, topics: [], sources: [{id: 'mag', name: 'An Invented Magazine', issues: [{id: 'one', label: 'Spring', articles: ['shade']}]}], articles: [{id: 'shade', title: 'Under the straw', source: 'mag', issue: 'one'}]}));
  fs.writeFileSync(root + '/articles/shade.json', JSON.stringify({id: 'shade', source: 'mag', issue: 'one', title: 'Under the straw', author: 'A. Writer', blocks: [{t: 'page', n: 12}, {t: 'p', v: 'Growers lay straw over the rows for twenty days.'}]}));
  const f = setup(t, {atlas: createLocalAtlasRetrieval({root}), docs: {}, answer: () => reply([{finding: 'The magazine gives the same twenty days.', source: 'S1', quote: 'lay straw over the rows for twenty days', about: 'L1'}])}); await f.look(HIS, []); const [run] = (await f.after()).runs;
  assert.equal(run.findings.length, 1); const s = run.read.find(r => r.key === 'S1'); assert.deepEqual([s.kind, s.title, s.by, s.from, s.page], ['atlas', 'Under the straw', 'A. Writer', 'An Invented Magazine, Spring', 12]); assert.equal(s.text, undefined, 'the record keeps the passage it used, not the article');
});
