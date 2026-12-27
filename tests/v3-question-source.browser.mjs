import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {buildDemoMagazine} from '../scripts/demo-magazine.mjs';
import {apply} from '../tools/magazine/register.mjs';
import {createServer} from '../runtime/server.mjs';
import {renderArticleSource} from '../runtime/services/article-source.mjs';

const preview = process.argv.includes('--preview');
const port = preview ? Number(process.env.PORT || 0) : 0;
assert.ok(Number.isInteger(port) && port >= 0 && port <= 65535 && port !== 8841, 'Use a disposable local port.');
const home = syntheticHome();
const quote = 'Ash is just the fire’s handwriting.';
const title = 'Keep Noor’s line about the ash?';
const linkedPath = 'Workflow/1-Source/SRC - Kiln Keeper (Firing Day).md';
const fixture = '---\ntype: SRC\nstory: Kiln Keeper\n---\n\n## Full Transcript\n\nThe bowls had cooled overnight.\n\nNoor: ' + quote + '\n\nShe turned the first bowl in her hand.\n';
const preparedSource=(locator,speaker='Noor')=>renderArticleSource({sources:[{
  id:'example-source',title:'Synthetic recorded interview',hash:'a'.repeat(64),grade:'word for word',
  originalReview:'synthetic',metadata:{},
  units:[{id:'earlier-unit',text:'Different words in the preceding source unit.',speaker:'Mira',locator:'00:30–00:40'},
    {id:'quoted-unit',text:quote,speaker,locator},
    {id:'following-unit',text:'The kiln cooled for the rest of the day.'}]
}]});
let server, browser;
try {
  const config = JSON.parse(fs.readFileSync(home.config, 'utf8'));
  const {vault, files} = buildDemoMagazine(home.dir);
  const source = path.join(vault, linkedPath);
  const ask = path.join(vault, 'Workflow/ASK - Kiln Keeper.md');
  const draft = path.join(vault, 'Workflow/3-Develop/DEV - Kiln Keeper (story).md');
  fs.writeFileSync(source, fixture);
  const draftBefore = fs.readFileSync(draft);
  const timestamp=process.argv.includes('--source-time')||process.argv.includes('--source-timestamp-formats');
  const questions = [
    ['Which title?', ''],
    [title, `read: ${linkedPath} | Read the firing day\nwho: Noor\n${timestamp?'at: 00:11\n':''}said: ${quote}\n`],
    ['Can this line be sourced?', `said: ${quote}\n`],
  ].map(([question, anchor]) => `## ${question}\n${anchor}answer:\n`).join('\n');
  fs.writeFileSync(ask, questions);
  fs.mkdirSync(config.dataDir, {recursive: true});
  const registration = await apply({mag: vault, files, data: config.dataDir, verification: path.join(home.dir, 'proof')});
  assert.equal(registration.applied, true);
  fs.writeFileSync(path.join(config.dataDir, 'magazine-vault.json'), JSON.stringify({vaultRoot: vault, filesRoot: files, writable: true, machine: 'question-source-fixture'}));
  server = await createServer({dataDir: config.dataDir, publicDir: path.resolve('public'), studyOriginalRoots: config.studyOriginalRoots,
    sharedArticles: true, researchEnabled: false, packageView: {syntheticFixtures: true}});
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const url = origin + '/v3/index.html#/write/mag-kiln-keeper?piece=mag-kiln-keeper%3Aarticle';
  if (preview) {
    console.log(url);
    await new Promise(resolve => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } else {
    await checkJourney(url, origin, source, ask, draft, questions, draftBefore);
  }
} finally {
  await browser?.close();
  if (server?.listening) await new Promise(resolve => {server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir, {recursive: true, force: true});
}

async function checkJourney(url, origin, source, ask, draft, questions, draftBefore) {
  const {chromium, devices} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
  browser = await chromium.launch({args: ['--mute-audio']});
  const shots = process.env.AR_CREATE_SHOTS;
  if (shots) fs.mkdirSync(shots, {recursive: true});
  for (const [name, profile] of [['desktop', {viewport: {width: 1280, height: 850}}], ['touch-phone', {...devices['iPhone 13'], defaultBrowserType: undefined}]]) {
    fs.writeFileSync(source, fixture);
    const context = await browser.newContext({...profile, extraHTTPHeaders: {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'}});
    await context.route('**/*', route => (route.request().url().startsWith(origin + '/') ? route.continue() : route.abort()).catch(()=>{}));
    const page = await context.newPage();
    const activate = locator => profile.hasTouch ? locator.tap() : locator.click();
    const panel = page.getByRole('region', {name: 'Article questions'});
    const sheet = page.getByRole('dialog', {name: 'Source passage'});
    const review = panel.getByRole('button', {name: title, exact: true});
    const back = sheet.getByRole('button', {name: 'Back to question'});
    const answer = panel.getByRole('textbox', {name: title});
    const showSource = panel.getByRole('button', {name: 'Show source passage'});
    const manuscript = page.locator('[data-wr-text]');
    await page.goto(url);
    const initialArticle = await manuscript.innerText();
    if(process.argv.includes('--source-prepared-display')){
      fs.writeFileSync(source,preparedSource('00:11'));
      await activate(panel.getByRole('button',{name:/Questions/}));
      await activate(review);
      await sheet.locator('mark').waitFor();
      const visible=await sheet.locator('[data-wr-source-result]').innerText();
      assert.equal(await sheet.locator('mark').textContent(),quote);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.match(visible,/ar-create\.source-unit|unitId/);
        console.log(name+': baseline displayed raw preparation receipts beside the exact quotation.');
      }else{
        assert.doesNotMatch(visible,/ar-create\.source-unit|unitId|example-source/);
        assert.match(visible,/The kiln cooled for the rest of the day\./);
        console.log(name+': the exact quotation opened with the surrounding transcript and no raw preparation fields.');
      }
      await activate(back);
      assert.equal(await review.getAttribute('aria-pressed'),'true');
      assert.equal(await manuscript.innerText(),initialArticle);
      assert.equal(fs.readFileSync(ask,'utf8'),questions);
      assert.deepEqual(fs.readFileSync(draft),draftBefore);
      await context.close();
      continue;
    }
    if(process.argv.includes('--source-timestamp-formats')){
      const formats=[
        ['prepared source',time=>preparedSource(time==='00:30'?'00:30–00:40':'00:05–00:16')],
        ['time before the name',time=>fixture.replace('Noor: ','['+time+'] Noor: ')],
        ['time after the name',time=>fixture.replace('Noor: ','Noor, '+time+': ')]
      ];
      fs.writeFileSync(source,formats[0][1]('00:30'));
      await activate(panel.getByRole('button',{name:/Questions/}));
      await activate(review);
      for(const [index,[format,text]] of formats.entries()){
        if(index){
          fs.writeFileSync(source,text('00:30'));
          await activate(showSource);
        }
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          await sheet.locator('mark').waitFor();
          assert.equal(await sheet.locator('mark').textContent(),quote);
          console.log(name+': baseline ignored the contradictory '+format+' timestamp.');
          await activate(back);
          continue;
        }
        await sheet.getByText('The recorded time no longer matches this passage.',{exact:true}).waitFor();
        assert.equal(await sheet.locator('mark').count(),0);
        await activate(back);
        fs.writeFileSync(source,text('00:11'));
        await activate(showSource);
        await sheet.locator('mark').waitFor();
        assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
        await activate(back);
      }
      if(!process.env.AR_CREATE_EXPECT_BASELINE){
        fs.writeFileSync(source,preparedSource(null,null));
        await activate(showSource);
        await sheet.locator('mark').waitFor();
        assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
        await activate(back);
        console.log(name+': prepared and existing timestamp formats refused contradicted passages and kept an unlabelled unit separate.');
      }
      assert.equal(await review.getAttribute('aria-pressed'),'true');
      assert.equal(await manuscript.innerText(),initialArticle);
      assert.equal(fs.readFileSync(ask,'utf8'),questions);
      assert.deepEqual(fs.readFileSync(draft),draftBefore);
      await context.close();
      continue;
    }
    if(process.argv.includes('--source-exact-word')){
      // A neighbouring letter makes the first textual occurrence part of a different word.
      fs.writeFileSync(source,fixture.replace('Noor: ','Noor: 𐐀'+quote+'\n\nThe real quotation follows.\n\nNoor: '));
      await activate(panel.getByRole('button',{name:/Questions/}));
      await activate(review);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await sheet.getByText('These words appear more than once. The question has no exact location.',{exact:true}).waitFor();
        assert.equal(await sheet.locator('mark').count(),0);
        console.log(name+': baseline counted text inside a longer word as a second exact passage.');
      }else{
        await sheet.locator('mark').waitFor();
        assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
        assert.match(await sheet.locator('mark').evaluate(el=>el.previousSibling?.textContent||''),/The real quotation follows\.\s+Noor: $/);
        console.log(name+': only the exact quotation opened when the same characters also appeared inside another word.');
      }
      await activate(back);
      assert.equal(await review.getAttribute('aria-pressed'),'true');
      assert.equal(await manuscript.innerText(),initialArticle);
      assert.equal(fs.readFileSync(ask,'utf8'),questions);
      assert.deepEqual(fs.readFileSync(draft),draftBefore);
      await context.close();
      continue;
    }
    if(process.argv.includes('--source-unavailable-advanced')){
      await activate(panel.getByRole('button',{name:/Questions/}));
      await activate(review);
      await sheet.locator('mark').waitFor();
      await activate(back);
      const words='An unsaved answer in the selected synthetic question.';
      await answer.fill(words);
      await answer.evaluate(el=>el.setSelectionRange(4,19,'backward'));
      await activate(page.getByRole('link',{name:'Advanced',exact:true}));
      await page.waitForURL('**/document-study/index.html**');
      const landed=await page.evaluate(()=>window.arVersionTwo.landing());
      assert.equal(landed?.ok,false);
      const unavailable=page.getByRole('dialog',{name:'Article unavailable'});
      await unavailable.waitFor();
      assert.equal(await page.locator('#app').evaluate(el=>el.inert),true);
      await activate(unavailable.getByRole('button',{name:'Back to Write',exact:true}));
      await page.waitForURL(url);
      await answer.waitFor();
      assert.equal(await answer.inputValue(),words);
      assert.deepEqual(await answer.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,19,'backward']);
      assert.equal(await review.getAttribute('aria-pressed'),'true');
      await activate(showSource);
      await sheet.locator('mark').waitFor();
      assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
      await activate(back);
      assert.equal(await manuscript.innerText(),initialArticle);
      assert.deepEqual(await fs.promises.readFile(ask,'utf8'),questions);
      assert.deepEqual(await fs.promises.readFile(draft),draftBefore);
      console.log(name+': unavailable Advanced ownership guarded the other editor and Back to Write kept the exact question and answer.');
      await context.close();
      continue;
    }
    if(process.argv.includes('--source-late-change')){
      const choose=control=>profile.hasTouch?control.tap():control.press('Enter');
      const sourceRead=address=>address.pathname==='/api/magazine/read'&&address.searchParams.get('path')===linkedPath;
      let received,release;
      const held=new Promise(resolve=>{received=resolve;});
      const gate=new Promise(resolve=>{release=resolve;});
      await page.route(sourceRead,async route=>{
        const response=await route.fetch();
        received(response.ok());
        await gate;
        await route.fulfill({response}).catch(()=>{});
      },{times:1});
      try{
        await choose(panel.getByRole('button',{name:/Questions/}));
        await choose(review);
        assert.equal(await held,true);
        fs.appendFileSync(source,'\nNoor: '+quote+'\n');
        release();
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          await sheet.locator('mark').waitFor();
          assert.equal(await sheet.locator('mark').textContent(),quote);
          console.log(name+': baseline highlighted an outdated quote after the current source gained a repeated occurrence.');
        }else{
          await sheet.getByText(/appear more than once/).waitFor();
          assert.equal(await sheet.locator('mark').count(),0);
          await choose(back);
          assert.equal(await review.getAttribute('aria-pressed'),'true');
          fs.writeFileSync(source,fixture);
          await choose(showSource);
          await sheet.locator('mark').waitFor();
          assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
          await choose(back);
          assert.equal(await manuscript.innerText(),initialArticle);
          assert.equal(await fs.promises.readFile(ask,'utf8'),questions);
          assert.deepEqual(await fs.promises.readFile(draft),draftBefore);
          console.log(name+': a newer repeated occurrence blocked the jump and retry opened only the exact unique passage.');
        }
      }finally{release();await context.close();}
      continue;
    }
    if(process.argv.some(arg=>arg.startsWith('--speaker-')||['--source-notes','--source-time','--source-word-boundary'].includes(arg))){
      const notes=process.argv.includes('--source-notes'),timestamp=process.argv.includes('--source-time');
      const boundary=process.argv.includes('--source-word-boundary');
      const choose=control=>profile.hasTouch?control.tap():control.press('Enter');
      await choose(panel.getByRole('button',{name:/Questions/}));
      const removed=fixture.replace('Noor: '+quote,'Noor: The ash had cooled by dawn.');
      const intervening=process.argv.includes('--speaker-intervening');
      const speaker=boundary?'Noor: 𐐀':timestamp?'**Noor [00:30–00:40]:** ':
        intervening?'**Mira:**\n\nEarlier that morning, we waited by the kiln.\n':
        process.argv.includes('--speaker-prev-line')?'**Mira:**\n\nEarlier that morning, ':
        process.argv.includes('--speaker-prefix')?'**Mira:** Before we left, ':'Mira: ';
      const revised=notes?removed.replace('## Full Transcript','## Working notes\n\n'+quote+'\n\n## Full Transcript'):removed+'\n'+speaker+quote+'\n';
      fs.writeFileSync(source,revised);
      await choose(review);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await sheet.locator('mark').waitFor();
        assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
        if(!notes&&!timestamp&&!boundary)assert.match(await sheet.innerText(),/Mira:/);
        console.log(name+(notes?': baseline jumped to copied wording in notes.':timestamp?': baseline jumped to wording in a conflicting time range.':boundary?': baseline matched a quotation inside another word.':': baseline jumped to the same words attributed to a different speaker.'));
      }else{
        const refusal=notes||boundary?'The recorded words have changed or are missing from this source.':
          timestamp?'The recorded time no longer matches this passage.':'The speaker label in this source differs from the question.';
        await sheet.getByText(refusal,{exact:true}).waitFor();
        assert.equal(await sheet.locator('mark').count(),0);
        if(profile.hasTouch)await choose(back);
        else await page.keyboard.press('Escape');
        await sheet.waitFor({state:'hidden'});
        if(!profile.hasTouch)assert.ok(await review.evaluate(button=>document.activeElement===button));
        fs.writeFileSync(source,notes?fixture.replace('## Full Transcript','## Working notes\n\nCopied: '+quote+'\n\n## Full Transcript'):
          timestamp?fixture.replace('Noor: ','**Noor [00:05–00:16]:** '):
          intervening?fixture.replace('Noor: ','**Mira:**\n\nEarlier in the room.\n\n### A separate passage\n\n'):fixture.replace('Noor: ', ''));
        await choose(showSource);
        await sheet.locator('mark').waitFor();
        assert.deepEqual(await sheet.locator('mark').allTextContents(),[quote]);
        await choose(back);
        assert.equal(await answer.inputValue(),'');
        assert.equal(await manuscript.innerText(),initialArticle);
        assert.equal(await fs.promises.readFile(ask,'utf8'),questions);
        assert.deepEqual(await fs.promises.readFile(draft),draftBefore);
        console.log(name+(notes?': only the matching transcript passage opened.':timestamp?': only the passage whose range contains the recorded time opened.':boundary?': the quotation only opened at a complete word boundary.':': a contradictory speaker label was refused and unlabelled unique wording still opened exactly.'));
      }
      await context.close();
      continue;
    }
    await activate(panel.getByRole('button', {name: /Questions/}));
    await activate(review);
    await sheet.locator('mark').waitFor();
    assert.deepEqual(await sheet.locator('mark').allTextContents(), [quote]);
    assert.match(await sheet.innerText(), /She turned the first bowl/);
    if (shots) {
      for (const theme of ['light', 'dark']) {
        await page.evaluate(value => document.documentElement.dataset.theme = value, theme);
        await page.screenshot({path: path.join(shots, `${name}-source-${theme}.png`)});
      }
      await page.evaluate(() => document.documentElement.dataset.theme = 'light');
    }
    await activate(back);
    await answer.fill('Keep the image, with these unsaved words.');
    await answer.evaluate(el => el.setSelectionRange(5, 14, 'backward'));
    await showSource.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => {
      const draft = document.querySelector('[data-wr-text]');
      const node = document.createTreeWalker(draft, NodeFilter.SHOW_TEXT).nextNode();
      window.getSelection().setBaseAndExtent(node, 4, node, 0);
      window.scrollBy(0, 90);
      return {scrollY, draftSelection: window.getSelection().toString()};
    });
    assert.ok(before.scrollY > 0 && before.draftSelection.length > 0);
    await activate(showSource);
    await sheet.locator('mark').waitFor();
    if (profile.hasTouch) await activate(back);
    else await page.keyboard.press('Escape');
    await sheet.waitFor({state: 'hidden'});
    const after = await page.evaluate(() => ({scrollY, draftSelection: window.getSelection().toString()}));
    assert.deepEqual(after, before, name + ': draft selection and page scroll return together');
    assert.equal(await answer.inputValue(), 'Keep the image, with these unsaved words.');
    assert.deepEqual(await answer.evaluate(input => [input.selectionStart, input.selectionEnd, input.selectionDirection]), [5, 14, 'backward']);
    assert.equal(await review.getAttribute('aria-pressed'), 'true');
    assert.equal(await manuscript.innerText(), initialArticle);
    if (shots) await page.screenshot({path: path.join(shots, `${name}-returned.png`)});

    for (const [contents, message] of [
      [fixture + '\nAnother telling: ' + quote, /appear more than once/],
      [fixture.replace(quote, 'The ash had cooled by dawn.'), /changed or are missing/],
      [null, /linked source is unavailable/],
    ]) {
      if (contents === null) fs.unlinkSync(source);
      else fs.writeFileSync(source, contents);
      await activate(showSource);
      await sheet.getByText(message).waitFor();
      assert.equal(await sheet.locator('mark').count(), 0);
      await activate(back);
    }
    await activate(panel.getByRole('button', {name: 'Can this line be sourced?'}));
    await sheet.getByText('This question has no exact passage link.').waitFor();
    assert.equal(await sheet.locator('mark').count(), 0);
    await activate(back);
    assert.equal(await fs.promises.readFile(ask, 'utf8'), questions);
    assert.deepEqual(await fs.promises.readFile(draft), draftBefore);
    console.log(`${name}: exact source, restored question/draft/selection/scroll, duplicate, changed, missing and unlinked refusals; ASK and draft bytes unchanged`);
    await context.close();
  }
}
