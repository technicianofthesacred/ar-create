// A second opinion on one paragraph, in a real Chromium on the real in-process server: he asks from the paragraph he is in,
// goes on writing, reads the answer beside his words, and nothing changes until he presses. Invented words and a stand-in
// for the assistant: no real one is ever started.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-write-ask.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {createArtifactExecution} from '../runtime/services/artifact-execution.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const ONE = 'The rows are dark by May, and nobody on the hill is in a hurry.', TWO = 'She ties the last knot.', THREE = 'The road down takes an hour.', TIGHT = 'The rows are dark by May, and nobody is in a hurry.';
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
const stand = {sent: [], here: true, hold: null, fail: null, words: TIGHT};
const execution = createArtifactExecution({available: () => stand.here, execute: async ({prompt}) => {
  stand.sent.push(prompt); if (stand.hold) await stand.hold; if (stand.fail) throw Object.assign(Error('raw words of the runner'), {code: stand.fail});
  return {response: {artifacts: {'proposal.json': JSON.stringify({replacements: [{id: /"targetParagraphIds":\["([^"]+)"\]/.exec(prompt)[1], words: stand.words}]})}}};
}});
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, execution, packageView: {syntheticFixtures: true}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 14).join('\n  '));}}
const get = async route => (await fetch(base + route, {headers})).json(), post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), v = await r.json(); assert.ok(r.ok, route + ' ' + JSON.stringify(v).slice(0, 300)); return v;};
async function page(hash, {width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor}); const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); await p.waitForSelector('.wr-ed'); return {p, ctx, errors};
}
async function article(title) {
  const id = 'ask-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()}); const bindingId = (await get('/api/subject/standing?parentStudyId=' + id)).facts.bindingId, q = `bindingId=${bindingId}&parentStudyId=${id}`, read = () => get('/api/study-draft/read?' + q);
  for (const raw of [ONE, TWO, THREE]) await post('/api/study-draft/save', {bindingId, parentStudyId: id, expected: (await read()).expected, operationId: randomUUID(), operations: [{kind: 'insert', id: randomUUID(), beforeId: null, raw: raw + '\n'}]});
  await post('/api/study/outputs/create', {rootBindingId: bindingId, parentStudyId: id, operationId: randomUUID(), kind: 'article', sourceBindingId: bindingId, expectedNative: (await read()).expected, expectedOutput: (await get(`/api/study/outputs?rootBindingId=${bindingId}&parentStudyId=${id}`)).expectedOutput});
  return {id, words: async () => (await read()).projection.map(r => r.words).filter(Boolean)};
}
const ask = p => p.locator('[data-wr=ask]:visible'), panel = p => p.locator('[data-wr-ask]'), op = p => p.locator('[data-wr-op]'), caret = (p, n, i) => p.evaluate(([n, i]) => {const el = document.querySelectorAll('.wr-ed')[n]; el.focus(); el.setSelectionRange(i, i);}, [n, i]);
const start = async (p, n, name = 'Tighter') => {await caret(p, n, 3); await ask(p).click(); await panel(p).getByRole('button', {name, exact: true}).click();}, answer = p => op(p).getByRole('button', {name: 'Use this'}).waitFor({timeout: 20000});

