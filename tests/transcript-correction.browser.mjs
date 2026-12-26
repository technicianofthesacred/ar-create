import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {transcriptCheckFor} from '../runtime/services/transcript-check-http.mjs';
import {createTranscriptCorrections} from '../runtime/services/transcript-corrections.mjs';
import {addRecording,seg} from './helpers/word-recording.mjs';

const {chromium}=await import(process.env.AR_CREATE_PLAYWRIGHT||'playwright');
const home=syntheticHome();
const lostSuggestion=process.argv.includes('--suggestion-undo-lost');
const transcriptExit=process.argv.includes('--transcript-exit');
const inlineExit=process.argv.includes('--transcript-inline-exit');
const browserExit=process.argv.includes('--transcript-browser-exit');
const keyboardReview=lostSuggestion||process.argv.includes('--suggestion-keyboard');
const undoNetwork=process.argv.some(arg=>arg.startsWith('--undo-edit-'));
const saveNetwork=process.argv.some(arg=>arg.startsWith('--edit-save-'));
const suggestionWhileEditing=process.argv.some(arg=>arg.startsWith('--edit-during-suggestions'));
const failedSuggestions=process.argv.includes('--edit-during-suggestions-failure');
const suggestionIME=process.argv.includes('--suggestion-delayed-ime');
const suggestionCancel=process.argv.includes('--suggestion-delayed-cancel');
const suggestionLost=process.argv.includes('--suggestion-delayed-lost');
const lateSuggestion=suggestionIME||suggestionCancel||suggestionLost||process.argv.includes('--suggestion-delayed');
const {dataDir,studyOriginalRoots}=JSON.parse(fs.readFileSync(home.config,'utf8'));
let server,browser,finishSuggestions,releaseEdit;
try{
  const original='An invented painter set a red brush by the door.';
  const untouched='The cup across the room was made of blue clay.';
  const recording=addRecording({dir:dataDir,clock:{at:Date.now()}},{segments:[seg(0,original),seg(18,untouched)],story:'A fictional studio'});
  const raw=fs.readFileSync(recording.raw);
  const suggestions=new Promise(resolve=>{finishSuggestions=resolve;});
  const corrections=createTranscriptCorrections({dir:recording.dir,config:recording.config});
  const check=transcriptCheckFor({dataDir,recordings:{transcriptCorrections:corrections},
    options:{available:()=>true,execute:async()=>{
      await suggestions;
      if(failedSuggestions)throw Error('Synthetic suggestions failure');
      const problems=keyboardReview||lateSuggestion||suggestionWhileEditing||transcriptExit||inlineExit?[{indexes:[0],tier:'ear',fixes:null,reason:'The color is hard to hear in the example.'}]:[];
      if(inlineExit)problems.push({indexes:[1],tier:'ear',fixes:null,reason:'The cup material is hard to hear.'});
      return {text:JSON.stringify({problems}),model:'synthetic'};
    }}});
  server=await createServer({dataDir,publicDir:path.resolve('public'),studyOriginalRoots,researchEnabled:false,packageView:{syntheticFixtures:true}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const checkPath='/api/transcript-check/'+recording.id;
  const url=origin+'/transcript-check/index.html?job='+recording.id;
  const read=async()=>{
    const response=await fetch(origin+checkPath);assert.ok(response.ok);return response.json();
  };
  browser=await chromium.launch({args:['--mute-audio']});
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
  const page=await context.newPage();
  const fixture={page,context,origin,url,check,checkPath,recording,read,original,untouched,finishSuggestions};
  if(transcriptExit)await checkTranscriptExit(fixture);
  else if(inlineExit)await checkInlineExit(fixture);
  else if(browserExit)await checkBrowserExit(fixture);
  else if(keyboardReview)await checkSuggestionKeyboard(fixture);
  else if(undoNetwork)await checkUndoNetwork(fixture);
  else if(saveNetwork)await checkSaveNetwork(fixture);
  else if(suggestionWhileEditing)await checkEditDuringSuggestions(fixture);
  else if(lateSuggestion)await checkLateSuggestion({...fixture,cleanup:release=>{releaseEdit=release;}});
  else await checkParagraphCorrection({...fixture,cleanup:release=>{releaseEdit=release;}});
  assert.deepEqual(fs.readFileSync(recording.raw),raw);
}finally{
  finishSuggestions?.();
  releaseEdit?.();
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir,{recursive:true,force:true});
}

async function checkSuggestionKeyboard({page,url,check,checkPath,recording,read,original,untouched,finishSuggestions}){
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  const highlight=page.getByRole('button',{name:/Needs your ear/});
  await highlight.focus();
  await page.keyboard.press('Enter');
  const card=page.locator('.card');
  const text=card.locator('[contenteditable]');
  const revised='An invented painter set a green brush by the door.';
  await text.fill(revised);
  const keep=card.getByRole('button',{name:'Keep mine',exact:true});
  await keep.focus();
  const sent=page.waitForResponse(response=>response.url().endsWith(checkPath+'/decide'));
  await page.keyboard.press('Enter');
  const response=await sent;
  assert.ok(response.ok());
  const state=await read();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.equal(response.request().postDataJSON().action,'use');
    assert.equal(state.segments[0].text,revised);
    console.log('Baseline pressed Save my words and changed the recording when Enter was pressed on Keep mine.');
  }else{
    assert.equal(response.request().postDataJSON().action,'keep');
    assert.equal(state.segments[0].text,original);
    assert.equal(state.segments[1].text,untouched);
    assert.equal(state.problems[0].decision.action,'kept');
    await page.locator('#toast').getByText('Kept as you said it',{exact:true}).waitFor();
    const undone=page.waitForResponse(result=>result.url().endsWith(checkPath+'/undo'));
    const undo=page.locator('#toast').getByRole('button',{name:'Undo',exact:true});
    await undo.focus();
    await page.keyboard.press('Enter');
    assert.ok((await undone).ok());
    await text.fill(revised);
    const use=card.getByRole('button',{name:'Save my words',exact:true});
    await use.focus();
    const applied=page.waitForResponse(result=>result.url().endsWith(checkPath+'/decide'));
    await page.keyboard.press('Enter');
    const answer=await applied;
    assert.ok(answer.ok());
    assert.equal(answer.request().postDataJSON().action,'use');
    const written=await read();
    assert.equal(written.segments[0].text,revised);
    assert.equal(written.segments[1].text,untouched);
    if(lostSuggestion){
      const routePath=url=>url.pathname===checkPath+'/undo';
      let writes=0;
      await page.route(routePath,async route=>{
        const reply=await route.fetch();
        assert.ok(reply.ok(),await reply.text());
        writes++;
        await route.fulfill({status:503,json:{error:'Synthetic suggestion Undo reply unavailable'}});
      },{times:1});
      const toast=page.locator('#toast');
      await toast.getByRole('button',{name:'Undo',exact:true}).tap();
      await card.getByRole('button',{name:'Save my words',exact:true}).waitFor();
      const current=await read();
      assert.equal(current.segments[0].text,original);
      assert.equal(current.segments[1].text,untouched);
      assert.equal(current.problems[0].decision,null);
      assert.equal(writes,1);
      console.log('Undo reconciled the exact suggestion decision after its reply was lost.');
    }else console.log('Enter activated each focused transcript control, including Keep mine, its Undo, and the requested Save.');
  }
}

