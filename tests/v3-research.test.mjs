import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

// Version three's Research (public/v3/screens/research.js and research.css): the list is version three's own, in the
// approved look (one column, one Find field, the views as tabs, each group a headed piece of paper, the name said
// once); a group and a topic are carried over from version two as they are, in the same file, because one file
// registers all three routes. Answers are shaped like the research-topics commands'. Invented topics and words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM,VirtualConsole}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..'),v3dir=path.join(repo,'public/v3');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const scriptsOf=html=>[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
const stylesOf=html=>[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);
const COMMANDS=[['research-topics','GET','/api/research-topics',true],['research-topics.read','GET','/api/research-topics/read',true],['research-topics.groups','GET','/api/research-topics/groups',true],['research-topics.group','GET','/api/research-topics/group',true],
 ['research-topics.ask','POST','/api/research-topics/ask',true],['research-topics.save','POST','/api/research-topics/save',false],['research-topics.take','POST','/api/research-topics/take',false],['research-topics.let-go','POST','/api/research-topics/let-go',false],['research-topics.undo','POST','/api/research-topics/undo',false],['research-topics.keep','POST','/api/research-topics/keep',false],['research-topics.group.sources','POST','/api/research-topics/group/sources',false],['research-topics.group.save','POST','/api/research-topics/group/save',false],['research-topics.start','POST','/api/research-topics/start',false],
 ['needs-you','GET','/api/needs-you',true],['subject-places','GET','/api/subject-places',true],['study-draft.catalog','GET','/api/study-draft/catalog',true],['subjects.standing','GET','/api/subjects/standing',true],['research-topics.link','POST','/api/research-topics/link',false],['look','GET','/api/look',true]].map(([name,method,route,readOnly])=>({name,method,route,readOnly,schema:{},actors:['any']}));
const origin={kind:'conversation',label:'Invented recording, 2:10',say:'From a conversation · Invented recording, 2:10',ref:null,at:new Date().toISOString()};
const topic=(over={})=>({id:'p-1111',kind:'proposal',name:'Reed screens and who still makes them',saved:true,revision:1,hash:'a'.repeat(64),origin,status:'kept',state:'new',stateSay:'',note:'',groupId:'g-tea',suggestedGroupId:null,sourceCount:2,usedIn:[],hasSomethingToSay:false,waiting:0,madeThisWeek:true,madeForYou:false,...over});
const fromSubject={kind:'subject',label:'An invented garden',say:'From the research for An invented garden',ref:{kind:'subject',id:'invented-garden'},at:new Date().toISOString()};
const LIST={schema:'ar-create.research-topics.v1',topics:[topic(),
  topic({id:'p-2222',name:'Soil under straw',status:'proposed',madeForYou:true,groupId:null,suggestedGroupId:'g-tea',stateSay:'Waiting for you',hasSomethingToSay:true,waiting:1}),
  topic({id:'p-3333',kind:'inquiry',name:'An invented garden: research',origin:fromSubject,groupId:null}),
  topic({id:'p-4444',name:'Shade for three weeks',groupId:null,state:'ready',stateSay:'Has something to say',hasSomethingToSay:true})],
 groups:[{id:'g-tea',name:'Tea: growing',folder:['Research','Tea: growing'],count:1}],counts:{all:4,week:1,saying:2,none:3,gone:0}};
const READ={...topic({status:'proposed'}),group:{id:'g-tea',name:'Tea: growing',folder:['Research','Tea: growing']},usedIn:[],learning:{body:'Screens of reed were laid over poles.',revision:1,hash:'b'.repeat(64)},
 sources:[{id:'s1',title:'Invented recording',kind:'transcript',missing:false}],said:[],spoken:[],answers:[],findings:[],take:null,waitingNow:[],waitingLeft:[]};
const GROUP={schema:'ar-create.research-group-view.v1',id:'g-tea',name:'Tea: growing',folder:['Research','Tea: growing'],settings:{opensTopics:'propose'},revision:1,hash:'c'.repeat(64),saved:true,
 sources:[{id:'s1',title:'Invented recording',kind:'transcript',missing:false,ticked:true,from:'group',topics:[]}],topics:[topic()],usedIn:[],ask:{find:true,answers:false}};
