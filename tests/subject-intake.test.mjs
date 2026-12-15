// Adding anything to a subject: the file lands in the subject, a recording starts its transcript by itself, a PDF or a Word
// file is read, and what goes wrong is named. Invented files only; the transcription engine is a stand-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from '../runtime/server.mjs';
import {syntheticHome} from '../scripts/demo.mjs';
import {documentKind, paragraphs, readDocument} from '../runtime/services/document-text.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const tmp = t => {const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ar-intake-'))); t.after(() => fs.rmSync(dir, {recursive: true, force: true})); return dir;};
const has = program => {try {execFileSync('/usr/bin/which', [program], {env: {...process.env, PATH: process.env.PATH + ':/opt/homebrew/bin:/usr/local/bin'}}); return true;} catch {return false;}};

/** A small PDF written by hand: one page per entry, each line of it as text; an empty entry is a page with no text, as in a scan. */
export function pdf(pages) {
  const objects = [null, '<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((lines, i) => {
    const stream = lines.length ? `BT /F1 12 Tf 72 720 Td 16 TL ${lines.map(l => `(${l}) Tj T*`).join(' ')} ET` : '0 0 100 100 re f';
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n'; const at = [];
  for (let i = 1; i < objects.length; i++) {at[i] = out.length; out += `${i} 0 obj\n${objects[i]}\nendobj\n`;}
  const xref = out.length; out += `xref\n0 ${objects.length}\n0000000000 65535 f \n${at.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function app(t, transcriber = null) {
  const fixture = syntheticHome(), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  const server = await createServer({dataDir: config.dataDir, publicDir: path.join(repo, 'public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: transcriber?.python || '/no-interpreter'}, packageView: {syntheticFixtures: true}});
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  t.after(async () => {await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(path.dirname(fixture.config), {recursive: true, force: true});});
  const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
  const answer = async r => {const body = await r.json(); if (!r.ok) throw Object.assign(new Error(body.error), {status: r.status}); return body;};
  const get = p => fetch(base + p, {headers}).then(answer), post = (p, body, extra = {}) => fetch(base + p, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json', ...extra}, body: JSON.stringify(body)}).then(answer);
  const upload = (name, bytes, subject = null) => fetch(base + '/api/sources/upload?' + new URLSearchParams({name, ...(subject || {})}), {method: 'POST', headers: {...headers, 'Content-Type': 'application/octet-stream'}, body: bytes}).then(answer);
  const parentStudyId = 'intake-' + randomUUID(), made = await post('/api/study-draft/create-collection', {parentStudyId, title: 'Straw over the rows', operationId: randomUUID()});
  const standing = () => get('/api/subject/standing?parentStudyId=' + parentStudyId), facts = (await standing()).facts;
  return {dataDir: config.dataDir, base, get, post, upload, standing, facts, subject: {parentStudyId, bindingId: made.binding?.id || facts.bindingId}};
}
const until = async (ask, ok, what) => {let last; for (let i = 0; i < 200; i++) {last = await ask(); if (ok(last)) return last; await new Promise(r => setTimeout(r, 60));} assert.fail('Never happened: ' + what + ' ' + JSON.stringify(last).slice(0, 400));};
const jobOf = (a, sourceId) => a.get('/api/recordings').then(r => r.jobs.find(j => j.sourceId === sourceId));

test('which files are documents, and how printed lines become paragraphs', () => {
  assert.deepEqual(['a.PDF', 'b.docx', 'c.doc', 'd.rtf', 'e.odt', 'f.zip', 'g'].map(documentKind), ['pdf', 'word', 'word', 'word', 'word', null, null]);
  const long = 'The straw goes on twenty days before the picking begins and', next = 'nobody on the farm would argue with the number, not even the cous-', last = 'ins who arrived late.';
  assert.equal(paragraphs(`${long}\n${next}\n${last}\n\nA heading\nA short line\f`), `${long} nobody on the farm would argue with the number, not even the cousins who arrived late.\n\nA heading\nA short line`);
});

test('a document that cannot be read is named: no reader, a scan, a damaged file, a kind without words', async t => {
  const dir = tmp(t), file = (name, bytes) => {const f = path.join(dir, name); fs.writeFileSync(f, bytes); return f;};
  const gone = await readDocument(file('a.pdf', pdf([['Words']])), 'a.pdf', {programs: {pdftotext: path.join(dir, 'not-here')}});
  assert.deepEqual([gone.state, gone.reason, gone.message], ['failed', 'reader-missing', 'The part that reads PDFs is not on this Mac. The file itself is safe.']);
  const other = await readDocument(file('a.zip', 'zip'), 'a.zip');
  assert.deepEqual([other.state, other.reason], ['kept', 'unreadable-kind']);
  if (!has('pdftotext')) return t.diagnostic('pdftotext is not on this machine: the PDF half was not run');
  const read = await readDocument(file('b.pdf', pdf([['The straw goes on twenty days.'], ['Not nineteen.']])), 'b.pdf');
  assert.deepEqual([read.state, read.pages, read.text], ['read', 2, 'The straw goes on twenty days.\n\nNot nineteen.']);
  const scan = await readDocument(file('c.pdf', pdf([[]])), 'c.pdf');
  assert.deepEqual([scan.state, scan.reason, scan.message], ['kept', 'scan', 'This PDF is a scan with no text in it. It is kept as a picture.']);
  const bad = await readDocument(file('d.pdf', 'not a pdf at all'), 'd.pdf');
  assert.deepEqual([bad.state, bad.reason], ['kept', 'damaged']);
});

test('files added to a subject land in it, documents are read, and the same file twice is one file', {timeout: 120_000}, async t => {
  const a = await app(t), folder = 'Projects/' + a.facts.projectId + '/';
  const note = await a.upload('Notes from the train home.md', '# Notes\n\nAn invented note.\n', a.subject);
  assert.equal(note.ok, true); assert.equal(note.attachError, undefined); assert.ok(note.source.rel_path.startsWith(folder), note.source.rel_path);
  const again = await a.upload('Notes from the train home.md', '# Notes\n\nAn invented note.\n', a.subject);
  assert.equal(again.same, true); assert.equal(again.source.id, note.source.id);
  const twin = await a.upload('Notes from the train home.md', 'Other words.\n', a.subject);
  assert.equal(twin.same, undefined); assert.match(twin.source.rel_path, /home-2\.md$/);
  const flow = JSON.parse(fs.readFileSync(fs.globSync ? fs.globSync(path.join(a.dataDir, 'first-flow/*/flow.json'))[0] : path.join(a.dataDir, 'first-flow', fs.readdirSync(path.join(a.dataDir, 'first-flow'))[0], 'flow.json')));
  assert.ok(flow.sourceIds.includes(note.source.id), 'it is one of the subject\'s sources');
  if (has('textutil')) {
    const dir = tmp(t), txt = path.join(dir, 'a.txt'), docx = path.join(dir, 'a.docx'); fs.writeFileSync(txt, 'Shading methods.\n\nInvented words from a Word file.\n');
    execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', docx, txt]);
    const word = await a.upload('Shading methods.docx', fs.readFileSync(docx), a.subject);
    assert.equal(word.source.document.state, 'read'); assert.equal(word.source.document.words, 8);
    const text = await a.get('/api/sources/file?id=' + word.textSourceId);
    assert.match(text.text, /Invented words from a Word file\./); assert.equal(text.cardEligibility.eligible, true);
    assert.deepEqual([text.provenance.kind, text.provenance.ofSourceId], ['document-text', word.source.id]);
    // The document and its words are one thing he added.
    assert.equal((await a.standing()).facts.material.total, 3);
    // Asked again, it answers with the words it already holds.
    assert.equal((await a.post('/api/sources/read-document', {sourceId: word.source.id, subject: a.subject})).textSourceId, word.textSourceId);
  }
  assert.deepEqual(fs.readdirSync(path.join(a.dataDir, 'source-uploads')), [], 'nothing half-arrived is left behind');
});

test('the older import takes a subject too, and refuses a folder beside it', {timeout: 60_000}, async t => {
  const a = await app(t);
  const r = await a.post('/api/sources/import', {rootId: 'library', subject: a.subject, files: [{name: 'thought.md', content: 'An invented thought.\n'}]});
  assert.equal(r.receipts[0].ok, true); assert.equal(r.receipts[0].attachError, undefined); assert.ok(r.receipts[0].source.rel_path.startsWith('Projects/' + a.facts.projectId));
  await assert.rejects(a.post('/api/sources/import', {rootId: 'library', folder: 'Elsewhere', subject: a.subject, files: []}), /Leave the folder out/);
});

test('what cannot be added says why and keeps nothing', {timeout: 60_000}, async t => {
  const a = await app(t);
  await assert.rejects(a.upload('empty.md', '', a.subject), /This file is empty/);
  await assert.rejects(a.upload('../up.md', 'x', a.subject), /plain name/);
  const r = await fetch(a.base + '/api/sources/upload?name=a.md', {method: 'POST', headers: {'Content-Type': 'text/plain', 'X-AR-Actor': 'human:adrian'}, body: 'x'});
  assert.equal(r.status, 415);
  const elsewhere = await fetch(a.base + '/api/sources/upload?name=a.md', {method: 'POST', headers: {'Content-Type': 'application/octet-stream', 'X-AR-Actor': 'human:adrian', Origin: 'http://elsewhere.invalid'}, body: 'x'});
  assert.equal(elsewhere.status, 403);
  assert.deepEqual(fs.readdirSync(path.join(a.dataDir, 'source-uploads')), []);
});

test('a recording added now starts its transcript by itself and says how far it is; one kept before is left alone', {timeout: 120_000}, async t => {
  const engine = fakeTranscriber(tmp(t), {ready: false}), a = await app(t, engine);
  const old = await a.upload('Before.m4a', 'an invented recording, kept while the runner was off', a.subject);
  assert.equal((await jobOf(a, old.source.id)).state, 'saved');
  engine.say({ready: true, mode: 'hold', chunks: 2}); await new Promise(r => setTimeout(r, 2100));
  const now = await a.upload('Mrs. Oda in the shaded garden.m4a', 'another invented recording', a.subject);
  const going = await until(() => jobOf(a, now.source.id), j => j.progress?.doneSeconds === 720, 'twelve minutes done');
  assert.equal(going.state, 'running'); assert.equal(going.progress.durationSeconds, 2880);
  assert.equal((await jobOf(a, old.source.id)).state, 'saved', 'the one kept before did not start');
  engine.say({mode: 'done'});
  const done = await until(() => jobOf(a, now.source.id), j => j.state === 'done', 'the transcript');
  assert.deepEqual([done.durationSeconds, done.speakerCount, done.progress], [2880, 2, null]);
  await a.post('/transcription/' + (await jobOf(a, old.source.id)).id + '/start', {});
  await until(() => jobOf(a, old.source.id), j => j.state === 'done', 'the older one, when asked');
});

test('a transcript that stops keeps how far it got, and trying again finishes it', {timeout: 120_000}, async t => {
  const engine = fakeTranscriber(tmp(t), {mode: 'fail', chunks: 5}), a = await app(t, engine);
  const r = await a.upload('Talk.m4a', 'an invented talk', a.subject);
  const stopped = await until(() => jobOf(a, r.source.id), j => j.state === 'failed', 'the stop');
  assert.equal(stopped.progress.doneSeconds, 1800); assert.equal(stopped.error, 'The speech model stopped.');
  engine.say({mode: 'done'}); await a.post('/transcription/' + stopped.id + '/retry', {});
  await until(() => jobOf(a, r.source.id), j => j.state === 'done', 'the second try');
});

test('two recordings of one name both get their transcript', {timeout: 120_000}, async t => {
  const engine = fakeTranscriber(tmp(t)), a = await app(t, engine);
  const one = await a.upload('interview.m4a', 'the first invented interview', a.subject), two = await a.upload('interview.m4a', 'the second invented interview');
  const names = [];
  for (const r of [one, two]) names.push((await until(() => jobOf(a, r.source.id), j => j.state === 'done' || j.state === 'failed', 'an end')));
  assert.deepEqual(names.map(j => j.state), ['done', 'done'], names.map(j => j.error).join()); assert.notEqual(names[0].story, names[1].story);
});
