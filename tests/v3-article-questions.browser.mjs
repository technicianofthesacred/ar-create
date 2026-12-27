import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {buildDemoMagazine} from '../scripts/demo-magazine.mjs';
import {apply} from '../tools/magazine/register.mjs';
import {createServer} from '../runtime/server.mjs';

const {chromium,devices} = await import(process.env.AR_CREATE_PLAYWRIGHT || 'playwright');
const home = syntheticHome();
let server, browser;
try {
  const config = JSON.parse(fs.readFileSync(home.config, 'utf8'));
  const {vault, files} = buildDemoMagazine(home.dir), data = config.dataDir;
  const ask = path.join(vault, 'Workflow/ASK - Kiln Keeper.md');
  const draft = path.join(vault, 'Workflow/3-Develop/DEV - Kiln Keeper (story).md');
  const before = fs.readFileSync(draft, 'utf8');
  fs.writeFileSync(ask, '# Kiln Keeper\n\n## Which title?\nChoose the title for this invented story.\n- [ ] A Bowl at Dawn\n- [ ] The Kiln Keeper — a long evening beside the fire\n- other: A title of my own\nanswer:\n\n## Read the draft. Good, or what should change?\nTell me anything that reads wrong.\nanswer:\n\n## What do you remember from sitting with the maker?\nA sentence or two, or leave it blank.\nanswer:\n\n## When was the visit?\nOne note is undated.\nanswer:\n\n## How should the maker be introduced?\nanswer:\n');
  if(process.argv.some(arg=>arg.startsWith('--late-answer-with-source'))){
    const content=fs.readFileSync(ask,'utf8');
    fs.writeFileSync(ask,content.replace('## How should the maker be introduced?\n',
      "## How should the maker be introduced?\nread: Workflow/1-Source/SRC - Kiln Keeper (Firing Day).md\nwho: Noor\nsaid: Ash is just the fire's handwriting, and you learn to read it slowly.\n"));
  }
  fs.mkdirSync(data, {recursive: true});
  const registration = await apply({mag: vault, files, data, verification: path.join(home.dir, 'question-proof')});
  assert.equal(registration.applied, true);
  fs.writeFileSync(path.join(data, "magazine-vault.json"), JSON.stringify({vaultRoot: vault, filesRoot: files, writable: true, machine: "question-fixture"}));
  server = await createServer({dataDir: data, publicDir: path.resolve('public'), studyOriginalRoots: config.studyOriginalRoots,
    sharedArticles: true, researchEnabled: false, packageView: {syntheticFixtures: true}});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({args: ['--mute-audio']});
  const quickOpen=process.argv.some(arg=>arg.startsWith('--quick-open'));
  const touch=process.argv.some(arg=>arg==='--answer-return-touch'||arg==='--answer-reload-touch'||arg==='--answer-two-touch'||arg==='--quick-open-touch'||arg==='--late-answer-lost-touch'||arg==='--late-answer-with-source-touch');
  const screen=touch?devices['iPhone 13']:{viewport:{width:1280,height:850}};
  const context = await browser.newContext({...screen, extraHTTPHeaders: {'X-AR-Actor': 'human:adrian', 'X-AR-Client': 'ui'}});
  await context.route('**/*', route => (route.request().url().startsWith(base + '/') ? route.continue() : route.abort()).catch(()=>{}));
  const page = await context.newPage();
  const write = id => `${base}/v3/index.html#/write/${id}?piece=${encodeURIComponent(id + ':article')}`;
  const panel = page.getByRole('region', {name: 'Article questions'});
  const initialURL=write('mag-kiln-keeper');
  if(quickOpen){
    await checkQuickOpen({page,context,panel,url:initialURL,touch,ask,draft,before});
  }else{
    await page.goto(initialURL);
    await panel.waitFor();
    assert.equal(await panel.locator('h3').count(), 5);
    if (process.argv.some(arg=>arg.startsWith('--answer-return'))) await checkAnswerReturn(page,panel,ask,draft,before,touch);
    else if (process.argv.some(arg=>arg.startsWith('--answer-reload'))) await checkAnswerReload(page,panel,ask,draft,before,touch);
    else if (process.argv.some(arg=>arg.startsWith('--late-answer-with-source'))) await checkAnswerReplyWithSource(page,panel,ask,draft,before,touch);
    else if (process.argv.includes('--late-answer-uncommitted')) await checkUncommittedAnswer(page,panel,ask,draft,before);
    else if (process.argv.some(arg=>arg.startsWith('--late-answer'))) await checkLateAnswer(page,panel,ask,draft,before,context,touch);
    else if (process.argv.some(arg=>arg==='--answer-duplicate'||arg==='--answer-legacy-tabless'||arg==='--answer-foreign-name'||arg==='--answer-reset-name')) await checkCopiedAnswer(page,panel,ask,draft,before,context);
    else if (process.argv.some(arg=>arg.startsWith('--answer-two'))) await checkTwoAnswers(page,panel,ask,draft,before,touch);
    else if (process.argv.includes('--reordered')) await checkReordered(page, panel, ask, draft, before);
    else await checkQuestions({page,panel,ask,draft,before,write,context,base});
  }
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => {server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir, {recursive: true, force: true});
}

