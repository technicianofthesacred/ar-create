import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {passageOf} from '../runtime/services/moments.mjs';
import {addRecording,seg} from './helpers/word-recording.mjs';

// Recordings, an idea's own page and choosing where a moment goes (public/v3/screens/recordings.js, idea-page.js and
// moments.js), in the frame against the real server. Invented words only. Selecting words by hand and hearing them is
// walked in a browser by tests/v3-moments.browser.mjs.
const repo=path.resolve(import.meta.dirname,'..'),v3dir=path.join(repo,'public/v3');
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM,VirtualConsole}=require('jsdom');
const settle=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const until=async(check,what='it',ms=15000)=>{const end=Date.now()+ms;for(;;){const v=await check();if(v)return v;if(Date.now()>end)throw new Error('Timed out waiting for '+what);await settle(25);}};
const windows=[];after(()=>{for(const w of windows)w.close();});
const at=(start,text)=>{const s=seg(start,text);return {...s,words:s.words.map(w=>({...w,start:w.start+start,end:w.end+start}))};};
const TALK=[at(0,'The rows want straw before the frost.'),at(6,'A lamp in the shed is enough.')];

async function world(t){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8'));
 const server=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,teajiaLink:{readKey:async()=>({key:null})}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(fixture.dir,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+server.address().port,rec=addRecording({dir:config.dataDir,clock:{at:Date.now()}},{segments:TALK,story:'The rows in winter'});
 const post=async(route,body)=>{const r=await fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:url},body:JSON.stringify({operationId:randomUUID(),...body})}),v=await r.json();assert.equal(r.status,200,JSON.stringify(v));return v;};
 const get=async route=>(await fetch(url+route)).json(),mark=(from,to,words,ideaId)=>post('/api/moments/mark',{jobId:rec.id,from,to,words,...(ideaId?{ideaId}:{})});
 return {url,rec,post,get,mark,idea:async words=>(await post('/api/ideas/add',{words,stream:'Tea'})).id};
}
async function page({url,hash,ready}){
 const html=fs.readFileSync(path.join(v3dir,'index.html'),'utf8'),errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',e=>{if(!/Not implemented: HTMLMediaElement/.test(e?.message))errors.push(String(e?.message||e));});virtualConsole.on('error',(...a)=>errors.push(a.map(String).join(' ')));
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:url+'/v3/index.html'+hash,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole}),w=dom.window;windows.push(w);
 w.scrollTo=()=>{};w.CSS={escape:v=>String(v)};w.EventSource=class{addEventListener(){}close(){}};w.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
 w.HTMLDialogElement.prototype.showModal||=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close||=function(){this.removeAttribute('open');};
 w.fetch=async(u,o={})=>{const r=await fetch(new URL(String(u),url),{...o,signal:undefined,headers:{...o.headers,...(o.method&&o.method!=='GET'?{Origin:url}:{})}});return {ok:r.ok,status:r.status,text:()=>r.text()};};
 for(const m of html.matchAll(/<script src="([^"]+)"><\/script>/g))w.eval(fs.readFileSync(m[1].startsWith('/')?path.join(repo,'public',m[1]):path.join(v3dir,m[1]),'utf8'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 const doc=w.document,q=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)],click=n=>n.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
 await until(()=>q(ready),ready);return {w,doc,q,all,click,errors,text:s=>all(s).map(n=>n.textContent)};
}

test('the page counts and times words exactly as the record does',async t=>{
 const f=await world(t),p=await page({url:f.url,hash:'#/recordings',ready:'.m3-job'}),M=p.w.v2.shared.moments;
 const line=(index,start,text,more={})=>({index,start,end:start+3,speaker:'a',text,shown:text,...more}),view={segments:[line(0,0,'One two three.',{words:[[0,.4],[.5,.9],[1,1.6]]}),line(1,4,'four  five',{shown:'four, five'}),line(2,8,'left out'),line(3,12,'a longerword b',{words:[[0,.1],[.2,.3],[.4,.5]]})],speakers:[{id:'a',name:null}],leftOut:[2]};
 for(const [from,to] of [[[0,0],[0,0]],[[0,1],[1,0]],[[0,2],[3,1]],[[3,1],[3,2]]]){const a=passageOf(view,from,to),b=M.stretch(view,from,to);assert.equal(b.words,a.words);assert.ok(Math.abs(a.start-b.start)<.01&&Math.abs(a.end-b.end)<.01);assert.equal(b.exact,a.exact);}
});

