import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {fillDemo} from '../scripts/demo-fill.mjs';
import {createServer} from '../runtime/server.mjs';

const home=syntheticHome();
const config=JSON.parse(fs.readFileSync(home.config,'utf8'));
const headers={'X-AR-Actor':'human:adrian','X-AR-Client':'ui'};
const subject='demo-the-first-cup';
const shots=process.env.AR_CREATE_SHOTS;
const advancedReadyTimeout=25000;
let server,browser;
try{
  const port=Number(process.env.PORT||0);
  assert.ok(Number.isInteger(port)&&port>=0&&port<=65535&&port!==8841,'Use a disposable local port.');
  server=await createServer({dataDir:config.dataDir,publicDir:path.resolve('public'),studyOriginalRoots:config.studyOriginalRoots,
    sharedArticles:true,researchEnabled:false,packageView:{syntheticFixtures:true}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const request=async(route,body)=>{
    const response=await fetch(origin+route,body?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{headers});
    assert.ok(response.ok,route+' '+response.status);
    return response.json();
  };
  await fillDemo(origin,{only:['the-first-cup']});
  const standing=await request('/api/subject/standing?parentStudyId='+subject);
  const piece=standing.forms.find(form=>form.kind==='article').id;
  const scope={bindingId:standing.facts.bindingId,parentStudyId:subject};
  const read=()=>request('/api/study-draft/read?'+new URLSearchParams(scope));
  const initial=await read();
  await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
    operations:Array.from({length:30},(_,i)=>({kind:'insert',id:crypto.randomUUID(),beforeId:initial.projection.at(-1).id,
      raw:`Notebook paragraph ${i+1}. The potter drew a blue line below the rim, then set the cup beside the window.`}))});
  const url=origin+`/v3/index.html#/write/${subject}?piece=${encodeURIComponent(piece)}`;
  if(process.argv.includes('--preview')){
    console.log(url);
    await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
  }else{
   const {chromium,devices}=await import(process.env.AR_CREATE_PLAYWRIGHT||'playwright');
   const restart=process.argv.includes('--browser-restart');
   const browserCache=process.argv.includes('--browser-cache');
   if(!restart)browser=await chromium.launch({args:['--mute-audio'],...(browserCache?{channel:'chromium',ignoreDefaultArgs:['--disable-back-forward-cache']}:{})});
   if(restart)await checkBrowserRestart({chromium,origin,url,read,server});
   else if(browserCache||process.argv.includes('--browser-back'))await checkBrowserHistory({origin,url,read,devices,server,browserCache});
   else if(process.argv.some(arg=>arg.startsWith('--browser-forward')))await checkBrowserForward({origin,url,request,read,scope,server,devices});
   else if(process.argv.some(arg=>arg==='--advanced-history-selection'||arg==='--advanced-history-unsaved'))await checkAdvancedHistorySelection({origin,url,read,server});
   else if(process.argv.includes('--advanced-writing-detours'))await checkAdvancedWritingDetours({origin,url,read,devices,server});
   else if(process.argv.some(arg=>arg.startsWith('--early-advanced')))await checkEarlyAdvanced({origin,url,scope,read,request});
   else if(process.argv.includes('--check-stream-failed'))await checkFailedReviewRefresh({origin,url,scope,read,request});
   else if(process.argv.includes('--read-selection-updates'))await checkReadSelectionUpdates({origin,url,scope,read,server,devices});
   else if(process.argv.some(arg=>arg.startsWith('--check-late-receipt')))await checkLateReceipt({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--read-opening-')||arg==='--read-keyboard-retry'))await checkReadOpening({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg==='--check-racing-reads'||arg.startsWith('--read-racing-')))await checkRacingReviewReads({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--approval-')))await checkApprovalWhileWriting({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--advanced-restore-')))await checkAdvancedRestoreWhileTyping({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--advanced-undo-')))await checkAdvancedUndoWhileTyping({origin,url,scope,read,request});
   else if(process.argv.includes('--stale-download'))await checkStaleDownload({origin,url,scope,read,request});
   else if(process.argv.includes('--download-sibling'))await checkSiblingDownload({origin,url,scope,read,request});
   else if(process.argv.includes('--download-unsaved'))await checkUnsavedDownload({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--download-busy')))await checkBusyDownload({origin,url,scope,read,devices});
   else if(process.argv.some(arg=>arg==='--advanced-narrow-layout'||arg==='--advanced-large-layout'))await checkAdvancedNarrowLayout({origin,url,devices});
   else if(process.argv.includes('--advanced-return'))await checkAdvancedReturn({origin,url,devices});
   else if(process.argv.some(arg=>arg==='--duplicate-storage'||arg==='--duplicate-with-locks'))await checkCopiedTabStorage({origin,url,read,server});
   else if(process.argv.some(arg=>arg.startsWith('--legacy-')))await checkLegacyDraft({origin,url,scope,read,server,request});
   else if(process.argv.some(arg=>arg.startsWith('--multi-tab-autosave')))await checkConcurrentWriters({origin,url,read});
   else if(process.argv.includes('--reload-new-paragraph'))await checkNewParagraphReload({origin,url,read,scope,devices});
   else if(process.argv.includes('--tab-isolation'))await checkTabIsolation({origin,url});
   else if(process.argv.includes('--find'))await checkFind({origin,url,devices});
   else if(process.argv.includes('--save-subject-switch'))await checkSaveSubjectSwitch({origin,url,piece,scope,read,request});
   else if(process.argv.includes('--save-switch'))await checkReturnDuringSave({origin,url,read,devices});
   else if(process.argv.some(arg=>/^--split-ime(?:-|$)/.test(arg)))await checkIMEOnSplit({origin,url,read});
   else if(process.argv.some(arg=>arg.startsWith('--split-repeated-')))await checkRepeatedSplitEdit({origin,url,scope,read,request});
   else if(process.argv.some(arg=>arg.startsWith('--structural-focus-')))await checkStructuralFocus({origin,url,read,devices});
   else if(process.argv.includes('--join-on-leave'))await checkJoinOnLeave({origin,url,read});
   else if(process.argv.includes('--touch-edit-keys'))await checkSoftwareBackspace({origin,url,read,devices});
   else if(process.argv.includes('--backward-save'))await checkSelectionDuringSave({origin,url,read});
   else if(process.argv.includes('--ime'))await checkComposition({origin,url,read,request,scope});
   else if(process.argv.includes('--advisory'))await checkTabAdvisory({origin,url,read,devices});
   else if(process.argv.some(arg=>arg.startsWith('--presence-late-exit')))await checkPresenceLateExit({origin,url,scope,request,server});
   else if(process.argv.includes('--presence-recover'))await checkPresenceRecovery({origin,url,scope,read,request,server,devices});
   else if(process.argv.some(arg=>/^--crash(?:-|$)/.test(arg)||/^--stale-reload(?:-|$)/.test(arg)))await checkInterruptedSave({origin,url,read,request,scope});
   else if(process.argv.includes('--advanced-ime'))await checkAdvancedIME({origin,url,read,scope,request});
   else if(process.argv.includes('--history'))await checkHistoryOrdering({origin,url,read,scope,request});
   else if(process.argv.some(arg=>arg.startsWith('--history-long')))await checkLongHistory({origin,url,read,scope,request,devices});
   else if(process.argv.includes('--versions'))await checkVersionsExit({origin,url,request});
   else if(process.argv.includes('--subject-switch'))await checkSubjectSwitch({origin,url,read,scope,request});
   else if(process.argv.some(arg=>arg.startsWith('--find-return')))await checkFindReturn({origin,url,read,devices});
   else if(process.argv.includes('--markdown'))await checkMarkdownReturn({origin,url,read,devices});
   else if(process.argv.some(arg=>/^--storage(?:-|$)/.test(arg)))await checkStorageFailure({origin,url,read,devices,server});
   else if(process.argv.includes('--local-undo'))await checkLocalUndo({origin,url,read});
   else if(process.argv.includes('--keys'))await checkWritingKeys({origin,url,read});
   else if(process.argv.includes('--siblings'))await checkSiblings({origin,url,request,read,piece,scope});
   else if(process.argv.includes('--layout'))await checkLayout(origin,url,devices['iPhone 13']);
   else for(const [name,device] of [['desktop',{viewport:{width:1280,height:850}}],['touch-phone',devices['iPhone 13']]]){
    const context=await browser.newContext({...device,extraHTTPHeaders:headers});
    const delayedNotice=process.argv.includes('--preview-save-failure');
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    if(delayedNotice)await context.addInitScript(()=>{
     document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.overflowAnchor='none';},{once:true});
    });
    const page=await context.newPage();
    page.on('pageerror',error=>console.error(name+': '+error.stack));
    const edit=page.locator('[data-ed]').nth(18);
    const activate=locator=>device.hasTouch?locator.tap():locator.click();
    const before=await read();
    let attempts=0;
    await page.route('**/api/study-draft/save',route=>{attempts++;return route.abort();});
    await page.goto(url);
    await edit.waitFor();
    const original=await edit.evaluate(el=>el.value);
    const words=original+' Still typing by the window, on '+name+'.';
    await edit.fill(words);
    const selection=await edit.evaluate(el=>{
      el.focus({preventScroll:true});
      const node=el.firstChild;
      const range=[el.value.length-6,el.value.length-18];
      const selection=getSelection();
      if(el.tagName==='TEXTAREA')el.setSelectionRange(range[1],range[0],'backward');
      else selection.setBaseAndExtent(node,range[0],node,range[1]);
      el.scrollIntoView({block:'center'});
      return {top:Math.round(el.getBoundingClientRect().top),y:scrollY,start:range[1],end:range[0],text:el.value.slice(range[1],range[0])};
    });
    assert.ok(selection.y>100);
    await activate(page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}));
    await page.locator('[data-rd-text]').waitFor();
    const visible=await page.locator('[data-rd-text]').getByText(words,{exact:true}).isVisible();
    if(!visible)console.log(name+' baseline: Read omitted unsaved words, scroll '+await page.evaluate(()=>scrollY));
    if(!process.env.AR_CREATE_EXPECT_BASELINE)assert.equal(attempts,0,'opening Read does not force a save');
    if(shots){fs.mkdirSync(shots,{recursive:true});await page.screenshot({path:path.join(shots,name+'-read.png')});}
    await activate(page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}));
    await edit.waitFor();
    if(delayedNotice){
      await page.locator('[data-wr-fail]').getByRole('button',{name:'Try again',exact:true}).waitFor();
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    }
    if(!process.env.AR_CREATE_EXPECT_BASELINE){
      const notice=page.locator('#v2-messages .v2-msg');
      await notice.waitFor();
      const [note,bar]=[await notice.boundingBox(),await page.locator('.wr-bar').boundingBox()];
      assert.ok(note.y>=bar.y+bar.height,'the notice about unsaved words sits under the Write, Read and Check row, not over it');
    }
    const returned=await edit.evaluate(el=>({value:el.value,y:scrollY,top:Math.round(el.getBoundingClientRect().top),start:el.selectionStart,end:el.selectionEnd,
      direction:el.tagName==='TEXTAREA'?el.selectionDirection:(getSelection().anchorOffset>getSelection().focusOffset?'backward':'forward')}));
    assert.equal(returned.value,words,'unsaved words survive the switch');
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(visible,false);
      assert.notEqual(returned.y,selection.y);
      console.log(name+' baseline: Write returned to scroll '+returned.y+' and selection '+returned.start+'–'+returned.end+' after '+attempts+' save attempts');
    }else{
      assert.equal(visible,true,'Read presents the same tab’s working words');
      assert.deepEqual([returned.start,returned.end,returned.direction],[selection.start,selection.end,'backward']);
      assert.ok(Math.abs(returned.top-selection.top)<=1,'the selected passage returns to the same viewport position');
    }
    assert.equal((await read()).expected.workflow.draft,before.expected.workflow.draft);
    await page.reload();
    await edit.waitFor();
    assert.equal(await edit.evaluate(el=>el.value),words,'same-tab reload recovers exact unsaved words');
    await page.unroute('**/api/study-draft/save');
    await edit.fill(words+' Saved.');
    const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await page.locator('.wr-title').click();
    await saved;
    await page.reload();
    await edit.waitFor();
    assert.equal(await edit.evaluate(el=>el.value),words+' Saved.','a new revision reopens after reload');
    if(shots)await page.screenshot({path:path.join(shots,name+'-write.png')});
    console.log(name+' recovered the exact local and saved drafts on reload');
    await context.close();
   }
  }
}finally{
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir,{recursive:true,force:true});
}

async function checkLayout(origin,url,touch){
  const errors=[];
  for(const [profile,device,widths] of [
    ['touch',touch,[280,320,360,390,844]],
    ['mouse',{viewport:{width:1280,height:850}},[320,850,851,900,1000,1024,1100,1280]],
  ]){
    const context=await browser.newContext({...device,extraHTTPHeaders:headers});
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    for(const width of widths){
      await page.setViewportSize({width,height:844});
      for(const mode of ['Write','Read','Check']){
        const link=page.locator('.wr-seg').getByRole('link',{name:mode,exact:true});
        if(await link.count())await link.click();
        await page.locator('.wr-seg [aria-current="true"]').getByText(mode,{exact:true}).waitFor();
        for(const theme of ['light','dark']){
          await page.evaluate(value=>document.documentElement.dataset.theme=value,theme);
          const issues=await page.evaluate(()=>{
            const issues=[];
            if(document.documentElement.scrollWidth>innerWidth)issues.push('page overflow');
            const header=document.querySelector('.v3-band').getBoundingClientRect();
            for(const control of document.querySelectorAll('.v3-band > :is(a,button)')){
              if(!control.getClientRects().length)continue;
              const rect=control.getBoundingClientRect();
              if(rect.left<header.left-1||rect.right>header.right+1)issues.push('header: '+(control.getAttribute('aria-label')||control.textContent.trim()));
            }
            for(const action of document.querySelectorAll('.wr-status > button[hidden]')){
              if(action.getClientRects().length)issues.push('hidden status action: '+action.textContent.trim());
            }
            for(const label of document.querySelectorAll('.wr-pphone button span')){
              if(label.getClientRects().length&&label.scrollWidth>label.clientWidth+1)issues.push('truncated writing tool: '+label.textContent);
            }
            const back=document.querySelector('.wr-back');
            if(!back?.getClientRects().length)issues.push('missing back');
            else for(const label of back.querySelectorAll('span')){
              if(label.getClientRects().length&&label.scrollWidth>label.clientWidth+1)issues.push('truncated Back label');
            }
            return issues;
          });
          if(issues.length)errors.push([profile,width,mode,theme,issues.join(', ')].join(' '));
          if(shots&&profile==='touch'&&[320,390].includes(width)&&mode==='Write'){
            fs.mkdirSync(shots,{recursive:true});
            await page.screenshot({path:path.join(shots,`header-${width}-${theme}.png`)});
          }
        }
      }
    }
    if(profile==='touch'&&!process.env.AR_CREATE_EXPECT_BASELINE){
      await page.setViewportSize({width:280,height:844});
      const find=page.locator('.v3-band').getByRole('button',{name:'Find',exact:true});
      await find.tap();
      await page.locator('dialog[data-v2-find]').waitFor();
      await page.keyboard.press('Escape');
      await page.locator('dialog[data-v2-find]').waitFor({state:'hidden'});
      const themeButton=page.locator('.v3-band [data-v2-theme]');
      const before=await page.evaluate(()=>document.documentElement.dataset.theme);
      await themeButton.tap();
      assert.notEqual(await page.evaluate(()=>document.documentElement.dataset.theme),before);
    }
    await context.close();
  }
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.ok(errors.some(line=>line.includes('header:')),'header clipping reproduced');
    assert.ok(errors.some(line=>line.includes('truncated Back label')),'Back label clipping reproduced');
    console.log(errors.length+' clipped layout states on baseline, including '+errors[0]);
  }else{
    assert.deepEqual(errors,[],'All visible header controls fit and Back remains legible.');
    console.log('78 layouts passed across Write, Read and Check, light/dark, mouse and touch.');
  }
}

async function checkSiblings({origin,url,request,read,piece,scope}){
  const group={rootBindingId:scope.bindingId,parentStudyId:subject};
  const outputs=id=>request('/api/study/outputs?'+new URLSearchParams({...group,...(id?{selectedOutputId:id}:{})}));
  const add=async kind=>(await request('/api/study/outputs/create',{...group,kind,sourceBindingId:scope.bindingId,
    expectedNative:(await read()).expected,expectedOutput:(await outputs()).expectedOutput,operationId:crypto.randomUUID()})).view;
  const sibling=await add('article');
  const carousel=await add('carousel');
  const approved=(await request('/api/study/outputs/review-words',{...group,selectedOutputId:carousel.output.id,
    expectedOutput:carousel.expectedOutput,expectedWords:carousel.writingProof.expected,
    wordsHash:carousel.writingProof.wordsHash,operationId:crypto.randomUUID()})).view;
  assert.ok(approved.output.wordsReview?.hash);
  const siblingId=sibling.output.id;
  const binding=sibling.wordOwner.bindingId;
  assert.notEqual(binding,scope.bindingId);
  const otherRead=()=>request('/api/study-draft/read?'+new URLSearchParams({...scope,bindingId:binding}));
  const aBefore=await read(),bBefore=await otherRead(),outBefore=await outputs(piece);
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();
  const select=id=>page.locator(`.wr-tabs a[href$="piece=${id}"]`);
  const editor=page.locator('[data-ed]').nth(18);
  const open=async id=>{await select(id).click();await select(id).and(page.locator('[aria-current="page"]')).waitFor();await editor.waitFor();};
  await page.goto(url);
  await editor.waitFor();
  const aWords=await editor.evaluate(el=>el.value);
  const aPosition=await editor.evaluate(el=>{
    el.focus({preventScroll:true});el.setSelectionRange(4,9);el.scrollIntoView({block:'center'});
    return scrollY;
  });
  await open(siblingId);
  const phrase=' Only this edition keeps the blue-green rim.';
  const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
  await editor.fill((await editor.evaluate(el=>el.value))+phrase);
  await page.locator('.wr-title').click();
  await saved;
  const bPosition=await editor.evaluate(el=>{
    el.focus({preventScroll:true});el.setSelectionRange(8,13);el.scrollIntoView({block:'start'});
    return scrollY;
  });
  await open(piece);
  assert.deepEqual(await editor.evaluate(el=>[el.value,scrollY,el.selectionStart,el.selectionEnd]),[aWords,aPosition,4,9]);
  await open(siblingId);
  assert.equal(await editor.evaluate(el=>el.value.endsWith('rim.')),true);
  assert.deepEqual(await editor.evaluate(el=>[scrollY,el.selectionStart,el.selectionEnd]),[bPosition,8,13]);
  assert.deepEqual((await read()).expected,aBefore.expected,'the other Article file revision did not change');
  assert.notEqual((await otherRead()).expected.workflow.draft,bBefore.expected.workflow.draft);
  assert.deepEqual((await outputs(piece)).output,outBefore.output,'the other Article output metadata did not change');
  const renewed=await outputs(carousel.output.id);
  assert.deepEqual(renewed.output,approved.output,'Carousel approval, layout and words are identical');
  await page.route('**/api/study/outputs?*',route=>new URL(route.request().url()).searchParams.get('selectedOutputId')===siblingId
    ?route.fulfill({status:503,contentType:'application/json',body:'{"error":"Invented output-owner outage."}'}):route.fallback());
  await open(piece);
  await select(siblingId).click();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await editor.waitFor();
    assert.equal(await editor.evaluate(el=>el.value),aWords);
    console.log('Reproduced: a failed sibling ownership read opened the root words under the sibling tab.');
  }else{
    await page.getByText(/piece’s writing could not be verified/).waitFor();
    assert.equal(await page.locator('[data-ed]').count(),0);
    console.log('Sibling writing, scroll and selection were independent; the Carousel approval stayed exact; unavailable ownership stopped the editor.');
  }
  await context.close();
}

async function checkWritingKeys({origin,url,read}){
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();
  const writes=[];
  page.on('request',request=>{if(request.method()==='POST'&&/\/api\/(study-ai|study\/outputs)\//.test(request.url()))writes.push(request.url());});
  const before=await read();
  await page.goto(url);
  const editor=page.locator('[data-ed]').nth(18);
  await editor.waitFor();
  const id=await editor.getAttribute('data-ed');
  const original=await editor.evaluate(el=>el.value);
  const at=original.indexOf(' ',25);
  assert.ok(at>25);
  const expected=original.slice(0,at)+'\n'+original.slice(at+1);
  const current=page.locator(`[data-ed="${id}"]`);
  await editor.evaluate((el,offset)=>{el.focus();el.setSelectionRange(offset,offset+1);},at);
  const saved=page.waitForResponse(r=>r.url().endsWith('/api/study-draft/save')&&r.ok());
  await page.keyboard.press('Shift+Enter');
  await saved;
  const after=await read();
  const actual=after.projection.find(row=>row.id===id)?.words;
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.notEqual(actual,expected);
    assert.equal(after.projection.length,before.projection.length+1);
    console.log('Reproduced: Shift+Enter saved a separate paragraph instead of a line inside the same paragraph.');
    return;
  }
  assert.equal(actual,expected);
  assert.equal(after.projection.length,before.projection.length);
  assert.equal(await current.evaluate(el=>el.value),expected);
  const undo=page.waitForResponse(r=>r.url().endsWith('/api/study-draft/undo')&&r.ok());
  await page.locator('[data-wr="undo"]:visible').click();
  await undo;
  assert.equal((await read()).raw,before.raw,'saved Undo restores the exact manuscript bytes');
  await page.reload();await current.waitFor();assert.equal(await current.evaluate(el=>el.value),original);

  await current.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
  await page.keyboard.press('Shift+Enter');
  assert.equal(await current.evaluate(el=>el.value),original+'\n');
  await page.waitForTimeout(1650);
  assert.equal((await read()).raw,before.raw,'an empty line at the caret does not save by itself');
  await page.keyboard.insertText('Next line stays in this paragraph.');
  const actualText=await current.evaluate(el=>el.value);
  assert.equal(actualText,original+'\nNext line stays in this paragraph.','typing completes the suspended line');
  const next=page.waitForResponse(r=>r.url().endsWith('/api/study-draft/save'));
  await page.locator('.wr-title').click();
  const reply=await next;
  assert.ok(reply.ok(),await reply.text());
  await page.reload();await current.waitFor();
  assert.equal(await current.evaluate(el=>el.value),original+'\nNext line stays in this paragraph.');
  const withLine=await read();
  assert.equal(withLine.projection.length,before.projection.length);
  await current.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1650);
  assert.equal((await read()).raw,withLine.raw,'an empty new paragraph remains local');
  await page.keyboard.insertText('This is a separate paragraph.');
  const paragraphSave=page.waitForResponse(r=>r.url().endsWith('/api/study-draft/save'));
  await page.locator('.wr-title').click();
  assert.equal((await paragraphSave).ok(),true);
  const final=await read();
  assert.equal(final.projection.length,before.projection.length+1);
  const position=final.projection.findIndex(row=>row.id===id);
  assert.equal(final.projection[position].words,original+'\nNext line stays in this paragraph.');
  assert.equal(final.projection[position+1].words,'This is a separate paragraph.');
  assert.deepEqual(writes,[],'keyboard editing does not request AI or change approval');
  await context.close();
  console.log('Shift+Enter saved a line under the same paragraph ID, supported a pause and reload, and kept exact saved Undo.');
}

async function checkComposition({origin,url,read,request,scope}){
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();
  const keyboard=await context.newCDPSession(page);
  const editor=page.locator('[data-ed]').nth(18);
  let attempts=0;
  page.on('request',req=>{if(req.url().endsWith('/api/study-draft/save'))attempts++;});
  await page.goto(url);
  await editor.waitFor();
  const id=await editor.getAttribute('data-ed');
  const before=await read();
  const original=await editor.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length);return el.value;});
  await keyboard.send('Input.imeSetComposition',{text:'にほん',selectionStart:3,selectionEnd:3});
  assert.equal(await editor.evaluate(el=>el.value),original+'にほん');
  await page.waitForTimeout(1900);
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.ok(attempts>0,'the baseline dispatched a save from the uncommitted composition');
    assert.equal((await read()).projection.find(row=>row.id===id)?.words,original+'にほん');
    console.log('Reproduced: an open IME conversion wrote the provisional characters to the manuscript.');
    return;
  }
  assert.equal(attempts,0,'Uncommitted conversion never reaches the save route');
  assert.equal((await read()).raw,before.raw);
  await keyboard.send('Input.insertText',{text:'日本'});
  const committed=await page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save'));
  assert.ok(committed.ok(),await committed.text());
  assert.equal((await read()).projection.find(row=>row.id===id)?.words,original+'日本');
  await page.reload();
  await editor.waitFor();
  assert.equal(await editor.evaluate(el=>el.value),original+'日本');

  const start=()=>editor.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length);});
  await start();
  await keyboard.send('Input.imeSetComposition',{text:'とりけし',selectionStart:4,selectionEnd:4});
  await keyboard.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
  assert.equal(await editor.evaluate(el=>el.value),original+'日本','cancel clears the tentative conversion');
  const savedCount=attempts;
  await page.waitForTimeout(1650);
  assert.equal(attempts,savedCount,'a canceled conversion cannot cause a write');

  await start();
  await keyboard.send('Input.imeSetComposition',{text:'ご',selectionStart:1,selectionEnd:1});
  const remote=await read();
  const other=remote.projection.find(row=>row.id!==id&&row.safe&&row.words.startsWith('Notebook paragraph'));
  const separate=' This other paragraph changed independently.';
  await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:remote.expected,
    operations:[{kind:'text',id:other.id,from:other.words.length,to:other.words.length,insert:separate,seenBlockHash:other.blockHash}]});
  await page.waitForTimeout(450);
  assert.equal(await editor.evaluate(el=>el.value),original+'日本ご','a remote save cannot replace the composing editor');
  const converted=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save'));
  await keyboard.send('Input.insertText',{text:'語'});
  const reply=await converted;
  assert.ok(reply.ok(),await reply.text());
  const final=await read();
  assert.equal(final.projection.find(row=>row.id===id)?.words,original+'日本語');
  assert.equal(final.projection.find(row=>row.id===other.id)?.words,other.words+separate);
  console.log('Paused, canceled and committed IME conversions and an independent remote save preserved exact writing.');
  await context.close();
}

