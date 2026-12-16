// A Carousel out the door, in a real Chromium on the real in-process server: choosing Carousel arranges the lines he kept,
// word for word; slides and photographs are dragged with a mouse or a finger and moved from the keys; the saved pictures are
// the slides he sees, numbered in order; the caption is his; and nothing leaves this computer. Invented files and words.
// Run: AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/v3-carousel.browser.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {renderFrame, frameDocument} from '../runtime/services/instagram-templates.mjs';
import {sharedLooks} from '../runtime/services/looks.mjs';
import * as L from '../public/lib/carousel-from-lines.js';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
import {inventedPhoto} from './helpers/simmer-demo.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const SAID = [['s1', 'The straw goes on twenty days before we pick. Not nineteen.'], ['s2', 'And if the rain comes early?'], ['s1', 'Then we wait.'], ['s2', 'Did your mother wait?'], ['s1', 'You cannot hurry a leaf that is wet.'], ['s2', 'Never?'], ['s1', 'Never once.']];
const fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8')), engine = fakeTranscriber(path.join(home, 'engine'), {segments: SAID.map(([speaker, text], i) => ({start: i * 10, end: i * 10 + 4, speaker, text}))}), opened = [];
const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}, materialHostActions: {openFolder: async f => {opened.push(f);}}});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port, headers = {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'}, away = new Set();
const browser = await chromium.launch(), results = []; let failed = 0;
async function check(name, fn) {try {await fn(); results.push('ok - ' + name);} catch (e) {failed++; results.push('not ok - ' + name + '\n  ' + String(e.stack || e).split('\n').slice(0, 12).join('\n  '));}}
const get = async route => (await fetch(base + route, {headers})).json();
const post = async (route, body) => {const r = await fetch(base + route, {method: 'POST', headers: {...headers, 'Content-Type': 'application/json'}, body: JSON.stringify(body)}), b = await r.json(); assert.ok(r.status < 300, route + ' ' + b.error); return b;};
function wav(name, seconds) {const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128), f = path.join(home, name); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); fs.writeFileSync(f, b); return f;}
async function page(hash, {width = 1280, actor = 'human:adrian', dark = false} = {}) {
  const ctx = await browser.newContext({viewport: {width, height: width < 500 ? 844 : 900}, hasTouch: width < 500, isMobile: width < 500, colorScheme: dark ? 'dark' : 'light', permissions: ['clipboard-read', 'clipboard-write']}); await ctx.setExtraHTTPHeaders({...headers, 'X-AR-Actor': actor});
  const p = await ctx.newPage(), errors = []; p.on('pageerror', e => errors.push(e.message)); p.on('request', r => {if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) away.add(r.url());}); await p.goto(`${base}/v3/index.html${actor === 'human:adrian' ? '' : '?reviewActor=' + actor}#${hash}`); return {p, ctx, errors};
}
/** A subject with one recording written out, `photos` photographs, the lines at `keep` kept, and its transcript in use. */
async function subject(title, {keep = [], photos = 0} = {}) {
  const id = 'carousel-' + randomUUID(); await post('/api/study-draft/create-collection', {parentStudyId: id, title, operationId: randomUUID()});
  const {p, ctx} = await page('/subject/' + id); await p.setInputFiles('[data-in-files]', wav(title + '.wav', 90));
  if (photos) {const files = Array.from({length: photos}, (_, i) => {const f = path.join(home, title + ' ' + (i + 1) + '.png'); fs.writeFileSync(f, inventedPhoto(i + 3, 400, 500)); return f;}); await p.setInputFiles('[data-in-files]', files); await p.waitForFunction(n => document.querySelectorAll('.subj-in-row .thumbs img').length === n, photos, {timeout: 30000});}
  await p.getByRole('button', {name: 'Read the transcript'}).click({timeout: 30000}); await p.waitForSelector('.subj-tr-row');
  for (const [n, i] of keep.entries()) {await p.locator('[data-tr=keep]').nth(i).click(); await p.waitForFunction(k => document.querySelector('[data-tr-say]').textContent.startsWith(k + ' line'), n + 1);}
  await p.getByRole('button', {name: 'Use this transcript'}).click(); await p.waitForSelector('.subj-tr', {state: 'detached', timeout: 30000}); await ctx.close(); return id;
}
const choose = async p => {await p.locator('[data-in=form]').first().click(); await p.locator('[data-subj-make=carousel]').click();};
const settled = p => p.waitForFunction(() => {const c = [...document.querySelectorAll('.car-slide')]; return c.length && c.every(x => x.dataset.key && x.dataset.drawn === x.dataset.key && x.querySelectorAll('iframe').length === 1);}, null, {timeout: 30000});
const plan = async id => get('/api/instagram/plan?id=' + id), words = async id => (await plan(id)).layouts.carousel.frames.map(f => f.words.map(w => w.text).join(' ')), photosOf = async id => (await plan(id)).layouts.carousel.frames.map(f => f.photos[0]?.photoId || null);
const shown = p => p.evaluate(() => [...document.querySelectorAll('.car-slide')].map(c => [...c.querySelector('iframe').contentDocument.querySelectorAll('[data-edit="text"]')].map(e => e.innerText.replace(/\s+/g, ' ').trim()).join(' ')));
const until = async (fn, want, ms = 15000) => {const end = Date.now() + ms; let now; do {now = await fn(); try {assert.deepEqual(now, want); return;} catch {await new Promise(r => setTimeout(r, 100));}} while (Date.now() < end); assert.deepEqual(now, want);};
const mid = async l => {await l.scrollIntoViewIfNeeded(); const b = await l.boundingBox(); return {x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width};};
const slide = (p, n) => p.locator('.car-hit').nth(n), photo = (p, n) => p.locator('.car-photo').nth(n);
async function drag(p, from, to, {side = 0} = {}) {const a = await mid(from), b = await mid(to); await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x + 12, a.y + 4); await p.mouse.move(b.x + side * b.w / 3, b.y, {steps: 6}); await p.mouse.up();}