async function checkTranscriptExit({page,url,check,recording,read,original,untouched,finishSuggestions}){
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.getByRole('button',{name:/Needs your ear/}).tap();
  await page.locator('.card').getByRole('button',{name:'Keep mine',exact:true}).tap();
  const full=page.getByRole('link',{name:'Open the full transcript',exact:true});
  await full.waitFor();
  await page.locator('.para').nth(1).locator('.w').first().tap();
  await page.getByRole('button',{name:'Edit this paragraph',exact:true}).tap();
  const editor=page.locator('.editor');
  const correction=editor.getByRole('textbox',{name:'This paragraph, to change'});
  const words='A synthetic correction still being written.';
  await correction.fill(words);
  await correction.evaluate(el=>el.setSelectionRange(4,17,'backward'));
  const destination='**/transcription/'+recording.id+'/view';
  await full.tap();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await page.waitForURL(destination);
    assert.equal((await read()).segments[1].text,untouched);
    console.log('Baseline opened the full transcript and discarded the unsaved correction.');
    return;
  }
  await editor.getByText('Save or cancel your correction before switching.',{exact:true}).waitFor();
  assert.equal(page.url(),url);
  assert.equal(await correction.inputValue(),words);
  assert.deepEqual(await correction.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,17,'backward']);
  await editor.getByRole('button',{name:'Cancel',exact:true}).tap();
  await full.tap();
  await page.waitForURL(destination);
  const current=await read();
  assert.equal(current.segments[0].text,original);
  assert.equal(current.segments[1].text,untouched);
  console.log('Opening the full transcript kept an active correction until it was explicitly cancelled.');
}

