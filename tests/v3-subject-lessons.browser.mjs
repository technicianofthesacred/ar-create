// What he changed, at the end of a piece: the card, the list, "Keep as a lesson", "Leave" and Undo, in a real Chromium on
// the real in-process server. Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-subject-lessons.browser.mjs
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
const get = async route => (await fetch(base + route, {headers})).json(), post = async (route, body, actor = 'human:adrian') => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'X-AR-Actor': actor, 'X-AR-Client': actor.startsWith('human') ? 'ui' : 'cli', 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), v = await r.json(); assert.ok(r.ok, route + ' ' + JSON.stringify(v).slice(0, 300)); return v;};
const id = 'lessons-' + randomUUID(), title = 'Straw over the rows', WAS = ['She ties the last knot.', 'The road down takes an hour.'], MACHINE = ['She ties the very last knot in silence.', 'An hour-long journey awaits below.'], HIS = ['She ties the last knot in silence.', 'We walk down. Nobody is in a hurry.'];
const bindingId = (await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()})).binding.id, scope = {bindingId, parentStudyId: id}, q = '?' + new URLSearchParams(scope), read = () => get('/api/study-draft/read' + q), save = async operations => post('/api/study-draft/save', {...scope, expected: (await read()).expected, operationId: randomUUID(), operations});
for (const raw of WAS) await save([{kind: 'insert', id: randomUUID(), beforeId: null, raw: raw + '\n'}]);
await post('/api/study/outputs/create', {rootBindingId: bindingId, parentStudyId: id, operationId: randomUUID(), kind: 'article', sourceBindingId: bindingId, expectedNative: (await read()).expected, expectedOutput: (await get(`/api/study/outputs?rootBindingId=${bindingId}&parentStudyId=${id}`)).expectedOutput});
for (const [i, was] of WAS.entries()) {
  const row = async () => (await read()).projection.find(p => [was, MACHINE[i]].includes(p.words)), target = (await row()).id, {id: requestId} = await post('/api/study-ai/prepare' + q, {purpose: 'scoped-revision', instruction: 'Tighter', targetParagraphIds: [target], sourceIds: ['author-page:' + bindingId]});
  await post('/api/study-ai/propose' + q, {requestId, replacements: [{id: target, words: MACHINE[i]}]}, 'agent:codex'); await post('/api/study-ai/finish' + q, {requestId, operationId: randomUUID()}); const now = await row(); await save([{kind: 'text', id: target, from: 0, to: now.words.length, insert: HIS[i], seenBlockHash: now.blockHash}]);
}
async function page({width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.setDefaultTimeout(15000);
  await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#/subject/${id}`); await p.locator('.subj h1:visible').first().waitFor(); await p.waitForTimeout(1800); return {p, ctx, errors};
}
const see = p => p.getByRole('button', {name: 'See them'}), row = (p, words) => p.locator('[data-sl]').filter({hasText: words}), kept = async () => (await get('/api/voice-corrections?status=approved')).items;

await check('while he is still writing, the page says nothing of it', async () => {const {p, ctx} = await page(); assert.equal(await see(p).count(), 0); await ctx.close();});
const now = await get('/api/subject-out?parentStudyId=' + id), form = (await get('/api/subject/standing?parentStudyId=' + id)).forms.find(f => f.kind === 'article'); await post('/api/subject-out/say', {parentStudyId: id, operationId: randomUUID(), expectedRevision: now.revision, form: form.key, where: 'example.com/straw', on: '2026-12-01'});
await check('once it is out: the machine’s words with what he took out struck through, his beside them in Lora', async () => {
  const {p, ctx, errors} = await page(); await p.getByText('You rewrote 2 paragraphs a suggestion had written.').waitFor(); await see(p).click(); await p.getByRole('heading', {name: 'What you changed'}).last().waitFor(); assert.equal(await p.locator('[data-sl]').count(), 2); const one = row(p, HIS[0]);
  assert.equal((await one.locator('.sl-was').innerText()).trim(), MACHINE[0]); assert.deepEqual(await one.locator('del').allInnerTexts().then(x => x.map(s => s.trim())), ['very']); assert.match(await one.locator('del').evaluate(x => getComputedStyle(x).textDecorationLine), /line-through/); assert.match(await one.locator('.sl-his').evaluate(x => getComputedStyle(x).fontFamily), /Lora/);
  const [a, b] = [await one.locator('.sl-was').boundingBox(), await one.locator('.sl-his').boundingBox()]; assert.ok(b.x > a.x + a.width && Math.abs(a.y - b.y) < 2, 'beside'); assert.deepEqual(await kept(), [], 'looking keeps nothing'); assert.deepEqual(errors, []); await ctx.close();
});
await check('"Keep as a lesson" keeps one, Undo takes it back, "Leave" lets the other go, and neither comes back', async () => {
  const {p, ctx, errors} = await page(), writing = (await read()).raw; await see(p).click(); const one = row(p, HIS[0]), two = row(p, HIS[1]); await one.getByRole('button', {name: 'Keep as a lesson'}).click(); await one.getByText('Kept as a lesson.').waitFor(); assert.deepEqual((await kept()).map(x => [x.before, x.after, x.piece.title]), [[MACHINE[0], HIS[0], title]]); assert.equal(await p.locator('[data-sl]').count(), 2, 'it keeps its place');
  await one.getByRole('button', {name: 'Undo'}).click(); await one.getByRole('button', {name: 'Keep as a lesson'}).waitFor(); assert.deepEqual(await kept(), []); await one.getByRole('button', {name: 'Keep as a lesson'}).click(); await one.getByText('Kept as a lesson.').waitFor();
  await two.getByRole('button', {name: 'Leave'}).click(); await two.getByText('Left.').waitFor(); await p.keyboard.press('Escape'); await p.waitForTimeout(800); assert.equal(await see(p).count(), 0); assert.equal((await kept()).length, 1); assert.equal((await read()).raw, writing, 'his words are untouched'); assert.deepEqual(errors, []); await p.reload(); await p.waitForTimeout(2500); assert.equal(await see(p).count(), 0); await ctx.close();
});
await check('an assistant sees neither the card nor the list, and on a phone it stacks, with room for a thumb, light and dark', async () => {
  for (const item of (await get('/api/voice-corrections')).items) await post('/api/voice-corrections/rewrites', {...scope, requestId: item.requestId, paragraphId: item.paragraphId, after: item.after, decision: 'undo', operationId: randomUUID()});
  const {p: q2, ctx: c2} = await page({actor: 'agent:codex'}); assert.equal(await see(q2).count(), 0); await c2.close();
  for (const dark of [false, true]) {const {p, ctx, errors} = await page({width: 390, dark}); await see(p).click(); const look = await p.evaluate(() => {const r = s => document.querySelector(s).getBoundingClientRect(); return {side: document.documentElement.scrollWidth > innerWidth, stacked: r('.sl-his').top > r('.sl-was').bottom, small: [...document.querySelectorAll('.subj-sl button')].filter(x => x.getBoundingClientRect().height < 44).map(x => x.textContent)};}); assert.deepEqual(look, {side: false, stacked: true, small: []}); assert.deepEqual(errors, []); await ctx.close();}
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
