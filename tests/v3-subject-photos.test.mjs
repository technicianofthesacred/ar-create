// Photographs, opened from a subject's page (public/v3/screens/subject-photos.js): which photographs he can choose from,
// what one press saves, and the words the page uses. Then the page's own promises, read from its files: the step is one
// piece of paper, a sheet from this page leans on the app's one sheet and does not draw its own, and version two is as it was.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = rel => fs.readFileSync(new URL('../public/' + rel, import.meta.url), 'utf8');
const made = {module: {exports: {}}}; made.globalThis = made;
vm.runInNewContext(read('v3/screens/subject-photos.js'), made);
const P = made.module.exports, plain = v => JSON.parse(JSON.stringify(v));
const own = [{id: 'a', title: 'Rows under straw'}, {id: 'b', title: 'The net'}, {id: 'c', title: 'Leaves'}];

test('he chooses from the photographs he already has, in the order the page shows them, each once', () => {
  assert.deepEqual(plain(P.tilesOf({own})).map(t => [t.id, t.name, t.saved, t.was]), [['a', 'Rows under straw', false, false], ['b', 'The net', false, false], ['c', 'Leaves', false, false]]);
  const kept = [{sourceId: 'c', name: 'leaves.jpg', selected: true, caption: 'At picking', credit: ''}, {sourceId: 'z', name: 'from-the-library.png', selected: false}];
  const tiles = plain(P.tilesOf({kept, own, extra: [{id: 'a', name: 'again.jpg'}, {id: 'n', name: 'new one.webp'}]}));
  assert.deepEqual(tiles.map(t => t.id), ['a', 'b', 'c', 'z', 'n'], 'a saved photograph stays where it was; one from the Library comes after');
  assert.deepEqual(tiles[2], {id: 'c', name: 'Leaves', saved: true, was: true, caption: 'At picking', credit: '', missing: false});
  assert.equal(tiles[3].name, 'from-the-library'); assert.equal(tiles[4].name, 'new one');
  assert.deepEqual(plain(P.tilesOf()), []);
});
test('one press saves only what changed: new ones are added, a choice or a caption is updated', () => {
  const tiles = P.tilesOf({kept: [{sourceId: 'c', name: 'c.jpg', selected: true, caption: '', credit: ''}, {sourceId: 'z', name: 'z.jpg', selected: false, caption: 'Old', credit: 'Me'}], own});
  assert.deepEqual(plain(P.planOf(tiles, new Set(['c']))), {add: [], update: [], changes: 0}, 'nothing changed, nothing sent');
  assert.deepEqual(plain(P.planOf(tiles, new Set(['a', 'z']), {a: {caption: 'First light', credit: ''}})), {add: ['a'], update: [{sourceId: 'a', selected: true, caption: 'First light', credit: ''}, {sourceId: 'c', selected: false, caption: '', credit: ''}, {sourceId: 'z', selected: true, caption: 'Old', credit: 'Me'}], changes: 4});
  assert.deepEqual(plain(P.planOf(tiles, new Set(['c']), {b: {caption: 'Typed, then left out', credit: ''}})).changes, 0, 'words typed for one he did not choose are not saved');
  assert.deepEqual(plain(P.planOf(tiles, new Set(['c']), {c: {caption: '', credit: 'A. R.'}})).update, [{sourceId: 'c', selected: true, caption: '', credit: 'A. R.'}]);
});
test('the count is said in words', () => {
  assert.deepEqual([0, 1, 2, 4, 12].map(P.chosenSay), ['None chosen', 'One chosen', 'Two chosen', 'Four chosen', '12 chosen']);
});
test('the step uses the page’s words, not the workspace’s', () => {
  const js = read('v3/screens/subject-photos.js');
  for (const say of ['Add photographs', 'Choose from the Library', 'Place them in the ', 'Captions and credits']) assert.ok(js.includes(say), say);
  for (const old of ['Upload photos', 'From library', 'Drop photos here', 'in this piece', 'No photos added yet']) assert.ok(!js.includes(old), old);
  assert.match(read('v3/index.html'), /<script src="screens\/subject-intake\.js"><\/script>\s*<script src="screens\/subject-photos\.js"><\/script>\s*<script src="\/v2\/screens\/subject\.js"><\/script>/, 'loaded before the subject screen that uses it');
  assert.doesNotMatch(read('v2/index.html'), /subject-photos|subject-intake/, 'version two does not load it');
});
test('a subject’s page says things once, in the mock’s words', () => {
  const js = read('v3/screens/subject-intake.js');
  for (const gone of ['Drop your files here', 'Its steps are shown here', 'done in ${where}', '>Show<', 'Choose files']) assert.ok(!js.includes(gone), gone);
  for (const say of ['Add files', 'or drop them anywhere on this page', "'In the Magazine':'In Advanced'", "line('Then',parts", 'Nothing added yet', 'aria-pressed="${on}"']) assert.ok(js.includes(say), say);
});
test('the styles: his title in the face his words have, tabs and lines that do not move, and no sheet frame of its own', () => {
  const css = read('v3/screens/subject-intake.css');
  assert.match(css, /\.subj \.subj-in h1\{font:700 var\(--size-page-title\)\/1\.3 var\(--font-words\)/, "22, from the master file");
  assert.match(css, /\.subj-paper\{[^}]*border:1px solid var\(--edge\);border-radius:var\(--r-surface\);background:var\(--surface-card\)/);
  assert.doesNotMatch(css, /\.subj-in-drop|dashed/, 'the dashed box is gone');
  // The sheet itself is shell/sheet.css's. Here: a width, and what is inside. No backdrop, shadow, corner or title line.
  const sheets = css.split('\n').filter(l => /subj-in-sheet|subj-optsdlg|v2-sheet/.test(l));
  assert.ok(sheets.length >= 2); for (const l of sheets) assert.doesNotMatch(l, /backdrop|box-shadow|border-radius|v2-sheet-in|v2-sheet-body|>header/, l);
  for (const l of css.split('\n')) {const rule = l.trim(); if (!rule || /^(\/\*|@|\}|[a-z ]*\*\/)/.test(rule) || !rule.includes('{')) continue; assert.match(rule, /^[^{]*(\.subj|subj-|dialog\.v2-sheet\.subj-)/, 'every rule is the subject page’s own: ' + rule.slice(0, 80));}
  assert.doesNotMatch(css, /:hover\{[^}]*(transform|margin|padding|font-weight|height|width)/, 'nothing moves on hover');
});
test('version two’s subject screen keeps its own look: every change is behind the one-column page', () => {
  const js = read('v2/screens/subject.js');
  assert.match(js, /const body=gathering\(\)\?rows:old;/, 'Add a form is rows only in version three');
  assert.match(js, /if\(gathering\(\)&&root\.ArSubjectPhotos\)\{/, 'the chooser only in version three');
  assert.match(js, /const paper=gathering\(\)&&big/, 'the paper frame only in version three');
  assert.match(js, /if\(gathering\(\)&&s\.id==='slides'&&outputStudio\(form\)\)return v2\.href\('slides\/:id'/, 'an older Carousel’s slides open the slides');
  assert.ok(js.includes('<em>Needs: ${esc(k.needs)}</em>'), 'version two’s sheet is as it was');
});
