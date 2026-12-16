// The plain half of the page a transcript is read on, and the one press that puts it to use. The drawing, the typing and
// the sound are in tests/v3-subject-intake.browser.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const made = {module: {exports: {}}}; made.globalThis = made;
vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/subject-transcript.js', import.meta.url), 'utf8'), made);
const plain = v => v === undefined ? v : JSON.parse(JSON.stringify(v));
const T = made.module.exports;
const two = [{id: 'a', name: null}, {id: 'b', name: null}];
const view = (segments, paragraphs, more = {}) => ({segments: segments.map(([speaker, text], index) => ({index, start: index * 5, end: index * 5 + 4, speaker, text, shown: text})), paragraphs, speakers: two, leftOut: [], ...more});

test('a new passage where the voice changes or pauses, and a name only where the voice changes', () => {
  const v = view([['a', 'One.'], ['a', 'Two.'], ['b', 'Three?'], ['a', 'Four.'], ['a', 'Five.']], [[0, 1], [2], [3], [4]]);
  assert.deepEqual(plain(T.passages(v)).map(p => [p.indexes, p.speaker, p.named]), [[[0, 1], 'a', true], [[2], 'b', true], [[3], 'a', true], [[4], 'a', false]]);
  assert.deepEqual(plain(T.passages(view([['a', 'One.'], ['b', 'Two.']], [[0, 1]]))).map(p => p.indexes), [[0], [1]], 'two voices never share a passage');
});
test('a long stretch by one voice is broken only after a sentence, and no line is lost', () => {
  const long = 'word '.repeat(130).trim(), v = view([['a', long], ['a', long + '.'], ['a', 'Next.']], [[0, 1, 2]]);
  assert.deepEqual(plain(T.passages(v)).map(p => p.indexes), [[0, 1], [2]]);
});
test('a passage reads as corrected, and a line taken out whole is still named', () => {
  const v = view([['a', 'Bred.'], ['a', 'Um.']], [[0, 1]], {leftOut: [1]}); v.segments[0].shown = 'Bread.';
  assert.deepEqual(plain(T.wordsOf(v, {indexes: [0, 1]})), {text: 'Bread.', out: ['Um.']});
});
test('voices are numbered until he names them; none is guessed to be his', () => {
  assert.equal(T.nameOf(two, 'b'), 'Speaker 2'); assert.equal(T.nameOf(two, 'x'), '');
  assert.deepEqual(plain(T.missingNames([{id: 'a', name: 'Mrs. Oda'}, {id: 'b', name: null}])), {b: 'Speaker 2'}, 'only the voices he left are written, under the name he saw');
  assert.equal(T.voices(two), 'two voices'); assert.equal(T.voices([{id: 'a', name: 'Mrs. Oda'}, {id: 'b', name: 'Speaker 2'}]), 'two voices');
  assert.equal(T.voices([{id: 'a', name: 'Mrs. Oda'}, {id: 'b', name: 'Ken'}]), 'Mrs. Oda and Ken'); assert.equal(T.voices([], 1), 'one voice'); assert.equal(T.voices([], 0), '');
  assert.deepEqual(plain(T.voiceless(view([['a', 'x'], [null, 'y'], ['gone', 'z']], [[0, 1, 2]]))), [1, 2]);
});
test('the time, the passage being said, and the line at the foot', () => {
  assert.deepEqual([0, 65, 3725].map(T.clock), ['0:00', '1:05', '1:02:05']);
  assert.deepEqual([-1, 0, 7, 99].map(t => T.at([{start: 0}, {start: 5}, {start: 9}], t)), [-1, 0, 1, 2]);
  assert.equal(T.standing({}), ''); assert.equal(T.standing({edits: 1}), '1 correction saved.'); assert.equal(T.standing({edits: 2, used: true}), 'In use. 2 corrections saved.'); assert.equal(T.standing({kept: 1}), '1 line kept.'); assert.equal(T.standing({kept: 3, edits: 1, used: true}), 'In use. 3 lines kept. 1 correction saved.');
  assert.match(T.standing({edits: 2, changed: true}), /^Changed since you used it\./);
});

/** An app that answers the commands and remembers what it was asked. */
function app({reviewed = false, row = {}, canCapture = true, names = two} = {}) {
  const asked = [], call = async (name, input) => {
    const what = name === '.transcription.id.action' ? input.action : name; asked.push([what, plain(input)]);
    if (name === '.transcription.id.look') return {reviewStatus: reviewed ? 'reviewed' : 'unreviewed', reviewedBy: reviewed ? 'human:adrian' : null, speakers: names};
    if (what === 'recover' || what === 'speakers') return {expected: {json: what}};
    if (name === 'transcript-check.id') return {expected: {json: 'final'}};
    if (name === 'recordings.source') return {source: {id: 's1'}};
    if (name === 'study-draft.capture-sources.list') return {canCapture, sourcesHash: 'h', sources: [{id: 'other', hash: 'o', eligible: true}, {id: 's1', hash: 'x', eligible: true, ...row}]};
    return {};
  };
  return {v2: {call}, asked, names: () => asked.map(x => x[0])};
}
const scope = () => ({bindingId: 'b', parentStudyId: 'p'}), attach = async () => {};
test('one press names what he left, confirms, keeps, attaches, and gives Check this transcript and no other', async () => {
  const a = app(), put = []; assert.deepEqual(plain(await T.use({v2: a.v2, job: 'j', attach: async id => put.push(id), scope})), {check: true});
  assert.deepEqual(a.names(), ['.transcription.id.look', 'recover', 'speakers', 'review', 'transcript-check.id', 'recordings.source', 'study-draft.capture-sources.list', 'study-draft.capture-sources']);
  assert.deepEqual(a.asked[2][1].names, {a: 'Speaker 1', b: 'Speaker 2'}); assert.deepEqual(a.asked[3][1].expected, {json: 'speakers'}, 'the review is of the bytes that carry the names');
  assert.deepEqual(put, ['s1']); assert.deepEqual(a.asked.at(-1)[1].sources, [{sourceId: 's1', sourceHash: 'x'}]);
});
test('pressed again after a part failed, it does only what is left', async () => {
  const a = app({reviewed: true}); await T.use({v2: a.v2, job: 'j', attach, scope}); assert.ok(!a.names().some(n => ['recover', 'speakers', 'review'].includes(n)));
  const b = app({row: {eligible: false, capturedCurrent: true}}); await T.use({v2: b.v2, job: 'j', attach, scope}); assert.equal(b.names().at(-1), 'study-draft.capture-sources.list');
});
test('one he stopped comes back only as itself; a subject Check cannot read still keeps the transcript', async () => {
  const a = app({row: {eligible: false, stopped: true, confirmedByYou: true}}); await T.use({v2: a.v2, job: 'j', attach, scope}); assert.deepEqual(a.asked.at(-1)[1].sources, [{sourceId: 's1', sourceHash: 'x', again: true}]);
  assert.deepEqual(plain(await T.use({v2: app({canCapture: false}).v2, job: 'j', attach, scope})), {check: false}); assert.deepEqual(plain(await T.use({v2: app().v2, job: 'j', attach, scope: () => null})), {check: false});
});
test('what was not done is said, and what was', async () => {
  await assert.rejects(T.use({v2: app().v2, job: 'j', attach: async () => {throw new Error('no');}, scope}), /You have confirmed it, but it could not be put with this subject/);
  await assert.rejects(T.use({v2: app({row: {eligible: false, reason: 'Set aside in the Library.'}}).v2, job: 'j', attach, scope}), /Check could not take it: Set aside in the Library\./);
});
