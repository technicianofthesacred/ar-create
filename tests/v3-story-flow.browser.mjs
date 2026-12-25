// One story from a recording to out in the world, in a real Chromium on the real in-process server: every step leads to the
// next, the next page knows what he did, and the browser's Back closes what he opened. Invented files and words.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-story-flow.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {addMagazineToSyntheticHome} from '../scripts/demo-magazine.mjs';
import {createServer} from '../runtime/server.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
import {inventedPhoto} from './helpers/simmer-demo.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
// A number and a name: the studio doubts both by itself, and he has read them.
const SAID = [['s1', 'The straw goes on twenty days before we pick. Not nineteen.'], ['s2', 'And if the rain comes early?'], ['s1', 'You cannot hurry a leaf that is wet.']];
const fixture = syntheticHome(), home = path.dirname(fixture.config); await addMagazineToSyntheticHome(fixture);
const config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {segments: SAID.map(([speaker, text], i) => ({start: i * 10, end: i * 10 + 4, speaker, text}))});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 14).join('\n  '));}}
const get = async route => (await fetch(base + route, {headers})).json();
async function page(hash, {width = 1280, dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders(headers);
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html#${hash}`); return {p, ctx, errors};
}
function wav(name, seconds) {const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128), f = path.join(home, name); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); fs.writeFileSync(f, b); return f;}
const step = p => p.locator('.subj-step.zoomed'), over = p => p.locator('.subj-tr'), button = (p, name) => p.getByRole('button', {name, exact: true}), now = p => p.locator('[data-in-now]');
const id = 'flow-' + randomUUID(); let piece = '';

