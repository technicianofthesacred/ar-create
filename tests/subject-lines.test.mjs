// The lines he keeps while he reads a transcript: a place in a recording that follows his corrections and says so, and is
// never lost quietly. Real server, real correction receipts, invented recordings.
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
import {createSubjectLines, followed, passageAt} from '../runtime/services/subject-lines.mjs';
import {withActor} from '../runtime/services/actor.mjs';

const repo = path.resolve(import.meta.dirname, '..'), HIS = {actor: 'human:adrian', client: 'ui'};
const TALK = [seg(0, 'So the bred is ready.'), seg(4, 'You cannot hurry a leaf that is wet.'), seg(9, 'Thank you all for listening.'), seg(14, 'The straw goes on twenty days before we pick.')];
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
  const check = () => page('GET', '/api/transcript-check/' + rec.id).then(r => r.body), lines = (id, more = '') => page('GET', '/api/subject-lines?parentStudyId=' + id + more).then(r => r.body);
  const body = async (id, rest) => {const now = await lines(id); return {parentStudyId: id, operationId: randomUUID(), expectedRevision: now.revision, expectedHash: now.hash, ...rest};};
  const keep = async (id, indexes) => {const v = await check(); return page('POST', '/api/subject-lines/keep', await body(id, {jobId: rec.id, indexes, words: passageAt(v, indexes).words}));};
  const retype = async (indexes, text) => {const r = await page('POST', '/api/transcript-check/' + rec.id + '/edit', {indexes, text, expected: (await check()).expected}); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body;};
  return {url, rec, dataDir: config.dataDir, page, agent, send, check, lines, body, keep, retype, file: id => path.join(config.dataDir, 'subject-lines', id + '.json')};
}

test('any subject can hold kept lines: the recording, the moment, the voice and the exact words', async t => {
  const f = await setup(t), id = 'demo-' + randomUUID();
  const none = await f.lines(id); assert.deepEqual([none.revision, none.count, none.lines], [0, 0, []]); assert.ok(!fs.existsSync(f.file(id)), 'reading writes nothing');
  const two = await f.keep(id, [3]); assert.equal(two.status, 200, JSON.stringify(two.body)); const one = await f.keep(id, [0, 1]); assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.deepEqual(one.body.lines.map(l => [l.jobId, l.indexes, l.start, l.speaker, l.words, l.state, l.keptBy]), [
    [f.rec.id, [0, 1], 0, 'Invented speaker', 'So the bred is ready. You cannot hurry a leaf that is wet.', 'kept', 'human:adrian'],
    [f.rec.id, [3], 14, 'Invented speaker', 'The straw goes on twenty days before we pick.', 'kept', 'human:adrian']], 'in the order they are said');
  assert.ok(one.body.lines.every(l => !l.note && !l.kept)); assert.equal((await f.lines('another-subject')).count, 0, 'and only in their own subject');
  assert.equal((await f.lines(id, '&jobId=' + randomUUID())).lines.length, 0); assert.equal((await f.lines(id, '&jobId=' + f.rec.id)).lines.length, 2);
  const notes = fs.readdirSync(f.dataDir, {recursive: true}).filter(n => /^journal/.test(n) && fs.statSync(path.join(f.dataDir, n)).isFile()).map(n => fs.readFileSync(path.join(f.dataDir, n), 'utf8')).join(''); assert.match(notes, /subject-lines\.keep/); assert.doesNotMatch(notes, /hurry a leaf/, 'the journal names the change; the words stay in the record');
});

test('a line he corrects afterwards follows, and says so; put back, it is as he kept it', async t => {
  const f = await setup(t), id = 'shade'; await f.keep(id, [0, 1]);
  await f.retype([0, 1], 'So the bread is ready. You cannot hurry a leaf that is wet.');
  const now = (await f.lines(id)).lines[0];
  assert.deepEqual([now.state, now.words, now.kept, now.note], ['corrected', 'So the bread is ready. You cannot hurry a leaf that is wet.', 'So the bred is ready. You cannot hurry a leaf that is wet.', 'Corrected since you kept it.']);
  const v = await f.check(), back = await f.page('POST', '/api/transcript-check/' + f.rec.id + '/undo-edit', {editId: v.edits.at(-1).id, expected: v.expected}); assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.equal((await f.lines(id)).lines[0].state, 'kept');
  const named = await f.page('POST', '/transcription/' + f.rec.id + '/speakers', {expected: (await f.check()).expected, names: {speaker: 'Mrs. Oda'}}); assert.equal(named.status, 200, JSON.stringify(named.body));
  assert.equal((await f.lines(id)).lines[0].speaker, 'Mrs. Oda', 'the name follows too');
});

