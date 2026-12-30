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
await check('long texts are read one at a time beside their list, or under a bar that switches them on a phone; marks and file notes stay out of the way, and the kept words are untouched', async () => {
  const jar = (await post('/api/ideas/add', {words: 'The jar', stream: 'Tea'})).id, plain = 'Buy 2 * 3 jars, not_these_ones\n- the tall one | the wide one', long = n => (`Invented words about the ${n} and its long fire. `.repeat(16)).trim();
  const marked = ['# The kiln', '', '**Place:** A hill <b>far</b> away', '', '---', '', '## What she said', '', '- It holds **heat**', '- See [[Notes/Clay|the clay]] and [[Ash]]', '', '| Day | Tea |', '|---|---|', '| One | **Dark** tea, kept for a very long while in the cold room behind the kiln |', '', '### Later', '', long('kiln'), '', long('ash'), '', long('door'), '', '**The end:** all of it.'].join('\n');
  const talk = ['# The potter: clay and fire', '', '**Date:** 3 May 2024', '**Interviewer:** Adrian', '**Potter:** Invented', '', '## Notes', '', 'File note only.', '', '## Full Transcript', '', '**Part 1: The first fire**', '', ...Array.from({length: 6}, (_, i) => ['**Adrian:**', `Question ${i}? ${long('question')}`, '', '**Potter:**', `Answer ${i}. ${long('answer')}`, '']).flat(), '## Navigation', '', 'Last file note.'].join('\n');
  await post('/api/ideas/put', {id: jar, words: plain}); await post('/api/ideas/put', {id: jar, words: marked}); await post('/api/ideas/put', {id: jar, words: talk});
  for (const width of [1100, 390]) {
    const {p, ctx, errors} = await open('#/idea/' + jar, '.m3-sheet', {width}), words = p.locator('[data-m3-words]'), pick = async like => {if (width < 500) await p.locator('[data-m3-switch]').click(); await p.locator(width < 500 ? '.v2-sheet [data-m3-read]' : 'nav.m3-texts [data-m3-read]').filter({hasText: like}).click(); await p.locator('.m3-sheet h2').filter({hasText: like}).waitFor({state: 'attached'});};
    assert.equal(await p.locator('nav.m3-texts').isVisible(), width > 500); assert.equal(await p.locator('[data-m3-switch]').isVisible(), width < 500);
    const names = await p.locator('nav.m3-texts [data-m3-read] span').allTextContents(), [first, second] = [names.find(n => /kiln/.test(n)), names.find(n => !/kiln/.test(n))]; assert.equal(names.length, 2, JSON.stringify(names));
    if (await p.locator('.m3-sheet h2').textContent() !== first) await pick(first);
    assert.doesNotMatch(await words.innerText(), /all of it\.$/); await p.locator('.m3-sheet [data-m3-full]').click(); const all = await words.innerText();
    assert.doesNotMatch(all, /\*\*|^#|\[\[|\]\]|---|^\|/m); assert.match(all, /all of it\.$/); assert.match(all, /A hill <b>far<\/b> away/); assert.match(all, /See the clay and Ash/); assert.deepEqual(await words.locator('th').allTextContents(), ['Day', 'Tea']);
    await p.evaluate(() => scrollTo(0, document.querySelector('.m3-sheet').offsetTop + 900)); await p.waitForTimeout(100); const y = await p.evaluate(() => scrollY); await pick(second);
    assert.ok(await p.evaluate(() => scrollY) < y, 'another text opens at its start'); assert.deepEqual(await p.locator('.m3-turn>b').evaluateAll(all => all.slice(0, 2).map(b => b.textContent)), ['Adrian', 'Potter']); assert.equal(await words.locator('h3').first().textContent(), 'The first fire'); assert.doesNotMatch(await words.innerText(), /file note/i);
    await p.locator('.m3-aboutit summary').click(); const about = await p.locator('.m3-aboutit').innerText(); assert.match(about, /File note only/); assert.match(about, /Last file note/); await pick(first); assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 3, 'back where he was');
    assert.equal(await p.locator('.m3-kept>ol>li>div>p').textContent(), plain); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'sideways at ' + width); assert.deepEqual(errors, []); await ctx.close();
  }
  const kept = (await (await fetch(base + '/api/ideas/held?id=' + jar, {headers})).json()).held.map(h => h.words); assert.ok([marked, plain, talk].every(w => kept.includes(w)), 'the kept words changed');
});
await check('an idea shows what it goes with and why, to keep or take away; its series are links; pressing its name changes it', async () => {
  const board = async () => (await fetch(base + '/api/ideas', {headers})).json(), add = async words => (await post('/api/ideas/add', {words, stream: 'Tea'})).id, kiln = await add('The kiln'), ash = await add('Ash'), lid = await add('The lid');
  const save = async (id, fields) => {const i = (await board()).ideas.find(x => x.id === id); await post('/api/research-topics/save', {id, expectedRevision: i.revision, expectedHash: i.hash, ...fields});};
  await save(kiln, {series: {name: 'Fire', part: 1}}); await save(ash, {series: {name: 'Fire', part: 2}}); await post('/api/ideas/link', {a: kiln, b: pot, note: 'Kept: the wall holds the heat'});
  const r = await fetch(base + '/api/ideas/link', {method: 'POST', headers: {...headers, 'X-AR-Actor': 'agent:claude-code', 'Content-Type': 'application/json'}, body: JSON.stringify({operationId: randomUUID(), a: kiln, b: lid, note: 'Challenges: a loose lid breathes'})}); assert.ok(r.ok, await r.text());
  const line = async other => (await board()).links.find(l => [l.a, l.b].includes(kiln) && [l.a, l.b].includes(other)), {p, ctx, errors} = await open('#/idea/' + kiln, '.m3-goes li'), row = name => p.locator('.m3-goes li').filter({hasText: name});
  assert.equal(await p.locator('.m3-facts').textContent(), 'Fire: 1 The kiln, 2 Ash'); assert.equal(await row('The lid').locator('small').textContent(), 'A loose lid breathes'); assert.equal(await row('The pot').locator('[data-m3-keep]').count(), 0, 'only a suggestion waits for Keep');
  await row('The lid').locator('[data-m3-keep]').click(); await until(async () => (await line(lid)).status === 'kept', 'kept'); assert.equal((await line(lid)).note, 'Challenges: a loose lid breathes'); await row('The lid').getByRole('button', {name: 'Take away'}).click(); await until(async () => !await line(lid), 'taken away');
  await p.getByRole('button', {name: 'Undo'}).last().click(); await until(async () => (await line(lid))?.note === 'Challenges: a loose lid breathes', 'back, with why');
  const title = p.locator('[data-m3-name]'), field = p.locator('.m3-naming'), name = async () => (await board()).ideas.find(i => i.id === kiln).name; await title.click(); await field.fill('Not this'); await p.keyboard.press('Escape'); assert.equal(await title.textContent(), 'The kiln'); assert.equal(await name(), 'The kiln');
  await title.click(); await field.fill('  '); await p.keyboard.press('Enter'); assert.equal(await title.textContent(), 'The kiln', 'never left without a name');
  await title.click(); await field.fill('What the fire'); await post('/api/ideas/link', {a: kiln, b: pot, note: 'Something changed meanwhile'}); await p.waitForTimeout(700); assert.equal(await field.inputValue(), 'What the fire', 'never drawn over'); await field.fill('What the fire leaves'); await p.locator('.m3-goes h2').click(); await until(async () => await name() === 'What the fire leaves', 'saved on leaving'); await title.waitFor(); assert.equal(await title.textContent(), 'What the fire leaves');
  await p.locator('.m3-facts a').click(); await p.locator('.m3-top h1').filter({hasText: 'Ash'}).waitFor(); assert.equal(await p.locator('.m3-goes').isVisible(), false); assert.deepEqual(errors, []); await ctx.close();
  for (const width of [390, 860, 1100]) {const {p, ctx} = await open('#/idea/' + kiln, '.m3-goes li', {width}); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'sideways at ' + width);
    if (width < 500) assert.deepEqual(await p.locator('.v3-moments button:visible').evaluateAll(all => all.map(b => [b.textContent.trim(), b.getBoundingClientRect().height]).filter(([, h]) => h < 43.5)), []); await ctx.close();}
});
await check('on a phone and on a computer, light and dark: nothing runs sideways and every button has room for a thumb', async () => {
  for (const width of [390, 860, 1100]) for (const dark of [false, true]) for (const [hash, ready] of [['#/recordings', '.m3-job'], ['#/recordings/' + rec.id, '.m3-pass'], ['#/idea/' + pot, '.m3-card'], ['#/?idea=' + pot, '.i3-held']]) {
    const {p, ctx, errors} = await open(hash, ready, {width, dark}); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, hash + ' at ' + width);
    if (width < 500) {const small = await p.locator('.v3-moments button:visible,.v3-moments a.ar-quiet:visible,.v3-moments a.ar-secondary:visible').evaluateAll(all => all.map(b => [b.textContent.trim() || b.getAttribute('aria-label'), b.getBoundingClientRect().height]).filter(([, h]) => h < 43.5)); assert.deepEqual(small, []);} assert.deepEqual(errors, []); await ctx.close();
  }
});
await browser.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`); process.exit(failed ? 1 : 0);
