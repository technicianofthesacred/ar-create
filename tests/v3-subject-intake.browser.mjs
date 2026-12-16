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
// ---------- the transcript, read and put to use ----------
const get = async route => (await fetch(base + route, {headers})).json();
/** A real sound, so the page can play it: a minute and a half of a low hum. */
const hum = name => {const n = 8000 * 90, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); b[50] = name.length; return file(name, b);};
const reader = p => p.waitForSelector('.subj-tr-row'), shut = p => p.waitForSelector('.subj-tr', {state: 'detached', timeout: 20000}), foot = (p, text) => p.waitForFunction(t => document.querySelector('[data-tr-say]')?.textContent.startsWith(t), text, {timeout: 10000});
/** He types over a word, as a hand does: the passage is pressed, its words replaced, and Enter keeps them. */
const retype = async (p, from, to) => {const words = p.locator('[data-tr-words]', {hasText: from}).first(); await words.click(); await words.fill((await words.innerText()).replace(from, to)); await p.keyboard.press('Enter');};
const scopeOf = async id => ({bindingId: (await get('/api/subject/standing?parentStudyId=' + id)).facts.bindingId, parentStudyId: id}), query = s => '?' + new URLSearchParams(s);
let used;
await check('two presses from ready to in use, and Check finds a quote in it with nothing else to do', async () => {
  used = await subject('Two presses'); const {p, ctx, cdp, errors} = await open(used); await drop(cdp, [hum('Mrs. Oda.wav')]); await p.waitForSelector('[data-in-now]:not([hidden])', {timeout: 30000});
  const scope = await scopeOf(used), draft = await get('/api/study-draft/read' + query(scope));
  await post('/api/study-draft/save', {...scope, expected: draft.expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: '"My mother counted on her fingers and so do I."\n'}]});
  const run = async () => post('/api/study-draft/check', {...scope, operationId: randomUUID(), expected: (await get('/api/study-draft/read' + query(scope))).expected});
  assert.equal((await run()).status, 'held', 'before, Check has nothing to look in');
  await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p); assert.deepEqual(await p.locator('[data-tr=name]').allInnerTexts(), ['Speaker 1', 'Speaker 2']);
  await p.getByRole('button', {name: 'Use this transcript'}).click(); await shut(p);
  await p.waitForFunction(() => /48 minutes, two voices\. In use\./.test(document.querySelector('[data-in-done]').textContent)); assert.match(await p.locator('[data-in-now] h2').textContent(), /^(?!The transcript)/, 'the next thing is another step');
  const after = await run(); assert.equal(after.status, 'checked', JSON.stringify(after.issues)); assert.deepEqual(errors, []); await ctx.close();
});
await check('a wrong word is typed over and undone, a voice is named in place, and a later change asks for his press again', async () => {
  const {p, ctx} = await open(used); await p.getByRole('button', {name: 'Open the transcript'}).click(); await reader(p); await foot(p, 'In use.'); assert.ok(await p.getByRole('button', {name: 'Use this transcript'}).isHidden());
  await retype(p, 'nineteen', 'eighteen'); await foot(p, 'Changed since you used it.'); assert.ok(await p.getByRole('button', {name: 'Use this transcript'}).isVisible());
  await p.getByRole('button', {name: 'Undo last'}).click(); await p.locator('[data-tr-words]', {hasText: 'nineteen'}).waitFor();
  const first = p.locator('[data-tr-words]').first(), was = await first.innerText(); await first.click(); await first.fill(''); await p.keyboard.press('Enter'); await foot(p, 'A passage cannot be emptied'); assert.equal(await first.innerText(), was);
  await first.click(); await first.fill('Something else'); await p.keyboard.press('Escape'); assert.equal(await first.innerText(), was, 'Escape leaves the passage as it was'); assert.equal(await p.locator('.subj-tr').count(), 1);
  await p.getByRole('button', {name: 'Speaker 1'}).first().click(); await p.keyboard.type('Mrs. Oda'); await p.keyboard.press('Enter'); await p.getByRole('button', {name: 'Mrs. Oda', exact: true}).first().waitFor();
  await retype(p, 'fingers', 'hands'); await p.keyboard.press('Escape'); await shut(p);
  await p.waitForFunction(() => /It changed since you used it/.test(document.querySelector('[data-in-now]').textContent)); const scope = await scopeOf(used), held = async () => (await get('/api/study-draft/capture-sources/list' + query(scope))).sources.find(x => x.kind === 'transcript');
  assert.equal((await held()).capturedCurrent, false, 'Check was not given the new words behind his back');
  await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p); await p.getByRole('button', {name: 'Use this transcript'}).click(); await shut(p); assert.equal((await held()).capturedCurrent, true); await ctx.close();
});
await check('any passage can be heard, and with no sound to play there is no play button to press', async () => {
  const {p, ctx} = await open(used); await p.getByRole('button', {name: 'Open the transcript'}).click(); await reader(p); await p.waitForSelector('.subj-tr.heard');
  await p.locator('.subj-tr-play').nth(1).click(); await p.waitForSelector('.subj-tr-row.on'); assert.equal(await p.locator('.subj-tr-row.on').getAttribute('data-i'), '1'); await p.getByRole('button', {name: 'Stop'}).click(); await p.waitForSelector('.subj-tr-row.on', {state: 'detached'}); await ctx.close();
  const q = await open(first); await q.p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(q.p); await q.p.waitForTimeout(500);
  assert.ok(await q.p.locator('.subj-tr-play').first().isDisabled()); assert.equal(await q.p.locator('.subj-tr-play svg').first().evaluate(n => getComputedStyle(n).visibility), 'hidden'); await q.ctx.close();
});
await check('two recordings: the one in use stays done while the next one asks', async () => {
  const {p, ctx, cdp} = await open(used); await p.waitForSelector('[data-in-done]:not([hidden])'); await drop(cdp, [hum('Her brother on the old tea.wav')]); await p.waitForSelector('[data-in-now]:not([hidden])', {timeout: 30000});
  assert.match(await p.locator('[data-in-done]').innerText(), /Mrs\. Oda\..*In use\./s); assert.match(await p.locator('[data-in-now]').innerText(), /Her brother on the old tea\./); await ctx.close();
});
await check('an assistant can read it and change nothing', async () => {
  const ctx = await browser.newContext(), p = await ctx.newPage(); await p.goto(`${base}/v3/index.html?reviewActor=agent:codex#/subject/${used}`); await p.waitForSelector('[data-in-done]:not([hidden])'); assert.ok(await p.locator('[data-in-now]').isHidden());
  await p.getByRole('button', {name: 'Open the transcript'}).click(); await reader(p); assert.equal(await p.locator('.subj-tr [contenteditable],.subj-tr [data-tr=name]').count(), 0); assert.ok(await p.locator('.subj-tr-foot').isHidden()); await ctx.close();
});
await check('the reading page fits a phone, with every control at least 44, and Escape or Back leaves it', async () => {
  for (const width of [390, 700, 1280]) {
    const {p, ctx} = await open(used, {width}); await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p); assert.ok(await p.evaluate(() => {const r = document.querySelector('.subj-tr'); return r.scrollWidth <= r.clientWidth && document.documentElement.scrollWidth <= innerWidth;}), 'sideways at ' + width);
    if (width === 390) assert.deepEqual(await p.locator('.subj-tr button:visible').evaluateAll(all => all.map(b => [b.textContent, Math.round(b.getBoundingClientRect().height)]).filter(x => x[1] < 44)), []);
    if (width === 700) await p.keyboard.press('Escape'); else await p.getByRole('button', {name: 'Back to Two presses'}).click(); await shut(p); await ctx.close();
  }
});
await check('a line no voice was given is given one from its name, and the words under a name stay where they are', async () => {
  engine.say({segments: [{start: 0, end: 4, speaker: 's1', text: 'The straw goes on twenty days before we pick.'}, {start: 4.4, end: 7, speaker: null, text: 'And if the rain comes early?'}, {start: 7.4, end: 12, speaker: 's2', text: 'Then we wait.'}]});
  const {p, ctx, cdp, errors} = await open(await subject('No voice')); await drop(cdp, [hum('No voice on one line.wav')]); await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await reader(p);
  const line = p.locator('.subj-tr-row', {hasText: 'And if the rain'}); assert.ok(await line.locator('.subj-tr-who.none').isVisible()); await line.getByRole('button', {name: 'Speaker 2'}).click();
  await p.waitForFunction(() => !document.querySelector('.subj-tr-who.none')); assert.equal(await line.locator('[data-tr=name]').innerText(), 'Speaker 2'); await p.reload(); await p.waitForSelector('.subj-in:not([hidden]) [data-in-body] button'); await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p);
  assert.equal(await line.locator('[data-tr=name]').innerText(), 'Speaker 2', 'it was kept'); assert.equal(await p.locator('.subj-tr-who.none').count(), 0);
  const words = p.locator('[data-tr-words]').first(), before = (await words.boundingBox()).y; await p.getByRole('button', {name: 'Speaker 1'}).first().click(); const box = await p.locator('.subj-tr-who input').boundingBox(), after = (await words.boundingBox()).y;
  assert.equal(after, before, 'the words moved'); assert.ok(after - (box.y + box.height) >= 4, 'the box touches the words'); assert.deepEqual(errors, []); await ctx.close();
});
// ---------- the lines he keeps as he reads ----------
const kept = async id => (await get('/api/subject-lines?parentStudyId=' + id)).lines, keeps = (p, n) => p.locator('.subj-tr-row').nth(n).locator('[data-tr=keep]');
let keptIn;
await check('three lines kept with one press each; the subject shows those three, plays them from their moment, and using the transcript never waits for it', async () => {
  engine.say({segments: [{start: 0, end: 4, speaker: 's1', text: 'The straw goes on twenty days before we pick.'}, {start: 4.4, end: 7, speaker: 's2', text: 'And if the rain comes early?'}, {start: 7.4, end: 12, speaker: 's1', text: 'Then we wait.'}, {start: 20, end: 24, speaker: 's1', text: 'You cannot hurry a leaf that is wet.'}]});
  keptIn = await subject('Kept'); const {p, ctx, cdp, errors} = await open(keptIn); await drop(cdp, [hum('Kept lines.wav')]); await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await reader(p); await p.waitForSelector('.subj-tr.heard');
  assert.ok(await p.getByRole('button', {name: 'Use this transcript'}).isVisible(), 'nothing kept, and it can be used'); const top = await p.locator('.subj-tr-row').evaluateAll(all => all.map(r => r.getBoundingClientRect().top));
  await keeps(p, 3).click(); await keeps(p, 0).click(); await keeps(p, 2).focus(); await p.keyboard.press('Enter'); await foot(p, '3 lines kept.'); assert.equal(await p.evaluate(() => document.activeElement.textContent), 'Kept', 'the keyboard stays where it was');
  assert.deepEqual(await p.locator('.subj-tr-row').evaluateAll(all => all.map(r => r.getBoundingClientRect().top)), top, 'nothing moves'); assert.deepEqual((await kept(keptIn)).map(l => [l.start, l.words]), [[0, 'The straw goes on twenty days before we pick.'], [7.4, 'Then we wait.'], [20, 'You cannot hurry a leaf that is wet.']]);
  await keeps(p, 0).click(); await foot(p, '2 lines kept.'); await keeps(p, 0).click(); await keeps(p, 0).click(); await keeps(p, 0).click(); await foot(p, '3 lines kept.'); assert.equal((await kept(keptIn)).length, 3, 'quick presses end where the last one left it');
  await p.keyboard.press('Escape'); await shut(p); const card = p.locator('[data-in-kept]'); assert.match(await card.innerText(), /^3 lines kept\s+The straw goes on twenty days before we pick\.\s+Speaker 1, at 0:00\.\s+Open$/); assert.match(await card.locator('.his').evaluate(n => getComputedStyle(n).fontFamily), /Lora/);
  await card.getByRole('button').click(); await p.waitForSelector('.subj-kl .subj-tr-row.heard'); const list = p.locator('.subj-kl .subj-tr-row'); assert.equal(await list.count(), 3);
  await list.nth(2).locator('.subj-tr-play').click(); await p.waitForSelector('.subj-kl .subj-tr-row.on'); await p.getByRole('button', {name: 'Stop'}).click(); await p.waitForSelector('.subj-kl .subj-tr-row.on', {state: 'detached'});
  await list.nth(0).getByRole('button', {name: /^Let go/}).click(); await p.waitForFunction(() => /^2 lines kept/.test(document.querySelector('[data-kl-sub]').textContent)); assert.equal(await list.count(), 3, 'it stays in its place until he leaves');
  await p.getByRole('button', {name: /^Keep again/}).click(); await p.waitForFunction(() => /^3 lines kept/.test(document.querySelector('[data-kl-sub]').textContent)); await p.waitForTimeout(500); assert.equal((await kept(keptIn)).length, 3);
  await p.keyboard.press('Escape'); await p.waitForSelector('.subj-kl', {state: 'detached'}); assert.equal(await p.evaluate(() => document.activeElement.dataset.in), 'kept'); assert.deepEqual(errors, []); await ctx.close();
});
await check('typing over a word and pressing Keep keeps what he typed; a later correction and a new name follow, and say so', async () => {
  const {p, ctx, errors} = await open(keptIn); await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p); const words = p.locator('[data-tr-words]');
  await words.nth(1).click(); await words.nth(1).fill('And if the rains come early?'); await keeps(p, 1).click(); await p.waitForFunction(() => /4 lines kept\. 1 correction saved\./.test(document.querySelector('[data-tr-say]').textContent));
  assert.equal((await kept(keptIn)).find(l => l.start === 4.4).words, 'And if the rains come early?'); assert.equal((await kept(keptIn)).find(l => l.start === 4.4).state, 'kept');
  await retype(p, 'hurry', 'rush'); await p.getByRole('button', {name: 'Speaker 1'}).first().click(); await p.keyboard.type('Mrs. Oda'); await p.keyboard.press('Enter'); await p.getByRole('button', {name: 'Mrs. Oda', exact: true}).first().waitFor(); await p.keyboard.press('Escape'); await shut(p);
  await p.waitForFunction(() => /Mrs\. Oda, at 0:00/.test(document.querySelector('[data-in-kept]').textContent)); await p.getByRole('button', {name: 'Open the kept lines'}).click(); const last = p.locator('.subj-kl .subj-tr-row').nth(3);
  await last.getByText('You cannot rush a leaf that is wet.', {exact: true}).waitFor(); assert.match(await last.innerText(), /Corrected since you kept it\. It said: You cannot hurry a leaf that is wet\./); assert.deepEqual(errors, []); await ctx.close();
});
await check('a press that could not be saved goes back and says why; on a phone every press is at least 44 and nothing runs sideways; an assistant only sees them', async () => {
  const {p, ctx} = await open(keptIn, {width: 390}); await p.getByRole('button', {name: 'Read the transcript'}).click(); await reader(p); await p.route('**/api/subject-lines/let-go', r => r.fulfill({status: 507, json: {error: 'The disk is full. Nothing was changed.'}}));
  await keeps(p, 0).tap(); await foot(p, 'The disk is full.'); assert.equal(await keeps(p, 0).innerText(), 'Kept'); assert.equal((await kept(keptIn)).length, 4);
  const fits = sel => p.evaluate(s => {const r = document.querySelector(s); return [r.scrollWidth <= r.clientWidth, [...r.querySelectorAll('button')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 44).map(b => b.textContent)];}, sel); assert.deepEqual(await fits('.subj-tr'), [true, []]);
  await p.getByRole('button', {name: 'Back to Kept'}).click(); await shut(p); await p.getByRole('button', {name: 'Open the kept lines'}).click(); await p.waitForSelector('.subj-kl .subj-tr-row'); assert.deepEqual(await fits('.subj-kl'), [true, []]); await ctx.close();
  const other = await browser.newContext(), q = await other.newPage(); await q.goto(`${base}/v3/index.html?reviewActor=agent:codex#/subject/${keptIn}`); await q.getByRole('button', {name: 'Open the kept lines'}).click(); await q.waitForSelector('.subj-kl .subj-tr-row'); assert.equal(await q.locator('[data-kl=turn]').count(), 0); await other.close();
});
/** The page as he sees it: filled buttons, warm edges, controls. */
const weighed = p => p.evaluate(() => {const i = document.createElement('i'); document.body.append(i); const col = v => {i.style.color = v; return getComputedStyle(i).color;}, ink = col('var(--ink)'), edge = col('var(--edge-accent)'); const all = [...document.querySelectorAll('.subj *')].filter(n => n.getClientRects().length && getComputedStyle(n).visibility !== 'hidden'), out = {filled: all.filter(n => n.matches('a,button') && getComputedStyle(n).backgroundColor === ink).map(n => n.textContent), edges: all.filter(n => parseFloat(getComputedStyle(n).borderTopWidth) && getComputedStyle(n).borderTopColor === edge).length, controls: all.filter(n => n.matches('a[href],button,input,select,textarea')).length}; i.remove(); return out;});
await check('a subject with a form: one thing needs him, with one filled button; a step opens over the page and Back returns to it', async () => {
  const id = await subject('One next thing'), {p, ctx, cdp, errors} = await open(id);
  assert.deepEqual(await weighed(p).then(w => [w.filled, w.edges]), [['Choose files'], 1], 'a new subject asks for his files');
  await drop(cdp, [note]); await tally(p, 'Ready'); const scope = await scopeOf(id); await post('/api/study-draft/save', {...scope, expected: (await get('/api/study-draft/read' + query(scope))).expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: 'The rows are dark by May.\n'}]});
  await p.reload(); await p.waitForSelector('[data-in-now]:not([hidden])'); await p.locator('[data-in-then] [data-in=form]').click(); assert.doesNotMatch(await p.locator('dialog[open]').innerText(), /Not built/); await p.locator('dialog[open] button', {hasText: 'Article'}).first().click();
  await p.waitForFunction(() => /What it will be\s*Article/.test(document.querySelector('[data-in-done]')?.textContent || ''), null, {timeout: 20000}); await p.waitForTimeout(800);
  const w = await weighed(p); assert.equal(w.filled.length, 1, JSON.stringify(w)); assert.equal(w.edges, 1); assert.ok(w.controls < 20, String(w.controls)); await clean(p);
  assert.equal(await p.locator('.subj-steps:visible,.subj-head:visible').count(), 0, 'no rail and no second header');
  const then = p.locator('[data-in-then] [data-step=facts]'); await then.click(); await p.waitForSelector('.subj-step.zoomed'); assert.ok(await p.locator('.subj-in').evaluate(n => n.inert)); await clean(p);
  await p.keyboard.press('Escape'); await p.waitForSelector('.subj-step.zoomed', {state: 'detached'}); assert.equal(await p.evaluate(() => document.activeElement.dataset.step), 'facts', 'and the focus is where he left it'); assert.deepEqual(errors, []); await ctx.close();
});
await check('with less motion asked for, nothing slides', async () => {
  engine.say({mode: 'hold', chunks: 0}); const {p, ctx, cdp} = await open(await subject('Still'), {reducedMotion: 'reduce'}); await drop(cdp, [talk]);
  await p.waitForFunction(() => /Recording, 48 minutes\. Writing it out\.$/.test(document.querySelector('.subj-in-row .say')?.textContent || ''), null, {timeout: 20000});
  assert.equal(await p.locator('.subj-in-row .bar i').evaluate(n => getComputedStyle(n).animationName), 'none'); engine.say({mode: 'done'}); await tally(p, 'Ready'); await ctx.close();
});

await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