test('words taken out, a recording written out again, and a transcript that cannot be read are each said, with his words still there', async t => {
  const view = {segments: [{index: 0, start: 0, end: 2, speaker: 'a', text: 'One.', shown: 'One.'}, {index: 1, start: 2, end: 4, speaker: 'b', text: 'two', shown: 'Two'}], speakers: [{id: 'a', name: null}, {id: 'b', name: 'Ken'}], leftOut: []};
  const at = passageAt(view, [0, 1]), line = {id: randomUUID(), jobId: randomUUID(), indexes: [0, 1], ...at, keptAt: 'x', keptBy: 'human:adrian'};
  assert.deepEqual([at.words, at.said, at.speaker], ['One. Two', 'One. two', 'Speaker 1 and Ken']); assert.equal(followed(line, view).state, 'kept');
  const reads = {...view, segments: view.segments.map(s => s.index ? {...s, shown: 'two'} : s)}; assert.deepEqual([followed(line, reads).state, followed(line, reads).words], ['kept', 'One. two'], 'a capital the page gives or takes is not a correction');
  for (const [state, v] of [['taken-out', {...view, leftOut: [0, 1]}], ['remade', {...view, segments: view.segments.map(s => ({...s, end: s.end + 1}))}], ['remade', {...view, segments: view.segments.slice(0, 1)}], ['unreadable', null]]) {const r = followed(line, v); assert.deepEqual([r.state, r.words, r.speaker], [state, 'One. Two', 'Speaker 1 and Ken']); assert.match(r.note, /as you kept them\.$/);}
  const half = followed(line, {...view, leftOut: [1]}); assert.deepEqual([half.state, half.words], ['kept', 'One.'].map((x, i) => i ? x : 'corrected'));
  const f = await setup(t), id = 'lost'; await f.keep(id, [1]); fs.renameSync(path.join(f.rec.output, 'transcript.json'), path.join(f.rec.output, 'away.json'));
  const gone = await f.lines(id); assert.deepEqual([gone.count, gone.lines[0].state, gone.lines[0].words], [1, 'unreadable', 'You cannot hurry a leaf that is wet.']);
});

test('let go and kept again; nothing else is touched, and a press sent twice counts once', async t => {
  const f = await setup(t), id = 'again'; await f.keep(id, [0]); const {lines: [a]} = await f.lines(id); await f.keep(id, [1]);
  const go = await f.body(id, {lineIds: [a.id]}), off = await f.page('POST', '/api/subject-lines/let-go', go); assert.deepEqual([off.status, off.body.count, off.body.lines.map(l => l.indexes)], [200, 1, [[1]]]);
  const twice = await f.page('POST', '/api/subject-lines/let-go', go); assert.deepEqual([twice.status, twice.body.replayed, twice.body.revision], [200, true, off.body.revision]);
  assert.equal((await f.page('POST', '/api/subject-lines/let-go', {...go, lineIds: [randomUUID()]})).status, 409);
  const on = await f.page('POST', '/api/subject-lines/keep', await f.body(id, {lineId: a.id})); assert.deepEqual([on.status, on.body.lines.map(l => l.id).includes(a.id), on.body.count], [200, true, 2]);
  await f.page('POST', '/api/subject-lines/let-go', await f.body(id, {lineIds: [a.id]})); assert.equal((await f.keep(id, [0])).status, 200, 'or from the transcript, as a new one');
  assert.equal((await f.page('POST', '/api/subject-lines/keep', await f.body(id, {lineId: a.id}))).status, 409, 'never twice');
});

