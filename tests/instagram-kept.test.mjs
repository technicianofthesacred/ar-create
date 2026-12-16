// A Carousel from the lines he kept: the first arrangement word for word and never cut, what cannot be used said and nothing
// made, the finished pictures numbered in slide order, all of them or none, and nothing posted. Invented content only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {createInstagramStudio} from '../runtime/services/instagram-studio.mjs';
import {createInstagramKept} from '../runtime/services/instagram-kept.mjs';
import {deriveLines, wholeness} from '../runtime/services/instagram-transcript.mjs';
import {findCommand, describeRoutes} from '../runtime/commands.mjs';
import {withActor} from '../runtime/services/actor.mjs';
import * as L from '../public/lib/carousel-from-lines.js';

const JOB = '71111111-2222-4333-8444-555555555555', OTHER = '81111111-2222-4333-8444-555555555555', T = '11111111-2222-4333-8444-555555555555', LATE = '12111111-2222-4333-8444-555555555555', PHOTOS = [2, 3, 4].map(n => n + '1111111-2222-4333-8444-555555555555');
const SAID = [['Mrs. Oda', 'The straw goes on twenty days before we pick. Not nineteen.'], ['Speaker 2', 'And if the rain comes early?'], ['Mrs. Oda', 'Then we wait. You cannot hurry a leaf that is wet.'], ['Mrs. Oda', 'She did, every year: "Wait," she said.'], ['Mrs. Oda', 'Go.']];
const at = s => '0:00:' + String(s).padStart(2, '0'), file = (job, said) => '# A talk\n\n' + said.map(([who, text], i) => `<!-- ar-segment:${job}:${i} -->\n**${who} [${at(i * 5)}–${at(i * 5 + 4)}]:** ${text}`).join('\n\n') + '\n';
const BODY = {[T]: file(JOB, SAID), [LATE]: file(OTHER, [['Mr. Tan', 'The kettle sings first.']])}, hash = t => crypto.createHash('sha256').update(t).digest('hex');
const ADRIAN = 'human:adrian', AGENT = 'agent:claude-code', as = (actor, fn) => withActor({actor, client: 'http'}, fn), op = () => crypto.randomUUID();
const line = (i, more = {}) => ({id: 'K' + i, jobId: JOB, indexes: [i], start: i * 5, end: i * 5 + 4, speaker: SAID[i][0], words: SAID[i][1], state: 'kept', ...more});
const material = {transcripts: [{sourceId: T, sourceHash: hash(BODY[T])}], photos: PHOTOS.map(sourceId => ({sourceId}))};
const png = (w = 1080, h = 1350, tag = 0) => {const b = Buffer.alloc(40); b.write('\x89PNG\r\n\x1a\n', 0, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); b.writeUInt32BE(tag, 33); return b;};
function fresh({kept = [line(0), line(2), line(3)], hold = null, picture = async ({frame}) => png(1080, 1350, frame)} = {}) {
  const dataDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ig-kept-'))), missing = new Set(), opened = [], state = {kept, drawn: []};
  const library = {snapshot: async (id, {includeBody} = {}) => {if (missing.has(id)) throw Error('missing'); if (BODY[id]) return {id, hash: hash(BODY[id]), path: '/x/talk.md', text: includeBody ? BODY[id] : undefined}; if (PHOTOS.includes(id)) return {id, hash: 'b'.repeat(64), path: '/x/' + id + '.jpg'}; throw Error('missing');}};
  const desk = {holdFor: () => hold, scopesLinkedTo: () => [], assertNotHeld: () => {if (hold) throw Object.assign(new Error(hold.summary), {status: 423});}};
  const studio = createInstagramStudio({dataDir, library, teaTerms: [], consentDesk: hold ? desk : null});
  const made = createInstagramKept({dataDir, library, studio, keptLines: async () => ({lines: state.kept}), picture: async a => {state.drawn.push(a.frame); return picture(a);}, openFolder: async f => {opened.push(f);}});
  return {dataDir, studio, made, missing, opened, state, from: (more = {}, who = ADRIAN) => as(who, () => made.fromKept({operationId: op(), subject: 'proj-1', title: 'Straw: over/rows', material, ...more})), plans: () => {try {return fs.readdirSync(path.join(dataDir, 'instagram-plans')).filter(n => /^[0-9a-f-]{36}\.json$/.test(n)).length;} catch {return 0;}}};
}
const text = f => f.words.map(w => w.text).join(' '), expect = p => ({id: p.id, operationId: op(), expectedRevision: p.revision, expectedHash: p.hash});