await check('what he keeps while reading leads on: the dish closes itself, and the kept lines offer what to make of them', async () => {
  await fetch(base + '/api/study-draft/create-collection', {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify({parentStudyId: id, title: 'Straw', operationId: randomUUID()})});
  const {p, ctx, errors} = await page('/subject/' + id), photo = path.join(home, 'Field.png'); fs.writeFileSync(photo, inventedPhoto(4, 400, 500)); await p.setInputFiles('[data-in-files]', [wav('Straw.wav', 60), photo]);
  await button(p, 'Read the transcript').click({timeout: 30000}); for (const i of [0, 2]) {await p.locator('[data-tr=keep]').nth(i).click(); await p.waitForFunction(n => document.querySelector('[data-tr-say]').textContent.startsWith(n + ' line'), i ? 2 : 1);}
  await button(p, 'Use this transcript').click(); await over(p).waitFor({state: 'detached', timeout: 30000});
  await button(now(p), 'Name the dish').click(); await step(p).waitFor(); assert.equal(await step(p).getByText('Open the Simmer board', {exact: true}).count(), 1, 'the board is named once');
  await button(p, 'Write it').click(); await p.locator('textarea:visible').first().fill('Waiting is the work.'); await button(p, 'Keep it').click(); await step(p).waitFor({state: 'detached'}); await button(now(p), 'Choose what it will be').waitFor();
  await button(p, 'Open the kept lines').click(); await p.locator('[data-kl-on] button').click(); assert.match(await p.locator('dialog[open]').innerText(), /^What will this be\?\s+Article/); assert.deepEqual(errors, []); await ctx.close();
});
await check('Back in the browser closes the step or the page he opened, Forward opens it again, and Back from the subject leaves it', async () => {
  const {p, ctx, errors} = await page('/'); await p.evaluate(i => {location.hash = '#/subject/' + i;}, id); await button(p, 'Open the kept lines').waitFor(); await p.evaluate(() => {document.querySelector('.subj').dataset.same = 'yes';}); await button(p, 'Open the kept lines').click(); await over(p).waitFor(); await p.goBack(); await over(p).waitFor({state: 'detached'}); assert.match(p.url(), /#\/subject\//);
  await p.locator('[data-in-done] [data-step=dish], [data-step=dish]').first().click(); await step(p).waitFor(); await p.goBack(); await step(p).waitFor({state: 'detached'}); await p.goForward(); await step(p).waitFor(); await step(p).locator('.subj-back').click(); await step(p).waitFor({state: 'detached'}); assert.equal(await p.locator('.subj').getAttribute('data-same'), 'yes', 'the page under it is never drawn again');
  await p.goBack(); await p.waitForFunction(() => /^#?\/?$/.test(location.hash)); assert.deepEqual(errors, []); await ctx.close();
});
await check('a new Article opens with his kept lines beside it; on a phone, where they would cover it, one button opens them', async () => {
  const phone = await page('/write/' + id + '?start=article', {width: 390}); await button(phone.p, 'Place from the 2 lines you kept').click(); await phone.p.getByRole('button', {name: /^Place\b/}).last().waitFor(); await phone.ctx.close();
  const {p, ctx, errors} = await page('/write/' + id + '?start=article'); await p.getByText('2 kept lines').waitFor(); assert.equal(await p.locator('[data-wr-kept]').count(), 0); await p.getByRole('button', {name: /^Place\b/}).and(p.locator(':not([data-wr=src])')).first().click();
  await p.waitForFunction(() => /piece=/.test(location.hash), null, {timeout: 30000}); piece = new URLSearchParams(p.url().split('?').pop()).get('piece'); assert.deepEqual(errors, []); await ctx.close();
});
await check('after a clean check the way on is his yes, and after his yes it is saying where it went', async () => {
  const {p, ctx, errors} = await page(`/check/${id}?piece=${piece}`); await button(p, 'Check it now').click();
  // The Article quotes a voice he has not answered for: his yes waits, and his answer lets him on.
  const asking = p.locator('[data-ck-asking]'); await asking.waitFor({timeout: 30000}); await p.waitForFunction(() => document.querySelector('[data-ck-on] button')?.disabled === true); await button(asking, 'No need to ask').click(); await asking.getByLabel('Why is there no need to ask?').fill('Agreed on the recording'); await button(asking, 'Keep this answer').click(); await asking.waitFor({state: 'detached'});
  await p.getByRole('link', {name: 'Answer the questions'}).click({timeout: 30000}); await step(p).waitFor(); assert.doesNotMatch(await step(p).innerText(), /Outputs/);
  for (const n of [0, 1]) {await step(p).getByRole('button', {name: 'Yes', exact: true}).nth(n).click(); await p.waitForFunction(k => document.querySelectorAll('.subj-step.zoomed [aria-pressed=true],.subj-step.zoomed [aria-checked=true]').length > k, n);}
  await button(p, 'Yes, release this').click(); await step(p).getByText('Your yes is kept.', {exact: false}).waitFor(); await step(p).getByRole('button', {name: 'Say it is out'}).click(); await p.locator('[data-so-form]').waitFor(); assert.equal(await step(p).count(), 0, 'one thing is open at a time');
  await p.goto(`${base}/v3/index.html#/check/${id}?piece=${piece}`); await p.getByText('Next, put it out').waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('the finished page is saved as a file from here, whole, and its layout can be read in light and in dark', async () => {
  for (const dark of [false, true]) {
    const {p, ctx, errors} = await page('/subject/' + id, {dark}); await p.locator('[data-step=publish]').first().click(); const link = p.getByRole('link', {name: 'Save the finished page as a file'}); assert.doesNotMatch(await link.getAttribute('href'), /document-study/); await link.click();
    const save = button(p, 'Save reading page'); await save.waitFor({timeout: 30000});
    const faint = await p.evaluate(() => {// every label of the editor against what is painted behind it
      const rgb = c => (c.match(/[\d.]+/g) || []).map(Number), lum = c => {const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b;};
      const behind = e => {for (; e; e = e.parentElement) {const c = rgb(getComputedStyle(e).backgroundColor); if (c.length === 3 || c[3] > .9) return c.slice(0, 3);} return [255, 255, 255];};
      return [...document.querySelectorAll('.cwb-inspector *,.cwb-tabs *')].filter(e => e.offsetParent && !e.disabled && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => {const a = lum(rgb(getComputedStyle(e).color).slice(0, 3)), b = lum(behind(e)); return [e.textContent.trim().slice(0, 30), (Math.max(a, b) + .05) / (Math.min(a, b) + .05)];}).filter(x => x[1] < 3);
    }); assert.deepEqual(faint, [], dark ? 'dark' : 'light');
    if (!dark) {await save.click(); await p.locator('.cwb-status').getByText(/^Saved .+\.html\.$/).waitFor({timeout: 30000});}
    assert.deepEqual(errors, []); await ctx.close();
  }
});
await check('a Carousel of his kept lines does not ask again about words he has read and put in use', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await button(p, 'Add a form').click(); await p.locator('[data-subj-make=carousel]').click(); await p.waitForFunction(() => /carousel\//.test(location.hash), null, {timeout: 30000}); const plan = await get('/api/instagram/plan?id=' + /carousel\/([0-9a-f-]+)/.exec(p.url())[1]);
  assert.ok(plan.flagStatus.length, 'the studio does doubt a number'); assert.deepEqual([...new Set(plan.flagStatus.map(f => f.status))], ['in-transcript']);
  await p.goto(`${base}/v3/index.html#/subject/${id}`); await p.locator('[data-subj-form]', {hasText: 'Carousel'}).click(); await button(now(p), 'Write the post text').or(now(p).getByRole('link', {name: 'Write the post text'})).waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('his yes is for one piece: the Carousel made after the Article waits for its own, and giving it leaves the Article\'s as it was', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await p.locator('[data-subj-form]', {hasText: 'Carousel'}).click(); const row = p.locator('[data-step=yes]').first(); await row.waitFor(); const notes = async () => ((await get('/api/subject/standing?parentStudyId=' + id)).forms || []).map(f => f.steps.find(x => x.id === 'yes').note); assert.deepEqual(await notes(), ['Given', 'Not given for this piece yet']); if (process.env.AR_CREATE_SHOTS) await p.screenshot({path: path.join(process.env.AR_CREATE_SHOTS, 'yes-carousel-waits.png')});
  await row.click(); await step(p).getByText('the Carousel waits for its own', {exact: false}).waitFor(); if (process.env.AR_CREATE_SHOTS) await p.screenshot({path: path.join(process.env.AR_CREATE_SHOTS, 'yes-carousel-desk.png')});
  await button(p, 'Yes, release this').click(); await step(p).getByText(/You said yes to release the Carousel/).waitFor(); await step(p).getByText('Not given for this piece yet').waitFor({state: 'detached', timeout: 30000}); if (process.env.AR_CREATE_SHOTS) await p.screenshot({path: path.join(process.env.AR_CREATE_SHOTS, 'yes-carousel-given.png')});
  const desk = (await get('/api/consent/desk?parentStudyId=' + id)).release; assert.deepEqual(Object.values(desk.pieces).map(x => x.current), [true, true], 'the Article\'s yes is still good');
  assert.deepEqual(await notes(), ['Given', 'Given']); assert.deepEqual(errors, []); await ctx.close();
});
await check('said to be out, then changed: the page does not claim that everything is done', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await p.locator('[data-subj-form]', {hasText: 'Article'}).click(); await p.locator('[data-step=publish]').first().click(); await p.getByLabel('Where it went').fill('The spring newsletter'); await button(p, 'It is out').click(); await p.getByText('Everything is done.').waitFor();
  await p.evaluate(([i, o]) => {location.hash = `#/write/${i}?piece=${o}`;}, [id, piece]); const words = p.locator('.wr-ed').last(); await words.click(); await p.keyboard.press('End'); await p.keyboard.type('And then it rained.'); await p.waitForResponse(r => /study-draft\/save/.test(r.url()) && r.ok(), {timeout: 30000});
  await p.evaluate(i => {location.hash = '#/subject/' + i;}, id); await p.locator('[data-subj-form]', {hasText: 'Article'}).click(); await p.getByText('This is out. The words have changed since they were checked.').waitFor({timeout: 30000}); assert.deepEqual(errors, []); await ctx.close();
});
await check('a Magazine story with no draft says who writes the first one, and offers no button that cannot', async () => {
  const {p, ctx, errors} = await page('/subject/mag-bamboo-carver'); await p.locator('[data-in-nodraft]').waitFor(); assert.match(await p.locator('[data-in-nodraft]').innerText(), /written with an assistant, in the Magazine/); assert.equal(await p.getByText('Start writing').count(), 0); assert.deepEqual(errors, []); await ctx.close();
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