async function checkQuickOpen({page,context,panel,url,touch,ask,draft,before}){
  const asks=fs.readFileSync(ask,'utf8');
  const teaRecordId='6a303983-2b45-47c3-b5ec-098cab4bf63c';
  const teaUrl='https://www.teajia.com/admin/compass?tab=library&entry='+teaRecordId;
  const subject='mag-kiln-keeper';
  const matchesStanding=requested=>requested.pathname==='/api/subject/standing'&&requested.searchParams.get('parentStudyId')===subject;
  let reads=0,finished=false;
  const release=Promise.withResolvers();
  const act=locator=>touch?locator.tap():locator.click();
  page.on('request',request=>{
    const requested=new URL(request.url());
    if(requested.pathname==='/api/magazine/working-draft/read'&&requested.searchParams.get('storyId')===subject)reads++;
  });
  await page.route(matchesStanding,async route=>{
    const response=await route.fetch({maxRedirects:0});
    const standing=await response.json();
    await release.promise;
    await route.fulfill({response,json:{...standing,teaRecordId}}).catch(()=>{});
    finished=true;
  });
  await context.route(teaUrl,route=>route.fulfill({contentType:'text/html',body:'<h1>Invented tea record fixture</h1>'}));
  try{
    await Promise.all([page.waitForRequest(request=>matchesStanding(new URL(request.url()))),page.goto(url)]);
    const draftBody=page.locator('[data-wr-text]');
    const tea=page.getByRole('link',{name:'Open tea record',exact:true});
    await draftBody.getByText('I reached the kiln before the heat did, and the keeper was already sitting beside it.',{exact:true}).waitFor({timeout:5000});
    const oldBody=await draftBody.elementHandle();
    assert.equal(finished,false);
    assert.equal(await tea.count(),0);
    assert.equal(reads,1);
    await act(panel.getByRole('button',{name:/^Questions/}));
    const prompt='When was the visit?';
    await act(panel.getByRole('button',{name:prompt,exact:true}));
    const answer=panel.getByRole('textbox',{name:prompt,exact:true});
    const words='An invented date still being checked.';
    await answer.fill(words);
    await answer.evaluate(el=>el.setSelectionRange(3,14,'backward'));
    release.resolve();
    await tea.waitFor();
    assert.equal(await tea.count(),1);
    assert.equal(await tea.getAttribute('href'),teaUrl);
    assert.equal(await tea.getAttribute('target'),'_blank');
    assert.equal(await tea.getAttribute('rel'),'noopener noreferrer');
    assert.equal(await draftBody.evaluate((el,previous)=>el===previous,oldBody),true);
    assert.equal(await answer.inputValue(),words);
    const position=el=>[el.selectionStart,el.selectionEnd,el.selectionDirection];
    assert.deepEqual(await answer.evaluate(position),[3,14,'backward']);
    assert.equal(await answer.evaluate(el=>el===document.activeElement),true);
    const [popup]=await Promise.all([context.waitForEvent('page'),act(tea)]);
    await popup.getByRole('heading',{name:'Invented tea record fixture'}).waitFor();
    assert.equal(popup.url(),teaUrl);
    assert.equal(await popup.evaluate(()=>window.opener),null);
    await popup.close();
    assert.equal(page.url(),url);
    assert.equal(await answer.inputValue(),words);
    assert.deepEqual(await answer.evaluate(position),[3,14,'backward']);
    assert.equal(reads,1,'late subject details and record activation do not reread the draft');
    assert.equal(fs.readFileSync(ask,'utf8'),asks);
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    console.log((touch?'Touch':'Desktop')+' Magazine draft and questions opened while subject details were held. A single tea link opened the intercepted synthetic record and kept the answer and selection.');
  }finally{release.resolve();}
}