async function checkInlineExit({page,url,check,recording,read,original,untouched,finishSuggestions}){
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.getByRole('button',{name:'Needs your ear: '+original,exact:true}).tap();
  const card=page.locator('.card');
  const field=card.locator('.fix [contenteditable="true"]');
  const words='An unfinished correction in this suggestion.';
  const next=page.getByRole('button',{name:'Next',exact:true});
  await field.fill(words);
  await next.tap();
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await card.getByText(untouched,{exact:true}).first().waitFor();
    assert.equal((await read()).segments[0].shown,original);
    console.log('Baseline switched to the next suggestion and discarded the unsaved correction.');
    return;
  }
  await card.getByText('Save or cancel your correction before switching.',{exact:true}).waitFor();
  assert.equal(page.url(),url);
  assert.equal(await field.innerText(),words);
  await card.getByRole('button',{name:'Cancel',exact:true}).tap();
  await card.getByText(untouched,{exact:true}).first().waitFor();
  assert.equal((await read()).segments[0].shown,original);
  console.log('Next waited until the unfinished correction was explicitly cancelled.');
}

async function checkBrowserExit({page,origin,url,check,recording,read,untouched,finishSuggestions}){
  const destination=origin+'/transcription/'+recording.id+'/view';
  await page.goto(destination);
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.locator('.para').nth(1).locator('.w').first().tap();
  await page.getByRole('button',{name:'Edit this paragraph',exact:true}).tap();
  const editor=page.locator('.editor');
  const correction=editor.getByRole('textbox',{name:'This paragraph, to change'});
  const words='A synthetic correction interrupted by browser Back.';
  await correction.fill(words);
  await correction.evaluate(el=>el.setSelectionRange(4,18,'backward'));
  let prompts=0;
  const dismissed=Promise.withResolvers();
  page.on('dialog',async dialog=>{
    const leaving=dialog.type()==='beforeunload';
    if(leaving)prompts++;
    await dialog.dismiss();
    if(leaving)dismissed.resolve();
  });
  await page.evaluate(()=>history.back());
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await page.waitForURL(destination);
    assert.equal(prompts,0);
    assert.equal((await read()).segments[1].shown,untouched);
    console.log('Baseline browser Back left the active correction without warning or saving.');
    return;
  }
  const left=page.waitForURL(destination).then(()=>assert.fail('Back left the correction without confirmation.'),error=>{
    if(error.message.includes('cancelled by beforeunload'))return dismissed.promise;
    throw error;
  });
  await Promise.race([dismissed.promise,left]);
  assert.equal(prompts,1);
  assert.equal(page.url(),url);
  assert.equal(await correction.inputValue(),words);
  assert.deepEqual(await correction.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,18,'backward']);
  await editor.getByRole('button',{name:'Save',exact:true}).tap();
  await page.locator('.para').nth(1).getByText('synthetic',{exact:true}).waitFor();
  await Promise.all([page.waitForURL(destination),page.evaluate(()=>history.back())]);
  assert.equal(prompts,1,'a saved correction allows Back on the first attempt');
  assert.equal((await read()).segments[1].shown,words);
  console.log('Cancelling browser Back kept the exact correction and selection, and Back after Save required no prompt.');
}

