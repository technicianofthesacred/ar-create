// Moments worked by hand: words selected in a recording, heard, put in an idea, moved, and played in his order.
// A real Chromium on the real in-process server; the recording is an invented tone and every word is invented.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-moments.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {addRecording, seg} from './helpers/word-recording.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'};
const at = (start, text) => {const s = seg(start, text); return {...s, words: s.words.map(w => ({...w, start: w.start + start, end: w.end + start}))};};
/** A real, playable sound: a quiet tone, 16 bit, one channel. */
function tone(seconds, rate = 8000) {
  const n = seconds * rate, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(3000 * Math.sin(i * 220 * 2 * Math.PI / rate)), 44 + i * 2); return b;
}
const lines = [at(1, 'The rows want straw before the first frost comes.'), at(8, 'A lamp in the shed is enough for the night.')];
const rec = addRecording({dir: config.dataDir, clock: {at: Date.now()}}, {segments: lines, story: 'The rows in winter'}); fs.writeFileSync(rec.audio, tone(14));
const post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify({operationId: randomUUID(), ...body})}), v = await r.json(); assert.ok(r.ok, JSON.stringify(v)); return v;};
const pot = (await post('/api/ideas/add', {words: 'The pot', stream: 'Tea'})).id, held = async () => (await (await fetch(base + '/api/moments?ideaId=' + pot, {headers})).json()).moments;
const browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']}), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
async function until(fn, what) {for (const end = Date.now() + 8000; Date.now() < end; await new Promise(r => setTimeout(r, 50))) {const v = await fn(); if (v) return v;} throw Error('Never: ' + what);}
async function open(hash, ready, {width = 1400, dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light'}); await ctx.setExtraHTTPHeaders(headers);
  await ctx.addInitScript(() => {const real = window.Audio; window.heard = []; window.Audio = function () {const a = new real(); window.sound = a; a.addEventListener('playing', () => window.heard.push(['from', a.currentTime])); a.addEventListener('pause', () => window.heard.push(['to', a.currentTime])); return a;};});
  const p = await ctx.newPage(), errors = []; p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); await p.goto(base + '/v3/index.html' + hash); await p.waitForSelector(ready); await p.waitForTimeout(500); return {p, ctx, errors};
}
/** Drag across the words, as a hand does: from inside one word to inside another. */
async function select(p, first, last) {
  const spot = word => p.evaluate(word => {const box = document.querySelector('[data-m3-body]'), walk = document.createTreeWalker(box, 4); let n; while ((n = walk.nextNode())) {const i = n.data.indexOf(word); if (i < 0) continue; const r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + word.length - 1); const b = r.getBoundingClientRect(); return {x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2)};}}, word);
  const a = await spot(first), b = await spot(last); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, {steps: 5}); await p.mouse.up();
}
const heard = p => p.evaluate(() => window.heard);