test('only he keeps, in the app; assistants read; and what he did not see is never kept', async t => {
  const f = await setup(t), id = 'his'; await f.keep(id, [1]); const before = fs.readFileSync(f.file(id), 'utf8'), [line] = (await f.lines(id)).lines;
  const read = await f.agent('GET', '/api/subject-lines?parentStudyId=' + id); assert.equal(read.body.lines[0].words, 'You cannot hurry a leaf that is wet.');
  for (const [route, rest] of [['keep', {jobId: f.rec.id, indexes: [0], words: 'So the bred is ready.'}], ['let-go', {lineIds: [line.id]}]]) {
    const b = await f.body(id, rest); assert.equal((await f.agent('POST', '/api/subject-lines/' + route, b)).status, 403);
    assert.equal((await f.send('POST', '/api/subject-lines/' + route, b, {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'cli'})).status, 403, 'nor a script in his name');
    const cli = await run(['--url', f.url, '--actor', 'agent:codex', 'call', 'subject-lines.' + route, '--input', '-'], {stdin: async () => JSON.stringify(b)}); assert.equal(cli.exitCode, 5, JSON.stringify(cli.result));
  }
  const keep = async rest => (await f.page('POST', '/api/subject-lines/keep', await f.body(id, {jobId: f.rec.id, indexes: [0], words: 'So the bred is ready.', ...rest}))).status;
  assert.equal(await keep({words: 'So the bread is ready.'}), 409); assert.equal(await keep({indexes: [0, 1], words: 'x'}), 409); assert.equal(await keep({indexes: [0, 2]}), 400); assert.equal(await keep({indexes: [9]}), 404); assert.equal(await keep({indexes: []}), 400); assert.equal(await keep({jobId: randomUUID()}), 404); assert.equal(await keep({extra: 1}), 400);
  assert.equal((await f.keep(id, [0, 1])).status, 409, 'part of it is kept already');
  assert.equal(await keep({expectedRevision: 0}), 409); assert.equal(await keep({parentStudyId: '../x'}), 400); assert.equal(fs.readFileSync(f.file(id), 'utf8'), before, 'every refusal left the file as it was');
  const list = (await f.page('GET', '/api/capabilities')).body.commands, who = n => {const c = list.find(x => x.name === n); return [c?.actors, c?.readOnly, c?.section];};
  assert.deepEqual([who('subject-lines'), who('subject-lines.keep'), who('subject-lines.let-go')], [[['any'], true, 'subjects'], [['human'], false, 'subjects'], [['human'], false, 'subjects']]);
});

test('a file that cannot be read is said and left alone; subjects whose names differ only by a capital stay apart', async t => {
  const dir = fs.mkdtempSync(path.join((await import('node:os')).tmpdir(), 'kept-lines-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true}));
  const view = {segments: [{index: 0, start: 0, end: 2, speaker: null, text: 'One.', shown: 'One.'}], speakers: [], leftOut: []}, owner = createSubjectLines({dataDir: dir, transcript: () => view}), his = fn => withActor(HIS, fn);
  const keep = async id => {const r = await owner.read({parentStudyId: id}); return his(() => owner.keep({parentStudyId: id, operationId: randomUUID(), expectedRevision: r.revision, expectedHash: r.hash, jobId: randomUUID(), indexes: [0], words: 'One.'}));};
  assert.equal((await keep('Abc')).lines[0].speaker, null); assert.equal((await owner.read({parentStudyId: 'abc'})).count, 0); await keep('abc');
  const file = path.join(dir, 'subject-lines', 'abc.json'); fs.writeFileSync(file, '{"broken'); await assert.rejects(owner.read({parentStudyId: 'abc'}), /cannot be read/); await assert.rejects(keep('abc'), /cannot be read/); assert.equal(fs.readFileSync(file, 'utf8'), '{"broken'); assert.equal((await owner.read({parentStudyId: 'Abc'})).count, 1);
  // Two presses at once on one reading: the second is told, not lost.
  const r = await owner.read({parentStudyId: 'two'}), put = () => his(() => owner.keep({parentStudyId: 'two', operationId: randomUUID(), expectedRevision: r.revision, expectedHash: r.hash, jobId: randomUUID(), indexes: [0], words: 'One.'}));
  const both = await Promise.allSettled([put(), put()]); assert.deepEqual(both.map(x => x.status), ['fulfilled', 'rejected']); assert.equal((await owner.read({parentStudyId: 'two'})).count, 1);
});

test('the passages three projects saved before are read as they were, and their file is not touched', async t => {
  const f = await setup(t), {createHash} = await import('node:crypto'), dir = path.join(f.dataDir, 'study-derived-findings'), file = path.join(dir, createHash('sha256').update('hk').digest('hex') + '.json');
  fs.mkdirSync(dir, {recursive: true}); const kept = '{"kept":"as it was"}\n'; if (!fs.existsSync(file)) fs.writeFileSync(file, kept);
  const before = fs.readdirSync(dir).map(n => [n, fs.readFileSync(path.join(dir, n), 'utf8'), fs.statSync(path.join(dir, n)).mtimeMs]);
  for (const id of ['hk', 'ref-an-cha', 'ref-collector']) {const r = await f.keep(id, [1]); assert.equal(r.status, 200, JSON.stringify(r.body));}
  assert.deepEqual(fs.readdirSync(dir).map(n => [n, fs.readFileSync(path.join(dir, n), 'utf8'), fs.statSync(path.join(dir, n)).mtimeMs]), before);
});
