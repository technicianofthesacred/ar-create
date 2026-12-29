import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';

// Version three's first screen, Ideas (public/v3/screens/ideas.js and ideas.css), in the frame against the real server.
// Invented words only. Dragging by hand is walked in a browser by tests/v3-ideas.browser.mjs.
const repo=path.resolve(import.meta.dirname,'..'),v3dir=path.join(repo,'public/v3');
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM,VirtualConsole}=require('jsdom');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const settle=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const until=async(check,what='it',ms=15000)=>{const end=Date.now()+ms;for(;;){const v=await check();if(v)return v;if(Date.now()>end)throw new Error('Timed out waiting for '+what);await settle(25);}};
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
const windows=[];after(()=>{for(const w of windows)w.close();});

async function world(t){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8'));
 const server=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,teajiaLink:{readKey:async()=>({key:null})}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));fs.rmSync(fixture.dir,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+server.address().port;
 const post=async(route,body)=>{const r=await fetch(url+route,{method:'POST',headers:{'Content-Type':'application/json',Origin:url},body:JSON.stringify({operationId:randomUUID(),...body})});const v=await r.json();assert.equal(r.status,200,JSON.stringify(v));return v;};
 const board=async()=>(await fetch(url+'/api/ideas')).json();
 return {url,post,board};
}
async function page({url,hash='#/',phone=false}){
 const html=read('public/v3/index.html'),errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',e=>errors.push(String(e?.message||e)));virtualConsole.on('error',(...a)=>errors.push(a.map(String).join(' ')));
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:url+'/v3/index.html'+hash,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole}),w=dom.window;windows.push(w);
 w.scrollTo=()=>{};w.CSS={escape:v=>String(v)};w.EventSource=class{addEventListener(){}close(){}};
 w.matchMedia=q=>({matches:phone&&/max-width:850px/.test(q),addEventListener(){},addListener(){}});
 w.HTMLDialogElement.prototype.showModal||=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close||=function(){this.removeAttribute('open');};
 w.fetch=async(u,o={})=>{const r=await fetch(new URL(String(u),url),{...o,signal:undefined,headers:{...o.headers,...(o.method&&o.method!=='GET'?{Origin:url}:{})}});return {ok:r.ok,status:r.status,text:()=>r.text()};};
 for(const m of html.matchAll(/<script src="([^"]+)"><\/script>/g))w.eval(fs.readFileSync(m[1].startsWith('/')?path.join(repo,'public',m[1]):path.join(v3dir,m[1]),'utf8'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 const doc=w.document,q=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)],click=n=>n.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
 await until(()=>q('[data-i3-filters] button')&&!/Reading/.test(q('[data-i3-body]').textContent),'the board');
 return {w,doc,q,all,click,errors,panel:()=>{const p=q('[data-i3-panel]');return p.hidden?null:p;}};
}
const lane=(p,k)=>p.all(`[data-i3-lane="${k}"] .i3-row b`).map(b=>b.textContent);

test('pure rules: what an idea becomes in words, series as one card, no two cards in one spot, and a moved card stays',async t=>{
 const f=await world(t),{w}=await page(f),X=w.v2.shared.ideas,plain=v=>JSON.parse(JSON.stringify(v));
 assert.equal(X.formsSay(['reel','article']),'Article, reel');assert.equal(X.formsSay(['post']),'Instagram post');assert.equal(X.formsSay([]),'');
 const idea=(id,n,more={})=>({id,name:id,stage:'idea',stream:'Tea',forms:['article'],photos:[],origin:{at:'2026-01-'+String(n).padStart(2,'0')},...more});
 const ideas=[...Array(9)].map((_,n)=>idea('i'+n,n+1)).concat([1,2,3,4].map(p=>idea('s'+p,20+p,{series:{name:'Water',part:p}})));
 assert.equal(X.cardsOf(ideas).length,10);
 const spots=plain(X.layout(ideas,{i0:{x:900,y:900}}));
 assert.deepEqual(spots.i0,{x:900,y:900});assert.equal(new Set(Object.values(spots).map(p=>p.x+','+p.y)).size,10,'every card has its own spot');
 assert.deepEqual(plain(X.layout([...ideas,idea('new',30)],spots)).i3,spots.i3,'a new card moves nothing');
 assert.equal(X.layout([idea('done',1,{stage:'made'})]).done,undefined,'what is made rests in its lane');
 assert.deepEqual(X.shown([idea('a',1),idea('b',2,{forms:['post'],stream:'Art'})],{form:'post'}).map(i=>i.id),['b']);
 assert.equal(X.linePath({x:0,y:0,w:100,h:50},{x:50,y:100,w:100,h:50}),'M75 50V100','straight down where they face each other');
});

