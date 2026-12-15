// A second opinion on one paragraph: which words differ, what can be asked, and what he is told when nothing came back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const js = fs.readFileSync(new URL('../public/v3/screens/write-ask.js', import.meta.url), 'utf8'), box = {}; box.window = box; vm.runInNewContext(js, box);
const A = box.ArWriteAsk, plain = v => JSON.parse(JSON.stringify(v)), esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const places = (text, list) => plain(list).map(([a, b]) => text.slice(a, b));

test('the words that differ are marked on both sides, word by word, and nothing else is', () => {
  const his = 'The rows are dark by May, and nobody on the hill is in a hurry.', new_ = 'The rows are dark by May, and nobody is ever in a hurry.', d = A.compare(his, new_);
  assert.equal(d.close, true); assert.deepEqual(places(his, d.cut), ['on the hill']); assert.deepEqual(places(new_, d.fresh), ['ever']);
  assert.equal(A.marked(new_, d.fresh, esc), 'The rows are dark by May, and nobody is <mark class="wr-new">ever</mark> in a hurry.');
  const same = A.compare(his, his); assert.deepEqual(plain([same.cut, same.fresh]), [[], []]);
});
test('an apostrophe or an accent does not split a word, and marks are always escaped', () => {
  const d = A.compare('She doesn’t drink pu’er.', 'She doesn’t drink <i>pu’er</i> café.'); assert.deepEqual(places('She doesn’t drink <i>pu’er</i> café.', d.fresh), ['<i>', '</i> café']);
  assert.equal(A.marked('a <b> c', [[2, 5]], esc), 'a <mark class="wr-new">&lt;b> </mark>c'.replace('&lt;b> </mark>c', '&lt;b></mark> c'));
});
test('when little is shared nothing is marked, and it says so', () => {
  assert.deepEqual(plain(A.compare('One short line here.', 'Entirely other words, all of them, from first to last')), {close: false, cut: [], fresh: []});
});
test('two long paragraphs are compared quickly', () => {
  const long = n => Array.from({length: 700}, (_, i) => i % 9 === n ? 'x' + i : 'w' + i).join(' '), t = Date.now(); assert.equal(A.compare(long(1), long(2)).close, true); assert.ok(Date.now() - t < 1500);
});
test('what he asks for is one line of his own words, or a ready one named by its label', () => {
  assert.deepEqual(plain(A.own('  Fewer\nadjectives. ')), {words: 'Fewer adjectives.'}); assert.match(A.own(' ').why, /Say what you want/); assert.match(A.own('x'.repeat(1001)).why, /fewer words/);
  for (const k of Object.values(A.KINDS)) {assert.equal(A.asked(k.instruction), k.label); assert.match(k.instruction, /every fact, name and number/); assert.match(k.instruction, /quotation marks exactly as they are/);}
  assert.equal(A.asked('Fewer adjectives.'), 'Fewer adjectives.');
});
test('a run that did not finish is told in plain words, never in the runner’s own', () => {
  assert.match(A.why('authentication-required'), /not signed in/); assert.match(A.why('stale-context'), /You changed this paragraph/); assert.match(A.why('anything else'), /did not finish/);
  assert.doesNotMatch(js, /—|<svg|\bfetch\s*\(|#[0-9a-f]{6}\b/i);
});
test('no screen offers to ask where nothing can answer: the notice that it is not built is gone', () => {
  assert.doesNotMatch(fs.readFileSync(new URL('../public/v3/screens/write.js', import.meta.url), 'utf8'), /Asking about this piece from here/);
});
