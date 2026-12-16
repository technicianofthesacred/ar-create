// The pure half of his own words beside the page (public/v3/screens/write-words.js): where a placed line goes, which ties
// are one quote, where a quote stands after the page has changed, and when a line can be tied. Invented words.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const ctx = {}; ctx.window = ctx; vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/write-words.js', import.meta.url), 'utf8'), ctx);
const {setIn, quotes, standing, tiesFor} = ctx.ArWriteWords, plain = x => JSON.parse(JSON.stringify(x));
const LINE = 'Then we wait.';

test('a line goes in at the cursor, and every letter that was there is still there', () => {
  const cases = [
    ['The rows are dark. Nobody speaks.', 18, [], 'The rows are dark. “Then we wait.” Nobody speaks.'],
    ['The rows are dark.', 0, [], '“Then we wait.” The rows are dark.'],
    ['The rows are dark', 17, [], 'The rows are dark “Then we wait.”'],
    ['The rows are dark', 6, [], 'The rows “Then we wait.” are dark'],// inside a word: after the word
    ['She said wait, and left.', 13, [], 'She said wait, “Then we wait.” and left.'],// the comma stays with its word
    ['She said (and left)', 10, [], 'She said (“Then we wait.” and left)'],
    ['', 0, [], '“Then we wait.”'],
    ['One “two three” four', 8, [[4, 15]], 'One “two three” “Then we wait.” four'],// inside a quote already placed: after it
    ['茶 is tea', 0, [], '“Then we wait.” 茶 is tea'],
  ];
  for (const [text, at, held, want] of cases) {
    const q = setIn(text, at, LINE, held); assert.equal(q.text, want); assert.equal(q.text.slice(q.from, q.to), LINE);
    const left = q.text.slice(0, q.from - 1) + q.text.slice(q.to + 1); assert.equal(left.replace(/\s+/g, ''), text.replace(/\s+/g, ''), 'only spaces were added beside the quote');
  }
  for (const text of ['Café crème', 'A leaf 🍃 falls']) for (let at = 0; at <= text.length; at++) {const q = setIn(text, at, LINE); assert.equal((q.text.slice(0, q.from - 1) + q.text.slice(q.to + 1)).replace(/\s+/g, ''), text.replace(/\s+/g, ''), at); assert.ok(q.text.isWellFormed(), 'no character is cut in two');}
});

const link = (id, from, text, index, extra = {}) => ({id, paragraph: {id: 'p1', blockHash: 'h', from, to: from + text.length, text}, moment: {jobId: 'j', index, start: index * 5, end: index * 5 + 4}, ...extra});
test('the lines placed together are one quote; a source link with no moment is not a quote from a recording', () => {
  const list = quotes([link('b', 12, 'Not nineteen.', 4), link('a', 1, 'Then wait.', 3), {id: 'old', paragraph: {id: 'p1', blockHash: 'h', from: 40, to: 44, text: 'note'}}, link('c', 40, 'Later.', 9)]);
  assert.deepEqual(plain(list).map(q => [q.id, q.text, q.indexes, q.start, q.end]), [['a', 'Then wait. Not nineteen.', [3, 4], 15, 24], ['c', 'Later.', [9], 45, 49]]);
});

test('a quote is found by its exact words, and one that is gone, changed or said twice elsewhere marks nothing', () => {
  const [q] = quotes([link('a', 1, LINE, 3)]), at = rows => plain([...standing([q], rows)].flatMap(([id, l]) => l.map(x => [id, x.from])));
  assert.deepEqual(at([{id: 'p1', text: '“' + LINE + '”'}]), [['p1', 1]]);
  assert.deepEqual(at([{id: 'p1', text: 'Before it. “' + LINE + '”'}]), [['p1', 12]], 'words typed before it move it');
  assert.deepEqual(at([{id: 'p1', text: 'Before.'}, {id: 'p2', text: '“' + LINE + '”'}]), [['p2', 1]], 'a split paragraph takes it along');
  assert.deepEqual(at([{id: 'p1', text: '“Then we waited.”'}]), []);
  assert.deepEqual(at([{id: 'p1', text: 'Gone.'}, {id: 'p2', text: LINE}, {id: 'p3', text: LINE}]), [], 'never guessed');
  assert.equal([...standing([q, {...q, id: 'b'}], [{id: 'p1', text: '“' + LINE + '”'}])].flatMap(x => x[1]).length, 1, 'tied twice, marked once');
});

test('a line is tied to the transcript in use only when that transcript says exactly these words', () => {
  const rec = {jobId: 'j', lines: [{index: 0, quote: 'Not \\*nineteen\\*.'}, {index: 1, quote: LINE}, {index: 2, quote: ''}]};
  assert.equal(tiesFor(undefined, [0], LINE).state, 'unused'); assert.equal(tiesFor(rec, [1], 'Then we waited.').state, 'changed');
  assert.equal(tiesFor(rec, [0], 'Not *nineteen*.').state, 'marks', 'a mark the page cannot hold is never sent to fail');
  const both = tiesFor({...rec, lines: [{index: 0, quote: 'Not nineteen.'}, ...rec.lines.slice(1)]}, [0, 1, 2], 'Not nineteen. Then we wait.'); assert.equal(both.state, 'yes'); assert.deepEqual(plain(both.ties.map(l => l.index)), [0, 1]);
  assert.equal(tiesFor(rec, [7], LINE).state, 'changed', 'a line that is not there is not tied');
});
