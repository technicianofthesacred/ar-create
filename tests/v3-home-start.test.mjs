// Home, starting a subject from files or a recording from the phone: the name it begins from, and which recordings wait.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const js = fs.readFileSync(new URL('../public/v3/screens/home-start.js', import.meta.url), 'utf8'), box = {}; box.window = box; vm.runInNewContext(js, box);
const A = box.ArHomeStart, plain = v => JSON.parse(JSON.stringify(v)), now = Date.parse('2026-12-15T10:00:00Z');

test('the name begins from the folder, else the recording, else the first file, without its ending', () => {
  assert.equal(A.nameFrom(['one.jpg', 'Straw over_the rows.m4a', 'two.pdf']), 'Straw over the rows'); assert.equal(A.nameFrom(['Field notes.v2.pdf', 'b.jpg']), 'Field notes.v2');
  assert.equal(A.nameFrom(['one.jpg'], 'Mrs. Oda'), 'Mrs. Oda', 'a folder keeps its dots'); assert.equal(A.nameFrom([]), ''); assert.ok(A.nameFrom(['x'.repeat(400) + '.jpg']).length <= 160);
});
test('a recording lends its own first words, whole words only', () => {
  const long = 'The straw goes on twenty days before we pick and nobody on the hill is in any hurry', name = A.nameFromWords(long);
  assert.equal(A.nameFromWords('The straw goes on twenty days. Not nineteen.'), 'The straw goes on twenty days'); assert.equal(A.nameFromWords('Why straw? Because it breathes.'), 'Why straw?');
  assert.ok(name.length <= 60); assert.ok(long.startsWith(name + ' ')); assert.equal(A.nameFromWords(''), '');
});
test('only a recording that is written out, in no subject and from the last thirty days waits; the rest are counted or left', () => {
  const r = (sourceId, state, recordedAt, first = 'Words.') => ({sourceId, state, recordedAt, first});
  const w = A.waiting([r('a', 'ready', '2026-12-14T08:00:00Z'), r('b', 'ready', '2026-12-13T08:00:00Z'), r('c', 'transcribing', '2026-12-15T08:00:00Z', null), r('d', 'failed', '2026-12-15T08:00:00Z', null), r('e', 'ready', '2026-11-01T08:00:00Z'), r('f', 'ready', '2026-12-14T08:00:00Z', null)], new Set(['b']), now);
  assert.deepEqual(plain(w.ready.map(x => x.sourceId)), ['a']); assert.equal(w.coming, 1); assert.deepEqual(plain(A.waiting(null, new Set(), now)), {ready: [], coming: 0});
});
test('lengths and counts are said plainly, and nothing is asked of the phone by itself', () => {
  assert.deepEqual([0, 20000, 60000, 2880000, NaN].map(A.minutes), ['', 'Under a minute', '1 minute', '48 minutes', '']); assert.deepEqual([1, 2].map(A.heading), ['A recording from your phone', '2 recordings from your phone']);
  assert.equal(js.split("'phone-pickup.check'").length, 2); assert.match(js, /case 'phone':void phone\(b\)/); assert.doesNotMatch(js, /setInterval|—|<svg|\bfetch\s*\(/);
});
