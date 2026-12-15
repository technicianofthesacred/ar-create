// The pure half of the facts card and page (public/v3/screens/subject-facts.js): which findings show, what the card says in
// each state, and when a press would look again. Invented words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../public/v3/screens/' + f, import.meta.url), 'utf8');
const ctx = {}; ctx.window = ctx; vm.runInNewContext(read('subject-facts.js'), ctx);
const F = ctx.ArSubjectFacts, plain = v => JSON.parse(JSON.stringify(v));
const talk = {key: 'talk1', kind: 'transcript', id: 'a', hash: 'h1', title: 'Shade'}, note = {key: 'S1', kind: 'document', id: 'n1', title: 'Garden notes'}, atlas = {key: 'S2', kind: 'atlas', id: 'x', title: 'Under the straw', by: 'A. Writer', from: 'An Invented Magazine, Spring', page: 12};
const finding = (id, words, more = {}) => ({id, words, source: 'S1', quote: 'q', before: '', after: '', ...more});
const run = (id, more = {}) => ({id, kind: 'facts', jobId: 'a', state: 'done', startedAt: '1', finishedAt: '2', read: [talk, note, atlas], notRead: [], findings: [], ...more});
const view = (runs, runner = {ready: true}, atlas = true) => ({runs, runner, atlas}), used = [{jobId: 'a', hash: 'h1'}], material = [{id: 'n1', title: 'Garden notes'}];
const card = (v, more = {}) => plain(F.card(v, {used, material, human: true, when: x => x, ...more}));

test('the latest look is shown, with what he kept from an earlier one, each with its own source', () => {
  const v = view([run('1', {findings: [finding('a', 'Old and kept.', {answer: {keep: true}}), finding('b', 'Old.'), finding('c', 'Said both times.', {answer: {keep: true}})]}), run('2', {findings: [finding('d', 'New.', {source: 'S2'}), finding('e', 'Said both times.')]})]);
  assert.deepEqual(plain(F.findings(v).map(f => [f.words, f.run])), [['New.', '2'], ['Said both times.', '2'], ['Old and kept.', '1']]); assert.equal(F.named(F.findings(v)[0]), 'Under the straw, A. Writer, An Invented Magazine, Spring, page 12'); assert.equal(F.named(F.findings(v)[1]), 'Garden notes'); assert.equal(F.open(F.findings(v)), 2); assert.deepEqual(plain(F.kept(v).map(f => f.words)), ['Old and kept.']);
});
test('a press looks into a transcript once, and again only when its words or the sources are others', () => {
  assert.equal(F.toLook(view([]), used, material).length, 1); assert.equal(F.toLook(view([run('1', {state: 'running'})]), used, material).length, 0); assert.equal(F.toLook(view([run('1')]), used, material).length, 0); assert.equal(F.toLook(view([run('1', {state: 'failed'})]), used, material).length, 1);
  assert.equal(F.toLook(view([run('1')]), [{jobId: 'a', hash: 'h2'}], material).length, 1); assert.equal(F.toLook(view([run('1')]), used, [...material, {id: 'n2'}]).length, 1); assert.equal(F.toLook(view([run('1', {notRead: [{id: 'n2'}]})]), used, [...material, {id: 'n2'}]).length, 0, 'one that could not be read is not a new one'); assert.equal(F.toLook(view([run('1')]), [...used, {jobId: 'b', hash: 'h'}], material).length, 1);
});
test('the card says what will be read before he presses, and then what happened', () => {
  assert.deepEqual(card(view([])), {say: 'Not looked up yet. One press reads the transcript, 1 document or note and the Tea Atlas, with your Codex sign-in.', act: 'look'}); assert.match(card(view([]), {used: [...used, {jobId: 'b'}], material: []}).say, /One press reads 2 transcripts and the Tea Atlas,/);
  assert.equal(card(view([], {ready: true}, false)).say, 'Not looked up yet. One press reads the transcript and 1 document or note, with your Codex sign-in.', 'the Tea Atlas is named only where it is connected'); assert.deepEqual(card(view([], {ready: true}, false), {material: []}), {say: 'Add a document or a note first, so there is something to look in.', act: ''});
  assert.deepEqual(card(view([]), {human: false}), {say: 'Not looked up yet.', act: ''}); assert.equal(card(view([]), {used: []}), null, 'nothing before a transcript is in use'); assert.equal(card(null), null);
  assert.deepEqual(card(view([], {ready: false, say: 'Codex is not on this Mac, so nothing can be looked up.'})), {say: 'Codex is not on this Mac, so nothing can be looked up.', act: ''});
  assert.deepEqual(card(view([run('1', {state: 'running'})])), {say: 'Looking since 1. This carries on if you leave the page.', act: '', busy: true}); assert.deepEqual(card(view([run('1', {state: 'failed', say: 'Codex is not signed in.'})])), {say: 'Codex is not signed in.', act: 'look', again: true});
  assert.deepEqual(card(view([run('1', {findings: [finding('a', 'One.'), finding('b', 'Two.', {answer: {keep: false}})]})])), {say: '2 findings, 1 to look at. Looked up 2.', act: 'open'});
  assert.equal(card(view([run('1', {findings: [finding('a', 'One.')]}), run('2', {state: 'failed', say: 'Codex is busy.'})])).say, '1 finding, 1 to look at. Looked up 2. The last look did not finish. Codex is busy.', 'a failure never hides behind what was found before'); assert.equal(card(view([run('1')])).say, 'Nothing was found for this talk. Looked up 2.');
});
test('the page keeps to the house rules: no icons of its own, no long dash, no request of its own, one command for each press', () => {
  const js = read('subject-facts.js'), css = read('subject-facts.css'); assert.doesNotMatch(js + css, /—|<svg|\bfetch\s*\(|rgba?\(|#[0-9a-f]{6}\b/i); assert.match(js, /v2\.call\('subject-facts\.'\+name/); assert.deepEqual([...js.matchAll(/send\('(\w+)'/g)].map(m => m[1]), ['look', 'ask', 'decide']); assert.doesNotMatch(css, /font-size:\s*\d/);
});
