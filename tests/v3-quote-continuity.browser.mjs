import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {syntheticHome} from '../scripts/demo.mjs';
import {fillDemo} from '../scripts/demo-fill.mjs';
import {createServer} from '../runtime/server.mjs';

const home=syntheticHome();
const config=JSON.parse(fs.readFileSync(home.config,'utf8'));
const {chromium,devices}=await import(process.env.AR_CREATE_PLAYWRIGHT||'playwright');
const actor={'X-AR-Actor':'human:adrian','X-AR-Client':'ui'};
let server,browser,releaseSources,releaseQuote;
try{
  server=await createServer({dataDir:config.dataDir,publicDir:path.resolve('public'),studyOriginalRoots:config.studyOriginalRoots,
    sharedArticles:true,researchEnabled:false,packageView:{syntheticFixtures:true}});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const origin='http://127.0.0.1:'+server.address().port;
  const request=async(route,input,headers=actor)=>{
    const response=await fetch(origin+route,input?{method:'POST',headers:{...headers,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(input)}:{headers});
    const body=await response.json();
    assert.ok(response.ok,route+' '+JSON.stringify(body));
    return body;
  };
  await fillDemo(origin,{only:['the-green-gate']});
  const subject='demo-the-green-gate';
  const standing=await request('/api/subject/standing?parentStudyId='+subject);
  const piece=standing.forms.find(form=>form.kind==='article').id;
  const scope={parentStudyId:subject,bindingId:standing.facts.bindingId};
  const read=()=>request('/api/study-draft/read?'+new URLSearchParams(scope));
  const initial=await read();
  const words='Entirely invented source fixture.';
  const focusDepth=process.argv.includes('--focus-viewport');
  const beforeQuote=focusDepth?initial.projection.find(block=>block.words.includes(words)).id:null;
  const deep=beforeQuote?Array.from({length:18},(_,i)=>({kind:'insert',id:crypto.randomUUID(),beforeId:beforeQuote,
    raw:'Earlier synthetic paragraph '+(i+1)+'. The cups were set in exact order, and each one had a long strip of paper beside it.'})):[];

  await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:initial.expected,
    operations:[...deep,{kind:'insert',id:crypto.randomUUID(),beforeId:null,raw:'An unrelated copy reads '+words+' These are different circumstances.'}]});
  const before=await read();
  const row=before.projection.find(block=>block.words.includes(words));
  const source=before.context.records.find(record=>record.raw?.includes(words));
  const from=row.words.indexOf(words),at=source.raw.indexOf(words),id=crypto.randomUUID();
  await request('/api/study-draft/quote-link',{...scope,operationId:id,expected:before.expected,
    paragraph:{id:row.id,blockHash:row.blockHash,from,to:from+words.length,text:words},
    source:{id:source.id,hash:source.copiedHash,from:at,to:at+words.length,quote:words}},
    {'X-AR-Actor':'agent:codex','X-AR-Client':'cli'});
  const url=origin+'/v3/index.html#/write/'+subject+'?piece='+encodeURIComponent(piece);
  browser=await chromium.launch({args:['--mute-audio']});
  const focus=focusDepth||process.argv.includes('--focus');
  const retryCatalog=process.argv.includes('--catalog-retry');
  for(const [name,device] of [['desktop',{viewport:{width:1280,height:850}}],['touch',devices['iPhone 13']]]){
    const context=await browser.newContext({...device,extraHTTPHeaders:actor});
    try{
      await context.route('**/*',route=>(route.request().url().startsWith(origin+'/')?route.continue():route.abort()).catch(()=>{}));
      const page=await context.newPage();
      page.setDefaultTimeout(6500);
      const sourcePanel=page.locator('[data-wr-src]');
      const quote=page.locator('[data-quote-link="'+id+'"]');
      const mark=sourcePanel.locator('.wr-quote-source mark');
      const activate=locator=>device.hasTouch?locator.tap():locator.click();
      if(retryCatalog){
        const catalog=url=>url.pathname==='/api/study-draft/quote-link';
        const attempts=[];
        page.on('request',message=>{if(catalog(new URL(message.url())))attempts.push(message.url());});
        await page.route(catalog,route=>route.fulfill({status:503,json:{error:'Synthetic source link catalog outage'}}),{times:1});
        const failure=page.waitForResponse(reply=>catalog(new URL(reply.url()))&&reply.status()===503);
        await page.goto(url);
        await failure;
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        assert.equal(await quote.count(),0);
        if(device.hasTouch){
          const sources=page.locator('button[data-wr="src"]:visible').first();
          if(await sourcePanel.isVisible())await activate(sources);
          await activate(sources);
        }else{
          await context.setOffline(true);
          await page.evaluate(()=>window.addEventListener('online',()=>{document.documentElement.dataset.fixtureOnline='yes';},{once:true}));
          await context.setOffline(false);
          await page.waitForFunction(()=>document.documentElement.dataset.fixtureOnline==='yes');
        }
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          assert.equal(attempts.length,1);
          assert.equal(await quote.count(),0);
          console.log(name+': baseline never retried a failed source-link catalog on the same draft.');
        }else{
          await quote.waitFor();
          assert.equal(attempts.length,2);
          if(device.hasTouch)await activate(sourcePanel.getByRole('button',{name:'Close sources',exact:true}));
          await activate(quote);
          await mark.waitFor();
          assert.equal(await mark.textContent(),words);
          await activate(sourcePanel.getByRole('button',{name:'Close source',exact:true}));
          assert.equal((await read()).raw,before.raw);
          console.log(name+': source links recovered on the same draft and opened the exact stored quotation.');
        }
        continue;
      }
      if(!device.hasTouch&&!focus){
        const gate=new Promise(resolve=>{releaseSources=resolve;});
        await page.route(url=>url.pathname==='/api/study-ai/read',async route=>{await gate;await route.continue();});
      }
      await page.goto(url);
      await quote.waitFor();
      assert.equal(await page.locator('[data-quote-link]').count(),1,'the repeated and altered quotes are never linked by matching words alone');
      if(focus){
        const leave=device.hasTouch?null:page.getByRole('button',{name:'Leave focus',exact:true});
        if(leave){
          await activate(page.getByRole('button',{name:'Focus',exact:true}));
          await leave.waitFor();
        }
        if(focusDepth)await quote.evaluate(el=>el.scrollIntoView({block:'center'}));
        const viewport=()=>quote.evaluate(el=>Math.round(el.getBoundingClientRect().top));
        const offset=await viewport();
        const replied=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/study-draft/quote-link/source'&&response.ok());
        await activate(quote);
        await replied;
        if(process.env.AR_CREATE_EXPECT_BASELINE&&!focusDepth){
          await mark.waitFor({state:'attached'});
          assert.equal(await mark.isVisible(),false);
          console.log('Baseline fetched the exact quote while Focus kept its source panel hidden.');
        }else{
          await mark.waitFor();
          assert.equal(await mark.textContent(),words);
          await activate(sourcePanel.getByRole('button',{name:'Close source',exact:true}));
          if(leave)await leave.waitFor();
          assert.equal(await sourcePanel.isVisible(),false);
          assert.equal(await quote.evaluate(el=>el===document.activeElement),true);
          assert.equal((await read()).raw,before.raw);
          if(focusDepth){
            const returned=await viewport();
            assert.ok(Math.abs(returned-offset)<=1,JSON.stringify({name,offset,returned}));
            console.log(name+' quote return '+JSON.stringify({offset,returned}));
          }else console.log('Opening a linked passage exposes the source from Focus and closing returns to the same quote in Focus.');
        }
        if(focusDepth)continue;
        break;
      }
      if(!device.hasTouch){
        if(!await sourcePanel.isVisible())await activate(page.locator('button[data-wr="src"]:visible').first());
        await sourcePanel.getByText('Reading the sources', {exact:true}).waitFor();
        if(process.env.AR_CREATE_EXPECT_BASELINE==='keyboard'){
          await quote.focus();
          const unsolicited=page.waitForResponse(response=>response.url().endsWith('/api/study-draft/save')&&response.ok());
          await page.keyboard.press('Enter');
          const changed=await unsolicited;
          assert.ok(changed.request().postDataJSON().operations.some(op=>op.kind==='split'));
          assert.notEqual((await read()).raw,before.raw);
          console.log('Baseline Enter on a focused source link wrote a paragraph split instead of opening the source.');
          break;
        }
        if(process.env.AR_CREATE_EXPECT_BASELINE)await quote.click();
        else{await quote.focus();await page.keyboard.press('Enter');}
        await mark.waitFor();
        const listReply=page.waitForResponse(response=>new URL(response.url()).pathname==='/api/study-ai/read');
        releaseSources();
        await listReply;
        // Let the older normal Sources result finish its render before testing the quote panel.
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        if(process.env.AR_CREATE_EXPECT_BASELINE){
          assert.equal(await mark.count(),0);
          console.log('Baseline replaced the open exact source with the earlier normal Sources lookup.');
          break;
        }
      }else{
        await activate(quote);
        await mark.waitFor();
      }
      assert.equal(await mark.textContent(),words);
      assert.equal(await sourcePanel.getByText('Original source · read only').count(),1);
      if(device.hasTouch)await activate(sourcePanel.getByRole('button',{name:'Close source',exact:true}));
      else await page.keyboard.press('Escape');
      assert.equal(await quote.evaluate(el=>el===document.activeElement),true,'closing returns focus to the exact linked quote');
      if(!device.hasTouch){
        const sourceRequest=url=>url.pathname==='/api/study-draft/quote-link/source';
        await page.route(sourceRequest,route=>route.abort());
        await page.keyboard.press('Space');
        await sourcePanel.getByText('Could not open this source. Close it and try again.',{exact:true}).waitFor();
        await page.keyboard.press('Escape');
        await page.unroute(sourceRequest);
        await page.keyboard.press('Space');
        await mark.waitFor();
        await page.keyboard.press('Escape');
        const paragraph=page.locator('[data-ed="'+row.id+'"]');
        await paragraph.evaluate(el=>{el.focus();el.setSelectionRange(el.value.length,el.value.length);});
        await page.keyboard.insertText(' My adjacent drafting note.');
        assert.equal(await paragraph.evaluate(el=>el.value),row.words+' My adjacent drafting note.');
        assert.equal(await quote.count(),0,'changing words removes the saved source mark until the draft can be checked again');
        await page.keyboard.press((process.platform==='darwin'?'Meta':'Control')+'+z');
        assert.equal(await paragraph.evaluate(el=>el.value),row.words);
      }else{
        assert.equal(await sourcePanel.isVisible(),false,'a quote opened directly closes back to the draft');
        const sourceRequest=url=>url.pathname==='/api/study-draft/quote-link/source';
        const gate=new Promise(resolve=>{releaseQuote=resolve;});
        await page.route(sourceRequest,async route=>{await gate;await route.continue();});
        const pending=page.waitForRequest(request=>sourceRequest(new URL(request.url())));
        await activate(quote);
        await pending;
        await sourcePanel.getByText('Checking the original passage…',{exact:true}).waitFor();
        await activate(sourcePanel.getByRole('button',{name:'Close source',exact:true}));
        const reply=page.waitForResponse(response=>sourceRequest(new URL(response.url())));
        releaseQuote();
        await reply;
        assert.equal(await sourcePanel.isVisible(),false,'a closed request cannot reopen the source');
        await page.unroute(sourceRequest);
      }
      assert.equal((await read()).raw,before.raw);
      console.log(name+' kept the source passage exact and returned to its manuscript link.');
      if(device.hasTouch){
        const sourceRequest=url=>url.pathname==='/api/study-draft/quote-link/source';
        const gate=new Promise(resolve=>{releaseQuote=resolve;});
        await page.route(sourceRequest,async route=>{await gate;await route.continue();});
        const pending=page.waitForRequest(request=>sourceRequest(new URL(request.url())));
        await activate(quote);
        await pending;
        const other=before.projection.find(block=>block.safe!==false&&block.id!==row.id&&block.words.includes('circumstances'));
        const newer=await request('/api/study-draft/save',{...scope,operationId:crypto.randomUUID(),expected:before.expected,
          operations:[{kind:'text',id:other.id,from:0,to:0,insert:'Revised elsewhere. ',seenBlockHash:other.blockHash}]});
        const response=page.waitForResponse(reply=>sourceRequest(new URL(reply.url())));
        releaseQuote();
        const denied=await response;
        assert.equal(denied.status(),409,await denied.text());
        await sourcePanel.getByText(/draft (revision )?changed/i).waitFor().catch(async error=>{
          throw new Error('Source panel after the guarded response: '+await sourcePanel.innerText(),{cause:error});
        });
        assert.equal(await mark.count(),0);
        await activate(sourcePanel.getByRole('button',{name:'Close source',exact:true}));
        const paragraph=page.locator('[data-ed="'+row.id+'"]');
        assert.equal(await paragraph.evaluate(el=>el===document.activeElement),true,'an invalidated link returns to the exact paragraph');
        assert.deepEqual((await read()).expected.workflow.draft,newer.expected.workflow.draft);
        console.log('Closing while a reply was pending and an independently changed draft both preserved the exact scope.');
      }
    }finally{
      releaseSources?.();
      releaseQuote?.();
      await context.close();
    }
  }
}finally{
  await browser?.close();
  if(server?.listening)await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
  fs.rmSync(home.dir,{recursive:true,force:true});
}