const [A, B, C, D] = [SAID[0][1], SAID[2][1], SAID[4][1], SAID[6][1]]; let car, sub;
await check('with no line kept it says so and opens the transcript; nothing is made', async () => {
  const id = await subject('Nothing kept'), {p, ctx, errors} = await page('/subject/' + id); await choose(p); await p.getByText('No line is kept yet.').waitFor(); assert.equal((await get('/api/instagram/plans?subject=' + id)).plans.length, 0);
  await p.locator('[data-subj-toread]').click(); await p.waitForSelector('.subj-tr-row'); assert.deepEqual(errors, []); await ctx.close();
  const q = await page(`/subject/${id}?read=transcript`); await q.p.waitForSelector('.subj-tr-row', {timeout: 20000}); await q.ctx.close();
});
await check('choosing Carousel arranges his kept lines, word for word and in order, with a photograph each while there are some', async () => {
  sub = await subject('Straw', {keep: [0, 2, 4, 6], photos: 3}); const {p, ctx, errors} = await page('/subject/' + sub); await choose(p); await settled(p); car = /carousel\/([0-9a-f-]+)/.exec(p.url())[1];
  assert.deepEqual(await words(car), [A, B, C, D]); assert.deepEqual(await shown(p), [A, B, C, D], 'and that is what is drawn'); assert.equal((await photosOf(car)).filter(Boolean).length, 3); assert.equal(new Set(await photosOf(car)).size, 4, 'three photographs once each, and one slide of words');
  assert.equal(await p.locator('[data-car-cap]').inputValue(), '', 'the caption is left empty'); assert.equal(await p.locator('[data-car-sub]').innerText(), '4 slides, from 4 lines you kept.');
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.car button')].map(b => b.getAttribute('aria-label') || b.textContent).filter(t => /[←→↑↓]|^(Move|Left|Right|Up|Down)\b/.test(t))), [], 'no arrow or Move control');
  await p.goto(`${base}/v3/index.html#/subject/${sub}`); await p.locator('[data-step=posttext]').first().click(); await settled(p); assert.match(p.url(), new RegExp('carousel/' + car)); assert.deepEqual(errors, []); await ctx.close();
});
await check('a slide is dragged to its place, and moved with Alt and an arrow key; Undo puts each back', async () => {
  const {p, ctx, errors} = await page('/carousel/' + car); await settled(p);
  await drag(p, slide(p, 2), slide(p, 0), {side: -1}); await until(() => words(car), [C, A, B, D]); await settled(p); assert.deepEqual(await shown(p), [C, A, B, D]); assert.equal((await plan(car)).layouts.carousel.frames[0].role, 'cover');
  await slide(p, 0).focus(); await p.keyboard.press('Alt+ArrowRight'); await until(() => words(car), [A, C, B, D]); assert.match(await p.evaluate(() => document.activeElement.getAttribute('aria-label')), new RegExp('^Slide 2 of 4: ' + C), 'focus goes with the slide');
  await p.getByRole('button', {name: 'Undo'}).click(); await until(() => words(car), [C, A, B, D]); await p.getByRole('button', {name: 'Undo'}).click(); await until(() => words(car), [A, B, C, D]); await settled(p); assert.deepEqual(await shown(p), [A, B, C, D]); assert.equal(await p.getByRole('button', {name: 'Undo'}).isDisabled(), true); assert.deepEqual(errors, []); await ctx.close();
});
await check('a photograph is dragged onto a slide, or picked up and put there from the keys; his words on it do not change', async () => {
  const {p, ctx, errors} = await page('/carousel/' + car); await settled(p); const was = await photosOf(car), bare = was.indexOf(null); assert.equal((await plan(car)).layouts.carousel.frames[bare].templateId, L.WORDS_ONLY);
  await drag(p, photo(p, 0), slide(p, bare)); const want = was.map((x, i) => i === bare ? 'P1' : x); await until(() => photosOf(car), want); assert.deepEqual(await words(car), [A, B, C, D]); assert.ok(L.INNER.includes((await plan(car)).layouts.carousel.frames[bare].templateId)); await settled(p); assert.deepEqual(await shown(p), [A, B, C, D]);
  await photo(p, 1).focus(); await p.keyboard.press('Enter'); await p.getByText('Press a slide to put the photograph on it.').waitFor(); await slide(p, 0).focus(); await p.keyboard.press('Enter'); await until(() => photosOf(car), want.map((x, i) => i ? x : 'P2'));
  await slide(p, bare).click(); await p.getByRole('button', {name: 'Remove photograph'}).click(); await until(async () => (await photosOf(car))[bare], null); await p.getByRole('button', {name: 'Remove slide'}).click(); await until(async () => (await words(car)).length, 3);
  const off = [A, B, C, D][bare]; await p.locator('[data-car-left]').getByText(off).waitFor(); await p.getByRole('button', {name: 'Add as a slide: ' + off}).click(); await until(async () => (await words(car)).at(-1), off); assert.equal(await p.locator('[data-car-left]').isVisible(), false); assert.deepEqual(errors, []); await ctx.close();
});
await check('on a phone a held finger drags a slide and a photograph, and a swipe only scrolls', async () => {
  const {p, ctx, errors} = await page('/carousel/' + car, {width: 390}); await settled(p); const cdp = await ctx.newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: type === 'touchEnd' ? [] : [{x, y}]});
  const hold = async (from, to, wait = 420) => {const a = await mid(from), t = await to.boundingBox(), b = {x: t.x + t.width * .2, y: t.y + t.height / 2}; await touch('touchStart', a.x, a.y); await p.waitForTimeout(wait); for (let i = 1; i <= 6; i++) {await touch('touchMove', a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6); await p.waitForTimeout(20);} await touch('touchEnd');};
  const now = await words(car); await hold(slide(p, 1), slide(p, 0)); await until(() => words(car), [now[1], now[0], ...now.slice(2)]); await settled(p);
  const pics = await photosOf(car), other = ['P1', 'P2', 'P3'].findIndex(x => x !== pics[1]); await hold(photo(p, other), slide(p, 1)); await until(async () => (await photosOf(car))[1], 'P' + (other + 1)); await settled(p);
  const kept = await words(car), a = await mid(slide(p, 1)); await touch('touchStart', a.x, a.y); for (let i = 1; i <= 8; i++) {await touch('touchMove', a.x, a.y - i * 25); await p.waitForTimeout(16);} await touch('touchEnd'); await p.waitForTimeout(500); assert.deepEqual(await words(car), kept, 'a swipe moves nothing');
  const bad = await p.evaluate(() => ({side: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll('.car button, .car-acts a')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 44).map(b => b.textContent)})); assert.deepEqual(bad, {side: false, small: []}); assert.deepEqual(errors, []); await ctx.close();
});
await check('what he types for the caption is saved and copied as typed, and is not lost when he leaves at once', async () => {
  const {p, ctx, errors} = await page('/carousel/' + car); await settled(p); const cap = p.locator('[data-car-cap]'), text = 'She called it “the long wait”.\n\nSo do I.'; await cap.fill(text); await p.getByText('Saved.', {exact: true}).waitFor(); assert.equal((await plan(car)).layouts.carousel.caption.text, text);
  await p.getByRole('button', {name: 'Copy'}).click(); await p.getByText('Copied.').waitFor(); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), text);
  await cap.press('End'); await cap.pressSequentially(' Always.'); await p.reload(); await settled(p); assert.equal(await cap.inputValue(), text + ' Always.'); await until(async () => (await plan(car)).layouts.carousel.caption.text, text + ' Always.'); assert.deepEqual(errors, []); await ctx.close();
});
await check('Save the pictures saves what is on the screen, numbered in order, shows where, and opens the folder; a change afterwards is said', async () => {
  const {p, ctx, errors} = await page('/carousel/' + car); await settled(p); await p.getByRole('button', {name: 'Save the pictures'}).click(); await p.getByText('4 pictures saved, 01.png to 04.png.').waitFor({timeout: 120000});
  const folder = await p.locator('.car-path').innerText(); assert.deepEqual(fs.readdirSync(folder).sort(), ['01.png', '02.png', '03.png', '04.png']);
  // How far apart two pictures are, drawn at the same size, inside the page's own rounded edge: 0 is the same, 255 is black against white.
  const apart = (shot, file) => p.evaluate(async ([a, b]) => {
    const one = async d => {const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); return i;}, [x, y] = [await one(a), await one(b)], w = x.width, h = x.height;
    const pixels = i => {const c = new OffscreenCanvas(w, h).getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(i, 0, 0, w, h); return c.getImageData(6, 6, w - 12, h - 12).data;}, m = pixels(x), n = pixels(y); let sum = 0; for (let i = 0; i < m.length; i++) sum += Math.abs(m[i] - n[i]); return sum / m.length;
  }, [shot.toString('base64'), fs.readFileSync(path.join(folder, file)).toString('base64')]);
  for (let i = 0; i < 4; i++) {
    await slide(p, i).scrollIntoViewIfNeeded(); const shot = await p.locator('.car-view').nth(i).screenshot(), name = n => '0' + (n + 1) + '.png', own = await apart(shot, name(i)); assert.ok(own < 4, `slide ${i + 1} differs from its picture by ${own}`);
    for (let k = 0; k < 4; k++) if (k !== i) {const far = await apart(shot, name(k)); assert.ok(far > own * 1.5, `slide ${i + 1} is picture ${i + 1} (${own}), not ${k + 1} (${far})`);}
  }
  await p.getByRole('button', {name: 'Open the folder'}).click(); await until(async () => opened, [folder]); await slide(p, 0).focus(); await p.keyboard.press('Alt+ArrowRight'); await p.getByText('The slides changed after these were saved.').waitFor(); assert.equal(fs.readdirSync(folder).length, 4); assert.deepEqual(errors, []); await ctx.close();
});
await check('one filled button, nothing sideways, light and dark; an assistant sees the slides and has nothing to press', async () => {
  for (const dark of [false, true]) {
    const {p, ctx} = await page('/carousel/' + car, {dark}); await settled(p);
    const r = await p.evaluate(() => {const ink = getComputedStyle(document.querySelector('[data-car=save]')).backgroundColor; return {filled: [...document.querySelectorAll('.car :is(button,a)')].filter(b => b.getClientRects().length && getComputedStyle(b).backgroundColor === ink).map(b => b.textContent), side: document.documentElement.scrollWidth > innerWidth};}); assert.deepEqual(r, {filled: ['Save the pictures'], side: false}); await ctx.close();
  }
  const {p, ctx} = await page('/carousel/' + car, {actor: 'agent:codex'}); await settled(p); assert.equal(await p.locator('[data-car=save],[data-car=undo],[data-car=open]').count(), 0); const was = await words(car); await drag(p, slide(p, 2), slide(p, 0), {side: -1}); await p.waitForTimeout(400); assert.deepEqual(await words(car), was); await ctx.close();
});
await check('the old address of the slides leads here, and Back does not come round again', async () => {
  const {p, ctx} = await page('/'); await p.goto(`${base}/v3/index.html#/subject/${sub}`); await p.waitForSelector('[data-in-title]'); await p.evaluate(h => {location.hash = h;}, `#/subject/${sub}?form=ig:${car}&step=slides`); await settled(p);
  await p.goBack(); await p.waitForSelector('[data-in-title]'); await p.waitForTimeout(800); assert.match(p.url(), new RegExp('#/subject/' + sub)); await ctx.close();
});
await check('Layouts and look opens the studio on these slides, with no arrow buttons and nothing that does not work, and Version two opens them there', async () => {
  for (const width of [1280, 390]) {
    const {p, ctx} = await page('/carousel/' + car, {width}); await settled(p); const two = p.getByRole('link', {name: 'Version two'}); if (width > 500) assert.ok((await two.getAttribute('href')).endsWith('#/slides/' + car));
    await p.getByRole('link', {name: 'Layouts and look'}).click(); await p.waitForSelector('.sl-thumb'); assert.match(p.url(), new RegExp('#/slides/' + car));
    assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.sl-mv,.v2-move,[data-sl=speak],[data-sl=fav],[data-sl=addslide],[data-sl=make]')].filter(x => x.getClientRects().length).map(x => x.dataset.sl || x.className.split(' ').pop())), []); await ctx.close();
  }
});
await check('a full slide fits: every layout the arrangement uses, in every look, with nothing cut off', async () => {
  const looks = sharedLooks({dataDir: config.dataDir}), ids = (await looks.list()).looks.map(l => l.id), {p, ctx} = await page('/'), bad = [], blank = 'data:image/png;base64,' + inventedPhoto(1, 100, 125).toString('base64'); let html = '';
  await p.route('**/fit.html*', r => r.fulfill({contentType: 'text/html', body: html})); await p.setViewportSize({width: 1080, height: 1350});
  const full = ['The straw goes on twenty days before we pick, not nineteen, and my mother counted on her fingers and so do I, and then we wait because you cannot hurry a leaf that is wet, whatever the buyer says.', 'The straw goes on twenty days before the first day of picking, not nineteen.\n\nMy mother counted on all her fingers, and so do I.\n\nYou cannot hurry a leaf that is still wet from the night before.']; assert.ok(full.every(t => t.length <= L.ROOM && t.length > L.ROOM - 12), full.map(t => t.length).join());
  for (const look of ids) for (const id of [L.WORDS_ONLY, L.COVER, ...L.INNER]) for (const text of full) {
    html = frameDocument('carousel', renderFrame(id, {role: 'inner', text, label: '', credit: 'Mrs. Oda', photos: [{src: blank, x: 50, y: 50}]}, {index: 1, total: 6, start: 0, format: 'carousel'}, looks.roles(look), {}), 'x'); await p.goto(base + '/fit.html?' + randomUUID()); await p.evaluate(() => document.fonts.ready);
    const room = await p.evaluate(() => Math.min(...[...document.querySelectorAll('[data-edit="text"],[data-edit="credit"]')].map(e => {
      const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); let b = {t: 0, l: 0, r: 1080, b: 1350};
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflow !== 'visible') {const q = a.getBoundingClientRect(); b = {t: Math.max(b.t, q.top), l: Math.max(b.l, q.left), r: Math.min(b.r, q.right), b: Math.min(b.b, q.bottom)};}
      return Math.min(r.top - b.t, b.b - r.bottom, r.left - b.l, b.r - r.right);
    }))); if (!(room >= 20)) bad.push([look, id, room]);
  }
  assert.ok(ids.length >= 3); assert.deepEqual(bad, []); await ctx.close();
});
await check('nothing was asked of any other computer', async () => {assert.deepEqual([...away], []);});
console.log(results.join('\n')); console.log(`${results.length - failed} of ${results.length} passed`);
await browser.close(); server.close(); server.closeAllConnections(); fs.rmSync(home, {recursive: true, force: true}); process.exit(failed ? 1 : 0);
