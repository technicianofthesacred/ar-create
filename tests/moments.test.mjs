// Moments: a part of a recording marked down to the word, in any idea, in his order, that follows his corrections and is
// never lost quietly. Real server, real correction receipts, invented recordings.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {addRecording, seg} from './helpers/word-recording.mjs';
import {createMoments, follow, momentNow, passageOf} from '../runtime/services/moments.mjs';
import {withActor} from '../runtime/services/actor.mjs';

const repo = path.resolve(import.meta.dirname, '..'), HIS = {actor: 'human:adrian', client: 'ui'};
// The shared helper counts word times from the start of each line; a real recording counts them from its own start.
const at = (start, text) => {const s = seg(start, text); return {...s, words: s.words.map(w => ({...w, start: w.start + start, end: w.end + start}))};};
const TALK = [at(0, 'So the bred is ready.'), at(4, 'You cannot hurry a leaf that is wet.'), at(9, 'Thank you all for listening.')];
async function setup(t) {
  const fixture = syntheticHome(), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  const server = await createServer({dataDir: config.dataDir, publicDir: path.join(repo, 'public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => {await new Promise(r => server.close(r)); fs.rmSync(fixture.dir, {recursive: true, force: true});});
  const url = 'http://127.0.0.1:' + server.address().port, rec = addRecording({dir: config.dataDir, clock: {at: Date.now()}}, {segments: TALK, story: 'Shade'});
  const send = (method, route, body, headers) => new Promise((resolve, reject) => {
    const req = http.request(url + route, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...headers}}, res => {let text = ''; res.on('data', c => text += c); res.on('end', () => resolve({status: res.statusCode, body: text ? JSON.parse(text) : null}));});
    req.on('error', reject); req.end(body ? JSON.stringify(body) : undefined);
  });
  const page = (method, route, body) => send(method, route, body, {Origin: url}), agent = (method, route, body) => send(method, route, body, {'X-AR-Actor': 'agent:codex', 'X-AR-Client': 'http'});
  const act = async (name, body) => {const r = await page('POST', '/api/moments/' + name, {operationId: randomUUID(), ...body}); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body;};
  const idea = async words => (await page('POST', '/api/ideas/add', {operationId: randomUUID(), words, stream: 'Tea'})).body.id;
  const check = async () => (await page('GET', '/api/transcript-check/' + rec.id)).body, read = async (more = '') => (await page('GET', '/api/moments' + more)).body;
  const retype = async (indexes, text) => {const r = await page('POST', '/api/transcript-check/' + rec.id + '/edit', {indexes, text, expected: (await check()).expected}); assert.equal(r.status, 200, JSON.stringify(r.body));};
  return {url, rec, dataDir: config.dataDir, page, agent, act, idea, check, read, retype, file: path.join(config.dataDir, 'moments/moments.json')};
}
const HURRY = {from: [1, 0], to: [1, 4], words: 'You cannot hurry a leaf'};

test('part of a line is marked with its exact words and the exact time they are said, and put in an idea', async t => {
  const f = await setup(t), pot = await f.idea('The pot'); assert.deepEqual((await f.read()).moments, []); assert.ok(!fs.existsSync(f.file), 'reading writes nothing');
  const r = await f.act('mark', {jobId: f.rec.id, ...HURRY, ideaId: pot}), m = r.moments[0];
  assert.deepEqual([m.id, m.words, m.start, m.end, m.exact, m.state, m.recording, m.speaker, m.ideas, m.markedBy], [r.momentId, 'You cannot hurry a leaf', 4, 5.9, true, 'kept', 'Shade', 'Invented speaker', [pot], 'human:adrian']);
  assert.deepEqual([m.from, m.to], [[1, 0], [1, 4]]); assert.deepEqual([r.counts[pot], r.recordings[f.rec.id]], [1, 1]);
  const across = await f.act('mark', {jobId: f.rec.id, from: [0, 4], to: [1, 1], words: 'ready. You cannot'}); assert.equal(across.moments.length, 2, 'from one line into the next, on its own, in no idea');
  const same = await f.act('mark', {jobId: f.rec.id, ...HURRY}); assert.equal(same.momentId, m.id, 'the same words are the same moment'); assert.equal(same.moments.length, 2);
  const journal = fs.readdirSync(f.dataDir, {recursive: true}).filter(n => /^journal/.test(n) && fs.statSync(path.join(f.dataDir, n)).isFile()).map(n => fs.readFileSync(path.join(f.dataDir, n), 'utf8')).join(''); assert.match(journal, /moments\.mark/); assert.doesNotMatch(journal, /cannot hurry/, 'the words stay in the record');
});

test('one moment lives in many ideas, each in his order; out of one, it stays in the others; let go, it comes back to its places', async t => {
  const f = await setup(t), pot = await f.idea('The pot'), leaf = await f.idea('The leaf');
  const a = (await f.act('mark', {jobId: f.rec.id, ...HURRY, ideaId: pot})).momentId, b = (await f.act('mark', {jobId: f.rec.id, from: [2, 0], to: [2, 1], words: 'Thank you', ideaId: pot})).momentId, c = (await f.act('mark', {jobId: f.rec.id, from: [0, 0], to: [0, 1], words: 'So the', ideaId: pot})).momentId;
  const order = async id => (await f.read('?ideaId=' + id)).moments.map(m => m.id); assert.deepEqual(await order(pot), [a, b, c]);
  await f.act('put', {momentId: c, ideaId: pot, before: a}); assert.deepEqual(await order(pot), [c, a, b]); await f.act('put', {momentId: c, ideaId: pot}); assert.deepEqual(await order(pot), [a, b, c]);
  await f.act('put', {momentId: a, ideaId: leaf}); await f.act('take', {momentId: a, ideaId: pot}); assert.deepEqual([await order(pot), await order(leaf)], [[b, c], [a]]);
  await f.act('let-go', {momentId: b}); assert.deepEqual(await order(pot), [c]); await f.act('let-go', {momentId: b, again: true}); assert.deepEqual(await order(pot), [b, c]);
  assert.deepEqual((await f.read('?jobId=' + f.rec.id)).moments.map(m => m.id), [c, a, b], 'a recording has them in the order they are said');
  const none = await f.page('POST', '/api/moments/put', {operationId: randomUUID(), momentId: a, ideaId: 'p-' + randomUUID()}); assert.equal(none.status, 404);
  const gone = await f.page('POST', '/api/moments/put', {operationId: randomUUID(), momentId: a, ideaId: pot, before: randomUUID()}); assert.equal(gone.status, 409);
});

test('a correction inside a moment shows and says so; one beside it changes nothing; the sound stays where it was', async t => {
  const f = await setup(t); await f.act('mark', {jobId: f.rec.id, from: [0, 1], to: [0, 2], words: 'the bred'}); await f.act('mark', {jobId: f.rec.id, from: [1, 2], to: [1, 4], words: 'hurry a leaf'});
  await f.retype([0], 'And so the bread is ready.'); await f.retype([1], 'You really cannot hurry a leaf that is damp.');
  const [one, two] = (await f.read()).moments;
  assert.deepEqual([one.state, one.words, one.marked, one.note, one.start, one.end], ['corrected', 'the bread', 'the bred', 'Corrected since you marked it.', .4, 1.1]);
  assert.deepEqual([two.state, two.words, two.from, two.to, two.note], ['kept', 'hurry a leaf', [1, 3], [1, 5], undefined]);
});

test('words marked again after a correction are the moment he already has, with its exact times', async t => {
  const f = await setup(t), pot = await f.idea('The pot'), first = await f.act('mark', {jobId: f.rec.id, from: [1, 2], to: [1, 4], words: 'hurry a leaf'}); await f.act('mark', {jobId: f.rec.id, from: [0, 1], to: [0, 2], words: 'the bred'});
  await f.retype([0], 'So the bread is ready.'); await f.retype([1], 'You really cannot hurry a leaf that is damp.');
  const again = await f.act('mark', {jobId: f.rec.id, from: [1, 3], to: [1, 5], words: 'hurry a leaf', ideaId: pot}); assert.equal(again.momentId, first.momentId); assert.equal(again.moments.length, 2);
  const m = again.moments.find(x => x.id === first.momentId); assert.deepEqual([m.start, m.end, m.exact, m.ideas], [first.moments[0].start, first.moments[0].end, true, [pot]]);
  const bread = await f.act('mark', {jobId: f.rec.id, from: [0, 1], to: [0, 2], words: 'the bread'}); assert.equal(bread.moments.length, 2, 'the corrected words themselves too');
  assert.equal((await f.act('mark', {jobId: f.rec.id, from: [1, 2], to: [1, 5], words: 'cannot hurry a leaf'})).moments.length, 3, 'a wider stretch is its own moment');
});

test('only he marks, places and lets go, on the page; anyone reads; a stale reading marks nothing', async t => {
  const f = await setup(t), body = () => ({operationId: randomUUID(), jobId: f.rec.id, ...HURRY});
  assert.equal((await f.agent('POST', '/api/moments/mark', body())).status, 403); assert.equal((await f.agent('GET', '/api/moments')).status, 200);
  await f.retype([1], 'You cannot rush a leaf that is wet.'); const stale = await f.page('POST', '/api/moments/mark', body()); assert.equal(stale.status, 409); assert.match(stale.body.error, /changed since you read them/); assert.ok(!fs.existsSync(f.file));
  for (const bad of [{from: [1, 4], to: [1, 0]}, {from: [0], to: [1, 0]}, {from: [0, 0], to: [90, 0]}, {from: [0, 40], to: [1, 0]}, {ideaId: 'nothing'}]) {const r = await f.page('POST', '/api/moments/mark', {...body(), ...bad}); assert.ok([400, 404].includes(r.status), JSON.stringify([bad, r.body]));}
  const once = {operationId: randomUUID(), jobId: f.rec.id, from: [2, 0], to: [2, 1], words: 'Thank you'}; await f.page('POST', '/api/moments/mark', once); const twice = await f.page('POST', '/api/moments/mark', once); assert.equal(twice.body.replayed, true); assert.equal(twice.body.moments.length, 1);
  assert.equal((await f.page('POST', '/api/moments/mark', {...once, words: 'Thank'})).status, 409);
});

test('where words went after a correction, and what is said when a place cannot be followed', () => {
  const w = s => s.split(' ');
  assert.deepEqual(follow(w('a b c d'), w('x a b c d'), 1, 3), [2, 4]); assert.deepEqual(follow(w('a b c d'), w('a B c d'), 1, 2), [1, 2]); assert.deepEqual(follow(w('a b'), w('a x y'), 1, 2), [1, 3]);
  assert.deepEqual(follow(w('a b c'), w('a b new c'), 0, 2), [0, 2], 'a word added after it is not in it'); assert.deepEqual(follow(w('a b c d e'), w('a b x c d y e'), 1, 4), [1, 5]); assert.equal(follow(w('a b c'), w('a c'), 1, 2), null); assert.deepEqual(follow(w('a b c'), w('x y z'), 0, 3), [0, 3]);
  const line = (index, start, text, more = {}) => ({index, start, end: start + 2, speaker: 'a', text, shown: text, ...more}), view = {segments: [line(0, 0, 'One two.'), line(1, 2, 'three four')], speakers: [{id: 'a', name: null}], leftOut: []};
  const m = {id: 'm', jobId: 'j', markedAt: '', markedBy: '', ...passageOf(view, [0, 1], [1, 0])}; assert.deepEqual([m.words, m.exact, m.speaker], ['two. three', false, 'Speaker 1']); assert.ok(m.start > 0 && m.start < 2 && m.end > 2 && m.end < 4, 'without word times it is reckoned inside its lines, and said to be');
  assert.equal(momentNow(m, null).state, 'unreadable'); assert.equal(momentNow(m, {...view, segments: [line(0, 0, 'One two.'), line(1, 3, 'three four')]}).state, 'remade');
  assert.deepEqual([momentNow(m, {...view, leftOut: [1]}).words, momentNow(m, {...view, leftOut: [1]}).state], ['two.', 'corrected']); const out = momentNow(m, {...view, leftOut: [0, 1]}); assert.deepEqual([out.state, out.words], ['taken-out', 'two. three']);
});

test('a record that cannot be read is left as it is', async t => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync('/tmp'), 'moments-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const view = {segments: [{index: 0, start: 0, end: 2, speaker: null, text: 'One two.', shown: 'One two.'}], speakers: [], leftOut: []}, moments = createMoments({dataDir: dir, transcript: () => view, ideas: async () => []});
  await withActor(HIS, () => moments.mark({operationId: randomUUID(), jobId: randomUUID(), from: [0, 0], to: [0, 0], words: 'One'}));
  const file = path.join(dir, 'moments/moments.json'); fs.writeFileSync(file, '{"schema":"something else"}');
  await assert.rejects(moments.read(), /left as it is/); assert.equal(fs.readFileSync(file, 'utf8'), '{"schema":"something else"}');
});

