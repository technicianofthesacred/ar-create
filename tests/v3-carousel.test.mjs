// The Carousel page's own rules, without a browser: which kept lines have no slide, why some cannot have one, what the saved
// pictures say, and that it is a screen of its own with nothing that posts. In a browser: tests/v3-carousel.browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const repo = path.resolve(import.meta.dirname, '..'), read = f => fs.readFileSync(path.join(repo, f), 'utf8'), made = {module: {exports: {}}};
vm.runInNewContext(read('public/v3/screens/carousel.js'), made); const C = made.module.exports, plain = x => JSON.parse(JSON.stringify(x));

test('a kept line is waiting until any of its words are on a slide', () => {
  const line = (id, state, ...words) => ({id, state, words: words.map(([lineId, text]) => ({lineId, text}))}), frames = [{words: [{lineId: 'L1', text: 'Then we wait.'}]}, {words: [{lineId: 'L4', text: 'The straw goes on,'}]}];
  const lines = [line('a', 'ready', ['L1', 'Then we wait.']), line('b', 'ready', ['L2', 'Not once.']), line('c', 'ready', ['L4', 'The straw goes on, and the rows are dark.']), line('d', 'changed')];
  assert.deepEqual(plain(C.waiting(lines, frames).map(l => l.id)), ['b']);
  assert.equal(C.unfit(lines), 'One line you kept was changed after its transcript was put in use.'); assert.equal(C.unfit(lines.slice(0, 3)), '');
  assert.equal(C.unfit([line('e', 'unused'), line('f', 'unused')]), '2 lines you kept come from a transcript this Carousel does not read.');
});

test('the saved pictures say how many, whether they are still there, and whether the slides changed since', () => {
  const s = {count: 3, files: ['01.png', '02.png', '03.png'], here: true, current: true};
  assert.equal(C.savedSays(null), null); assert.deepEqual(plain(C.savedSays(s)), {title: '3 pictures saved, 01.png to 03.png.', say: '', open: true});
  assert.match(C.savedSays({...s, current: false}).say, /changed after these were saved/); assert.deepEqual([C.savedSays({...s, here: false}).open, /no longer where/.test(C.savedSays({...s, here: false}).say)], [false, true]);
});

test('the page is version three\'s own screen at carousel/:id, its subject page leads to it, and it has no command that posts', () => {
  const js = read('public/v3/screens/carousel.js'), html = read('public/v3/index.html'); assert.match(js, /route:'carousel\/:id'/); assert.match(html, /screens\/carousel\.js/); assert.match(html, /screens\/carousel\.css/); assert.match(read('public/v3/README.md'), /`carousel\/:id`/);
  assert.deepEqual([...new Set([...js.matchAll(/v2\.call\('([^']+)'/g)].map(m => m[1]))].sort(), ['instagram.from-kept', 'instagram.kept-lines', 'instagram.layout', 'instagram.pictures.get', 'instagram.pictures.open', 'instagram.pictures.post', 'instagram.plan.get', 'instagram.render', 'instagram.templates']);
  assert.match(read('public/v2/screens/subject.js'), /instagram\.from-kept/); assert.doesNotMatch(js + read('public/v3/screens/carousel.css'), /—/);
});