const ASK={query:'reed',scope:{kind:'everything'},found:[{sourceId:'s1',title:'Invented recording',quote:'reed screens over poles',spoken:true}],atlas:[{title:'Invented page',quote:'reed, cut in autumn'}],ability:{answers:false},said:'These are the places your sources use these exact words.'};
const windows=[];after(()=>{for(const w of windows)w.close();});
const settle=(ms=80)=>new Promise(r=>setTimeout(r,ms));
async function page(hash,{actor=null,answers={}}={}){
 const html=read('public/v3/index.html'),errors=[],virtualConsole=new VirtualConsole();
 virtualConsole.on('jsdomError',e=>errors.push(String(e?.message||e)));
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:'http://local.test/v3/index.html'+(actor?'?reviewActor='+actor:'')+hash,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole});
 const w=dom.window,calls=[];windows.push(w);
 w.scrollTo=()=>{};w.CSS={escape:v=>String(v).replace(/["\\]/g,'\\$&')};
 w.EventSource=class{constructor(){}addEventListener(){}close(){}};
 w.HTMLDialogElement.prototype.showModal||=function(){this.setAttribute('open','');};w.HTMLDialogElement.prototype.close||=function(){this.removeAttribute('open');};
 const table={'/api/subjects/standing':{subjects:[{id:'invented-garden',title:'An invented garden',archived:false}]},'/api/research-topics':LIST,'/api/research-topics/read':READ,'/api/research-topics/groups':{groups:LIST.groups},'/api/research-topics/group':GROUP,'/api/research-topics/ask':ASK,...answers};
 w.fetch=async(input,options={})=>{const u=new URL(String(input),w.location.href);calls.push({path:u.pathname+u.search,method:options.method||'GET',body:options.body?JSON.parse(options.body):null});
  const answer=u.pathname==='/api/capabilities'?{commands:COMMANDS}:table[u.pathname+u.search]??table[u.pathname]??{};const [status,body]=Array.isArray(answer)?answer:[200,answer];
  return {ok:status>=200&&status<300,status,text:async()=>JSON.stringify(body)};};
 for(const src of scriptsOf(html))w.eval(fs.readFileSync(src.startsWith('/')?path.join(repo,'public',src):path.join(v3dir,src),'utf8'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 await settle(150);
 return {w,doc:w.document,calls,errors};
}
const submit=(doc,form)=>form.dispatchEvent(new doc.defaultView.Event('submit',{cancelable:true,bubbles:true}));

test('the route table: version three\'s file answers Research, a group and a topic; version two\'s script is not loaded',async()=>{
 const html=read('public/v3/index.html'),scripts=scriptsOf(html),styles=stylesOf(html);
 assert.ok(scripts.includes('screens/research.js'));assert.ok(!scripts.includes('/v2/screens/research.js'),'never two files on one route');
 assert.ok(styles.includes('screens/research.css'));
 assert.ok(styles.includes('/v2/screens/research.css'),'a group and a topic keep version two\'s look, so its styles stay');
 assert.ok(styles.indexOf('shell/frame.css')>styles.indexOf('screens/research.css'),'the frame\'s styles stay last');
 const {w,errors}=await page('#/research');
 assert.deepEqual(errors,[]);
 const routes=Object.fromEntries(w.v2.screens().map(s=>[s.id,s.route]));
 assert.equal(routes.research,'research');assert.equal(routes['research-group'],'research/group/:id');assert.equal(routes['research-topic'],'research/topic/:id');
 assert.equal(typeof w.v2.shared.research.topicHref,'function','the helpers other screens use are kept');
 assert.equal(read('public/v2/index.html').includes('/v3/'),false,'version two loads nothing of version three');
});

test('research.css keeps to its own screen and to the system',()=>{
 const css=read('public/v3/screens/research.css').replace(/\/\*[\s\S]*?\*\//g,'');
 const selectors=[];
 (function walk(src){let i=0;while(i<src.length){const open=src.indexOf('{',i);if(open<0)break;const prelude=src.slice(i,open).trim();let depth=1,j=open+1;while(j<src.length&&depth){if(src[j]==='{')depth++;else if(src[j]==='}')depth--;j++;}
  if(prelude.startsWith('@'))walk(src.slice(open+1,j-1));else selectors.push(prelude);i=j;}})(css);
 assert.ok(selectors.length>30);
 for(const list of selectors)for(const one of list.split(/,(?![^(]*\))/))assert.match(one.trim(),/^\.v3-research(?:$|[ .>:[])/,'every rule starts with .v3-research: '+one);
 assert.doesNotMatch(css,/font-weight:\s*(500|700|800)|\b(500|700) var\(--size/,'weights 400 and 600 only');
 assert.doesNotMatch(css,/border-radius:\s*(?!6px|8px|0)[0-9]/,'corners 6 and 8 only');
 assert.doesNotMatch(css,/\.rs-/,'version two\'s classes are left to version two\'s sheet');
 assert.doesNotMatch(css,/transition|transform:\s*(scale|translate)/,'nothing moves on hover');
});

test('the list: a title and one quiet line, one Find field that says what it does, the views as tabs with counts, groups as paper',async()=>{
 const {doc}=await page('#/research');
 const root=doc.querySelector('.v3-research');assert.ok(root);
 assert.equal(root.querySelector('h1').textContent,'Research');
 assert.equal(root.querySelector('[data-rs-count]').textContent,'4 topics. Most are made from your subjects\u2019 research: what you gather, record and check.');
 assert.match(root.querySelector('[data-rs-new]').textContent,/New topic/);assert.ok(root.querySelector('[data-rs-new]').classList.contains('ar-secondary'),'an ordinary button');
 const input=root.querySelector('[data-rs-ask] [name=q]');
 assert.equal(input.getAttribute('placeholder'),'Find exact words in everything you have gathered');
 assert.equal(root.querySelectorAll('[data-rs-ask]').length,1,'one search');
 assert.ok(root.querySelector('[data-rs-ask] button[type=submit].ar-primary'),'its main button');
 assert.doesNotMatch(root.textContent,/not built|AI provider|Answers in sentences/,'the sentence about what is not built is gone');
 const tabs=[...root.querySelectorAll('[data-rs-tabs] a')];
 assert.deepEqual(tabs.map(a=>a.dataset.rsView),['all','week','saying'],'no Let go tab while nothing was let go');
 assert.deepEqual(tabs.map(a=>a.querySelector('small').textContent),['4','1','2']);
 assert.match(tabs[1].textContent,/Made for you this week/);assert.match(tabs[2].textContent,/Has something to read/);
 assert.equal(tabs[2].querySelector('.r3-sm').textContent,'To read','a short name for the phone');
 assert.equal(tabs[0].getAttribute('aria-current'),'page');assert.equal(tabs[1].hasAttribute('aria-current'),false);
 assert.deepEqual(tabs.map(a=>a.getAttribute('href')),['#/research','#/research?show=week','#/research?show=saying']);
 const papers=[...root.querySelectorAll('[data-rs-list] > .r3-item')];
 assert.deepEqual(papers.map(p=>p.querySelector('h2').textContent),['Tea: growing','Not in a group']);
 assert.equal(papers[0].querySelector('h2 a').getAttribute('href'),'#/research/group/g-tea');
 assert.match(papers[0].querySelector('a.r3-act').textContent,/Open the group/);
 assert.equal(papers[1].querySelector('.r3-gh .r3-quiet').textContent,'3');
 assert.equal(root.querySelector('[data-rs-made]'),null,'Made for you this week is a tab now, not an empty section');
 assert.doesNotMatch(root.querySelector('[data-rs-list]').textContent,/Nothing new this week/,'an empty view says nothing until he opens it');
 assert.equal(root.querySelector('[data-rs-rail]'),null,'no left list');
 assert.ok(root.querySelectorAll('[data-rs-newgroup]').length>=1);
 assert.doesNotMatch(doc.body.innerHTML,/—/,'no em dash');
});

test('a row says the name once, then where it comes from, then an arrow',async()=>{
 const {doc}=await page('#/research');
 const row=doc.querySelector('[data-rs-topicrow="p-3333"]');
 assert.equal(row.querySelector('.r3-name').textContent,'An invented garden');
 assert.equal(row.querySelector('.r3-from').textContent,'','where it comes from is said once, in the line under the title');
 assert.equal((row.textContent.match(/An invented garden/g)||[]).length,1,'the subject\'s name once');
 assert.ok(row.querySelector('a.r3-open[href="#/research/topic/p-3333"] svg.r3-chev'),'the whole row opens the topic');
 const own=doc.querySelector('[data-rs-topicrow="p-1111"]');
 assert.equal(own.querySelector('.r3-name').textContent,'Reed screens and who still makes them');
 assert.match(own.querySelector('.r3-from').textContent,/From a conversation · Invented recording/);
 assert.doesNotMatch(own.textContent,/2 sources/,'the count of sources is left to the topic');
 const waiting=doc.querySelector('[data-rs-topicrow="p-2222"] .r3-st');
 assert.equal(waiting.textContent,'Waiting for you');assert.ok(waiting.classList.contains('r3-need'),'what waits for him takes the accent');
 const ready=doc.querySelector('[data-rs-topicrow="p-4444"] .r3-st');
 assert.equal(ready.textContent,'Has something to read');assert.equal(ready.classList.contains('r3-need'),false);
 assert.equal(doc.querySelector('[data-rs-topicrow="p-1111"] [data-rs-letgo]'),null,'only a topic made for him carries Let it go');
});

test('Find finds exact words, draws them as one piece of paper, and Clear takes them away',async()=>{
 const {doc,calls}=await page('#/research');
 const form=doc.querySelector('[data-rs-ask]'),out=doc.querySelector('[data-rs-answer]');
 submit(doc,form);await settle();assert.equal(calls.some(c=>c.path==='/api/research-topics/ask'),false,'an empty field asks nothing');
 form.querySelector('[name=q]').value='reed';submit(doc,form);await settle();
 const asked=calls.find(c=>c.path==='/api/research-topics/ask');assert.deepEqual(asked.body.query,'reed');assert.equal('groupId' in asked.body,false,'everything he has gathered');
 const result=out.querySelector('[data-rs-result]');
 assert.equal(result.querySelector('h2').textContent,'reed');
 assert.match(result.querySelector('.r3-said').textContent,/places your sources use these exact words/);
 const hits=[...result.querySelectorAll('.r3-hits li')];assert.equal(hits.length,2);
 assert.match(hits[0].textContent,/reed screens over poles/);assert.ok(hits[0].querySelector('p.v2-speech'),'spoken words keep Lora');
 assert.match(hits[1].querySelector('small').textContent,/Invented page · Atlas/);
 assert.ok(doc.querySelector('[data-rs-list] .r3-row'),'the list stays under the results');
 result.querySelector('[data-rs-clear]').click();assert.equal(out.innerHTML,'');
});

test('Made for you this week, opened: each row can be filed or let go; an empty view says one quiet sentence',async()=>{
 const {doc,calls}=await page('#/research?show=week',{answers:{'/api/research-topics/read':{...READ,id:'p-2222',name:'Soil under straw'},'/api/research-topics/let-go':{operationId:'op-1'}}});
 assert.equal(doc.querySelector('[data-rs-tabs] [aria-current]').dataset.rsView,'week');
 const rows=[...doc.querySelectorAll('[data-rs-list] .r3-row')];assert.equal(rows.length,1);
 assert.match(rows[0].textContent,/Soil under straw/);assert.match(rows[0].querySelector('.r3-side').textContent,/Put in Tea: growing\?/);
 rows[0].querySelector('[data-rs-group="p-2222"]').click();await settle();
 const saved=calls.find(c=>c.path==='/api/research-topics/save');assert.equal(saved.body.id,'p-2222');assert.equal(saved.body.groupId,'g-tea');assert.equal(saved.body.expectedRevision,1);
 doc.querySelector('[data-rs-letgo="p-2222"]').click();await settle();
 assert.ok(calls.some(c=>c.path==='/api/research-topics/let-go'&&c.body.id==='p-2222'));
 assert.match(doc.getElementById('v2-messages').textContent,/was let go/);assert.match(doc.getElementById('v2-messages').textContent,/Undo/);
 const empty=await page('#/research?show=week',{answers:{'/api/research-topics':{...LIST,topics:LIST.topics.filter(t=>!t.madeForYou),counts:{...LIST.counts,week:0}}}});
 assert.equal(empty.doc.querySelector('[data-rs-empty]').textContent,'Nothing new this week. Topics an assistant opens from your work appear here for you to keep or let go.');
 assert.equal(empty.doc.querySelectorAll('[data-rs-list] .r3-item').length,0);
 const read1=await page('#/research?show=saying');
 assert.deepEqual([...read1.doc.querySelectorAll('[data-rs-topicrow]')].map(r=>r.dataset.rsTopicrow),['p-2222','p-4444']);
});

test('Let go is a tab only when something was let go, and it reads the let-go list',async()=>{
 const gone={...LIST,topics:[topic({id:'p-9999',name:'An idea let go',status:'let-go',groupId:null})]};
 const {doc,calls}=await page('#/research?show=gone',{answers:{'/api/research-topics':{...LIST,counts:{...LIST.counts,gone:1}},'/api/research-topics?gone=true':gone}});
 const tabs=[...doc.querySelectorAll('[data-rs-tabs] a')];assert.deepEqual(tabs.map(a=>a.dataset.rsView),['all','week','saying','gone']);
 assert.equal(tabs[3].getAttribute('aria-current'),'page');
 assert.ok(calls.some(c=>c.path==='/api/research-topics?gone=true'));
 assert.match(doc.querySelector('[data-rs-list]').textContent,/An idea let go/);
});

test('New topic and New group open their sheets, and New group names the group',async()=>{
 const {doc,calls,w}=await page('#/research',{answers:{'/api/research-topics/group/save':{id:'g-new',name:'Kilns'}}});
 doc.querySelector('[data-rs-new]').click();await settle();
 let sheet=doc.querySelector('dialog.v2-sheet[open]');assert.match(sheet.textContent,/What do you want to understand\?/);
 assert.ok([...sheet.querySelectorAll('input[name=group]')].some(r=>r.value==='g-tea'),'the groups are offered');
 sheet.querySelector('[data-v2-close]').click();await settle();
 doc.querySelector('[data-rs-newgroup]').click();await settle();
 sheet=[...doc.querySelectorAll('dialog.v2-sheet[open]')].pop();assert.match(sheet.textContent,/Make the group/);
 sheet.querySelector('[name=name]').value='Kilns';submit(doc,sheet.querySelector('form'));await settle();
 assert.ok(calls.some(c=>c.path==='/api/research-topics/group/save'&&c.body.name==='Kilns'));
 assert.equal(w.location.hash,'#/research/group/g-new');
});

test('a group and a topic are carried over as they were, and the group\'s Find field says what it does without the sentence',async()=>{
 const g=await page('#/research/group/g-tea');
 assert.match(g.doc.querySelector('.rs-g-h h1').textContent,/Tea: growing/);
 assert.ok(g.doc.querySelector('[data-rs-rail]'),'the group keeps version two\'s list of groups');
 assert.ok([...g.doc.querySelectorAll('.rs-rl')].some(a=>/Has something to read/.test(a.textContent)),'the view has one name everywhere');
 assert.equal(g.doc.querySelector('[data-rs-ask] [name=q]').getAttribute('placeholder'),'Find exact words in the ticked sources');
 assert.doesNotMatch(g.doc.querySelector('[data-rs-ask]').textContent,/Answers in sentences/);
 assert.equal(g.doc.querySelector('.v3-research'),null);
 const t=await page('#/research/topic/p-1111');
 assert.match(t.doc.querySelector('.rs-read h1').textContent,/Reed screens/);
 assert.equal(t.doc.querySelector('.rs-back').getAttribute('href'),'#/research');
});

test('a list that cannot be read says so in the list\'s place and keeps the Find field',async()=>{
 const {doc}=await page('#/research',{answers:{'/api/research-topics':[500,{error:'The research could not be read just now.'}]}});
 assert.match(doc.querySelector('[data-rs-list] .v2-msg[data-tone="bad"]').textContent,/could not answer/);
 assert.equal(doc.querySelector('[data-rs-count]').textContent,'');
 assert.ok(doc.querySelector('[data-rs-ask] [name=q]'));
});
