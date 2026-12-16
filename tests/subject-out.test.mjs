// What he says is out: one record per subject, his alone, never a post and never the Magazine's. Real server, invented pieces.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {addressIn, createSubjectOut} from '../runtime/services/subject-out.mjs';
import {withActor} from '../runtime/services/actor.mjs';

const repo = path.resolve(import.meta.dirname, '..'), HIS = {actor: 'human:adrian', client: 'ui'};
async function setup(t) {
  const fixture = syntheticHome(), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  const server = await createServer({dataDir: config.dataDir, publicDir: path.join(repo, 'public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false});
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(async () => {await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(fixture.dir, {recursive: true, force: true});});
  const url = 'http://127.0.0.1:' + server.address().port, call = async (method, route, body, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'}) => {const r = await fetch(url + route, {method, headers: {...headers, ...(body ? {'Content-Type': 'application/json'} : {})}, body: body && JSON.stringify(body)}); return {status: r.status, body: await r.json()};};
  const id = 'out-' + randomUUID(), made = await call('POST', '/api/study-draft/create-collection', {parentStudyId: id, title: 'Straw', operationId: randomUUID()}); assert.ok(made.status < 300, JSON.stringify(made.body));
  const bindingId = (await call('GET', '/api/subject/standing?parentStudyId=' + id)).body.facts.bindingId, scope = {rootBindingId: bindingId, parentStudyId: id}, read = () => call('GET', `/api/study-draft/read?bindingId=${bindingId}&parentStudyId=${id}`);
  const wrote = await call('POST', '/api/study-draft/save', {bindingId, parentStudyId: id, expected: (await read()).body.expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: 'The straw goes on in April.\n'}]}); assert.equal(wrote.status, 200, JSON.stringify(wrote.body).slice(0, 300));
  const [native, outs] = [await read(), await call('GET', `/api/study/outputs?rootBindingId=${bindingId}&parentStudyId=${id}`)];
  const piece = await call('POST', '/api/study/outputs/create', {...scope, operationId: randomUUID(), kind: 'article', sourceBindingId: bindingId, expectedNative: native.body.expected, expectedOutput: outs.body.expectedOutput}); assert.equal(piece.status, 200, JSON.stringify(piece.body).slice(0, 400));
  const where = async () => (await call('GET', '/api/subject/standing?parentStudyId=' + id)).body;
  return {call, id, where, dataDir: config.dataDir, say: async (more, headers) => call('POST', '/api/subject-out/say', {parentStudyId: id, operationId: randomUUID(), expectedRevision: (await call('GET', '/api/subject-out?parentStudyId=' + id)).body.revision, where: 'https://example.com/straw', on: '2026-01-15', ...more}, headers)};
}

test('he says a piece is out, the subject is Published with its day at once, and taking it back undoes exactly that', async t => {
  const f = await setup(t), before = await f.where(), form = before.forms[0].key; assert.equal(before.published, false); assert.equal(fs.existsSync(path.join(f.dataDir, 'subject-out')), false, 'reading writes nothing');
  const said = await f.say({form}); assert.equal(said.status, 200, JSON.stringify(said.body)); assert.deepEqual(said.body.said.map(s => [s.form, s.kind, s.where, s.url, s.on, s.by]), [[form, 'article', 'https://example.com/straw', 'https://example.com/straw', '2026-01-15', 'human:adrian']]);
  const now = await f.where(); assert.deepEqual([now.station, now.published, now.publishedOn, now.forms[0].out.where], ['published', true, '2026-01-15', 'https://example.com/straw']); const row = (await f.call('GET', '/api/subjects/standing')).body.subjects.find(s => s.id === f.id); assert.deepEqual([row.station, row.publishedOn], ['published', '2026-01-15']);
  assert.equal((await f.say({form})).status, 409, 'once is enough');
  const back = await f.call('POST', '/api/subject-out/take-back', {parentStudyId: f.id, operationId: randomUUID(), expectedRevision: 1, id: said.body.said[0].id}); assert.equal(back.status, 200); assert.deepEqual(back.body.said, []); const after = await f.where(); assert.equal(after.published, false); assert.deepEqual([after.station, after.next?.step], [before.station, before.next?.step]);
  const kept = JSON.parse(fs.readFileSync(path.join(f.dataDir, 'subject-out', f.id + '.json'), 'utf8')); assert.ok(kept.said[0].takenBackAt, 'and the record keeps that it was said');
});
test('only he says it, in the app; an assistant reads', async t => {
  const f = await setup(t), form = (await f.where()).forms[0].key;
  for (const headers of [{'X-AR-Actor': 'agent:codex', 'X-AR-Client': 'cli'}, {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'cli'}]) {const r = await f.say({form}, headers); assert.equal(r.status, 403, JSON.stringify(r.body));}
  assert.equal((await f.call('GET', '/api/subject-out?parentStudyId=' + f.id, null, {'X-AR-Actor': 'agent:codex', 'X-AR-Client': 'cli'})).status, 200); assert.equal((await f.where()).published, false);
});
test('it needs a place and a real day that has come, a piece of this subject, and the record as he read it', async t => {
  const f = await setup(t), form = (await f.where()).forms[0].key;
  for (const [more, status] of [[{form, where: ' '}, 400], [{form, on: '2026-02-30'}, 400], [{form, on: '2999-01-01'}, 400], [{form: 'out:' + randomUUID()}, 404], [{form: 'mag:x'}, 400], [{form, expectedRevision: 3}, 409]]) {const r = await f.say(more); assert.equal(r.status, status, JSON.stringify([more, r.body]));}
  assert.equal(fs.existsSync(path.join(f.dataDir, 'subject-out', f.id + '.json')), false);
  const words = await f.say({form, where: 'the spring newsletter'}); assert.equal(words.body.said[0].url, null); assert.equal(words.body.said[0].where, 'the spring newsletter');
});
test('a Magazine story is refused: the Magazine keeps that record', async t => {
  const fixture = syntheticHome(); t.after(() => fs.rmSync(fixture.dir, {recursive: true, force: true})); const out = createSubjectOut({dataDir: path.join(fixture.dir, 'x'), forms: async () => ({magazine: true, forms: [{key: 'out:m', kind: 'article', name: 'Article'}]})});
  await assert.rejects(withActor(HIS, () => out.say({parentStudyId: 'mag-x', operationId: randomUUID(), expectedRevision: 0, form: 'out:m', where: 'example.com', on: '2026-01-15'})), /The Magazine keeps its own record/);
});
test('a web address is a link only when that is all he typed, and never anything but the web', () => {
  assert.equal(addressIn('example.com/straw'), 'https://example.com/straw'); assert.equal(addressIn('https://example.com'), 'https://example.com/'); for (const not of ['the spring newsletter', 'javascript:alert(1)', 'file:///x', 'https://name:word@example.com', 'newsletter', '']) assert.equal(addressIn(not), null, not);
});
