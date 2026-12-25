// Check with both sentences, in a real Chromium on the real in-process server: a quote that differs from the recording is
// shown beside what was said with only the differing words marked; the moment is heard; the recording's words go in, or his
// are kept, only when he presses. Invented files and words, and a stand-in for the transcription engine.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-check-both.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const LINES = ['The straw goes on twenty days before we pick.', 'And if the rain comes early?', 'Then we wait.', 'You cannot hurry a leaf that is wet.'], AT = [0, 5, 10, 14.4];
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {segments: LINES.map((text, i) => ({start: AT[i], end: AT[i] + 4, speaker: i === 1 ? 's2' : 's1', text}))});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
const send = async (route, body, actor = 'human:adrian') => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'X-AR-Actor': actor, ...(actor === 'human:adrian' ? {} : {'X-AR-Client': 'cli'}), 'Content-Type': 'application/json'}, body: JSON.stringify(body)}); return [r.status, await r.json()];};
const post = async (route, body) => {const [s, b] = await send(route, body); assert.ok(s < 300, route + ' ' + b.error); return b;}, get = async route => (await fetch(base + route, {headers})).json();
function wav(name, seconds) {const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128), f = path.join(home, name); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); fs.writeFileSync(f, b); return f;}
async function page(hash, {width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); return {p, ctx, errors};
}
const at = s => `bindingId=${s.binding}&parentStudyId=${s.id}`, draft = s => get('/api/study-draft/read?' + at(s)), words = async s => (await draft(s)).projection.map(r => r.words).filter(Boolean), ties = async s => (await get('/api/study-draft/quote-link?' + at(s))).links.filter(t => t.active);
/** A subject with one recording in use and an Article of `texts`. */
async function subject(title, ...texts) {
  const id = 'both-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()});
  const {p, ctx} = await page('/subject/' + id); await p.setInputFiles('[data-in-files]', wav(title + '.wav', 60)); await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await p.waitForSelector('.subj-tr-row');
  await p.getByRole('button', {name: 'Use this transcript'}).click(); await p.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000});
  // His first saved words start the Article, as in Write.
  await p.goto(`${base}/v3/index.html#/write/${id}`); await p.waitForSelector('.wr-ed'); await p.locator('.wr-ed').first().click(); await p.keyboard.type('The rows are dark by May.');
  for (let i = 0; i < 80 && !(await get('/api/subject/standing?parentStudyId=' + id)).forms.some(f => f.kind === 'article'); i++) await new Promise(r => setTimeout(r, 250)); await ctx.close();
  const s = {id, binding: (await get('/api/subject/standing?parentStudyId=' + id)).facts.bindingId};
  for (const raw of texts) {const d = await draft(s); await post('/api/study-draft/save', {bindingId: s.binding, parentStudyId: s.id, expected: d.expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: raw + '\n'}]});}
  return s;
}
const side = (p, kind) => p.locator(`[data-ck-side=${kind}] .ck3-words`), marked = (p, kind) => side(p, kind).locator('mark').allInnerTexts(), both = p => p.locator('[data-ck-both]'), head = p => p.locator('[data-ck-state]').innerText();
const run = async p => {await p.locator('[data-ck=run]').click(); await p.waitForFunction(() => /^(Checked|One thing before your yes)/.test(document.querySelector('[data-ck-state]').textContent), null, {timeout: 30000});};
const A = 'She says “The straw goes on thirty days before we pick.” and nods.', B = '“Then we wait. You must not hurry a leaf that is wet.”', C = 'Nobody goes out on thirty days of rain.';
let s;
await check('one word changed inside a quote is the one word marked, beside what was said; words outside quote marks are never compared', async () => {
  s = await subject('Straw', A, B, C); const {p, ctx, errors} = await page('/check/' + s.id); await p.waitForSelector('[data-ck=run]'); await run(p); await both(p).waitFor();
  assert.equal(await head(p), 'Checked: 2 to look at'); assert.equal(await both(p).count(), 1, 'one finding at a time'); assert.equal(await p.locator('.ck3-now').count(), 1);
  assert.deepEqual([await side(p, 'mine').innerText(), await marked(p, 'mine'), await side(p, 'said').innerText(), await marked(p, 'said')], ['The straw goes on thirty days before we pick.', ['thirty'], 'The straw goes on twenty days before we pick', ['twenty']]);
  assert.deepEqual(await both(p).locator('button').allInnerTexts(), ['Use the recording’s words', 'Keep mine', 'Hear it at 0:00']); assert.match(await p.locator('.ck3-text [data-hit=true] mark').innerText(), /^The straw goes on thirty days before we pick\.$/);
  assert.deepEqual((await words(s)).slice(1), [A, B, C], 'nothing changed by looking'); assert.deepEqual(errors, []); await ctx.close();
});
await check('the moment is heard and stopped, and opening the other finding closes the first', async () => {
  const {p, ctx, errors} = await page('/check/' + s.id); await both(p).waitFor(); await both(p).getByRole('button', {name: 'Hear it'}).click(); await both(p).getByRole('button', {name: 'Stop'}).click(); await both(p).getByRole('button', {name: 'Hear it at 0:00'}).waitFor();
  await p.locator('[data-find]').nth(1).getByRole('button', {name: 'Show it on the page'}).click(); await p.waitForFunction(() => document.querySelector('[data-ck-side=said] .ck3-words')?.textContent === 'Then we wait. You cannot hurry a leaf that is wet'); assert.deepEqual([await marked(p, 'mine'), await marked(p, 'said')], [['must not'], ['cannot']]); assert.equal(await both(p).count(), 1);
  assert.deepEqual(errors, []); await ctx.close();
});
await check('the recording’s words go in with one press, tied to their moment; the check runs again; Undo puts his back', async () => {
  const {p, ctx, errors} = await page('/check/' + s.id); await both(p).waitFor(); await both(p).getByRole('button', {name: 'Use the recording’s words'}).click(); await p.waitForFunction(() => document.querySelector('[data-ck-state]').textContent === 'Checked: 1 to look at', null, {timeout: 30000});
  const want = A.replace('thirty', 'twenty'); assert.deepEqual((await words(s)).slice(1), [want, B, C], 'only those words, and his own full stop'); const [tie] = await ties(s); assert.deepEqual([tie.paragraph.text, tie.moment.index], ['The straw goes on twenty days before we pick', 0]);
  await p.getByRole('button', {name: 'Undo'}).click(); await p.waitForFunction(() => document.querySelector('[data-ck-state]').textContent === 'Checked: 2 to look at', null, {timeout: 30000}); assert.deepEqual((await words(s)).slice(1), [A, B, C]); assert.deepEqual(errors, []); await ctx.close();
});
await check('two lines go in as one quote, and the check then finds them', async () => {
  const {p, ctx} = await page('/check/' + s.id); await both(p).waitFor(); await p.locator('[data-find]').nth(1).getByRole('button', {name: 'Show it on the page'}).click(); await p.waitForFunction(() => /leaf/.test(document.querySelector('[data-ck-side=said]')?.textContent || '')); await both(p).getByRole('button', {name: 'Use the recording’s words'}).click();
  await p.waitForFunction(() => document.querySelector('[data-ck-state]').textContent === 'Checked: 1 to look at', null, {timeout: 30000}); assert.equal((await words(s))[2], '“Then we wait. You cannot hurry a leaf that is wet.”'); assert.equal((await ties(s)).length, 2); await ctx.close();
  const w = await page('/write/' + s.id); await w.p.waitForSelector('.wr-said'); assert.match(await w.p.locator('.wr-said').innerText(), /Then we wait\. You cannot hurry a leaf that is wet/); await w.ctx.close();
});
// With nothing left to look at, the heading turns to the one thing that is left: the voice he quotes and has not answered for.
await check('Keep mine settles it here and on the subject, is there after a reload, and can be looked at again', async () => {
  const {p, ctx, errors} = await page('/check/' + s.id); await both(p).waitFor(); await both(p).getByRole('button', {name: 'Keep mine'}).click(); await p.waitForFunction(() => document.querySelector('[data-ck-state]').textContent === 'One thing before your yes'); assert.equal(await both(p).count(), 0);
  assert.equal(await p.locator('[data-ck-kept] h3').innerText(), '1 quote kept as you wrote it'); assert.equal((await words(s))[1], A, 'his words are as they were'); await p.reload(); await p.locator('[data-ck-kept]').waitFor(); assert.equal(await head(p), 'One thing before your yes'); await run(p); assert.equal(await head(p), 'One thing before your yes');
  const step = async () => JSON.stringify(await get('/api/subject/standing?parentStudyId=' + s.id)); assert.doesNotMatch(await step(), /1 thing to look at/);
  await p.locator('[data-ck-kept] summary').click(); await p.getByRole('button', {name: 'Look at it again'}).click(); await both(p).waitFor(); assert.equal(await head(p), 'Checked: 1 to look at'); assert.match(await step(), /1 thing to look at/); assert.deepEqual(errors, []); await ctx.close();
});
await check('words still open in Write are never overtaken, and a change made elsewhere changes nothing here', async () => {
  const {p, ctx} = await page('/check/' + s.id); await both(p).waitFor(); await p.route('**/api/study-draft/save', async r => {await r.fulfill({status: 409, json: {error: 'The saved words changed.'}});}); await both(p).getByRole('button', {name: 'Use the recording’s words'}).click(); await p.getByText('The words changed meanwhile, so nothing was changed here.').waitFor(); assert.equal((await words(s))[1], A); await p.unroute('**/api/study-draft/save');
  const w = await ctx.newPage(); await w.route('**/api/study-draft/save', r => r.abort()); await w.goto(`${base}/v3/index.html#/write/${s.id}`); await w.waitForSelector('.wr-ed'); await w.locator('.wr-ed').first().click(); await w.keyboard.type('Early. '); await w.waitForTimeout(600);
  await p.reload(); await both(p).waitFor(); assert.equal(await both(p).getByRole('button', {name: 'Use the recording’s words'}).isDisabled(), true); await p.getByText('Save the words you have open in Write first').waitFor(); await ctx.close();
});
await check('an assistant sees both sentences and hears the moment, and has neither choice; its own request is refused', async () => {
  const {p, ctx} = await page('/check/' + s.id, {actor: 'agent:codex'}); await both(p).waitFor(); assert.deepEqual(await both(p).locator('button').allInnerTexts(), ['Hear it at 0:00']); const r = await get('/api/study-draft/check?' + at(s)); const [status] = await send('/api/study-draft/check/keep', {bindingId: s.binding, parentStudyId: s.id, operationId: randomUUID(), checkId: r.checkId, issueId: r.issues[0].id, keep: true}, 'agent:codex'); assert.equal(status, 403); await ctx.close();
});
await check('on a phone, and in the dark: nothing sideways, room for a thumb, one filled button', async () => {
  for (const [width, dark] of [[390, false], [390, true], [1280, true]]) {
    const {p, ctx} = await page('/check/' + s.id, {width, dark}); await both(p).waitFor();
    const r = await p.evaluate(() => {const box = document.querySelector('[data-ck-both]'), b = [...box.querySelectorAll('button')], ink = getComputedStyle(b[0]).backgroundColor, all = [...document.querySelectorAll('.ck3-col .ck3-b')]; return {side: document.documentElement.scrollWidth > innerWidth, small: matchMedia('(pointer:coarse)').matches ? b.filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent) : [], filled: all.filter(x => getComputedStyle(x).backgroundColor === ink).length};}); assert.deepEqual(r, {side: false, small: [], filled: 1}); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
