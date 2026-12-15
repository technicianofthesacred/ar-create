// The pure half of saying a piece is out (public/v3/screens/subject-out.js), and the step it stands for. Invented words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../public/v3/screens/' + f, import.meta.url), 'utf8'), load = f => {const c = {}; c.window = c; vm.runInNewContext(read(f), c); return c;};
const O = load('subject-out.js').ArSubjectOut, S = load('subject-steps.js').ArSubjectSteps, plain = v => JSON.parse(JSON.stringify(v)), NOW = new Date(2026, 11, 20);
const out = {where: 'https://www.example.com/straw/', url: 'https://www.example.com/straw/', on: '2026-12-15'};

test('a day is said as he would say it, with the year only when it is another one', () => {
  assert.equal(O.dayWords('2026-12-15', NOW), '15 December'); assert.equal(O.dayWords('2025-01-03', NOW), '3 January 2025'); assert.equal(O.today(new Date(2026, 0, 5)), '2026-01-05'); assert.equal(O.short(out.where), 'example.com/straw');
});
test('the page ends in a card for each piece that is out; a Magazine story says only what the Magazine says', () => {
  assert.deepEqual(plain(O.cards({forms: [{key: 'a', name: 'Article', out}]}, NOW)), [{key: 'a', title: 'Published 15 December', form: '', where: out.where, url: out.url}]);
  assert.deepEqual(O.cards({forms: [{key: 'a', name: 'Article', out}, {key: 'b', name: 'Carousel'}]}, NOW).map(c => c.form), ['Article. ']); assert.equal(O.cards({forms: [{key: 'a', name: 'Article'}]}, NOW).length, 0);
  assert.deepEqual(plain(O.cards({facts: {magazine: {}}, published: true})), [{title: 'Published', say: 'The Magazine has it as published.'}]); assert.equal(O.cards({facts: {magazine: {}}, published: null}).length, 0);
});
test('what is still open is said, and stops nothing', () => {
  assert.equal(O.before([{id: 'words', name: 'The words', state: 'done'}, {id: 'check', name: 'Check', state: 'next'}, {id: 'yes', name: 'Your yes', state: 'todo'}, {id: 'facts', name: 'The facts', state: 'todo'}]), 'Not done yet: the check and your yes.'); assert.equal(O.before([{id: 'check', name: 'Check', state: 'done'}]), '');
});
test('the last step is done here, never for a Magazine story; once he says it is out nothing else asks for him', () => {
  const steps = [{id: 'check', name: 'Check', state: 'done'}, {id: 'facts', name: 'The facts', state: 'todo'}, {id: 'publish', name: 'Publish', state: 'next'}], article = {kind: 'article'};
  const w = S.weigh(steps, article, {}); assert.equal(w.now.id, 'publish'); assert.equal(S.card(w.now, article).go, 'Say it is out'); assert.equal(S.weigh(steps, article, {magazine: true}).now, null);
  const after = S.weigh(steps, {...article, out}, {}); assert.deepEqual(plain([after.now, after.later, after.away]), [null, [], []]);
});
test('the app posts nothing: the page knows three commands and no address of its own', () => {
  const js = read('subject-out.js'), css = read('subject-out.css'); assert.deepEqual([...js.matchAll(/v2\.call\('([^']+)'/g)].map(m => m[1]), ['subject-out', 'subject-out.']); assert.deepEqual([...js.matchAll(/send\('([^']+)'/g)].map(m => m[1]).sort(), ['say', 'take-back']); assert.doesNotMatch(js + css, /\u2014|\bfetch\s*\(|rgba?\(|font-size:\s*\d/);
});
