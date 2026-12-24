// Ideas, the first screen, worked by hand: a card dragged to a stage, moved, joined to another by a line, opened, and let go with Undo.
// A real Chromium on the real in-process server; every idea is invented.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-ideas.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const read = async () => (await fetch(base + '/api/ideas', {headers})).json(), named = async name => (await read()).ideas.find(i => i.name === name);
for (const words of ['Straw over the rows', 'The first frost', 'A lamp in the shed']) {
  const r = await fetch(base + '/api/ideas/add', {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify({operationId: randomUUID(), words, stream: 'Tea'})});
  assert.ok(r.ok, await r.text());
}
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
async function until(fn, what) {for (const end = Date.now() + 8000; Date.now() < end; await new Promise(r => setTimeout(r, 100))) {const v = await fn(); if (v) return v;} throw Error('Never: ' + what);}
async function page({width = 1400, dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders(headers);
  const p = await ctx.newPage(), errors = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message));
  await p.goto(base + '/v3/index.html#/'); await p.waitForSelector('.v3-ideas [data-i3-idea]'); await p.waitForTimeout(600); return {p, ctx, errors};
}
const card = async (p, name) => p.locator(`[data-i3-world] [data-i3-idea="${(await named(name)).id}"]`);
const middle = async l => {const r = await l.boundingBox(); return {x: r.x + r.width / 2, y: r.y + r.height / 2, foot: r.y + r.height};};
async function drag(p, from, to) {await p.mouse.move(from.x, from.y); await p.mouse.down(); await p.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, {steps: 4}); await p.mouse.move(to.x, to.y, {steps: 4}); await p.mouse.up();}

await check('a card dragged onto Drafting is at Drafting, and stays there after a reload', async () => {
  const {p, ctx, errors} = await page(); await drag(p, await middle(await card(p, 'Straw over the rows')), await middle(p.locator('[data-i3-lane="drafting"]').first()));
  await until(async () => (await named('Straw over the rows')).stage === 'drafting', 'the stage saved'); await p.reload(); await p.locator('[data-i3-lane="drafting"]').getByText('Straw over the rows').first().waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('a card let go on the canvas keeps the place he gave it, and opens nothing', async () => {
  const {p, ctx} = await page(), at = await middle(await card(p, 'The first frost')); await drag(p, at, {x: at.x + 40, y: at.y + 70});
  await until(async () => {const d = await read(); return d.places[(await named('The first frost')).id];}, 'the place saved'); assert.match(p.url(), /#\/$/); await ctx.close();
});
await check('a line drawn from one card to another joins them', async () => {
  const {p, ctx} = await page(), from = await middle(await card(p, 'The first frost')), to = await middle(await card(p, 'A lamp in the shed'));
  await p.mouse.move(from.x, from.y); await drag(p, {x: from.x, y: from.foot + 2}, to); await until(async () => (await read()).links.length === 1, 'the link saved'); await ctx.close();
});
await check('an idea opens in its own address, Escape closes it, and letting it go has Undo', async () => {
  const {p, ctx, errors} = await page(); await (await card(p, 'A lamp in the shed')).click(); await p.locator('[data-i3-panel]').waitFor(); assert.notEqual(new URL(p.url()).hash, '#/');
  await p.keyboard.press('Escape'); await p.locator('[data-i3-panel]').waitFor({state: 'hidden'}); await (await card(p, 'A lamp in the shed')).click(); await p.locator('[data-i3-letgo]').click();
  await until(async () => !(await named('A lamp in the shed')), 'let go'); await p.getByText('Undo').first().click(); await until(() => named('A lamp in the shed'), 'brought back'); assert.deepEqual(errors, []); await ctx.close();
});
await check('on a phone, light and dark: nothing runs sideways and every button has room for a thumb', async () => {
  for (const dark of [false, true]) {
    const {p, ctx, errors} = await page({width: 390, dark}); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const small = await p.locator('.v3-ideas button:visible').evaluateAll(all => all.map(b => [b.textContent.trim() || b.getAttribute('aria-label'), b.getBoundingClientRect().height]).filter(([, h]) => h < 43.5)); assert.deepEqual(small, []); assert.deepEqual(errors, []); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