async function checkReturnDuringSave({origin,url,read,devices}){
  for(const [name,profile,commitFirst] of [
    ['desktop, request held',{viewport:{width:1280,height:850}},false],
    ['touch, reply held',devices['iPhone 13'],true],
  ]){
    const context=await browser.newContext({...profile,extraHTTPHeaders:headers});
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    let begin,release;
    const saving=new Promise(resolve=>{begin=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    let first=true;
    await page.route('**/api/study-draft/save',async route=>{
      if(!first)return route.continue();
      first=false;
      const reply=commitFirst?await route.fetch():null;
      begin();
      await gate;
      if(reply)await route.fulfill({response:reply});
      else await route.continue();
    });
    try{
      const activate=locator=>profile.hasTouch?locator.tap():locator.click();
      await page.goto(url);
      const editor=page.locator('[data-ed]').nth(18);
      await editor.waitFor();
      const initial=await editor.evaluate(el=>el.value);
      const id=await editor.getAttribute('data-ed');
      const started=initial+' The first save has started.';
      const latest=started+' These words came afterwards.';
      await editor.fill(started);
      await saving;
      await editor.fill(latest);
      await activate(page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}));
      await page.locator('[data-rd-text]').getByText(latest,{exact:true}).waitFor();
      await activate(page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}));
      await editor.waitFor();
      const reopened=await editor.evaluate(el=>el.value);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.notEqual(reopened,latest,'the baseline loses the later local words on fast return');
        console.log(name+': reproduced an old save keeping the recovery slot locked across the Read detour.');
        continue;
      }
      assert.equal(reopened,latest,'the pending round trip returns the newest words before the old request is freed');
      release();
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-wr-saved]')].some(el=>/^Saved/.test(el.textContent)));
      assert.equal((await read()).projection.find(row=>row.id===id)?.words,latest,'the late request or reply cannot replace later words');
      await page.reload();
      await editor.waitFor();
      assert.equal(await editor.evaluate(el=>el.value),latest);
      console.log(name+': recovered the held and newer words, and the late save left the newest exact draft on disk.');
    }finally{
      release();
      await context.close();
    }
  }
}

async function checkFind({origin,url,devices}){
  const context=await browser.newContext({...devices['iPhone 13'],extraHTTPHeaders:headers});
  await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  const page=await context.newPage();
  await page.goto(url);
  await page.locator('[data-ed]').first().waitFor();
  let release,releaseCurrent,arrived;
  const gate=new Promise(resolve=>{release=resolve;});
  const currentGate=new Promise(resolve=>{releaseCurrent=resolve;});
  const pending=new Promise(resolve=>{arrived=resolve;});
  const json=data=>({contentType:'application/json',body:JSON.stringify(data)});
  await page.route('**/api/subjects/standing',route=>route.fulfill(json({subjects:[
    {id:'sample-amber',title:'Amber notebook'},{id:'sample-bark',title:'Bark notebook'},
  ]})));
  await page.route('**/api/concept/sources/search',async route=>{
    const query=route.request().postDataJSON().query;
    if(query==='amber'){arrived();await gate;}
    if(query==='bark')await currentGate;
    if(query==='missing')return route.fulfill({...json({error:'Invented Library outage.'}),status:503});
    await route.fulfill(json({query,results:[{sourceId:query,title:query+' source',quote:'Invented '+query+' reference.'}]}));
  });
  const open=page.locator('.v3-band').getByRole('button',{name:'Find',exact:true});
  await open.tap();
  const sheet=page.getByRole('dialog',{name:'Find'});
  const input=sheet.getByRole('searchbox');
  const submit=sheet.getByRole('button',{name:'Find',exact:true});
  const amber=sheet.getByRole('link',{name:'Amber notebook',exact:true});
  const amberSource=sheet.getByRole('link',{name:/amber source/});
  try{
    await input.fill('amber');
    const subjectReply=page.waitForResponse('**/api/subjects/standing');
    await submit.tap();
    await Promise.all([pending,subjectReply]);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(await amber.isVisible(),false,'Find waits for the slow Library before showing matching subjects');
      await input.fill('bark');
      release();
      await amber.waitFor();
      await amberSource.waitFor();
      console.log('Reproduced: a delayed Library read blocked subjects and displayed amber results under a changed bark query.');
      return;
    }
    await amber.waitFor();
    await input.fill('bark');
    assert.equal(await amber.count(),0,'editing the query retires old results');
    await submit.tap();
    const subjectResult=sheet.getByRole('link',{name:'Bark notebook'});
    await subjectResult.waitFor();
    await subjectResult.focus();
    releaseCurrent();
    const source=sheet.getByRole('link',{name:/bark source/});
    await source.waitFor();
    assert.equal(await subjectResult.evaluate(el=>el===document.activeElement),true,'late results never replace a focused subject link');
    assert.equal(new URL(await source.getAttribute('href'),origin).searchParams.get('section'),'library');
    const oldReply=page.waitForResponse(r=>r.url().endsWith('/api/concept/sources/search')&&r.request().postDataJSON().query==='amber');
    release();
    await oldReply;
    assert.equal(await amberSource.count(),0,'a prior query cannot populate the current results');
    await input.fill('missing');
    await submit.tap();
    await sheet.getByText(/could not search the Library/).waitFor();
    assert.equal(await source.count(),0);
    await page.keyboard.press('Escape');
    await sheet.waitFor({state:'hidden'});
    assert.equal(await page.locator('.wr-title').textContent(),'The first cup');
    console.log('Touch Find shows independent results, keeps keyboard focus, drops an old query, handles a failed lookup and returns to writing.');
  }finally{
    release();
    releaseCurrent();
    await context.close();
  }
}

async function checkAdvancedReturn({origin,url,devices}){
  for(const [name,device] of [['desktop',{viewport:{width:1280,height:850}}],['keyboard',{viewport:{width:1280,height:850}}],['touch',devices['iPhone 13']]]){
    const context=await browser.newContext({...device,extraHTTPHeaders:headers});
    try{
      await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      const page=await context.newPage();
      await page.route('**/api/study-draft/save',route=>route.abort());
      const draft=page.locator('[data-ed]').nth(18);
      const activate=locator=>device.hasTouch?locator.tap():locator.click();
      await page.goto(url);
      const text=(await draft.evaluate(el=>el.value))+' Unfinished words from the '+name+' desk.';
      await draft.fill(text);
      const position=await draft.evaluate(el=>{
        el.focus({preventScroll:true});
        el.setSelectionRange(11,24,'backward');
        el.scrollIntoView({block:'center'});
        return [Math.round(el.getBoundingClientRect().top),el.selectionStart,el.selectionEnd];
      });
      assert.ok(await page.evaluate(()=>scrollY)>100);
      // The sticky header is the normal path to the corresponding place in Advanced.
      const advancedLink=page.getByRole('link',{name:'Advanced',exact:true});
      if(name==='keyboard'){await advancedLink.focus();await page.keyboard.press('Enter');}
      else await activate(advancedLink);
      await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
      const advanced=await page.evaluate(()=>window.arVersionTwo.landing());
      assert.equal(advanced?.ok,true,JSON.stringify(advanced));
      const front=page.getByRole('link',{name:'Version three',exact:true});
      assert.equal(new URL(await front.getAttribute('href'),origin).hash,new URL(url).hash);
      await activate(front);
      await page.waitForURL(url);
      const returned=await draft.evaluate(el=>{
        const selection=getSelection();
        const backward=el.selectionDirection==='backward'||selection.anchorOffset>selection.focusOffset;
        return [el.value,Math.round(el.getBoundingClientRect().top),el.selectionStart,el.selectionEnd,backward];
      });
      assert.equal(returned[0],text);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.notDeepEqual(returned.slice(1,4),position);
        console.log(name+' Advanced returned to '+returned.slice(1)+' instead of '+position);
      }else{
        assert.ok(Math.abs(returned[1]-position[0])<=1,'the same paragraph stays at its viewport position');
        assert.deepEqual(returned.slice(2),[...position.slice(1),true]);
        console.log(name+' Advanced returned to the exact draft, backward selection and scroll');
      }
    }finally{
      await context.close();
    }
  }
}

async function checkTabIsolation({origin,url}){
  for(const locks of [true,false]){
    const context=await browser.newContext({extraHTTPHeaders:headers});
    try{
      if(!locks)await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
      await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await context.route('**/api/study-draft/save',route=>route.abort());
      const a=await context.newPage();
      const b=await context.newPage();
      await Promise.all([a.goto(url),b.goto(url)]);
      const aDraft=a.locator('[data-ed]').nth(7);
      const bDraft=b.locator('[data-ed]').nth(7);
      const base=await aDraft.evaluate(el=>el.value);
      await bDraft.waitFor();
      await aDraft.fill(base+' First notebook.');
      await bDraft.fill(base+' Second notebook.');
      await Promise.all([a.reload(),b.reload()]);
      const [aWords,bWords]=await Promise.all([aDraft.evaluate(el=>el.value),bDraft.evaluate(el=>el.value)]);
      if(!locks&&process.env.AR_CREATE_EXPECT_BASELINE){
        assert.ok(aWords!==base+' First notebook.'||bWords!==base+' Second notebook.');
        console.log('Two tabs without Web Locks failed to reopen separate words:',aWords,bWords);
      }else{
        assert.equal(aWords,base+' First notebook.');
        assert.equal(bWords,base+' Second notebook.');
        console.log('Each tab restored its own working words '+(locks?'with':'without')+' Web Locks.');
      }
      if(process.env.AR_CREATE_EXPECT_BASELINE)continue;
      const ownSlot=await a.evaluate(()=>{
        const owner=sessionStorage.getItem('ar-v3-write-tab');
        return Object.keys(localStorage).find(key=>key.startsWith('ar-v3-write:')&&JSON.parse(localStorage.getItem(key)).tab===owner);
      });
      assert.ok(ownSlot,'the device still holds a separate crash-recovery candidate');
      if(locks){
        await b.close();
        const recovery=await context.newPage();
        await recovery.goto(origin+'/v3/index.html#/');
        await a.goto(origin+'/v3/index.html#/');
        const held=await recovery.evaluate(key=>new Promise(resolve=>{
          navigator.locks.request('ar-v3-write-lock:'+key,{signal:AbortSignal.timeout(2500)},()=>{
            resolve(true);
            return new Promise(release=>{window.releaseFixtureSlot=release;});
          }).catch(()=>resolve(false));
        }),ownSlot);
        assert.equal(held,true,'an already offered slot is held by another page');
        await a.goto(url);
        assert.equal(await aDraft.evaluate(el=>el.value),base+' First notebook.','a returning tab does not depend on somebody releasing its offered slot');
        await recovery.evaluate(()=>window.releaseFixtureSlot());
        await recovery.close();
      }else{
        await a.evaluate(key=>{
          const scope=key.slice(0,key.lastIndexOf(':'));
          const {privateCopy,retired,...legacy}=JSON.parse(localStorage.getItem(key));
          localStorage.setItem(scope,JSON.stringify(legacy));
          localStorage.removeItem(key);
          sessionStorage.removeItem(scope);
        },ownSlot);
        await a.reload();
        assert.equal(await aDraft.evaluate(el=>el.value),base+' First notebook.','an earlier shared fallback record restores to its original tab');
        await b.reload();
        assert.equal(await bDraft.evaluate(el=>el.value),base+' Second notebook.','a different tab never adopts the shared fallback record');

        const popupEvent=a.waitForEvent('popup');
        await a.evaluate(()=>window.open(location.href,'_blank'));
        const copy=await popupEvent;
        const copyDraft=copy.locator('[data-ed]').nth(7);
        await copyDraft.waitFor();
        await copyDraft.fill(base+' Copied tab, independent words.');
        await Promise.all([copy.reload(),a.reload()]);
        assert.equal(await copyDraft.evaluate(el=>el.value),base+' Copied tab, independent words.');
        assert.equal(await aDraft.evaluate(el=>el.value),base+' First notebook.');
        const sameOwner=await Promise.all([a,copy].map(page=>page.evaluate(()=>sessionStorage.getItem('ar-v3-write-tab'))));
        assert.notEqual(...sameOwner,'an opener’s copied session gets a new device identity');
        await copy.close();
      }
    }finally{
      await context.close();
    }
  }
}

async function checkLocalUndo({origin,url,read}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    const paragraph=page.locator('[data-ed]').nth(18);
    const value=locator=>locator.evaluate(el=>el.value);
    const before=await read();
    await page.goto(url);
    const id=await paragraph.getAttribute('data-ed');
    const original=await value(paragraph);
    const shortcut=process.platform==='darwin'?'Meta':'Control';
    await paragraph.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
    await page.keyboard.insertText(' Unsaved notes.');
    const local=original+' Unsaved notes.';
    assert.equal(await value(paragraph),local);
    const at=original.indexOf(' ',25);
    const inserted=local.slice(0,at)+'\n'+local.slice(at+1);
    await paragraph.evaluate((el,offset)=>el.setSelectionRange(offset,offset+1),at);
    await page.keyboard.press('Shift+Enter');
    assert.equal(await value(paragraph),inserted);
    await page.keyboard.press(shortcut+'+z');
    const undone=await value(paragraph);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.notEqual(undone,local);
      console.log('Baseline native Undo after Shift+Enter left:',JSON.stringify(undone));
      await paragraph.fill(original);
    }else{
      assert.equal(undone,local,'native Undo took out only the new line');
      await page.keyboard.press(shortcut+'+Shift+z');
      assert.equal(await value(paragraph),inserted,'native Redo restores exactly that new line');
      await page.keyboard.press(shortcut+'+z');
    }
    // Replace a selected phrase with a paragraph break, as in a regular editing surface.
    const start=original.indexOf(' potter');
    const end=start+' potter drew'.length;
    assert.ok(start>0);
    const shown=await value(paragraph);
    await paragraph.evaluate((el,[from,to])=>{el.focus();el.setSelectionRange(from,to,'backward');},[start,end]);
    const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await page.keyboard.press('Enter');
    await saved;
    const after=await read();
    const row=after.projection.findIndex(block=>block.id===id);
    assert.equal(after.projection[row].words,shown.slice(0,start));
    assert.equal(after.projection.length,before.projection.length+1);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.match(after.projection[row+1].words,/potter drew/);
      console.log('Baseline paragraph break left the selected phrase in the second paragraph.');
    }else{
      assert.equal(after.projection[row+1].words,shown.slice(end).trimStart());
      const undo=page.waitForResponse(r=>r.url().endsWith('/api/study-draft/undo')&&r.ok());
      await page.locator('[data-wr="undo"]:visible').click();
      await undo;
      assert.equal((await read()).raw,before.raw,'the saved Undo restores the exact durable draft before the split');

      let release;
      const gate=new Promise(resolve=>{release=resolve;});
      let received;
      const firstRequest=new Promise(resolve=>{received=resolve;});
      let first=true;
      await page.route('**/api/study-draft/save',async route=>{
        if(!first){await route.continue();return;}
        first=false;
        const response=await route.fetch();
        received(response.status());
        await gate;
        await route.fulfill({response});
      });
      try{
        await page.waitForFunction(({id,original})=>document.querySelector('[data-ed="'+id+'"]')?.value===original,{id,original});
        const originalRow=page.locator('[data-ed="'+id+'"]');
        const pending=original+' Pending revision.';
        await originalRow.fill(pending);
        await page.locator('.wr-title').click();
        assert.equal(await firstRequest,200);
        await originalRow.evaluate((el,[from,to])=>{el.focus();el.setSelectionRange(from,to,'backward');},[start,end]);
        await page.keyboard.press('Enter');
        await page.keyboard.insertText('A new phrase before');
        const split=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&
          response.request().postDataJSON().operations.some(op=>op.kind==='split')&&response.ok());
        release();
        await split;
        const splitDraft=await read();
        const left=splitDraft.projection.findIndex(block=>block.id===id);
        assert.equal(splitDraft.projection[left].words,pending.slice(0,start));
        assert.equal(splitDraft.projection[left+1].words,'A new phrase before'+pending.slice(end));
      }finally{
        release();
      }
      console.log('Native Undo and Redo keep the exact soft line. Selected words stay removed through immediate and held-save paragraph splits.');
    }
  }finally{
    await context.close();
  }
}

function pauseDraftSaves(server){
  let allowed=false;
  const listeners=server.listeners('request');
  server.removeAllListeners('request');
  const refuse=(request,response)=>{
    if(request.url==='/api/study-draft/save'&&!allowed){
      request.resume();
      response.writeHead(503,{'Content-Type':'application/json'});
      response.end(JSON.stringify({error:'Synthetic save outage'}));
    }else for(const listen of listeners)listen.call(server,request,response);
  };
  server.on('request',refuse);
  return {
    resume(){allowed=true;},
    close(){
      server.off('request',refuse);
      for(const listen of listeners)server.on('request',listen);
    },
  };
}

async function checkStorageFailure({origin,url,read,devices,server}){
  const context=await browser.newContext({...devices['iPhone 13'],extraHTTPHeaders:headers});
  const noLocks=process.argv.includes('--storage-no-locks');
  const totalRevert=process.argv.includes('--storage-total-revert');
  const clipboardFailure=process.argv.includes('--storage-clipboard-refused');
  const saves=pauseDraftSaves(server);
  try{
    await context.addInitScript(noLocks=>{
      if(noLocks)Object.defineProperty(navigator,'locks',{value:undefined});
      window.blockDraftStore={device:false,tab:false,removeDevice:false};
      const remove=Storage.prototype.removeItem;
      Storage.prototype.removeItem=function(key){
        const store=this===localStorage?'removeDevice':'removeTab';
        if(key.startsWith('ar-v3-write:')&&window.blockDraftStore[store])
          throw new DOMException('Synthetic storage failure','QuotaExceededError');
        return remove.call(this,key);
      };
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        const store=this===localStorage?'device':'tab';
        if(key.startsWith('ar-v3-write:')&&window.blockDraftStore[store])throw new DOMException('Synthetic quota','QuotaExceededError');
        return set.call(this,key,value);
      };
      navigator.clipboard.writeText=async text=>{window.fixtureCopied=text;};
    },noLocks);
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    const durable=await read();
    await page.goto(url);
    const rowId=await page.locator('[data-ed]').nth(15).getAttribute('data-ed');
    const paragraph=page.locator('[data-ed="'+rowId+'"]');
    const original=await paragraph.evaluate(el=>el.value);
    if(totalRevert){
      const earlier=original+' A speculative detail that I then removed.';
      await paragraph.fill(earlier);
      const failed=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.status()===503);
      await page.locator('.wr-title').tap();
      await failed;
      await page.evaluate(()=>{window.blockDraftStore={device:true,tab:true,removeDevice:true,removeTab:true};});
      await paragraph.fill(original);
      await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).tap();
      await page.locator('[data-rd-text]').getByText(original,{exact:true}).waitFor();
      const warning=page.locator('[data-rd-unsaved]');
      const warningVisible=await warning.isVisible();
      await page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).tap();
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await paragraph.evaluate(el=>el.value),earlier);
        assert.equal(warningVisible,true);
        console.log('Baseline resurrected intentionally removed words and showed a stale Read warning during total storage failure.');
        return;
      }
      assert.equal(await paragraph.evaluate(el=>el.value),original);
      assert.equal(warningVisible,false);
      await page.evaluate(()=>{window.blockDraftStore={device:false,tab:false,removeDevice:false,removeTab:false};});
      await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).tap();
      await page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).tap();
      await paragraph.waitFor();
      await page.reload();
      assert.equal(await paragraph.evaluate(el=>el.value),original);
      assert.equal((await read()).raw,durable.raw);
      console.log('An intentional revert survived a total storage outage inside the open tab, then stayed reverted after storage recovered.');
      return;
    }
    if(noLocks){
      const newer=original+' The desktop stored the first working paragraph while the tab could not.';
      await page.evaluate(()=>{window.blockDraftStore.tab=true;});
      await paragraph.fill(newer);
      const copied=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('ar-v3-write:')).map(([,record])=>JSON.parse(record)));
      assert.equal(copied.length,1);
      assert.equal(copied[0].edits[0][1],newer);
      await page.reload();
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await paragraph.evaluate(el=>el.value),original);
        console.log('Baseline kept a newer copy on the device but restored the earlier empty tab marker.');
        return;
      }
      assert.equal(await paragraph.evaluate(el=>el.value),newer,'the newest successful copy wins over an earlier clean marker');

      await page.evaluate(()=>{window.blockDraftStore.removeDevice=true;});
      await paragraph.fill(original);
      assert.equal(await paragraph.evaluate(el=>el.value),original);
      const leftover=await page.evaluate(()=>Object.entries(localStorage).filter(([key])=>key.startsWith('ar-v3-write:')).map(([,record])=>JSON.parse(record)));
      assert.equal(leftover[0].edits[0][1],newer,'the synthetic device still holds the older dirty copy');
      await page.reload();
      assert.equal(await paragraph.evaluate(el=>el.value),original,'a newer clean marker does not resurrect intentionally reverted words');
      assert.equal((await read()).raw,durable.raw);
      console.log('No-Web-Locks recovery picks the newer device copy and respects an intentional revert in the tab.');
      return;
    }
    const early=original+' An earlier note.';
    const newer=original+' A newer note kept in just one store.';
    await paragraph.fill(early);
    await page.waitForTimeout(20);
    await page.evaluate(()=>{window.blockDraftStore.tab=true;});
    await paragraph.fill(newer);
    await page.reload();
    const reopened=await paragraph.evaluate(el=>el.value);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(reopened,early,'baseline restores the stale tab copy over the new device copy');
      console.log('Baseline reload picked older words when only the device copy could be updated.');
    }else{
      assert.equal(reopened,newer,'reload chooses the newer working words from the successful store');
    }
    await page.evaluate(()=>{window.blockDraftStore={device:true,tab:true};});
    const last=original+' Final correction, both storage writes refused.';
    await paragraph.fill(last);
    const failed=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.status()===503);
    await page.locator('.wr-title').tap();
    await failed;
    const notice=page.locator('[data-wr-fail]');
    await notice.waitFor({state:'visible'});
    assert.equal(await paragraph.evaluate(el=>el.value),last,'this open editor still holds the exact latest words');
    assert.equal((await read()).raw,durable.raw,'no content reached the server');
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.match(await notice.textContent(),/they are kept on this device/);
      console.log('Baseline told the writer the words were kept even though both writes failed.');
      return;
    }
    await notice.getByText(/Keep this tab open/).waitFor();
    assert.doesNotMatch(await notice.textContent(),/they are kept on this device/);
    const copy=notice.getByRole('button',{name:'Copy all my words'});
    if(clipboardFailure){
      const fields=await page.locator('body > textarea[readonly]').count();
      await page.evaluate(()=>{
        navigator.clipboard.writeText=async()=>{throw new DOMException('Synthetic clipboard denial','NotAllowedError');};
        document.execCommand=()=>{throw new DOMException('Synthetic legacy clipboard denial','NotAllowedError');};
      });
      await copy.press('Enter');
      await page.getByText(/The words could not be copied here/).waitFor();
      assert.equal(await page.locator('body > textarea[readonly]').count(),fields,'a refused copy removes its temporary control');
      assert.equal(await copy.evaluate(el=>document.activeElement===el),true,'a refused copy retains keyboard focus');
      assert.equal(await paragraph.evaluate(el=>el.value),last,'refusing to copy leaves the exact working words open');
      await page.evaluate(()=>{
        document.execCommand=operation=>{
          if(operation!=='copy')return false;
          window.fixtureCopied=document.activeElement.value;
          return true;
        };
      });
      await copy.press('Enter');
      await page.getByText(/Copied all [0-9]+ words/).waitFor();
      assert.equal(await page.locator('body > textarea[readonly]').count(),fields,'a successful fallback removes its temporary control');
      assert.equal(await copy.evaluate(el=>document.activeElement===el),true,'successful fallback retains keyboard focus');
    }else await copy.tap();
    assert.ok((await page.evaluate(()=>window.fixtureCopied)).includes(last),'copy recovers the exact latest visible words');
    await paragraph.evaluate(el=>{
      el.focus({preventScroll:true});
      el.setSelectionRange(7,18,'backward');
      el.scrollIntoView({block:'center'});
    });
    await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).tap();
    await page.locator('[data-rd-text]').getByText(last,{exact:true}).waitFor();
    await page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).tap();
    const returned=await paragraph.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd]);
    if(process.env.AR_CREATE_EXPECT_NO_MEMORY){
      assert.notEqual(returned[0],last);
      console.log('Baseline lost newer words on the Write to Read to Write round trip while storage was unavailable.');
      return;
    }
    assert.deepEqual(returned,[last,7,18],'an open tab keeps its recovery words and selection during a mode switch');
    const retry=notice.getByRole('button',{name:'Try again'});
    await retry.waitFor();
    await page.evaluate(()=>{window.blockDraftStore={device:false,tab:false};});
    saves.resume();
    const success=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await retry.tap();
    await success;
    await page.reload();
    assert.equal(await paragraph.evaluate(el=>el.value),last);
    console.log('A newer partial device copy wins. Total storage failure shows recovery actions, copies the latest words, and retries to an exact saved draft.');
  }finally{
    await context.close();
    saves.close();
  }
}