async function checkSaveNetwork({page,context,origin,url,check,checkPath,recording,read,original,untouched,finishSuggestions}){
  const refused=process.argv.includes('--edit-save-refused');
  const overlap=process.argv.includes('--edit-save-overlap');
  const clean=process.argv.includes('--edit-save-lost-clean');
  const success=process.argv.includes('--edit-save-ime-success');
  const ime=success||process.argv.includes('--edit-save-ime');
  const submitted='An invented painter set an ochre brush by the door.';
  const later=submitted+' The handle needed another coat.';
  const editor=page.locator('.editor');
  const field=editor.getByRole('textbox',{name:'This paragraph, to change'});
  const save=editor.getByRole('button',{name:'Save',exact:true});
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.locator('.para .w').first().tap();
  await page.getByRole('button',{name:'Edit this paragraph'}).tap();
  await field.fill(submitted);
  let accepted,release;
  const reached=new Promise(resolve=>{accepted=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  const editPath=url=>url.pathname===checkPath+'/edit';
  await page.route(editPath,async route=>{
    let answer;
    if(!refused){
      answer=await route.fetch();
      assert.ok(answer.ok(),await answer.text());
    }
    accepted();
    await gate;
    await route.fulfill(success?{response:answer}:{status:503,json:{error:'Synthetic correction reply unavailable'}});
  },{times:1});
  try{
    await save.tap();
    await reached;
    assert.equal((await read()).segments[0].text,refused?original:submitted);
    if(ime){
      const keyboard=await context.newCDPSession(page);
      const at=submitted.indexOf('ochre');
      await field.evaluate((element,start)=>{
        element.focus();
        element.setSelectionRange(start,start+5);
      },at);
      await keyboard.send('Input.imeSetComposition',{text:'ochre',selectionStart:5,selectionEnd:5});
      assert.equal(await field.inputValue(),submitted);
      const confirmed=page.waitForResponse(response=>{
        const target=new URL(response.url()).pathname;
        return response.ok()&&(success?target===checkPath+'/edit':target===checkPath);
      });
      release();await confirmed;
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await field.waitFor({state:'detached'});
        console.log('Baseline detached the plain transcript editor while a same-word IME conversion was still active.');
        return;
      }
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await field.inputValue(),submitted);
      await keyboard.send('Input.insertText',{text:'blue'});
      const composed=submitted.replace('ochre','blue');
      await editor.getByText(success?'Saved the earlier edit. Your later words are still here.':
        'Your earlier words are saved. Your later correction is still here.',{exact:true}).waitFor();
      assert.equal(await field.inputValue(),composed);
      const saved=page.waitForResponse(response=>editPath(new URL(response.url()))&&response.ok());
      await save.tap();
      await saved;
      assert.equal((await read()).segments[0].text,composed);
      assert.equal((await read()).segments[1].text,untouched);
      console.log('The transcript save left the native IME editor attached through the reply and kept the final conversion.');
      return;
    }
    if(!clean){
      await field.fill(later);
      await field.evaluate(el=>el.setSelectionRange(5,20,'backward'));
    }
    const outside='An invented painter found a silver brush by another door.';
    if(overlap){
      const saved=await read();
      const independent=await context.request.post(origin+checkPath+'/edit',{data:{
        indexes:saved.paragraphs[0],text:outside,expected:saved.expected
      },headers:{'X-AR-Actor':'human:adrian','X-AR-Client':'ui',Origin:origin}});
      assert.ok(independent.ok(),await independent.text());
    }
    release();
    if(clean){
      await editor.waitFor({state:'hidden'});
      await page.locator('#toast').getByText('Your words are saved.',{exact:true}).waitFor();
      assert.equal((await read()).segments[0].text,submitted);
      assert.equal(await page.locator('#toast').getByRole('button',{name:'Undo',exact:true}).count(),0);
      console.log('The transcript confirmed the exact saved words after a lost reply.');
      return;
    }
    if(overlap){
      await editor.getByText('Synthetic correction reply unavailable',{exact:true}).waitFor();
      assert.equal(await field.inputValue(),later);
      assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[5,20,'backward']);
      const stale=page.waitForResponse(reply=>editPath(new URL(reply.url()))&&reply.status()===409);
      await save.tap();
      await stale;
      assert.equal((await read()).segments[0].text,outside);
      assert.equal(await field.inputValue(),later);
      console.log('A later save to the same transcript passage kept both versions separate and refused a stale retry.');
      return;
    }
    if(process.env.AR_CREATE_EXPECT_BASELINE){
      await editor.getByText('Synthetic correction reply unavailable',{exact:true}).waitFor();
      const stale=page.waitForResponse(reply=>editPath(new URL(reply.url()))&&reply.status()===409);
      await save.tap();
      await stale;
      assert.equal(await field.inputValue(),later);
      assert.equal((await read()).segments[0].text,submitted);
      console.log('Baseline could not retry the later words after the first transcript correction committed but its reply was lost.');
      return;
    }
    const feedback=refused?'Synthetic correction reply unavailable':'Your earlier words are saved. Your later correction is still here.';
    await editor.getByText(feedback,{exact:true}).waitFor();
    assert.equal(await field.inputValue(),later);
    assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[5,20,'backward']);
    const saved=page.waitForResponse(reply=>editPath(new URL(reply.url()))&&reply.ok());
    await save.tap();
    await saved;
    const final=await read();
    assert.equal(final.segments[0].text,later);
    assert.equal(final.segments[1].text,untouched);
    assert.equal(final.edits.length,refused?1:2);
    console.log('A later correction kept its exact selection and saved once after the interrupted reply.');
  }finally{release();}
}

