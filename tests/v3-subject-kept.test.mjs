// The plain half of the lines he keeps: what the subject's card says, and which kept line a passage belongs to. The presses are
// in tests/v3-subject-intake.browser.mjs and the record in tests/subject-lines.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const made = {module: {exports: {}}}; made.globalThis = made;
vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/subject-kept.js', import.meta.url), 'utf8'), made);
const K = made.module.exports, plain = v => JSON.parse(JSON.stringify(v)), o = {clock: s => '0:' + String(s).padStart(2, '0'), title: job => ({a: 'Mrs. Oda', b: 'Her brother'})[job] || ''};
const line = (id, jobId, start, more = {}) => ({id, jobId, indexes: [start], start, end: start + 1, speaker: 'Ken', words: 'Words ' + id + '.', state: 'kept', ...more});

test('the card counts, shows the first line in its own words, and names the recording only when there are several', () => {
  assert.equal(K.card([], o), null); assert.equal(K.card(undefined, o), null);
  assert.deepEqual(plain(K.card([line('1', 'a', 5)], o)), {title: '1 line kept', words: 'Words 1.', say: 'Ken, at 0:05.'});
  assert.deepEqual(plain(K.card([line('1', 'a', 5, {speaker: null}), line('2', 'b', 1)], o)), {title: '2 lines kept', words: 'Words 1.', say: 'At 0:05 in Mrs. Oda.'});
});
test('a line that lost its place is counted on the card; a corrected one is not a problem', () => {
  assert.match(K.card([line('1', 'a', 5, {state: 'corrected'}), line('2', 'a', 6, {state: 'remade'})], o).say, /1 no longer matches its transcript\.$/);
  assert.match(K.card([line('1', 'a', 5, {state: 'unreadable'}), line('2', 'a', 6, {state: 'taken-out'})], o).say, /2 no longer match their transcript\.$/);
});
test('a passage cut differently after a correction still finds its kept line, and only in its own recording', () => {
  const lines = [{id: 'x', jobId: 'a', indexes: [3, 4, 5]}]; assert.deepEqual(plain(K.touching(lines, 'a', [5, 6])).map(l => l.id), ['x']); assert.equal(K.touching(lines, 'a', [6]).length, 0); assert.equal(K.touching(lines, 'b', [4]).length, 0); assert.equal(K.touching(null, 'a', [4]).length, 0);
  assert.deepEqual(plain(K.groups([line('1', 'a', 1), line('2', 'a', 2), line('3', 'b', 1)])).map(g => [g.job, g.lines.length]), [['a', 2], ['b', 1]]);
});