test('a recording is read whole, a passage is put in a new idea, and Undo lets it go',async t=>{
 const f=await world(t);await f.idea('The pot');const p=await page({url:f.url,hash:'#/recordings/'+f.rec.id,ready:'.m3-pass'});
 assert.equal(p.q('[data-v3-place="recordings"]').getAttribute('aria-current'),'page');assert.equal(p.q('[data-m3-title]').textContent,'The rows in winter');assert.match(p.q('[data-m3-words]').textContent,/^The rows want straw before the frost\./);
 p.click(p.q('[data-m3-whole]'));await until(()=>p.q('dialog [data-m3-idea]'),'the ideas');
 const field=p.q('dialog input');field.value='Straw';field.dispatchEvent(new p.w.Event('input'));p.click(p.q('[data-m3-new]'));
 const made=await until(async()=>(await f.get('/api/moments')).moments[0],'the moment');assert.equal(made.words.startsWith('The rows want straw'),true);assert.equal(made.ideas.length,1);await until(()=>p.q('mark'),'the mark in the text');
 p.click(p.q('[data-m3-tab="moments"]'));await until(()=>p.text('.m3-moment .ar-chip').includes('Straw'),'the idea it is in');
 p.click(await until(()=>p.all('button').find(b=>b.textContent==='Undo'),'Undo'));await until(async()=>!(await f.get('/api/moments')).moments.length,'let go');assert.deepEqual(p.errors,[]);
});

test('one moment is ticked into a second idea from the recording',async t=>{
 const f=await world(t),pot=await f.idea('The pot'),shed=await f.idea('The shed');await f.mark([1,0],[1,4],'A lamp in the shed',shed);
 const p=await page({url:f.url,hash:'#/recordings/'+f.rec.id,ready:'mark'});p.click(p.q('[data-m3-tab="moments"]'));p.click(p.q('[data-m3-to]'));await until(()=>p.q('dialog [data-m3-idea]'),'the ideas');
 const tick=id=>p.q(`dialog [data-m3-idea="${id}"]`);assert.deepEqual([tick(shed).getAttribute('aria-pressed'),tick(pot).getAttribute('aria-pressed')],['true','false']);p.click(tick(pot));
 await until(()=>tick(pot).getAttribute('aria-pressed')==='true','the tick');assert.deepEqual(new Set((await f.get('/api/moments')).moments[0].ideas),new Set([pot,shed]));
});

test('an idea has its own page: its moments in his order, moved, taken out and brought back to the same place',async t=>{
 const f=await world(t),pot=await f.idea('The pot');await f.mark([0,0],[0,3],'The rows want straw',pot);await f.mark([1,0],[1,1],'A lamp',pot);
 const p=await page({url:f.url,hash:'#/idea/'+pot,ready:'.m3-card'}),said=()=>p.text('.m3-card p'),saved=async()=>(await f.get('/api/moments?ideaId='+pot)).moments.map(m=>m.words);
 assert.equal(p.q('h1').textContent,'The pot');assert.equal(p.q('[data-v3-place="ideas"]').getAttribute('aria-current'),'page');assert.deepEqual(said(),['The rows want straw','A lamp']);assert.match(p.q('.m3-order').textContent,/2 moments, 0:0\d/);
 p.click([...p.q('.m3-card').querySelectorAll('.v2-move button')].at(-1));await until(async()=>(await saved())[0]==='A lamp','the new order');
 p.click(p.all('[data-m3-out]').at(-1));await until(async()=>(await saved()).length===1,'taken out');p.click(await until(()=>p.all('button').find(b=>b.textContent==='Undo'),'Undo'));
 await until(async()=>JSON.stringify(await saved())===JSON.stringify(['A lamp','The rows want straw']),'back in its place');assert.match(p.q('.m3-under a').getAttribute('href'),new RegExp('^#/recordings/'+f.rec.id+'\\?moment='));assert.deepEqual(p.errors,[]);
});

test('the board opens an idea on its own page and says what it holds; an idea that is gone says so',async t=>{
 const f=await world(t),pot=await f.idea('The pot');await f.mark([1,0],[1,1],'A lamp',pot);
 const p=await page({url:f.url,hash:'#/?idea='+pot,ready:'.i3-held'});assert.match(p.q('.i3-held').textContent,/^1 moment, 0:01$/);assert.equal(p.q('.i3-own').getAttribute('href'),'#/idea/'+pot);
 const none=await page({url:f.url,hash:'#/idea/p-none',ready:'[data-m3-page] h2,[data-m3-page] h1,[data-m3-page] b'});assert.match(none.q('[data-m3-page]').textContent,/not on the board/);
});

