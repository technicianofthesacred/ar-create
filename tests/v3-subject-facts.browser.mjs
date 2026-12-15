// The facts, waiting for him, in a real Chromium on the real in-process server: nothing is looked up until he presses; what
// comes back is shown with its source; he keeps a finding or leaves it out; a question is answered in sentences that open
// their source. Invented files and words, and stand-ins for the transcription engine and for Codex.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-subject-facts.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {createArtifactExecution} from '../runtime/services/artifact-execution.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const LINES = ['The straw goes on twenty days before we pick.', 'And if the rain comes early?', 'Then we wait.'];
const NOTE = 'Garden notes.\n\nA shaded garden is covered for about three weeks. The cover is straw laid over a frame, put on by hand.\n\nRain is the one thing that stops the picking.';
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {segments: LINES.map((text, i) => ({start: i * 5, end: i * 5 + 4, speaker: i === 1 ? 's2' : 's1', text}))});
const stand = {sent: [], here: true, hold: null, fail: null};
const FOUND = [['Your notes give about three weeks, close to her twenty days.', 'covered for about three weeks', 'L1'], ['The cover is laid over a frame by hand.', 'straw laid over a frame, put on by hand', 'L1'], ['Rain stops the picking.', 'Rain is the one thing that stops the picking', 'L2'], ['Nobody wrote this.', 'words that are in no source at all', '']];
const execution = createArtifactExecution({available: () => stand.here, execute: async ({prompt}) => {
  stand.sent.push(prompt); if (stand.hold) await stand.hold; if (stand.fail) throw Object.assign(Error('x'), {code: stand.fail});
  const key = /<source key="(S\d+)" title="[^"]*">\nGarden notes\./.exec(prompt)?.[1] || 'S1', question = /Question: /.test(prompt);
  const findings = question ? [{finding: 'About three weeks, by your notes.', source: key, quote: 'covered for about three weeks', about: ''}, {finding: 'Mrs. Oda says twenty days.', source: 'talk1', quote: 'twenty days before we pick', about: 'L1'}] : FOUND.map(([finding, quote, about]) => ({finding, source: key, quote, about}));
  return {artifacts: {'facts.json': JSON.stringify({findings, missing: question ? '' : 'Nothing here says which year.'})}};
}});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, execution, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 14).join('\n  '));}}
const post = async (route, body, who = headers) => {const r = await fetch(base + route, {method: 'POST', headers: {...who, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}); return [r.status, await r.json()];}, facts = async s => (await fetch(base + '/api/subject-facts?parentStudyId=' + s, {headers})).json();
function wav(name, seconds) {const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128), f = path.join(home, name); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); fs.writeFileSync(f, b); return f;}
async function page(hash, {width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); return {p, ctx, errors};
}
const card = p => p.locator('[data-in-facts]'), says = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.querySelector('[data-in-facts]')?.innerText || ''), re.source, {timeout: 30000}), list = p => p.locator('[data-sf-list] .sf-one .sf-words').allInnerTexts(), one = (p, words) => p.locator('.sf-one', {hasText: words});