const a = await article('Straw');
await check('Ask opens beside the paragraph he is in, and nothing is sent by opening it', async () => {
  const {p, ctx, errors} = await page('/write/' + a.id); await ask(p).click(); assert.equal(await panel(p).count(), 0); await p.getByText('Put your cursor in the paragraph').waitFor();
  await caret(p, 0, 5); await ask(p).click(); assert.match(await panel(p).innerText(), /On this paragraph only, with your Codex sign-in/); const [his, box] = [await p.locator('.wr-ed').first().boundingBox(), await panel(p).boundingBox()]; assert.ok(box.x > his.x + his.width && Math.abs(box.y - his.y) < 40, 'beside it');
  await p.getByLabel('Or say what you want').fill('Fewer'); await p.keyboard.press('Escape'); assert.equal(await panel(p).count(), 0); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.wr-ed')].indexOf(document.activeElement)), 0); assert.equal(stand.sent.length, 0); assert.deepEqual(errors, []); await ctx.close();
});
await check('one press sends one paragraph; he goes on writing; the answer stands beside his words and changes nothing until he uses it; one Undo takes it out', async () => {
  let go; stand.hold = new Promise(r => {go = r;}); const {p, ctx, errors} = await page('/write/' + a.id); await start(p, 0); await p.getByText('Codex is reading this paragraph').waitFor(); await caret(p, 1, TWO.length); await p.keyboard.type(' Nobody speaks.'); await p.waitForTimeout(2500);
  assert.equal(stand.sent.length, 1); assert.match(stand.sent[0], /Make this paragraph tighter/); go(); await answer(p); assert.deepEqual(await a.words(), [ONE, TWO + ' Nobody speaks.', THREE], 'nothing has changed');
  assert.match(await op(p).innerText(), /Codex suggests[\s\S]*Asked: Tighter/); assert.equal(await op(p).locator('.wr-op-w').innerText(), TIGHT); assert.equal(await p.evaluate(() => {const h = CSS.highlights?.get('wr-cut'); return h && [...h].map(r => r.toString()).join('|');}), 'on the hill');
  await caret(p, 1, 0); await p.keyboard.type('Then '); await p.waitForTimeout(2500); await op(p).getByRole('button', {name: 'Use this'}).click(); await op(p).waitFor({state: 'detached'}); const after = ['Then ' + TWO + ' Nobody speaks.', THREE]; assert.deepEqual(await a.words(), [TIGHT, ...after]);
  await p.locator('.wr-bar [data-wr=undo]').click(); await p.waitForFunction(w => document.querySelector('.wr-ed').value === w, ONE); assert.deepEqual(await a.words(), [ONE, ...after]); assert.deepEqual(errors, []); await ctx.close(); stand.hold = null;
});
await check('his page does not move down when a card opens or an answer comes, several stand one under the other, and the sheet holds the last', async () => {
  const m = await article('Margin'), {p, ctx, errors} = await page('/write/' + m.id, {width: 1440}), tops = () => p.evaluate(() => [...document.querySelectorAll('.wr-ed')].map(e => {const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top + scrollY)];})), still = await tops();
  await caret(p, 0, 3); await ask(p).click(); await panel(p).waitFor(); assert.deepEqual(await tops(), still, 'the card that asks'); await p.keyboard.press('Escape');
  for (const n of [0, 1, 2]) {await start(p, n); await op(p).nth(n).getByRole('button', {name: 'Use this'}).waitFor({timeout: 20000});} assert.deepEqual(await tops(), still, 'three answers');
  const cards = async () => p.evaluate(() => ({cards: [...document.querySelectorAll('.wr-margin:not(:empty)')].map(x => {const r = x.getBoundingClientRect(); return [r.top, r.bottom];}), sheet: document.querySelector('.wr-sheet').getBoundingClientRect().bottom})), apart = ({cards: c, sheet}) => {assert.equal(c.length, 3); for (let i = 1; i < 3; i++) assert.ok(c[i][0] >= c[i - 1][1] + 8, 'no card covers the next ' + JSON.stringify(c)); assert.ok(sheet >= c[2][1], 'the sheet holds the last');};
  apart(await cards()); await op(p).first().getByRole('button', {name: 'Change it first'}).click(); await op(p).first().locator('textarea').fill('A longer answer of his own. '.repeat(12)); await p.waitForTimeout(400); apart(await cards()); assert.deepEqual(await tops(), still, 'a card that grows'); assert.deepEqual(errors, []); await ctx.close();
});
await check('"Leave it" leaves everything as it was, also after a reload', async () => {
  const before = await a.words(), {p, ctx} = await page('/write/' + a.id); await start(p, 0, 'A stronger opening'); await answer(p); await p.reload(); await answer(p); assert.match(await op(p).innerText(), /Asked: A stronger opening/); await op(p).getByRole('button', {name: 'Leave it'}).click(); await op(p).waitFor({state: 'detached'}); assert.deepEqual(await a.words(), before); await p.reload(); await p.waitForSelector('.wr-ed'); await p.waitForTimeout(1200); assert.equal(await op(p).count(), 0); await ctx.close();
});
await check('he asks in his own words, changes the answer first, and what goes in is his', async () => {
  const {p, ctx} = await page('/write/' + a.id); await caret(p, 0, 3); await ask(p).click(); await panel(p).getByRole('button', {name: 'Ask', exact: true}).click(); await p.getByText('Say what you want of this paragraph first.').waitFor(); await p.getByLabel('Or say what you want').fill('Say it slower.'); await p.keyboard.press('ControlOrMeta+Enter'); await answer(p); assert.match(stand.sent.at(-1), /Say it slower\./); assert.match(await op(p).innerText(), /Asked: Say it slower\./);
  await op(p).getByRole('button', {name: 'Change it first'}).click(); await op(p).locator('textarea').fill('The rows are dark by May. Nobody hurries.'); await op(p).getByRole('button', {name: 'Use this'}).click(); await op(p).waitFor({state: 'detached'}); assert.equal((await a.words())[0], 'The rows are dark by May. Nobody hurries.'); await p.getByText('Changed to your words.').waitFor(); await ctx.close();
});
await check('a paragraph he changes while it is read sets the answer aside, in plain words, and he can ask again', async () => {
  let go; stand.hold = new Promise(r => {go = r;}); const {p, ctx} = await page('/write/' + a.id); await start(p, 0); await p.getByText('Codex is reading this paragraph').waitFor(); await caret(p, 0, 0); await p.keyboard.type('Now '); await p.waitForTimeout(2500); go(); await p.getByText('You changed this paragraph while it was being read').waitFor({timeout: 20000}); assert.match((await a.words())[0], /^Now The rows/);
  stand.hold = null; await op(p).getByRole('button', {name: 'Ask again'}).click(); await answer(p); await op(p).getByRole('button', {name: 'Leave it'}).click(); await op(p).waitFor({state: 'detached'}); await ctx.close();
});
await check('Stop stops it; a failure is told without the runner’s words; no Codex is said plainly and nothing can be sent', async () => {
  let go; stand.hold = new Promise(r => {go = r;}); const {p, ctx} = await page('/write/' + a.id); await start(p, 0); await op(p).getByRole('button', {name: 'Stop'}).click(); await op(p).waitFor({state: 'detached'}); go(); stand.hold = null; await p.waitForTimeout(1200); assert.equal(await op(p).count(), 0);
  stand.fail = 'authentication-required'; await start(p, 1); await p.getByText('Codex is not signed in.').first().waitFor({timeout: 20000}); assert.doesNotMatch(await p.locator('.wr-sheet').innerText(), /raw words/); await op(p).getByRole('button', {name: 'Close'}).click(); stand.fail = null;
  stand.here = false; const n = stand.sent.length; await caret(p, 2, 1); await ask(p).click(); await p.getByText('Codex is not on this Mac').waitFor(); assert.deepEqual(await panel(p).getByRole('button').allInnerTexts(), ['Close']); assert.equal(stand.sent.length, n); stand.here = true; await ctx.close();
});
await check('an assistant has no Ask, and cannot use a suggestion', async () => {
  const before = await a.words(), his = await page('/write/' + a.id); await start(his.p, 0); await answer(his.p); await his.ctx.close(); const {p, ctx} = await page('/write/' + a.id, {actor: 'agent:codex'}); await answer(p); assert.equal(await p.locator('[data-wr=ask]').count(), 0); await op(p).getByRole('button', {name: 'Use this'}).click(); await p.getByText(/Only Adrian/).first().waitFor(); assert.deepEqual(await a.words(), before); await ctx.close();
});
await check('on a phone, light and dark: the answer is under his paragraph, nothing sideways, room for a thumb', async () => {
  for (const dark of [false, true]) {const {p, ctx, errors} = await page('/write/' + a.id, {width: 390, dark}); await answer(p);
    const look = sel => p.evaluate(s => {const box = document.querySelector(s); return {side: document.documentElement.scrollWidth > innerWidth, small: [...box.querySelectorAll('button,textarea')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 44).map(x => x.textContent + x.getBoundingClientRect().height), filled: box.querySelectorAll('.pri').length};}, sel);
    assert.deepEqual(await look('[data-wr-op]'), {side: false, small: [], filled: 1}); assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.wr-pphone button')].filter(b => b.offsetParent).map(b => {const s = b.querySelector('span'); return [s.textContent, s.scrollWidth <= s.clientWidth];})), [['Ask', true], ['Undo', true], ['Versions', true], ['Sources', true]], 'the words along the foot are whole'); await caret(p, 1, 1); await ask(p).click(); await panel(p).waitFor(); assert.deepEqual(await look('[data-wr-ask]'), {side: false, small: [], filled: 0}); assert.deepEqual(errors, []); await ctx.close();}
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
