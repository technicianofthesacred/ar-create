// Walks the living playbook's journeys in a real Chromium on the real in-process server, and takes the playbook's pictures.
// One journey so far, `ar-create:journey:conversation-to-article`: a recorded conversation becomes a finished article.
// Every name, word, photograph and sound is invented, and the transcription is a stand-in. The installed app is never opened.
//
//   AR_CREATE_PLAYWRIGHT=/path/to/playwright/index.mjs node tests/playbook-walk.browser.mjs [--out <folder>] [--only 1280|390]
//
// With --out it writes, for a computer (1280) and a phone (390), one <width>-<step>.png per step and walk.json: for each
// step the address and the marks, as parts of the picture (0 to 1), read from the page itself. Without --out it only walks.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {fillDemo} from '../scripts/demo-fill.mjs';
import {createServer} from '../runtime/server.mjs';
import {fakeTranscriber} from './helpers/fake-transcriber.mjs';
import {inventedPhoto} from './helpers/simmer-demo.mjs';
const {chromium} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const arg = name => {const i = process.argv.indexOf(name); return i < 0 ? '' : process.argv[i + 1];};
const out = arg('--out'), widths = arg('--only') ? [+arg('--only')] : [1280, 390]; if (out) fs.mkdirSync(out, {recursive: true});

const TITLE = 'Twenty days under straw', DISH = 'Waiting is the work.', MINE = 'I came to ask about tea and she told me about waiting.';
const SAID = [['s1', 'The straw goes on twenty days before we pick. Not nineteen.'], ['s2', 'And if the rain comes early?'], ['s1', 'Then we wait. You cannot hurry a leaf that is wet.'], ['s2', 'What do you do in those twenty days?'], ['s1', 'Nothing. I watch. My mother counted on her fingers and so do I.'], ['s2', 'Does it get harder to wait, or easier?'], ['s1', 'Easier. The first year I lifted the straw every morning. Now I only listen to it.']];

function wav(file, seconds) {
  const n = 8000 * seconds, b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  fs.writeFileSync(file, b); return file;
}