async function checkMarkdownReturn({origin,url,read,devices}){
  for(const [name,device] of [['desktop',{viewport:{width:1280,height:850}}],['touch',devices['iPhone 13']]]){
    const context=await browser.newContext({...device,extraHTTPHeaders:headers,acceptDownloads:true});
    try{
      await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(7000);
      const activate=locator=>device.hasTouch?locator.tap():locator.click();
      await page.goto(url);
      const id=await page.locator('[data-ed]').nth(18).getAttribute('data-ed');
      const paragraph=page.locator('[data-ed="'+id+'"]');
      const original=await paragraph.evaluate(el=>el.value);
      const words=original+' Saved manuscript for '+name+'.';
      await paragraph.fill(words);
      const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
      await activate(page.locator('.wr-title'));
      await saved;
      const before=await read();
      assert.ok(before.raw.includes(words));
      await paragraph.focus();
      const position=await paragraph.evaluate(el=>{
        el.setSelectionRange(9,22,'backward');
        el.scrollIntoView({block:'center'});
        return Math.round(el.getBoundingClientRect().top);
      });
      await activate(page.getByRole('link',{name:'Advanced',exact:true}));
      await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
      const advanced=await page.evaluate(()=>window.arVersionTwo.landing());
      assert.equal(advanced?.ok,true,JSON.stringify(advanced));
      await activate(page.getByRole('button',{name:'Piece tools',exact:true}));
      const menu=page.getByRole('region',{name:'Piece tools',exact:true});
      const exportDraft=menu.getByRole('button',{name:'Download Markdown',exact:true});
      await exportDraft.waitFor();
      const downloaded=page.waitForEvent('download',{timeout:6500});
      await activate(exportDraft);
      const file=await downloaded;
      assert.match(file.suggestedFilename(),/ - draft\.md$/);
      const raw=fs.readFileSync(await file.path());
      assert.deepEqual(raw,Buffer.from(before.raw),'the downloaded file has the exact saved manuscript bytes');
      assert.equal((await read()).expected.workflow.draft,before.expected.workflow.draft);
      await activate(page.getByRole('link',{name:'Version three',exact:true}));
      await page.waitForURL(url);
      const returned=await paragraph.evaluate(el=>{
        const range=getSelection();
        const backward=el.selectionDirection==='backward'||range.anchorOffset>range.focusOffset;
        return [el.value,Math.round(el.getBoundingClientRect().top),el.selectionStart,el.selectionEnd,backward];
      });
      assert.ok(Math.abs(returned[1]-position)<=1);
      assert.deepEqual([returned[0],...returned.slice(2)],[words,9,22,true]);
      console.log(name+' downloaded exact saved Markdown and returned to the same article and backward selection.');
    }finally{
      await context.close();
    }
  }
}

async function checkSubjectSwitch({origin,url,read,scope,request}){
  await fillDemo(origin,{only:['straw-over-the-rows']});
  const other='demo-straw-over-the-rows';
  const otherProject=await request('/api/subject/standing?parentStudyId='+other);
  const otherScope={bindingId:otherProject.facts.bindingId,parentStudyId:other};
  const otherPiece=otherProject.forms.find(form=>form.kind==='article').id;
  const readOther=()=>request('/api/study-draft/read?'+new URLSearchParams(otherScope));
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const current=page.locator('[data-ed]').nth(18);
    const message=page.locator('#v2-messages').getByText('Split a paragraph.',{exact:true});
    let arrived;
    const pending=new Promise(resolve=>{arrived=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    let hold=true;
    await page.route('**/api/study-draft/save',async route=>{
      const body=route.request().postDataJSON();
      if(!hold||body.bindingId!==scope.bindingId){await route.continue();return;}
      hold=false;
      const response=await route.fetch();
      arrived(response.status());
      await gate;
      await route.fulfill({response});
    });
    await page.goto(url);
    const snap=await read();
    const siblingBefore=await readOther();
    const id=await current.getAttribute('data-ed');
    await current.evaluate(el=>{
      el.focus();
      const at=el.value.indexOf(' ',40);
      el.setSelectionRange(at,at);
    });
    await page.keyboard.press('Enter');
    assert.equal(await pending,200);
    await findWriting(page,origin,otherProject.title,other,otherPiece);
    const sibling=page.locator('[data-ed]').first();
    const siblingWords=await sibling.evaluate(el=>el.value);
    const late=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&
      response.request().postDataJSON().bindingId===scope.bindingId&&response.ok());
    release();
    await late;
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const result=await read();
    assert.equal(result.projection.length,snap.projection.length+1);
    assert.equal(await sibling.evaluate(el=>el.value),siblingWords);
    assert.equal((await readOther()).raw,siblingBefore.raw);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await message.waitFor();
      console.log('Baseline showed one subject’s late Undo in a different subject’s Write screen.');
      return;
    }
    assert.equal(await message.count(),0,'a late old action is not shown in the new subject');
    await findWriting(page,origin,'The first cup',scope.parentStudyId,new URLSearchParams(new URL(url).hash.split('?')[1]).get('piece'));
    await page.locator('[data-ed="'+id+'"]').waitFor();
    const second=page.locator('[data-ed]').nth(20);
    await second.evaluate(el=>{el.focus();const at=el.value.indexOf(' ',40);el.setSelectionRange(at,at);});
    await page.keyboard.press('Enter');
    await message.waitFor();
    await findWriting(page,origin,otherProject.title,other,otherPiece);
    assert.equal(await message.count(),0,'an already shown action leaves with its subject');
    assert.equal((await readOther()).raw,siblingBefore.raw);
    console.log('Both delayed and already visible Undo actions stayed with their original subject.');
  }finally{
    release?.();
    await context.close();
  }
}

async function checkFindReturn({origin,url,read,devices}){
  const phone=process.argv.includes('--find-return-touch');
  const context=await browser.newContext({...phone?devices['iPhone 13']:{viewport:{width:1250,height:800}},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.route('**/api/study-draft/save',route=>route.fulfill({status:503,json:{error:'Synthetic offline save'}}));
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(url);
    const snap=await read();
    const current=page.locator('[data-ed]').nth(19);
    const words=await current.evaluate(el=>el.value)+' My unsaved synthetic words.';
    await current.fill(words);
    await current.evaluate(el=>{
      el.scrollIntoView({block:'center'});
      el.focus({preventScroll:true});
      el.setSelectionRange(9,28,'backward');
    });
    const position=()=>current.evaluate(el=>{
      const selection=getSelection();
      const direction=el.selectionDirection||(selection.anchorOffset>selection.focusOffset?'backward':'forward');
      return [el.value,el.selectionStart,el.selectionEnd,direction,Math.round(el.getBoundingClientRect().top)];
    });
    const before=await position();
    assert.equal(before[3],'backward');
    const launch=page.locator('.v3-band').getByRole('button',{name:'Find',exact:true});
    if(phone)await launch.tap();
    else await page.keyboard.press('Control+k');
    const search=page.getByRole('dialog',{name:'Find'});
    const field=search.getByRole('searchbox');
    await field.waitFor();
    const searchPath=url=>url.pathname==='/api/concept/sources/search';
    let oldOpened;
    const received=new Promise(resolve=>{oldOpened=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const older='Synthetic earlier query',latest='The first cup';
    await page.route(searchPath,async route=>{
      const query=route.request().postDataJSON().query;
      if(query===older){oldOpened();await gate;}
      const then=query===older?'Earlier synthetic source':'Current synthetic source';
      await route.fulfill({status:200,json:{results:[{sourceId:then,title:then,quote:'A synthetic found passage'}]}}).catch(()=>{});
    });
    const submit=async query=>{
      await field.fill(query);
      const button=search.getByRole('button',{name:'Find',exact:true});
      if(phone)await button.tap();
      else await field.press('Enter');
    };
    await submit(older);
    await received;
    await submit(latest);
    const wanted=search.getByRole('link',{name:/Current synthetic source/});
    await wanted.waitFor();
    await search.getByRole('link',{name:latest,exact:true}).waitFor();
    if(!phone)await wanted.focus();
    const oldReturned=page.waitForResponse(response=>searchPath(new URL(response.url()))&&response.request().postDataJSON().query===older);
    release();
    await oldReturned;
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await search.getByText('Earlier synthetic source',{exact:true}).count(),0);
    if(!phone)assert.ok(await wanted.evaluate(el=>document.activeElement===el));
    if(phone)await search.getByRole('button',{name:'Close',exact:true}).tap();
    else await page.keyboard.press('Escape');
    await search.waitFor({state:'hidden'});
    const after=await position();
    assert.deepEqual(after.slice(0,4),before.slice(0,4));
    assert.ok(Math.abs(after[4]-before[4])<=1,JSON.stringify({before,after}));
    if(!phone)assert.ok(await current.evaluate(el=>document.activeElement===el));
    assert.equal((await read()).raw,snap.raw);
    console.log('Find kept the latest exact results and returned to the same unsaved draft, backward selection and scroll.');
  }finally{release?.();await context.close();}
}

async function findWriting(page,origin,title,subject,piece){
  await page.locator('.v3-band').getByRole('button',{name:'Find',exact:true}).click();
  const search=page.getByRole('dialog',{name:'Find'});
  await search.getByRole('searchbox').fill(title);
  await search.getByRole('button',{name:'Find',exact:true}).click();
  await search.getByRole('link',{name:title,exact:true}).click();
  await page.waitForURL('**#/subject/'+subject+'**');
  const entry=page.locator('a[data-subj-handoff="write"][href*="/write/'+subject+'"]:visible').first();
  await entry.click();
  await page.waitForURL(origin+'/v3/index.html#/write/'+subject+'?piece='+encodeURIComponent(piece));
  await page.locator('[data-ed]').first().waitFor();
}

async function checkVersionsExit({origin,url,request}){
  await fillDemo(origin,{only:['straw-over-the-rows']});
  const other='demo-straw-over-the-rows';
  const project=await request('/api/subject/standing?parentStudyId='+other);
  const otherPiece=project.forms.find(form=>form.kind==='article').id;
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const earlier=page.getByRole('dialog',{name:'Earlier versions'});
    const versions=page.getByRole('button',{name:'Versions',exact:true});
    const asidePath=address=>address.pathname==='/api/study-draft/set-aside/list';
    const gate=new Promise(resolve=>{release=resolve;});
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    let hold=true;
    await page.route(asidePath,async route=>{
      if(hold){hold=false;await gate;}
      await route.continue();
    });
    const pending=page.waitForRequest(request=>asidePath(new URL(request.url())));
    await versions.click();
    const old=await pending;
    await findWriting(page,origin,project.title,other,otherPiece);
    const late=page.waitForResponse(response=>response.url()===old.url());
    release();
    await late;
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await earlier.waitFor();
      console.log('Baseline opened an earlier subject’s Versions dialog over the current article.');
      return;
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await earlier.count(),0);
    await versions.click();
    await earlier.waitFor();
    assert.equal(await earlier.count(),1);
    const advanced=earlier.getByRole('link',{name:'Open in Advanced',exact:true});
    const target=new URL(await advanced.getAttribute('href'),origin);
    assert.equal(target.searchParams.get('subject'),other);
    assert.equal(target.searchParams.get('piece'),otherPiece);
    await page.goBack();
    await earlier.waitFor({state:'detached'});
    console.log('A late earlier-versions reply stays off the next article, and back closes the current dialog.');
  }finally{
    release?.();
    await context.close();
  }
}

async function checkHistoryOrdering({origin,url,read,scope,request}){
  const original=await read();
  const id=original.projection.find(row=>row.words.includes('Notebook paragraph 10.')).id;
  const versions=[];
  let prior=original;
  for(const word of ['first','second','third']){
    const operationId=crypto.randomUUID();
    const row=prior.projection.find(row=>row.id===id);
    const text='The '+word+' saved revision of the blue teacup.';
    const next=await request('/api/study-draft/save',{...scope,operationId,expected:prior.expected,operations:[
      {kind:'text',id,from:0,to:row.words.length,insert:text,seenBlockHash:row.blockHash},
    ]});
    versions.push({operationId,text,raw:next.raw});
    prior=next;
  }
  const [first,second,third]=versions;
  const group={rootBindingId:scope.bindingId,parentStudyId:scope.parentStudyId};
  const outputs=await request('/api/study/outputs?'+new URLSearchParams(group));
  const sibling=(await request('/api/study/outputs/create',{...group,kind:'article',sourceBindingId:scope.bindingId,
    expectedNative:prior.expected,expectedOutput:outputs.expectedOutput,operationId:crypto.randomUUID()})).view;
  const siblingScope={...scope,bindingId:sibling.wordOwner.bindingId};
  const readSibling=()=>request('/api/study-draft/read?'+new URLSearchParams(siblingScope));
  const siblingBefore=await readSibling();
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const paragraph=page.locator('[data-ed="'+id+'"]');
    await page.goto(url);
    assert.equal(await paragraph.evaluate(el=>el.value),third.text);
    await paragraph.evaluate(el=>{
      el.focus({preventScroll:true});
      el.setSelectionRange(6,15,'backward');
      el.scrollIntoView({block:'center'});
    });
    await page.getByRole('button',{name:'Versions',exact:true}).click();
    await page.getByRole('dialog',{name:'Earlier versions'}).getByRole('link',{name:'Open in Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    const landing=await page.evaluate(()=>window.arVersionTwo.landing());
    assert.equal(landing?.ok,true,JSON.stringify(landing));
    const drawer=page.locator('#wbf-drawer[data-tool="history"]');
    const showHistory=async()=>{
      if(await drawer.isVisible())return;
      await page.getByRole('button',{name:'Piece tools',exact:true}).click();
      await page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'History',exact:true}).click();
      await drawer.waitFor();
    };
    await showHistory();
    const preview=version=>drawer.locator('[data-draft-action="preview:'+version.operationId+'"]');
    const selected=drawer.locator('.draft-version-selected');
    const previewPath=address=>address.pathname.endsWith('/history-preview');
    const firstRead=req=>previewPath(new URL(req.url()))&&req.postDataJSON()?.versionOperationId===first.operationId;
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route(previewPath,async route=>{if(firstRead(route.request()))await gate;await route.continue();});
    const pending=page.waitForRequest(firstRead);
    await preview(first).click();
    await pending;
    await preview(second).click();
    await selected.getByText(second.text,{exact:true}).waitFor();
    const late=page.waitForResponse(result=>firstRead(result.request()));
    release();
    await late;
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await selected.getByText(first.text,{exact:true}).waitFor();
      console.log('Baseline replaced the selected revision with the earlier click after its response arrived.');
      return;
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await selected.getByText(second.text,{exact:true}).count(),1);
    assert.equal((await read()).raw,third.raw,'reviewing historical words does not edit the saved article');
    const switchArticle=async bindingId=>{
      const inactive=page.getByRole('navigation',{name:'Actual pieces'}).locator('.cp-tab:not([aria-current])')
        .and(page.getByRole('button',{name:'Article',exact:true}));
      try{
        await inactive.click({timeout:advancedReadyTimeout});
        await page.waitForFunction(id=>window.studyDraft?.currentBinding()?.id===id,bindingId,{timeout:advancedReadyTimeout});
      }catch(error){
        const screen=await page.evaluate(()=>({
          binding:window.studyDraft?.currentBinding()?.id,
          pieces:[...document.querySelectorAll('.cp-tabs .cp-tab')].map(tab=>[tab.textContent,tab.title,tab.getAttribute('aria-current')]),
          selectedVersion:document.querySelector('.draft-version-selected p')?.textContent,
          status:[...document.querySelectorAll('.cp-status,[data-draft-status],[data-draft-error]')].filter(el=>el.innerText.trim()).map(el=>el.innerText)
        }));
        throw new Error('Could not switch to '+bindingId+' '+JSON.stringify(screen),{cause:error});
      }
    };
    await switchArticle(siblingScope.bindingId);
    await showHistory();
    if(process.env.AR_CREATE_EXPECT_HISTORY_OWNER){
      await selected.getByText(second.text,{exact:true}).waitFor();
      console.log('Baseline showed a sibling article the history comparison from the original article.');
      return;
    }
    assert.equal(await selected.count(),0,'a sibling article never displays another owner’s historical words');
    assert.equal(await drawer.getByRole('button',{name:'Restore this version',exact:true}).count(),0);
    assert.equal((await readSibling()).raw,siblingBefore.raw);
    await switchArticle(scope.bindingId);
    await showHistory();
    await selected.getByText(second.text,{exact:true}).waitFor();
    const restored=page.waitForResponse(result=>result.url().endsWith('/api/study-draft/history-restore')&&result.ok());
    await drawer.getByRole('button',{name:'Restore this version',exact:true}).click();
    await restored;
    const after=await read();
    assert.equal(after.raw,second.raw);
    assert.ok(after.history.some(entry=>entry.operationId===third.operationId),'restoring creates a new revision and retains the newer one');
    const undone=page.waitForResponse(result=>result.url().endsWith('/api/study-draft/undo')&&result.ok());
    await drawer.getByRole('button',{name:'Undo saved edit',exact:true}).click();
    await undone;
    assert.equal((await read()).raw,third.raw,'Undo on the restore gives back the exact previously saved bytes');
    await page.getByRole('link',{name:'Version three',exact:true}).click();
    await page.waitForURL(url);
    const returned=await paragraph.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,getSelection().anchorOffset>getSelection().focusOffset]);
    assert.deepEqual(returned,[third.text,6,15,true]);
    console.log('History kept the last chosen revision with its article, restored only that snapshot, and Undo and return kept the exact draft and selection.');
  }finally{
    release?.();
    await context.close();
  }
}

async function checkLongHistory({origin,url,read,scope,request,devices}){
  const touch=process.argv.includes('--history-long-touch');
  const resume=process.argv.includes('--history-long-resume');
  const unavailable=process.argv.includes('--history-long-unavailable');
  const before=await read(),sample=before.projection.find(row=>row.words.startsWith('Notebook paragraph 15.'));
  const versions=[];
  let prior=before;
  const manuscriptRow=draft=>draft.projection.find(row=>row.id===sample.id);
  for(let i=1;i<=(resume||unavailable?2:18);i++){
    const operationId=crypto.randomUUID(),row=manuscriptRow(prior);
    const words=sample.words+' A synthetic version from writing session '+i+'.';
    prior=await request('/api/study-draft/save',{...scope,operationId,expected:prior.expected,
      operations:[{kind:'text',id:row.id,from:0,to:row.words.length,insert:words,seenBlockHash:row.blockHash}]});
    versions.push({operationId,words});
  }
  const context=await browser.newContext({...touch?devices['iPhone 13']:{viewport:{width:1240,height:720}},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(10000);
    const activate=control=>touch?control.tap():control.press('Enter');
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await activate(page.getByRole('link',{name:'Advanced',exact:true}));
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    await activate(page.getByRole('button',{name:'Piece tools',exact:true}));
    await activate(page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'History',exact:true}));
    const drawer=page.locator('#wbf-drawer[data-tool="history"]');
    const preview=version=>drawer.locator('[data-draft-action="preview:'+version.operationId+'"]');
    for(const version of versions)assert.equal(await preview(version).count(),1);
    const comparison=drawer.getByRole('region',{name:'Version comparison'});
    const title=comparison.getByRole('heading',{name:'Compare versions',exact:true});
    const selectedWords=comparison.locator('.draft-version-selected');
    const visible=()=>title.evaluate(node=>{
      const rect=node.getBoundingClientRect(),frame=node.closest('.dr-body').getBoundingClientRect();
      return rect.top>=Math.max(0,frame.top)-1&&rect.bottom<=Math.min(innerHeight,frame.bottom)+1;
    });
    if(unavailable){
      const explanation='This saved version has no exact correspondence proof.';
      await activate(preview(versions[0]));
      await selectedWords.getByText(versions[0].words,{exact:true}).waitFor();
      const historyRead=url=>url.pathname==='/api/study-draft/history-preview';
      await page.route(historyRead,route=>route.fulfill({status:409,json:{error:explanation}}),{times:1});
      await activate(preview(versions[1]));
      await comparison.waitFor({state:'detached'});
      const failure=drawer.getByText(explanation,{exact:true});
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await failure.isVisible(),false);
        assert.equal(await drawer.getByRole('button',{name:'Restore this version',exact:true}).count(),0);
        console.log('Baseline History silently removed the previous comparison without explaining the refused version.');
        return;
      }
      await failure.waitFor();
      assert.equal(await drawer.getByRole('button',{name:'Restore this version',exact:true}).count(),0);
      await activate(preview(versions[1]));
      await selectedWords.getByText(versions[1].words,{exact:true}).waitFor();
      assert.equal(await failure.isVisible(),false);
      assert.equal((await read()).raw,prior.raw);
      console.log('History explained an unavailable version and let Retry open only the exact chosen snapshot.');
      return;
    }
    if(resume){
      const historyRead=url=>url.pathname==='/api/study-draft/history-preview';
      let requested;
      const held=new Promise(resolve=>{requested=resolve;});
      const gate=new Promise(resolve=>{release=resolve;});
      await page.route(historyRead,async route=>{
        requested();
        await gate;
        await route.continue();
      },{times:1});
      await activate(preview(versions[0]));
      await held;
      const writing=page.locator('#manuscript [data-block="'+sample.id+'"]');
      await writing.evaluate(el=>{
        el.scrollIntoView({block:'center'});
        el.closest('#manuscript').focus({preventScroll:true});
        getSelection().setBaseAndExtent(el.firstChild,18,el.firstChild,7);
      });
      const position=()=>writing.evaluate(el=>{
        const selection=getSelection(),editor=el.closest('#manuscript');
        return [document.activeElement===editor,selection.anchorNode===el.firstChild,selection.anchorOffset,selection.focusOffset,Math.round(el.getBoundingClientRect().top)];
      });
      const priorPosition=await position();
      assert.deepEqual(priorPosition.slice(0,4),[true,true,18,7]);
      release();
      await selectedWords.getByText(versions[0].words,{exact:true}).waitFor();
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.notDeepEqual(await position(),priorPosition);
        console.log('Baseline History reply replaced the open editor and lost the selection after the writer returned to it.');
        return;
      }
      assert.deepEqual(await position(),priorPosition);
      assert.equal((await read()).raw,prior.raw);
      console.log('A delayed History preview updated the comparison without disturbing the active editor or its exact selection.');
      return;
    }
    await activate(preview(versions.at(-2)));
    await selectedWords.getByText(versions.at(-2).words,{exact:true}).waitFor();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(await visible(),false);
      console.log('Baseline long History opened a chosen snapshot below the drawer viewport without moving focus there.');
      return;
    }
    await title.waitFor();
    assert.equal(await visible(),true);
    if(!touch)assert.equal(await title.evaluate(node=>node===document.activeElement),true);
    await activate(preview(versions[0]));
    await selectedWords.getByText(versions[0].words,{exact:true}).waitFor();
    assert.equal(await visible(),true);
    const initialPreview=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/study-draft/history-preview'&&response.request().postDataJSON()?.position==='before');
    await activate(drawer.getByRole('button',{name:'Preview initial writing',exact:true}));
    const opened=await initialPreview;
    assert.ok(opened.ok(),await opened.text());
    const initial=await opened.json();
    const oldest=prior.history.find(entry=>entry.state==='committed'&&entry.beforeHash);
    assert.equal(initial.versionOperationId,oldest.operationId);
    const selected=comparison.locator('.draft-version-selected .draft-context-words');
    const firstWords=initial.projection.find(row=>row.safe&&row.words.trim())?.words;
    if(firstWords)await selected.getByText(firstWords,{exact:true}).waitFor();
    else assert.equal((await selected.innerText()).replace(/\s+/g,' ').trim(),initial.raw.replace(/\s+/g,' ').trim());
    assert.equal(await visible(),true);
    assert.equal((await read()).raw,prior.raw);
    console.log('Long History exposed every saved version, reached the exact comparison, and kept saved manuscript bytes intact.');
  }finally{release?.();await context.close();}
}