async function checkEditDuringSuggestions({page,url,check,checkPath,recording,read,original,untouched,finishSuggestions}){
  const text='An invented painter set a magenta brush by the door.';
  await page.goto(url);
  await page.locator('.para .w').first().tap();
  await page.getByRole('button',{name:'Edit this paragraph'}).tap();
  const field=page.getByRole('textbox',{name:'This paragraph, to change'});
  await field.fill(text);
  const saved=page.waitForResponse(reply=>new URL(reply.url()).pathname===checkPath+'/edit'&&reply.ok());
  await page.getByRole('button',{name:'Save',exact:true}).tap();
  const correction=(await (await saved).json()).lastEdit;
  const interim=await read();
  assert.equal(interim.check.state,'running');
  assert.ok(interim.edits.some(edit=>edit.id===correction));
  assert.equal(interim.segments[0].text,text);
  finishSuggestions();
  await check.wait(recording.id);
  const final=await read();
  assert.equal(final.check.state,failedSuggestions?'failed':'ready');
  assert.equal(final.segments[0].text,text);
  assert.equal(final.segments[1].text,untouched);
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.ok(!final.edits.some(edit=>edit.id===correction));
    console.log('Baseline lost the saved correction’s exact Undo record when the pending suggestions check ended.');
    return;
  }
  assert.ok(final.edits.some(edit=>edit.id===correction));
  if(!failedSuggestions){
    assert.equal(final.check.stale,true);
    assert.equal(final.problems.length,0);
    await page.getByText('The transcript changed since these suggestions were prepared.',{exact:true}).waitFor();
  }
  const done=page.waitForResponse(reply=>new URL(reply.url()).pathname===checkPath+'/undo-edit'&&reply.ok());
  await page.locator('#toast').getByRole('button',{name:'Undo',exact:true}).tap();
  await done;
  const restored=await read();
  assert.equal(restored.segments[0].text,original);
  assert.equal(restored.segments[1].text,untouched);
  console.log('A pending suggestions check kept the saved correction and its exact Undo after it ended.');
}

