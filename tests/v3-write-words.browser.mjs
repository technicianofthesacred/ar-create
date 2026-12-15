// His own words beside the page, in a real Chromium on the real in-process server: the Sources column starts closed, the
// kept lines come first, one press places a line as a quote where his cursor is, one Undo takes it back, and a press on the
// quote plays it. Invented files and words, and a stand-in for the transcription engine.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-write-words.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const LINES = ['The straw goes on twenty days before we pick.', 'And if the rain comes early?', 'Then we wait.', 'You cannot hurry a leaf that is wet.', 'My mother never did.', 'Not once.', 'It is *hers*.'], AT = [0, 5, 10, 30, 50, 54.4, 80];// the fifth and sixth are one passage
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {segments: LINES.map((text, i) => ({start: AT[i], end: AT[i] + 4, speaker: i === 1 ? 's2' : 's1', text}))});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
const send = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}); return [r.status, await r.json()];};
const post = async (route, body) => {const [s, b] = await send(route, body); assert.ok(s < 300, route + ' ' + b.error); return b;}, get = async route => {const r = await fetch(base + route, {headers}); return r.json();};
function wav(name, seconds) {const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128), f = path.join(home, name); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); fs.writeFileSync(f, b); return f;}
async function page(hash, {width = 1280, actor = 'human:adrian'} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); return {p, ctx, errors};
}
/** A subject with one recording written out, the lines at `keep` kept, and its transcript in use unless told otherwise. */
async function subject(title, {keep = [], use = true} = {}) {
  const id = 'words-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()});
  const {p, ctx} = await page('/subject/' + id); await p.setInputFiles('[data-in-files]', wav(title + '.wav', 90)); await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await p.waitForSelector('.subj-tr-row');
  for (const [n, i] of keep.entries()) {await p.locator('[data-tr=keep]').nth(i).click(); await p.waitForFunction(k => document.querySelector('[data-tr-say]').textContent.startsWith(k + ' line'), n + 1);}
  if (use) {await p.getByRole('button', {name: 'Use this transcript'}).click(); await p.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000});}
  await ctx.close(); const st = await get('/api/subject/standing?parentStudyId=' + id); return {id, binding: st.facts.bindingId};
}
const at = s => `bindingId=${s.binding}&parentStudyId=${s.id}`, draft = s => get('/api/study-draft/read?' + at(s)), words = async s => (await draft(s)).projection.map(r => r.words).filter(Boolean), ties = async s => (await get('/api/study-draft/quote-link?' + at(s))).links;
const write = async (s, ...texts) => {for (const raw of texts) {const d = await draft(s); await post('/api/study-draft/save', {bindingId: s.binding, parentStudyId: s.id, expected: d.expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: raw + '\n'}]});}};
const sources = p => p.locator('.wr-bar [data-wr=src]'), says = p => p.locator('.wr-src section').first().locator('.wr-say'), caret = (p, n, i) => p.evaluate(([n, i]) => {const el = document.querySelectorAll('.wr-ed')[n]; el.focus(); el.setSelectionRange(i, i);}, [n, i]);
const onPage = p => p.evaluate(() => [...document.querySelectorAll('.wr-ed')].map(e => e.value).filter(Boolean)), saved = p => p.waitForFunction(() => /^Saved/.test(document.querySelector('.wr-bar [data-wr-saved]')?.textContent || ''), null, {timeout: 20000});
const quote = p => p.locator('.wr-said'), placed = async (p, n = 1) => {await p.waitForFunction(k => document.querySelectorAll('.wr-said').length === k, n, {timeout: 20000}); await p.waitForFunction(() => !document.querySelector('[data-ws=place][aria-disabled=true]'));};