async function checkAdvancedIME({origin,url,read,scope,request}){
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const keyboard=await context.newCDPSession(page);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    const landed=await page.evaluate(()=>window.arVersionTwo.landing());
    assert.equal(landed?.ok,true,JSON.stringify(landed));
    const before=await read();
    const row=before.projection.find(block=>block.words.includes('Notebook paragraph 10.'));
    const paragraph=page.locator('#manuscript [data-block="'+row.id+'"]');
    const caret=()=>paragraph.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      const range=document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const selection=getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    const isSave=req=>req.url().endsWith('/api/study-draft/save');
    const saves=[];
    page.on('request',req=>{if(isSave(req))saves.push(req.postDataJSON());});
    await caret();
    await keyboard.send('Input.imeSetComposition',{text:'にほん',selectionStart:3,selectionEnd:3});
    assert.equal(await paragraph.textContent(),row.words+'にほん');
    await page.waitForTimeout(2100);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.ok(saves.length>0,'baseline sent an uncommitted IME conversion from Advanced');
      assert.equal((await read()).projection.find(block=>block.id===row.id).words,row.words+'にほん');
      console.log('Baseline Advanced sent provisional Japanese text while the native conversion was still open.');
      return;
    }
    assert.equal(saves.length,0,'preedit does not start a working-copy save');
    assert.equal((await read()).raw,before.raw);
    await keyboard.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
    await page.waitForTimeout(1700);
    assert.equal(await paragraph.textContent(),row.words);
    assert.equal(saves.length,0,'cancel never writes the preview');

    await caret();
    await keyboard.send('Input.imeSetComposition',{text:'にほん',selectionStart:3,selectionEnd:3});
    const committed=page.waitForResponse(response=>isSave(response.request())&&response.ok());
    await keyboard.send('Input.insertText',{text:'日本'});
    await committed;
    assert.equal((await read()).projection.find(block=>block.id===row.id).words,row.words+'日本');

    await caret();
    await keyboard.send('Input.imeSetComposition',{text:'ご',selectionStart:1,selectionEnd:1});
    const remote=await read();
    const other=remote.projection.find(block=>block.id!==row.id&&block.safe&&block.words.startsWith('Notebook paragraph '));
    const added=' An independent edit from the other desk.';
    await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:remote.expected,operations:[
      {kind:'text',id:other.id,from:other.words.length,to:other.words.length,insert:added,seenBlockHash:other.blockHash},
    ]});
    await page.waitForTimeout(400);
    assert.equal(await paragraph.textContent(),row.words+'日本ご','an incoming revision leaves the composing passage alone');
    await keyboard.send('Input.insertText',{text:'語'});
    await page.waitForFunction(()=>document.querySelector('[data-draft-status]')?.textContent.includes('Newer version'));
    assert.equal(await paragraph.textContent(),row.words+'日本語','the committed buffer survives the stale-revision warning');
    assert.equal((await read()).projection.find(block=>block.id===row.id).words,row.words+'日本');
    await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().click();
    const recovery=page.locator('#draft-recovery-task');
    await recovery.getByRole('heading',{name:'Recover writing',exact:true}).waitFor();
    const saved=page.waitForResponse(response=>isSave(response.request())&&response.ok());
    await recovery.getByRole('button',{name:'Keep mine',exact:true}).click();
    await saved;
    const result=await read();
    assert.equal(result.projection.find(block=>block.id===row.id).words,row.words+'日本語');
    assert.equal(result.projection.find(block=>block.id===other.id).words,other.words+added);
    console.log('Advanced kept pending and canceled conversion out of saved words and preserved committed text beside an independent edit.');
  }finally{
    await context.close();
  }
}

async function checkNewParagraphReload({origin,url,read,scope,devices}){
  const submitted='An invented new paragraph waiting for its save receipt.';
  const latest=submitted+' These later words must stay in the same paragraph.';
  const context=await browser.newContext({...devices['iPhone 13'],extraHTTPHeaders:headers});
  await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    const before=await read(),requests=[];
    await page.route('**/api/study-draft/save',async route=>{
      const request=route.request().postDataJSON();
      requests.push(request);
      if(requests.length>1){await route.continue();return;}
      const response=await route.fetch();
      held.resolve(response.status());
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    });
    await page.goto(url);
    const tail=page.locator('[data-ed]').last();
    assert.equal(await tail.evaluate(el=>el.value),'');
    const id=await tail.getAttribute('data-ed');
    const paragraph=page.locator('[data-ed="'+id+'"]');
    const path='ar-v3-write:'+scope.bindingId;
    await paragraph.fill(submitted);
    await page.locator('.wr-title').tap();
    const retry=page.waitForResponse(reply=>reply.url().endsWith('/api/study-draft/save')&&
      reply.request().postDataJSON().operations.some(op=>op.id===id&&op.kind==='text'));
    assert.equal(await Promise.race([held.promise,retry.then(reply=>reply.status())]),200);
    assert.equal(requests[0].operations.find(op=>op.kind==='insert')?.id,id);
    const inflight=await read();
    assert.equal(inflight.projection.find(row=>row.id===id)?.words,submitted);
    await paragraph.fill(latest);
    const ownSlot=await page.evaluate(path=>sessionStorage.getItem(path+':device-slot'),path);
    assert.ok(ownSlot);
    assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key))?.added.at(-1)?.text,ownSlot),latest);
    await page.reload();
    release.resolve();
    assert.equal(await paragraph.evaluate(el=>el.value),latest);
    assert.ok((await retry).ok());
    const final=await read();
    assert.equal(final.projection.find(row=>row.id===id)?.words,latest);
    assert.equal(final.projection.filter(row=>row.words.includes(submitted)).length,1);
    assert.equal(final.projection.length,before.projection.length+1);
    await page.locator('[data-wr-saved]').getByText(/^Saved/).waitFor({state:'attached'});
    const remaining=await page.evaluate(path=>Object.keys(localStorage).filter(key=>key===path||key.startsWith(path+':')),path);
    assert.deepEqual(remaining,[],'the acknowledged draft no longer leaves a retired private recovery slot');
    assert.equal(requests.length,2);
    console.log('A touch reload without Web Locks kept the new paragraph and later words once, and retired the exact old recovery slot.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkInterruptedSave({origin,url,read,request,scope}){
  const split=process.argv.includes('--stale-reload-split');
  const sameTab=split||process.argv.includes('--stale-reload');
  const overlap=sameTab||process.argv.includes('--crash-overlap');
  const other=process.argv.includes('--crash-other');
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release,discarded=false;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const original=await context.newPage();
    original.setDefaultTimeout(7500);
    let arrived;
    const sent=new Promise(resolve=>{arrived=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const requests=[];
    await original.route('**/api/study-draft/save',async route=>{
      if(requests.length){await route.continue();return;}
      requests.push(route.request().postDataJSON());
      const response=await route.fetch();
      arrived(response.status());
      await gate;
      if(!discarded)await route.fulfill({response});
    });
    await original.goto(url);
    const id=await original.locator('[data-ed]').nth(17).getAttribute('data-ed');
    const paragraph=original.locator('[data-ed="'+id+'"]');
    const base=await paragraph.evaluate(el=>el.value);
    const submitted=base+' This much reached the app.';
    const suffix=' These exact final words were typed before the renderer stopped.';
    const latest=submitted+suffix;
    await paragraph.fill(submitted);
    if(split){
      await paragraph.evaluate(el=>{const at=el.value.indexOf(' ',42)+1;el.setSelectionRange(at,at);});
      await original.keyboard.press('Enter');
    }else await original.locator('.wr-title').click();
    assert.equal(await sent,200);
    const acknowledged=await read();
    const recoveredId=split?requests[0].operations.find(op=>op.kind==='split').newId:id;
    const acknowledgedWords=acknowledged.projection.find(row=>row.id===recoveredId).words;
    const recoveredWords=acknowledgedWords+suffix;
    await paragraph.evaluate(el=>{
      el.focus({preventScroll:true});
      el.setSelectionRange(el.value.length,el.value.length);
    });
    await original.keyboard.insertText(suffix);
    assert.equal(await paragraph.evaluate(el=>el.value),latest);
    assert.equal((await read()).raw,acknowledged.raw);
    if(!sameTab){
      const controller=await context.newCDPSession(original);
      const crash=original.waitForEvent('crash');
      void controller.send('Page.crash').catch(()=>{});
      await crash;
      discarded=true;
      release();
      await original.close();
    }
    let coincident;
    if(overlap||other){
      const before=await read();
      const edited=before.projection.find(row=>overlap?row.id===recoveredId:row.safe!==false&&row.id!==id&&row.words.includes('Notebook paragraph'));
      assert.ok(edited,'the fixture keeps the exact paragraph changed elsewhere');
      const after='An independent saved detail. '+edited.words;
      await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:before.expected,
        operations:[{kind:'text',id:edited.id,from:0,to:0,insert:'An independent saved detail. ',seenBlockHash:edited.blockHash}]});
      coincident={id:edited.id,after};
    }
    if(sameTab){
      const unauthorized=process.env.AR_CREATE_EXPECT_BASELINE
        ?original.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok())
        :null;
      const inspected=split?original.waitForResponse(response=>response.url().endsWith('/api/study-draft/history-preview')&&
        response.request().postDataJSON()?.versionOperationId===requests[0].operationId):null;
      await original.reload();
      discarded=true;
      release();
      if(inspected){
        const reply=await inspected;
        assert.ok(reply.ok(),await reply.text());
        assert.equal((await reply.json()).hash,acknowledged.expected.workflow.draft);
      }
      if(unauthorized){
        await unauthorized;
        assert.equal((await read()).projection.find(row=>row.id===id).words,latest);
        console.log('Baseline same-tab reload saved over the independent overlapping edit before the author chose a version.');
      }else{
        const versions=original.locator('[data-row="'+recoveredId+'"] .wr-two');
        await versions.waitFor();
        assert.deepEqual(await versions.locator('.wr-vt').allTextContents(),[coincident.after,recoveredWords]);
        assert.equal((await read()).projection.find(row=>row.id===recoveredId).words,coincident.after);
        console.log((split?'Split recovery':'Reload')+' retained the exact local version and the overlapping saved version until an explicit decision.');
      }
      return;
    }
    const replacement=await context.newPage();
    replacement.setDefaultTimeout(8500);
    await replacement.goto(url);
    const recovered=replacement.locator('[data-wr-side="recovered"]:visible');
    await recovered.waitFor();
    assert.equal(await replacement.locator('.wr-rec').textContent(),latest);
    const diskWords=overlap?coincident.after:acknowledgedWords;
    assert.equal((await read()).projection.find(row=>row.id===id).words,diskWords,'recovery is offered without saving over the current draft');
    const putBack=recovered.getByRole('button',{name:'Put them back',exact:true});
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await putBack.click();
      await replacement.locator('[data-row="'+id+'"] .wr-two').waitFor();
      assert.equal((await read()).projection.find(row=>row.id===id).words,submitted);
      console.log('Baseline falsely treated the crashed tab’s own completed save as another writer after Put them back.');
      return;
    }
    if(overlap){
      await putBack.click();
      const versions=replacement.locator('[data-row="'+id+'"] .wr-two');
      await versions.getByText(coincident.after,{exact:true}).waitFor();
      await versions.getByText(latest,{exact:true}).waitFor();
      assert.equal((await read()).projection.find(row=>row.id===id).words,coincident.after);
      console.log('A truly overlapping later save remains an explicit choice after renderer crash.');
      return;
    }
    const saved=replacement.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await putBack.click();
    await saved;
    const final=await read();
    assert.equal(final.projection.find(row=>row.id===id).words,latest);
    assert.equal(final.projection.filter(row=>row.words.includes('These exact final words')).length,1);
    if(other)assert.equal(final.projection.find(row=>row.id===coincident.id).words,coincident.after);
    assert.equal(final.history.filter(entry=>entry.operationId===requests[0].operationId).length,1);
    await replacement.reload();
    assert.equal(await replacement.locator('[data-ed="'+id+'"]').evaluate(el=>el.value),latest);
    assert.equal(await recovered.count(),0);
    console.log('A real Chromium renderer crash preserved pending words after a committed, unanswered save; explicit recovery saved them once.');
  }finally{
    discarded=true;
    release?.();
    await context.close();
  }
}

async function checkPresenceLateExit({origin,url,scope,request,server}){
  const loseReply=process.argv.includes('--presence-late-exit-lost');
  const context=await browser.newContext({extraHTTPHeaders:headers});
  const saves=pauseDraftSaves(server);
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const binding={kind:'draft',id:scope.bindingId};
    const status=()=>request('/api/presence?'+new URLSearchParams(binding));
    const other='fixture-other-writing';
    await request('/api/presence',{stage:'Write',scope:binding,dirty:true,sequence:1,session:other});
    let delayedSession;
    await page.route(address=>address.pathname==='/api/presence',async route=>{
      if(route.request().method()==='POST'){
        const body=route.request().postDataJSON();
        if(body.dirty&&!delayedSession){
          delayedSession=body.session;
          held.resolve();
          await release.promise;
          if(loseReply){
            const response=await route.fetch();
            assert.ok(response.ok());
            await route.fulfill({status:503,json:{error:'The invented reply was lost'}});
            return;
          }
        }
      }
      await route.continue().catch(()=>{});
    });
    const report=reply=>reply.url().endsWith('/api/presence')&&reply.request().method()==='POST';
    const leaving=reply=>report(reply)&&reply.ok()&&reply.request().postDataJSON().leaving===true;
    const dirty=page.waitForResponse(reply=>report(reply)&&reply.status()===(loseReply?503:200)&&reply.request().postDataJSON().dirty===true);
    await page.goto(url);
    const editor=page.locator('[data-ed]').nth(10);
    const words=(await editor.evaluate(el=>el.value))+' This unsaved sentence belonged to the previous writer.';
    await editor.fill(words);
    await Promise.race([held.promise,dirty]);
    const firstExit=page.waitForResponse(leaving);
    await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).click();
    await page.locator('[data-rd-text]').getByText(words,{exact:true}).waitFor();
    await firstExit;
    assert.deepEqual((await status()).presence.map(record=>record.session),[other]);
    const finalExit=process.env.AR_CREATE_EXPECT_BASELINE?null:page.waitForResponse(leaving);
    release.resolve();
    await dirty;
    if(!finalExit){
      assert.ok((await status()).presence.some(record=>record.session===delayedSession&&record.dirty));
      console.log('Baseline reported new unsaved writing for an editor after its writer had left.');
      return;
    }
    await finalExit;
    assert.deepEqual((await status()).presence.map(record=>record.session),[other]);
    console.log('A late status from the departed writer cleared only that writer’s session while the other tab stayed active.');
  }finally{
    release.resolve();
    saves.close();
    await context.close();
  }
}

async function checkPresenceRecovery({origin,url,scope,read,request,server,devices}){
  const context=await browser.newContext({...devices['iPhone 13'],extraHTTPHeaders:headers});
  const saves=pauseDraftSaves(server);
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const reports=[];
    await page.route(address=>address.pathname==='/api/presence',route=>{
      if(route.request().method()!=='POST')return route.continue();
      const body=route.request().postDataJSON();
      reports.push(body);
      if(reports.length===1||(!body.dirty&&!reports.slice(0,-1).some(report=>!report.dirty)))
        return route.fulfill({status:503,json:{error:'An invented connection interruption'}});
      return route.continue();
    });
    const status=()=>request('/api/presence?'+new URLSearchParams({kind:'draft',id:scope.bindingId}));
    const response=(dirty,status)=>page.waitForResponse(reply=>reply.url().endsWith('/api/presence')&&
      reply.request().method()==='POST'&&reply.request().postDataJSON().dirty===dirty&&reply.status()===status);
    await page.goto(url);
    const editor=page.locator('[data-ed]').nth(10);
    const id=await editor.getAttribute('data-ed');
    const original=await editor.evaluate(el=>el.value);
    const first=original+' An unsaved sentence while the connection is unavailable.';
    const latest=first+' This next sentence was typed after the connection returned.';
    const unavailable=response(true,503);
    await editor.fill(first);
    await unavailable;
    assert.equal((await status()).presence.length,0);
    const returned=process.env.AR_CREATE_EXPECT_BASELINE?null:response(true,200);
    await editor.fill(latest);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(reports.length,1);
      assert.equal((await status()).presence.length,0);
      console.log('Baseline stopped reporting unsaved writing after one temporary connection failure.');
      return;
    }
    await returned;
    const active=(await status()).presence;
    assert.ok(active.some(record=>record.actor==='human:adrian'&&record.dirty&&record.stage==='Write'));
    const unavailableClear=response(false,503);
    saves.resume();
    await page.locator('.wr-title').tap();
    await unavailableClear;
    assert.equal((await read()).projection.find(row=>row.id===id).words,latest);
    assert.ok((await status()).presence.some(record=>record.dirty));
    const cleared=response(false,200);
    await context.setOffline(true);
    await context.setOffline(false);
    await cleared;
    assert.equal((await status()).presence.some(record=>record.dirty),false);
    assert.ok(reports.every(report=>report.scope.id===scope.bindingId&&report.scope.kind==='draft'));
    console.log('Writing status resumed for the exact draft after the connection returned and cleared after the saved words were confirmed.');
  }finally{
    saves.close();
    await context.close();
  }
}

async function checkTabAdvisory({origin,url,read,devices}){
  for(const [name,device,memoryOnly] of [['keyboard',{viewport:{width:1280,height:850}},false],['touch',devices['iPhone 13'],true]]){
    const context=await browser.newContext({...device,extraHTTPHeaders:headers});
    try{
      await context.addInitScript(blockBoth=>{
        const set=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(key.startsWith('ar-v3-write:')&&(this===localStorage||blockBoth))throw new DOMException('Synthetic quota','QuotaExceededError');
          return set.call(this,key,value);
        };
      },memoryOnly);
      await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      const page=await context.newPage();
      page.setDefaultTimeout(7500);
      await page.route('**/api/study-draft/save',route=>route.abort());
      const go=async mode=>{
        const link=page.locator('.wr-seg').getByRole('link',{name:mode,exact:true});
        if(device.hasTouch)await link.tap();
        else{await link.focus();await page.keyboard.press('Enter');}
      };
      const before=await read();
      await page.goto(url);
      const editable=page.locator('[data-ed]').nth(17);
      await editable.waitFor({timeout:25000});
      const id=await editable.getAttribute('data-ed');
      const paragraph=page.locator('[data-ed="'+id+'"]');
      const saved=await paragraph.evaluate(el=>el.value);
      const words=saved+' Draft words kept with the '+name+' session.';
      await paragraph.fill(words);
      await go('Check');
      await page.locator('[data-ck-work]').waitFor({timeout:25000});
      const advisory=page.getByText(/A check covers the saved draft only/);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await advisory.count(),0);
        console.log(name+' baseline Check omitted the saved-only warning for local working words.');
      }else{
        await advisory.waitFor();
        if(shots){
          fs.mkdirSync(shots,{recursive:true});
          await page.screenshot({path:path.join(shots,'tab-advisory-'+name+'.png')});
        }
      }
      await go('Read');
      await page.locator('[data-rd-text]').getByText(saved,{exact:true}).waitFor();
      assert.equal(await page.locator('[data-rd-text]').getByText(words,{exact:true}).count(),0);
      const readWarning=page.getByText(/This page shows the saved version/);
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await readWarning.count(),0);
        console.log(name+' baseline Read omitted the saved-only warning for local working words.');
      }else await readWarning.waitFor();
      await go('Write');
      assert.equal(await paragraph.evaluate(el=>el.value),words);
      assert.equal((await read()).raw,before.raw);
      if(!process.env.AR_CREATE_EXPECT_BASELINE)console.log(name+' Check and Read labeled saved words while Write kept the exact working copy.');
    }finally{
      await context.close();
    }
  }
}

async function checkIMEOnSplit({origin,url,read}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release,discarded=false;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const keyboard=await context.newCDPSession(page);
    const gate=new Promise(resolve=>{release=resolve;});
    let arrived;
    const pending=new Promise(resolve=>{arrived=resolve;});
    const requests=[];
    const savePath=address=>address.pathname==='/api/study-draft/save';
    await page.route(savePath,async route=>{
      const body=route.request().postDataJSON();
      requests.push(body);
      if(requests.length>1){await route.continue();return;}
      const response=await route.fetch();
      arrived(response.status());
      await gate;
      if(!discarded)await route.fulfill({response});
    });
    await page.goto(url);
    const id=await page.locator('[data-ed]').nth(16).getAttribute('data-ed');
    const editor=page.locator('[data-ed="'+id+'"]');
    const initial=await read();
    const original=await editor.evaluate(el=>el.value);
    const at=original.indexOf(' ',45)+1;
    await editor.evaluate((el,at)=>{el.focus();el.setSelectionRange(at,at);},at);
    await page.keyboard.press('Enter');
    assert.equal(await pending,200);
    const split=requests[0].operations.find(op=>op.kind==='split');
    const committed=await read();
    const left=committed.projection.find(row=>row.id===id).words;
    const right=committed.projection.find(row=>row.id===split.newId).words;
    assert.equal(committed.projection.length,initial.projection.length+1);
    await editor.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
    await keyboard.send('Input.imeSetComposition',{text:'にほん',selectionStart:3,selectionEnd:3});
    const acknowledged=page.waitForResponse(response=>savePath(new URL(response.url()))&&response.request().postDataJSON().operationId===requests[0].operationId);
    release();
    await acknowledged;
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await editor.evaluate(el=>el.value),original+'にほん');
    assert.equal(requests.length,1,'the provisional characters never cause a second request');
    if(process.argv.includes('--split-ime-cancel')){
      await keyboard.send('Input.imeSetComposition',{text:'',selectionStart:0,selectionEnd:0});
      await page.locator('[data-ed="'+split.newId+'"]').waitFor();
      await page.waitForTimeout(1700);
      assert.equal(requests.length,1);
      assert.equal((await read()).raw,committed.raw);
      console.log('Canceling IME during a delayed split retained only the committed structural change.');
      return;
    }
    const converted=page.waitForResponse(response=>savePath(new URL(response.url()))&&response.request().postDataJSON().operationId!==requests[0].operationId&&response.ok());
    await keyboard.send('Input.insertText',{text:'日本'});
    await converted;
    const final=await read();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(final.projection.find(row=>row.id===id).words,original+'日本');
      assert.equal(final.projection.find(row=>row.id===split.newId).words,right);
      console.log('Baseline saved the old unsplit paragraph plus the IME text into the left half, duplicating the already-saved tail.');
      return;
    }
    assert.equal(final.projection.find(row=>row.id===id).words,left);
    assert.equal(final.projection.find(row=>row.id===split.newId).words,right+'日本');
    assert.equal(final.projection.length,committed.projection.length);
    console.log('IME commit after the delayed split stayed on the correct new paragraph, with no duplicated tail.');
  }finally{
    discarded=true;
    release?.();
    await context.close();
  }
}

async function checkSelectionDuringSave({origin,url,read}){
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const gate=new Promise(resolve=>{release=resolve;});
    let arrived;
    const pending=new Promise(resolve=>{arrived=resolve;});
    await page.route('**/api/study-draft/save',async route=>{
      const response=await route.fetch();
      arrived(response.status());
      await gate;
      await route.fulfill({response});
    });
    await page.goto(url);
    const id=await page.locator('[data-ed]').nth(18).getAttribute('data-ed');
    const editor=page.locator('[data-ed="'+id+'"]');
    const words=(await editor.evaluate(el=>el.value))+' The saved notebook is still open.';
    await editor.fill(words);
    assert.equal(await pending,200);
    const before=await editor.evaluate(el=>{
      el.focus({preventScroll:true});
      el.setSelectionRange(11,24,'backward');
      el.scrollIntoView({block:'center'});
      return Math.round(el.getBoundingClientRect().top);
    });
    const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    release();
    await saved;
    await page.locator('.wr-bar [data-wr-saved]').getByText(/^Saved/).waitFor();
    const state=await editor.evaluate(el=>{
      const selection=getSelection();
      return [el.value,el.selectionStart,el.selectionEnd,selection.anchorOffset>selection.focusOffset,Math.round(el.getBoundingClientRect().top)];
    });
    assert.equal((await read()).projection.find(row=>row.id===id).words,words);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.deepEqual(state.slice(0,4),[words,11,24,false]);
      console.log('Baseline restored the right offsets but reversed an active backward selection when the save arrived.');
      return;
    }
    assert.deepEqual(state.slice(0,4),[words,11,24,true]);
    assert.ok(Math.abs(state[4]-before)<=1);
    console.log('A delayed save kept the active backward selection and paragraph position.');
  }finally{
    release?.();
    await context.close();
  }
}

