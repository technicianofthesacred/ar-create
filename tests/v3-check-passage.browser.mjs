import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {buildDemoMagazine} from '../scripts/demo-magazine.mjs';
import {fillDemo,CHECKED} from '../scripts/demo-fill.mjs';
import {apply} from '../tools/magazine/register.mjs';
import {createServer} from '../runtime/server.mjs';

const {chromium,devices}=await import(process.env.AR_CREATE_PLAYWRIGHT||'playwright');
const home=syntheticHome();
let server,browser;
try{
  const {vault,files}=buildDemoMagazine(home.dir);
  const config=JSON.parse(fs.readFileSync(home.config,'utf8'));
  const draft=path.join(vault,'Workflow/3-Develop/DEV - Kiln Keeper (story).md');
  const across='A moon repairs a clock at noon.';
  const within='A small lamp was wrapped in purple paper.';
  const unique='A blue cat carried seven bowls.';
  const paragraphs=[
    'First witness: "'+across+'"',
    'Second witness: "'+across+'"',
    'Here she said "'+within+'" and then "'+within+'"',
    'At the window, the potter said "'+unique+'"'
  ];
  fs.appendFileSync(draft,'\n\n'+paragraphs.join('\n\n')+'\n');
  const before=fs.readFileSync(draft);
  fs.mkdirSync(config.dataDir,{recursive:true});
  const registration=await apply({mag:vault,files,data:config.dataDir,verification:path.join(home.dir,'proof')});
  assert.equal(registration.applied,true);
  fs.writeFileSync(path.join(config.dataDir,'magazine-vault.json'),JSON.stringify({vaultRoot:vault,filesRoot:files,writable:true,machine:'synthetic-check-passage'}));
  server=await createServer({dataDir:config.dataDir,publicDir:path.resolve('public'),studyOriginalRoots:config.studyOriginalRoots,
    sharedArticles:true,researchEnabled:false,packageView:{syntheticFixtures:true}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const keepFocus=process.argv.includes('--keep-focus');
  const request=async(route,body)=>{
    const headers={'X-AR-Actor':'human:adrian','X-AR-Client':'ui'};
    const response=await fetch(origin+route,body?{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify(body)}:{headers});
    assert.ok(response.ok,route+' '+response.status);
    return response.json();
  };
  const retry=process.argv.includes('--retry');
  let other;
  if(keepFocus||retry){
    const slug=retry?CHECKED.slug:'the-first-cup',parentStudyId='demo-'+slug;
    await fillDemo(origin,{only:[slug]});
    const standing=await request('/api/subject/standing?'+new URLSearchParams({parentStudyId}));
    const scope={bindingId:standing.facts.bindingId,parentStudyId};
    const snapshot=await request('/api/study-draft/read?'+new URLSearchParams(scope));
    other={scope,snapshot,piece:standing.forms.find(form=>form.kind==='article').id};
  }
  browser=await chromium.launch({args:['--mute-audio']});
  const profile=process.argv.includes('--touch')?devices['iPhone 13']:{viewport:{width:1280,height:850}};
  const context=await browser.newContext({...profile,...(keepFocus?{reducedMotion:'reduce'}:{}),extraHTTPHeaders:{'X-AR-Actor':'human:adrian','X-AR-Client':'ui'}});
  await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
  const page=await context.newPage();
  page.setDefaultTimeout(8500);
  const activate=locator=>profile.hasTouch?locator.tap():locator.click();
  if(retry){
    let refuse=false,checkWrites=0;
    page.on('request',req=>{if(req.method()==='POST'&&new URL(req.url()).pathname==='/api/study-draft/check')checkWrites++;});
    await page.route(address=>address.pathname==='/api/study-draft/read',route=>refuse
      ?route.fulfill({status:503,json:{message:'The synthetic saved draft is temporarily unreadable.'}}):route.continue());
    await page.goto(origin+'/v3/index.html#/check/'+other.scope.parentStudyId+'?piece='+encodeURIComponent(other.piece));
    const state=page.locator('[data-ck-state]');
    await activate(page.locator('[data-ck="run"]'));
    await state.getByText(/^Checked/).waitFor();
    assert.equal(checkWrites,1);
    refuse=true;
    const declined=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/study-draft/read'&&res.status()===503);
    const {scope,snapshot}=other,row=snapshot.projection.find(item=>item.safe&&item.words);
    const edit='A synthetic edit from outside Check. ';
    await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:snapshot.expected,
      operations:[{kind:'text',id:row.id,from:0,to:0,insert:edit,seenBlockHash:row.blockHash}]});
    await declined;
    await state.getByText('Saved revision not confirmed').waitFor();
    assert.equal(await page.locator('[data-ck="go"]').count(),0);
    refuse=false;
    await activate(page.locator('[data-ck="reload"]'));
    await state.getByText('The last check is out of date').waitFor();
    await page.locator('[data-ck-text]').getByText(edit+row.words,{exact:true}).waitFor();
    assert.equal(checkWrites,1,'reading the saved words again does not run a check');
    console.log('V3 Check refused stale findings during a failed read and its retry loaded the exact newer saved words without rerunning the check.');
  }else{
    const url=origin+'/v3/index.html#/check/mag-kiln-keeper?piece=mag-kiln-keeper%3Aarticle';
    await page.goto(url);
    const each=text=>page.locator('[data-find]').filter({hasText:text});
    const source=each(unique);
    await source.waitFor();
    const jump=part=>part.getByRole('button',{name:'Show it on the page',exact:true});
    for(const repeated of [across,within]){
      const occurrence=each(repeated);
      assert.ok(await occurrence.count());
      if(process.env.AR_CREATE_EXPECT_BASELINE&&!keepFocus){
        assert.ok(await jump(occurrence).count(),'baseline exposed an ambiguous jump');
        await activate(jump(occurrence).first());
        const marked=page.locator('[data-ck-text] mark');
        await marked.waitFor();
        assert.equal(await marked.textContent(),repeated);
      }else{
        assert.equal(await jump(occurrence).count(),0);
        assert.ok(await occurrence.getByText('The check could not point to one place on the page.',{exact:true}).count());
      }
    }
    await activate(jump(source));
    const exact=page.locator('[data-ck-text] mark');
    assert.equal(await exact.textContent(),unique);
    assert.equal(await exact.evaluate(el=>el.closest('[data-ck-p]').textContent),paragraphs[3]);
    if(keepFocus){
      const paragraph=exact.locator('xpath=ancestor::*[@data-ck-p]');
      await paragraph.focus();
      assert.equal(await paragraph.evaluate(el=>document.activeElement===el),true);
      const viewportTop=()=>paragraph.evaluate(el=>el.getBoundingClientRect().top);
      const top=await viewportTop();
      const original=await paragraph.elementHandle();
      const row=other.snapshot.projection.find(item=>item.safe&&item.words);
      await request('/api/study-draft/save',{...other.scope,operationId:crypto.randomUUID(),expected:other.snapshot.expected,
        operations:[{kind:'text',id:row.id,from:0,to:0,insert:'An independent synthetic change. ',seenBlockHash:row.blockHash}]});
      await page.waitForFunction(old=>!old.isConnected,original);
      assert.equal(await exact.textContent(),unique);
      assert.equal(await paragraph.evaluate(el=>document.activeElement===el),!process.env.AR_CREATE_EXPECT_BASELINE);
      assert.ok(Math.abs(await viewportTop()-top)<=1,'the same reviewed passage stays at the same viewport position');
      console.log(process.env.AR_CREATE_EXPECT_BASELINE?'Baseline lost focus on the exact finding after an unrelated saved change.':
        'Refreshing the same checked revision preserved focus on its exact highlighted passage.');
    }
    assert.deepEqual(fs.readFileSync(draft),before);
    if(!keepFocus)console.log(process.env.AR_CREATE_EXPECT_BASELINE
      ?'Baseline Check jumped to a guessed occurrence of each repeated phrase.'
      :'Check declined repeated passages and highlighted the exact unique one.');
  }
}finally{
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir,{recursive:true,force:true});
}