test('groups are his, with his own names; a moment is in many; one let go comes back whole, and an older record still reads', async t => {
  const f = await setup(t), a = (await f.act('mark', {jobId: f.rec.id, ...HURRY})).momentId, b = (await f.act('mark', {jobId: f.rec.id, from: [2, 0], to: [2, 1], words: 'Thank you'})).momentId;
  const old = JSON.parse(fs.readFileSync(f.file, 'utf8')); assert.equal(old.groups, undefined); assert.deepEqual((await f.read()).groups, []);
  const wet = (await f.act('group', {name: '  Slowing   down ', momentId: a})).id, end = (await f.act('group', {name: 'Endings'})).id; await f.act('group-put', {groupId: wet, momentId: b, before: a}); await f.act('group-put', {groupId: end, momentId: b});
  const now = async () => Object.fromEntries((await f.read()).groups.map(g => [g.name, g.moments])); assert.deepEqual(await now(), {'Slowing down': [b, a], Endings: [b]});
  assert.equal((await f.page('POST', '/api/moments/group', {operationId: randomUUID(), name: 'endings'})).status, 409); await f.act('group', {groupId: end, name: 'Last words'});
  await f.act('let-go', {momentId: b}); assert.deepEqual(await now(), {'Slowing down': [a], 'Last words': []}); await f.act('let-go', {momentId: b, again: true}); assert.deepEqual((await now())['Slowing down'], [b, a]);
  await f.act('group-let-go', {groupId: wet}); assert.deepEqual(Object.keys(await now()), ['Last words']); assert.equal((await f.read()).moments.length, 2, 'its moments stay'); await f.act('group-let-go', {groupId: wet, again: true}); await f.act('group-take', {groupId: wet, momentId: b}); assert.deepEqual((await now())['Slowing down'], [a]);
});

