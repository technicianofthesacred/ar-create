// Home, starting a subject: files dropped anywhere on it, files chosen, and a recording the pickup brought from his phone.
// A real Chromium on the real in-process server; the phone site, its key and the speech engine are invented.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-home-start.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {startPhoneSite, KEY} from './helpers/fake-phone-site.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {});
const site = await startPhoneSite({segments: []}), phone = {key: KEY};
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}, phonePickup: {readKey: async () => ({key: phone.key, source: null}), baseUrl: site.origin, watchMs: 200}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
const get = async route => (await fetch(base + route, {headers})).json(), subjects = async () => (await get('/api/study-draft/catalog')).collections.map(c => c.title);
async function until(fn, what) {for (const end = Date.now() + 20000; Date.now() < end; await new Promise(r => setTimeout(r, 150))) {const v = await fn(); if (v) return v;} throw Error('Never: ' + what);}
async function page({width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(15000);
  await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#/desk`); await p.waitForSelector('[data-home-all] h2'); await p.waitForTimeout(900); return {p, ctx, errors};
}
const bar = p => p.locator('[data-start-bar]'), name = p => p.getByLabel('Subject name'), go = p => p.getByRole('button', {name: 'Start the subject'});
/** Files held over the page, then let go, as the browser tells it. */
const hold = (p, files, types = ['dragenter', 'dragover', 'drop']) => p.evaluate(([files, types]) => {const dt = new DataTransfer(); for (const [n, text] of files) dt.items.add(new File([text], n)); for (const type of types) document.querySelector('[data-home-all]').dispatchEvent(new DragEvent(type, {bubbles: true, cancelable: true, dataTransfer: dt}));}, [files, types]);
const TWO = [['Straw over the rows.m4a', 'invented'], ['Field notes.md', '# Notes\n\nTwenty days.\n']];

await check('files dropped anywhere on Home start a subject he names, and they go up into it', async () => {
  const before = await subjects(), {p, ctx, errors} = await page(); await hold(p, TWO, ['dragenter', 'dragover']); await p.getByText('Let go to start a subject with 2 files.').waitFor();
  await hold(p, TWO); await name(p).waitFor(); assert.equal(await name(p).inputValue(), 'Straw over the rows'); assert.deepEqual(await subjects(), before, 'nothing is made before his press');
  await name(p).fill('Straw, and waiting'); await name(p).press('Enter'); await p.waitForURL(/#\/subject\//); await p.getByRole('heading', {name: 'Straw, and waiting'}).first().waitFor(); await p.getByText('Field notes').first().waitFor(); await p.getByText('Straw over the rows').first().waitFor();
  await until(async () => (await get('/api/sources/tree')).sources.filter(s => /Straw over the rows|Field notes/.test(s.rel_path || '')).length >= 2, 'both kept'); assert.deepEqual((await subjects()).filter(t => !before.includes(t)), ['Straw, and waiting']); assert.deepEqual(errors, []); await ctx.close();
});
await check('"Choose files" does the same; Cancel makes nothing and gives the page back', async () => {
  const before = await subjects(), {p, ctx} = await page(); await p.locator('[data-start-files]').setInputFiles([{name: 'Night market.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invented')}]); assert.equal(await name(p).inputValue(), 'Night market'); assert.equal(await p.locator('[data-home-new]').isVisible(), false, 'one filled button');
  await p.getByRole('button', {name: 'Cancel'}).click(); assert.equal(await name(p).isVisible(), false); assert.equal(await p.locator('[data-home-new]').isVisible(), true); assert.deepEqual(await subjects(), before); await ctx.close();
});
await check('a card of Home’s own being dragged is not taken for a file', async () => {
  const {p, ctx} = await page(); await hold(p, [['cover.jpg', 'x']], ['dragstart', 'dragenter', 'dragover', 'drop']); await p.waitForTimeout(400); assert.equal(await name(p).isVisible(), false); await ctx.close();
});
await check('"Check the phone" brings a recording in; once written out it waits on Home with its first words, and one press and a name make it a subject', async () => {
  site.add(randomUUID(), {recordedAt: new Date(Date.now() - 86400000).toISOString(), durationMs: 2880000}); const {p, ctx, errors} = await page(); assert.equal(site.seen.lists, 0, 'opening Home asks the phone nothing'); await p.getByRole('button', {name: 'Check the phone'}).click(); await p.getByText('A recording from your phone', {exact: true}).waitFor({timeout: 20000});
  assert.match(await p.locator('.h3-start-words').innerText(), /^The straw goes on twenty days before we pick/); assert.match(await p.locator('[data-start-phone] small').innerText(), /, 48 minutes$/); assert.match(await p.locator('.h3-start-words').evaluate(x => getComputedStyle(x).fontFamily), /Lora/);
  await p.getByRole('button', {name: 'Make a subject'}).click(); assert.equal(await name(p).inputValue(), 'The straw goes on twenty days before we pick'); await go(p).click(); await p.waitForURL(/#\/subject\//); await p.getByRole('button', {name: 'Read the transcript'}).first().waitFor({timeout: 20000}); assert.deepEqual(errors, []);
  await p.goto(base + '/v3/index.html#/desk'); await p.reload(); await p.waitForSelector('[data-home-all] h2'); await p.waitForTimeout(1500); assert.equal(await p.locator('[data-start-phone]').isVisible(), false, 'it is in a subject now'); await ctx.close();
});
await check('with no key it says the phone is not connected, and asks nothing', async () => {
  phone.key = null; await new Promise(r => setTimeout(r, 10000)); const n = site.seen.lists, {p, ctx} = await page(); await p.getByRole('button', {name: 'Check the phone'}).click(); await p.getByText('The phone is not connected to this Mac yet.').waitFor(); assert.equal(site.seen.lists, n); phone.key = KEY; await ctx.close();
});
await check('an assistant sees none of it', async () => {const {p, ctx} = await page({actor: 'agent:codex'}); assert.equal(await bar(p).count(), 0); await ctx.close();});
await check('on a phone, light and dark: nothing sideways, room for a thumb', async () => {
  site.add(randomUUID(), {recordedAt: new Date().toISOString()}); await fetch(base + '/api/phone-pickup/check', {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: '{}'}); await until(async () => {const {recordings} = await get('/api/phone-pickup/recordings'); return recordings.length === 2 && recordings.every(r => r.state === 'ready');}, 'written out');
  for (const dark of [false, true]) {const {p, ctx, errors} = await page({width: 390, dark}); assert.match(await p.locator('[data-start-hint]').innerText(), /^Choose recordings/); await p.getByRole('button', {name: 'Make a subject'}).first().click(); const look = await p.evaluate(() => ({side: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll('[data-home-start] button,[data-home-start] input:not([type=file])')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 44).map(x => x.textContent || x.name)})); assert.deepEqual(look, {side: false, small: []}); assert.deepEqual(errors, []); await ctx.close();}
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); await site.close(); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