async function checkQuestions({page,panel,ask,draft,before,write,context,base}){
  const shots = process.env.AR_CREATE_SHOTS;
  async function screenshots(state){
    if(!shots)return;
    fs.mkdirSync(shots,{recursive:true});
    for(const [name,width,height] of [['desktop',1280,850],['panel',670,916],['phone',390,844],['small-phone',320,844]]){
      await page.setViewportSize({width,height});
      for(const theme of ['light','dark']){
        await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.screenshot({path:path.join(shots,`questions-${state}-${name}-${theme}.png`)});
      }
    }
    await page.setViewportSize({width:390,height:844});
  }
  await screenshots('closed');
  assert.equal(await panel.locator('form:visible').count(), 0, 'Questions start closed');
  const toggle = panel.getByRole('button', {name: /Questions/});
  assert.match(await toggle.innerText(), /5 open/);
  await toggle.click();
  assert.equal(await panel.locator('form:visible').count(), 1);
  const barBounds=await toggle.boundingBox();
  assert.ok(barBounds.height<=55, 'Closed bar stays compact');
  await screenshots('open');
  await panel.getByRole('button', {name: 'Which title?', exact:true}).click();
  await panel.getByRole('button', {name:'A Bowl at Dawn', exact:true}).click();
  assert.equal(await panel.locator('form:visible input[name=choice]').inputValue(), 'A Bowl at Dawn');
  const ownTitle = panel.getByRole('textbox', {name:'Which title?',exact:true});
  await ownTitle.fill('A title still being considered');
  await panel.getByRole('button', {name:'When was the visit?',exact:true}).click();
  await toggle.click();
  await toggle.click();
  await panel.getByRole('button', {name:'Which title?',exact:true}).click();
  assert.equal(await ownTitle.inputValue(),'A title still being considered');
  fs.appendFileSync(ask,'\n');
  const staleResponse=page.waitForResponse(response=>response.url().includes('/api/magazine/ask/answer'));
  await panel.locator('form:visible').getByRole('button',{name:'Save answer',exact:true}).click();
  assert.equal((await staleResponse).status(),409);
  const refreshed=page.waitForResponse(response=>response.url().includes('/api/magazine/article-questions'));
  await panel.getByRole('button',{name:'Refresh questions',exact:true}).click();
  await refreshed;
  await panel.getByRole('button',{name:'Refresh questions',exact:true}).waitFor({state:'hidden'});
  assert.equal(await ownTitle.inputValue(),'A title still being considered');
  await ownTitle.fill('');
  await panel.locator('form:visible').getByRole('button',{name:'Save answer',exact:true}).click();
  await panel.getByText('Answered: A Bowl at Dawn',{exact:true}).waitFor();
  for (const [prompt, value] of [['When was the visit?', 'October 2024'], ['How should the maker be introduced?', 'Noor, a wood-fire potter']]) {
    await panel.getByRole('button', {name:prompt,exact:true}).click();
    const input = panel.getByRole('textbox', {name: prompt});
    await input.fill(value);
    await input.locator('xpath=ancestor::form').getByRole('button', {name: 'Save answer'}).click();
    await panel.getByText('Answered: ' + value, {exact: true}).waitFor();
  }
  assert.equal(fs.readFileSync(draft, 'utf8'), before);
  await page.reload();
  await panel.getByRole('button', {name:/Questions/}).click();
  await panel.getByRole('button', {name:'When was the visit?, answered',exact:true}).click();
  await panel.getByText('Answered: October 2024', {exact: true}).waitFor();
  await panel.getByRole('button', {name:'How should the maker be introduced?, answered',exact:true}).click();
  await panel.getByText('Answered: Noor, a wood-fire potter', {exact: true}).waitFor();
  assert.match(await panel.getByRole('button',{name:/Questions/}).innerText(), /2 open/);

  const response = page.waitForResponse(r => r.url().includes('/api/magazine/article-questions') && r.url().includes('mag-salt-lake-weaver'));
  await page.goto(write('mag-salt-lake-weaver'));
  assert.deepEqual((await (await response).json()).questions, []);
  await panel.waitFor({state: 'hidden'});
  await page.goto(base + '/v3/index.html#/desk');
  const needs = await context.request.get(base + '/api/needs-you?status=all');
  assert.equal((await needs.json()).asks.length, 0);
  assert.equal(await page.getByText('How should the maker be introduced?', {exact: true}).count(), 0);
  console.log('Three answers persisted in the selected article, its draft was unchanged, and another article and Home stayed clear.');
}