test('typing an idea puts it on the canvas and in the Idea lane; a series is one box; made and posted rest in their lanes',async t=>{
 const f=await world(t);
 for(const [n,name] of ['The spring','The kettle'].entries())await f.post('/api/ideas/add',{words:name,series:{name:'Water',part:n+1}});
 const done=await f.post('/api/ideas/add',{words:'Finished piece',forms:['article']});await f.post('/api/ideas/move',{id:done.id,stage:'made'});
 const p=await page(f);
 assert.equal(p.doc.title,'Ideas · AR Create');assert.equal(p.q('.v3-places [aria-current]').textContent,'Ideas');
 assert.deepEqual([lane(p,'idea'),lane(p,'drafting'),lane(p,'made')],[['Water, 2 parts'],[],['Finished piece']]);
 assert.match(p.q('[data-i3-lane="drafting"]').textContent,/Drag the next one here/);
 assert.equal(p.all('[data-i3-world] .i3-series .i3-card').length,2);assert.doesNotMatch(p.q('[data-i3-world]').textContent,/Finished piece/);
 p.click(p.q('[data-i3-form="post"]'));assert.match(p.q('[data-i3-world]').textContent,/Nothing here with this filter/);
 const form=p.q('[data-i3-say]');form.elements.words.value='The sound of the first pour';form.dispatchEvent(new p.w.Event('submit',{bubbles:true,cancelable:true}));
 await until(()=>/first pour/.test(p.q('[data-i3-world]').textContent),'the new idea');
 const added=(await f.board()).ideas.find(i=>/first pour/.test(i.name));assert.deepEqual(added.forms,['post'],'added under Instagram, it is an Instagram idea');assert.equal(added.status,'kept');
 assert.equal(form.elements.words.value,'');assert.deepEqual(p.errors.filter(e=>!/Not implemented/.test(e)),[]);
});

test('an open idea: its address, what it becomes, where it stands, its photos, a line to another, and letting go with Undo',async t=>{
 const f=await world(t),one=(await f.post('/api/ideas/add',{words:'Charcoal'})).id,two=(await f.post('/api/ideas/add',{words:'Silence'})).id;
 const photo=(await (await fetch(f.url+'/api/sources/upload?name=fire.png',{method:'POST',headers:{'Content-Type':'application/octet-stream',Origin:f.url},body:PNG})).json()).source.id;
 const p=await page({...f,hash:'#/?idea='+one}),now=async()=>(await f.board()).ideas.find(i=>i.id===one);
 const panel=await until(p.panel,'the open idea');assert.equal(panel.querySelector('[data-i3-text="name"]').value,'Charcoal');
 p.click(panel.querySelector('[data-i3-becomes="reel"]'));p.click(panel.querySelector('[data-i3-stage="drafting"]'));
 const angle=panel.querySelector('[data-i3-text="note"]');angle.value='A dark stick becomes light.';angle.dispatchEvent(new p.w.Event('change',{bubbles:true}));
 await until(async()=>(await now()).note,'the angle to save');
 const i=await now();assert.deepEqual([i.forms,i.stage,i.note],[['reel'],'drafting','A dark stick becomes light.']);
 assert.deepEqual(lane(p,'drafting'),['Charcoal']);assert.match(p.q(`[data-i3-world] [data-i3-idea="${one}"] small`).textContent,/Reel · Drafting/);
 const join=p.panel().querySelector('[data-i3-join]');join.value=two;join.dispatchEvent(new p.w.Event('change',{bubbles:true}));
 await until(async()=>(await f.board()).links.length,'the line');assert.equal(p.all('.i3-lines path').length,1);
 await f.post('/api/research-topics/save',{id:one,expectedRevision:i.revision,expectedHash:i.hash,photos:[photo]});
 const again=await page({...f,hash:'#/?idea='+one});await until(again.panel,'the open idea');
 assert.ok(again.panel().querySelector('.i3-ph.big img').src.endsWith(photo));assert.ok(again.q(`[data-i3-world] [data-i3-idea="${one}"] img`));
 again.click(again.panel().querySelector('[data-i3-letgo]'));await until(async()=>!(await now()),'it to go');assert.equal(again.panel(),null);
 const undo=await until(()=>again.all('#v2-messages button').find(b=>/Undo/.test(b.textContent)),'Undo');undo.click();
 await until(async()=>(await now())?.stage==='drafting','it to come back');
});