async function checkJoinOnLeave({origin,url,read}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const requests=[];
    await page.route('**/api/study-draft/save',async route=>{
      requests.push(route.request().postDataJSON());
      if(requests.length>1){await route.continue();return;}
      const response=await route.fetch();
      held.resolve(response.status());
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    });
    await page.goto(url);
    const left=page.locator('[data-ed]').nth(7),right=page.locator('[data-ed]').nth(8);
    const rightId=await right.getAttribute('data-ed');
    const first=await left.evaluate(el=>el.value);
    const pending=' A first paragraph change is already saving.';
    await left.fill(first+pending);
    await right.click();
    const firstReceipt=page.waitForResponse(reply=>reply.url().endsWith('/api/study-draft/save'));
    assert.equal(await Promise.race([held.promise,firstReceipt.then(reply=>reply.status())]),200);
    await right.evaluate(el=>el.setSelectionRange(0,0));
    await page.keyboard.press('Backspace');
    assert.equal(requests.length,1);
    const committed=await read();
    await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).click();
    await page.locator('[data-rd-text]').getByText(first+pending,{exact:true}).waitFor();
    let detachedJoin;
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      detachedJoin=page.waitForResponse(reply=>reply.url().endsWith('/api/study-draft/save')&&
        reply.request().postDataJSON().operations.some(op=>op.kind==='join'));
    }
    release.resolve();
    assert.ok((await firstReceipt).ok());
    if(detachedJoin){
      assert.ok((await detachedJoin).ok());
      assert.equal((await read()).projection.some(row=>row.id===rightId),false);
      console.log('Baseline sent a queued paragraph join after its writer had already moved to Read.');
      return;
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal((await read()).raw,committed.raw);
    assert.equal(requests.length,1);
    await page.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).click();
    await page.locator('[data-ed="'+rightId+'"]').waitFor();
    console.log('Leaving a queued paragraph join kept the already-saved words and both paragraph boundaries intact.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkRepeatedSplitEdit({origin,url,scope,read,request}){
  const before=await read(),row=before.projection.find(item=>item.words.startsWith('Notebook paragraph 13.'));
  const waitsOnSave=process.argv.some(arg=>arg.startsWith('--split-repeated-')&&arg.endsWith('-while-saving'));
  const deletion=process.argv.some(arg=>arg.startsWith('--split-repeated-delete'));
  const words='We waited very very patiently by the kiln.';
  await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:before.expected,
    operations:[{kind:'text',id:row.id,from:0,to:row.words.length,insert:words,seenBlockHash:row.blockHash}]});
  const context=await browser.newContext({extraHTTPHeaders:headers});
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    let requestHeld=false;
    await page.route('**/api/study-draft/save',async route=>{
      const op=route.request().postDataJSON().operations.find(item=>item.kind==='split');
      if(requestHeld||Boolean(op)===waitsOnSave){await route.continue();return;}
      requestHeld=true;
      const response=await route.fetch();
      assert.ok(response.ok());
      held.resolve();
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    });
    await page.goto(url);
    const editor=page.locator('[data-ed="'+row.id+'"]');
    if(waitsOnSave){
      const other=page.locator('[data-ed]').nth(4);
      await other.fill((await other.evaluate(el=>el.value))+' An earlier independent edit is already saving.');
      await editor.click();
      await held.promise;
    }
    const first=words.indexOf('very'),second=words.indexOf('very',first+4);
    await editor.evaluate((el,at)=>{el.focus();el.setSelectionRange(at,at);},second);
    const reply=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&
      response.request().postDataJSON().operations.some(item=>item.kind==='split'));
    await page.keyboard.press('Enter');
    if(!waitsOnSave)await Promise.race([held.promise,reply]);
    await editor.evaluate((el,[start,end])=>el.setSelectionRange(start,end,'backward'),[first,first+(deletion?5:0)]);
    if(deletion)await page.keyboard.press('Backspace');
    else await page.keyboard.insertText('very ');
    assert.equal(await editor.evaluate(el=>el.value),deletion?'We waited very patiently by the kiln.':'We waited very very very patiently by the kiln.');
    release.resolve();
    const split=await reply;
    assert.ok(split.ok());
    const newId=split.request().postDataJSON().operations.find(item=>item.kind==='split').newId;
    await page.getByRole('button',{name:'Undo',exact:true}).first().waitFor();
    const right=page.locator('[data-ed="'+newId+'"]');
    const result=await Promise.all([editor.evaluate(el=>el.value),right.evaluate(el=>el.value)]);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.deepEqual(result,deletion?['We waited very','patiently by the kiln.']:['We waited very','very very patiently by the kiln.']);
      console.log(deletion?'Baseline deleted the matching word from the wrong paragraph after the held split.':
        'Baseline moved the repeated inserted word to the other paragraph after the held split.');
      return;
    }
    const exact=[deletion?'We waited':'We waited very very','very patiently by the kiln.'];
    assert.deepEqual(result,exact);
    await page.locator('.wr-seg').getByRole('link',{name:'Check',exact:true}).click();
    const query=new URLSearchParams(scope);
    await page.waitForFunction(async ({query,id,expected})=>{
      const response=await fetch('/api/study-draft/read?'+query);
      if(!response.ok)return false;
      const draft=await response.json();
      return draft.projection.find(row=>row.id===id)?.words===expected;
    },{query:query.toString(),id:row.id,expected:exact[0]});
    assert.equal((await read()).projection.find(row=>row.id===newId)?.words,exact[1]);
    console.log('The repeated '+(deletion?'deletion':'insertion')+' stayed in the paragraph indicated by actual keyboard input and saved exactly.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkStructuralFocus({origin,url,read,devices}){
  const joinIME=process.argv.includes('--structural-focus-join-ime');
  const sameJoin=joinIME||process.argv.includes('--structural-focus-join-selection');
  const sameSplit=process.argv.includes('--structural-focus-split-selection');
  const disjoint=process.argv.includes('--structural-focus-split-disjoint');
  const same=sameJoin||sameSplit||disjoint;
  const join=sameJoin||process.argv.includes('--structural-focus-join-touch');
  const kind=join?'join':'split';
  const device=join?devices['iPhone 13']:{viewport:{width:1280,height:850}};
  const context=await browser.newContext({...device,extraHTTPHeaders:headers});
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.route('**/api/study-draft/save',async route=>{
      const body=route.request().postDataJSON();
      if(!body.operations.some(op=>op.kind===kind)){await route.continue();return;}
      const response=await route.fetch();
      held.resolve(response.status());
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    });
    const before=await read();
    await page.goto(url);
    const editors=page.locator('[data-ed]');
    const target=editors.nth(8);
    const targetId=await target.getAttribute('data-ed');
    const leftId=await editors.nth(7).getAttribute('data-ed');
    const laterId=same?targetId:await editors.nth(24).getAttribute('data-ed');
    const later=page.locator('[data-ed="'+laterId+'"]');
    const old=await target.evaluate(el=>el.value);
    const gap=old.indexOf(' ',35);
    const response=page.waitForResponse(reply=>reply.url().endsWith('/api/study-draft/save')&&
      reply.request().postDataJSON().operations.some(op=>op.kind===kind));
    await target.evaluate((el,offset)=>{el.focus();el.setSelectionRange(offset,offset);},join?0:gap);
    if(join)assert.equal(await target.evaluate(el=>!el.dispatchEvent(new InputEvent('beforeinput',{
      bubbles:true,cancelable:true,inputType:'deleteContentBackward'
    }))),true);
    else await page.keyboard.press('Enter');
    assert.equal(await Promise.race([held.promise,response.then(reply=>reply.status())]),200);
    assert.equal((await read()).projection.length,before.projection.length+(join?-1:1));
    await (join?later.tap():later.click());
    const saved=await later.evaluate(el=>el.value);
    const early='earlier detail ',late='later detail ';
    const tailAt=old.length-13;
    const words=disjoint?saved.slice(0,6)+early+saved.slice(6,tailAt)+late+saved.slice(tailAt):
      saved+(joinIME?' 日本':' A different paragraph is still being written.');
    let keyboard;
    if(disjoint){
      await later.evaluate(el=>el.setSelectionRange(6,6));
      await page.keyboard.insertText(early);
      await later.evaluate((el,at)=>el.setSelectionRange(at,at),tailAt+early.length);
      await page.keyboard.insertText(late);
      assert.equal(await later.evaluate(el=>el.value),words);
    }else if(joinIME){
      await later.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
      keyboard=await context.newCDPSession(page);
      await keyboard.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
      assert.equal(await later.evaluate(el=>el.value),saved+' にほん');
    }else if(same){
      await later.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length));
      await page.keyboard.insertText(words.slice(saved.length));
      assert.equal(await later.evaluate(el=>el.value),words);
    }else await later.fill(words);
    const position=el=>({
      selection:[el.selectionStart,el.selectionEnd,el.selectionDirection??(getSelection().anchorOffset>getSelection().focusOffset?'backward':'forward')],
      active:document.activeElement===el,top:Math.round(el.getBoundingClientRect().top)
    });
    const start=disjoint?gap+early.length+4:sameSplit?gap+4:4;
    const end=start+12;
    let at;
    if(!joinIME){
      await later.evaluate((el,[start,end])=>{el.setSelectionRange(start,end,'backward');el.scrollIntoView({block:'center'});},[start,end]);
      at=await later.evaluate(position);
      assert.deepEqual(at.selection,[start,end,'backward']);
      assert.equal(at.active,true);
    }
    release.resolve();
    const receipt=await response;
    assert.ok(receipt.ok());
    if(joinIME){
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await later.evaluate(el=>el.value),saved+' にほん','the join receipt cannot replace an active conversion');
      assert.equal(await later.evaluate(el=>el===document.activeElement),true);
      await keyboard.send('Input.insertText',{text:' 日本'});
    }
    const draft=await read();
    if(join)assert.equal(draft.projection.some(row=>row.id===targetId),false);
    else assert.equal(draft.projection.find(row=>row.id===targetId).words,old.slice(0,gap));
    await page.getByRole('button',{name:'Undo',exact:true}).first().waitFor();
    const saveWords=async(id,expected)=>{
      const query=new URLSearchParams({bindingId:before.binding.id,parentStudyId:before.binding.parentStudyId});
      await page.locator('.wr-seg').getByRole('link',{name:'Check',exact:true}).click();
      await page.waitForFunction(async ({url,id,expected})=>{
        const response=await fetch(url);
        if(!response.ok)return false;
        const draft=await response.json();
        return draft.projection.find(row=>row.id===id)?.words===expected;
      },{url:'/api/study-draft/read?'+query,id,expected},{polling:150,timeout:12000});
    };
    if(disjoint){
      const operation=receipt.request().postDataJSON().operations.find(op=>op.kind==='split');
      const head=page.locator('[data-ed="'+operation.id+'"]');
      const tail=page.locator('[data-ed="'+operation.newId+'"]');
      const left=old.slice(0,6)+early+old.slice(6,gap);
      const right=old.slice(gap,tailAt).trimStart()+late+old.slice(tailAt);
      assert.equal(await head.evaluate(el=>el.value),left);
      assert.equal(await tail.evaluate(el=>el.value),right);
      const at=start-gap-early.length-1;
      assert.deepEqual((await tail.evaluate(position)).selection,[at,at+12,'backward']);
      await saveWords(operation.newId,right);
      assert.equal((await read()).projection.find(row=>row.id===operation.id).words,left);
      console.log('Two edits on opposite sides of a held split saved to their exact resulting paragraphs and kept the right-side selection.');
      return;
    }
    if(sameJoin){
      const merged=page.locator('[data-ed="'+leftId+'"]');
      const submitted=draft.projection.find(row=>row.id===leftId).words;
      assert.ok(submitted.endsWith(old));
      const start=submitted.length-old.length;
      const expected=submitted.slice(0,start)+words;
      assert.equal(await merged.evaluate(el=>el.value),expected);
      const actual=await merged.evaluate(position);
      assert.equal(actual.active,true);
      if(joinIME)assert.deepEqual(actual.selection.slice(0,2),[expected.length,expected.length]);
      else assert.deepEqual(actual.selection,[start+4,start+16,'backward']);
      await saveWords(leftId,expected);
      console.log(joinIME?'The held join waited for native composition and saved the converted words once at the caret.':
        'The held join carried later typing and the exact backward selection into the resulting paragraph.');
      return;
    }
    if(sameSplit){
      const operation=receipt.request().postDataJSON().operations.find(op=>op.kind==='split');
      const second=page.locator('[data-ed="'+operation.newId+'"]');
      const offset=old.length-old.slice(gap).trimStart().length;
      assert.equal(await second.evaluate(el=>el.value),words.slice(offset));
      const actual=await second.evaluate(position);
      assert.equal(actual.active,true);
      assert.deepEqual(actual.selection,[start-offset,end-offset,'backward']);
      await saveWords(operation.newId,words.slice(offset));
      console.log('The held split carried later typing and the exact backward selection into its second paragraph.');
      return;
    }
    assert.equal(await later.evaluate(el=>el.value),words);
    const actual=await later.evaluate(position);
    assert.equal(actual.active,true,'a delayed structural receipt leaves the active paragraph focused');
    assert.deepEqual(actual.selection,at.selection);
    assert.ok(Math.abs(actual.top-at.top)<=1,'the active passage stays in the same place in the viewport');
    console.log('The held '+kind+' completed once and left later typing, backward selection and the visible passage on the active paragraph.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkSoftwareBackspace({origin,url,read,devices}){
  const context=await browser.newContext({...devices['iPhone 13'],extraHTTPHeaders:headers});
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    const before=await read();
    await page.goto(url);
    const id=await page.locator('[data-ed]').nth(18).getAttribute('data-ed');
    const editor=page.locator('[data-ed="'+id+'"]');
    const at=before.projection.findIndex(row=>row.id===id);
    const earlier=before.projection[at-1].words;
    const words=before.projection[at].words;
    const backspace=(end=0,composing=false)=>editor.evaluate((el,{end,composing})=>{
      el.focus({preventScroll:true});
      el.setSelectionRange(0,end);
      const event=new InputEvent('beforeinput',{inputType:'deleteContentBackward',bubbles:true,cancelable:true,isComposing:composing});
      el.dispatchEvent(event);
      return event.defaultPrevented;
    },{end,composing});
    assert.equal(await backspace(2),false,'selected words keep the browser’s normal deletion action');
    assert.equal(await backspace(0,true),false,'IME Backspace is not turned into a paragraph join');
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(await backspace(),false);
      assert.equal((await read()).raw,before.raw);
      console.log('Baseline ignored software Backspace at a paragraph boundary when no keydown was sent.');
      return;
    }
    const joined=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    assert.equal(await backspace(),true);
    const response=await joined;
    assert.equal(response.request().postDataJSON().operations.filter(op=>op.kind==='join').length,1);
    const after=await read();
    assert.equal(after.projection.length,before.projection.length-1);
    assert.equal(after.projection[at-1].words,earlier+' '+words);
    const undo=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/undo')&&response.ok());
    await page.getByRole('button',{name:'Undo',exact:true}).first().tap();
    await undo;
    assert.equal((await read()).raw,before.raw);
    console.log('Touch software Backspace joined once, kept selected and composing input native, and exact Undo restored both paragraphs.');
  }finally{
    await context.close();
  }
}

async function checkBrowserRestart({chromium,origin,url,read,server}){
  const profile=path.join(home.dir,'browser-restart-profile');
  const saves=pauseDraftSaves(server);
  let context;
  const open=async()=>{
    const next=await chromium.launchPersistentContext(profile,{extraHTTPHeaders:headers,
      args:['--mute-audio','--disable-background-networking','--proxy-server=http://127.0.0.1:1']});
    await next.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    return next;
  };
  try{
    context=await open();
    const first=context.pages()[0]||await context.newPage();
    first.setDefaultTimeout(8000);
    await first.goto(url);
    const id=await first.locator('[data-ed]').nth(19).getAttribute('data-ed');
    const paragraph=first.locator('[data-ed="'+id+'"]');
    const before=await read();
    const words=(await paragraph.evaluate(el=>el.value))+' Exact browser-restart note, before any successful save.';
    await paragraph.fill(words);
    const refused=first.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.status()===503);
    await first.locator('.wr-title').click();
    await refused;
    assert.equal((await read()).raw,before.raw);
    await context.close();
    context=await open();
    const restored=context.pages()[0]||await context.newPage();
    restored.setDefaultTimeout(8500);
    await restored.goto(url);
    const proposal=restored.locator('[data-wr-side="recovered"]:visible');
    await proposal.waitFor();
    assert.equal(await restored.locator('.wr-rec').textContent(),words);
    assert.equal((await read()).raw,before.raw);
    saves.resume();
    const saved=restored.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await proposal.getByRole('button',{name:'Put them back',exact:true}).click();
    await saved;
    assert.equal((await read()).projection.find(row=>row.id===id).words,words);
    console.log('Closing and restarting a disposable Chromium profile offered the exact unsaved draft, then saved it once on request.');
  }finally{
    await context?.close();
    saves.close();
  }
}

async function checkCopiedTabStorage({origin,url,read,server}){
  const useLocks=process.argv.includes('--duplicate-with-locks');
  const context=await browser.newContext({extraHTTPHeaders:headers});
  const saves=pauseDraftSaves(server);
  try{
    await context.addInitScript(useLocks=>{
      if(!useLocks)Object.defineProperty(navigator,'locks',{value:undefined});
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(window.refuseTabWrites&&this===sessionStorage&&key.startsWith('ar-v3-write:'))
          throw new DOMException('Synthetic session storage outage','QuotaExceededError');
        return set.call(this,key,value);
      };
    },useLocks);
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const a=await context.newPage();
    const b=await context.newPage();
    await a.goto(url);
    const id=await a.locator('[data-ed]').nth(12).getAttribute('data-ed');
    const editor=page=>page.locator('[data-ed="'+id+'"]');
    const original=await editor(a).evaluate(el=>el.value);
    const shared=original+' Work that was open when the tab was duplicated.';
    await editor(a).fill(shared);
    const copied=await a.evaluate(()=>Object.entries(sessionStorage));
    await b.addInitScript(entries=>{
      if(sessionStorage.getItem('ar-fixture-clone-initialized'))return;
      for(const [key,value] of entries)sessionStorage.setItem(key,value);
      sessionStorage.setItem('ar-fixture-clone-initialized','yes');
    },copied);
    const wordsA=original+' Only the first window should keep these words.';
    const wordsB=original+' Only the copied window should keep these words.';
    await editor(a).fill(wordsA);
    await b.goto(url);
    assert.equal(await b.evaluate(()=>window.opener),null,'the duplicate has copied session state and no accessible opener');
    if(process.env.AR_CREATE_EXPECT_COPIED_OPEN){
      assert.equal(await editor(b).evaluate(el=>el.value),wordsA);
      console.log('Baseline gave the duplicate a later edit made only in the original after the copy.');
      return;
    }
    assert.equal(await editor(b).evaluate(el=>el.value),shared);
    await a.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).click();
    await a.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).waitFor();
    await editor(b).fill(wordsB);
    await a.locator('.wr-seg').getByRole('link',{name:'Write',exact:true}).click();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(await editor(a).evaluate(el=>el.value),wordsB);
      console.log('Baseline restored the copied window’s newer words in its original window.');
      return;
    }
    assert.equal(await editor(a).evaluate(el=>el.value),wordsA);
    await b.reload();
    assert.equal(await editor(b).evaluate(el=>el.value),wordsB);
    const newA=wordsA+' These words reached only the device copy.';
    const newB=wordsB+' This edit happened later in the other window.';
    await a.evaluate(()=>{window.refuseTabWrites=true;});
    await editor(a).fill(newA);
    await editor(b).fill(newB);
    await Promise.all([a.reload(),b.reload()]);
    assert.equal(await editor(a).evaluate(el=>el.value),newA);
    assert.equal(await editor(b).evaluate(el=>el.value),newB);
    assert.equal((await read()).projection.find(row=>row.id===id).words,original);
    console.log('Copied tab sessions kept separate drafts with and without a successful session copy.');
  }finally{
    await context.close();
    saves.close();
  }
}

async function checkBrowserHistory({origin,url,read,devices,server,browserCache=false}){
  const savedBefore=await read();
  const saves=pauseDraftSaves(server);
  try{
    for(const [name,device] of [['desktop',{viewport:{width:1280,height:850}}],['touch',devices['iPhone 13']]]){
      const context=await browser.newContext({...device,extraHTTPHeaders:headers});
      try{
        await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
        const page=await context.newPage();
        page.setDefaultTimeout(8000);
        if(browserCache)await page.addInitScript(()=>window.addEventListener('pageshow',event=>{
          window.fixturePageShow=event.persisted;
        }));
        await page.goto(url);
        const id=await page.locator('[data-ed]').nth(20).getAttribute('data-ed');
        const paragraph=page.locator('[data-ed="'+id+'"]');
        const original=await paragraph.evaluate(el=>el.value);
        const working=original+' One unsaved line stays with '+name+' after browser Back.';
        await paragraph.fill(working);
        const activate=locator=>device.hasTouch?locator.tap():locator.click();
        const position=async()=>paragraph.evaluate(el=>{
          el.focus({preventScroll:true});
          el.setSelectionRange(10,23,'backward');
          el.scrollIntoView({block:'center'});
          return Math.round(el.getBoundingClientRect().top);
        });
        const reopened=()=>paragraph.evaluate(el=>({
          words:el.value,
          selection:[el.selectionStart,el.selectionEnd,getSelection().anchorOffset>getSelection().focusOffset],
          top:Math.round(el.getBoundingClientRect().top),
        }));
        const checkAt=async(top,label)=>{
          await paragraph.waitFor();
          const result=await reopened();
          return {words:result.words,selection:result.selection,scrollError:Math.abs(result.top-top),label};
        };
        const top=await position();
        await activate(page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}));
        await page.locator('[data-rd-text]').getByText(working,{exact:true}).waitFor();
        await page.goBack();
        const first=await checkAt(top,'read → browser Back');
        await page.goForward();
        await page.locator('[data-rd-text]').getByText(working,{exact:true}).waitFor();
        await page.goBack();
        const second=await checkAt(top,'read → browser Back a second time');
        const advancedTop=await position();
        const firstDocument=await page.evaluate(()=>performance.timeOrigin);
        await activate(page.getByRole('link',{name:'Advanced',exact:true}));
        await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
        const landed=await page.evaluate(()=>window.arVersionTwo.landing());
        assert.equal(landed?.ok,true,JSON.stringify(landed));
        const history=await context.newCDPSession(page);
        const exclusions=[];
        if(browserCache){
          await history.send('Page.enable');
          history.on('Page.backForwardCacheNotUsed',event=>exclusions.push(...event.notRestoredExplanations));
        }
        const entriesBefore=await history.send('Page.getNavigationHistory');
        await page.goBack({waitUntil:browserCache?'commit':'load'});
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          const after=await history.send('Page.getNavigationHistory');
          assert.ok(page.url().includes('/document-study/index.html'));
          console.log(name,JSON.stringify({first,second,
            before:entriesBefore.entries.map(entry=>[entry.id,new URL(entry.url).pathname]),advanced:entriesBefore.currentIndex,
            after:after.currentIndex,url:new URL(page.url()).pathname}));
          continue;
        }
        const third=await checkAt(advancedTop,'Advanced → browser Back');
        if(browserCache){
          await page.waitForFunction(()=>typeof window.fixturePageShow==='boolean');
          const restored=await page.evaluate(()=>({
            cached:window.fixturePageShow,
            document:performance.timeOrigin,
            reasons:performance.getEntriesByType('navigation')[0]?.notRestoredReasons?.toJSON()
          }));
          assert.equal(restored.cached,true,JSON.stringify({...restored,exclusions}));
          assert.equal(restored.document,firstDocument);
          const continued=working+' The restored tab can still protect new writing.';
          await paragraph.fill(continued);
          const kept=await page.evaluate(({id,continued})=>Object.entries(sessionStorage)
            .filter(([key])=>key.startsWith('ar-v3-write:')&&!key.endsWith(':device-slot'))
            .some(([,value])=>JSON.parse(value)?.edits?.some(([block,text])=>block===id&&text===continued)),{id,continued});
          assert.equal(kept,true,'a browser-cached writer still keeps each new keystroke');
        }
        for(const result of [first,second,third]){
          assert.equal(result.words,working,result.label);
          assert.deepEqual(result.selection,[10,23,true],result.label);
          assert.ok(result.scrollError<=3,JSON.stringify(result));
        }
        console.log(name+': Back and Forward restored the exact unsaved draft, backward selection and viewport across Read and Advanced'+
          (browserCache?', including a browser-cached document that could keep new writing.':'.'));
      }finally{await context.close();}
    }
    assert.equal((await read()).raw,savedBefore.raw);
  }finally{saves.close();}
}