async function checkReordered(page, panel, ask, draft, before){
  const visit='When was the visit?';
  const answer='\nThe invented visit was in October.\nThis records a synthetic fact.';
  await panel.getByRole('button',{name:/Questions/}).click();
  await panel.getByRole('button',{name:visit,exact:true}).click();
  const field=panel.getByRole('textbox',{name:visit,exact:true});
  await field.fill(answer);
  await field.evaluate(el=>el.setSelectionRange(4,11,'backward'));
  const older=fs.readFileSync(ask,'utf8');
  const reordered=older.replace('## Which title?', '## A new question about the room?\nanswer:\n\n## Which title?');
  fs.writeFileSync(ask,reordered);
  await refreshQuestion(page,panel);
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.notEqual(await panel.locator('form:visible h3').textContent(),visit);
    assert.equal(await panel.locator('form').filter({has:page.locator('h3').filter({hasText:visit})}).locator('[name=answer]').inputValue(),answer);
    console.log('Reproduced: inserting a question ahead of the edited one left the answer under its old position and opened the wrong question.');
    return;
  }
  assert.equal(await panel.locator('form:visible h3').textContent(),visit);
  assert.equal(await field.inputValue(),answer);
  assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,11,'backward']);

  fs.writeFileSync(ask,reordered+'\n## When was the visit?\nOne note is undated.\nanswer:\n');
  await refreshQuestion(page,panel);
  const kept=panel.getByRole('textbox',{name:'Unsaved answer for '+visit});
  assert.equal(await kept.inputValue(),answer,'an ambiguous answer stays available without being assigned to either question');
  assert.equal(await kept.getAttribute('readonly'),'');
  assert.deepEqual(await panel.locator('form').filter({has:page.locator('h3').filter({hasText:visit})}).locator('[name=answer]').evaluateAll(fields=>fields.map(el=>el.value)),['','']);
  assert.equal(fs.readFileSync(draft,'utf8'),before);
  if(process.env.AR_CREATE_SHOTS){
    const shots=process.env.AR_CREATE_SHOTS;
    fs.mkdirSync(shots,{recursive:true});
    await page.setViewportSize({width:390,height:844});
    await kept.scrollIntoViewIfNeeded();
    await page.screenshot({path:path.join(shots,'retained-answer-phone.png')});
  }
  console.log('Reordered questions kept the selection and exact local answer. Duplicated questions left that answer separate.');
}

async function refreshQuestion(page,panel){
  const stale=page.waitForResponse(r=>r.url().endsWith('/api/magazine/ask/answer'));
  await panel.locator('form:visible').getByRole('button',{name:'Save answer'}).click();
  assert.equal((await stale).status(),409);
  const refreshed=page.waitForResponse(r=>r.url().includes('/api/magazine/article-questions'));
  const retry=panel.getByRole('button',{name:'Refresh questions'});
  await retry.click();
  assert.ok((await refreshed).ok());
  await retry.waitFor({state:'hidden'});
}

async function checkLateAnswer(page,panel,ask,draft,before,context,touch){
  const title='When was the visit?';
  const first='The invented visit was in October.';
  const ime=process.argv.some(arg=>arg.startsWith('--late-answer')&&arg.endsWith('-ime'));
  const lost=process.argv.some(arg=>arg.startsWith('--late-answer-lost'));
  const reordered=process.argv.includes('--late-answer-lost-reordered');
  const activate=locator=>touch?locator.tap():locator.click();
  const later=ime?first+' 日本':'\nThe invented visit might have been earlier.\nI want to verify the note.\n'
    +Array.from({length:8},(_,i)=>'Invented timing reference '+(i+1)+'.').join('\n');
  let keyboard;
  let release,arrived;
  const gate=new Promise(resolve=>{release=resolve;});
  const committed=new Promise(resolve=>{arrived=resolve;});
  const isAnswer=url=>url.pathname==='/api/magazine/ask/answer';
  const requests=[];
  await page.route(isAnswer,async route=>{
    requests.push(route.request().postDataJSON());
    if(requests.length>1){await route.continue();return;}
    const response=await route.fetch();
    arrived(response.status());
    await gate;
    if(lost)await route.abort().catch(()=>{});
    else await route.fulfill({response}).catch(()=>{});
  });
  try{
    await activate(panel.getByRole('button',{name:/^Questions/}));
    await activate(panel.getByRole('button',{name:title,exact:true}));
    const field=panel.getByRole('textbox',{name:title,exact:true});
    await field.fill(first);
    await activate(panel.getByRole('button',{name:'Save answer',exact:true}));
    assert.equal(await committed,200);
    if(reordered){
      const current=fs.readFileSync(ask,'utf8');
      fs.writeFileSync(ask,current.replace('## Which title?','## A new question after the answer?\nanswer:\n\n## Which title?'));
    }
    let selection;
    if(ime){
      keyboard=await context.newCDPSession(page);
      await field.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
      await keyboard.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
      assert.equal(await field.inputValue(),first+' にほん');
    }else{
      await field.fill(later);
      selection=await field.evaluate(el=>{
        el.setSelectionRange(5,19,'backward');
        el.scrollTop=el.scrollHeight;
        return [el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop];
      });
      assert.ok(selection[3]>0);
    }
    const answerReplied=lost?page.waitForEvent('requestfailed',request=>isAnswer(new URL(request.url()))):
      page.waitForResponse(response=>isAnswer(new URL(response.url())));
    release();
    const completed=await answerReplied;
    if(!lost)assert.ok(completed.ok());
    if(lost&&process.env.AR_CREATE_EXPECT_BASELINE){
      await panel.locator('form:visible [data-wr-question-status]').filter({hasNotText:'Saving answer'}).waitFor();
      assert.equal(await panel.getByText('Answered: '+first,{exact:true}).count(),0);
      assert.equal(await field.inputValue(),later);
      assert.match(fs.readFileSync(ask,'utf8'),/answer: The invented visit was in October\./);
      console.log('Baseline kept a committed answer looking unsaved after the reply was lost.');
      return;
    }
    if(ime){
      const answered=panel.getByText('Answered: '+first,{exact:true});
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await answered.waitFor();
        await field.waitFor({state:'hidden'});
        console.log('Baseline detached the active answer field before its IME text could commit.');
        return;
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await answered.count(),0);
      assert.equal(await field.inputValue(),first+' にほん');
      await keyboard.send('Input.insertText',{text:' 日本'});
    }
    await panel.getByText('Answered: '+first,{exact:true}).waitFor();
    const kept=panel.getByRole('textbox',{name:'Unsaved answer for '+title});
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(await kept.count(),0);
      console.log('Baseline replaced the answer editor and lost the words entered after clicking Save answer.');
    }else{
      assert.equal(await kept.inputValue(),later);
      if(selection){
        const actual=await kept.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop]);
        assert.deepEqual(actual.slice(0,3),selection.slice(0,3));
        assert.ok(Math.abs(actual[3]-selection[3])<=1);
      }
      assert.equal(await kept.evaluate(el=>el===document.activeElement),true);
      console.log('The saved answer and the exact later answer text and selection remain separate.');
    }
    assert.match(fs.readFileSync(ask,'utf8'),/answer: The invented visit was in October\./);
    assert.doesNotMatch(fs.readFileSync(ask,'utf8'),/might have been earlier/);
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    assert.equal(requests.length,1,'confirming the saved answer never resubmits it');
    if(reordered){
      const next='A new question after the answer?';
      await activate(panel.getByRole('button',{name:next,exact:true}));
      const nextWords='An answer for the question added during receipt delivery.';
      await panel.getByRole('textbox',{name:next,exact:true}).fill(nextWords);
      await activate(panel.getByRole('button',{name:'Save answer',exact:true}));
      await panel.getByText('Answered: '+nextWords,{exact:true}).waitFor();
      assert.equal(requests.at(-1).index,0);
      assert.equal(requests.at(-1).title,next);
      assert.match(fs.readFileSync(ask,'utf8'),/## A new question after the answer\?\nanswer: An answer for the question added during receipt delivery\./);
    }
  }finally{
    release();
  }
}