test('a video idea: the Video choice and its filter, the piece it is about, and the finished video once it is posted',async t=>{
 const f=await world(t),one=(await f.post('/api/ideas/add',{words:'The story behind Metamorphosis',forms:['article']})).id;await f.post('/api/ideas/add',{words:'A post',forms:['post']});
 const p=await page({...f,hash:'#/?idea='+one}),now=async()=>(await f.board()).ideas.find(i=>i.id===one),type=(q,v)=>{const n=p.panel().querySelector(q);n.value=v;n.dispatchEvent(new p.w.Event('change',{bubbles:true}));};
 const works=p.w.v2.shared.works;assert.equal(new Set(works.names.map(n=>n.toLowerCase())).size,works.names.length,'every name leads to one work');
 await until(p.panel,'the open idea');p.click(p.panel().querySelector('[data-i3-becomes="video"]'));await until(async()=>(await now()).forms.includes('video'),'the video choice');
 assert.match(p.q(`[data-i3-world] [data-i3-idea="${one}"] small`).textContent,/^Article, video/);
 p.click(p.q('[data-i3-form="video"]'));assert.deepEqual(lane(p,'idea'),['The story behind Metamorphosis']);
 type('[data-i3-piece]','art of  living');await until(async()=>(await now()).piece,'the piece');
 assert.deepEqual((await now()).piece,{name:'Art of Living',id:'UL-100'});
 const link=await until(()=>p.panel().querySelector('.i3-piece a'),'the way to the piece');assert.equal(link.href,'https://adrianrasmussen.com/creations/UL-100');assert.equal(link.target,'_blank');
 p.click(p.panel().querySelector('[data-i3-unpiece]'));await until(async()=>!(await now()).piece,'the piece taken away');
 await until(()=>p.panel().querySelector('[data-i3-piece]'),'the empty line');type('[data-i3-piece]','A piece not on the site');await until(async()=>(await now()).piece,'a typed piece');assert.deepEqual((await now()).piece,{name:'A piece not on the site'});
 assert.equal(p.panel().querySelector('[data-i3-video]'),null,'no line for the finished video until it is posted');
 p.click(p.panel().querySelector('[data-i3-stage="posted"]'));await until(async()=>(await now()).stage==='posted','posted');await until(()=>p.panel().querySelector('[data-i3-video]'),'the line for the video');
 type('[data-i3-video]','example.com/film');await until(async()=>(await now()).videoLink,'the link');assert.equal((await now()).videoLink,'https://example.com/film');
 await until(()=>p.panel().querySelector('.i3-piece a[href="https://example.com/film"]'),'the video link');
 assert.deepEqual(p.errors.filter(e=>!/Not implemented/.test(e)),[]);
});

test('on a phone the lanes are tabs over one list, and the same panel opens',async t=>{
 const f=await world(t),{id}=await f.post('/api/ideas/add',{words:'Charcoal'});await f.post('/api/ideas/add',{words:'Drafted one'}).then(r=>f.post('/api/ideas/move',{id:r.id,stage:'drafting'}));
 const p=await page({...f,phone:true});
 assert.equal(p.q('[data-i3-canvas]'),null);assert.deepEqual(p.all('.i3-item b').map(b=>b.textContent),['Charcoal']);
 p.click(p.q('[data-i3-tab="drafting"]'));assert.deepEqual(p.all('.i3-item b').map(b=>b.textContent),['Drafted one']);
 p.click(p.q('[data-i3-tab="idea"]'));p.click(p.q(`.i3-item[data-i3-idea="${id}"]`));assert.ok(p.panel());assert.equal(p.w.location.hash,'#/?idea='+id);
});

test('every rule in ideas.css stays on this screen, and every class the screen draws is its own or a master one',()=>{
 const css=read('public/v3/screens/ideas.css').replace(/\/\*[\s\S]*?\*\//g,'');
 for(const m of css.matchAll(/(?:^|[{}])\s*([^{}@]+)\{/g))for(const sel of m[1].split(','))assert.match(sel.trim(),/^\.v3-ideas/,sel.trim());
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(/i,'colours come from the tokens');
 assert.doesNotMatch(read('public/v3/screens/ideas.js'),/\u2014/,'no long dash in his words');
});