test('a transcript this app wrote is read as speech only: its labels are never words, and a dot in a name ends no sentence', () => {
  const r = deriveLines(T, BODY[T]);
  assert.deepEqual(r.lines.slice(1, 4).map(l => [l.speaker, l.text]), [['Mrs. Oda', 'The straw goes on twenty days before we pick.'], ['Mrs. Oda', 'Not nineteen.'], ['Speaker 2', 'And if the rain comes early?']]);
  for (const l of r.lines) assert.equal(BODY[T].slice(l.start, l.end), l.text); assert.ok(r.lines.every(l => !/ar-segment|\*\*/.test(l.text))); assert.equal(wholeness(BODY[T], r.lines, r.labels).missing, 0);
});

test('his press on Carousel gives slides of his kept lines, word for word and in order, each photograph used once, and no caption', async () => {
  const f = fresh(), p = await f.from(), l = p.layouts.carousel;
  assert.deepEqual(l.frames.map(text), [SAID[0][1], SAID[2][1], SAID[3][1]]); assert.deepEqual(l.frames.map(x => x.photos.map(y => y.photoId)), [['P1'], ['P2'], ['P3']]); assert.deepEqual(l.frames.map(x => x.credit), ['Mrs. Oda', 'Mrs. Oda', 'Mrs. Oda']);
  assert.equal(l.frames[0].role, 'cover'); assert.equal(l.frames[0].templateId, L.COVER); assert.equal(l.caption.text, ''); assert.equal(l.captionFinal, null); assert.equal(p.chosen.by, ADRIAN); assert.deepEqual(p.ready, {}); assert.equal(f.plans(), 1);
  assert.deepEqual((await f.made.lines({id: p.id})).lines.map(x => x.state), ['ready', 'ready', 'ready']);
  const g = fresh(), q = await g.from({}, AGENT); assert.equal(q.layouts.carousel.frames.length, 3); assert.equal(q.chosen, null, 'an assistant leaves the choice to him');
});

test('with no kept line, one slide of words, a changed line or a transcript not in use it says which, and makes nothing', async () => {
  const no = async (kept, message, more) => {const f = fresh({kept}); await assert.rejects(f.from(more), e => e.status === 409 && message.test(e.message), String(message)); assert.equal(f.plans(), 0);};
  await no([], /No line is kept yet/); await no([line(4)], /at least 2 slides/); await no([line(0, {words: 'The straw goes on thirty days.'})], /changed after the transcript was put in use/);
  await no([line(0, {jobId: OTHER, words: 'Nobody said this.'})], /not in use yet/);
  const f = fresh({kept: [line(0), line(1, {words: 'And if the rain is early?', state: 'corrected'}), line(0, {id: 'KX', jobId: OTHER, words: 'The kettle sings first.'}), line(2)]}), p = await f.from();
  assert.deepEqual(p.layouts.carousel.frames.map(text), [SAID[0][1], SAID[2][1]]); assert.deepEqual((await f.made.lines({id: p.id})).lines.map(x => [x.id, x.state]), [['K0', 'ready'], ['K1', 'changed'], ['KX', 'unused'], ['K2', 'ready']]);
});

test('a Carousel with nothing in it is filled, and one with slides is left alone', async () => {
  const f = fresh(), bare = await as(ADRIAN, () => f.studio.propose({operationId: op(), subject: 'proj-1', title: 'Straw', material}));
  const p = await as(ADRIAN, () => f.made.fromKept(expect(bare))); assert.equal(p.id, bare.id); assert.equal(p.title, 'Straw'); assert.equal(p.layouts.carousel.frames.length, 3);
  await assert.rejects(as(ADRIAN, () => f.made.fromKept(expect(p))), e => e.status === 409 && /already has something/.test(e.message));
});

test('a long sentence goes over two slides at a pause, nothing is dropped, and what finds no room is named', () => {
  const long = Array.from({length: 60}, (_, i) => 'word' + i + (i % 9 === 8 ? ',' : '')).join(' ') + '.', parts = L.pieces(long);
  assert.ok(parts.length > 1 && parts.every(p => p.length <= L.ROOM && long.includes(p))); assert.equal(parts.join(' '), long); assert.match(parts[0], /,$/);
  const a = L.arrange({lines: Array.from({length: 23}, (_, i) => ({id: 'k' + i, words: [{lineId: 'L' + i, text: 'Line ' + i + '.'}]})), photoIds: ['P1', 'P2']});
  assert.equal(a.frames.length, 20); assert.deepEqual(a.left, ['k20', 'k21', 'k22']); assert.deepEqual(a.frames.flatMap((f, i) => f.photos.length ? [i] : []), [0, 10]); assert.equal(a.frames[1].templateId, L.WORDS_ONLY);
  const two = L.arrange({lines: [{id: 'k', words: [{lineId: 'L1', text: 'One.'}, {lineId: 'L2', text: 'Two.'}]}]}); assert.deepEqual(two.frames.map(text), ['One.', 'Two.']);
  const [x, y] = two.frames, on = L.withPhoto(y, 'P1', {holds: 0}); assert.equal(on.templateId, L.INNER[0]); assert.deepEqual(on.words, y.words); assert.equal(L.withPhoto(on, 'P2', {holds: 1}).templateId, on.templateId); assert.equal(L.withPhoto(on, null).templateId, L.WORDS_ONLY);
  assert.deepEqual(L.moved([x, y], 0, 1).map(f => [text(f), f.role]), [['Two.', 'cover'], ['One.', 'inner']]);
});