async function checkAnswerReplyWithSource(page,panel,ask,draft,before,touch){
  const first='When was the visit?';
  const second='How should the maker be introduced?';
  const quote="Ash is just the fire's handwriting, and you learn to read it slowly.";
  const words='Noor, who kept watch over the invented kiln.';
  const act=locator=>touch?locator.tap():locator.click();
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  await page.route(address=>address.pathname==='/api/magazine/ask/answer',async route=>{
    const response=await route.fetch();
    held.resolve(response.status());
    await release.promise;
    await route.fulfill({status:503,json:{error:'The invented reply was lost.'}}).catch(()=>{});
  },{times:1});
  try{
    await act(panel.getByRole('button',{name:/^Questions/}));
    await act(panel.getByRole('button',{name:first,exact:true}));
    await panel.getByRole('textbox',{name:first,exact:true}).fill('The invented visit was in October.');
    await act(panel.getByRole('button',{name:'Save answer',exact:true}));
    assert.equal(await held.promise,200);
    await act(panel.getByRole('button',{name:second,exact:true}));
    const sheet=page.getByRole('dialog',{name:'Source passage'});
    const back=sheet.getByRole('button',{name:'Back to question',exact:true});
    const answer=panel.getByRole('textbox',{name:second,exact:true});
    const sourceButton=panel.getByRole('button',{name:'Show source passage',exact:true});
    await sheet.locator('mark').waitFor();
    await act(back);
    await answer.fill(words);
    await answer.evaluate(el=>el.setSelectionRange(4,17,'backward'));
    await sourceButton.focus();
    await act(sourceButton);
    assert.equal(await sheet.locator('mark').textContent(),quote);
    const refreshed=page.waitForResponse(reply=>reply.url().includes('/api/magazine/article-questions'));
    release.resolve();
    assert.ok((await refreshed).ok());
    await page.locator('[data-wr-question-select][aria-label="'+first+', answered"]').waitFor({state:'attached'});
    assert.equal(await sheet.locator('mark').textContent(),quote);
    await act(back);
    assert.equal(await panel.getByRole('button',{name:second,exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await answer.inputValue(),words);
    assert.deepEqual(await answer.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,17,'backward']);
    const focus=await sourceButton.evaluate(el=>({
      restored:el===document.activeElement,
      active:document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName
    }));
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(focus.restored,false);
      console.log('Baseline rebuilt the source opener under the modal and Back left the exact question without restored focus.');
      return;
    }
    assert.equal(focus.restored,true,'Back returns focus to the exact source opener. Active element: '+focus.active);
    assert.match(fs.readFileSync(ask,'utf8'),/answer: The invented visit was in October\./);
    assert.doesNotMatch(fs.readFileSync(ask,'utf8'),/Noor, who kept watch/);
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    console.log('Back restored the same selected question, answer, backward selection and source control after a different answer was confirmed.');
  }finally{release.resolve();}
}

