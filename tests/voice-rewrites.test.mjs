// What he rewrote from a draft, at the end of a piece: the machine's words and his, one press to keep or leave each.
// Only he presses, the words are the app's own record, nothing is queued by looking, and nothing is sent anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {createWorkspaceExecution} from '../runtime/services/artifact-execution.mjs';

async function setup(t) {
  const fixture = syntheticHome(), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, i64osDirections: null, execution: createWorkspaceExecution({codexPath: null, boundedEditorial: true})});
  await new Promise(r => server.listen(0, '127.0.0.1', r)); t.after(async () => {await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(fixture.dir, {recursive: true, force: true});});
  const url = 'http://127.0.0.1:' + server.address().port;
  const api = async (route, body, actor = 'human:adrian') => {const r = await fetch(url + route, {method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', 'X-AR-Actor': actor, 'X-AR-Client': actor.startsWith('human') ? 'ui' : 'cli'}, body: body ? JSON.stringify(body) : undefined}); return {status: r.status, result: await r.json()};};
  const ok = async (...a) => {const r = await api(...a); assert.equal(r.status, 200, JSON.stringify(r.result)); return r.result;};
  const parentStudyId = randomUUID(), bindingId = (await ok('/api/study-draft/create-collection', {parentStudyId, title: 'Straw over the rows', operationId: randomUUID()})).binding.id, scope = {bindingId, parentStudyId}, query = '?' + new URLSearchParams(scope);
  const read = () => ok('/api/study-draft/read' + query), save = async operations => ok('/api/study-draft/save', {...scope, operationId: randomUUID(), expected: (await read()).expected, operations});
  await save([{kind: 'insert', id: randomUUID(), beforeId: null, raw: 'She ties the last knot.\n'}]);
  const rows = (await read()).projection.filter(p => p.words);
  const row = async id => (await read()).projection.find(p => p.id === id);
  const write = async (id, words) => {const now = await row(id); await save([{kind: 'text', id, from: 0, to: now.words.length, insert: words, seenBlockHash: now.blockHash}]);};
  const suggest = async (id, words, edits) => {const asked = await ok('/api/study-ai/prepare' + query, {purpose: 'scoped-revision', instruction: 'Tighter', targetParagraphIds: [id], sourceIds: ['author-page:' + bindingId]}), requestId = asked.id; await ok('/api/study-ai/propose' + query, {requestId, replacements: [{id, words}]}, 'agent:codex'); await ok('/api/study-ai/finish' + query, {requestId, operationId: randomUUID(), ...(edits ? {edits: [{id, words: edits}]} : {})}); return requestId;};
  const list = async () => (await ok('/api/voice-corrections/rewrites' + query)).items, settle = (item, decision, actor, more = {}) => api('/api/voice-corrections/rewrites', {...scope, requestId: item.requestId, paragraphId: item.paragraphId, after: item.after, title: 'Straw over the rows', decision, operationId: randomUUID(), ...more}, actor);
  return {api, ok, scope, query, rows, row, write, suggest, list, settle, queue: async (s = '') => (await ok('/api/voice-corrections' + s)).items, dataDir: config.dataDir};
}

test('a suggestion he used and then rewrote is offered as the machine said it and as he says it; looking queues nothing', async t => {
  const f = await setup(t), id = f.rows[0].id; await f.suggest(id, 'A knot, tied at last.'); assert.deepEqual(await f.list(), [], 'used as it came: nothing to learn');
  await f.write(id, 'She ties the last knot and does not look up.'); const [item, ...more] = await f.list(); assert.equal(more.length, 0); assert.deepEqual([item.before, item.after], ['A knot, tied at last.', 'She ties the last knot and does not look up.']); assert.deepEqual(await f.queue(), []);
});
test('"Keep as a lesson" puts it in his queue, approved by him; taking it back and leaving it work, and a left one does not come back', async t => {
  const f = await setup(t), id = f.rows[0].id; await f.suggest(id, 'A knot, tied at last.'); await f.write(id, 'She ties the last knot and does not look up.'); const [item] = await f.list();
  for (const actor of ['agent:codex', 'agent:claude-code']) assert.equal((await f.settle(item, 'keep', actor)).status, 403); assert.deepEqual(await f.queue(), []);
  const operationId = randomUUID(); assert.equal((await f.settle(item, 'keep', undefined, {operationId})).result.status, 'approved'); assert.equal((await f.settle(item, 'keep', undefined, {operationId})).status, 200, 'the same press twice is one');
  const [kept, ...rest] = await f.queue('?status=approved'); assert.equal(rest.length, 0); assert.equal(kept.decidedBy.actor, 'human:adrian'); assert.match(kept.voiceCorrect.text, /In "Straw over the rows" a draft said: "A knot, tied at last\."\. Adrian wrote instead: "She ties the last knot and does not look up\."/); assert.deepEqual(await f.list(), []);
  assert.equal((await f.settle(item, 'undo')).result.status, 'pending'); assert.equal((await f.list()).length, 1); assert.equal((await f.settle(item, 'leave')).result.status, 'dropped'); assert.deepEqual(await f.list(), []); assert.deepEqual(await f.queue('?status=approved'), []);
});
test('what he changed before using it is there too, once', async t => {
  const f = await setup(t), id = f.rows[0].id; await f.suggest(id, 'A knot, tied at last.', 'The last knot is hers.'); assert.deepEqual((await f.list()).map(x => [x.before, x.after]), [['A knot, tied at last.', 'The last knot is hers.']]); assert.equal((await f.queue('?status=pending')).length, 1);
  await f.write(id, 'The last knot is hers alone.'); assert.equal((await f.list()).length, 1, 'writing on does not offer it twice');
});
test('only the last suggestion for a paragraph counts, and one he put back as it was is not a rewrite', async t => {
  const f = await setup(t), id = f.rows[0].id, was = f.rows[0].words; await f.suggest(id, 'A knot, tied at last.'); await f.write(id, was); assert.deepEqual(await f.list(), []);
  await f.suggest(id, 'The knot is done.'); await f.write(id, 'She is done with knots.'); assert.deepEqual((await f.list()).map(x => x.before), ['The knot is done.']);
});
test('words that moved on since he saw them, a sent lesson and a stranger’s paragraph are refused plainly', async t => {
  const f = await setup(t), id = f.rows[0].id; await f.suggest(id, 'A knot, tied at last.'); await f.write(id, 'One way.'); const [item] = await f.list(); await f.write(id, 'Another way.');
  const moved = await f.settle(item, 'keep'); assert.equal(moved.status, 409); assert.match(moved.result.error, /changed since you saw them/); assert.equal((await f.settle({...item, paragraphId: 'none'}, 'keep')).status, 404); assert.deepEqual(await f.queue(), []);
  const [now] = await f.list(), kept = (await f.settle(now, 'keep')).result; await f.ok('/api/voice-corrections/sent', {id: kept.id, operationId: randomUUID()}, 'agent:claude-code'); const late = await f.settle(now, 'undo'); assert.equal(late.status, 409); assert.match(late.result.error, /already handed on/);
});
test('the registry says keeping a lesson is his alone, and reading the list is anyone’s', async t => {
  const f = await setup(t), {commands} = await f.ok('/api/capabilities'); assert.deepEqual(commands.find(c => c.name === 'voice-corrections.rewrites.post').actors, ['human']); assert.equal(commands.find(c => c.name === 'voice-corrections.rewrites.get').readOnly, true);
});
