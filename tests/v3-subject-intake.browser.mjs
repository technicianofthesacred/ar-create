// A new subject in a real Chromium, with real files dropped on it: every file has a row at once, recordings are written
// out and documents read without another press, what goes wrong is named, and nothing on the page moves. Invented files,
// the real in-process server, and a stand-in for the transcription engine.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-subject-intake.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
import {smallPdf} from './helpers/small-pdf.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {ready: false});// it starts without it: the first check is about that
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;

const desk = path.join(home, 'desk'); fs.mkdirSync(path.join(desk, 'trip/day two'), {recursive: true});
const file = (name, bytes) => {const f = path.join(desk, name); fs.writeFileSync(f, bytes); return f;};
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), photo = (name, i) => file(name, Buffer.concat([PIXEL, Buffer.from([i])]));
const talk = file('Mrs. Oda in the shaded garden.m4a', 'an invented recording'), pdf = file('Shading methods.pdf', smallPdf([['The straw goes on twenty days.'], ['Not nineteen.']])), note = file('Notes from the train home.md', 'The rows are dark by May.\n');
file('letter.txt', 'An invented letter.\n'); execFileSync('/usr/bin/textutil', ['-convert', 'docx', '-output', path.join(desk, 'Letter from the co-op.docx'), path.join(desk, 'letter.txt')]);
const word = path.join(desk, 'Letter from the co-op.docx'), photos = [1, 2, 3, 4, 5, 6].map(i => photo(`IMG_${i}.png`, i));

const post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), b = await r.json(); assert.ok(r.ok, b.error); return b;};
async function subject(title) {const parentStudyId = 'intake-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId, title, operationId: randomUUID()}); return parentStudyId;}
async function open(id, {width = 1280, height = 900, reducedMotion = 'no-preference'} = {}) {
  const ctx = await browser.newContext({viewport: {width, height}, reducedMotion, hasTouch: width < 500}); await ctx.setExtraHTTPHeaders(headers);
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message));
  await p.goto(`${base}/v3/index.html#/subject/${id}`); await p.waitForSelector('.subj-in:not([hidden]) [data-in-body] button');
  return {p, ctx, errors, cdp: await ctx.newCDPSession(p)};
}
/** A real drop of files or folders from disk, as the Finder gives them. */
const held = files => ({items: [], files, dragOperationsMask: 1});
const drag = (cdp, type, files, x = 200, y = 700) => cdp.send('Input.dispatchDragEvent', {type, x, y, data: held(files)});
async function drop(cdp, files) {await drag(cdp, 'dragEnter', files); await drag(cdp, 'dragOver', files); await drag(cdp, 'drop', files);}
const rows = p => p.evaluate(() => [...document.querySelectorAll('.subj-in-row')].map(r => ({name: r.querySelector('.nm').textContent, say: r.querySelector('.say').textContent, state: r.dataset.state, acts: [...r.querySelectorAll('.acts button')].map(b => b.textContent)})));
const row = (p, name) => rows(p).then(all => all.find(r => r.name === name));
const tally = (p, text) => p.waitForFunction(t => document.querySelector('[data-in-tally]').textContent === t, text, {timeout: 30000}).catch(async () => assert.fail(`The card never said "${text}": ` + await p.locator('[data-in-tally]').textContent() + ' ' + JSON.stringify(await rows(p))));
const clean = async p => assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /not set up on this machine|no tool on this page yet|Not known/);
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}