async function checkUncommittedAnswer(page,panel,ask,draft,before){
  const title='When was the visit?';
  const words='An answer interrupted before it could reach the draft.';
  const original=fs.readFileSync(ask,'utf8');
  const requests=[];
  await page.route(url=>url.pathname==='/api/magazine/ask/answer',route=>{
    requests.push(route.request().postDataJSON());
    return requests.length===1?route.abort():route.continue();
  });
  await panel.getByRole('button',{name:/^Questions/}).click();
  await panel.getByRole('button',{name:title,exact:true}).click();
  const editor=panel.getByRole('textbox',{name:title,exact:true});
  const save=panel.getByRole('button',{name:'Save answer',exact:true});
  await editor.fill(words);
  await save.click();
  await panel.getByText('Could not confirm that answer. Your words are still here.',{exact:true}).waitFor();
  assert.equal(await editor.inputValue(),words);
  assert.equal(fs.readFileSync(ask,'utf8'),original);
  await save.click();
  await panel.getByText('Answered: '+words,{exact:true}).waitFor();
  assert.deepEqual(requests,[requests[0],requests[0]],'an explicit retry sends only the exact previously authorized answer and operation');
  assert.equal(fs.readFileSync(draft,'utf8'),before);
  console.log('An answer that never reached the app stayed editable and saved once on a deliberate exact retry.');
}

async function checkCopiedAnswer(page,panel,ask,draft,before,context){
  const title='When was the visit?';
  const select=region=>region.getByRole('button',{name:title,exact:true});
  const field=region=>region.getByRole('textbox',{name:title,exact:true});
  const own='An unsaved answer written only in the first tab.';
  const other='An independent draft answer in the second tab.';
  const asks=fs.readFileSync(ask,'utf8');
  await panel.getByRole('button',{name:/Questions/}).click();
  await select(panel).click();
  await field(panel).fill(own);
  await field(panel).evaluate(el=>el.setSelectionRange(6,22,'backward'));
  if(process.argv.includes('--answer-legacy-tabless')){
    await page.addInitScript(()=>{
      const key=Object.keys(sessionStorage).find(name=>name.startsWith('ar-v3-question-work:'));
      const legacy=JSON.parse(sessionStorage.getItem(key));
      delete legacy.tab;
      sessionStorage.setItem(key,JSON.stringify(legacy));
      sessionStorage.removeItem('ar-v3-write-tab');
      sessionStorage.removeItem('ar-v3-write-context');
      window.name='';
    });
    await page.reload();
    await field(panel).waitFor();
    assert.equal(await field(panel).inputValue(),own);
    assert.deepEqual(await field(panel).evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[6,22,'backward']);
    assert.ok(await page.evaluate(()=>{
      const key=Object.keys(sessionStorage).find(name=>name.startsWith('ar-v3-question-work:'));
      return JSON.parse(sessionStorage.getItem(key)).tab===sessionStorage.getItem('ar-v3-write-tab');
    }));
    assert.equal(fs.readFileSync(ask,'utf8'),asks);
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    console.log('An older unlabelled answer returned unchanged and acquired the current tab identity.');
    return;
  }
  const foreignName=process.argv.includes('--answer-foreign-name');
  const resetName=process.argv.includes('--answer-reset-name');
  if(foreignName||resetName){
    await page.evaluate(name=>{window.name=name;},foreignName?'synthetic-host-window':'');
    await page.reload();
    await field(panel).waitFor({timeout:4000});
    assert.equal(await field(panel).inputValue(),own);
    assert.deepEqual(await field(panel).evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[6,22,'backward']);
    if(foreignName)assert.equal(await page.evaluate(()=>window.name),'synthetic-host-window');
  }
  const entries=await page.evaluate(()=>Object.entries(sessionStorage));
  const peer=await context.newPage();
  try{
    await peer.addInitScript(entries=>{
      if(sessionStorage.getItem('ar-fixture-duplicated-answer'))return;
      for(const [key,value] of entries)sessionStorage.setItem(key,value);
      sessionStorage.setItem('ar-fixture-duplicated-answer','yes');
    },entries);
    await peer.goto(page.url());
    const peerPanel=peer.getByRole('region',{name:'Article questions'});
    const toggle=peerPanel.getByRole('button',{name:/Questions/});
    await toggle.waitFor();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await field(peerPanel).waitFor();
      assert.equal(await field(peerPanel).inputValue(),own);
      console.log('Baseline reopened the first tab’s unsaved question answer in a duplicate browser context.');
      return;
    }
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    await toggle.click();
    await select(peerPanel).click();
    assert.equal(await field(peerPanel).inputValue(),'');
    await field(peerPanel).fill(other);
    await field(peerPanel).evaluate(el=>el.setSelectionRange(2,12,'backward'));
    await peer.reload();
    await field(peerPanel).waitFor();
    assert.equal(await field(peerPanel).inputValue(),other);
    assert.deepEqual(await field(peerPanel).evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[2,12,'backward']);
    await page.reload();
    await field(panel).waitFor();
    assert.equal(await field(panel).inputValue(),own);
    assert.deepEqual(await field(panel).evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[6,22,'backward']);
    assert.equal(fs.readFileSync(ask,'utf8'),asks);
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    console.log('A duplicated tab opened with its own question editor, and each tab reloaded only its own unsaved words.');
  }finally{await peer.close();}
}