async function checkUndoNetwork({page,url,check,checkPath,recording,read,original,untouched,finishSuggestions}){
  const newCheck=process.argv.includes('--undo-edit-new-check');
  const refused=newCheck||process.argv.includes('--undo-edit-refused');
  const laterTyping=process.argv.includes('--undo-edit-while-typing');
  const replacement='An invented painter set a bronze brush by the door.';
  const requestPath=url=>url.pathname===checkPath+'/undo-edit';
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.locator('.para .w').first().tap();
  await page.getByRole('button',{name:'Edit this paragraph'}).first().tap();
  const field=page.getByRole('textbox',{name:'This paragraph, to change'});
  await field.fill(replacement);
  await page.getByRole('button',{name:'Save',exact:true}).tap();
  const toast=page.locator('#toast');
  const undo=toast.getByRole('button',{name:'Undo',exact:true});
  await undo.waitFor();
  assert.equal((await read()).segments[0].text,replacement);
  let delivered=0,reported,release;
  const committed=new Promise(resolve=>{reported=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route(requestPath,async route=>{
    if(!refused){
      const result=await route.fetch();
      assert.ok(result.ok(),await result.text());
      delivered++;
      reported();
      if(laterTyping){
        await gate;
        await route.fulfill({response:result}).catch(()=>{});
        return;
      }
    }
    if(newCheck){reported();await gate;}
    await route.fulfill({status:503,json:{error:'Synthetic Undo reply unavailable'}});
  },{times:1});
  if(laterTyping)await page.locator('.para').nth(1).locator('.w').first().tap();
  await undo.tap();
  if(newCheck){
    try{
      await committed;
      const prior=await read();
      await check.suggest(recording.id,{again:true});
      await check.wait(recording.id);
      const newer=await read();
      assert.notEqual(newer.check.startedAt,prior.check.startedAt);
      assert.ok(prior.edits.length);
      assert.deepEqual(newer.edits,prior.edits);
      assert.equal(newer.segments[0].text,replacement);
      // An older saved check could lack correction history after regeneration.
      await page.route(address=>address.pathname===checkPath,route=>route.fulfill({
        status:200,json:{...newer,edits:[]}
      }),{times:1});
      release();
      const message=toast.getByText('The transcript check changed before Undo could be confirmed.',{exact:true});
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await page.locator('#toast:not(.on)').waitFor({state:'attached'});
        assert.equal(await message.isVisible(),false);
        console.log('Baseline mistook a reset correction list from a new check for proof of Undo.');
      }else{
        await message.waitFor();
        assert.equal(await undo.count(),0);
        assert.match(await page.locator('.para').first().innerText(),/bronze/);
        assert.equal((await read()).segments[1].text,untouched);
        console.log('A new transcript check stayed distinct from the unconfirmed Undo and kept the actual saved words.');
      }
      return;
    }finally{release();}
  }
  if(laterTyping){
    try{
      await committed;
      const pending='A new independent synthetic sentence for the next transcript paragraph.';
      await page.getByRole('button',{name:'Edit this paragraph'}).first().tap();
      assert.equal(await field.inputValue(),untouched);
      await field.fill(pending);
      await field.evaluate(el=>el.setSelectionRange(4,21,'backward'));
      const response=page.waitForResponse(reply=>requestPath(new URL(reply.url()))&&reply.ok());
      release();await response;
      if(process.env.AR_CREATE_EXPECT_BASELINE){
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await field.inputValue(),untouched);
        console.log('Baseline replaced the next paragraph’s active editor and lost its unsaved correction when Undo replied.');
        return;
      }
      await page.getByText('Undo is saved. Your current correction is still here.',{exact:true}).waitFor();
      assert.equal(await field.inputValue(),pending);
      assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[4,21,'backward']);
      const next=page.waitForResponse(reply=>new URL(reply.url()).pathname===checkPath+'/edit'&&reply.ok());
      await page.getByRole('button',{name:'Save',exact:true}).tap();
      await next;
      const final=await read();
      assert.equal(final.segments[0].text,original);
      assert.equal(final.segments[1].text,pending);
      console.log('Undo kept the open correction and its exact selection. The independent paragraph then saved against the newer transcript.');
      return;
    }finally{release();}
  }
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await toast.getByText('Synthetic Undo reply unavailable',{exact:true}).waitFor();
    assert.equal(await undo.count(),0);
    assert.match(await page.locator('.para').first().innerText(),/bronze/);
    assert.equal((await read()).segments[0].text,refused?replacement:original);
    console.log(refused?'Baseline removed the only retry action after Undo was refused.':
      'Baseline still showed the changed words and removed Undo when the server had already restored the original words.');
    return;
  }
  if(refused){
    await toast.getByText('Synthetic Undo reply unavailable',{exact:true}).waitFor();
    assert.equal((await read()).segments[0].text,replacement);
    await undo.tap();
  }
  await page.locator('.para').first().getByText('red',{exact:true}).waitFor();
  assert.equal((await read()).segments[0].text,original);
  assert.equal((await read()).segments[1].text,untouched);
  assert.equal(delivered,refused?0:1);
  console.log(refused?'Undo kept its visible retry and restored the exact original words.':
    'Undo reconciled its exact correction after the network reply was lost, without repeating the action.');
}

