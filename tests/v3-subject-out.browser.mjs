// Saying that a piece is out, in a real Chromium on the real in-process server: where he says it, the card that ends the page,
// Home's Published list, taking it back, and an assistant that can only read. Invented words; nothing is sent anywhere.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-subject-out.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 14).join('\n  '));}}
const get = async route => (await fetch(base + route, {headers})).json(), post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), v = await r.json(); assert.ok(r.ok, route + ' ' + JSON.stringify(v).slice(0, 300)); return v;};
async function page(hash, {width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); return {p, ctx, errors};
}
async function article(title) {
  const id = 'out-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()}); const bindingId = (await get('/api/subject/standing?parentStudyId=' + id)).facts.bindingId, q = `bindingId=${bindingId}&parentStudyId=${id}`, scope = {rootBindingId: bindingId, parentStudyId: id};
  await post('/api/study-draft/save', {bindingId, parentStudyId: id, expected: (await get('/api/study-draft/read?' + q)).expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: 'The straw goes on in April.\n'}]});
  await post('/api/study/outputs/create', {...scope, operationId: randomUUID(), kind: 'article', sourceBindingId: bindingId, expectedNative: (await get('/api/study-draft/read?' + q)).expected, expectedOutput: (await get(`/api/study/outputs?rootBindingId=${bindingId}&parentStudyId=${id}`)).expectedOutput}); return id;
}
const pad = n => String(n).padStart(2, '0'), day = new Date(Date.now() - 2 * 864e5), on = day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate()), said = day.getDate() + ' ' + day.toLocaleString('en', {month: 'long'}) + (day.getFullYear() === new Date().getFullYear() ? '' : ' ' + day.getFullYear());
const way = p => p.locator('[data-step=publish]').first(), card = p => p.locator('[data-in-out]');

const id = await article('Straw');
await check('the page offers it, says what is still open, and shows the finished piece first; the app sends nothing', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await way(p).click(); await p.locator('.subj-so').waitFor(); const text = await p.locator('.subj-so').innerText(); assert.match(text, /Not done yet: the check and your yes\./); assert.match(text, /This keeps a record\. Nothing is sent\./);
  await p.getByRole('button', {name: 'It is out', exact: true}).click(); assert.match(await p.locator('[data-so-say]').innerText(), /Say where it went first/); assert.equal((await get('/api/subject-out?parentStudyId=' + id)).revision, 0);
  const href = await p.getByRole('link', {name: 'Read it as a reader will'}).getAttribute('href'); await p.goto(base + '/v3/index.html' + (href.startsWith('#') ? href : '#' + href.split('#')[1])); await p.getByText('The straw goes on in April.').first().waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('he says where and when; the subject ends in one settled card with its address, and nothing asks for him', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await way(p).click(); await p.getByLabel('Where it went').fill('example.com/straw'); await p.getByLabel('The day').fill(on); await p.getByRole('button', {name: 'It is out', exact: true}).click(); await p.locator('.subj-so').waitFor({state: 'detached'}); await card(p).waitFor();
  assert.match(await card(p).innerText(), new RegExp('Published ' + said)); const a = card(p).getByRole('link'); assert.deepEqual([await a.innerText(), await a.getAttribute('href'), await a.getAttribute('rel')], ['example.com/straw', 'https://example.com/straw', 'noopener noreferrer']); assert.equal(await p.locator('[data-in-now]').isVisible(), false); assert.doesNotMatch(await p.locator('[data-in-then]').innerText(), /Then:|done in Advanced/); assert.match(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), /Open: Published/); assert.deepEqual(errors, []); await ctx.close();
});
await check('Home lists it under Published, with its day', async () => {
  const {p, ctx} = await page('/'); const row = p.locator('.h3-row-open', {hasText: 'Straw'}).first(); await row.waitFor(); assert.match(await row.innerText(), /Published/); assert.match(await row.innerText(), new RegExp('Out ' + said)); await ctx.close();
});
await check('an assistant reads where it went and has nothing to press', async () => {
  const {p, ctx} = await page('/subject/' + id, {actor: 'agent:codex'}); await card(p).getByRole('button', {name: /Open: Published/}).click(); await p.locator('.so-at').waitFor(); assert.deepEqual(await p.locator('.subj-so button:visible').evaluateAll(a => a.map(x => x.dataset.so)), ['close']); await ctx.close();
});
await check('he takes it back: the page asks for what is left again, and his words are still in the form', async () => {
  const {p, ctx} = await page('/subject/' + id); await card(p).getByRole('button', {name: /Open: Published/}).click(); await p.getByRole('button', {name: 'Take it back'}).click(); await p.locator('[data-so-form]').waitFor(); assert.equal(await p.getByLabel('Where it went').inputValue(), 'example.com/straw'); assert.equal(await p.getByLabel('The day').inputValue(), on); await p.keyboard.press('Escape'); assert.equal(await card(p).isVisible(), false); assert.equal((await get('/api/subject/standing?parentStudyId=' + id)).published, false); await ctx.close();
});
await check('a piece that went somewhere without an address keeps his words, with no link', async () => {
  const s = await article('Rain'), {p, ctx} = await page('/subject/' + s); await way(p).click(); await p.getByLabel('Where it went').fill('The spring newsletter'); await p.getByRole('button', {name: 'It is out', exact: true}).click(); await card(p).waitFor(); assert.match(await card(p).innerText(), /The spring newsletter/); assert.equal(await card(p).getByRole('link').count(), 0); await ctx.close();
});
await check('on a phone, light and dark: nothing sideways, room for a thumb, one filled button', async () => {
  for (const dark of [false, true]) {
    const {p, ctx} = await page('/subject/' + id, {width: 390, dark}); await way(p).click(); await p.locator('[data-so-form]').waitFor();
    const r = await p.evaluate(() => {const box = document.querySelector('.subj-so'); return {side: box.scrollWidth > box.clientWidth, small: [...box.querySelectorAll('button,input,a')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 44).map(x => (x.textContent || x.id) + ' ' + x.getBoundingClientRect().height + ' ' + getComputedStyle(x).minHeight)};}); assert.deepEqual(r, {side: false, small: []}); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