test('two moments are linked once, whichever way round, with his reason; a link taken away comes back', async t => {
  const f = await setup(t), a = (await f.act('mark', {jobId: f.rec.id, ...HURRY})).momentId, b = (await f.act('mark', {jobId: f.rec.id, from: [2, 0], to: [2, 1], words: 'Thank you'})).momentId;
  const id = (await f.act('link', {momentId: a, otherId: b})).id; assert.equal((await f.act('link', {momentId: b, otherId: a, why: 'Both are about waiting.'})).id, id); assert.deepEqual((await f.read()).links, [{id, a, b, why: 'Both are about waiting.'}]);
  await f.act('unlink', {linkId: id}); assert.deepEqual((await f.read()).links, []); await f.act('unlink', {linkId: id, again: true}); assert.equal((await f.read()).links.length, 1);
  assert.equal((await f.page('POST', '/api/moments/link', {operationId: randomUUID(), momentId: a, otherId: a})).status, 400);
});

test('an assistant suggests with a reason and changes nothing; he keeps it or not, and a no is not asked again', async t => {
  const f = await setup(t), pot = await f.idea('The pot'), a = (await f.act('mark', {jobId: f.rec.id, ...HURRY})).momentId, b = (await f.act('mark', {jobId: f.rec.id, from: [2, 0], to: [2, 1], words: 'Thank you'})).momentId;
  const suggest = body => f.agent('POST', '/api/moments/suggest', {operationId: randomUUID(), ...body}), answer = (suggestionId, keep) => f.act('answer', {suggestionId, keep});
  assert.equal((await suggest({kind: 'link', momentId: a, otherId: b})).status, 400, 'no reason'); assert.equal((await f.agent('POST', '/api/moments/group', {operationId: randomUUID(), name: 'Mine'})).status, 403);
  const link = await suggest({kind: 'link', momentId: a, otherId: b, why: 'Both wait.'}); assert.equal(link.status, 200, JSON.stringify(link.body)); assert.deepEqual([link.body.links, link.body.suggestions.length, link.body.suggestions[0].by], [[], 1, 'agent:codex']); assert.equal((await suggest({kind: 'link', momentId: b, otherId: a, why: 'Again.'})).status, 409);
  await answer(link.body.id, false); assert.deepEqual([(await f.read()).links, (await f.read()).suggestions], [[], []]); assert.equal((await suggest({kind: 'link', momentId: a, otherId: b, why: 'Please.'})).status, 409, 'he said no');
  const group = (await suggest({kind: 'group', name: 'Patience', momentIds: [a, b], why: 'Both wait.'})).body.id, idea = (await suggest({kind: 'idea', momentId: a, ideaId: pot, why: 'It is about the leaf in the pot.'})).body.id; assert.equal((await f.agent('POST', '/api/moments/answer', {operationId: randomUUID(), suggestionId: group, keep: true})).status, 403);
  await answer(group, true); const r = await answer(idea, true); assert.deepEqual([r.groups.map(g => [g.name, g.moments]), r.moments.find(m => m.id === a).ideas, r.suggestions], [[['Patience', [a, b]]], [pot], []]);
  await f.act('answer', {suggestionId: link.body.id, again: true}); assert.equal((await f.read()).suggestions.length, 1);
});