async function checkBrowserForward({origin,url,request,read,scope,server,devices}){
  const group={rootBindingId:scope.bindingId,parentStudyId:scope.parentStudyId};
  const options=await request('/api/study/outputs?'+new URLSearchParams(group));
  const sibling=(await request('/api/study/outputs/create',{...group,kind:'article',sourceBindingId:scope.bindingId,
    expectedNative:(await read()).expected,expectedOutput:options.expectedOutput,operationId:crypto.randomUUID()})).view;
  const binding=sibling.wordOwner.bindingId;
  const siblingURL=new URL(url);
  siblingURL.hash='#/write/'+scope.parentStudyId+'?piece='+sibling.output.id;
  const siblingRead=()=>request('/api/study-draft/read?'+new URLSearchParams({...scope,bindingId:binding}));
  const durable=await siblingRead();
  const touch=process.argv.includes('--browser-forward-missing-touch');
  const profile=touch?{...devices['iPhone 13'],viewport:{width:320,height:720}}:{};
  const activate=locator=>touch?locator.tap():locator.click();
  const context=await browser.newContext({...profile,extraHTTPHeaders:headers});
  const saves=pauseDraftSaves(server);
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const observed=()=>page.evaluate(()=>({
      binding:window.studyDraft?.currentBinding()?.id,
      output:window.studyOutputConnection?.selection()?.output?.id,
      type:performance.getEntriesByType('navigation')[0]?.type,
    }));
    await page.goto(siblingURL.href);
    const id=await page.locator('[data-ed]').nth(6).getAttribute('data-ed');
    const paragraph=page.locator('[data-ed="'+id+'"]');
    const words=(await paragraph.evaluate(el=>el.value))+' This unfinished sentence is for just the second Article.';
    await paragraph.fill(words);
    await activate(page.getByRole('link',{name:'Advanced',exact:true}));
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    assert.deepEqual(await observed(),{binding,output:sibling.output.id,type:'navigate'});
    await page.goBack();
    await paragraph.waitFor({timeout:advancedReadyTimeout});
    assert.equal(await paragraph.evaluate(el=>el.value),words);
    const separate=await context.newPage();
    await separate.goto(url);
    await activate(separate.getByRole('link',{name:'Advanced',exact:true}));
    await separate.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await separate.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    assert.equal(await separate.evaluate(()=>window.studyDraft.currentBinding().id),scope.bindingId);
    await separate.close();
    const missing=touch||process.argv.includes('--browser-forward-missing');
    if(missing)await page.evaluate(()=>sessionStorage.removeItem('ar-create-v3-write-landings'));
    await page.goForward();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    await page.waitForFunction(()=>window.studyDraft?.currentBinding()?.id);
    const landing=await page.evaluate(()=>window.arVersionTwo.landing());
    if(missing){
      assert.equal(landing?.reason,'history-unavailable');
      const unavailable=page.getByRole('dialog',{name:'Article unavailable',exact:true});
      await unavailable.getByText('This Article could not be reopened from browser history.',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>{
        const editor=document.querySelector('#manuscript');
        editor?.focus();
        return document.activeElement===editor;
      }),false,'an unrelated article cannot take editing focus through a failed landing');
      assert.equal(await page.locator('#app').evaluate(el=>el.inert),true);
      assert.equal(await unavailable.evaluate(el=>el.matches(':modal')),true);
      await page.keyboard.press('Escape');
      await unavailable.waitFor();
      if(process.env.AR_CREATE_EXPECT_BLOCKED_HISTORY){
        await page.waitForFunction(()=>!!window.browserNavigation.state());
        console.log('Baseline recorded an internal history destination for an unavailable article.');
        return;
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(()=>window.browserNavigation.state()),null,'an unavailable article must not record an internal destination');
      const back=unavailable.getByRole('button',{name:'Back to Write',exact:true});
      if(touch){
        const box=await back.boundingBox();
        assert.ok(box&&box.x>=0&&box.x+box.width<=320,'the primary return action fits the narrow touch viewport');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
        if(shots){
          fs.mkdirSync(shots,{recursive:true});
          await page.screenshot({path:path.join(shots,'unavailable-history-touch.png')});
        }
      }
      const history=await context.newCDPSession(page);
      const beforeBack=await history.send('Page.getNavigationHistory');
      await activate(back);
      try{await paragraph.waitFor({timeout:advancedReadyTimeout});}
      catch(error){
        const afterBack=await history.send('Page.getNavigationHistory');
        throw Error('Unavailable history return: '+JSON.stringify({
          before:beforeBack.entries.map(entry=>new URL(entry.url).pathname),from:beforeBack.currentIndex,
          after:afterBack.entries.map(entry=>new URL(entry.url).pathname),at:afterBack.currentIndex,
          page:new URL(page.url()).pathname,
        }),{cause:error});
      }
      assert.equal(await paragraph.evaluate(el=>el.value),words);
      assert.equal((await siblingRead()).raw,durable.raw);
      console.log('A missing history entry blocked the unrelated editor and returned to the exact sibling draft.');
      return;
    }
    const result=await observed();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.notEqual(result.output,sibling.output.id);
      console.log('Baseline browser Forward opened Advanced without its sibling article.',result);
      return;
    }
    assert.deepEqual(result,{binding,output:sibling.output.id,type:'back_forward'});
    await page.goBack();
    await paragraph.waitFor({timeout:advancedReadyTimeout});
    assert.equal(await paragraph.evaluate(el=>el.value),words);
    assert.equal((await siblingRead()).raw,durable.raw);
    console.log('Browser Forward reopened the exact sibling Article in Advanced and Back still restored its exact unsaved words.');
  }finally{
    saves.close();
    await context.close();
  }
}

async function checkAdvancedWritingDetours({origin,url,read,devices,server}){
  const current=await read();
  const row=current.projection.find(item=>item.words.startsWith('Notebook paragraph 18.'));
  const later=current.projection.find(item=>item.words.startsWith('Notebook paragraph 25.'));
  const touch=process.argv.includes('--touch');
  const unsaved=process.argv.includes('--unsaved');
  const heldPaint=process.argv.includes('--held-research-paint');
  const device=touch?devices['iPhone 13']:{viewport:{width:1100,height:850}};
  const context=await browser.newContext({...device,extraHTTPHeaders:headers});
  const saves=unsaved?pauseDraftSaves(server):null;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    const advance=page.getByRole('link',{name:'Advanced',exact:true});
    if(touch)await advance.tap();else await advance.click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    const passage=page.locator('#manuscript [data-block="'+row.id+'"]');
    await passage.waitFor();
    const working=unsaved?row.words+' The next observation remains in the editor during this detour.':row.words;
    if(unsaved){
      await passage.evaluate(el=>{
        el.closest('#manuscript').focus({preventScroll:true});
        getSelection().collapse(el.lastChild,el.lastChild.length);
      });
      const refused=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.status()===503);
      await page.keyboard.insertText(working.slice(row.words.length));
      await refused;
      assert.equal(await passage.textContent(),working);
      assert.equal((await read()).raw,current.raw);
    }
    const rail=page.locator('.workflowNavigation');
    const frame=page.locator('#combined-piece-frame');
    const inspect=el=>{
      const selection=getSelection();
      return {text:selection.toString(),anchored:el.contains(selection.anchorNode)&&el.contains(selection.focusNode),
        a:selection.anchorOffset,b:selection.focusOffset,top:Math.round(el.getBoundingClientRect().top),
        scroll:document.getElementById('workspace').scrollTop};
    };
    const select=async target=>{
      await target.evaluate(el=>{
        el.closest('#manuscript').focus({preventScroll:true});
        el.scrollIntoView({block:'center'});
        getSelection().setBaseAndExtent(el.firstChild,23,el.firstChild,8);
      });
      return target.evaluate(inspect);
    };
    const enter=async target=>{
      if(touch){await target.tap();return;}
      await target.evaluate(el=>el.focus({preventScroll:true}));
      await page.keyboard.press('Enter');
    };
    const navigate=async(name,group)=>{
      if(!touch){await enter(rail.getByRole('button',{name,exact:true}));return;}
      await page.locator('.combined-phonebar').getByRole('button',{name:group,exact:true}).tap();
      await page.locator('#combined-phone-sheet').getByRole('button',{name,exact:true}).tap();
    };
    const results=[];
    const cases=heldPaint?[['Research',3]]:unsaved?[['Sources',null],['Research',3]]:[['Sources',null],['Research',3],['Direction',4]];
    if(!touch&&!unsaved&&!heldPaint)cases.splice(1,0,['Sources with later writing',null]);
    for(const [name,stage] of cases){
      let shown=passage,text=working,at=await select(shown);
      assert.deepEqual([at.text,at.anchored,at.a,at.b],[row.words.slice(8,23),true,23,8]);
      if(stage===null){
        await enter(frame.getByRole('button',{name:'Piece tools',exact:true}));
        await enter(frame.getByRole('region',{name:'Piece tools'}).getByRole('button',{name:'Sources',exact:true}));
        const drawer=page.locator('#wbf-drawer[data-tool="sources"]');
        await drawer.waitFor();
        if(name==='Sources with later writing'){
          shown=page.locator('#manuscript [data-block="'+later.id+'"]');
          text=later.words;
          at=await select(shown);
          await drawer.locator('[data-wbf-close]').click();
        }else if(touch)await drawer.locator('[data-wbf-close]').tap();
        else await page.keyboard.press('Escape');
        await drawer.waitFor({state:'hidden'});
      }else{
        await navigate(name,'Develop');
        await page.waitForFunction(stage=>stage===3?window.c3Research?.isOpen():Number(document.body.dataset.c3Stage)===stage,stage);
        if(heldPaint)await page.evaluate(()=>{
          const schedule=window.requestAnimationFrame;
          const callbacks=[];
          window.requestAnimationFrame=callback=>callbacks.push(callback);
          window.releaseResearchPaint=()=>{
            window.requestAnimationFrame=schedule;
            for(const callback of callbacks)schedule.call(window,callback);
          };
        });
        await navigate('Write','Make');
        await page.waitForFunction(()=>!window.c3Research?.isOpen()&&Number(document.body.dataset.c3Stage)===5&&window.studyDraft.viewMode()==='edit',null,{polling:50});
        if(heldPaint){
          const beforePaint=await shown.evaluate(inspect);
          await page.evaluate(()=>window.releaseResearchPaint());
          assert.deepEqual([beforePaint.text,beforePaint.anchored,beforePaint.a,beforePaint.b],[at.text,at.anchored,at.a,at.b],'Research preserves the backward selection even before its viewport correction is painted');
          await page.waitForFunction(({id,top})=>{
            const paragraph=document.querySelector('#manuscript [data-block="'+id+'"]');
            return paragraph&&Math.abs(Math.round(paragraph.getBoundingClientRect().top)-top)<=2;
          },{id:row.id,top:at.top});
        }
        await passage.waitFor();
        await frame.getByRole('button',{name:'Piece tools',exact:true}).waitFor();
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const result={name,at,returned:await shown.evaluate(inspect)};
      results.push(result);
      console.log(name,JSON.stringify(result));
      assert.equal(await shown.textContent(),text);
    }
    assert.equal((await read()).raw,current.raw);
    for(const {name,at,returned} of results){
      assert.deepEqual([returned.text,returned.anchored,returned.a,returned.b],[at.text,at.anchored,at.a,at.b],name+' returned to the same backward selection');
      assert.ok(Math.abs(returned.top-at.top)<=2,name+' returned to the same viewport passage');
    }
  }finally{await context.close();saves?.close();}
}

async function checkAdvancedHistorySelection({origin,url,read,server}){
  const durable=await read();
  const row=durable.projection.find(row=>row.words.startsWith('Notebook paragraph 18.'));
  const native=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  const unsaved=process.argv.includes('--advanced-history-unsaved');
  const saves=unsaved?pauseDraftSaves(server):null;
  try{
    await native.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await native.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    await page.waitForFunction(()=>window.browserNavigation?.state()?.index===0);
    const manuscript=page.locator('#manuscript');
    const passage=manuscript.locator('[data-block="'+row.id+'"]');
    const addition=' This new sentence belongs to the unsaved editing buffer.';
    let attempted=0;
    page.on('request',req=>{if(req.url().endsWith('/api/study-draft/save'))attempted++;});
    if(unsaved){
      await passage.evaluate(el=>{
        el.closest('#manuscript').focus({preventScroll:true});
        getSelection().collapse(el.firstChild,el.firstChild.length);
      });
      const refused=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.status()===503);
      await page.keyboard.insertText(addition);
      await refused;
      assert.equal(await passage.textContent(),row.words+addition);
      assert.equal((await read()).raw,durable.raw);
    }
    const selected=await passage.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      getSelection().setBaseAndExtent(el.firstChild,23,el.firstChild,8);
      el.scrollIntoView({block:'center'});
      return [getSelection().toString(),Math.round(el.getBoundingClientRect().top)];
    });
    const attemptedBefore=attempted;
    const entry=await page.evaluate(()=>window.browserNavigation.state().index);
    const preview=page.getByRole('group',{name:'Piece view'}).getByRole('button',{name:'Read',exact:true});
    await preview.evaluate(button=>button.focus({preventScroll:true}));
    await page.keyboard.press('Enter');
    await page.waitForFunction(start=>window.studyDraft.viewMode()==='preview'&&window.browserNavigation.state()?.index>start,entry);
    if(unsaved)assert.equal(await passage.textContent(),row.words+addition);
    await page.goBack();
    if(unsaved&&process.env.AR_CREATE_EXPECT_BASELINE){
      await page.evaluate(()=>window.browserNavigation.whenIdle());
      const result=await page.evaluate(()=>({
        mode:window.studyDraft.viewMode(),
        message:document.getElementById('wn-message')?.textContent||'',
        index:window.browserNavigation.state()?.index,
      }));
      assert.equal(result.mode,'preview',JSON.stringify(result));
      assert.ok(result.index>entry,JSON.stringify(result));
      console.log('Baseline refused to return to Edit through browser Back because this same article was unsaved.',result);
      return;
    }
    await page.waitForFunction(()=>window.studyDraft.viewMode()==='edit'&&!window.browserNavigation.isReplaying());
    const returned=await passage.evaluate(el=>{
      const selection=getSelection();
      return [selection.toString(),selection.anchorOffset,selection.focusOffset,Math.round(el.getBoundingClientRect().top)];
    });
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.notDeepEqual(returned.slice(1,3),[23,8]);
      console.log('Baseline Advanced Back changed the backward writing selection.',returned);
      return;
    }
    assert.deepEqual(returned.slice(0,3),[selected[0],23,8]);
    assert.ok(Math.abs(returned[3]-selected[1])<=3);
    if(unsaved){
      assert.equal(await passage.textContent(),row.words+addition);
      await page.goForward();
      await page.waitForFunction(()=>window.studyDraft.viewMode()==='preview'&&!window.browserNavigation.isReplaying());
      assert.equal(await passage.textContent(),row.words+addition);
      assert.equal(attempted,attemptedBefore,'history between modes does not request an additional draft save');
    }
    assert.equal((await read()).raw,durable.raw);
    console.log('Advanced Preview and browser Back retained the exact backward selection and visible passage.');
  }finally{saves?.close();await native.close();}
}

async function checkEarlyAdvanced({origin,url,scope,read,request}){
  const group={rootBindingId:scope.bindingId,parentStudyId:scope.parentStudyId};
  const options=await request('/api/study/outputs?'+new URLSearchParams(group));
  const sibling=(await request('/api/study/outputs/create',{...group,kind:'article',sourceBindingId:scope.bindingId,
    expectedNative:(await read()).expected,expectedOutput:options.expectedOutput,operationId:crypto.randomUUID()})).view;
  const missing=process.argv.includes('--early-advanced-missing');
  const pieceId=missing?'no-such-article':sibling.output.id;
  const addressed=new URL(url);
  addressed.hash='#/write/'+scope.parentStudyId+'?piece='+pieceId;
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    let seen;
    const loading=new Promise(resolve=>{seen=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route('**/api/subject/standing?*',async route=>{
      seen();
      await gate;
      await route.continue().catch(()=>{});
    },{times:1});
    await page.goto(addressed.href);
    await loading;
    await page.locator('.wr-wait').waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    release();
    const landed=await page.evaluate(()=>window.arVersionTwo.landing());
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(landed,null);
      console.log('Baseline Advanced omitted the addressed Article while Write waited for the subject.');
      return;
    }
    if(missing){
      assert.equal(landed.ok,false);
      await page.getByRole('dialog',{name:'Article unavailable',exact:true}).waitFor();
      assert.equal(await page.locator('#app').evaluate(app=>app.inert),true);
      assert.equal(landed.reason,'piece-not-found');
      console.log('An invalid Article address never opened editable words from another owner.');
    }else{
      assert.equal(landed?.ok,true,JSON.stringify(landed));
      assert.equal(await page.evaluate(()=>window.studyDraft.currentBinding().id),sibling.wordOwner.bindingId);
      assert.equal(await page.evaluate(()=>window.studyOutputConnection.selection().output.id),pieceId);
      console.log('Advanced opened the exact sibling even when Write was still loading.');
    }
  }finally{
    release?.();
    await context.close();
  }
}

async function checkUnsavedDownload({origin,url,scope,read,request}){
  const prior=await read();
  const paragraph=prior.projection.find(row=>row.safe&&row.words.startsWith('Notebook paragraph 18.'));
  const mark='an unapproved synthetic wording';
  const marked=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:prior.expected,
    operations:[{kind:'insert',id:crypto.randomUUID(),beforeId:paragraph.id,raw:'Another sentence preserves =='+mark+'==.'}]});
  assert.ok(marked.approvalReview.blocks.some(block=>block.spans.some(span=>span.preview.includes(mark))));
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers,acceptDownloads:true});
  const release=Promise.withResolvers(),arrived=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const addition=' A newly typed note for this exact Markdown file.';
    await page.route('**/api/study-draft/save',async route=>{
      const body=route.request().postDataJSON();
      if(body.operations.some(op=>op.id===paragraph.id&&op.insert?.includes(addition))){
        arrived.resolve(body);
        await release.promise;
      }
      await route.continue().catch(()=>{});
    });
    const block=page.locator('#manuscript [data-block="'+paragraph.id+'"]');
    await block.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      getSelection().collapse(el.lastChild,el.lastChild.length);
    });
    await page.keyboard.insertText(addition);
    const downloads=[];
    page.on('download',file=>downloads.push(file));
    const file=page.waitForEvent('download');
    await page.getByRole('button',{name:'Piece tools',exact:true}).click();
    await page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'Download Markdown',exact:true}).click();
    const pending=await Promise.race([arrived.promise,file.then(()=>null)]);
    assert.ok(pending,'the new paragraph words reach the guarded save before a file is created');
    assert.equal(pending.bindingId,scope.bindingId);
    assert.equal((await read()).raw,marked.raw);
    assert.equal(downloads.length,0);
    release.resolve();
    const bytes=fs.readFileSync(await (await file).path());
    const verified=await read();
    assert.ok(verified.raw.includes(paragraph.words+addition));
    assert.deepEqual(bytes,Buffer.from(verified.raw));
    assert.ok(verified.raw.includes('=='+mark+'=='));
    assert.deepEqual(verified.approvalReview.blocks,marked.approvalReview.blocks);
    assert.equal(downloads.length,1);
    await page.getByRole('link',{name:'Version three',exact:true}).click();
    await page.waitForURL(url);
    const returned=page.locator('[data-ed="'+paragraph.id+'"]');
    assert.equal(await returned.evaluate(el=>el.value),paragraph.words+addition);
    console.log('Markdown waited for the current draft to save, kept the unresolved mark intact, and returned to the exact updated draft.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkSiblingDownload({origin,url,scope,read,request}){
  const group={rootBindingId:scope.bindingId,parentStudyId:scope.parentStudyId};
  const output=await request('/api/study/outputs?'+new URLSearchParams(group));
  const first=await read();
  const volume=(await request('/api/study/outputs/create',{...group,kind:'article',sourceBindingId:scope.bindingId,
    expectedNative:first.expected,expectedOutput:output.expectedOutput,operationId:crypto.randomUUID()})).view;
  const siblingScope={...scope,bindingId:volume.wordOwner.bindingId};
  const siblingRead=()=>request('/api/study-draft/read?'+new URLSearchParams(siblingScope));
  const draft=await siblingRead();
  const part=draft.projection.find(row=>row.safe&&row.words);
  const second=await request('/api/study-draft/save',{...siblingScope,operationId:crypto.randomUUID(),expected:draft.expected,
    operations:[{kind:'text',id:part.id,from:0,to:0,insert:'Only this synthetic sibling has these words. ',seenBlockHash:part.blockHash}]});
  assert.notEqual(first.raw,second.raw);
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers,acceptDownloads:true});
  const release=Promise.withResolvers(),held=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const pieces=page.getByRole('navigation',{name:'Actual pieces'});
    const tools=page.getByRole('button',{name:'Piece tools',exact:true});
    const download=page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'Download Markdown',exact:true});
    const oldOwner=url=>url.pathname==='/api/study-draft/read'&&url.searchParams.get('bindingId')===scope.bindingId;
    await page.route(oldOwner,async route=>{
      const response=await route.fetch();
      held.resolve(response.ok());
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    },{times:1});
    const downloads=[];
    page.on('download',file=>downloads.push(file));
    const oldReply=page.waitForResponse(reply=>oldOwner(new URL(reply.url())));
    await tools.click();
    await download.click();
    assert.equal(await Promise.race([held.promise,oldReply.then(reply=>reply.ok())]),true);
    const switchPiece=async binding=>{
      await pieces.getByRole('button',{name:'Article',exact:true}).and(page.locator('.cp-tab:not([aria-current])')).click();
      await page.waitForFunction(id=>window.studyDraft?.currentBinding()?.id===id,binding);
    };
    await switchPiece(siblingScope.bindingId);
    await tools.click();
    const [siblingFile]=await Promise.all([page.waitForEvent('download'),download.click()]);
    assert.deepEqual(fs.readFileSync(await siblingFile.path()),Buffer.from(second.raw));
    release.resolve();
    assert.ok((await oldReply).ok());
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(downloads.length,1,'the late response from the previous owner did not download a file');
    assert.equal(await page.evaluate(()=>window.studyDraft.currentBinding().id),siblingScope.bindingId);
    await switchPiece(scope.bindingId);
    await tools.click();
    const [originalFile]=await Promise.all([page.waitForEvent('download'),download.click()]);
    assert.deepEqual(fs.readFileSync(await originalFile.path()),Buffer.from(first.raw));
    assert.equal(downloads.length,2);
    assert.equal((await read()).raw,first.raw);
    assert.equal((await siblingRead()).raw,second.raw);
    console.log('A held Markdown download stayed with its owner when switching siblings. Each deliberate current download matched its exact saved bytes.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkBusyDownload({origin,url,scope,read,devices}){
  const touch=process.argv.includes('--download-busy-touch');
  const device=touch?devices['iPhone 13']:{viewport:{width:1280,height:850}};
  const context=await browser.newContext({...device,extraHTTPHeaders:headers,acceptDownloads:true});
  const release=Promise.withResolvers(),firstRead=Promise.withResolvers(),secondRead=Promise.withResolvers();
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.route(address=>address.pathname==='/api/events',route=>route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const act=locator=>touch?locator.tap():locator.click();
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await act(page.getByRole('link',{name:'Advanced',exact:true}));
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    await act(page.getByRole('button',{name:'Piece tools',exact:true}));
    const menu=page.getByRole('region',{name:'Piece tools',exact:true});
    const button=menu.getByRole('button',{name:/^Download(ing)? Markdown/});
    const before=await read();
    let reads=0;
    await page.route(address=>address.pathname==='/api/study-draft/read'&&address.searchParams.get('bindingId')===scope.bindingId,async route=>{
      const response=await route.fetch();
      if(++reads===1)firstRead.resolve();
      if(reads===2)secondRead.resolve();
      await release.promise;
      await route.fulfill({response}).catch(()=>{});
    });
    const downloads=[];
    page.on('download',file=>downloads.push(file));
    const file=page.waitForEvent('download');
    await act(button);
    await Promise.race([firstRead.promise,file]);
    await act(page.getByRole('button',{name:'Piece tools',exact:true}));
    const size=await button.boundingBox();
    assert.ok(size);
    const x=size.x+size.width/2,y=size.y+size.height/2;
    if(touch)await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await Promise.race([secondRead.promise,file]);
      assert.equal(reads,2,'the duplicate clicked while verification is held sent its own request');
      const duplicate=page.waitForEvent('download',{predicate:()=>downloads.length===2});
      release.resolve();
      await file;
      await duplicate;
      console.log('Baseline sent two downloads for repeated activation during one pending verification.');
      return;
    }
    assert.equal(await button.isDisabled(),true);
    assert.equal(reads,1);
    release.resolve();
    assert.deepEqual(fs.readFileSync(await (await file).path()),Buffer.from(before.raw));
    assert.equal(reads,2,'one download reads and verifies the selected saved draft once each');
    assert.equal(downloads.length,1);
    if(!await menu.isVisible())await act(page.getByRole('button',{name:'Piece tools',exact:true}));
    await button.and(page.locator(':enabled')).waitFor();
    const [retry]=await Promise.all([page.waitForEvent('download'),act(button)]);
    assert.deepEqual(fs.readFileSync(await retry.path()),Buffer.from(before.raw));
    assert.equal(downloads.length,2,'a new deliberate activation after completion still works');
    assert.equal((await read()).raw,before.raw);
    console.log((touch?'Touch':'Desktop')+' Markdown download completed once while busy, then an explicit new request downloaded the same exact bytes.');
  }finally{
    release.resolve();
    await context.close();
  }
}