async function checkTwoAnswers(page,panel,ask,draft,before,touch){
  const first='When was the visit?',second='How should the maker be introduced?';
  const answers=['A synthetic date for the visit.','Noor, a maker of small synthetic bowls.'];
  const answerRequests=[];
  const send=locator=>touch?locator.tap():locator.click();
  const choose=title=>send(panel.getByRole('button',{name:title,exact:true}));
  const form=panel.locator('form:visible');
  const submit=form.getByRole('button',{name:'Save answer',exact:true});
  const isAnswer=url=>url.pathname==='/api/magazine/ask/answer';
  page.on('request',request=>{if(isAnswer(new URL(request.url())))answerRequests.push(request.postDataJSON());});
  let release,arrived;
  const gate=new Promise(resolve=>{release=resolve;});
  const committed=new Promise(resolve=>{arrived=resolve;});
  await page.route(isAnswer,async route=>{
    const response=await route.fetch();
    arrived(response.ok());
    await gate;
    await route.fulfill({response}).catch(()=>{});
  },{times:1});
  try{
    await send(panel.getByRole('button',{name:/^Questions/}));
    await choose(first);
    await form.getByRole('textbox',{name:first,exact:true}).fill(answers[0]);
    await send(submit);
    assert.equal(await committed,true);
    await choose(second);
    const later=form.getByRole('textbox',{name:second,exact:true});
    await later.fill(answers[1]);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.ok(await submit.isEnabled());
      await send(submit);
      assert.equal(await form.locator('[data-wr-question-status]').innerText(),'');
      assert.equal(answerRequests.length,1);
      assert.doesNotMatch(fs.readFileSync(ask,'utf8'),/maker of small synthetic bowls/);
      console.log('Baseline appeared to accept a second Save answer click and ignored it without a visible status.');
      return;
    }
    await form.getByText('Saving another answer…',{exact:true}).waitFor();
    assert.ok(await submit.isDisabled());
    assert.equal(answerRequests.length,1);
    const acknowledged=page.waitForResponse(response=>isAnswer(new URL(response.url()))&&response.ok());
    release();
    await acknowledged;
    await page.waitForFunction(()=>document.querySelector('[data-wr-question]:not([hidden]) [type="submit"]:enabled'));
    assert.equal(await later.inputValue(),answers[1]);
    await send(submit);
    await form.getByText('Answered: '+answers[1],{exact:true}).waitFor();
    assert.deepEqual(answerRequests.map(request=>request.value),answers);
    for(const answer of answers)assert.ok(fs.readFileSync(ask,'utf8').includes(answer));
    assert.equal(fs.readFileSync(draft,'utf8'),before);
    console.log('A held answer visibly disabled a second submit, retained its words, and both answers saved once after the retry.');
  }finally{release();}
}