let id, first;
await check('the card waits for a transcript in use, then says what one press reads; nothing has been looked up', async () => {
  id = 'facts-' + randomUUID(); const [s] = await post('/api/study-draft/create-collection', {parentStudyId: id, title: 'Straw', operationId: randomUUID()}); assert.ok(s < 300); const note = path.join(home, 'Garden notes.md'); fs.writeFileSync(note, NOTE);
  const {p, errors} = first = await page('/subject/' + id); await p.setInputFiles('[data-in-files]', [wav('Straw.wav', 30), note]); await p.getByRole('button', {name: 'Read the transcript'}).waitFor({timeout: 30000}); assert.equal(await card(p).isVisible(), false);
  await p.getByRole('button', {name: 'Read the transcript'}).click(); await p.waitForSelector('.subj-tr-row'); await p.getByRole('button', {name: 'Use this transcript'}).click(); await p.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000}); await says(p, /One press reads/);
  assert.match(await card(p).innerText(), /Not looked up yet\. One press reads the transcript and 1 document or note, with your Codex sign-in\./); assert.equal(stand.sent.length, 0); assert.doesNotMatch(await p.locator('[data-in-then]').innerText(), /facts/i, 'and it is no longer said to be done elsewhere'); assert.deepEqual(errors, []);
});
await check('one press starts one run; he can leave the page meanwhile; what came back waits for him', async () => {
  const {p, ctx} = first; let go; stand.hold = new Promise(r => {go = r;}); await card(p).getByRole('button', {name: 'Look up the facts'}).click(); await says(p, /Looking since \d\d:\d\d\. This carries on if you leave the page\./); assert.equal(await card(p).getByRole('button').count(), 0); await ctx.close();
  const b = await page('/subject/' + id); await says(b.p, /Looking since/); go(); stand.hold = null; await says(b.p, /3 findings, 3 to look at\. Looked up \d\d:\d\d\./); assert.equal(stand.sent.length, 1); await b.ctx.close();
});
await check('each finding stands under the line it is about and over its source, which opens at the exact words', async () => {
  const {p, ctx, errors} = await page('/subject/' + id); await says(p, /to look at/); await card(p).getByRole('button', {name: 'Open the facts'}).click(); assert.deepEqual(await list(p), FOUND.slice(0, 3).map(f => f[0])); const a = one(p, 'three weeks, close'); assert.match(await a.locator('.sf-said').innerText(), /0:00\s*The straw goes on twenty days before we pick\./);
  await a.getByRole('button', {name: 'Garden notes'}).click(); assert.equal(await a.locator('mark').innerText(), 'covered for about three weeks'); assert.match(await a.locator('.sf-where').innerText(), /A shaded garden is covered for about three weeks\. The cover is straw/); assert.match(await a.getByRole('link', {name: 'Open it'}).getAttribute('href'), /^\/api\/sources\/blob\?id=/); assert.equal((await fetch(base + await a.getByRole('link', {name: 'Open it'}).getAttribute('href'), {headers})).status, 200);
  await a.getByRole('button', {name: 'Garden notes'}).click(); assert.equal(await a.locator('mark').count(), 0); assert.match(await p.locator('[data-sf-list]').innerText(), /Nothing here says which year\./);
  await p.locator('.sf-read summary').click(); const read = await p.locator('.sf-read').innerText(); assert.match(read, /Garden notes/); assert.match(read, /The Tea Atlas\. It is not connected here\./); assert.match(read, /1 sentence is not shown, because the words of the source could not be found\./); assert.doesNotMatch(await p.locator('.subj-sf').innerText(), /Nobody wrote this/); assert.deepEqual(errors, []); await ctx.close();
});
await check('he keeps one, leaves one out and takes it back; the card counts what is left; a kept one stands beside his writing', async () => {
  const {p, ctx} = await page('/subject/' + id); await says(p, /to look at/); await card(p).getByRole('button', {name: 'Open the facts'}).click(); await one(p, 'three weeks, close').getByRole('button', {name: 'Keep', exact: true}).click(); await one(p, 'three weeks, close').getByText('Kept', {exact: true}).waitFor();
  await one(p, 'Rain stops').getByRole('button', {name: 'Leave out'}).click(); await p.locator('.sf-off summary').click(); assert.equal(await p.locator('.sf-off summary').innerText(), '1 finding left out'); await one(p, 'Rain stops').getByRole('button', {name: 'Take back'}).click(); await one(p, 'Rain stops').getByRole('button', {name: 'Leave out'}).waitFor(); await one(p, 'Rain stops').getByRole('button', {name: 'Leave out'}).click(); await p.locator('.sf-off').waitFor();
  await p.keyboard.press('Escape'); assert.match(await card(p).innerText(), /3 findings, 1 to look at/); assert.match(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), /Open the facts/);
  await p.goto(`${base}/v3/index.html#/write/${id}`); await p.waitForSelector('.wr-ed'); await p.locator('.wr-bar [data-wr=src]').click(); await p.locator('[data-ws-fact]').waitFor(); assert.deepEqual(await p.locator('[data-ws-fact]').allInnerTexts().then(a => a.map(x => x.replace(/\s+/g, ' '))), ['Your notes give about three weeks, close to her twenty days. Garden notes']); assert.equal(await p.locator('[data-ws-fact] button').count(), 0); await ctx.close();
});
await check('a question is answered in sentences, each opening its source, his recording among them', async () => {
  const {p, ctx} = await page('/subject/' + id); await says(p, /to look at/); await card(p).getByRole('button', {name: 'Open the facts'}).click(); const n = stand.sent.length; await p.getByLabel('Ask about this').fill('How long is the shade on?'); assert.match(await p.locator('[data-sf-reads]').innerText(), /with your Codex sign-in/); await p.getByRole('button', {name: 'Ask', exact: true}).click();
  const q = p.locator('.sf-q', {hasText: 'How long is the shade on?'}); await q.locator('.sf-one').first().waitFor({timeout: 20000}); assert.deepEqual(await q.locator('.sf-words').allInnerTexts(), ['About three weeks, by your notes.', 'Mrs. Oda says twenty days.']); assert.equal(stand.sent.length, n + 1); assert.equal(await p.getByLabel('Ask about this').inputValue(), '');
  const b = q.locator('.sf-one').nth(1); await b.locator('[data-sf=source]').click(); assert.equal(await b.locator('mark').innerText(), 'twenty days before we pick'); await ctx.close();
});
await check('the same sources are not looked into again; a new note offers it, and Codex signed out is said plainly', async () => {
  const {p, ctx} = await page('/subject/' + id); await says(p, /to look at/); await card(p).getByRole('button', {name: 'Open the facts'}).click(); await p.locator('.sf-one').first().waitFor(); assert.equal(await p.getByRole('button', {name: 'Look again'}).count(), 0); await p.keyboard.press('Escape');
  const more = path.join(home, 'Rain.md'); fs.writeFileSync(more, 'It rained on the fourth day of the picking.'); await p.setInputFiles('[data-in-files]', more); await p.waitForFunction(() => /Rain/.test(document.querySelector('[data-in-rows]')?.innerText || '')); await card(p).getByRole('button', {name: 'Open the facts'}).click(); await p.getByRole('button', {name: 'Look again'}).waitFor({timeout: 20000}); stand.fail = 'authentication-required'; await p.getByRole('button', {name: 'Look again'}).click();
  await p.waitForFunction(async u => (await (await fetch(u)).json()).runs.some(r => r.state === 'failed'), '/api/subject-facts?parentStudyId=' + id); stand.fail = null; const now = await facts(id); assert.equal(now.runs.at(-1).say, 'Codex is not signed in. Sign in to it, then look again.'); await p.getByText('Codex is not signed in').first().waitFor({timeout: 10000}); assert.equal((await list(p)).length >= 2, true, 'what was found before is still there'); await ctx.close();
});
await check('without Codex on this Mac it says so and offers nothing; an assistant reads and has nothing to press', async () => {
  stand.here = false; const s = 'facts-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: s, title: 'Rain', operationId: randomUUID()}); const {p, ctx} = await page('/subject/' + s); await p.setInputFiles('[data-in-files]', wav('Rain.wav', 30)); await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await p.waitForSelector('.subj-tr-row'); await p.getByRole('button', {name: 'Use this transcript'}).click(); await p.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000}); await says(p, /Codex is not on this Mac, so nothing can be looked up\./); assert.equal(await card(p).getByRole('button').count(), 0); await ctx.close(); stand.here = true;
  const b = await page('/subject/' + id, {actor: 'agent:codex'}); await says(b.p, /findings/); await card(b.p).getByRole('button', {name: 'Open the facts'}).click(); await b.p.locator('.sf-one').first().waitFor(); assert.deepEqual([...new Set(await b.p.locator('.subj-sf button:visible').evaluateAll(a => a.map(x => x.dataset.sf)))].sort(), ['close', 'source']); const n = stand.sent.length, [status] = await post('/api/subject-facts/look', {parentStudyId: id, bindingId: randomUUID(), operationId: randomUUID(), sourceIds: []}, {'X-AR-Actor': 'agent:codex', 'X-AR-Client': 'cli'}); assert.equal(status, 403); assert.equal(stand.sent.length, n); await b.ctx.close();
});
await check('on a phone, light and dark: nothing sideways, room for a thumb, at most one filled button', async () => {
  for (const dark of [false, true]) {
    const {p, ctx} = await page('/subject/' + id, {width: 390, dark}); await says(p, /to look at|findings/); await card(p).getByRole('button', {name: 'Open the facts'}).click(); await p.locator('.sf-one').first().waitFor(); await p.locator('[data-sf=source]').first().click(); await p.locator('.sf-where').waitFor();
    const r = await p.evaluate(() => {const box = document.querySelector('.subj-sf'); return {side: box.scrollWidth > box.clientWidth || document.documentElement.scrollWidth > innerWidth, small: [...box.querySelectorAll('button,summary,a')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 44).map(x => x.textContent)};}); assert.deepEqual(r, {side: false, small: []}); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
