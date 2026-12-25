// The living page of a subject (runtime/services/story-page.mjs): assistants turn it, he answers it, and a story line is
// either a place in a recording whose words are said there, or his exact words carried in by a named assistant. Real server,
// invented recordings.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {run} from '../agents/cli/ar-create.mjs';
import {addRecording, seg} from './helpers/word-recording.mjs';
import {saidWords, within} from '../runtime/services/story-page.mjs';
import {MOMENTS, STORY_RECORDINGS, STORY_SUBJECT, seedStoryRecordings} from '../scripts/demo-story.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const TALK = [seg(0, 'I kept asking what she does in those twenty days.'), seg(5, 'The answer was nothing. She watches.'), seg(9, 'It tastes like something that was not rushed.')];
async function setup(t, {demo = false} = {}) {
  const fixture = syntheticHome(), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  if (demo) seedStoryRecordings(config.dataDir);
  const server = await createServer({dataDir: config.dataDir, publicDir: path.join(repo, 'public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => {await new Promise(r => server.close(r)); fs.rmSync(fixture.dir, {recursive: true, force: true});});
  const url = 'http://127.0.0.1:' + server.address().port, rec = addRecording({dir: config.dataDir, clock: {at: Date.now()}}, {segments: TALK, story: 'Shade'});
  const send = (method, route, body, headers) => new Promise((resolve, reject) => {
    const req = http.request(url + route, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...headers}}, res => {let text = ''; res.on('data', c => text += c); res.on('end', () => resolve({status: res.statusCode, body: text ? JSON.parse(text) : null}));});
    req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
  const his = (method, route, body) => send(method, route, body, {Origin: url}), as = actor => (method, route, body) => send(method, route, body, {'X-AR-Actor': actor, 'X-AR-Client': 'http'}), agent = as('agent:claude-code');
  const page = id => his('GET', '/api/story-page?parentStudyId=' + id).then(r => r.body);
  const turn = async (id, change, who = agent) => {const now = await page(id); return who('POST', '/api/story-page/turn', {parentStudyId: id, operationId: randomUUID(), expectedRevision: now.revision, expectedHash: now.hash, ...change});};
  const answer = (id, input, who = his) => who('POST', '/api/story-page/answer', {parentStudyId: id, operationId: randomUUID(), ...input});
  return {url, rec, dataDir: config.dataDir, send, his, agent, as, page, turn, answer, file: id => path.join(config.dataDir, 'story-pages', id + '.json')};
}

test('words are his when they are said at that place, in order, with nothing added', () => {
  assert.deepEqual(saidWords('It’s  “Twenty” days, not 19!'), ['its', 'twenty', 'days', 'not', '19']);
  assert.ok(within('the answer was nothing', 'The answer was nothing. She watches.')); assert.ok(within('She watches', 'The answer was nothing. She watches.'));
  assert.ok(!within('The answer was she watches', 'The answer was nothing. She watches.'), 'no word may be skipped'); assert.ok(!within('She watches closely', 'She watches.')); assert.ok(!within('', 'She watches.'));
});

test('a new page is empty and reading it writes nothing; an assistant turns it and the page says who and what', async t => {
  const f = await setup(t), id = 'shade';
  const none = await f.page(id); assert.deepEqual([none.revision, none.about, none.now, none.story.lines, none.becomes, none.spokenCount], [0, null, null, [], [], 0]); assert.ok(!fs.existsSync(f.file(id)));
  const one = await f.turn(id, {about: 'A garden where the main work is waiting.', lines: [{jobId: f.rec.id, indexes: [0, 1]}]}); assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.equal(one.body.about.words, 'A garden where the main work is waiting.'); assert.equal(one.body.about.by, 'agent:claude-code');
  assert.deepEqual(one.body.story.lines.map(l => [l.words, l.from.jobId, l.from.indexes, l.from.start, l.from.speaker]), [['I kept asking what she does in those twenty days. The answer was nothing. She watches.', f.rec.id, [0, 1], 0, 'Invented speaker']]);
  assert.deepEqual(one.body.story.fresh, [], 'the first lines are not marked as new'); assert.equal(one.body.story.words, 16);
  const two = await f.turn(id, {lines: [{jobId: f.rec.id, indexes: [0, 1]}, {jobId: f.rec.id, indexes: [2], words: 'it tastes like something that was not rushed'}], now: {kicker: 'From what you just said', question: 'Which opening sounds like you?', pick: true, panels: [{label: 'starts with you', jobId: f.rec.id, indexes: [0]}, {label: 'a fact', face: 'plain', words: 'Shade goes on for about three weeks.'}], hint: 'Say A or B.'}});
  assert.equal(two.status, 200, JSON.stringify(two.body));
  assert.equal(two.body.story.lines[0].id, one.body.story.lines[0].id, 'a line that stays keeps its id'); assert.deepEqual(two.body.story.fresh, [two.body.story.lines[1].id]); assert.equal(two.body.story.since, one.body.story.lines[0].addedAt);
  assert.deepEqual(two.body.now.panels.map(p => [p.key, p.label, p.words, p.face, !!p.from]), [['A', 'starts with you', 'I kept asking what she does in those twenty days.', 'voice', true], ['B', 'a fact', 'Shade goes on for about three weeks.', 'plain', false]]);
  assert.deepEqual([two.body.now.layout, two.body.now.pick, two.body.now.shownBy, two.body.now.answers], ['words', true, 'agent:claude-code', []]);
  const notes = fs.readdirSync(f.dataDir, {recursive: true}).filter(n => /^journal/.test(n) && fs.statSync(path.join(f.dataDir, n)).isFile()).map(n => fs.readFileSync(path.join(f.dataDir, n), 'utf8')).join(''); assert.match(notes, /story-page\.turn/); assert.doesNotMatch(notes, /kept asking/, 'the journal names the change; the words stay in the record');
});

test('a line that is not what was said is refused, and so is one with no place and no carrier', async t => {
  const f = await setup(t), id = 'shade';
  for (const [lines, status, say] of [
    [[{jobId: f.rec.id, indexes: [1], words: 'The answer was always nothing.'}], 409, /not the words said at that place/],
    [[{words: 'A line with no place.'}], 400, /jobId and indexes.*dictated:true/],
    [[{jobId: f.rec.id, indexes: [0, 2]}], 400, /follow each other/], [[{jobId: f.rec.id, indexes: [9]}], 404, /not in this transcript/], [[{jobId: randomUUID(), indexes: [0]}], 404, /no transcript/],
    [[{jobId: f.rec.id, indexes: [0], dictated: true}], 400, /Leave dictated out/], [[{words: 'An em dash — here.', dictated: true}], 400, /em dash/],
  ]) {const r = await f.turn(id, {lines}); assert.equal(r.status, status, JSON.stringify(r.body)); assert.match(r.body.error, say);}
  assert.equal((await f.page(id)).revision, 0, 'nothing was changed');
  const carried = await f.turn(id, {lines: [{words: 'I met this tea in a shop with no sign.', dictated: true}]}); assert.equal(carried.status, 200, JSON.stringify(carried.body));
  assert.deepEqual([carried.body.story.lines[0].dictated, carried.body.story.lines[0].carriedBy, carried.body.story.lines[0].from], [true, 'agent:claude-code', undefined]);
  const again = await f.turn(id, {lines: [{words: 'I met this tea in a shop with no sign.', dictated: true}]}, f.as('agent:chatgpt')); assert.equal(again.body.story.lines[0].carriedBy, 'agent:claude-code', 'who carried it first stays');
  const job = await f.turn(id, {lines: [{words: 'Made up by a schedule.', dictated: true}]}, f.as('cron:nightly')); assert.equal(job.status, 403); assert.match(job.body.error, /cannot carry his words/);
});

test('the page is turned on what was read: a stale turn is refused, a repeated one counts once', async t => {
  const f = await setup(t), id = 'shade', read = await f.page(id), body = {parentStudyId: id, operationId: randomUUID(), expectedRevision: read.revision, expectedHash: read.hash, about: 'First.'};
  assert.equal((await f.agent('POST', '/api/story-page/turn', body)).status, 200); const twice = await f.agent('POST', '/api/story-page/turn', body); assert.deepEqual([twice.status, twice.body.replayed, twice.body.revision], [200, true, 1]);
  const stale = await f.agent('POST', '/api/story-page/turn', {...body, operationId: randomUUID(), about: 'Second.'}); assert.equal(stale.status, 409); assert.match(stale.body.error, /changed since you read it/);
  assert.equal((await f.agent('POST', '/api/story-page/turn', {...body, about: 'Another.'})).status, 409, 'an operationId belongs to one change');
  for (const bad of [{}, {now: {question: 'Q', layout: 'grid'}}, {now: {question: 'Q', panels: [1, 2, 3, 4, 5].map(n => ({words: 'w' + n}))}}, {now: {question: 'Q', layout: 'clips', panels: [{words: 'no place'}]}}, {becomes: [{kind: 'reel', title: 'x'}]}, {becomes: [{kind: 'post', title: 'x', link: 'https://example.com'}]}, {extra: 1}]) assert.equal((await f.turn(id, bad)).status, 400, JSON.stringify(bad));
});

test('only he answers, in the app: a choice, what he spoke, or skip; the page keeps what he said about the subject', async t => {
  const f = await setup(t), id = 'shade';
  const shown = (await f.turn(id, {now: {question: 'Which cover feels right?', layout: 'covers', panels: [{words: 'Then we wait.', tone: 'dark'}, {words: 'She watches.', jobId: f.rec.id, indexes: [1]}, {words: 'Twenty days.'}]}})).body.now;
  assert.deepEqual(shown.panels.map(p => [p.key, p.tone]), [['A', 'dark'], ['B', 'light'], ['C', 'warm']]);
  const no = await f.answer(id, {momentId: shown.id, choice: 'B'}, f.agent); assert.equal(no.status, 403);
  assert.equal((await f.answer(id, {momentId: shown.id, choice: 'D'})).status, 400); assert.equal((await f.answer(id, {momentId: shown.id})).status, 400); assert.equal((await f.answer(id, {momentId: randomUUID(), choice: 'A'})).status, 409, 'the page moved on');
  await f.answer(id, {momentId: shown.id, choice: 'A'}); const chose = await f.answer(id, {momentId: shown.id, choice: 'B'}); assert.equal(chose.status, 200, JSON.stringify(chose.body));
  assert.deepEqual(chose.body.now.answers.map(a => [a.choice, a.by]), [['B', 'human:adrian']], 'one choice stands');
  const spoke = await f.answer(id, {momentId: shown.id, recording: 'some-library-source'}); assert.equal(spoke.status, 200, JSON.stringify(spoke.body));
  assert.deepEqual([spoke.body.spokenCount, spoke.body.spoken[0].sourceId, spoke.body.spoken[0].momentId, spoke.body.spoken[0].heard.state, spoke.body.now.answers.at(-1).heard.state], [1, 'some-library-source', shown.id, 'saved', 'saved']);
  assert.equal((await f.answer(id, {recording: 'some-library-source'})).status, 409, 'the same recording is not noted twice');
  // The assistant has read it and brings the next thing: what was answered moves behind the page.
  const next = await f.turn(id, {now: {question: 'Tell me about the first cup.'}}); assert.deepEqual([next.body.now.layout, next.body.now.panels, next.body.past.length, next.body.past[0].answers.length], ['ask', [], 1, 2]);
  const late = await f.answer(id, {momentId: shown.id, recording: 'said-as-the-page-moved'}); assert.equal(late.status, 200, 'what he spoke is kept even when the page moved on'); assert.equal(late.body.spokenCount, 2); assert.equal(late.body.now.answers.length, 0);
  const skip = await f.answer(id, {momentId: next.body.now.id, skip: true}); assert.equal(skip.body.now.answers[0].skipped, true);
  const gone = await f.turn(id, {now: null}); assert.equal(gone.body.now, null); const free = await f.answer(id, {recording: 'with-nothing-waiting'}); assert.equal(free.body.spokenCount, 3);
});

test('what it becomes: a post in words, and a video that is places in his recordings with their own times', async t => {
  const f = await setup(t), id = 'shade';
  const made = await f.turn(id, {becomes: [{kind: 'post', title: 'A short post', words: 'She watches.\n\nIt tastes like something that was not rushed.'}, {kind: 'video', title: 'In your voice', clips: [{jobId: f.rec.id, indexes: [1]}, {jobId: f.rec.id, indexes: [2], words: 'It tastes like something'}]}, {kind: 'article', title: 'The article', link: '#/read/shade?piece=abc'}]});
  assert.equal(made.status, 200, JSON.stringify(made.body)); const [post, video, article] = made.body.becomes;
  assert.deepEqual([post.kind, post.by, video.clips.length, video.clips[1].words, video.clips[0].from.start, video.seconds, article.link], ['post', 'agent:claude-code', 2, 'It tastes like something', 5, Math.round(TALK[1].end - 5 + TALK[2].end - 9), '#/read/shade?piece=abc']);
  const kept = await f.turn(id, {becomes: [{id: post.id, kind: 'post', title: 'A short post', words: post.words}]}, f.as('agent:chatgpt')); assert.deepEqual([kept.body.becomes.length, kept.body.becomes[0].id, kept.body.becomes[0].by, kept.body.becomes[0].at], [1, post.id, 'agent:claude-code', post.at], 'one left as it was keeps who made it');
  assert.equal((await f.turn(id, {becomes: [{kind: 'video', title: 'x', clips: [{jobId: f.rec.id, indexes: [1], words: 'Words never said.'}]}]})).status, 409); assert.equal((await f.turn(id, {becomes: [{id: randomUUID(), kind: 'post', title: 'x'}]})).status, 404);
});

test('the command line reads the page and turns it; the demo holds the three moments of the drawing', async t => {
  const f = await setup(t, {demo: true}), base = ['--url', f.url, '--actor', 'agent:codex'], cli = async (args, input) => {const r = await run([...base, ...args, ...(input ? ['--input', '-'] : [])], input ? {stdin: async () => JSON.stringify(input)} : {}); return {code: r.exitCode, out: r.result};};
  const read = await cli(['story', 'page', STORY_SUBJECT]); assert.equal(read.code, 0); assert.equal(read.out.revision, 0);
  for (const [name, m] of Object.entries(MOMENTS)) {
    const now = (await cli(['story', 'page', STORY_SUBJECT])).out, turned = await cli(['story', 'turn'], {parentStudyId: STORY_SUBJECT, expectedRevision: now.revision, expectedHash: now.hash, lines: m.lines[1], now: m.now, ...(m.becomes ? {becomes: m.becomes} : {})});
    assert.equal(turned.code, 0, name + ': ' + JSON.stringify(turned.out)); assert.equal(turned.out.now.question, m.now.question); assert.equal(turned.out.updatedBy, 'agent:codex');
  }
  const last = (await cli(['story', 'page', STORY_SUBJECT])).out; assert.deepEqual(last.now.panels.map(p => p.words), ['Then we wait.', 'Twenty days, not nineteen.', 'She watches.']); assert.equal(last.becomes[1].clips.length, 4); assert.equal(STORY_RECORDINGS.length, 2);
  const stale = await cli(['story', 'turn'], {parentStudyId: STORY_SUBJECT, expectedRevision: 0, expectedHash: read.out.hash, about: 'Late.'}); assert.equal(stale.code, 3, 'a stale turn is a conflict');
});