async function checkParagraphCorrection({page,context,origin,url,check,checkPath,recording,read,original,untouched,finishSuggestions,cleanup}){
  const edit=async()=>{
    await page.locator('.para .w').first().tap();
    await page.getByRole('button',{name:'Edit this paragraph'}).tap();
  };
  const field=page.getByRole('textbox',{name:'This paragraph, to change'});
  const save=page.getByRole('button',{name:'Save',exact:true});
  const first='An invented painter set a green brush by the door.';
  const later=first+' The rim held a single old ink stain.';
  await page.goto(url);
  await edit();
  await field.fill(first);
  await field.evaluate(el=>el.setSelectionRange(8,16,'backward'));
  const poll=page.waitForResponse(response=>response.url().endsWith(checkPath)&&response.request().method()==='GET');
  finishSuggestions();
  await check.wait(recording.id);
  await poll;
  await page.evaluate(()=>new Promise(requestAnimationFrame));
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    assert.equal(await field.inputValue(),original,'the polling snapshot replaced the correction in progress');
    console.log('Reproduced: a completed transcript suggestions poll erased an in-progress correction.');
    await field.fill(first);
  }else{
    assert.equal(await field.inputValue(),first);
    assert.deepEqual(await field.evaluate(el=>[el.selectionStart,el.selectionEnd,el.selectionDirection]),[8,16,'backward']);
  }
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  cleanup(release);
  let saved;
  const committed=new Promise(resolve=>{saved=resolve;});
  await page.route(origin+checkPath+'/edit',async route=>{
    const response=await route.fetch();
    saved();
    await gate;
    await route.fulfill({response});
  },{times:1});
  const reply=page.waitForResponse(response=>response.url().endsWith(checkPath+'/edit'));
  await save.tap();
  await committed;
  await field.fill(later);
  release();
  assert.ok((await reply).ok());
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await field.waitFor({state:'hidden'});
    assert.equal((await read()).segments[0].text,first);
    console.log('Reproduced: a successful but late correction response erased words typed after Save.');
  }else{
    await page.getByText('Saved the earlier edit. Your later words are still here.').waitFor();
    assert.equal(await field.inputValue(),later);
    assert.equal((await read()).segments[0].text,first,'only the submitted correction has reached the recording');
    const next=page.waitForResponse(response=>response.url().endsWith(checkPath+'/edit'));
    await save.tap();
    assert.ok((await next).ok());
    await field.waitFor({state:'hidden'});
    assert.equal((await read()).segments[0].text,later);
    assert.equal((await read()).segments[1].text,untouched);
    const undo=page.waitForResponse(response=>response.url().endsWith(checkPath+'/undo-edit'));
    await page.getByRole('button',{name:'Undo',exact:true}).tap();
    assert.ok((await undo).ok());
    await page.reload();
    assert.equal((await read()).segments[0].text,first,'Undo goes back to the exact earlier correction');

    await edit();
    const pending='A third correction which has not been saved.';
    await field.fill(pending);
    const revisedSpeech=untouched+' Nobody moved it.';
    const expected=(await read()).expected;
    const remote=await context.request.post(origin+checkPath+'/edit',{headers:{Origin:origin},
      data:{indexes:[1],text:revisedSpeech,expected}});
    assert.ok(remote.ok(),await remote.text());
    const stale=page.waitForResponse(response=>response.url().endsWith(checkPath+'/edit'));
    await save.tap();
    assert.equal((await stale).status(),409);
    await page.locator('.editor .err').getByText(/changed since inspection/).waitFor();
    await page.locator('.para .w').first().tap();
    assert.equal(await field.inputValue(),pending,'a stale save and a tap elsewhere leave the local correction intact');
    const current=await read();
    assert.equal(current.segments[0].text,first);
    assert.equal(current.segments[1].text,revisedSpeech);
    console.log('A delayed poll, late Save, exact Undo and stale correction preserved the local editor and independently corrected speech.');
  }
}