test('Save the pictures writes every slide, numbered in order, into a new folder; a change afterwards is said, a caption is not a change', async () => {
  const f = fresh(), p = await f.from(); assert.deepEqual(await f.made.pictures({id: p.id}), {id: p.id, saved: null});
  const body = expect(p), {saved} = await as(ADRIAN, () => f.made.save(body));
  assert.deepEqual(saved.files, ['01.png', '02.png', '03.png']); assert.ok(saved.here && saved.current); assert.match(path.basename(saved.folder), /^Straw over rows, \d{4}-\d\d-\d\d \d\d\.\d\d$/);
  assert.deepEqual(saved.files.map(n => fs.readFileSync(path.join(saved.folder, n)).readUInt32BE(33)), [0, 1, 2], 'each number is its slide');
  assert.equal((await as(ADRIAN, () => f.made.save(body))).replayed, true); assert.equal(f.state.drawn.length, 3, 'asked twice, made once');
  const l = p.layouts.carousel, set = more => as(ADRIAN, async () => f.studio.layout({...expect(await f.studio.read({id: p.id})), storyId: l.storyId, format: 'carousel', frames: l.frames, ...more}));
  let now = await set({caption: {parts: [{kind: 'draft', text: 'My grandmother called it “the long wait”.'}]}}); assert.equal(now.layouts.carousel.caption.text, 'My grandmother called it “the long wait”.', 'his own words, with his own quotation marks'); assert.equal((await f.made.pictures({id: p.id})).saved.current, true);
  now = await set({frames: L.moved(l.frames, 2, 0)}); assert.equal((await f.made.pictures({id: p.id})).saved.current, false);
  const again = await as(ADRIAN, () => f.made.save(expect(now))); assert.notEqual(again.saved.folder, saved.folder); assert.equal(fs.readdirSync(saved.folder).length, 3, 'the earlier pictures are untouched'); assert.equal(fs.readdirSync(path.dirname(saved.folder)).length, 2);
  await as(ADRIAN, () => f.made.open({id: p.id})); assert.deepEqual(f.opened, [again.saved.folder]);
});

test('all the pictures or none: a photograph gone, a slide that did not draw, a change meanwhile, or a hold saves nothing', async () => {
  const none = f => {try {return fs.readdirSync(path.join(f.dataDir, 'carousel-pictures')).length;} catch {return 0;}};
  let f = fresh(), p = await f.from(); f.missing.add(PHOTOS[1]); await assert.rejects(as(ADRIAN, () => f.made.save(expect(p))), e => e.status === 409 && /photograph on slide 2/.test(e.message)); assert.equal(none(f), 0);
  f = fresh({picture: async ({frame}) => frame === 2 ? png(1080, 900) : png()}); p = await f.from(); await assert.rejects(as(ADRIAN, () => f.made.save(expect(p))), /Slide 3 did not come out/); assert.equal(none(f), 0);
  f = fresh(); p = await f.from(); await assert.rejects(as(ADRIAN, () => f.made.save({...expect(p), expectedRevision: p.revision - 1})), e => e.status === 409);
  await assert.rejects(as(AGENT, () => f.made.save(expect(p))), e => e.status === 403); await assert.rejects(as(AGENT, () => f.made.open({id: p.id})), e => e.status === 403); assert.equal(none(f), 0);
  const g = fresh({hold: {held: true, summary: 'Mrs. Oda has not answered.', link: '#'}}); p = await g.from(); await assert.rejects(as(ADRIAN, () => g.made.save(expect(p))), e => e.status === 423); assert.equal(none(g), 0);
});

test('the commands: an assistant may arrange and read, and only Adrian saves the pictures or opens the folder', () => {
  const list = describeRoutes([]), of = (m, p) => findCommand(list, m, p);
  assert.equal(of('POST', '/api/instagram/from-kept').name, 'instagram.from-kept'); assert.equal(of('GET', '/api/instagram/kept-lines').name, 'instagram.kept-lines');
  for (const p of ['/api/instagram/pictures', '/api/instagram/pictures/open']) assert.match(JSON.stringify(of('POST', p)), /human/); assert.doesNotMatch(JSON.stringify(of('POST', '/api/instagram/from-kept')), /human/);
});
