// The plain half of the one-card subject page: what a row says for every state a file can be in, and what the card says
// of them all. The drawing and the real drops are in tests/v3-subject-intake.browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
// A page script, run as the page runs it: in its own world, with nothing of a page in it.
const made = {module: {exports: {}}, URL}; made.globalThis = made;
vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/subject-intake.js', import.meta.url), 'utf8'), made);
const plain = v => v === undefined ? v : JSON.parse(JSON.stringify(v));// its objects belong to that other world
const intake = Object.fromEntries(Object.entries(made.module.exports).map(([k, f]) => [k, typeof f === 'function' ? (...a) => plain(f(...a)) : f]));
const on = {ready: true}, off = {ready: false};
const job = (state, more = {}) => ({id: 'j1', sourceId: 'a', state, durationSeconds: 2880, ...more});

test('a recording says where it is, with a figure only where the app has one', () => {
  const say = (j, cap = on) => {const {state, say, act = null, bar = null} = intake.recordingRow(j, cap); return {state, say, act, bar};};
  assert.deepEqual(say(job('running', {progress: {doneSeconds: 720, durationSeconds: 2880}})), {state: 'working', say: 'Recording, 48 minutes. Writing it out: 12 minutes done.', act: null, bar: .25});
  assert.deepEqual(say(job('running', {progress: {doneSeconds: 0, durationSeconds: 2880}})), {state: 'working', say: 'Recording, 48 minutes. Writing it out.', act: null, bar: true}, 'nothing done yet: a moving bar and no number');
  assert.equal(say(job('queued')).say, 'Recording, 48 minutes. Waiting for the one before it.');
  assert.equal(say(job('done', {transcriptReady: true, speakerCount: 2})).say, 'Recording, 48 minutes. Written out, two voices');
  assert.equal(say(job('done', {transcriptReady: true})).say, 'Recording, 48 minutes. Written out', 'voices that were not counted are not mentioned');
});
test('what goes wrong with a recording is named, and Try again is offered only where it can help', () => {
  const row = (j, cap = on) => {const r = intake.recordingRow(j, cap); return [r.state, r.act || null, r.say];};
  assert.deepEqual(row(job('failed', {error: 'The speech model stopped.', progress: {doneSeconds: 1800}})), ['needs', 'retry', 'The writing out stopped at minute 30. The recording itself is safe.']);
  for (const [state, act] of [['saved', 'start'], ['failed', 'retry']]) assert.deepEqual(row(job(state), off), ['needs', act, 'The part that writes out recordings is not running. The recording itself is safe.']);
  assert.deepEqual(row(job('failed', {error: 'No speech was found.'})).slice(0, 2), ['kept', null]);
  assert.deepEqual(row(job('failed', {error: 'Could not decode the file.'})).slice(0, 2), ['kept', null]);
  assert.deepEqual(row(job('saved')), ['idle', 'start', 'Recording, 48 minutes. It has not been written out yet.'], 'an old recording waits for him to start it');
});
test('a document is read, kept as it is, or can be tried again', () => {
  const row = document => {const r = intake.documentRow({rel_path: 'x/notes.pdf', document}); return [r.state, r.act || null, r.say];};
  assert.deepEqual(row({state: 'read', pages: 9}), ['ready', null, 'PDF, 9 pages']);
  assert.deepEqual(row({state: 'kept', message: 'A scan.'}), ['kept', null, 'A scan.']);
  assert.deepEqual(row({state: 'failed', message: 'Locked up.'}), ['needs', 'read', 'Locked up.']);
});
test('rows keep one order and one name while files arrive, and photographs are one row', () => {
  const photo = i => ({id: 'p' + i, title: 'IMG ' + i, kind: 'photos', sourceKind: 'image', rel_path: `x/IMG ${i}.jpg`});
  const up = (id, name, more = {}) => ({id, name, title: name.replace(/\.\w+$/, ''), type: intake.typeOfName(name), state: 'sending', sent: .5, ...more});
  const before = intake.rowsOf({items: [photo(1)], uploads: [up(1, 'b.md'), up(2, 'talk.m4a'), up(3, 'IMG 1.jpg', {state: 'arrived', sourceId: 'p1', sent: 1}), up(4, 'IMG 2.jpg')]});
  assert.deepEqual(before.map(r => [r.key, r.name]), [['u:2', 'talk'], ['photos', '2 photographs'], ['u:1', 'b']]);
  assert.equal(before[1].say, 'Adding them: 1 of 2 done.'); assert.equal(before[1].bar, .75);
  const after = intake.rowsOf({items: [{id: 'n1', title: 'b', kind: 'notes', sourceKind: 'note', rel_path: 'x/b.md'}, photo(1), photo(2)], uploads: [up(1, 'b.md', {state: 'arrived', sourceId: 'n1', sent: 1}), up(2, 'talk.m4a')], keys: new Map([['n1', 'u:1']])});
  assert.deepEqual(after.map(r => r.key), ['u:2', 'photos', 'u:1'], 'an arrived file stays in the row it had');
  assert.equal(intake.contents(after), '1 recording, 2 photographs, 1 note');
});
test('the card counts what is ready, and turns warm only when something needs him', () => {
  const t = (...states) => {const r = intake.tally(states.map(state => ({state}))); return [r.say, r.you];};
  assert.deepEqual(t(), ['', false]); assert.deepEqual(t('ready'), ['Ready', false]); assert.deepEqual(t('ready', 'ready'), ['Both ready', false]);
  assert.deepEqual(t('ready', 'ready', 'ready'), ['All 3 ready', false]); assert.deepEqual(t('ready', 'working'), ['1 of 2 ready', false]);
  assert.deepEqual(t('ready', 'needs'), ['1 ready, 1 needs you', true]); assert.deepEqual(t('ready', 'kept'), ['1 ready, 1 kept as it is', false]);
});
test('a file too large or refused says so and is not offered again; one that broke on the way is', () => {
  assert.equal(intake.MAX, 4 * 1024 ** 3);
  const base = {id: 1, name: 'a.mov', title: 'a', type: 'recording', state: 'failed', message: 'Why.'};
  assert.equal(intake.uploadRow({...base, final: true}).act, null); assert.equal(intake.uploadRow(base).act, 'again');
  assert.equal(intake.twice(['a.pdf']), '“a.pdf” is already here, so it was not added twice.'); assert.equal(intake.twice(['a', 'b']), '2 files were already here, so they were not added twice.');
});
test('a typed line is a link only when it is an address and nothing else; a note is named by its first words', () => {
  assert.equal(intake.asLink('example.com/straw'), 'https://example.com/straw'); assert.equal(intake.asLink('see example.com'), null); assert.equal(intake.asLink('straw'), null); assert.equal(intake.asLink('javascript:alert(1)'), null);
  assert.equal(intake.noteName('# Why twenty: days?\nmore'), 'Why twenty days.md'); assert.equal(intake.noteName('...'), 'Note.md');
});
test('the opening of a transcript stops where the second voice starts', () => {
  const look = {speakers: [{id: 'A'}, {id: 'B'}], segments: [{speaker: 'A', text: 'One.'}, {speaker: 'A', text: 'Two.'}, {speaker: 'B', text: 'Three.'}]};
  assert.deepEqual({...intake.opening(look)}, {who: 'Speaker 1', named: true, text: 'One. Two.'}); assert.equal(intake.opening({segments: []}), null);
});
test('a ready row says what it is, once: the card already says all are ready', () => {
  const photo = (i, title) => ({id: 'p' + i, title, kind: 'photos', sourceKind: 'image', rel_path: `x/${title}.jpg`});
  const rows = intake.rowsOf({items: [{id: 'n1', title: 'My notes', kind: 'notes', sourceKind: 'note', rel_path: 'x/b.md'}, {id: 't1', title: 'Voice note', kind: 'notes', sourceKind: 'transcript', rel_path: 'x/t.md'}, {id: 'l1', title: 'A page', kind: 'links'}, photo(1, 'Rows under straw'), photo(2, 'The net'), photo(3, 'Leaves'), photo(4, 'The first cup')]});
  assert.deepEqual(rows.map(r => [r.name, r.say, r.state]), [['4 photographs', 'Rows under straw, and three more', 'ready'], ['A page', 'Link', 'ready'], ['My notes', 'Note', 'ready'], ['Voice note', 'Transcript', 'ready']]);
  for (const r of rows) assert.doesNotMatch(r.say, /Ready/);
  assert.equal(intake.tally(rows).say, 'All 4 ready');
  assert.equal(intake.photoSay([photo(1, 'One')], 1), 'Photograph'); assert.equal(intake.photoSay([photo(1, 'One'), photo(2, 'Two')], 2), 'One, and one more'); assert.equal(intake.photoSay([], 3), 'Photographs');
});