let a; const FIRST = 'The rows are dark by May. Nobody speaks.', LAST = 'She ties the last knot.';
await check('the column starts closed, opens and closes with one press, is remembered, and Focus hides it', async () => {
  a = await subject('Straw', {keep: [3, 2]}); await write(a, FIRST, LAST); const {p, ctx, errors} = await page('/write/' + a.id); await p.waitForSelector('.wr-ed'); const open = () => p.locator('.wr-src').isVisible();
  assert.equal(await open(), false); await sources(p).click(); await says(p).first().waitFor(); assert.equal(await sources(p).getAttribute('aria-pressed'), 'true');
  assert.deepEqual(await p.locator('.wr-src h3').allInnerTexts(), ['2 kept lines', 'The transcript']); assert.deepEqual(await says(p).locator('p').allInnerTexts(), [LINES[2], LINES[3]], 'the kept lines, as he said them'); assert.equal(await p.locator('.wr-src section').nth(1).locator('.wr-say').count(), 6); assert.doesNotMatch(await p.locator('.wr-src').innerText(), /Not built/);
  await p.reload(); await says(p).first().waitFor(); await p.locator('.wr-bar [data-wr=focus]').click(); assert.equal(await open(), false); await p.locator('[data-wr=unfocus]').click(); assert.equal(await open(), true);
  await p.getByRole('button', {name: 'Close sources'}).click(); assert.equal(await open(), false); await p.reload(); await p.waitForSelector('.wr-ed'); await p.waitForTimeout(400); assert.equal(await open(), false); assert.deepEqual(errors, []); await ctx.close();
});
await check('a read refused for a moment is asked again, and a recording is never listed twice', async () => {
  const {p, ctx, errors} = await page('/write/' + a.id); let asked = 0, refuse = 1; await p.route(u => u.pathname === '/api/recordings', r => asked++ < refuse ? r.fulfill({status: 409, contentType: 'application/json', body: '{"error":"Not now."}'}) : r.continue());
  const heads = async () => {await says(p).first().waitFor(); return p.locator('.wr-src h3').allInnerTexts();}; await p.waitForSelector('.wr-ed'); await sources(p).click(); assert.deepEqual(await heads(), ['2 kept lines', 'The transcript']); assert.equal(asked, 2);
  asked = 0; refuse = 99; await p.reload(); assert.deepEqual(await heads(), ['2 kept lines', 'The transcript']); await p.getByRole('button', {name: 'Close sources'}).click(); assert.deepEqual(errors, []); await ctx.close();
});
await check('a line is heard from its moment, and one press places it at the cursor, word for word, tied to that moment; one Undo takes back only that', async () => {
  const {p, ctx, errors} = await page('/write/' + a.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); await says(p).first().waitFor();
  await says(p).nth(1).getByRole('button', {name: 'Play from 0:30'}).click(); await p.waitForSelector('.wr-say.on'); await says(p).nth(1).getByRole('button', {name: 'Stop'}).click(); await p.waitForSelector('.wr-say.on', {state: 'detached'});
  // He has just typed, and nothing of it is saved yet.
  await caret(p, 0, FIRST.length); await p.keyboard.type(' Not one.'); await caret(p, 0, 25); await says(p).nth(0).getByRole('button', {name: /^Place/}).click(); await placed(p);
  const want = 'The rows are dark by May. “Then we wait.” Nobody speaks. Not one.'; assert.deepEqual(await onPage(p), [want, LAST]); assert.deepEqual(await words(a), [want, LAST]); assert.equal(await quote(p).innerText(), '“Then we wait.”');
  assert.equal(await p.evaluate(() => document.activeElement.dataset.ed && document.activeElement.selectionStart), want.indexOf('”') + 1, 'and the cursor is after it');
  const [tie] = await ties(a); assert.deepEqual([tie.active, tie.paragraph.text, tie.source.quote, tie.moment.index, tie.moment.start], [true, LINES[2], LINES[2], 2, 10]);
  await quote(p).click(); await p.waitForSelector('.wr-said.on'); await quote(p).click(); await p.waitForSelector('.wr-said.on', {state: 'detached'});
  await p.locator('.wr-bar [data-wr=undo]').click(); await placed(p, 0); await p.waitForFunction(() => /^Taken back/.test(document.querySelector('.wr-bar [data-wr-saved]').textContent)); assert.deepEqual(await words(a), [FIRST + ' Not one.', LAST], 'what he typed is still there'); assert.equal((await ties(a)).filter(t => t.active).length, 0);
  await p.locator('.wr-bar [data-wr=putback]').click(); await placed(p, 1); assert.deepEqual(await words(a), [want, LAST]); assert.deepEqual(errors, []); await ctx.close();
});
await check('the mark follows the words while he writes around them, and is gone when he changes one; another page and a reload show the same', async () => {
  const {p, ctx} = await page('/write/' + a.id); await placed(p, 1); await caret(p, 0, 0); await p.keyboard.type('It is spring. '); assert.equal(await quote(p).count(), 1, 'it stays while he types beside it'); await p.waitForTimeout(1800); await saved(p); await p.reload(); await placed(p, 1);
  await caret(p, 0, (await onPage(p))[0].indexOf('we wait')); await p.keyboard.press('ControlOrMeta+Enter'); await p.waitForSelector('.wr-said.on'); await p.keyboard.press('ControlOrMeta+Enter'); await p.waitForSelector('.wr-said.on', {state: 'detached'});
  const now = (await onPage(p))[0], i = now.indexOf('wait.') + 4; await caret(p, 0, i); await p.keyboard.type('ed'); assert.equal(await quote(p).count(), 0); await p.waitForTimeout(1800); await saved(p); assert.equal((await words(a))[0], now.slice(0, i) + 'ed' + now.slice(i)); await p.reload(); await p.waitForSelector('.wr-ed'); await p.waitForTimeout(800); assert.equal(await quote(p).count(), 0); await ctx.close();
});
await check('with no cursor it goes at the end; the keyboard places it too; two lines said together are one quote', async () => {
  const {p, ctx} = await page('/write/' + a.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); const all = p.locator('.wr-src section').nth(1).locator('.wr-say'), star = all.nth(4); await star.waitFor(); assert.equal(await all.nth(5).locator('[data-ws=place]').count(), 0); assert.match(await all.nth(5).innerText(), /It holds a mark the page cannot keep/); const before = await words(a);
  await star.getByRole('button', {name: /^Place/}).focus(); await p.keyboard.press('Enter'); await p.waitForFunction(n => document.querySelectorAll('.wr-ed').length > n, before.length + 1); await p.waitForFunction(() => !document.querySelector('[data-ws=place][aria-disabled=true]')); assert.deepEqual(await words(a), [...before, '“' + LINES[4] + ' ' + LINES[5] + '”']); await placed(p, 1); const both = (await ties(a)).filter(t => t.active).map(t => t.moment.index).sort(); assert.deepEqual(both, [4, 5], 'two lines of the transcript, two ties, one quote'); await ctx.close();
});
await check('a line corrected after its transcript was put in use says so before it is placed, and cannot be placed until it is used again', async () => {
  const {p: s, ctx: sc} = await page('/subject/' + a.id); await s.getByRole('button', {name: 'Open the transcript'}).click(); const w = s.locator('[data-tr-words]').nth(3); await w.click(); await w.fill('You cannot rush a leaf that is wet.'); await s.keyboard.press('Enter'); await s.waitForFunction(() => /^Changed since you used it/.test(document.querySelector('[data-tr-say]').textContent));
  const {p, ctx} = await page('/write/' + a.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); const l = says(p).nth(1); await l.getByText('You cannot rush a leaf that is wet.', {exact: true}).waitFor(); assert.match(await l.innerText(), /Corrected since you kept it\. It said: You cannot hurry a leaf that is wet\./); assert.match(await l.innerText(), /The transcript in use has other words here\. Use it again to place this line\./); assert.equal(await l.locator('[data-ws=place]').count(), 0);
  await s.getByRole('button', {name: /^Use this transcript/}).click(); await s.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000}); await l.locator('[data-ws=place]').waitFor({timeout: 20000}); assert.match(await l.innerText(), /Corrected since you kept it/, 'it still says so'); await sc.close(); await ctx.close();
});
await check('with the transcript not in use nothing can be placed, and the way there is named; a subject with no recording says so', async () => {
  const b = await subject('Unused', {keep: [0], use: false}); await write(b, FIRST); let {p, ctx} = await page('/write/' + b.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); await says(p).first().waitFor(); assert.equal(await p.locator('[data-ws=place]').count(), 0); assert.match(await p.locator('.wr-src section').first().innerText(), /To place these lines, use this transcript first\./); await says(p).first().locator('[data-ws=play]').click(); await p.waitForSelector('.wr-say.on'); await ctx.close();
  const c = 'words-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: c, title: 'Empty', operationId: randomUUID()}); ({p, ctx} = await page('/write/' + c)); await p.waitForSelector('.wr-ed'); await sources(p).click(); await p.getByText('No material is attached to this subject yet.').waitFor(); await ctx.close();
});
await check('his first words can be a placed line, and what he types while it is being placed is kept', async () => {
  const b = await subject('New', {keep: [0]}); const {p, ctx, errors} = await page('/write/' + b.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); await says(p).first().waitFor();
  await p.route('**/api/study-draft/quote-link', async r => {if (r.request().method() === 'POST') await new Promise(x => setTimeout(x, 900)); await r.continue();});
  await p.locator('.wr-ed').first().click(); await says(p).first().getByRole('button', {name: /^Place/}).click(); await p.waitForFunction(w => [...document.querySelectorAll('.wr-ed')].some(e => e.value === w), '“' + LINES[0] + '”'); await p.waitForTimeout(500);
  await p.keyboard.type(' Yes.'); await p.waitForTimeout(4200); await saved(p); assert.deepEqual(await words(b), ['“' + LINES[0] + '” Yes.']); await placed(p, 1); assert.equal((await ties(b)).length, 1); assert.deepEqual(errors, []); await ctx.close();
});
await check('a save that fails places nothing for good: his words wait, and it says so', async () => {
  const b = await subject('Failing', {keep: [0]}); await write(b, FIRST); const {p, ctx} = await page('/write/' + b.id); await p.waitForSelector('.wr-ed'); await sources(p).click(); await says(p).first().waitFor(); await p.route('**/api/study-draft/save', r => r.fulfill({status: 507, json: {error: 'The disk is full.'}}));
  await caret(p, 0, FIRST.length); await p.keyboard.type(' More.'); await says(p).first().getByRole('button', {name: /^Place/}).click(); await p.getByText('Your words are not saved yet, so the line was not placed.').waitFor({timeout: 20000}); assert.deepEqual(await onPage(p), [FIRST + ' More.']); assert.deepEqual(await words(b), [FIRST]); await ctx.close();
});
await check('on a phone it is a sheet with room for a thumb, and it closes once the line is placed; an assistant hears but does not place', async () => {
  const b = await subject('Phone', {keep: [2]}); await write(b, FIRST); let {p, ctx, errors} = await page('/write/' + b.id, {width: 390}); await p.waitForSelector('.wr-ed'); assert.equal(await p.locator('.wr-src').isVisible(), false); await p.locator('.wr-ed').first().tap(); await p.locator('.wr-pphone [data-wr=src]').tap(); await says(p).first().waitFor();
  assert.deepEqual(await p.evaluate(() => {const s = document.querySelector('.wr-src'); return [getComputedStyle(s).position, s.scrollWidth <= s.clientWidth, document.documentElement.scrollWidth <= innerWidth, [...s.querySelectorAll('button')].filter(b => b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44).map(b => b.textContent)];}), ['fixed', true, true, []]);
  await says(p).first().locator('[data-ws=place]').tap(); await placed(p, 1); assert.equal(await p.locator('.wr-src').isVisible(), false); assert.equal((await words(b)).join(' ').split(LINES[2]).length, 2); assert.deepEqual(errors, []); await ctx.close();
  ({p, ctx} = await page('/write/' + b.id, {actor: 'agent:codex'})); await p.waitForSelector('.wr-said'); await sources(p).click(); await says(p).first().waitFor(); assert.equal(await p.locator('[data-ws=place]').count(), 0); await ctx.close();
});

await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
