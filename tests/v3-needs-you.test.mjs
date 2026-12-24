import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';

// Version three's Needs you (public/v3/screens/needs-you.js and needs-you.css): each question on its own paper, in the
// approved look (design/2026-11-write/NOTES.md, third pass). The route is claimed by this file only, the style sheet
// keeps to the system, and the screen runs against the real in-process server. Answering is Adrian's alone; "Answer
// later" only closes a question for now and never answers it. Invented words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM,VirtualConsole}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..'),v3dir=path.join(repo,'public/v3');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const windows=[];after(()=>{for(const w of windows)w.close();});
const settle=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const until=async(check,what,ms=15000)=>{const end=Date.now()+ms;for(;;){const v=await check();if(v)return v;if(Date.now()>end)throw new Error('Timed out waiting for '+what);await settle(25);}};
const scriptsOf=html=>[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
const stylesOf=html=>[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);

/** Version three's page in a DOM. fetchImpl answers its requests. */
async function page({base,fetchImpl,hash='#/needs-you'}){
 const html=read('public/v3/index.html'),errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on('error',(...a)=>errors.push(a.map(String).join(' ')));virtualConsole.on('jsdomError',e=>errors.push(String(e?.message||e)));
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:base+'/v3/index.html'+hash,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
 const w=dom.window;windows.push(w);
 w.scrollTo=()=>{};w.CSS={escape:v=>String(v).replace(/["\\]/g,'\\$&')};
 w.HTMLDialogElement.prototype.showModal||=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close||=function(){this.removeAttribute('open');};
 w.EventSource=class{constructor(u){this.url=u;this.l={};}addEventListener(t,f){(this.l[t]||=[]).push(f);}close(){this.closed=true;}};
 w.fetch=fetchImpl;
 for(const src of scriptsOf(html))w.eval(fs.readFileSync(src.startsWith('/')?path.join(repo,'public',src):path.join(v3dir,src),'utf8'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 return {w,doc:w.document,errors};
}
function topLevel(list){const out=[];let depth=0,from=0;for(let i=0;i<list.length;i++){if(list[i]==='(')depth++;else if(list[i]===')')depth--;else if(list[i]===','&&!depth){out.push(list.slice(from,i).trim());from=i+1;}}out.push(list.slice(from).trim());return out;}
function rulesOf(css){
 const text=css.replace(/\/\*[\s\S]*?\*\//g,''),out=[];
 (function walk(src){
  let i=0;
  while(i<src.length){
   const open=src.indexOf('{',i);if(open<0)break;
   const prelude=src.slice(i,open).trim();let depth=1,j=open+1;
   while(j<src.length&&depth){if(src[j]==='{')depth++;else if(src[j]==='}')depth--;j++;}
   const body=src.slice(open+1,j-1);
   if(prelude.startsWith('@media')||prelude.startsWith('@layer')||prelude.startsWith('@supports'))walk(body);
   else if(!prelude.startsWith('@'))out.push({selector:prelude,body});
   i=j;
  }
 })(text);
 return out;
}
async function server(t){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8'));
 const s=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>s.close(r));fs.rmSync(fixture.dir,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+s.address().port;
 const agent=async(route,body)=>{const r=await fetch(url+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-AR-Actor':'agent:codex','X-AR-Client':'http'},...(body?{body:JSON.stringify({operationId:crypto.randomUUID(),...body})}:{})});const v=await r.json();if(!r.ok)throw new Error(route+': '+r.status+' '+v.error);return v;};
 return {url,agent};
}
// The page's own requests: same origin, so a write is Adrian's from the app (Origin sent, as a browser does).
const pageFetch=(url,log)=>async(u,o={})=>{log?.push((o.method||'GET')+' '+new URL(String(u),url).pathname);const r=await fetch(new URL(String(u),url),{...o,signal:undefined,headers:{...o.headers,...(o.method&&o.method!=='GET'?{Origin:url}:{})}});return {ok:r.ok,status:r.status,text:()=>r.text()};};
const click=(w,el)=>el.dispatchEvent(new w.MouseEvent('click',{bubbles:true,cancelable:true}));
async function world(f){
 await f.agent('/api/study-draft/create-collection',{parentStudyId:'inv-garden',title:'Invented garden'});
 await f.agent('/api/needs-you/raise',{band:'only-adrian',question:'The invented page says twelve. Is it twelve or thirteen?',choices:['Twelve','Thirteen'],about:'Invented garden',scope:{kind:'project',id:'inv-garden'}});
 await f.agent('/api/needs-you/raise',{band:'only-adrian',question:'May the invented guesthouse be named?',choices:['Name it','Leave it out'],about:'No such subject',scope:{kind:'project',id:'inv-nowhere'}});
 await f.agent('/api/needs-you/raise',{band:'only-adrian',question:'Go through the invented notes before they are used. Nothing is corrected without you.',about:'Invented notes',link:{label:'Open the notes',href:'/document-study/index.html?section=home'}});
}
const titles=doc=>[...doc.querySelectorAll('.n3-ask .n3-title')].map(h=>h.textContent);

test('the route is claimed by version three\'s Needs you file only: Home\'s file no longer draws it, and the page lists both files',()=>{
 const html=read('public/v3/index.html'),scripts=scriptsOf(html),styles=stylesOf(html);
 assert.ok(scripts.includes('screens/needs-you.js'));assert.ok(styles.includes('screens/needs-you.css'));
 assert.ok(scripts.indexOf('screens/needs-you.js')<scripts.indexOf('screens/home.js'),'Home uses the same paper item, so this file comes first');
 assert.match(read('public/v3/screens/needs-you.js'),/v2\.screen\(\{id:'needs',title:'Needs you',route:'needs-you'/);
 assert.doesNotMatch(read('public/v3/screens/home.js'),/route:'needs-you'/,'two files never claim one route');
 assert.doesNotMatch(read('public/v3/shell/frame.js'),/v2\.screen\(/,'the frame draws no screen of its own');
});

test('the style sheet keeps to the system: sizes 13 and 14, weights 400 and 600, corners 6 and 8 and round, no em dash, every rule under .v3-ny',()=>{
 const css=read('public/v3/screens/needs-you.css'),rules=rulesOf(css);
 assert.ok(rules.length>30);
 for(const {selector,body} of rules){
  for(const sel of topLevel(selector))assert.match(sel,/^\.v3-ny(?![\w-])/,'scoped under .v3-ny: '+sel);
  for(const m of body.matchAll(/(?:^|[;\s!])font:\s*([^;]+)/g)){
   const parts=m[1].replace(/!important/,'').trim().split(/\s+/);
   assert.ok(['400','600'].includes(parts[0]),'weight 400 or 600 in "font:'+m[1]+'" ('+selector+')');
   assert.match(parts[1],/^(1[34]px|var\(--size-(ui|nav|detail|button|table)\))(\/|$)/,'size 13 or 14 in "font:'+m[1]+'" ('+selector+')');
  }
  for(const m of body.matchAll(/font-size:\s*([^;]+)/g))assert.match(m[1].trim(),/^(1[34]px|var\(--size-(ui|nav|detail|button|table)\))/,'font-size '+m[1]);
  for(const m of body.matchAll(/font-weight:\s*([^;!]+)/g))assert.match(m[1].trim(),/^(400|600)$/,'font-weight '+m[1]);
  for(const m of body.matchAll(/border-radius:\s*([^;]+)/g))assert.match(m[1].replace(/!important/,'').trim(),/^(0|6px|8px|50%)$/,'radius '+m[1]+' ('+selector+')');
  assert.doesNotMatch(body,/transition:(?!\s*none)|transform:(?!\s*none)|box-shadow:(?!\s*none)|backdrop-filter/,'nothing moves, no shadow, no blur ('+selector+')');
 }
 assert.doesNotMatch(css,/\u2014/,'no em dash');assert.doesNotMatch(read('public/v3/screens/needs-you.js'),/\u2014/);
 assert.doesNotMatch(css,/font-style:\s*italic/);
 for(const token of css.match(/var\(--[\w-]+/g)||[]){
  assert.ok(/^var\(--(warm|v3-fill2?|v3-edge|size-(ui|nav|detail|button|table)|lh-[a-z]+|fg-[a-z-]+|surface-[a-z-]+|edge(-[a-z]+)?|h-control|h-touch|font-ui)$/.test(token),'only the app\'s tokens: '+token);
 }
 // the accent is kept for what needs him: the dot, and the border of the first one waiting
 assert.deepEqual(rules.filter(r=>/var\(--warm\)/.test(r.body)).map(r=>r.selector),['.v3-ny .n3-dot','.v3-ny .n3-ask.n3-now']);
});

test('every class the script draws is n3- (or the shared parts it reuses)',()=>{
 const js=read('public/v3/screens/needs-you.js');
 const classes=new Set();for(const m of js.matchAll(/class="([^"]*)"/g))for(const c of m[1].replace(/\$\{[^}]*\}/g,' ').split(/\s+/).filter(Boolean))classes.add(c);
 assert.ok(classes.size>10);
 for(const c of classes)assert.match(c,/^(n3-|v3-ny$|v2-page$)/,c);
});

test('as Adrian: each question is a piece of paper with its subject as a link and who asked; an answer is saved as his; a task has one main button',{timeout:60000},async t=>{
 const f=await server(t);await world(f);
 const {w,doc,errors}=await page({base:f.url,fetchImpl:pageFetch(f.url)});
 await until(()=>doc.querySelectorAll('.n3-ask').length===3,'three papers');
 const root=doc.querySelector('[data-needs-page]');
 assert.equal(root.querySelector('h1').textContent,'Needs you');
 assert.equal(root.querySelector('[data-needs-count]').textContent,'3 questions only you can answer');
 assert.equal(root.querySelector('[data-needs-dot]').hidden,false);
 assert.equal(root.querySelector('.n3-back').getAttribute('href'),'#/desk');
 assert.equal(doc.querySelectorAll('.n3-ask.n3-now').length,1,'only the first one waiting has the accent border');
 assert.ok(doc.querySelector('.n3-ask').classList.contains('n3-now'));
 const by=text=>[...doc.querySelectorAll('.n3-ask')].find(x=>x.textContent.includes(text));
 // a question is shown whole, never cut at its first full stop
 assert.ok(titles(doc).includes('The invented page says twelve. Is it twelve or thirteen?'));
 // its subject is a link once the app has said the subject exists; an ask about nothing known stays plain text
 await until(()=>by('twelve or thirteen').querySelector('a.n3-link'),'the subject link');
 const link=by('twelve or thirteen').querySelector('a.n3-link');
 assert.equal(link.textContent,'Invented garden');assert.equal(link.getAttribute('href'),'#/subject/inv-garden');
 assert.equal(by('guesthouse').querySelector('a.n3-link'),null);assert.match(by('guesthouse').textContent,/No such subject/);
 for(const item of doc.querySelectorAll('.n3-ask'))assert.match(item.querySelector('.n3-quiet').textContent,/ · Codex asked (this (morning|afternoon|evening)|yesterday)$/);
 // every answer is an enabled ordinary button, and each open paper has the quiet "Answer later"
 assert.ok([...doc.querySelectorAll('[data-ask-choice]')].every(b=>!b.disabled&&b.classList.contains('n3-btn')));
 assert.deepEqual([...doc.querySelectorAll('[data-ask-later]')].map(b=>b.textContent),['Answer later','Answer later','Answer later']);
 // a task: its first sentence is the title, the rest a plain line, and one main button that takes him there
 const task=by('invented notes');
 assert.equal(task.querySelector('.n3-title').textContent,'Go through the invented notes before they are used');
 assert.equal(task.querySelector('.n3-says').textContent,'Nothing is corrected without you.');
 assert.equal(task.querySelectorAll('.n3-pri').length,1);
 assert.equal(task.querySelector('a.n3-pri').textContent,'Open the notes');assert.equal(task.querySelector('a.n3-pri').getAttribute('href'),'/document-study/index.html?section=home');
 assert.equal(by('twelve or thirteen').querySelector('.n3-pri'),null,'a question has no main button');
 assert.match(root.querySelector('[data-needs-foot]').textContent,/^Only you answer these\. Nothing changes until you do\.$/);
 assert.equal(root.querySelector('.n3-reason'),null);
 // answering
 click(w,by('twelve or thirteen').querySelector('[data-ask-choice="Thirteen"]'));
 const done=await until(()=>doc.querySelector('.n3-ask.n3-done'),'the answer');
 assert.match(done.textContent,/Answered/);assert.equal(done.querySelector('.n3-said').textContent,'Thirteen');
 const saved=(await f.agent('/api/needs-you?status=answered')).asks[0];
 assert.equal(saved.resolution.choice,'Thirteen');assert.equal(saved.resolution.by,'human:adrian');assert.equal(saved.resolution.client,'ui');
 assert.equal(root.querySelector('[data-needs-count]').textContent,'2 questions only you can answer');
 assert.equal(doc.querySelectorAll('.n3-ask.n3-now').length,1);assert.equal(doc.querySelector('.n3-done.n3-now'),null,'the accent is on the first one still waiting, never on an answered one');
 // Change it opens the choices again, with the one he gave pressed
 assert.equal(done.querySelector('[data-ask-change]').disabled,false);
 click(w,doc.querySelector('.n3-done [data-ask-change]'));
 assert.equal(by('twelve or thirteen').querySelector('[data-ask-choice="Thirteen"]').getAttribute('aria-pressed'),'true');
 click(w,by('twelve or thirteen').querySelector('[data-ask-choice="Twelve"]'));
 await until(async()=>(await f.agent('/api/needs-you?status=answered')).asks[0].resolution.choice==='Twelve','the changed answer');
 assert.deepEqual(errors,[]);
});

test('"Answer later" only closes the question for now: nothing is sent, it stays open in the app, and "Show it" brings it back',{timeout:60000},async t=>{
 const f=await server(t);await world(f);
 const log=[],{w,doc}=await page({base:f.url,fetchImpl:pageFetch(f.url,log)});
 await until(()=>doc.querySelectorAll('.n3-ask').length===3,'three papers');
 const before=(await f.agent('/api/needs-you?status=open')).asks.map(a=>a.id).sort();
 const first=doc.querySelector('.n3-ask'),id=first.dataset.ask;log.length=0;
 click(w,first.querySelector('[data-ask-later]'));
 assert.equal(doc.querySelectorAll('.n3-ask').length,2);assert.equal([...doc.querySelectorAll('.n3-ask')].some(x=>x.dataset.ask===id),false);
 assert.equal(doc.querySelector('[data-needs-count]').textContent,'2 questions only you can answer');
 assert.match(doc.querySelector('.n3-later').textContent,/^1 question put off for now\. Show it$/);
 assert.equal(doc.activeElement,doc.querySelector('.n3-ask'),'focus goes to the paper that took its place');
 await settle(300);
 assert.deepEqual(log.filter(l=>l.startsWith('POST')),[],'nothing is written');
 assert.deepEqual((await f.agent('/api/needs-you?status=open')).asks.map(a=>a.id).sort(),before,'it is still open, unanswered');
 assert.equal((await f.agent('/api/needs-you?status=answered')).asks.length,0);
 // put the other two off as well: the page says so and still offers them back
 for(const b of [...doc.querySelectorAll('[data-ask-later]')])click(w,doc.querySelector('[data-ask-later]'));
 assert.equal(doc.querySelectorAll('.n3-ask').length,0);
 assert.match(doc.querySelector('.n3-later').textContent,/^3 questions put off for now\. Show them$/);
 assert.equal(doc.querySelector('.n3-empty'),null,'it does not claim that nothing needs him');
 click(w,doc.querySelector('[data-ask-show]'));
 assert.equal(doc.querySelectorAll('.n3-ask').length,3);assert.equal(doc.querySelector('.n3-later'),null);
 // opened again, everything is back
 w.v2.go('');await settle(200);w.v2.go('needs-you');
 await until(()=>doc.querySelectorAll('.n3-ask').length===3,'all three again');
});

test('when nothing waits the page says "Nothing needs you." and offers "Back to the Desk"',{timeout:60000},async t=>{
 const f=await server(t);
 const {doc}=await page({base:f.url,fetchImpl:pageFetch(f.url)});
 const empty=await until(()=>doc.querySelector('.n3-empty'),'the empty page');
 assert.equal(empty.querySelector('p').textContent,'Nothing needs you.');
 assert.equal(empty.querySelector('a').textContent,'Back to the Desk');assert.equal(empty.querySelector('a').getAttribute('href'),'#/desk');
 assert.equal(doc.querySelector('[data-needs-count]').textContent,'');assert.equal(doc.querySelector('[data-needs-dot]').hidden,true);
 assert.equal(doc.querySelector('[data-needs-foot]').textContent,'');
});

test('as an assistant every answer, "Change it" and "Answer later" is off with the reason, and nothing can be answered',{timeout:60000},async t=>{
 const f=await server(t);await world(f);
 const log=[],{w,doc}=await page({base:f.url,fetchImpl:pageFetch(f.url,log),hash:'?reviewActor=agent:codex#/needs-you'});
 await until(()=>doc.querySelectorAll('.n3-ask').length===3,'three papers');
 const buttons=[...doc.querySelectorAll('.n3-ask button')];
 assert.equal(buttons.length,8,'two answers twice, Done on the task, Answer later three times');
 assert.ok(buttons.every(b=>b.disabled&&b.title==='Only Adrian answers these.'),'every button off, with the reason');
 assert.equal(doc.querySelector('[data-needs-count]').textContent,'3 questions only Adrian can answer');
 assert.equal(doc.querySelector('.n3-reason').textContent,'Only Adrian answers these.');
 assert.ok(doc.querySelector('a.n3-pri'),'the way to a task stays a link');
 log.length=0;
 for(const b of buttons){b.disabled=false;click(w,b);}// even with the guard on the button taken off by hand
 await settle(300);
 assert.deepEqual(log.filter(l=>l.startsWith('POST')),[]);assert.equal(doc.querySelectorAll('.n3-ask').length,3);
 assert.equal((await f.agent('/api/needs-you?status=open')).asks.length,3);
 // "Change it" is drawn with the same guard: its markup is built from the same flag.
 assert.match(read('public/v3/screens/needs-you.js'),/data-ask-change="\$\{esc\(a\.id\)\}"\$\{off\}>Change it/);
 assert.equal(doc.querySelector('[data-v2-needs-phone]').getAttribute('aria-current'),'page');
 assert.equal(doc.querySelector('[data-v2-needs]').hidden,true,'the full list has no duplicate in the top bar');
 assert.equal(new URL(doc.querySelector('[data-v3-two]').href).hash,'','Version two keeps its list on Home');
});