await check('words dragged across are taken whole, heard from the first to the last, and put in an idea', async () => {
  const {p, ctx, errors} = await open('#/recordings/' + rec.id, '.m3-pass'); await select(p, 'straw', 'frost'); await p.locator('[data-m3-hear]').click();
  await until(async () => (await heard(p)).some(([k, t]) => k === 'to' && t > 2), 'played to the end'); const h = await heard(p), from = h.find(([k]) => k === 'from')[1], to = h.filter(([k]) => k === 'to').at(-1)[1];
  assert.ok(from > 2 && from < 2.5, 'starts at the word: ' + from); assert.ok(to > 4 && to < 4.7, 'stops after the word: ' + to);
  await p.locator('[data-m3-chosen]').click(); await p.getByRole('button', {name: 'The pot'}).click(); const m = (await until(async () => (await held()).length && held(), 'saved'))[0]; assert.equal(m.words, 'straw before the first frost'); assert.equal(m.exact, true); await p.locator('mark').waitFor(); assert.deepEqual(errors, []); await ctx.close();
});
await check('in the idea they play one after another in his order, and moving one changes it', async () => {
  await post('/api/moments/mark', {jobId: rec.id, from: [1, 0], to: [1, 1], words: 'A lamp', ideaId: pot}); const {p, ctx, errors} = await open('#/idea/' + pot, '.m3-card');
  await p.locator('.m3-card').first().locator('.v2-move button').last().click(); await until(async () => (await held())[0].words === 'A lamp', 'the order saved');
  await p.locator('[data-m3-all]').click(); await until(async () => (await p.locator('[data-m3-all]').textContent()).includes('Play') && (await heard(p)).filter(([k]) => k === 'from').length >= 2, 'both played');
  const starts = (await heard(p)).filter(([k]) => k === 'from').map(([, t]) => t); assert.ok(starts[0] > 7.8 && starts[0] < 8.5 && starts.at(-1) > 2 && starts.at(-1) < 2.5, JSON.stringify(starts)); assert.deepEqual(errors, []); await ctx.close();
});
await check('in a group every line runs from the moment to what it touches, nothing overlaps, and it plays; on a phone it is a list', async () => {
  const [a, b] = await held(), g = (await post('/api/moments/group', {name: 'Winter', momentId: a.id})).id; await post('/api/moments/link', {momentId: a.id, otherId: b.id});
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'), photo = (await (await fetch(base + '/api/sources/upload?name=pot.png', {method: 'POST', headers: {...headers, 'Content-Type': 'application/octet-stream'}, body: png})).json()).source.id;
  const idea = (await (await fetch(base + '/api/ideas', {headers})).json()).ideas.find(i => i.id === pot); await post('/api/research-topics/save', {id: pot, expectedRevision: idea.revision, expectedHash: idea.hash, photos: [photo]});
  for (const width of [1400, 1000, 390]) {
    const {p, ctx, errors} = await open('#/groups/' + g, '.m3-mid', {width}); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'sideways at ' + width);
    if (width < 500) assert.equal(await p.locator('.m3-node').first().isVisible(), false);
    else {
      const seen = await p.evaluate(() => {const box = n => {const b = n.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom];}, w = document.querySelector('.m3-web'), o = w.getBoundingClientRect(); return {nodes: [...w.querySelectorAll('.m3-node,.m3-mid')].map(box), ends: [...w.querySelectorAll('line')].map(l => [l.x1.baseVal.value + o.left, l.y1.baseVal.value + o.top])};});
      const face = await p.locator('.m3-node img').boundingBox(); assert.ok(face.width > 60 && face.height > 60, 'the photo shows at ' + width);
      assert.equal(seen.ends.length, 3); for (const [x, y] of seen.ends) assert.ok(seen.nodes.some(([l, t, r, b]) => x > l && x < r && (Math.abs(y - t) < 2 || Math.abs(y - b) < 2)), 'a line that ends nowhere at ' + width);
      seen.nodes.forEach((m, i) => seen.nodes.slice(i + 1).forEach(n => assert.ok(m[2] <= n[0] || n[2] <= m[0] || m[3] <= n[1] || n[3] <= m[1], 'overlap at ' + width)));
    }
    if (width === 1400) {await p.locator('[data-m3-play]').click(); await until(async () => (await heard(p)).some(([k]) => k === 'to'), 'played');} assert.deepEqual(errors, []); await ctx.close();
  }
});
await check('from an idea he arrives at the words in the recording, and Escape puts a choice away', async () => {
  const {p, ctx} = await open('#/idea/' + pot, '.m3-card'); await p.locator('.m3-under a').first().click(); await p.locator('mark.come').waitFor(); assert.equal((await p.locator('mark.come').textContent()).trim(), 'A lamp');
  await select(p, 'enough', 'night'); await p.locator('[data-m3-bar]').waitFor(); await p.keyboard.press('Escape'); await p.locator('[data-m3-bar]').waitFor({state: 'hidden'}); await ctx.close();
});
await check('in the box he writes, and talks: both are kept in the idea', async () => {
  const {p, ctx, errors} = await open('#/idea/' + pot, '[data-m3-text]'), box = p.locator('[data-m3-text]'); assert.equal(await p.locator('[data-m3-save]').isVisible(), false, 'no Save before there are words'); await box.fill('A thick wall holds the heat.\n\nA thin one lets it go.'); const tall = await box.evaluate(n => n.scrollHeight <= n.clientHeight + 1); assert.ok(tall, 'the box grows with the words');
  await p.keyboard.press('Control+Enter'); await p.locator('.m3-kept li').waitFor(); assert.equal(await box.inputValue(), '');
  await p.locator('[data-m3-talk]').click(); await p.locator('[data-cap="stop"]').waitFor(); await p.waitForTimeout(1500); await p.locator('[data-cap="stop"]').click(); await p.locator('[data-cap="save"]').click();
  await until(async () => await p.locator('.m3-kept li').count() === 2, 'the recording is in the idea'); const h = (await (await fetch(base + '/api/ideas/held?id=' + pot, {headers})).json()).held; assert.deepEqual(h.map(x => x.kind).sort(), ['recording', 'words']); assert.deepEqual(errors, []); await ctx.close();
});
await check('a text with headings, bold and a table reads without its marks; the kept words are untouched, and a plain note stays as typed', async () => {
  const jar = (await post('/api/ideas/add', {words: 'The jar', stream: 'Tea'})).id, plain = 'Buy 2 * 3 jars, not_these_ones\n- the tall one | the wide one';
  const marked = ['# The kiln', '', '**Place:** A hill <b>far</b> away', '', '---', '', '## What she said', '', '- It holds **heat**', '- See [[Notes/Clay|the clay]] and [[Ash]]', '', '| Day | Tea |', '|---|---|', '| One | **Dark** tea, kept for a very long while in the cold room behind the kiln |', '', '### Later', '', ('Invented words about the kiln and its long fire. '.repeat(16)).trim(), '', '**The end:** all of it.'].join('\n');
  await post('/api/ideas/put', {id: jar, words: plain}); await post('/api/ideas/put', {id: jar, words: marked});
  for (const width of [1100, 390]) {
    const {p, ctx, errors} = await open('#/idea/' + jar, '.m3-text', {width}), text = p.locator('.m3-text');
    const start = await text.innerText(); assert.doesNotMatch(start, /\*\*|^#|\[\[|\]\]|---/m); assert.match(start, /…$/); await p.locator('[data-m3-full]').click();
    const all = await text.innerText(); assert.doesNotMatch(all, /\*\*|^#|\[\[|\]\]|---|^\|/m); assert.match(all, /all of it\.$/); assert.match(all, /A hill <b>far<\/b> away/); assert.match(all, /See the clay and Ash/);
    assert.deepEqual(await text.locator('h3,h4').allTextContents(), ['The kiln', 'What she said', 'Later']); assert.deepEqual(await text.locator('th').allTextContents(), ['Day', 'Tea']); assert.equal(await text.locator('hr').count(), 1); assert.equal(await text.locator('ul>li').first().evaluate(e => getComputedStyle(e).display), 'list-item');
    assert.equal(await p.locator('.m3-kept>ol>li>div>p').textContent(), plain); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'sideways at ' + width); assert.deepEqual(errors, []); await ctx.close();
  }
  const kept = (await (await fetch(base + '/api/ideas/held?id=' + jar, {headers})).json()).held.map(h => h.words); assert.ok(kept.includes(marked) && kept.includes(plain), 'the kept words changed');
});
await check('on a phone and on a computer, light and dark: nothing runs sideways and every button has room for a thumb', async () => {
  for (const width of [390, 860, 1100]) for (const dark of [false, true]) for (const [hash, ready] of [['#/recordings', '.m3-job'], ['#/recordings/' + rec.id, '.m3-pass'], ['#/idea/' + pot, '.m3-card'], ['#/?idea=' + pot, '.i3-held']]) {
    const {p, ctx, errors} = await open(hash, ready, {width, dark}); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, hash + ' at ' + width);
    if (width < 500) {const small = await p.locator('.v3-moments button:visible,.v3-moments a.ar-quiet:visible,.v3-moments a.ar-secondary:visible').evaluateAll(all => all.map(b => [b.textContent.trim() || b.getAttribute('aria-label'), b.getBoundingClientRect().height]).filter(([, h]) => h < 43.5)); assert.deepEqual(small, []);} assert.deepEqual(errors, []); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