async function checkLateSuggestion({page,context,origin,url,check,checkPath,recording,read,untouched,finishSuggestions,cleanup}){
  await page.goto(url);
  await page.locator('.para').first().waitFor();
  finishSuggestions();
  await check.wait(recording.id);
  await page.getByRole('button',{name:/Needs your ear/}).tap();
  const card=page.locator('.card');
  const line=card.locator('[contenteditable="true"]');
  const submit=card.getByRole('button',{name:'Save my words',exact:true});
  const first='The invented painter left a green brush by the door.';
  const later=first+(suggestionIME?' 日本':' A little dried pigment marked its handle.');
  await line.fill(first);
  let release, committed;
  const gate=new Promise(resolve=>{release=resolve;});
  const received=new Promise(resolve=>{committed=resolve;});
  cleanup(release);
  await page.route(origin+checkPath+'/decide',async route=>{
    const response=await route.fetch();
    committed(response.ok());
    await gate;
    if(suggestionLost)await route.fulfill({status:503,json:{error:'The synthetic response was lost.'}});
    else await route.fulfill({response});
  },{times:1});
  const reply=page.waitForResponse(response=>response.url().endsWith(checkPath+'/decide'));
  await submit.tap();
  assert.equal(await received,true);
  let nativeInput;
  if(suggestionIME){
    await line.evaluate(el=>{
      el.focus();
      getSelection().collapse(el.firstChild,el.firstChild.length);
    });
    nativeInput=await context.newCDPSession(page);
    await nativeInput.send('Input.imeSetComposition',{text:' にほん',selectionStart:4,selectionEnd:4});
    assert.equal(await line.textContent(),first+' にほん');
  }else{
    await line.fill(later);
    await line.evaluate(el=>{
      el.focus();
      getSelection().setBaseAndExtent(el.firstChild,16,el.firstChild,7);
    });
  }
  release();
  assert.equal((await reply).status(),suggestionLost?503:200);
  if(suggestionLost&&process.env.AR_CREATE_EXPECT_BASELINE){
    await card.getByText('The synthetic response was lost.',{exact:true}).waitFor();
    assert.equal(await line.textContent(),later);
    assert.equal((await read()).segments[0].text,first);
    console.log('Baseline reported a failed suggestion after its exact words had been committed.');
    return;
  }
  if(suggestionIME&&!process.env.AR_CREATE_EXPECT_BASELINE){
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await card.getByText('Saved the earlier edit. Your later words are still here.').count(),0);
    assert.equal(await line.textContent(),first+' にほん');
    assert.equal((await read()).segments[0].text,first);
    await nativeInput.send('Input.insertText',{text:' 日本'});
  }
  if(process.env.AR_CREATE_EXPECT_BASELINE){
    await line.waitFor({state:'hidden'});
    assert.equal((await read()).segments[0].text,first);
    console.log('Baseline erased later typed words in the suggestion when the earlier decision was acknowledged.');
    return;
  }
  await card.getByText('Saved the earlier edit. Your later words are still here.').waitFor();
  assert.equal(await line.textContent(),later);
  if(!suggestionIME)assert.deepEqual(await line.evaluate(()=>[getSelection().anchorOffset,getSelection().focusOffset]),[16,7]);
  assert.equal((await read()).segments[0].text,first);
  if(suggestionCancel){
    await card.getByRole('button',{name:'Cancel',exact:true}).tap();
    await line.waitFor({state:'hidden'});
    assert.equal((await read()).segments[0].text,first);
    console.log('Cancel set aside only the later typing and preserved the earlier acknowledged decision.');
    return;
  }
  await page.route(origin+checkPath+'/edit',route=>route.fulfill({status:503,json:{error:'Temporary local failure'}}),{times:1});
  await submit.tap();
  await card.getByText('Temporary local failure',{exact:true}).waitFor();
  assert.equal(await line.textContent(),later,'a failed retry keeps the later text in the same line');
  const saved=page.waitForResponse(response=>response.url().endsWith(checkPath+'/edit')&&response.ok());
  await submit.tap();
  await saved;
  await line.waitFor({state:'hidden'});
  const edited=await read();
  assert.equal(edited.segments[0].text,later);
  assert.equal(edited.segments[1].text,untouched);
  const undone=page.waitForResponse(response=>response.url().endsWith(checkPath+'/undo-edit')&&response.ok());
  await page.locator('#toast').getByRole('button',{name:'Undo',exact:true}).tap();
  await undone;
  assert.equal((await read()).segments[0].text,first);
  console.log('The editable suggestion kept later words and the exact selection, retried them after an outage, and undid only that save.');
}