test('every rule in moments.css stays on these screens, colours come from the tokens, and no long dash in his words',()=>{
 const css=fs.readFileSync(path.join(v3dir,'screens/moments.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
 for(const m of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g))assert.match(m[1].trim(),/^\.v3-moments/,m[1].trim());
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(/i);for(const f of ['moments','recordings','idea-page','groups'])assert.doesNotMatch(fs.readFileSync(path.join(v3dir,`screens/${f}.js`),'utf8'),/\u2014/);
});

test('an idea opens with a box: words typed there are kept exactly, survive a repaint, and Undo takes them out',async t=>{
 const f=await world(t),id=await f.idea('The pot');await f.mark([0,0],[0,2],'The rows want',id);
 const p=await page({url:f.url,hash:'#/idea/'+id,ready:'.m3-card'}),box=p.q('[data-m3-text]'),save=p.q('[data-m3-save]'),type=v=>{box.value=v;box.dispatchEvent(new p.w.Event('input'));};
 assert.ok(p.q('.m3-top').compareDocumentPosition(box)&4&&box.compareDocumentPosition(p.q('.m3-card'))&4,'the box is between the idea and what it holds');assert.equal(save.hidden,true);
 type('Half a thought');assert.equal(save.hidden,false);p.click(p.q('.m3-card [data-m3-out]'));await until(()=>!p.q('.m3-card'),'the page painted again');assert.equal(p.q('[data-m3-text]').value,'Half a thought');
 type('A thick wall holds the heat.\n\nA thin one lets it go <quickly>.');p.click(save);p.click(save);const p1=await until(()=>p.q('.m3-kept li p'),'what he wrote');assert.equal(p1.textContent,'A thick wall holds the heat.\n\nA thin one lets it go <quickly>.');
 assert.equal(box.value,'');assert.equal((await f.get('/api/ideas/held?id='+id)).held.length,1,'pressed twice, kept once');
 p.click(await until(()=>/Saved in this idea/.test(p.doc.body.textContent)&&p.all('button').filter(b=>b.textContent==='Undo').at(-1),'Undo'));await until(()=>!p.q('.m3-kept li'),'taken out');
 type('Not lost');const real=p.w.fetch;p.w.fetch=(u,o)=>String(u).endsWith('/ideas/put')?Promise.resolve({ok:false,status:500,text:async()=>JSON.stringify({error:'The Library is busy.'})}):real(u,o);p.click(save);await until(()=>/still in the box/.test(p.doc.body.textContent),'said so');assert.equal(box.value,'Not lost');
 p.w.fetch=real;const again=await page({url:f.url,hash:'#/idea/'+id,ready:'[data-m3-text]'});assert.equal(again.q('[data-m3-text]').value,'','another tab starts empty');assert.deepEqual(p.errors,[]);
});

test('what he said in an idea shows its words once it is written out, and opens as a recording',async t=>{
 const f=await world(t),id=await f.idea('The pot'),r=await f.post('/api/sources/import',{rootId:'library',folder:'',files:[{name:'Said.wav',base64:Buffer.from('RIFF0000WAVEsaid').toString('base64')}],urls:[]}),sourceId=r.receipts[0].source.id;await f.post('/api/ideas/put',{id,sourceId});
 const p=await page({url:f.url,hash:'#/recordings',ready:'.m3-job'});let state='running';
 const real=p.w.fetch;p.w.fetch=async(u,o)=>{if(!String(u).endsWith('/api/recordings'))return real(u,o);const v=JSON.parse(await (await real(u,o)).text());v.jobs=v.jobs.filter(j=>j.id===f.rec.id).map(j=>({...j,state,sourceId}));return {ok:true,status:200,text:async()=>JSON.stringify(v)};};
 p.w.location.hash='#/idea/'+id;await until(()=>p.q('.m3-wait')?.textContent==='Being written out','on its way');assert.ok(p.q('.m3-kept [data-m3-play]'));
 state='done';const said=await until(()=>p.q('.m3-kept li p:not(.m3-wait)'),'its words');assert.equal(said.textContent,'The rows want straw before the frost. A lamp in the shed is enough.');assert.equal(p.q('.m3-kept a').getAttribute('href'),'#/recordings/'+f.rec.id);assert.deepEqual(p.errors,[]);
});

test('groups: one is made, filled from the list, and walked moment by moment; one in two groups says so',async t=>{
 const f=await world(t);await f.mark([0,0],[0,2],'The rows want');await f.mark([1,0],[1,1],'A lamp');const p=await page({url:f.url,hash:'#/groups',ready:'[data-m3-newgroup]'}),seen=()=>f.get('/api/moments');
 assert.equal(p.q('[data-v3-place="recordings"]').getAttribute('aria-current'),'page');assert.match(p.q('.m3-map').textContent,/No groups yet/);
 p.click(p.q('[data-m3-newgroup]'));const name=await until(()=>p.q('dialog input[name="name"]'),'the name');name.value='Winter';name.closest('form').dispatchEvent(new p.w.Event('submit',{cancelable:true}));
 p.click(await until(()=>p.q('.m3-groups.open [data-m3-fill]'),'Add moments'));await until(()=>p.all('dialog .m3-idea').length===2,'both moments');
 for(const word of ['A lamp','The rows']){p.click(p.all('dialog .m3-idea').find(b=>b.textContent.startsWith(word)));await until(()=>p.all('dialog .m3-idea[aria-pressed="true"]').some(b=>b.textContent.startsWith(word)),word);}
 assert.deepEqual((await seen()).groups.map(g=>[g.name,g.moments.length]),[['Winter',2]]);assert.equal(p.q('.m3-mid p').textContent,'A lamp');assert.match(p.q('.m3-mhead nav').textContent,/Moment 1 of 2/);
 p.w.location.hash=p.q('[aria-label="The next moment"]').getAttribute('href');await until(()=>p.q('.m3-mid p')?.textContent==='The rows want','the next one');assert.deepEqual(p.text('.m3-node'),['RecordingThe rows in winter']);
 p.click(p.q('[data-m3-into]'));const find=await until(()=>p.all('dialog input').at(-1),'the groups');find.value='Straw';find.dispatchEvent(new p.w.Event('input'));p.click(await until(()=>p.q('dialog [data-make]'),'a new one'));await until(()=>p.text('.m3-chips .ar-chip').join()==='Winter,Straw','in both');assert.deepEqual(p.errors,[]);
});

test('links: he links a moment to another and to an idea; a suggestion waits for his answer, and Undo brings each back',async t=>{
 const f=await world(t),pot=await f.idea('The pot'),shed=await f.idea('The shed'),a=(await f.mark([0,0],[0,2],'The rows want')).momentId,b=(await f.mark([1,0],[1,1],'A lamp')).momentId,seen=()=>f.get('/api/moments');
 const g=(await f.post('/api/moments/group',{name:'Winter',momentId:a})).id;await f.post('/api/moments/suggest',{kind:'idea',momentId:a,ideaId:shed,why:'Both are about the cold.'});await f.post('/api/moments/suggest',{kind:'group',name:'Light',momentIds:[a,b],why:'Both wait for the morning.'});
 const p=await page({url:f.url,hash:'#/groups/'+g,ready:'.m3-mid'}),tie=async start=>{p.click(p.q('[data-m3-tie]'));p.click(await until(()=>p.all('dialog .m3-idea').find(n=>n.textContent.startsWith(start)),start));};
 await tie('A lamp');await until(()=>p.text('.m3-node').some(x=>x.includes('A lamp')),'the link');await tie('The pot');await until(async()=>(await seen()).moments.find(m=>m.id===a).ideas.includes(pot),'the idea');
 assert.deepEqual(p.all('.m3-node').map(n=>n.dataset.says),['in the idea','came from','same thought','might fit']);assert.equal(p.all('.m3-web svg line').length,4);assert.match(p.q('.m3-about .m3-maybe').textContent,/The shedBoth are about the cold/);
 p.click(p.q('[data-m3-unlink]'));await until(async()=>!(await seen()).links.length,'the link taken away');
 p.click(p.q('.m3-about [data-m3-no]'));await until(()=>!p.q('.m3-about .m3-maybe'),'put away');p.click(p.all('button').filter(n=>n.textContent==='Undo').at(-1));p.click(await until(()=>p.q('.m3-about [data-m3-yes]'),'asked again'));await until(async()=>(await seen()).moments.find(m=>m.id===a).ideas.includes(shed),'in the idea');
 p.click(p.q('.m3-side [data-m3-yes]'));await until(()=>p.text('.m3-side .m3-job b').join()==='Winter,Light','kept as a group');assert.deepEqual(p.errors,[]);
});