async function walk(browser, width) {
  const phone = width < 500, fixture = syntheticHome(), home = path.dirname(fixture.config), config = JSON.parse(fs.readFileSync(fixture.config, 'utf8'));
  const engine = fakeTranscriber(path.join(home, 'engine'), {seconds: 70, segments: SAID.map(([speaker, text], i) => ({start: i * 10, end: i * 10 + 7, speaker, text}))});
  const server = await createServer({dataDir: config.dataDir, publicDir: path.resolve(import.meta.dirname, '../public'), studyOriginalRoots: config.studyOriginalRoots, sharedArticles: true, researchEnabled: false, transcriptionRuntime: {python: engine.python}, packageView: {syntheticFixtures: true}});
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + server.address().port; await fillDemo(base);
  const ctx = await browser.newContext({viewport: {width, height: phone ? 844 : 800}, deviceScaleFactor: 2, hasTouch: phone, isMobile: phone, colorScheme: 'light', reducedMotion: 'reduce'}); await ctx.setExtraHTTPHeaders({'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'});
  const p = await ctx.newPage(), errors = [], steps = []; p.setDefaultTimeout(20000); p.on('pageerror', e => errors.push(e.message));
  const button = (name, inside = p) => inside.getByRole('button', {name, exact: true}), link = (name, inside = p) => inside.getByRole('link', {name, exact: true});
  const card = () => p.locator('[data-in-now]'), step = () => p.locator('.subj-step.zoomed'), quiet = async () => {await p.mouse.move(0, 0); await p.locator('.v2-msg').waitFor({state: 'detached', timeout: 15000});};
  /** One step of the playbook: the picture, and where the things to press are on it. */
  const show = async (id, marks) => {
    await quiet(); await p.waitForTimeout(350); const {width: w, height: h} = p.viewportSize(), found = [];
    for (const [n, target] of Object.entries(marks)) {
      const b = await target.first().boundingBox(); assert.ok(b, `${id}: mark ${n} is on the page`);
      assert.ok(b.y >= 0 && b.y + b.height <= h + 1, `${id}: mark ${n} is in the picture (${Math.round(b.y)} to ${Math.round(b.y + b.height)} of ${h})`);
      found.push({n: +n, x: b.x / w, y: b.y / h, w: b.width / w, h: b.height / h});
    }
    if (out) await p.screenshot({path: path.join(out, `${width}-${id}.png`)});
    steps.push({id, address: p.url().split('#')[1].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '<id>'), marks: found});
  };
  try {
    await p.goto(base + '/v3/index.html#/desk'); await p.locator('[data-home-groups]').waitFor({timeout: 30000});
    await show('start-subject', {1: p.locator('[data-home-new]'), 2: button('Choose files'), 3: button('Check the phone')});
    await p.locator('[data-home-new]').first().click(); await p.locator('dialog[open] [name=name]').fill(TITLE); await button('Create subject').click(); await p.waitForURL(/subject\//);

    await button('Add files').waitFor(); await show('add-material', {1: button('Add files'), 2: button('Record'), 3: button('Link or note')});
    const photo = path.join(home, 'The rows in April.png'); fs.writeFileSync(photo, inventedPhoto(1, 400, 500)); await p.setInputFiles('[data-in-files]', [wav(path.join(home, 'Morning with Mrs Oda.wav'), 70), photo]);

    const read = button('Read the transcript'); await read.waitFor({timeout: 60000}); await read.scrollIntoViewIfNeeded(); await p.evaluate(() => scrollBy(0, 90));
    await show('open-transcript', {1: p.getByText('Morning with Mrs Oda', {exact: true}), 2: read}); await read.click();

    const keep = p.locator('[data-tr=keep]'); let kept = 0;
    for (const i of [0, 2, 6]) {await keep.nth(i).click(); kept++; await p.waitForFunction(n => document.querySelector('[data-tr-say]').textContent.startsWith(n + ' line'), kept);}
    await keep.nth(0).evaluate(e => e.scrollIntoView({block: 'center', behavior: 'instant'}));
    await show('keep-lines', {1: keep.nth(0), 2: p.getByText('Speaker 1', {exact: true}), 3: button('Use this transcript')});
    await button('Use this transcript').click(); await p.locator('.subj-tr').waitFor({state: 'detached', timeout: 30000});

    await button('Name the dish', card()).click(); await step().waitFor(); await button('Write it').click(); const dish = p.locator('textarea:visible').first(); await dish.fill(DISH);
    await show('name-dish', {1: dish, 2: button('Keep it')}); await button('Keep it').click(); await step().waitFor({state: 'detached'});

    await button('Choose what it will be', card()).click(); const make = kind => p.locator(`[data-subj-make=${kind}]`); await make('article').first().waitFor();
    await show('choose-form', {1: make('article'), 2: make('carousel')}); await make('article').first().click(); await p.waitForURL(/write\//);

    const place = p.getByRole('button', {name: /^Place\b/}).and(p.locator(':not([data-wr=src])'));
    for (const i of [0, 1]) {
      if (phone) await (i ? button('Sources') : button('Place from the 3 lines you kept')).click();
      await place.nth(i).click(); await p.waitForFunction(() => /piece=/.test(location.hash), null, {timeout: 30000}); await p.waitForFunction(n => document.querySelectorAll('.wr-ed').length > n, i + 1);
    }
    await quiet(); const last = p.locator('.wr-ed').last(); await last.click(); await p.keyboard.press('End'); await p.keyboard.press('Enter');
    const saved = p.waitForResponse(r => /study-draft\/save/.test(r.url()) && r.ok(), {timeout: 30000}); await p.keyboard.type(MINE); await saved; await p.waitForTimeout(1500);
    await p.evaluate(() => document.activeElement?.blur());
    const mine = p.locator('.wr-ed', {hasText: MINE}); await mine.waitFor();
    await show('write-words', {1: phone ? button('Sources') : place.first(), 2: mine, 3: button('Ask')});

    await link('Read').or(button('Read')).first().click(); await p.waitForURL(/read\//); const check = link('Check it').or(button('Check it')); await check.waitFor();
    await show('read-through', {1: p.locator('main').getByText(MINE), 2: check, 3: link('Change the words').or(button('Change the words'))});
    await check.click(); await p.waitForURL(/check\//); await button('Check it now').click(); const answer = button('Answer the questions'); await answer.waitFor({timeout: 30000});
    const quotes = p.getByText(/Every quote is in your source, word for word/), asking = p.locator('[data-ck-asking]');
    // The piece quotes the grower, and nobody has asked them: his yes waits until he has answered for them.
    await asking.waitFor(); assert.ok(await answer.isDisabled(), 'the yes waits for the people he quotes'); await p.evaluate(() => scrollTo(0, 0));
    await show('ask-quoted', {1: asking.locator('.ck3-words').first(), 2: button('Add them to ask', asking), 3: button('No need to ask', asking)});
    await button('Add them to ask', asking).click(); await asking.getByLabel('Whose voice is this?').fill('Mrs Oda'); if (out) {await quiet(); await p.screenshot({path: path.join(out, `${width}-x-name.png`)});}
    await button('Add them to ask', asking).click(); await asking.waitFor({state: 'detached'});
    const go = link('Answer the questions'); await go.waitFor(); await p.evaluate(() => scrollTo(0, 0)); await show('check-piece', {1: quotes, 2: go});
    await go.click(); await step().waitFor();

    // She was asked and said yes: his to record, and until he does the piece stays on hold.
    const said = step().getByLabel('Their answer'), held = step().getByText('Mrs Oda has not given consent', {exact: false}); await held.waitFor(); await said.selectOption('yes'); await p.evaluate(() => document.activeElement?.blur());
    await show('their-answer', {1: said, 2: button('Save answer', step())});
    await button('Save answer', step()).click(); await held.waitFor({state: 'detached'});
    const yes = n => step().getByRole('button', {name: 'Yes', exact: true}).nth(n);
    for (const n of [0, 1]) {await yes(n).click(); await p.waitForFunction(k => document.querySelectorAll('.subj-step.zoomed [aria-pressed=true],.subj-step.zoomed [aria-checked=true]').length > k, n);}
    if (phone) await button('Yes, release this').evaluate(e => {let box = e.parentElement; while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement; (box || document.scrollingElement).scrollBy({top: Math.max(0, e.getBoundingClientRect().bottom + 90 - innerHeight), behavior: 'instant'});}); /* clear of the bar at the foot */ await show('give-yes', {1: yes(0), 2: yes(1), 3: button('Yes, release this')});
    await button('Yes, release this').click(); await step().getByText('Your yes is kept.', {exact: false}).waitFor(); await button('Say it is out', step()).click();

    const where = p.getByLabel('Where it went'); await where.fill('The spring newsletter');
    await show('say-out', {1: link('Save the finished page as a file'), 2: where, 3: button('It is out')});
    await button('It is out').click(); await p.getByText('Everything is done.').waitFor(); const doneInView = await p.getByText('Everything is done.').evaluate(e => {const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight;});
    assert.deepEqual(errors, [], 'no page error on the way');
    return {width, height: p.viewportSize().height, ok: true, steps, seen: {doneInView}};
  } catch (e) {if (out) await p.screenshot({path: path.join(out, `${width}-stopped.png`)}); return {width, ok: false, stoppedAfter: steps.at(-1)?.id || 'the start', error: String(e.message || e).slice(0, 500), steps};}
  finally {await ctx.close(); await new Promise(r => {server.close(r); server.closeAllConnections?.();}); fs.rmSync(home, {recursive: true, force: true});}
}

const browser = await chromium.launch(), walks = []; for (const width of widths) walks.push(await walk(browser, width)); await browser.close();
if (out) fs.writeFileSync(path.join(out, 'walk.json'), JSON.stringify({journey: 'ar-create:journey:conversation-to-article', at: new Date().toISOString(), walks}, null, 1));
for (const w of walks) console.log(w.ok ? `ok - ${w.width}: ${w.steps.length} steps, start to done ${JSON.stringify(w.seen)}` : `not ok - ${w.width}: stopped after ${w.stoppedAfter}\n  ${w.error}`);
process.exit(walks.every(w => w.ok) ? 0 : 1);
