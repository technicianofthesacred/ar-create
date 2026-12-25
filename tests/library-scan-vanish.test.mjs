// A file can go while the Library is reading a folder: the transcription runner writes "RAW - name.md.<id>.part" beside
// its result, links it into place and removes it. Each test takes a file away at one exact moment of the scan, so it
// happens every time. Invented words and folders of their own.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createLibrary} from '../runtime/services/library.mjs';
import {createRecordings} from '../runtime/services/recordings.mjs';

async function made(t) {
  const dataDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'scan-vanish-'))); t.after(() => fs.rmSync(dataDir, {recursive: true, force: true}));
  let recordings;
  const library = createLibrary({dataDir, recordingState: id => recordings?.state(id), recordingSourceSnapshot: s => recordings?.sourceSnapshot(s)});
  recordings = createRecordings({dataDir, library});
  const dir = path.join(dataDir, 'recordings'), inbox = path.join(dir, 'vault/Workflow/0-Inbox');
  fs.writeFileSync(path.join(dir, 'Talk.m4a'), 'an invented recording');
  fs.writeFileSync(path.join(inbox, 'Notes.md'), 'Invented notes that stay.');
  const source = (await library.tree()).sources.find(s => s.rel_path === 'Talk.m4a');
  await recordings.retain(source);
  return {dataDir, dir, inbox, library, recordings, source};
}
/** Run `act` at the nth time the scan asks `call` about `file`, before ('before') or after ('after') the answer. */
function at(t, call, file, nth, when, act) {
  const real = fs[call]; let count = 0, done = false;
  const mock = t.mock.method(fs, call, function (asked, ...rest) {
    const mine = asked === file && !done && ++count === nth;
    if (mine && when === 'before') { done = true; act(); }
    const answer = real.call(this, asked, ...rest);
    if (mine && when === 'after') { done = true; act(); }
    return answer;
  });
  return {happened: () => done, stop: () => mock.mock.restore()};
}
// Where the scan asks about one file: 1 in the first pass's path check, 2 its own look, 3 in the second pass's path check.
const MOMENTS = [
  ['in the first pass, before its path is checked', 'existsSync', 1, 'before'],
  ['in the first pass, between the check and the look', 'existsSync', 1, 'after'],
  ['in the second pass, before its path is checked', 'existsSync', 2, 'before'],
  ['in the second pass, between the check and the look', 'existsSync', 2, 'after'],
  ['in the second pass, before its words are read', 'readFileSync', 1, 'before', true],
];

for (const [moment, call, nth, when, words] of MOMENTS) test('a new file that goes ' + moment + ' is not there this time, and nothing else is disturbed', async t => {
  const f = await made(t), file = path.join(f.inbox, words ? 'Passing.md' : 'Passing.bin');
  fs.writeFileSync(file, 'here for a moment ' + 'and some more words '.repeat(120));
  const gone = at(t, call, file, nth, when, () => fs.unlinkSync(file));
  await f.library.tree(); gone.stop(); const {jobs} = await f.recordings.list();
  assert.equal(gone.happened(), true, 'the file went at the moment named');
  assert.deepEqual([jobs.length, jobs[0].sourceId, jobs[0].originalAvailable], [1, f.source.id, true], 'his recording is still there');
  const after = await f.library.tree();
  assert.equal(after.roots.find(r => r.id === 'recordings').available, true);
  assert.deepEqual([...after.sources, ...after.missingSources].filter(s => /Passing/.test(s.rel_path || '')), [], 'no trace of it was kept');
  assert.equal(after.sources.some(s => /Notes\.md$/.test(s.rel_path)), true);
});