async function checkAnswerReturn(page,panel,ask,draft,before,touch){
  const act=locator=>touch?locator.tap():locator.click();
  const title='When was the visit?';
  const notes='\nI still need to check the invented October date.\n'
    +Array.from({length:9},(_,i)=>'Synthetic date reference '+(i+1)+'.').join('\n');
  const earlier=fs.readFileSync(ask,'utf8');
  const unavailable=process.argv.includes('--answer-return-offline');
  const asksApi=url=>url.pathname==='/api/magazine/article-questions';
  let expectedQuestions=earlier;
  await act(panel.getByRole('button',{name:/^Questions/}));
  await act(panel.getByRole('button',{name:title,exact:true}));
  const field=panel.getByRole('textbox',{name:title,exact:true});
  await field.fill(notes);
  const selection=await field.evaluate(el=>{
    el.setSelectionRange(7,24,'backward');
    el.scrollIntoView({block:'center'});
    el.scrollTop=el.scrollHeight;
    return [el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop];
  });
  assert.ok(selection[3]>0);
  const windowScroll=await page.evaluate(()=>scrollY);
  await act(page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}));
  await page.locator('.rd-text').waitFor();
  if(unavailable){
    expectedQuestions=earlier.replace('## Which title?', '## A new question about the room?\nanswer:\n\n## Which title?');
    fs.writeFileSync(ask,expectedQuestions);
    await page.route(asksApi,route=>route.fulfill({status:503,contentType:'application/json',body:'{"error":"Synthetic question outage."}'}));
  }
  await act(page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}));
  if(unavailable){
    await panel.getByText('The article’s questions could not be loaded.',{exact:true}).waitFor();
    const retained=panel.getByRole('textbox',{name:'Unsaved answer for '+title});
    assert.equal(await retained.inputValue(),notes);
    assert.equal(await retained.getAttribute('readonly'),'');
    await page.unroute(asksApi);
    await act(panel.getByRole('button',{name:'Try again',exact:true}));
  }
  await panel.getByRole('button',{name:/^Questions/}).waitFor();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.equal(await panel.getByRole('button',{name:/^Questions/}).getAttribute('aria-expanded'),'false');
    await act(panel.getByRole('button',{name:/^Questions/}));
    assert.notEqual(await panel.locator('form:visible h3').textContent(),title);
    const oldQuestion=panel.locator('[data-wr-question]').filter({has:page.locator('h3').filter({hasText:title})});
    assert.equal(await oldQuestion.locator('[name="answer"]').inputValue(),'');
    console.log('Baseline reset the selected question and discarded its unsaved answer after Read.');
  }else{
    await field.waitFor();
    assert.equal(await panel.locator('form:visible h3').textContent(),title);
    assert.equal(await field.inputValue(),notes);
    assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop]),selection);
    if(!unavailable)assert.ok(Math.abs(await page.evaluate(()=>scrollY)-windowScroll)<=1,'the article returns to the same scroll position');
    console.log((touch?'Touch':'Desktop')+' Read and Write reopened the same question with exact answer, selection and textarea scroll.');
  }
  assert.equal(fs.readFileSync(ask,'utf8'),expectedQuestions);
  assert.equal(fs.readFileSync(draft,'utf8'),before);
}

async function checkAnswerReload(page,panel,ask,draft,before,touch){
  const act=locator=>touch?locator.tap():locator.click();
  const title='When was the visit?';
  const unchanged=fs.readFileSync(ask,'utf8');
  const words='\nThese are local synthetic question notes.\n'+Array.from({length:10},(_,i)=>'Unconfirmed detail '+i+'.').join('\n');
  await act(panel.getByRole('button',{name:/^Questions/}));
  await act(panel.getByRole('button',{name:title,exact:true}));
  const editor=panel.getByRole('textbox',{name:title,exact:true});
  await editor.fill(words);
  const selection=await editor.evaluate(el=>{
    el.setSelectionRange(7,24,'backward');
    el.scrollTop=57;
    el.scrollIntoView({block:'center'});
    return [el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop,document.activeElement===el];
  });
  if(process.argv.includes('--answer-reload-reordered')){
    fs.writeFileSync(ask,unchanged.replace('## Which title?', '## A new question before the title?\nanswer:\n\n## Which title?'));
  }
  const expected=fs.readFileSync(ask,'utf8');
  const res=page.waitForResponse(response=>response.url().includes('/api/magazine/article-questions'));
  await page.reload();
  assert.ok((await res).ok());
  await panel.getByRole('button',{name:/^Questions/}).waitFor();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.equal(await editor.isVisible(),false);
    await act(panel.getByRole('button',{name:/^Questions/}));
    await act(panel.getByRole('button',{name:title,exact:true}));
    assert.equal(await editor.inputValue(),'');
    console.log('Baseline discarded the exact unsaved question answer on a same-tab reload.');
    return;
  }
  await editor.waitFor();
  assert.equal(await editor.inputValue(),words);
  const returned=await editor.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection,el.scrollTop,document.activeElement===el]);
  assert.deepEqual([...returned.slice(0,3),returned[4]],[...selection.slice(0,3),selection[4]]);
  assert.ok(Math.abs(returned[3]-selection[3])<=1,'the browser may round the restored textarea scroll by one pixel');
  assert.equal(fs.readFileSync(ask,'utf8'),expected);
  assert.equal(fs.readFileSync(draft,'utf8'),before);
  console.log((touch?'Touch':'Desktop')+' reload reopened the same review question at its exact unsaved answer and selection.');
}