async function checkStaleDownload({origin,url,scope,read,request}){
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers,acceptDownloads:true});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.route(address=>address.pathname==='/api/events',route=>route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    await page.getByRole('button',{name:'Piece tools',exact:true}).click();
    const menu=page.getByRole('region',{name:'Piece tools',exact:true});
    const button=menu.getByRole('button',{name:'Download Markdown',exact:true});
    await button.waitFor();
    const before=await read();
    const row=before.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 19.'));
    let received;
    const staged=new Promise(resolve=>{received=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route(address=>address.pathname==='/api/study-draft/read',async route=>{
      const response=await route.fetch();
      received((await response.json()).raw);
      await gate;
      await route.fulfill({response});
    },{times:1});
    const downloads=[];
    page.on('download',file=>downloads.push(file));
    const oldFile=process.env.AR_CREATE_EXPECT_BASELINE?page.waitForEvent('download',{timeout:8000}):null;
    await button.click();
    assert.equal(await staged,before.raw);
    const insert=' A later saved word from the other window.';
    const changed=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:before.expected,
      operations:[{kind:'text',id:row.id,from:row.words.length,to:row.words.length,insert,seenBlockHash:row.blockHash}]});
    assert.ok(changed.raw.includes(insert));
    release();
    if(oldFile){
      assert.deepEqual(fs.readFileSync(await (await oldFile).path()),Buffer.from(before.raw));
      console.log('Baseline downloaded older bytes after the saved article had advanced.');
      return;
    }
    await page.getByText('The saved draft changed. Inspect the saved copy before downloading Markdown.',{exact:true}).and(page.locator(':visible')).first().waitFor();
    assert.equal(downloads.length,0);
    assert.equal((await read()).raw,changed.raw);
    await page.getByRole('link',{name:'Version three',exact:true}).click();
    await page.waitForURL(url);
    const paragraph=page.locator('[data-ed="'+row.id+'"]');
    assert.equal(await paragraph.evaluate(el=>el.value),row.words+insert);
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    await page.getByRole('button',{name:'Piece tools',exact:true}).click();
    const retry=page.waitForEvent('download',{timeout:8000});
    await button.click();
    assert.deepEqual(fs.readFileSync(await (await retry).path()),Buffer.from(changed.raw));
    assert.equal(downloads.length,1);
    console.log('A stale download was refused. Returning and retrying the same Article downloaded the newer exact bytes.');
  }finally{release?.();await context.close();}
}

async function checkRacingReviewReads({origin,url,scope,read,request}){
  const reading=process.argv.some(arg=>arg.startsWith('--read-racing-'));
  const oldFailure=process.argv.includes('--read-racing-failure');
  const mode=reading?'Read':'Check';
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.locator('.wr-seg').getByRole('link',{name:mode,exact:true}).click();
    const initial=await read();
    const row=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 14.'));
    const passage=page.locator(reading?'[data-rd-text] [data-row="'+row.id+'"]':'[data-ck-p="'+row.id+'"]');
    await passage.waitFor();
    const update=async insert=>{
      const current=await read();
      const previous=current.projection.find(block=>block.id===row.id);
      return request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:current.expected,
        operations:[{kind:'text',id:row.id,from:previous.words.length,to:previous.words.length,insert,seenBlockHash:previous.blockHash}]});
    };
    let received;
    const held=new Promise(resolve=>{received=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const routePath=address=>address.pathname==='/api/study-draft/read';
    await page.route(routePath,async route=>{
      const response=await route.fetch();
      received((await response.json()).raw);
      await gate;
      if(oldFailure)await route.fulfill({status:503,json:{error:'Synthetic failure of the older read'}});
      else await route.fulfill({response});
    },{times:1});
    const older=await update(' A first revision from another window.');
    assert.equal(await held,older.raw);
    const newer=await update(' The next saved sentence came afterward.');
    const newest=newer.projection.find(block=>block.id===row.id).words;
    await passage.getByText(newest,{exact:true}).waitFor();
    const late=page.waitForResponse(response=>routePath(new URL(response.url())));
    release();
    assert.equal((await late).status(),oldFailure?503:200);
    const warning=page.locator('[data-rd-stale]');
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      if(oldFailure)await warning.waitFor();
      else await passage.getByText(older.projection.find(block=>block.id===row.id).words,{exact:true}).waitFor();
      console.log(mode+(oldFailure?' showed an obsolete network warning.':' replaced the visible current revision with an earlier read returned out of order.'));
      return;
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await passage.textContent(),newest);
    if(reading)assert.equal(await warning.isVisible(),false);
    assert.equal((await read()).raw,newer.raw);
    console.log(mode+' kept the newer saved words and status after an older read completed late.');
  }finally{release?.();await context.close();}
}

async function checkLateReceipt({origin,url,scope,read,request}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.route(address=>address.pathname==='/api/events',route=>route.abort());
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.locator('.wr-seg').getByRole('link',{name:'Check',exact:true}).click();
    const button=page.getByRole('button',{name:/^Check saved draft/});
    await button.waitFor();
    const initial=await read();
    const row=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 15.'));
    const passage=page.locator('[data-ck-p="'+row.id+'"]');
    await passage.waitFor();
    let checked;
    const serverDone=new Promise(resolve=>{checked=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const checkPath=address=>address.pathname==='/api/study-draft/check';
    await page.route(checkPath,async route=>{
      if(route.request().method()!=='POST')return route.fallback();
      const response=await route.fetch();
      checked({ok:response.ok(),body:await response.json()});
      await gate;
      await route.fulfill({response});
    });
    const reply=page.waitForResponse(response=>checkPath(new URL(response.url()))&&response.request().method()==='POST');
    await button.click();
    const receipt=await serverDone;
    assert.equal(receipt.ok,true,JSON.stringify(receipt.body));
    assert.equal(receipt.body.proof.expected.workflow.draft,initial.expected.workflow.draft);
    const insert=' This sentence arrived after the completed mechanical check.';
    const changed=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
      operations:[{kind:'text',id:row.id,from:row.words.length,to:row.words.length,insert,seenBlockHash:row.blockHash}]});
    const offline=process.argv.includes('--check-late-receipt-offline');
    if(offline){
      await page.route(address=>address.pathname==='/api/study-draft/read',
        route=>route.fulfill({status:503,json:{error:'Synthetic saved words unavailable'}}),{times:1});
    }
    release();
    assert.ok((await reply).ok());
    const result=page.locator('[data-ck-state]');
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await result.getByText('Covers the current saved revision.',{exact:true}).waitFor();
      assert.equal(await passage.textContent(),row.words);
      console.log('Baseline called a completed check current after an independent save while its response was delayed.');
      return;
    }
    if(offline){
      await result.getByText('Saved revision not confirmed',{exact:true}).waitFor();
      assert.equal(await page.getByRole('button',{name:'Show in the words',exact:true}).count(),0);
      await page.getByRole('button',{name:'Load current saved draft',exact:true}).click();
    }
    await passage.getByText(row.words+insert,{exact:true}).waitFor();
    const status=offline?/^(Outdated check|Checks held)$/:/^Outdated check$/;
    await result.getByText(status).waitFor();
    assert.equal(await result.getByText('Covers the current saved revision.',{exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Show in the words',exact:true}).count(),0);
    assert.equal((await read()).raw,changed.raw);
    console.log('A delayed check was identified as older and its findings could not jump into the new words.');
  }finally{release?.();await context.close();}
}

async function checkReadSelectionUpdates({origin,url,scope,read,server,devices}){
  const saves=pauseDraftSaves(server);
  const current=await read();
  try{
    for(const [mode,device] of [['saved',{viewport:{width:1280,height:850}}],['preview',devices['iPhone 13']]]){
      const context=await browser.newContext({...device,extraHTTPHeaders:headers});
      try{
        await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
        const reader=await context.newPage(),writer=await context.newPage();
        reader.setDefaultTimeout(8500);
        const row=current.projection.find(item=>item.words.startsWith('Notebook paragraph 18.'));
        const edit=page=>page.locator('[data-ed="'+row.id+'"]');
        await writer.goto(url);
        await edit(writer).waitFor();
        const readURL=new URL(url);
        readURL.hash=readURL.hash.replace('#/write/','#/read/');
        const preview=mode==='preview'?row.words+' A sentence visible only in this unsaved preview.':row.words;
        if(mode==='preview'){
          await reader.goto(url);
          await edit(reader).fill(preview);
          await reader.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).tap();
        }else await reader.goto(readURL.href);
        const body=reader.locator('[data-rd-text]');
        const paragraph=body.getByText(preview,{exact:true});
        await paragraph.waitFor();
        const view=el=>{
          const range=getSelection();
          return {text:range.toString(),anchor:range.anchorOffset,end:range.focusOffset,
            top:Math.round(el.getBoundingClientRect().top)};
        };
        await paragraph.evaluate(el=>{
          el.scrollIntoView({block:'center'});
          getSelection().setBaseAndExtent(el.firstChild,19,el.firstChild,6);
        });
        const at=await paragraph.evaluate(view);
        assert.deepEqual([at.anchor,at.end],[19,6]);
        assert.equal(at.text,preview.slice(6,19));
        await reader.evaluate(key=>{
          window.fixtureReadUpdates=0;
          window.addEventListener('storage',event=>{
            if(event.key===key||event.key?.startsWith(key+':'))window.fixtureReadUpdates++;
          });
        },'ar-v3-write:'+scope.bindingId);
        await edit(writer).fill(row.words+' Another tab is keeping its own unfinished sentence.');
        await reader.waitForFunction(()=>window.fixtureReadUpdates>0);
        if(mode==='saved')await reader.getByText(/This page shows the saved version/).waitFor();
        assert.equal(await paragraph.textContent(),preview);
        await reader.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const after=await paragraph.evaluate(view);
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          assert.equal(after.text,'');
          console.log('Baseline cleared a selection from the '+mode+' view after an independent tab typed.');
        }else{
          assert.deepEqual([after.text,after.anchor,after.end],[at.text,at.anchor,at.end]);
          assert.ok(Math.abs(after.top-at.top)<=1,'the selected passage stays at the same viewport position');
          const received=await reader.evaluate(()=>window.fixtureReadUpdates);
          await edit(writer).fill(row.words);
          await reader.waitForFunction(previous=>window.fixtureReadUpdates>previous,received);
          if(mode==='saved')await reader.getByText(/This page shows the saved version/).waitFor({state:'hidden'});
          await reader.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.deepEqual(await paragraph.evaluate(view),at);
          console.log('The '+mode+' view kept its exact selection and passage after an independent tab typed.');
        }
      }finally{await context.close();}
    }
    assert.equal((await read()).raw,current.raw);
  }finally{saves.close();}
}

async function checkFailedReviewRefresh({origin,url,scope,read,request}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.locator('.wr-seg').getByRole('link',{name:'Check',exact:true}).click();
    await page.getByRole('button',{name:/^Check saved draft/}).click();
    const state=page.locator('[data-ck-state]');
    const coverage=state.getByText('Covers the current saved revision.',{exact:true});
    await coverage.waitFor();
    const initial=await read();
    const row=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 16.'));
    const insert=' A revision arrived while the Check tab could not reload.';
    const readURL=url=>url.pathname==='/api/study-draft/read';
    await page.route(readURL,route=>route.fulfill({status:503,json:{error:'Synthetic saved draft read failure'}}),{times:1});
    const failed=page.waitForResponse(response=>readURL(new URL(response.url()))&&response.status()===503);
    const changed=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
      operations:[{kind:'text',id:row.id,from:row.words.length,to:row.words.length,insert,seenBlockHash:row.blockHash}]});
    await failed;
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await coverage.isVisible(),true);
      console.log('Baseline still called the check current after a saved change and failed automatic refresh.');
      return;
    }
    await state.getByText('Saved revision not confirmed',{exact:true}).waitFor();
    assert.equal(await coverage.count(),0);
    assert.equal(await page.getByRole('button',{name:'Show in the words',exact:true}).count(),0);
    await page.getByRole('button',{name:'Load current saved draft',exact:true}).click();
    const passage=page.locator('[data-ck-p="'+row.id+'"]');
    await passage.getByText(row.words+insert,{exact:true}).waitFor();
    assert.equal(await coverage.count(),0);
    assert.equal((await read()).raw,changed.raw);
    console.log('A failed reload after a newer save dropped the old current claim and Retry displayed the new words.');
  }finally{await context.close();}
}

async function checkReadOpening({origin,url,scope,read,request}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.addInitScript(()=>{
      const later=window.setTimeout.bind(window);
      window.setTimeout=(fn,ms,...args)=>{
        if(ms!==250||!window.observeOpeningRead||typeof fn!=='function')return later(fn,ms,...args);
        return later((...values)=>{window.readRefreshTimerRan=true;fn(...values);},ms,...args);
      };
    });
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    let arrived;
    const waiting=new Promise(resolve=>{arrived=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const readURL=address=>address.pathname==='/api/study-draft/read';
    await page.route(readURL,async route=>{
      const response=await route.fetch();
      arrived((await response.json()).raw);
      await gate;
      await route.fulfill({response});
    },{times:1});
    await page.locator('.wr-seg').getByRole('link',{name:'Read',exact:true}).click();
    const initial=await read();
    assert.equal(await waiting,initial.raw);
    const row=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 20.'));
    const insert=' New words saved while Read was still opening.';
    await page.evaluate(()=>{window.observeOpeningRead=true;});
    const changed=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
      operations:[{kind:'text',id:row.id,from:row.words.length,to:row.words.length,insert,seenBlockHash:row.blockHash}]});
    await page.waitForFunction(()=>window.readRefreshTimerRan===true);
    const keyboardRetry=process.argv.includes('--read-keyboard-retry');
    const offline=keyboardRetry||process.argv.includes('--read-opening-offline');
    if(offline)await page.route(readURL,route=>route.fulfill({status:503,json:{error:'Synthetic update missing'}}),{times:1});
    const returned=page.waitForResponse(response=>readURL(new URL(response.url()))&&response.ok());
    release();
    await returned;
    const passage=page.locator('[data-rd-text] [data-row="'+row.id+'"]');
    if(process.env.AR_CREATE_EXPECT_BASELINE&&!keyboardRetry){
      await passage.getByText(row.words,{exact:true}).waitFor();
      assert.equal(await page.locator('[data-rd-stale]').isVisible(),false);
      console.log('Baseline opened the older saved words after missing a change during startup.');
      return;
    }
    if(offline){
      await page.getByText(/Newer words exist, but they could not be read/).waitFor();
      assert.equal(await passage.textContent(),row.words);
      const retry=page.getByRole('button',{name:'Try again',exact:true});
      if(keyboardRetry){
        await page.route(readURL,route=>route.fulfill({status:503,json:{error:'Synthetic retry still unavailable'}}),{times:1});
        await retry.focus();
        const failure=page.waitForResponse(response=>readURL(new URL(response.url()))&&response.status()===503);
        await page.keyboard.press('Enter');
        await failure;
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const active=await retry.evaluate(button=>document.activeElement===button);
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          assert.equal(active,false);
          console.log('Baseline lost keyboard focus on Try again after a second Read failure.');
          return;
        }
        assert.equal(active,true,'the existing Retry remains focused after another failed read');
        await page.keyboard.press('Space');
      }else await retry.click();
    }
    await passage.getByText(row.words+insert,{exact:true}).waitFor();
    assert.equal(await page.locator('[data-rd-stale]').isVisible(),false);
    assert.equal((await read()).raw,changed.raw);
    console.log('Read caught the save that arrived before its first draft response, then showed the exact newer revision.');
  }finally{release?.();await context.close();}
}

async function checkAdvancedUndoWhileTyping({origin,url,scope,read,request}){
  const initial=await read();
  const target=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 9.'));
  const other=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 10.'));
  const extra=' These are the earlier words to take back.';
  const ime=process.argv.includes('--advanced-undo-ime');
  const overlap=process.argv.includes('--advanced-undo-overlap');
  const uncommitted=process.argv.includes('--advanced-undo-reload-uncommitted');
  const reload=uncommitted||process.argv.includes('--advanced-undo-reload');
  const later=ime?' 日本':' These newer words belong to the next paragraph.';
  await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
    operations:[{kind:'text',id:target.id,from:target.words.length,to:target.words.length,insert:extra,seenBlockHash:target.blockHash}]});
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const manuscript=page.locator('#manuscript');
    const chosen=manuscript.locator('[data-block="'+target.id+'"]');
    const typed=overlap?chosen:manuscript.locator('[data-block="'+other.id+'"]');
    const earlier=overlap?target.words+extra:other.words;
    assert.equal(await chosen.textContent(),target.words+extra);
    await page.getByRole('button',{name:'Piece tools',exact:true}).click();
    await page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'History',exact:true}).click();
    const history=page.locator('#wbf-drawer[data-tool="history"]');
    const undo=history.getByRole('button',{name:'Undo saved edit',exact:true});
    if(process.argv.some(arg=>arg==='--advanced-undo-refused'||arg==='--advanced-undo-lost-reply')){
      await checkUndoNetworkFailure({page,undo,chosen,read,target,extra});
      return;
    }
    let serverAnswered;
    const committed=new Promise(resolve=>{serverAnswered=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    const undoPath=url=>url.pathname==='/api/study-draft/undo';
    let submittedId;
    await page.route(undoPath,async route=>{
      submittedId=route.request().postDataJSON().operationId;
      if(uncommitted){
        serverAnswered(true);
        await gate;
        await route.abort().catch(()=>{});
        return;
      }
      const response=await route.fetch();
      serverAnswered(response.ok());
      await gate;
      await route.fulfill({response}).catch(()=>{});
    },{times:1});
    const replied=reload?null:page.waitForResponse(response=>undoPath(new URL(response.url())));
    await undo.click();
    assert.equal(await committed,true);
    assert.equal((await read()).projection.find(block=>block.id===target.id).words,target.words+(uncommitted?extra:''));
    await typed.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      getSelection().collapse(el.firstChild,el.firstChild.length);
    });
    let keyboard;
    if(ime){
      keyboard=await context.newCDPSession(page);
      await keyboard.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
      assert.equal(await typed.textContent(),other.words+' にほん');
    }else{
      await page.keyboard.insertText(later);
      assert.equal(await typed.textContent(),earlier+later);
    }
    if(!ime&&!overlap)await typed.evaluate(el=>getSelection().setBaseAndExtent(el.firstChild,16,el.firstChild,8));
    if(reload){
      await page.reload({waitUntil:'domcontentloaded',timeout:advancedReadyTimeout});
      release();
      await typed.waitFor();
      if(uncommitted){
        await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().click();
        const recovery=page.locator('#draft-recovery-task');
        const retry=page.waitForResponse(response=>undoPath(new URL(response.url())));
        await recovery.getByRole('button',{name:'Retry exact save',exact:true}).click();
        const replay=await retry;
        assert.ok(replay.ok(),await replay.text());
        assert.equal(replay.request().postDataJSON().operationId,submittedId);
        await recovery.getByRole('button',{name:'Back to Write',exact:true}).click();
      }
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await chosen.textContent(),target.words+extra);
        assert.equal(await typed.textContent(),other.words+later);
        assert.equal((await read()).projection.find(row=>row.id===target.id).words,target.words);
        console.log('Baseline reload left already-undone wording in the editor and halted the independent new typing.');
        return;
      }
    }else{
      release();
      assert.ok((await replied).ok());
    }
    if(overlap){
      await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().waitFor();
      assert.equal(await typed.textContent(),earlier+later);
      assert.equal((await read()).projection.find(block=>block.id===target.id).words,target.words);
      console.log('Undo and new typing on the same paragraph kept both versions separate for review.');
      return;
    }
    if(ime){
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await chosen.getByText(target.words,{exact:true}).waitFor();
        assert.equal(await typed.textContent(),other.words);
        console.log('Baseline saved Undo detached the editor while a conversion was still pending.');
        return;
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await typed.textContent(),other.words+' にほん');
      assert.equal(await chosen.textContent(),target.words+extra);
      await keyboard.send('Input.insertText',{text:later});
    }
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      const recover=page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first();
      await recover.click();
      const recovery=page.locator('#draft-recovery-task');
      await recovery.getByRole('heading',{name:'Recover writing',exact:true}).waitFor();
      const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
      await recovery.getByRole('button',{name:'Keep mine',exact:true}).click();
      await saved;
      const result=await read();
      assert.equal(result.projection.find(block=>block.id===target.id).words,target.words+extra);
      assert.equal(result.projection.find(block=>block.id===other.id).words,other.words+later);
      console.log('Baseline reintroduced the earlier words undone on another paragraph when keeping the newer typing.');
      return;
    }
    await chosen.getByText(target.words,{exact:true}).waitFor();
    assert.equal(await typed.textContent(),other.words+later);
    if(!ime&&!reload){
      assert.deepEqual(await typed.evaluate(()=>[getSelection().anchorOffset,getSelection().focusOffset]),[16,8]);
    }
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-draft-status]')].some(node=>node.textContent.includes('Saved')));
    const result=await read();
    assert.equal(result.projection.find(block=>block.id===target.id).words,target.words);
    assert.equal(result.projection.find(block=>block.id===other.id).words,other.words+later);
    console.log('Saved Undo remained exact while subsequent words in the neighboring paragraph were kept.');
  }finally{release?.();await context.close();}
}

async function checkLegacyDraft({origin,url,scope,read,server,request}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let paused;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
    const initial=await read();
    const row=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 17.'));
    const key='ar-v3-write:'+scope.bindingId;
    const earlier=row.words+' Exact words in an older recovery copy.';
    const revised=row.words+' My newer intentional writing.';
    const conflict=process.argv.includes('--legacy-conflict');
    const changedSource=process.argv.includes('--legacy-changed-source');
    const reloadOutage=changedSource||process.argv.includes('--legacy-reload-outage');
    const outage=reloadOutage||process.argv.includes('--legacy-storage-outage');
    if(conflict){
      await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
        operations:[{kind:'text',id:row.id,from:row.words.length,to:row.words.length,insert:' My newer intentional writing.',seenBlockHash:row.blockHash}]});
      paused=pauseDraftSaves(server);
    }
    if(outage)paused=pauseDraftSaves(server);
    const first=await context.newPage();
    first.setDefaultTimeout(8500);
    const paragraph=page=>page.locator('[data-ed="'+row.id+'"]');
    await first.addInitScript(({key,words,id,original})=>{
      if(sessionStorage.getItem('synthetic-older-buffer'))return;
      sessionStorage.setItem('synthetic-older-buffer','seeded');
      localStorage.setItem(key,JSON.stringify({v:1,edits:[[id,words,original]],added:[]}));
    },{key,words:earlier,id:row.id,original:row.words});
    if(outage){
      await first.addInitScript(base=>{
        window.refuseLegacyDeviceCopy=true;
        const set=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(window.refuseLegacyDeviceCopy&&this===localStorage&&key.startsWith(base+':'))throw new DOMException('Synthetic private-slot write failure','QuotaExceededError');
          return set.call(this,key,value);
        };
      },key);
    }
    await first.goto(url);
    if(conflict){
      const pair=first.locator('[data-row="'+row.id+'"] .wr-two');
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        assert.equal(await paragraph(first).evaluate(el=>el.value),earlier);
        assert.equal(await pair.count(),0);
        console.log('Baseline treated older unversioned words as an ordinary edit over a newer saved passage.');
      }else{
        await pair.getByText(revised,{exact:true}).waitFor();
        await pair.getByText(earlier,{exact:true}).waitFor();
        assert.equal((await read()).projection.find(block=>block.id===row.id).words,revised);
        console.log('An older version-one copy with a different original passage required an explicit choice.');
      }
      return;
    }
    assert.equal(await paragraph(first).evaluate(el=>el.value),earlier);
    if(outage){
      const originalCopy=await first.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
      assert.equal(originalCopy.edits[0][1],earlier,'the app does not erase the older record when the device copy fails');
      assert.equal((await read()).projection.find(block=>block.id===row.id).words,row.words);
      if(reloadOutage){
        await first.reload();
        assert.equal(await paragraph(first).evaluate(el=>el.value),earlier);
        await first.evaluate(()=>{window.refuseLegacyDeviceCopy=false;});
        const replacement=row.words+' Another older writer changed the shared record.';
        if(changedSource)await first.evaluate(({key,id,original,replacement})=>{
          localStorage.setItem(key,JSON.stringify({v:1,edits:[[id,replacement,original]],added:[]}));
        },{key,id:row.id,original:row.words,replacement});
        await paragraph(first).fill(row.words);
        assert.equal(await paragraph(first).evaluate(el=>el.value),row.words);
        if(changedSource){
          const retained=await first.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
          assert.equal(retained.edits[0][1],replacement);
          console.log('A genuinely changed shared recovery record was preserved when the prior migration finished.');
          return;
        }
        const second=await context.newPage();
        await second.goto(url);
        const reopened=await paragraph(second).evaluate(el=>el.value);
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          assert.equal(reopened,earlier);
          console.log('Baseline replayed the migrated older copy after reloading through a quota outage and deliberately reverting.');
        }else{
          assert.equal(reopened,row.words);
          assert.equal(await second.evaluate(key=>localStorage.getItem(key),key),null);
          console.log('Migration ownership survived a blocked reload, and a later deliberate revert retired only that older copy.');
        }
      }else console.log('A blocked device copy left the exact older recovery record intact.');
      return;
    }
    const priorSave=first.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await first.locator('.wr-title').click();
    await priorSave;
    assert.equal((await read()).projection.find(block=>block.id===row.id).words,earlier);
    const newSave=first.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
    await paragraph(first).fill(revised);
    await first.locator('.wr-title').click();
    await newSave;
    assert.equal((await read()).projection.find(block=>block.id===row.id).words,revised);
    paused=pauseDraftSaves(server);
    const second=await context.newPage();
    await second.goto(url);
    const actual=await paragraph(second).evaluate(el=>el.value);
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.equal(actual,earlier);
      console.log('Baseline restored a migrated older recovery record over the newer intentionally saved words in a fresh tab.');
      return;
    }
    assert.equal(actual,revised);
    assert.equal(await second.evaluate(key=>localStorage.getItem(key),key),null);
    assert.equal((await read()).projection.find(block=>block.id===row.id).words,revised);
    console.log('A real version-one recovery copy opened and saved once; a fresh tab kept the later deliberate revision.');
  }finally{paused?.close();await context.close();}
}