for (const [moment, call, nth, when] of MOMENTS.slice(0, 4)) test('a known file renamed ' + moment + ' is left out of that list only and keeps its identity', async t => {
  const f = await made(t), from = path.join(f.inbox, 'Notes.md'), to = path.join(f.inbox, 'Better name.md');
  const before = (await f.library.tree()).sources.find(s => s.path === from);
  const move = at(t, call, from, nth, when, () => fs.renameSync(from, to));
  const during = await f.library.tree(); move.stop();
  assert.equal(move.happened(), true);
  assert.equal(during.sources.some(s => s.id === before.id), false, 'not there this time');
  assert.equal(during.missingSources.some(s => s.id === before.id), false, 'and not called missing');
  const files = []; (function walk(folder) { files.push(...folder.files); folder.folders.forEach(walk); })(during.roots.find(r => r.id === 'recordings').tree);
  assert.equal(files.some(x => !x.sourceId), false, 'every listed file has its source');
  const after = await f.library.tree(), same = after.sources.filter(s => s.path === to);
  assert.deepEqual(same.map(s => s.id), [before.id], 'the next list finds it under its new name with the identity it had');
});

test('a known file renamed between the folder being listed and the file being looked at keeps its identity', async t => {
  const f = await made(t), from = path.join(f.inbox, 'Notes.md'), to = path.join(f.inbox, 'Better name.md');
  const before = (await f.library.tree()).sources.find(s => s.path === from);
  const move = at(t, 'statSync', from, 1, 'before', () => fs.renameSync(from, to));
  await f.library.tree(); move.stop(); assert.equal(move.happened(), true);
  assert.deepEqual((await f.library.tree()).sources.filter(s => s.path === to).map(s => s.id), [before.id]);
});

test('a known file really removed during a scan is called missing by the next one, and comes back as itself', async t => {
  const f = await made(t), file = path.join(f.inbox, 'Notes.md'), bytes = fs.readFileSync(file);
  const before = (await f.library.tree()).sources.find(s => s.path === file);
  const gone = at(t, 'existsSync', file, 2, 'before', () => fs.unlinkSync(file));
  await f.library.tree(); gone.stop();
  assert.equal((await f.library.tree()).missingSources.some(s => s.id === before.id), true);
  fs.writeFileSync(file, bytes);
  assert.equal((await f.library.tree()).sources.find(s => s.path === file).id, before.id);
});

test('a read that fails for any other reason is still an error', async t => {
  const f = await made(t), file = path.join(f.inbox, 'Locked.md'); fs.writeFileSync(file, 'cannot be read '.repeat(200));
  const real = fs.readFileSync, mock = t.mock.method(fs, 'readFileSync', function (asked, ...rest) {
    if (asked === file) throw Object.assign(new Error('EACCES: permission denied'), {code: 'EACCES'});
    return real.call(this, asked, ...rest);
  });
  await assert.rejects(f.library.tree(), {code: 'EACCES'});
  assert.equal((await f.recordings.list()).jobs.length, 1, 'his recording does not depend on that other file'); mock.mock.restore();
});

test('a folder that goes as a whole during the scan is unavailable, and nothing in it is called missing', async t => {
  const f = await made(t), away = f.dir + '-away', file = path.join(f.inbox, 'Notes.md');
  const gone = at(t, 'existsSync', file, 1, 'before', () => fs.renameSync(f.dir, away));
  const during = await f.library.tree(); gone.stop(); assert.equal(gone.happened(), true);
  assert.equal(during.roots.find(r => r.id === 'recordings').available, false);
  assert.deepEqual(during.missingSources, []);
  fs.renameSync(away, f.dir);
  assert.equal((await f.library.tree()).sources.find(s => s.path === file).rel_path.endsWith('Notes.md'), true);
});

test('a half-written file is not taken in; his own files that end the same way are', async t => {
  const f = await made(t), id = randomUUID();
  for (const name of [`RAW - Talk.md.${id}.part`, `RAW - Talk.md.${id}.tmp`, 'His own.part', 'His own.tmp']) fs.writeFileSync(path.join(f.inbox, name), 'invented');
  const names = (await f.library.tree()).sources.map(s => path.basename(s.rel_path)).filter(n => /\.(part|tmp)$/.test(n)).sort();
  assert.deepEqual(names, ['His own.part', 'His own.tmp']);
});