await check('with the writing out not running the row needs him, and Try again finishes it once it is back', async () => {
  const {p, ctx, cdp} = await open(await subject('Switched off')); await drop(cdp, [talk, pdf]); await tally(p, '1 ready, 1 needs you');
  const r = await row(p, 'Mrs. Oda in the shaded garden'); assert.equal(r.say, 'The part that writes out recordings is not running. The recording itself is safe.'); assert.deepEqual(r.acts, ['Try again']); await clean(p);
  engine.say({ready: true, mode: 'done'}); await new Promise(r => setTimeout(r, 2200));/* the app asks again after two seconds */ await p.getByRole('button', {name: /^Try again/}).click(); await tally(p, 'Both ready'); await ctx.close();
});
let first;
await check('one drop: every file has a row within a second, and each becomes ready with no further press', async () => {
  first = await subject('Straw over the rows'); const {p, ctx, cdp, errors} = await open(first);
  assert.equal(await p.locator('[data-in-sub]').textContent(), 'Nothing added yet.'); await clean(p);
  const at = Date.now(); await drop(cdp, [talk, ...photos, pdf, word, note]);
  await p.waitForFunction(() => document.querySelectorAll('.subj-in-row').length === 5, null, {timeout: 1000}); assert.ok(Date.now() - at < 1500);
  await tally(p, 'All 5 ready');
  assert.deepEqual((await rows(p)).map(r => [r.name, r.say]), [['Mrs. Oda in the shaded garden', 'Recording, 48 minutes. Written out, two voices'], ['6 photographs', 'Ready'], ['Letter from the co-op', 'Word file. Read'], ['Shading methods', 'PDF, 2 pages. Read'], ['Notes from the train home', 'Note. Ready']]);
  assert.equal(await p.locator('[data-in-sub]').textContent(), '1 recording, 6 photographs, 2 documents, 1 note');
  assert.match(await p.locator('[data-in-now]').innerText(), /48 minutes, two voices\..*Speaker 1, at the start\s+The straw goes on twenty days/s);
  await clean(p); assert.deepEqual(errors, []);
  await p.reload(); await tally(p, 'All 5 ready'); await ctx.close();
});
await check('nothing added from the page is left unused: every file is one of the subject’s own', async () => {
  const st = await (await fetch(`${base}/api/subject/standing?parentStudyId=${first}`, {headers})).json(); assert.equal(st.facts.material.total, 10);
  // The Library's own list of what was added lately says the same: nothing of his reads "Not used yet".
  const {p, ctx} = await open(first); await p.addScriptTag({url: '/document-study/material-intake.js'});
  const said = await p.evaluate(async () => {
    const box = document.createElement('div'); document.body.append(box); window.materialIntake.mount({container: box, isCurrent: () => true}); box.querySelector('[data-mi-open]').click();
    for (let i = 0; i < 100 && !box.querySelector('[data-mi-source-state]'); i++) await new Promise(r => setTimeout(r, 50));
    return [...box.querySelectorAll('[data-mi-source-state]')].map(n => [n.closest('.mi-main').querySelector('.mi-item-title').textContent, n.textContent]).filter(x => !x[0].startsWith('SRC - Synthetic'));// the fixture's own notes
  });
  assert.ok(said.length >= 8, 'the list was drawn: ' + said.length); assert.ok(said.every(x => x[1] === 'In a subject'), said.join()); await ctx.close();
  const tree = await (await fetch(base + '/api/sources/tree', {headers})).json(), mine = tree.sources.filter(s => s.rel_path.startsWith('Projects/' + st.facts.projectId + '/')); assert.equal(mine.length, 12);// ten files, and the words of two of them
});
await check('files held over the page change its words and colour, and no measure', async () => {
  const {p, ctx, cdp} = await open(await subject('Held over'));
  const size = () => p.evaluate(() => ['.subj-in-card.first', '.subj-in-drop', '.subj-in-drop .subj-in-acts'].map(s => {const r = document.querySelector(s).getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round);}));
  const before = await size(); await drag(cdp, 'dragEnter', photos); await drag(cdp, 'dragOver', photos);
  assert.equal(await p.locator('[data-in-dropt]').textContent(), 'Let go to add 6 files'); assert.equal(await p.locator('[data-in-dropd]').textContent(), 'They go into Held over.'); assert.deepEqual(await size(), before);
  await drag(cdp, 'dragCancel', photos); await p.waitForFunction(() => document.querySelector('[data-in-dropt]').textContent === 'Drop your files here');
  for (const b of await p.locator('.subj-in button:visible').all()) {const was = await b.boundingBox(); await b.hover(); assert.deepEqual(await b.boundingBox(), was);}
  await ctx.close();
});
await check('stopped part way, the row says at which minute, at the warm edge, and Try again finishes it', async () => {
  engine.say({mode: 'fail', chunks: 5}); const {p, ctx, cdp} = await open(await subject('Stopped')); await drop(cdp, [talk, pdf]); await tally(p, '1 ready, 1 needs you');
  const r = await row(p, 'Mrs. Oda in the shaded garden'); assert.equal(r.say, 'The writing out stopped at minute 30. The recording itself is safe.'); assert.deepEqual(r.acts, ['Try again']);
  assert.equal(await p.evaluate(() => getComputedStyle(document.querySelector('.subj-in-row[data-state=needs]'), '::before').width), '2px');
  engine.say({mode: 'done'}); await p.getByRole('button', {name: /^Try again/}).click(); await tally(p, 'Both ready'); await ctx.close();
});
await check('leaving in the middle and coming back finds the work where it is, figure and all', async () => {
  engine.say({mode: 'hold', chunks: 2}); const id = await subject('Leaving'), {p, ctx, cdp} = await open(id); await drop(cdp, [talk]);
  await p.waitForFunction(() => /Writing it out: 12 minutes done/.test(document.querySelector('.subj-in').textContent), null, {timeout: 20000});
  assert.match(await p.locator('[data-in-then]').textContent(), /^Nothing needs you yet\. This carries on if you leave the page, and the transcript appears here when it is made\./);
  await p.evaluate(() => {location.hash = '#/';}); await p.waitForSelector('.subj-in', {state: 'detached'}); await p.evaluate(x => {location.hash = '#/subject/' + x;}, id);
  await p.waitForFunction(() => /12 minutes done/.test(document.querySelector('.subj-in')?.textContent || ''), null, {timeout: 20000});
  assert.equal(await p.locator('.subj-in-row .bar i').evaluate(n => n.style.width), '25%');
  engine.say({mode: 'done'}); await tally(p, 'Ready'); await p.waitForSelector('[data-in-now]:not([hidden])'); await ctx.close();
});
await check('a folder with folders in it, the same file twice, a scan, and a kind the app cannot read', async () => {
  for (let i = 0; i < 12; i++) photo(`trip/leaf ${i}.png`, 20 + i); for (let i = 0; i < 6; i++) file(`trip/day two/note ${i}.txt`, `Invented note ${i}.\n`);
  file('trip/.DS_Store', 'x'); file('trip/day two/scan.pdf', smallPdf([[]])); file('trip/day two/plan.zip', 'not words');
  const {p, ctx, cdp} = await open(await subject('A folder')); await drop(cdp, [path.join(desk, 'trip')]);
  await tally(p, '7 ready, 2 kept as they are'); assert.equal(await p.locator('[data-in-sub]').textContent(), '12 photographs, 1 document, 6 notes, 1 other file');
  assert.equal((await row(p, 'scan')).say, 'This PDF is a scan with no text in it. It is kept as a picture.'); assert.equal((await row(p, 'plan')).say, 'This kind of file has no words the app can read. It is kept as it is.');
  await drop(cdp, [path.join(desk, 'trip/day two/note 1.txt')]); await p.waitForFunction(() => document.querySelector('[data-in-said]').textContent); assert.equal(await p.locator('[data-in-said]').textContent(), '“note 1.txt” is already here, so it was not added twice.');
  assert.equal((await rows(p)).length, 9); await clean(p); await ctx.close();
});
await check('a link or a note goes in from the card itself', async () => {
  const {p, ctx} = await open(await subject('A thought')); await p.getByRole('button', {name: 'Link or note'}).click();
  await p.getByLabel('Paste a link, or write a note').fill('Why twenty days, and not nineteen?'); await p.getByRole('button', {name: 'Add', exact: true}).click(); await tally(p, 'Ready');
  assert.equal((await rows(p))[0].say, 'Note. Ready'); await p.locator('[data-in-form]').waitFor({state: 'hidden'});
  await p.getByRole('button', {name: /^Open/}).click(); assert.match(await p.locator('dialog.subj-in-sheet').innerText(), /Why twenty days/); await ctx.close();
});
await check('no sideways scroll at any width; on a phone every control is at least 44 and the whole row opens', async () => {
  for (const width of [390, 700, 1000, 1440]) {
    const {p, ctx} = await open(first, {width}); await tally(p, 'All 5 ready'); await p.waitForSelector('[data-in-now]:not([hidden])');
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sideways at ' + width);
    if (width === 390) {
      const small = await p.evaluate(() => [...document.querySelectorAll('.subj-in button,.subj-in textarea')].filter(b => b.getClientRects().length).map(b => [b.textContent, Math.round(Math.min(...[...b.getClientRects()].map(r => r.height)))]).filter(x => x[1] < 44)); assert.deepEqual(small, []);
      const box = await p.locator('.subj-in-row').nth(2).boundingBox(); await p.mouse.click(box.x + 60, box.y + box.height / 2); await p.waitForSelector('dialog.subj-in-sheet');
    }
    await ctx.close();
  }
});
await check('with less motion asked for, nothing slides', async () => {
  engine.say({mode: 'hold', chunks: 0}); const {p, ctx, cdp} = await open(await subject('Still'), {reducedMotion: 'reduce'}); await drop(cdp, [talk]);
  await p.waitForFunction(() => /Recording, 48 minutes\. Writing it out\.$/.test(document.querySelector('.subj-in-row .say')?.textContent || ''), null, {timeout: 20000});
  assert.equal(await p.locator('.subj-in-row .bar i').evaluate(n => getComputedStyle(n).animationName), 'none'); engine.say({mode: 'done'}); await tally(p, 'Ready'); await ctx.close();
});

await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