async function checkSaveSubjectSwitch({origin,url,piece,scope,read,request}){
  await fillDemo(origin,{only:['straw-over-the-rows']});
  const otherSubject='demo-straw-over-the-rows';
  const otherProject=await request('/api/subject/standing?parentStudyId='+otherSubject);
  const otherPiece=otherProject.forms.find(form=>form.kind==='article').id;
  const otherBinding=otherProject.facts.bindingId;
  const readOther=()=>request('/api/study-draft/read?'+new URLSearchParams({bindingId:otherBinding,parentStudyId:otherSubject}));
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    const source=await page.locator('[data-ed]').nth(14).getAttribute('data-ed');
    const first=page.locator('[data-ed="'+source+'"]');
    const original=await first.evaluate(el=>el.value);
    const started=original+' The first subject started saving.';
    const latest=started+' These remaining words belong only to the first subject.';
    const save=address=>address.pathname==='/api/study-draft/save';
    let accepted;
    const thenSaved=new Promise(resolve=>{accepted=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route(save,async route=>{
      const input=route.request().postDataJSON();
      if(input.bindingId!==scope.bindingId)return route.continue();
      const reply=await route.fetch();
      accepted(reply.status());
      await gate;
      await route.fulfill({response:reply});
    },{times:1});
    await first.fill(started);
    await page.locator('.wr-title').click();
    assert.equal(await thenSaved,200);
    await first.fill(latest);
    const top=await first.evaluate(el=>{
      el.setSelectionRange(12,22,'backward');
      el.scrollIntoView({block:'center'});
      return Math.round(el.getBoundingClientRect().top);
    });
    await findWriting(page,origin,otherProject.title,otherSubject,otherPiece);
    const otherBefore=await readOther();
    const other=page.locator('[data-ed]').first();
    const otherId=await other.getAttribute('data-ed');
    const otherWords=(await other.evaluate(el=>el.value))+' A separate sentence belongs only to the second subject.';
    const otherSaved=page.waitForResponse(response=>save(new URL(response.url()))&&response.request().postDataJSON().bindingId===otherBinding&&response.ok());
    await other.fill(otherWords);
    await page.locator('.wr-title').click();
    await otherSaved;
    const otherAfter=await readOther();
    const delayed=page.waitForResponse(response=>save(new URL(response.url()))&&response.request().postDataJSON().bindingId===scope.bindingId&&response.ok());
    release();
    await delayed;
    assert.equal(await other.evaluate(el=>el.value),otherWords);
    assert.equal(otherAfter.projection.find(block=>block.id===otherId).words,otherWords);
    assert.notEqual(otherAfter.raw,otherBefore.raw);
    await findWriting(page,origin,'The first cup',scope.parentStudyId,piece);
    assert.deepEqual(await first.evaluate(el=>[el.value,el.selectionStart,el.selectionEnd,getSelection().anchorOffset>getSelection().focusOffset]),[latest,12,22,true]);
    assert.ok(Math.abs((await first.evaluate(el=>Math.round(el.getBoundingClientRect().top)))-top)<=3);
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-wr-saved]')].some(el=>/^Saved/.test(el.textContent)));
    assert.equal((await read()).projection.find(block=>block.id===source).words,latest);
    assert.equal((await readOther()).raw,otherAfter.raw);
    console.log('Find switched subjects during a held save; exact independent words and the original editing position survived.');
  }finally{release?.();await context.close();}
}

async function checkUndoNetworkFailure({page,undo,chosen,read,target,extra}){
  const lost=process.argv.includes('--advanced-undo-lost-reply');
  const isUndo=address=>address.pathname==='/api/study-draft/undo';
  const requested=[];
  await page.route(isUndo,async route=>{
    requested.push(route.request().postDataJSON());
    if(lost){
      const response=await route.fetch();
      assert.ok(response.ok(),await response.text());
      await route.abort('connectionreset');
    }else await route.fulfill({status:503,json:{error:'Synthetic Undo network failure'}});
  },{times:1});
  const transfer=lost
    ?page.waitForEvent('requestfailed',req=>isUndo(new URL(req.url())))
    :page.waitForResponse(resp=>isUndo(new URL(resp.url()))&&resp.status()===503);
  await undo.click();
  await transfer;
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const stale=await page.evaluate(()=>window.studyDraft.currentProof());
    assert.equal(stale.dirty,true);
    assert.equal(await chosen.textContent(),target.words+extra);
    assert.equal((await read()).projection.find(block=>block.id===target.id).words,lost?target.words:target.words+extra);
    console.log(lost?'Baseline still showed and held the pre-Undo draft after the server committed.'
      :'Baseline left an already saved draft marked as restoring after Undo was refused.');
    return;
  }
  if(!lost){
    await page.waitForFunction(()=>window.studyDraft.currentProof()?.dirty===false);
    assert.equal(await chosen.textContent(),target.words+extra);
    const retry=page.waitForResponse(resp=>isUndo(new URL(resp.url()))&&resp.ok());
    await undo.click();
    await retry;
  }
  await chosen.getByText(target.words,{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>window.studyDraft.currentProof().dirty),false);
  assert.equal((await read()).projection.find(block=>block.id===target.id).words,target.words);
  assert.equal(requested.length,1);
  console.log(lost?'A lost Undo reply was reconciled with its exact saved receipt, without repeating the operation.'
    :'An explicit refusal preserved the saved draft and Undo succeeded on retry.');
}

async function checkConcurrentWriters({origin,url,read}){
  const context=await browser.newContext({extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    await context.route(address=>address.pathname==='/api/events',route=>route.abort());
    const a=await context.newPage(),b=await context.newPage();
    a.setDefaultTimeout(8500);b.setDefaultTimeout(8500);
    await Promise.all([a.goto(url),b.goto(url)]);
    const overlap=process.argv.includes('--multi-tab-autosave-overlap');
    const first=a.locator('[data-ed]').nth(14),second=b.locator('[data-ed]').nth(overlap?14:17);
    const [firstId,secondId]=await Promise.all([first.getAttribute('data-ed'),second.getAttribute('data-ed')]);
    const [beforeA,beforeB]=await Promise.all([first.evaluate(el=>el.value),second.evaluate(el=>el.value)]);
    const wordsA=beforeA+' An independent sentence from the first tab.';
    const wordsB=beforeB+' A different sentence from the second tab.';
    const isSave=address=>address.pathname==='/api/study-draft/save';
    let started;
    const pending=new Promise(resolve=>{started=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await b.route(isSave,async route=>{started(route.request().postDataJSON());await gate;await route.continue();},{times:1});
    await second.fill(wordsB);
    await b.locator('.wr-title').click();
    const sent=await pending;
    const savedA=a.waitForResponse(response=>isSave(new URL(response.url()))&&response.ok());
    await first.fill(wordsA);
    await a.locator('.wr-title').click();
    await savedA;
    const rejected=b.waitForResponse(response=>isSave(new URL(response.url()))&&response.status()===409);
    const savedB=overlap?null:b.waitForResponse(response=>isSave(new URL(response.url()))&&response.ok());
    release();
    const stale=await rejected;
    assert.equal(stale.request().postDataJSON().operationId,sent.operationId);
    if(overlap){
      const pair=b.locator('[data-row="'+secondId+'"] .wr-two');
      await pair.getByText(wordsA,{exact:true}).waitFor();
      await pair.getByText(wordsB,{exact:true}).waitFor();
      assert.equal((await read()).projection.find(row=>row.id===firstId).words,wordsA);
      assert.equal(await first.evaluate(el=>el.value),wordsA);
      console.log('Two real writers changing the same passage retained both versions and required an explicit decision.');
    }else{
      await savedB;
      const durable=await read();
      assert.equal(durable.projection.find(row=>row.id===firstId).words,wordsA);
      assert.equal(durable.projection.find(row=>row.id===secondId).words,wordsB);
      await Promise.all([a.reload(),b.reload()]);
      assert.equal(await first.evaluate(el=>el.value),wordsA);
      assert.equal(await second.evaluate(el=>el.value),wordsB);
      console.log('Two real writers changing different paragraphs both recovered their exact saved words after the stale write retried.');
    }
  }finally{release?.();await context.close();}
}

async function checkApprovalWhileWriting({origin,url,scope,read,request}){
  const ime=process.argv.includes('--approval-ime');
  const reload=process.argv.includes('--approval-reload');
  const original=await read();
  const anchor=original.projection.find(row=>row.safe&&row.words.startsWith('Notebook paragraph 12.'));
  const kept='wording the writer chose to keep',otherMark='another wording still marked';
  const raw='Here is =='+kept+'==, beside =='+otherMark+'==.';
  const marked=await request('/api/study-draft/save',{...scope,expected:original.expected,operationId:crypto.randomUUID(),
    operations:[{kind:'insert',id:crypto.randomUUID(),beforeId:anchor.id,raw}]});
  assert.ok(marked.approvalReview.blocks.some(block=>block.spans.some(span=>span.preview.includes(kept))));
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(9000);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const review=page.locator('.draft-mark-approval').filter({hasText:kept});
    const typed=page.locator('#manuscript [data-block="'+anchor.id+'"]');
    const added=ime?' 日本':' My later independent synthetic words.';
    const isApproval=request=>request.url().endsWith('/api/study-draft/save')&&request.postDataJSON()?.operations?.[0]?.kind==='approveMark';
    let arrived;
    const committed=new Promise(resolve=>{arrived=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route('**/api/study-draft/save',async route=>{
      if(!isApproval(route.request())){await route.continue();return;}
      const response=await route.fetch();
      arrived(response.ok());
      await gate;
      await route.fulfill({response}).catch(()=>{});
    });
    const ack=reload?null:page.waitForResponse(response=>isApproval(response.request())&&response.ok());
    await review.getByRole('button',{name:'Keep wording',exact:true}).click();
    assert.equal(await committed,true);
    assert.ok(!(await read()).raw.includes('=='+kept+'=='));
    await typed.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      getSelection().collapse(el.firstChild,el.firstChild.length);
    });
    let keyboard;
    if(ime){
      keyboard=await context.newCDPSession(page);
      await keyboard.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
      assert.equal(await typed.textContent(),anchor.words+' にほん');
    }else{
      await page.keyboard.insertText(added);
      assert.equal(await typed.textContent(),anchor.words+added);
    }
    if(reload){
      await page.reload({waitUntil:'domcontentloaded',timeout:advancedReadyTimeout});
      release();
      await typed.waitFor();
    }else{
      release();await ack;
    }
    if(ime){
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await typed.textContent(),anchor.words+' にほん');
      await keyboard.send('Input.insertText',{text:added});
    }
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      const recovery=page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first();
      await recovery.click();
      await page.locator('#draft-recovery-task').getByText(/words changed during approval/i).waitFor();
      assert.equal((await read()).projection.find(row=>row.id===anchor.id).words,anchor.words);
      console.log('Baseline put an unrelated new paragraph edit into recovery after the wording approval had safely committed.');
      return;
    }
    await review.waitFor({state:'detached'});
    assert.equal(await typed.textContent(),anchor.words+added);
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-draft-status]')].some(node=>node.textContent.includes('Saved')));
    const result=await read();
    assert.equal(result.projection.find(row=>row.id===anchor.id).words,anchor.words+added);
    assert.ok(result.raw.includes('Here is '+kept+', beside =='+otherMark+'==.'));
    console.log('A saved wording approval stayed exact while later independent typing saved next to it.');
  }finally{release?.();await context.close();}
}

async function checkAdvancedRestoreWhileTyping({origin,url,scope,read,request}){
  const initial=await read();
  const target=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 9.'));
  const other=initial.projection.find(block=>block.safe&&block.words.startsWith('Notebook paragraph 10.'));
  const ime=process.argv.includes('--advanced-restore-ime');
  const newer=process.argv.includes('--advanced-restore-newer');
  const reload=newer||process.argv.includes('--advanced-restore-reload');
  const recover=process.argv.includes('--advanced-restore-recover');
  const first=' This earlier wording belongs in the restored version.';
  const extra=' This later wording is left behind by the restore.';
  const later=ime?' 日本':' This separate paragraph was edited while the restore replied.';
  const addVersion=async append=>{
    const prior=await read();
    const line=prior.projection.find(row=>row.id===target.id);
    const operationId=crypto.randomUUID();
    await request('/api/study-draft/save',{...scope,operationId,expected:prior.expected,
      operations:[{kind:'text',id:line.id,from:line.words.length,to:line.words.length,insert:append,seenBlockHash:line.blockHash}]});
    return operationId;
  };
  const earlier=await addVersion(first);
  await addVersion(extra);
  const context=await browser.newContext({viewport:{width:1280,height:850},extraHTTPHeaders:headers});
  let release;
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).click();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const manuscript=page.locator('#manuscript');
    const chosen=manuscript.locator('[data-block="'+target.id+'"]');
    const typed=manuscript.locator('[data-block="'+other.id+'"]');
    await page.getByRole('button',{name:'Piece tools',exact:true}).click();
    await page.getByRole('region',{name:'Piece tools',exact:true}).getByRole('button',{name:'History',exact:true}).click();
    const history=page.locator('#wbf-drawer[data-tool="history"]');
    await history.locator('[data-draft-action="preview:'+earlier+'"]').click();
    await history.locator('.draft-version-selected').getByText(target.words+first,{exact:true}).waitFor();
    const restorePath=url=>url.pathname==='/api/study-draft/history-restore';
    let committed;
    const pending=new Promise(resolve=>{committed=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route(restorePath,async route=>{
      const response=await route.fetch();
      committed(response.ok());
      await gate;
      await route.fulfill(recover?{status:503,contentType:'application/json',body:JSON.stringify({error:'Synthetic restore reply unavailable'})}:{response}).catch(()=>{});
    },{times:1});
    const replied=reload?null:page.waitForResponse(response=>restorePath(new URL(response.url())));
    await history.getByRole('button',{name:'Restore this version',exact:true}).click();
    assert.equal(await pending,true);
    assert.equal((await read()).projection.find(row=>row.id===target.id).words,target.words+first);
    await typed.evaluate(el=>{
      el.closest('#manuscript').focus({preventScroll:true});
      getSelection().collapse(el.firstChild,el.firstChild.length);
    });
    let keyboard;
    if(ime){
      keyboard=await context.newCDPSession(page);
      await keyboard.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
      assert.equal(await typed.textContent(),other.words+' にほん');
    }else{
      await page.keyboard.insertText(later);
      assert.equal(await typed.textContent(),other.words+later);
    }
    if(newer){
      const fresh=await addVersion(' This newer save comes after the restored revision.');
      assert.ok((await read()).history.some(entry=>entry.operationId===fresh));
    }
    if(reload){
      await page.reload({waitUntil:'domcontentloaded',timeout:advancedReadyTimeout});
      release();
      await typed.waitFor();
      if(newer){
        const conflict=page.locator('#draft-recovery [data-draft-action="keep-mine"]');
        await conflict.waitFor({state:'attached'});
        assert.equal(await chosen.textContent(),target.words+first+extra);
        assert.equal(await typed.textContent(),other.words+later);
        assert.equal((await read()).projection.find(row=>row.id===target.id).words,target.words+first+' This newer save comes after the restored revision.');
        console.log('A newer saved revision left the interrupted restore and later writing for explicit comparison.');
        return;
      }
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().click();
        const recovery=page.locator('#draft-recovery-task');
        await recovery.waitFor();
        assert.equal(await chosen.textContent(),target.words+first+extra);
        assert.equal(await typed.textContent(),other.words+later);
        console.log('Baseline reload retained removed wording in the active draft even though the exact restore committed. '+(await recovery.innerText()).slice(0,850));
        return;
      }
    }else{
      release();
      assert.equal((await replied).ok(),!recover);
    }
    if(recover){
      await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().click();
      const recovery=page.locator('#draft-recovery-task');
      const recovered=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/study-draft/recover');
      await recovery.getByRole('button',{name:'Finish interrupted save',exact:true}).click();
      assert.ok((await recovered).ok());
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await recovery.getByRole('button',{name:'Keep mine',exact:true}).click();
        await page.waitForFunction(()=>[...document.querySelectorAll('[data-draft-status]')].some(node=>node.textContent.includes('Saved')));
        assert.equal((await read()).projection.find(row=>row.id===target.id).words,target.words+first+extra);
        console.log('Baseline explicit recovery made Keep mine revive words removed by the committed restore.');
        return;
      }
    }
    if(ime){
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await chosen.getByText(target.words+first,{exact:true}).waitFor();
        assert.equal(await typed.textContent(),other.words);
        console.log('Baseline version restore detached the draft during native composition.');
        return;
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await typed.textContent(),other.words+' にほん');
      await keyboard.send('Input.insertText',{text:later});
    }
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await page.getByRole('button',{name:/^(Recover writing|Review unsaved writing)/}).first().click();
      const recovery=page.locator('#draft-recovery-task');
      const saved=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
      await recovery.getByRole('button',{name:'Keep mine',exact:true}).click();
      await saved;
      assert.equal((await read()).projection.find(row=>row.id===target.id).words,target.words+first+extra);
      console.log('Baseline reintroduced later wording that the saved version restore should have left behind.');
      return;
    }
    await chosen.getByText(target.words+first,{exact:true}).waitFor();
    assert.equal(await typed.textContent(),other.words+later);
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-draft-status]')].some(node=>node.textContent.includes('Saved')));
    const result=await read();
    assert.equal(result.projection.find(row=>row.id===target.id).words,target.words+first);
    assert.equal(result.projection.find(row=>row.id===other.id).words,other.words+later);
    assert.ok(result.history.some(entry=>entry.operationId===earlier),'the earlier version stays in history');
    console.log('Restoring an exact older version kept later writing in the independent paragraph.');
  }finally{release?.();await context.close();}
}

async function checkAdvancedNarrowLayout({origin,url,devices}){
  const large=process.argv.includes('--advanced-large-layout');
  const context=await browser.newContext({...devices['iPhone 13'],viewport:{width:320,height:720},extraHTTPHeaders:headers});
  try{
    await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
    const page=await context.newPage();
    page.setDefaultTimeout(8500);
    await page.goto(url);
    await page.locator('[data-ed]').first().waitFor();
    await page.getByRole('link',{name:'Advanced',exact:true}).tap();
    await page.waitForURL('**/document-study/index.html**',{timeout:advancedReadyTimeout});
    assert.equal((await page.evaluate(()=>window.arVersionTwo.landing()))?.ok,true);
    const frame=page.locator('#combined-piece-frame');
    await frame.getByRole('button',{name:'Read',exact:true}).waitFor();
    if(large){
      await page.setViewportSize({width:1100,height:850});
      const increase=page.locator('.wbf-top-actions').getByRole('button',{name:'Larger text',exact:true});
      await increase.waitFor();
      for(let step=0;step<3;step++)await increase.click();
      await page.waitForFunction(()=>document.documentElement.style.getPropertyValue('--z')==='1.375');
    }
    const measure=()=>frame.evaluate(el=>{
      const box=node=>{
        const rect=node.getBoundingClientRect(),range=document.createRange();
        range.selectNodeContents(node);
        const wordRects=[...range.getClientRects()].filter(item=>item.width>0);
        return {label:node.textContent.trim(),cls:node.className,rows:wordRects.length,clipped:node.scrollWidth>node.clientWidth+1,
          x:Math.round(rect.left),y:Math.round(rect.top),width:Math.round(rect.width),height:Math.round(rect.height),
          gridColumn:getComputedStyle(node).gridColumn,gridRow:getComputedStyle(node).gridRow};
      };
      const controls=[...el.querySelectorAll('.cp-tool,.cp-subject,.cp-tabs button,.cp-modes button,.cp-checks button,.cp-saved,.cp-more,.cp-main-tool')]
        .map(box).filter(node=>node.width>0&&node.height>0);
      const collisions=controls.flatMap((first,index)=>controls.slice(index+1).filter(second=>
        Math.min(first.x+first.width,second.x+second.width)-Math.max(first.x,second.x)>2
        &&Math.min(first.y+first.height,second.y+second.height)-Math.max(first.y,second.y)>2
      ).map(second=>[first.label,second.label]));
      return {controls,collisions,grid:getComputedStyle(el).gridTemplateColumns,width:innerWidth,scrollWidth:document.documentElement.scrollWidth};
    });
    const initial=await measure();
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      assert.ok(initial.collisions.length||initial.controls.some(node=>node.cls.includes('cp-tab')&&node.rows>1));
      console.log(JSON.stringify(initial));
      return;
    }
    const problems=[];
    for(const width of large?[320,390,520,521,540,560,580,600,640,768,800,801,850,899,900,901,1000,1100]:[320,390,430,441,480,500,520,521,560,640,768]){
      await page.setViewportSize({width,height:720});
      for(const theme of ['light','dark']){
        await page.evaluate(theme=>{document.documentElement.dataset.theme=theme;},theme);
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        const actual=await measure();
        const subject=actual.controls.find(control=>control.cls==='cp-subject');
        if(large){
          const bad=actual.controls.filter(control=>['Edit','Read','Check','Piece tools'].includes(control.label)
            &&(control.x<0||control.x+control.width>width||control.clipped||control.rows>1));
          if(actual.collisions.length||actual.scrollWidth>width||!subject||subject.clipped||bad.length){
            problems.push({width,theme,overflow:actual.scrollWidth-width,subject,collisions:actual.collisions,clipped:bad,
              involved:actual.controls.filter(control=>actual.collisions.flat().includes(control.label))});
          }
          if(shots&&[560,900,1000].includes(width)){
            fs.mkdirSync(shots,{recursive:true});
            await page.screenshot({path:path.join(shots,`advanced-large-${width}-${theme}.png`)});
          }
          continue;
        }
        assert.deepEqual(actual.collisions,[],JSON.stringify({width,theme,actual}));
        assert.ok(actual.scrollWidth<=width,JSON.stringify({width,theme,actual}));
        assert.ok(subject&&!subject.clipped,JSON.stringify({width,theme,subject}));
        for(const control of actual.controls.filter(x=>x.cls.includes('cp-tab')||['Edit','Read','Check','Piece tools'].includes(x.label))){
          assert.ok(control.x>=0&&control.x+control.width<=width,JSON.stringify(control));
          assert.ok(control.rows<=1,JSON.stringify(control));
        }
        if(shots&&[320,390,480].includes(width)){
          fs.mkdirSync(shots,{recursive:true});
          await page.screenshot({path:path.join(shots,'advanced-narrow-'+width+'-'+theme+'.png')});
        }
      }
    }
    if(large){
      if(problems.length)console.log(JSON.stringify(problems));
      assert.deepEqual(problems,[],'Enlarged text keeps the existing Advanced writing controls usable.');
      await page.setViewportSize({width:900,height:850});
      const focus=frame.getByRole('button',{name:'Focus',exact:true});
      await focus.tap();
      await page.waitForFunction(()=>document.body.dataset.draftFocus==='true');
      await focus.tap();
      await page.waitForFunction(()=>document.body.dataset.draftFocus!=='true');
      const tools=frame.getByRole('button',{name:'Piece tools',exact:true});
      await tools.tap();
      await frame.getByRole('region',{name:'Piece tools',exact:true}).waitFor();
      await page.keyboard.press('Escape');
      await frame.getByRole('region',{name:'Piece tools',exact:true}).waitFor({state:'hidden'});
      await frame.getByRole('button',{name:'Read',exact:true}).tap();
      await page.waitForFunction(()=>window.studyDraft.viewMode()==='preview');
      await frame.getByRole('button',{name:'Edit',exact:true}).tap();
      await page.waitForFunction(()=>window.studyDraft.viewMode()==='edit');
      console.log('Advanced writing controls fit at 137.5% text size on phone, tablet and desktop.');
      return;
    }
    await page.setViewportSize({width:320,height:720});
    const read=frame.getByRole('button',{name:'Read',exact:true});
    await read.tap();
    await page.waitForFunction(()=>window.studyDraft.viewMode()==='preview');
    await frame.getByRole('button',{name:'Edit',exact:true}).tap();
    await page.waitForFunction(()=>window.studyDraft.viewMode()==='edit');
    console.log('The Advanced writing controls stayed distinct, readable and tappable from 320 to 768 CSS pixels.');
  }finally{await context.close();}
}
