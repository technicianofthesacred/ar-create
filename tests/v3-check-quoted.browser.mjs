// Who is quoted, on Check, for the subjects whose transcripts were not written by this app: names alone on a line with the
// time under them, two recordings (one with no names in it), and a Magazine story, which has no working copy. In a real
// Chromium on the real in-process server. Every person and word is invented.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-check-quoted.browser.mjs [--out <folder for pictures>]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {addMagazineToSyntheticHome} from '../scripts/demo-magazine.mjs';
import {createServer} from '../runtime/server.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const out = process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : null;
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
const {vaultRoot, catalog} = config.studyOriginalRoots, put = (rel, text) => {const f = path.join(vaultRoot, rel); fs.mkdirSync(path.dirname(f), {recursive: true}); fs.writeFileSync(f, text);};
const DEV = catalog.drafts['hk-article'].path;
const WORDS = ['"The kettle goes on before the lights do. My mother did it that way."', '> "You taste the water first, and then you decide about the leaf."',
  'I asked why nobody hurried. "Because the boats are late anyway," came the answer from behind the counter.', '"Everybody remembers the smell of the rope."'];
put('Workflow/1-Source/SRC - Harbour.md', `---
type: SRC
---

## Full Transcript

**Mei Tan:**
[00:00:04] The kettle goes on before the lights do. My mother did it that way.

[00:00:15] You taste the water first, and then you decide about the leaf.

**Speaker 2:**
[00:00:31] Because the boats are late anyway.
`);
put('Workflow/1-Source/SRC - Harbour, second phone.md', 'Everybody remembers the smell of the rope. Then the first boat came in.\n');
catalog.drafts['hk-article'].support = [['Workflow/1-Source/SRC - Harbour.md', 'source'], ['Workflow/1-Source/SRC - Harbour, second phone.md', 'source']];
await addMagazineToSyntheticHome({...fixture, dir: home});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const get = async route => (await fetch(base + route, {headers})).json();
const post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), b = await r.json(); assert.ok(r.ok, route + ' ' + b.error); return b;};
const row = (await get('/api/study-draft/catalog')).drafts.find(d => (d.originalId || d.id) === 'hk-article');
const opened = await post('/api/study-draft/open', {originalId: 'hk-article', originalHash: row.originalHash, parentStudyId: 'hk', operationId: randomUUID()});
// A subject of its own that keeps those two recordings: how a subject taken over from older notes holds its sources.
const ID = 'harbour-' + randomUUID(), sourced = opened.document || opened; await post('/api/study-draft/create-collection', {parentStudyId: ID, title: 'The first morning at the harbour', operationId: randomUUID(), sourceBindingId: sourced.binding.id, sourceParentStudyId: 'hk', expected: sourced.expected});
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
async function page(hash, {width = 1280, dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, deviceScaleFactor: out ? 2 : 1, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders(headers);
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html#${hash}`); await p.waitForSelector('[data-ck-truth] .ck3-item, [data-ck-asking]', {timeout: 8000}).catch(async e => {throw Error(e.message + (await p.locator('body').innerText()).slice(0, 900));}); await p.waitForTimeout(400); return {p, ctx, errors};
}
{ // His first saved words start the Article, as in Write.
  const ctx = await browser.newContext(); await ctx.setExtraHTTPHeaders(headers); const p = await ctx.newPage(); await p.goto(`${base}/v3/index.html#/write/${ID}`); await p.waitForSelector('.wr-ed'); await p.locator('.wr-ed').first().click(); await p.keyboard.type('We were early, and the shutters were still down.');
  for (let i = 0; i < 80 && !(await get('/api/subject/standing?parentStudyId=' + ID)).forms.some(f => f.kind === 'article'); i++) await new Promise(r => setTimeout(r, 250)); await ctx.close();
  const scope = {bindingId: (await get('/api/subject/standing?parentStudyId=' + ID)).facts.bindingId, parentStudyId: ID}, read = () => get(`/api/study-draft/read?bindingId=${scope.bindingId}&parentStudyId=${ID}`);
  for (const raw of WORDS) await post('/api/study-draft/save', {...scope, expected: (await read()).expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: raw + '\n'}]});
  await post('/api/study-draft/check', {...scope, operationId: randomUUID(), expected: (await read()).expected});
}
const shot = async (p, name) => {if (out) {fs.mkdirSync(out, {recursive: true}); await p.screenshot({path: path.join(out, name + '.png'), fullPage: true});}};
const voices = p => p.locator('[data-ck-asking] [data-voice] > b').allInnerTexts(), unknown = p => p.locator('[data-ck-unknown] .ck3-words').allInnerTexts();
await check('names on a line of their own, under straight quote marks: each person is asked about, and the quote with no name is said so', async () => {
  const {p, ctx, errors} = await page('/check/' + ID); await shot(p, 'harbour-1280');
  assert.deepEqual(await voices(p), ['Mei Tan', 'A voice with no name yet']); assert.match(await p.locator('[data-ck-asking]').innerText(), /You taste the water first/);
  assert.equal(await p.locator('[data-ck-unknown] h3').innerText(), 'The app can’t tell who said this quote'); assert.deepEqual(await unknown(p), ['“Everybody remembers the smell of the rope.”']);
  assert.doesNotMatch(await p.locator('.ck3-col').innerText(), /No one is listed/); assert.deepEqual(errors, []); await ctx.close();
});
await check('a Magazine story asks about the person in its own recording, and an answer there is kept', async () => {
  const {p, ctx, errors} = await page('/check/mag-kiln-keeper'); await shot(p, 'magazine-1280'); assert.deepEqual(await voices(p), ['Noor']); assert.equal((await unknown(p)).length, 1);
  await p.locator('[data-ck="quoted-me"]').click(); await p.waitForSelector('[data-ck-asking]', {state: 'detached'}); await p.locator('[data-ck-unknown]').waitFor(); await shot(p, 'only-unknown-1280'); assert.doesNotMatch(await p.locator('.ck3-col').innerText(), /No one is listed/);
  await p.reload(); await p.locator('[data-ck-settled]').waitFor(); assert.equal(await p.locator('[data-ck-asking]').count(), 0); await p.getByRole('button', {name: 'Change this'}).click(); await p.locator('[data-ck-asking]').waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('on a phone, and in the dark, nothing goes sideways and every button has room for a thumb', async () => {
  for (const [width, dark] of [[390, false], [390, true], [1280, true]]) {
    const {p, ctx, errors} = await page('/check/' + ID, {width, dark}); await p.locator('[data-ck-unknown]').waitFor(); await shot(p, `harbour-${width}${dark ? '-dark' : ''}`);
    const r = await p.evaluate(() => ({side: document.documentElement.scrollWidth > innerWidth, small: matchMedia('(pointer:coarse)').matches ? [...document.querySelectorAll('[data-ck-quoted] .ck3-b')].filter(b => b.getBoundingClientRect().height < 44).map(b => b.textContent) : []}));
    assert.deepEqual(r, {side: false, small: []}); assert.deepEqual(errors, []); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
