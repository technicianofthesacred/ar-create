import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {fillDemo,CHECKED} from '../scripts/demo-fill.mjs';

// Version three's Check (public/v3/screens/check.js, check-words.js and check.css), step 6 of the approved designs: plain words, on paper.
// The page is the same Lora sheet as Read; the findings column keeps its place, and every thing in it is one piece of
// paper drawn by one function (a title, one quiet line, at most one row of buttons), in his language, with no pills and
// no system words, and no title that claims more than the app knows. It is a copy of version two's Check, so the same
// things are pinned: the pure steps, the screen in a page on stubs, and the same commands (study-draft.check.get and
// .post, current-work.read, study-ai.read, consent.desk) against the real in-process server, with the demo's invented
// subject whose Article quotes its captured source once exactly and once altered. Invented words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..'),v3dir=path.join(repo,'public/v3');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const windows=[];after(()=>{for(const w of windows)w.close();});
const settle=ms=>new Promise(r=>setTimeout(r,ms));
const plain=value=>JSON.parse(JSON.stringify(value));
const until=async(check,ms=20000)=>{const end=Date.now()+ms;for(;;){const v=await check();if(v)return v;if(Date.now()>end)throw new Error('timed out');await settle(25);}};

const STAND_IN=`(function(v2){
 if(typeof v2.shared.write?.locate==='function'&&typeof v2.shared.write?.bar==='function')return;
 const {esc,icon}=v2.ui;
 async function locate(id,pieceId){
  const s=await v2.call('subject.standing',{parentStudyId:id});const forms=s.forms||[],articles=forms.filter(f=>f.kind==='article');
  const form=pieceId?articles.find(f=>f.id===pieceId)||null:articles[0]||null;let bindingId=s.facts?.bindingId||null,native=true;
  const piece=form&&/^out:/.test(form.key||'')?form.id:null;
  if(piece&&bindingId){try{const outs=await v2.call('study.outputs',{rootBindingId:bindingId,parentStudyId:id,selectedOutputId:piece});
   const owner=(outs?.outputBindings||[]).find(b=>b.outputId===piece)?.wordOwner;
   if(owner&&owner.kind==='native'&&owner.bindingId)bindingId=owner.bindingId;else if(owner&&owner.kind!=='native'){bindingId=null;native=false;}}catch{}}
  return {standing:s,forms,form,piece,bindingId,native};
 }
 function bar({id,forms,form,piece,mode,right}){
  const q=piece?'?piece='+encodeURIComponent(piece):'';
  const seg=['write','read','check'].map(m=>m===mode?'<span aria-current="true">'+m+'</span>':'<a href="#/'+m+'/'+esc(id)+q+'">'+m+'</a>').join('');
  return '<div class="wr-bar" data-wr-bar><a class="wr-back" href="'+esc(v2.href('subject/:id',{id}))+'">'+icon('back')+'<span>The subject</span></a><div class="wr-seg">'+seg+'</div><span class="wr-sp"></span>'+(right||'')+'</div>';
 }
 v2.shared.write=Object.freeze({...v2.shared.write,locate,bar});
})(window.v2);`;
const COVERAGE_URL=pathToFileURL(path.join(repo,'public/lib/decision-coverage.js')).href;

const COMMANDS=[['needs-you','GET','/api/needs-you',true],['subject-places','GET','/api/subject-places',true],['study-draft.catalog','GET','/api/study-draft/catalog',true],['look','GET','/api/look',true],
 ['subject.standing','GET','/api/subject/standing',true],['study.outputs','GET','/api/study/outputs',true],['study-draft.read','GET','/api/study-draft/read',true],['study-draft.save','POST','/api/study-draft/save',false],
 ['study-draft.check.get','GET','/api/study-draft/check',true],['study-draft.check.post','POST','/api/study-draft/check',false],['current-work.read','POST','/api/current-work/read',true],['study-ai.read','GET','/api/study-ai/read',true],['presence.post','POST','/api/presence',false],['consent.desk','GET','/api/consent/desk',true],['consent.voices.answer','POST','/api/consent/voices/answer',false],
 ['study-draft.capture-sources.list','GET','/api/study-draft/capture-sources/list',true],['study-draft.capture-sources','POST','/api/study-draft/capture-sources',false],['study-draft.capture-sources.stop','POST','/api/study-draft/capture-sources/stop',false]]
 .map(([name,method,route,readOnly])=>({name,method,route,readOnly,schema:{},actors:['any']}));

/** Loads the page's scripts, then Check (and the stand-in for Write's helpers when they are missing). */
function boot(w,{coverage=true}={}){
 const html=read('public/v3/index.html');
 w.CSS={escape:v=>String(v).replace(/["\\]/g,'\\$&')};w.scrollTo=()=>{};
 w.EventSource=class{constructor(){this.l={};w.__sources.push(this);}addEventListener(t,f){(this.l[t]||=[]).push(f);}close(){}emit(t,data){for(const f of this.l[t]||[])f({data:JSON.stringify(data)});}};
 for(const src of [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1])){if(/screens\/check\.js$/.test(src))continue;w.eval(fs.readFileSync(src.startsWith('/')?path.join(repo,'public',src):path.join(v3dir,src),'utf8'));}
 w.eval(STAND_IN);
 // jsdom cannot load an ES module with import(): the page's one import of the app's own module is answered from node.
 w.__coverage=()=>import(COVERAGE_URL);
 w.eval(read('public/v3/screens/check.js').replace("import('/lib/decision-coverage.js')",coverage?'window.__coverage()':"Promise.reject(Error('no module'))"));
}

// ---- a page whose commands are answered from a table: route -> body, [status, body] or function(url, body) ----
async function page({hash='',answers={},search='',cover=null,storage={}}={}){
 const html=read('public/v3/index.html');
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:'http://local.test/v3/index.html'+search+hash,runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,calls=[];windows.push(w);w.__sources=[];
 for(const [key,value] of Object.entries(storage))w.localStorage.setItem(key,value);
 w.fetch=async(input,options={})=>{const u=new URL(String(input),w.location.href),body=options.body?JSON.parse(options.body):null;calls.push({path:u.pathname,method:options.method||'GET',body,search:u.search});
  let answer=u.pathname==='/api/capabilities'?{commands:COMMANDS}:answers[u.pathname]??{};if(typeof answer==='function')answer=answer(u,body);
  const [status,out]=Array.isArray(answer)?answer:[200,answer];
  return {ok:status>=200&&status<300,status,text:async()=>JSON.stringify(out)};};
 boot(w);
 if(cover)w.__coverage=async()=>({projectDecisionCoverage:cover});
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 await settle(60);
 return {w,calls,doc:w.document,sources:w.__sources};
}
const row=(id,words,extra={})=>({id,words,blockKind:'paragraph',safe:true,blockHash:id.padEnd(64,'0'),...extra});
const EXPECTED={workflow:{draft:'d1',edits:'e1'},bindingHash:'b1',correspondenceHash:'c1'};
const standing={title:'The green gate',look:null,facts:{bindingId:'root1'},forms:[{id:'o1',key:'out:o1',kind:'article',name:'Article',title:'The green gate'}]};
const outputs={outputBindings:[{outputId:'o1',wordOwner:{kind:'native',bindingId:'root1',parentStudyId:'s1'}}]};
const draft=(words,expected=EXPECTED)=>({raw:'x',projection:words.map((w,i)=>row('p'+(i+1),w)),expected,history:[]});
const receipt=(extra={})=>({schema:'ar-create.study-draft-check.v1',checkId:'11111111-2222-3333-4444-555555555555',bindingId:'root1',parentStudyId:'s1',status:'needs-review',proof:{expected:EXPECTED,draftHash:'d1'},
 quote:{status:'failed',output:'NOT FOUND: "Altered words."\n1 of 2 quoted passages found in the transcript.\n'},split:{status:'not-applicable'},createdAt:new Date().toISOString(),finishedAt:new Date().toISOString(),
 issues:[{id:'quote-1',type:'quote',severity:'review',message:'NOT FOUND: "Altered words."',locator:{kind:'native-paragraph',nativeId:'p2',passage:'Altered words.'}}],...extra});
const base=(over={})=>({'/api/subject/standing':standing,'/api/study/outputs':outputs,'/api/study-draft/read':draft(['First, with "Exact words." in it.','Second, with "Altered words." in it.']),'/api/study-draft/check':[200,null],
 '/api/current-work/read':[409,{error:'not here'}],'/api/study-ai/read':{projection:[]},...over});
const ready=doc=>until(()=>doc.querySelector('[data-ck-work]')||doc.querySelector('.ck3-none'));

// ---------- the pure half ----------
test('state, outcome, reason, counts and findings are said in plain words, and say no more than the check knows',async()=>{
 const {w}=await page(),C=w.v2.shared.check;
 assert.equal(C.stateOf(null,false).label,'Not checked yet');assert.equal(C.stateOf(null,false).kind,'none');
 assert.equal(C.stateOf({status:'checked'},false).label,'The last check is out of date');
 assert.equal(C.stateOf({status:'checked'},true).label,'Checked');
 assert.equal(C.stateOf({status:'needs-review'},true,2).label,'Checked: 2 to look at');
 assert.equal(C.stateOf({status:'needs-review'},true).label,'Checked: something to look at');
 assert.equal(C.stateOf({status:'held'},true).label,'Could not check yet');
 assert.equal(C.stateOf({status:'running'},true).label,'The check did not finish');
 assert.equal(C.stateOf({status:'failed'},true).label,'The check did not finish');
 // what pressing the button does, said exactly: quotes against sources, word for word. Not direction, not people.
 assert.match(C.stateOf(null,false).line,/compares the quotes in your saved words with your sources, word for word/);
 assert.doesNotMatch(C.stateOf(null,false).line,/direction|people|meaning/i);
 assert.equal(C.outcome({status:'checked-pass'},'quote'),'Every quote is in your source, word for word');
 assert.equal(C.outcome({status:'checked-no-split'},'split'),'None found');
 assert.equal(C.outcome({status:'not-applicable'},'quote'),'No quotes to check');
 assert.equal(C.outcome({status:'not-applicable'},'split'),'No pairs of quotes to compare');
 assert.equal(C.outcome({status:'failed'},'quote'),'Some quoted words are not in your source');
 assert.equal(C.outcome({status:'unsupported'},'quote'),'Could not be compared here');
 assert.equal(C.outcome({},'quote'),'Not finished');
 assert.equal(C.reason({reason:'No captured SRC available.'}),'There is no source to compare the quotes with yet.');
 assert.equal(C.reason({status:'not-applicable'}),'Nothing was compared here, so this is not a pass.');
 assert.equal(C.heldWhy({status:'held',quote:{status:'held',reason:'No captured SRC available.'},split:{status:'held',reason:'No captured SRC available.'}}),'There is no source to compare the quotes with yet.','each reason once');
 assert.equal(C.heldWhy({status:'needs-review'}),'');
 assert.deepEqual(plain(C.quoteCounts({output:'NOT FOUND: "x"\n1 of 2 quoted passages found in the transcript.'})),{found:1,of:2});
 assert.equal(C.quoteCounts({output:'nothing'}),null);
 assert.deepEqual(plain(C.finding({message:'NOT FOUND: "Some words."',locator:{passage:'Some words.'}})),{title:'A quote is not in your source',action:'These quoted words were not found in your source, word for word. Compare them with it.',words:'Some words.'});
 assert.equal(C.finding({message:'SPLIT (a)'}).title,'A quote may be split in two');
 assert.equal(C.finding({message:'INVALID BRACKET: x'}).title,'Words in brackets to look at');
 assert.equal(C.finding({message:'UNSUPPORTED: x',severity:'held'}).title,'A passage this check cannot read');
 assert.equal(C.finding({message:'Anything else'}).title,'Something to look at');
 assert.equal(C.passageMarkup('One <b>two</b> three','<b>two</b>'),'One <mark class="ck3-mark">&lt;b&gt;two&lt;/b&gt;</mark> three','the passage is marked and every word escaped');
 assert.equal(C.passageMarkup('One two','three'),null);
 assert.equal(C.whenLabel('2026-11-10T13:52:00',new Date('2026-11-11T09:00:00')),'10 Nov, 13:52');
 assert.equal(C.whenLabel('2026-11-11T13:52:00',new Date('2026-11-11T20:00:00')),'13:52');
 assert.equal(C.atWords('2026-11-11T13:52:00',new Date('2026-11-11T20:00:00')),'at 13:52');
 assert.equal(C.atWords('2026-11-10T13:52:00',new Date('2026-11-11T09:00:00')),'on 10 Nov, 13:52');
 assert.equal(C.atWords('not a time'),'');
});

test('every paper of the column is drawn by one function: a title, one quiet line, words in Lora, a sentence, one row of buttons',async()=>{
 const {w,doc}=await page(),C=w.v2.shared.check,host=doc.createElement('div');
 host.innerHTML=C.item({title:'A <b>title</b>',quiet:'A quiet line',label:'A label',words:'His <i>words</i>',says:['One sentence.','And another.'],acts:'<button type="button">Do it</button>',now:true,attrs:'data-x="1"'});
 const it=host.firstElementChild;
 assert.equal(host.children.length,1);assert.equal(it.tagName,'SECTION');assert.ok(it.classList.contains('ck3-item')&&it.classList.contains('ck3-now'));assert.equal(it.dataset.x,'1');
 assert.equal(it.querySelector('h3').textContent,'A <b>title</b>','a title is text, never markup');assert.equal(it.querySelector('b,i'),null);
 assert.equal(it.querySelector('.ck3-hd .ck3-quiet').textContent,'A quiet line');
 assert.equal(it.querySelector('.ck3-wd .ck3-quiet').textContent,'A label');assert.equal(it.querySelector('.ck3-words').textContent,'His <i>words</i>');
 assert.deepEqual([...it.querySelectorAll('.ck3-says')].map(x=>x.textContent),['One sentence.','And another.']);
 assert.equal(it.querySelectorAll('.ck3-acts').length,1);assert.equal(it.lastElementChild.className,'ck3-acts','the buttons come last, under the hairline');
 host.innerHTML=C.item({title:'Only a title'});
 assert.equal(host.firstElementChild.children.length,1,'nothing is drawn for what is not given');assert.ok(!host.firstElementChild.classList.contains('ck3-now'));
 host.innerHTML=C.item({title:'T',quiet:'Needs him',need:true});
 assert.ok(host.querySelector('.ck3-quiet').classList.contains('ck3-need'),'the accent, for what he must act on');
});

test('the decisions of a piece have plain titles that claim only what was compared',async()=>{
 const {w}=await page(),C=w.v2.shared.check,P=(code,evidence={},navigation={})=>plain(C.decisionPlain({code,evidence,navigation,message:'The system sentence.'}));
 assert.deepEqual(P('intent-unassessed',{record:{body:'A short piece.'}}),{title:'Your direction',quiet:'Not compared with the page yet',label:'What you said this piece is'});
 assert.equal(P('intent-unassessed',{record:{field:'authorThoughts',text:'x'}}).title,'Your direction');
 assert.equal(P('intent-unassessed',{record:{field:'adoptedDirection',text:'x'}}).title,'What you said this is about');
 assert.deepEqual(P('intent-unassessed',{record:{body:null}}),{title:'Your direction',quiet:'Nothing to compare yet',says:'No direction for this piece was found to compare with the page.'},'no direction is not called a direction that was read');
 assert.deepEqual(P('source-support-unassessed',{record:{selectedSourceCount:0}}),{title:'Sentences that are not quotes',quiet:'Not compared with the page yet',says:'Check compares your quotes with your sources. No passage is chosen for the other sentences, so they are not compared.'},'the quotes are compared whether or not a passage is chosen, so it never says nothing can be');
 assert.deepEqual(P('source-support-unassessed',{record:{selectedSourceCount:3}}),{title:'Your sources',quiet:'3 passages chosen. Not compared with the page yet',says:'Whether each sentence rests on a source was not compared.'});
 assert.equal(P('source-support-unassessed',{record:{selectedSourceCount:1}}).quiet,'1 passage chosen. Not compared with the page yet');
 assert.equal(P('direction-unassessed',{},{decision:{kindOfChoice:'title'}}).title,'The title you chose');assert.equal(P('direction-unassessed',{},{decision:{kindOfChoice:'angle'}}).title,'The angle you chose');
 assert.equal(P('guidance-unassessed').title,'Your instruction for this piece');
 // everything about meaning is only read: its quiet line says it was not compared, and nothing says it passed
 for(const code of ['intent-unassessed','direction-unassessed','guidance-unassessed']){const p=P(code,{record:{text:'x',field:'authorThoughts'}});assert.equal(p.quiet,'Not compared with the page yet',code);assert.ok(!p.need,code);}
 // exact words found present or missing are the ones he should look at
 for(const [code,title] of [['protected-literal-absent','Words you kept exact are not on the page'],['rejected-literal-present','Words you turned down are on the page'],['rejected-direction-literal-present','Words from a direction you turned down are on the page'],['source-stale','A source changed since you chose from it']]){const p=P(code);assert.equal(p.title,title);assert.equal(p.need,true,code);}
 assert.equal(P('protected-paragraph-unassessed').quiet,'On the page, letter for letter');assert.match(P('protected-paragraph-unassessed').says,/was not compared/);
 assert.equal(P('native-contracts-unavailable').quiet,'Could not be read for this piece');
 assert.deepEqual(P('a-kind-not-known-yet'),{title:'Something to look at',quiet:'',says:'The system sentence.'},'an unknown kind still gets a paper, with the app\'s own sentence');
 const all=['intent-unassessed','direction-unassessed','direction-unavailable','guidance-unassessed','protected-paragraph-unassessed','protected-literal-absent','protection-unassessed','rejected-literal-present','rejection-meaning-unassessed','rejected-direction-literal-present','rejected-direction-unassessed','source-stale','source-freshness-unassessed','source-support-unassessed','native-contracts-unavailable','decision-scope-unavailable','context-incomplete','unsaved-writing-excluded'];
 for(const code of all){const p=P(code,{record:{selectedSourceCount:2,text:'x',field:'authorThoughts'}});
  assert.notEqual(p.title,'Something to look at',code+' has its own title');
  assert.doesNotMatch([p.title,p.quiet,p.says,p.label].join(' '),/unassessed|literal|snapshot|receipt|contract|fingerprint|mechanical|semantic|coverage|approved|verified|supported by|matches your/i,code+': no system word and no claim of a pass');}
 // every kind the app's own comparison can produce has a title here
 const made=[...read('public/lib/decision-coverage.js').matchAll(/(?:add|semantic)\(\s*(?:matches\.length \? )?'([a-z-]+)'(?: : '([a-z-]+)')?/g)].flatMap(m=>[m[1],m[2]].filter(Boolean)).filter(c=>c!=='current-context-unavailable');
 assert.ok(made.length>=15,'the kinds were read: '+made.length);
 for(const code of new Set(made))assert.ok(all.includes(code),'a title for '+code);
});

test('a saved check is current only for this piece and the very revision he reads',async()=>{
 const {w}=await page(),C=w.v2.shared.check,ids={bindingId:'root1',parentStudyId:'s1'},rd={expected:EXPECTED};
 assert.equal(C.receiptCurrent(receipt(),rd,ids),true);
 assert.equal(C.receiptCurrent(receipt({proof:{expected:{...EXPECTED,workflow:{draft:'d2',edits:'e1'}}}}),rd,ids),false,'other words');
 assert.equal(C.receiptCurrent(receipt({status:'stale'}),rd,ids),false);
 assert.equal(C.receiptCurrent(receipt({bindingId:'other'}),rd,ids),false);
 assert.equal(C.receiptCurrent(receipt({proof:{expected:{correspondenceHash:'c1',bindingHash:'b1',workflow:{edits:'e1',draft:'d1'}}}}),rd,ids),true,'key order does not matter');
 assert.equal(C.receiptCurrent(null,rd,ids),false);
});

// ---------- the screen, on stubs ----------
test('Check opens the saved words read only on the sheet and, with no saved check, the paper waiting for him offers to check them',async()=>{
 const at=new Date();at.setHours(14,6,0,0);
 const {w,doc,calls}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/read':{...draft(['First, with "Exact words." in it.','Second, with "Altered words." in it.']),history:[{state:'committed',modifiedAt:at.toISOString()}]}})});await ready(doc);
 assert.equal(doc.querySelector('.v2-page.wr.ck3')!==null,true,'it wears Write\'s bar');
 assert.equal(doc.querySelector('.wr-bar [aria-current="true"]').textContent.trim().toLowerCase(),'check','the sub bar says Check is open');
 assert.deepEqual([...doc.querySelectorAll('[data-ck-text] .ck3-p')].map(p=>p.textContent),['First, with "Exact words." in it.','Second, with "Altered words." in it.']);
 assert.equal(doc.querySelector('[data-ck-text] [contenteditable],[data-ck-text] textarea,[data-ck-text] input'),null,'nothing to edit');
 assert.equal(doc.querySelector('.ck3-title').textContent,'The green gate');
 // the column: its heading says the state; the first paper, with the accent edge, is the one waiting for him
 const col=doc.querySelector('.ck3-col');
 assert.equal(col.querySelector('.ck3-h h2').textContent,'Not checked yet');assert.equal(doc.querySelector('[data-ck-state]').dataset.kind,'none');
 const main=col.querySelector('.ck3-item');
 assert.ok(main.matches('[data-ck-main].ck3-now'));assert.equal(main.querySelector('h3').textContent,'Check this piece');
 assert.equal(main.querySelector('.ck3-hd .ck3-quiet').textContent,'The words saved at 14:06');
 assert.match(main.querySelector('.ck3-says').textContent,/^Check compares the quotes in your saved words with your sources, word for word/);
 assert.deepEqual([...main.querySelectorAll('.ck3-acts button,.ck3-acts a')].map(b=>b.textContent),['Check it now'],'one button');
 assert.ok(doc.querySelector('[data-ck="run"]').classList.contains('ck3-pri'),'the main button');
 assert.equal(doc.querySelector('[data-ck-limits]').textContent,'Check compares exact words. Meaning, voice and consent stay yours to judge.');
 assert.equal(col.lastElementChild,doc.querySelector('[data-ck-limits]'),'one quiet sentence at the foot');
 // the bar keeps only the saved status
 assert.equal(doc.querySelector('.wr-bar [data-ck-bar]').textContent,'Saved 14:06');
 assert.equal(doc.querySelectorAll('.wr-bar .wr-right a,.wr-bar .wr-right button').length,0);
 assert.ok(calls.some(c=>c.path==='/api/study-draft/read'&&/bindingId=root1/.test(c.search)),'the owner of the words is read');
 assert.ok(!calls.some(c=>c.method==='POST'&&/study-draft\/save/.test(c.path)),'Check never changes the draft');
 // no pills, no system words, no dashed "Not built yet" box
 const said=doc.querySelector('#v2-main').textContent;
 assert.doesNotMatch(said,/Not built yet|No saved check|Check saved draft|Reload decisions|Unassessed|Literal comparison|snapshot|receipt|SHA-256|Mechanical|Truth and consent|Decisions in this piece|Opened as/);
 assert.equal(doc.querySelector('.ck-pill,.ck3-pill,.v2-notbuilt,[class*="pill"]'),null,'no pills');
});

test('the direction, the sources and the people each have their own paper in his language, with at most one button',async()=>{
 const packet={fingerprint:'f1',piece:{wordOwner:{kind:'native',bindingId:'root1'},words:{hash:'d1'}}};
 const report={status:'partial',findings:[
  {id:'source-support-unassessed:2',code:'source-support-unassessed',assessment:'semantic-unassessed',message:'Source-version checks do not establish that every claim is supported.',evidence:{record:{selectedSourceCount:0}},navigation:{}},
  {id:'intent-unassessed:1',code:'intent-unassessed',assessment:'semantic-unassessed',message:'Intent coverage has not been assessed.',evidence:{record:{body:'A short piece about <the gate>. Calm and exact.'}},navigation:{}}]};
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/current-work/read':[200,packet],'/api/consent/desk':{claims:[],people:[],summary:{claims:0},release:{blockers:[]}}}),cover:()=>report});await ready(doc);
 await until(()=>doc.querySelectorAll('[data-finding]').length===2&&doc.querySelector('[data-ck-people]'));
 const papers=[...doc.querySelectorAll('.ck3-col .ck3-item')];
 assert.deepEqual(papers.map(x=>x.querySelector('h3').textContent),['Check this piece','Your direction','Sentences that are not quotes','People in this piece']);
 assert.deepEqual(papers.map(x=>x.querySelector('.ck3-hd .ck3-quiet').textContent),['Your saved words','Not compared with the page yet','Not compared with the page yet','No one is listed']);
 assert.deepEqual(papers.map(x=>x.classList.contains('ck3-now')),[true,false,false,false],'only the one waiting for him has the accent edge');
 const [,direction,sources,people]=papers;
 assert.equal(direction.querySelector('.ck3-wd .ck3-quiet').textContent,'What you said this piece is');
 assert.equal(direction.querySelector('.ck3-words').textContent,'A short piece about <the gate>. Calm and exact.','his own sentence, as text');
 assert.equal(direction.querySelector('.ck3-acts'),null);
 assert.equal(sources.querySelector('.ck3-says').textContent,'Check compares your quotes with your sources. No passage is chosen for the other sentences, so they are not compared.');
 assert.equal(sources.querySelector('.ck3-acts'),null,'no button to a place that may not exist');
 assert.equal(people.querySelector('.ck3-says').textContent,'If someone is named, pictured or quoted, list them, so their consent is asked before you share it.');
 const add=people.querySelectorAll('.ck3-acts a,.ck3-acts button');
 assert.equal(add.length,1);assert.equal(add[0].textContent,'Add a person');assert.match(add[0].getAttribute('href'),/^#\/subject\/[^?]+\?form=out%3A[^&]+&step=yes$/,'the questions on the subject’s own page, where a person can be added');
 for(const paper of papers)assert.ok(paper.querySelectorAll('.ck3-acts').length<=1&&paper.querySelectorAll('.ck3-acts a,.ck3-acts button').length<=1,'at most one button');
 assert.doesNotMatch(doc.querySelector('.ck3-col').textContent,/Unassessed|Personal intent|Source support|snapshot|Intent coverage|Source-version/);
 assert.equal(doc.querySelector('[data-ck="decisions"]'),null,'no Reload decisions while all is well');
});

test('Check identifies unsaved version three words in another tab without changing the saved draft',async()=>{
 const key='ar-v3-write:root1:1',kept=JSON.stringify({v:2,edits:[['p1','Newer words.','First, with "Exact words." in it.']],added:[]});
 const {w,doc,calls}=await page({hash:'#/check/s1?piece=o1',answers:base(),storage:{[key]:kept}});await ready(doc);
 assert.match(doc.querySelector('[data-ck-note]').textContent,/unsaved words in Write on this device\. A check covers the saved words only/);
 assert.match(doc.querySelector('[data-ck-text]').textContent,/First, with "Exact words."/);
 assert.ok(!calls.some(c=>c.method==='POST'&&/study-draft\/save/.test(c.path)));
 w.localStorage.removeItem(key);w.dispatchEvent(new w.StorageEvent('storage',{key}));
 assert.equal(doc.querySelector('[data-ck-note]'),null);
});

test('pressing Check it now posts the revision he read with an operation id, then shows the finding on its own paper and brings its words into view',async()=>{
 const answers=base({'/api/study-draft/check':(u,body)=>body?receipt():null});
 const {w,doc,calls}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 doc.querySelector('[data-ck="run"]').click();
 await until(()=>doc.querySelector('[data-find]'));
 const post=calls.find(c=>c.method==='POST'&&c.path==='/api/study-draft/check');
 assert.deepEqual(plain(post.body.expected),EXPECTED,'the expected revision is the one study-draft.read gave');
 assert.match(post.body.operationId,/^[0-9a-f-]{36}$/);assert.equal(post.body.bindingId,'root1');assert.equal(post.body.parentStudyId,'s1');
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'Checked: 1 to look at');
 const main=doc.querySelector('[data-ck-main]');
 assert.ok(!main.classList.contains('ck3-now'),'a finished check no longer waits for him');
 assert.match(main.querySelector('.ck3-hd .ck3-quiet').textContent,/^Checked at \d\d:\d\d$/);
 assert.equal(doc.querySelector('[data-ck="run"]').textContent,'Check it again');
 assert.match(doc.querySelector('.ck3-res').textContent,/Some quoted words are not in your source: 1 of 2 found/,'a pass and a finding together');
 const find=doc.querySelector('[data-find]');
 assert.ok(find.classList.contains('ck3-item'),'a finding is a paper like any other');
 assert.equal(find.querySelector('h3').textContent,'A quote is not in your source');assert.equal(find.querySelector('.ck3-words').textContent,'Altered words.');assert.match(find.textContent,/were not found in your source, word for word/);
 assert.deepEqual([...find.querySelectorAll('.ck3-acts button')].map(b=>b.textContent),['Show it on the page','Keep mine']);
 assert.doesNotMatch(doc.querySelector('.ck3-col').textContent,/Not built yet/,'no box for what is not built');
 assert.equal(doc.querySelector('[data-ck-p="p2"]').dataset.flag,'true','the paragraph the check pointed at is flagged in the margin');
 assert.ok(!find.classList.contains('ck3-now'));
 doc.querySelector('[data-ck="go"]').click();
 const p2=doc.querySelector('[data-ck-p="p2"]');
 assert.equal(p2.dataset.hit,'true');assert.equal(p2.querySelector('mark').textContent,'Altered words.');assert.equal(doc.activeElement,p2,'focus follows to the words');
 assert.equal(doc.querySelector('[data-ck-p="p1"]').dataset.hit,undefined);
 assert.ok(doc.querySelector('[data-find]').classList.contains('ck3-now'),'the finding he is on has the accent edge');
 assert.equal(doc.querySelector('[data-ck="go"]').getAttribute('aria-pressed'),'true');
 assert.equal(doc.querySelector('.wr-bar [data-ck-bar]').textContent,'Saved','the bar keeps the saved status; the state is the column\'s heading');
});

test('an outdated check, a held check with its reason, and a refusal are each said plainly',async()=>{
 const old=receipt({proof:{expected:{...EXPECTED,workflow:{draft:'older',edits:'e1'}}}});
 let pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,old]})});await ready(pg.doc);
 assert.equal(pg.doc.querySelector('[data-ck-state]').textContent,'The last check is out of date');
 assert.ok(pg.doc.querySelector('[data-ck-main]').classList.contains('ck3-now'),'it waits for him again');
 assert.equal(pg.doc.querySelector('[data-ck-main] .ck3-hd .ck3-quiet').textContent,'Checked before your words or sources changed');
 assert.equal(pg.doc.querySelector('[data-ck="run"]').textContent,'Check it again');
 assert.ok(pg.doc.querySelector('[data-find][data-old="true"]'),'an old finding is still listed, marked as from the older check');
 assert.equal(pg.doc.querySelector('[data-ck="go"]'),null,'but never pointed at the new words');
 assert.equal(pg.doc.querySelector('[data-ck="reload"]').textContent,'Read the saved words again');
 const held=receipt({status:'held',issues:[],quote:{status:'held',reason:'No captured SRC available.'},split:{status:'held',reason:'No captured SRC available.'}});
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,held]})});await ready(pg.doc);
 assert.equal(pg.doc.querySelector('[data-ck-state]').textContent,'Could not check yet');assert.equal(pg.doc.querySelector('[data-ck-main] .ck3-says').textContent,'There is no source to compare the quotes with yet.');
 assert.match(pg.doc.querySelector('[data-ck-main] .ck3-hd .ck3-quiet').textContent,/^Tried at \d\d:\d\d$/,'a check that could not compare is not called checked');
 assert.equal(pg.doc.querySelector('.ck3-res'),null,'the reason is said once');
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':(u,body)=>body?[500,{error:'The check could not start.'}]:null})});await ready(pg.doc);
 pg.doc.querySelector('[data-ck="run"]').click();await until(()=>pg.doc.querySelector('[data-ck-run] [role="alert"]'));
 assert.match(pg.doc.querySelector('[data-ck-run] [role="alert"]').textContent,/The app could not answer\. Nothing was changed/);assert.equal(pg.doc.querySelector('[data-ck="run"]').disabled,false,'he can try again');
});

test('an outdated check still lists its findings as older, the details stay closed and plain, and a stand-in decision is called invented',async()=>{
 const old=receipt({proof:{expected:{...EXPECTED,workflow:{draft:'older',edits:'e1'}},draftHash:'a'.repeat(64),sources:[{role:'src',id:'s-1',hash:'b'.repeat(64)}]},quote:{status:'failed',output:'NOT FOUND: "Altered words."\n1 paragraphs with no quotation marks left unchecked\n'}});
 let pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,old]})});await ready(pg.doc);
 const find=pg.doc.querySelector('[data-find][data-old="true"]');
 assert.equal(find.querySelector('.ck3-hd .ck3-quiet').textContent,'From the check before your words changed');assert.equal(find.querySelector('h3').textContent,'A quote is not in your source');assert.match(find.textContent,/Altered words\./);
 assert.match(find.textContent,/Check it again to find this on the page as it is now\./);
 assert.equal(pg.doc.querySelector('[data-flag]'),null);
 const proof=pg.doc.querySelector('[data-ck-proof]');assert.equal(proof.open,false,'the fold stays closed');
 assert.equal(proof.querySelector('summary').textContent,'Details of this check');
 assert.match(proof.textContent,new RegExp('Fingerprint of the checked words: a{64}'));assert.match(proof.textContent,new RegExp('src s-1, fingerprint b{64}'));
 assert.match(proof.textContent,/What the quote check wrote/);assert.match(proof.textContent,/1 paragraphs with no quotation marks left unchecked/);assert.match(proof.textContent,/What the split check wrote/);
 assert.match(proof.textContent,/It does not judge meaning and it approves nothing/);
 const packet={fingerprint:'f1',piece:{wordOwner:{kind:'native',bindingId:'root1'},words:{hash:'d1'}}};
 const report=role=>({status:'partial',findings:[{id:'f-1',code:'protected-paragraph-unassessed',assessment:'unassessed',message:'Protected wording was recorded.',evidence:{record:{text:'Invented words.',reason:'An invented reason.',...(role?{decisionRole:role}:{})}},navigation:{}}]});
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/current-work/read':[200,packet]}),cover:()=>report('stand-in')});await ready(pg.doc);
 await until(()=>pg.doc.querySelector('[data-finding]'));
 const kept=pg.doc.querySelector('[data-finding]');
 assert.equal(kept.querySelector('h3').textContent,'Words you kept exact');assert.equal(kept.querySelector('.ck3-words').textContent,'Invented words.');assert.match(kept.textContent,/Your reason: An invented reason\./);
 assert.equal(pg.doc.querySelector('[data-ck-standin]').textContent,'An invented decision, for testing','a stand-in is called what it is');
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/current-work/read':[200,packet]}),cover:()=>report(null)});await ready(pg.doc);
 await until(()=>pg.doc.querySelector('[data-finding]'));
 assert.equal(pg.doc.querySelector('[data-ck-standin]'),null,'a real decision is not marked');
});

test('decisions that cannot be read, or that changed while read, say so on one paper with Read them again',async()=>{
 let pg=await page({hash:'#/check/s1?piece=o1',answers:base()});await ready(pg.doc);
 await until(()=>pg.doc.querySelector('[data-ck-dec] [role="alert"]'));
 let paper=pg.doc.querySelector('[data-ck-dec] .ck3-item');
 assert.equal(paper.querySelector('h3').textContent,'Your direction and decisions could not be read');assert.equal(paper.querySelector('.ck3-hd .ck3-quiet').textContent,'Nothing was compared with them');
 assert.deepEqual([...paper.querySelectorAll('.ck3-acts button')].map(b=>b.textContent),['Read them again']);
 const packet={fingerprint:'f1',piece:{wordOwner:{kind:'native',bindingId:'root1'},words:{hash:'d1'}}};let reads=0;
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/current-work/read':()=>{reads++;return [200,packet];}}),cover:()=>({status:'stale',findings:[{id:'x:1',code:'current-context-unavailable',message:'The owners changed during the current-work read.'}]})});await ready(pg.doc);
 await until(()=>pg.doc.querySelector('[data-ck-dec] .ck3-item'));
 paper=pg.doc.querySelector('[data-ck-dec] .ck3-item');
 assert.equal(paper.querySelector('h3').textContent,'Your words or decisions changed while they were read');assert.doesNotMatch(paper.textContent,/current-work|owners/);
 const before=reads;paper.querySelector('[data-ck="decisions"]').click();
 await until(()=>reads>before);
});

test('claims he should look at each have their own paper; the rest are counted in one; people are listed with their answers',async()=>{
 const desk={claims:[
   {id:'c1',kind:'claim',text:'The gate is two hundred years old.',status:'doubtful',doubt:{reason:'The note says one hundred.'},source:{type:'library',title:'Gate notes',quote:'one hundred years'}},
   {id:'c2',kind:'quote',text:'It was always green.',status:'unsourced',source:null},
   {id:'c3',kind:'quote',text:'She painted it herself.',status:'sourced',fidelity:'differs from source',source:{type:'recording',title:'Morning talk',atMs:65000,quote:'She painted it'}},
   {id:'c4',kind:'claim',text:'The gate faces east.',status:'sourced',source:{type:'photo',title:'Gate at dawn'}}],
  people:[{id:'x1',name:'Invented <Person>',appears:['Named'],consent:{state:'asked'}},{id:'x2',name:'Second Person',appears:[],consent:{state:'no'}}],
  summary:{claims:4,sourced:2,unsourced:1,doubtful:1,quotesDiffering:1},release:{blockers:[{personId:'x2',reason:'said no'}]}};
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/consent/desk':desk})});await ready(doc);
 await until(()=>doc.querySelector('[data-ck-people]'));
 const t=doc.querySelector('[data-ck-truth]');
 assert.deepEqual([...t.querySelectorAll('.ck3-item')].map(x=>x.querySelector('h3').textContent),['A doubtful claim','A quote with no source','A quote that differs from its source','Claims and quotes','People in this piece']);
 const [doubt,none,differs,rest,people]=t.querySelectorAll('.ck3-item');
 assert.equal(doubt.querySelector('.ck3-hd .ck3-quiet').textContent,'The note says one hundred.');assert.ok(doubt.querySelector('.ck3-hd .ck3-quiet').classList.contains('ck3-need'));
 assert.equal(doubt.querySelector('.ck3-words').textContent,'The gate is two hundred years old.');assert.match(doubt.querySelector('.ck3-says').textContent,/^Library: Gate notes, “one hundred years”$/);
 assert.equal(none.querySelector('.ck3-hd .ck3-quiet').textContent,'Not linked to a recording, passage or photograph yet');
 assert.match(differs.querySelector('.ck3-says').textContent,/^Recording Morning talk at 1:05: “She painted it”$/);
 assert.equal(rest.querySelector('.ck3-hd .ck3-quiet').textContent,'4 recorded, 1 with a source and nothing to look at');
 assert.equal(rest.querySelector('details').open,false);assert.equal(rest.querySelector('details summary').textContent,'The one with a source');assert.match(rest.querySelector('details').textContent,/The gate faces east\.Photo: Gate at dawn/);
 assert.equal(people.querySelector('.ck3-hd .ck3-quiet').textContent,'2 people listed');
 const lines=[...people.querySelectorAll('.ck3-list li')];
 assert.equal(lines[0].querySelector('b').textContent,'Invented <Person>','a name is text');assert.match(lines[0].textContent,/Named/);assert.equal(lines[0].querySelector('p').textContent,'Asked, waiting');
 assert.equal(lines[1].querySelector('p').textContent,'No. said no');assert.ok(lines[1].querySelector('p').classList.contains('ck3-need'),'what holds the release is in the accent');
 assert.deepEqual([...people.querySelectorAll('.ck3-acts a')].map(a=>a.textContent),['Open their answers']);
 assert.equal(t.querySelector('select,input,[data-cd-answer]'),null,'read only: no answer is offered here');
 assert.equal(t.querySelector('[class*="pill"]'),null,'no pills');
});

test('a changed draft arriving from the stream is shown, and the saved check no longer covers it',async()=>{
 let words=['One.'],exp=EXPECTED;
 const answers=base({'/api/study-draft/read':()=>draft(words,exp),'/api/study-draft/check':[200,receipt({quote:{status:'checked-pass'},issues:[],status:'checked'})]});
 const {doc,sources}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'Checked');
 words=['One, and now two.'];exp={...EXPECTED,workflow:{draft:'d2',edits:'e1'}};
 for(const s of sources)s.emit('change',{kind:'study-draft.save',cursor:9,bootId:'b',scope:{kind:'draft',id:'root1'},operationId:'elsewhere'});
 await until(()=>doc.querySelector('.ck3-p')?.textContent==='One, and now two.');
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'The last check is out of date');
});

test('after a clean check Check leads on to his yes; once his yes is given, to saying where it went; never before',async()=>{
 const desk=release=>[200,{claims:[],people:[],summary:{claims:0},release}],clean=[200,receipt({quote:{status:'checked-pass'},issues:[],status:'checked'})];
 const on=async over=>{const {doc}=await page({hash:'#/check/s1?piece=o1',answers:base(over)});await ready(doc);await until(()=>doc.querySelector('[data-ck-people]'));return doc.querySelector('[data-ck-on]');};
 let box=await on({'/api/study-draft/check':clean,'/api/consent/desk':desk({blockers:[]})});
 assert.equal(box.hidden,false);assert.equal(box.querySelector('h3').textContent,'Next, your yes');assert.match(box.querySelector('a').getAttribute('href'),/^#\/subject\/s1\?form=out%3Ao1&step=yes$/);
 box=await on({'/api/study-draft/check':clean,'/api/consent/desk':desk({blockers:[],released:{at:'2026-01-01T00:00:00.000Z',current:true}})});
 assert.equal(box.querySelector('h3').textContent,'Next, put it out');assert.doesNotMatch(box.querySelector('a').getAttribute('href'),/step=/);
 box=await on({'/api/consent/desk':desk({blockers:[]})});assert.equal(box.hidden,true,'not checked yet');
});

test('someone quoted and not asked stands first, once, with their quotes; his yes waits; his answer is posted with what he read',async()=>{
 const voice={key:'a'.repeat(64),name:'',label:'Speaker 1',quotes:['Exact words.','And more.']},rest={claims:[],summary:{claims:0},release:{blockers:[]},revision:4,hash:'h4'};
 const asked={...rest,people:[{id:'x1',name:'Mrs Oda',appears:['quoted'],consent:{state:'not-asked'}}],quoted:{pending:[],settled:[{...voice,as:'person'}]}};
 const answers=base({'/api/study-draft/check':[200,receipt({quote:{status:'checked-pass'},issues:[],status:'checked'})],'/api/consent/desk':{...rest,people:[],quoted:{pending:[voice],settled:[]}},'/api/consent/voices/answer':asked});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',answers});await until(()=>doc.querySelector('[data-ck-asking]'));
 const box=doc.querySelector('[data-ck-asking]'),press=(act)=>doc.querySelector(`[data-ck="${act}"]`).click();
 assert.equal(doc.querySelector('.ck3-item'),box,'the first paper of the column');assert.equal(box.querySelector('.ck3-hd .ck3-quiet').textContent,'1 person quoted, not asked yet');
 assert.deepEqual([...box.querySelectorAll('.ck3-words')].map(x=>x.textContent),['“Exact words.”','“And more.”']);assert.deepEqual([...box.querySelectorAll('button')].map(b=>b.textContent),['Add them to ask','No need to ask','This is me']);
 assert.equal(doc.querySelector('[data-ck-on] a'),null);assert.equal(doc.querySelector('[data-ck-on] button').disabled,true);assert.equal(doc.querySelector('[data-ck-people]'),null,'not also said to be nobody');
 press('quoted-ask');press('quoted-save');assert.match(box.ownerDocument.querySelector('[data-ck-asking] [role=alert]').textContent,/Write their name first/);assert.ok(!calls.some(c=>c.path==='/api/consent/voices/answer'));
 const field=doc.querySelector('[data-ck-field]');field.value='Mrs Oda';field.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));press('quoted-save');await until(()=>!doc.querySelector('[data-ck-asking]'));
 const {operationId,...sent}=calls.find(c=>c.path==='/api/consent/voices/answer').body;assert.ok(operationId);
 assert.deepEqual(sent,{parentStudyId:'s1',pieceKey:'main',expectedRevision:4,expectedHash:'h4',voiceKey:voice.key,as:'person',name:'Mrs Oda'});
 assert.ok(doc.querySelector('[data-ck-on] a'));assert.match(doc.querySelector('[data-ck-people]').textContent,/Mrs Oda/);
 const helper=await page({hash:'#/check/s1?piece=o1',search:'?reviewActor=agent:claude-code',answers});await until(()=>helper.doc.querySelector('[data-ck-asking]'));assert.equal(helper.doc.querySelectorAll('[data-ck-asking] button').length,0,'an assistant only reads it');
});

test('a missing piece, another subject\'s piece and words kept elsewhere are said plainly; no Article leads to Write',async()=>{
 let pg=await page({hash:'#/check/s1?piece=nope',answers:base()});await ready(pg.doc);
 assert.match(pg.doc.querySelector('.ck3-none').textContent,/not one of this subject’s Articles/);
 pg=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study/outputs':{outputBindings:[{outputId:'o1',wordOwner:{kind:'magazine'}}]}})});await ready(pg.doc);
 assert.match(pg.doc.querySelector('.ck3-none').textContent,/not kept where Check can open them/);assert.ok(pg.doc.querySelector('.ck3-none a[href*="section=check"]'),'Open in Advanced');
 pg=await page({hash:'#/check/s1',answers:base({'/api/subject/standing':{...standing,forms:[]}})});await ready(pg.doc);
 assert.match(pg.doc.querySelector('.ck3-none').textContent,/no Article yet/);
 pg=await page({hash:'#/check/nobody?piece=o1',answers:base({'/api/subject/standing':[404,{error:'No such subject.'}]})});await ready(pg.doc);
 assert.ok(pg.doc.querySelector('.ck3-none a[href="#/desk"]'),'an unknown subject offers the Desk');assert.doesNotMatch(pg.doc.querySelector('.ck3-none').textContent,/Back to the subject/);
});

test('without Write\'s shared helpers, Check says so plainly and does not fail',async()=>{
 const html=read('public/v3/index.html'),dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:'http://local.test/v2/index.html#/check/s1?piece=o1',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;windows.push(w);w.__sources=[];
 w.fetch=async input=>{const u=new URL(String(input),w.location.href);return {ok:true,status:200,text:async()=>JSON.stringify(u.pathname==='/api/capabilities'?{commands:COMMANDS}:{})};};
 w.CSS={escape:v=>v};w.scrollTo=()=>{};w.EventSource=class{addEventListener(){}close(){}};
 for(const src of [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1])){if(/screens\/(check|read)\.js$/.test(src))continue;w.eval(fs.readFileSync(src.startsWith('/')?path.join(repo,'public',src):path.join(v3dir,src),'utf8'));}
 w.v2.shared.write=Object.freeze({});// the helpers are not there
 w.eval(read('public/v3/screens/check.js'));
 w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 await until(()=>w.document.querySelector('.ck3-none'));
 assert.match(w.document.querySelector('.ck3-none').textContent,/did not load/);assert.ok(w.document.querySelector('.ck3-none a[href*="section=check"]'),'it still opens in Advanced');
});

// ---------- the real server ----------
let worldPromise=null,closeWorld=null;
async function theWorld(){
 // Cache initialization itself: a timed-out caller must not start a second fixture and lose the first server.
 if(!worldPromise)worldPromise=(async()=>{
  const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8'));
  let s=null;
  closeWorld=async()=>{if(s?.listening){const closed=new Promise((resolve,reject)=>s.close(error=>error?reject(error):resolve()));s.closeAllConnections();await closed;}fs.rmSync(fixture.dir,{recursive:true,force:true});};
  try{
   s=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,packageView:{syntheticFixtures:true}});
   await new Promise(r=>s.listen(0,'127.0.0.1',r));
   const url='http://127.0.0.1:'+s.address().port;
   const filled=await fillDemo(url,{only:[CHECKED.slug,'the-first-cup']});
   return {base:url,filled};
  }catch(error){await closeWorld();throw error;}
 })();
 return worldPromise;
}
after(async()=>{if(worldPromise)await worldPromise.catch(()=>{});await closeWorld?.();});
const getJSON=async(b,p,actor='agent:claude-code')=>{const r=await fetch(b+p,{headers:{'X-AR-Actor':actor,'X-AR-Client':'http'}});return r.json();};
const postJSON=async(b,p,body,actor='agent:claude-code')=>{const r=await fetch(b+p,{method:'POST',headers:{'Content-Type':'application/json','X-AR-Actor':actor,'X-AR-Client':'http',Origin:b},body:JSON.stringify(body)});return {status:r.status,body:await r.json()};};
const subjectOf=async(b,slug)=>{const st=await getJSON(b,'/api/subject/standing?parentStudyId=demo-'+slug);return {id:'demo-'+slug,root:st.facts.bindingId,piece:st.forms.find(f=>f.kind==='article').id,title:st.title};};

test('the demo has one invented subject whose Article quotes its captured source once exactly and once altered',{timeout:240000},async()=>{
 const {base:b,filled}=await theWorld();
 assert.equal(filled.checkedSubject,'demo-'+CHECKED.slug);assert.deepEqual(filled.unreached,[]);
 const sub=await subjectOf(b,CHECKED.slug);
 const q=`?bindingId=${sub.root}&parentStudyId=${sub.id}`;
 const d=await getJSON(b,'/api/study-draft/read'+q);
 assert.ok(d.context.records.some(r=>r.role==='source'&&!r.missing),'a captured source');
 assert.equal(await getJSON(b,'/api/study-draft/check'+q),null,'no saved check yet');
 const run=await postJSON(b,'/api/study-draft/check',{bindingId:sub.root,parentStudyId:sub.id,expected:d.expected,operationId:crypto.randomUUID()});
 assert.equal(run.status,200);const c=run.body;
 assert.equal(c.status,'needs-review');assert.equal(c.issues.length,1,'one real finding');
 assert.match(c.issues[0].message,/Entirely invented source fixtures\. Nobody ever interviewed anyone\./);assert.equal(c.issues[0].locator.kind,'native-paragraph');
 assert.match(c.quote.output,/1 of 2 quoted passages found/,'and one real pass');
 assert.deepEqual(plain(c.proof.expected),plain(d.expected),'it covers the revision that was read');
 const again=await getJSON(b,'/api/study-draft/check'+q);assert.equal(again.checkId,c.checkId,'the saved check is read back');
 // a second fill changes nothing
 await fillDemo(b,{only:[CHECKED.slug]});
 assert.deepEqual(plain((await getJSON(b,'/api/study-draft/read'+q)).expected),plain(d.expected),'a second fill leaves the words alone');
});

test('a subject with no captured source is held, and says why',{timeout:120000},async()=>{
 const {base:b}=await theWorld(),sub=await subjectOf(b,'the-first-cup'),q=`?bindingId=${sub.root}&parentStudyId=${sub.id}`;
 const d=await getJSON(b,'/api/study-draft/read'+q);
 const run=await postJSON(b,'/api/study-draft/check',{bindingId:sub.root,parentStudyId:sub.id,expected:d.expected,operationId:crypto.randomUUID()});
 assert.equal(run.body.status,'held');assert.equal(run.body.quote.reason,'No captured SRC available.');
});

/** The real screen on the real server. */
async function live(b,sub,{search='',tab='check'}={}){
 const html=read('public/v3/index.html');
 const dom=new JSDOM(html.replace(/<script[^>]*><\/script>/g,''),{url:b+'/v3/index.html'+search+'#/'+tab+'/'+sub.id+'?piece='+sub.piece,runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window,calls=[];windows.push(w);w.__sources=[];
 w.fetch=async(input,options={})=>{const u=new URL(String(input),w.location.href),method=options.method||'GET',entry={path:u.pathname,method,body:options.body?JSON.parse(options.body):null,status:0};calls.push(entry);
  const r=await fetch(b+u.pathname+u.search,{method,headers:{...options.headers,...(method!=='GET'?{Origin:b}:{})},body:options.body});const text=await r.text();entry.status=r.status;return {ok:r.ok,status:r.status,text:async()=>text};};
 boot(w);w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
 await until(()=>w.document.querySelector('[data-ck-work]')||w.document.querySelector('.ck3-none'));
 return {w,doc:w.document,calls,sources:w.__sources};
}

test('real server: Check shows the words, runs the check, points at the altered quote, and reads the decisions in the piece',{timeout:240000},async()=>{
 const {base:b}=await theWorld(),sub=await subjectOf(b,CHECKED.slug);
 const {doc,calls}=await live(b,sub);
 assert.deepEqual([...doc.querySelectorAll('[data-ck-text] .ck3-p')].map(p=>p.textContent).length,3);
 assert.match(doc.querySelector('[data-ck-state]').textContent,/^(Checked: 1 to look at|Not checked yet)$/,'a check saved by the earlier test is current, or none yet');
 doc.querySelector('[data-ck="run"]').click();
 await until(()=>doc.querySelector('[data-find]')&&doc.querySelector('[data-ck-state]').textContent==='Checked: 1 to look at');
 const post=calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').at(-1);
 assert.equal(post.status,200);assert.ok(post.body.operationId&&post.body.expected.workflow.draft);
 assert.equal(doc.querySelectorAll('[data-find]').length,1);assert.match(doc.querySelector('.ck3-res').textContent,/Some quoted words are not in your source: 1 of 2 found/);
 doc.querySelector('[data-ck="go"]').click();
 assert.match(doc.querySelector('[data-hit="true"] mark').textContent,/^Entirely invented source fixtures/);
 // decisions in this piece, over current-work.read and the app's own coverage projection
 await until(()=>doc.querySelector('[data-finding]'),30000);
 assert.ok(calls.some(c=>c.path==='/api/current-work/read'&&c.status===200),'current-work.read');
 assert.deepEqual([...doc.querySelectorAll('[data-ck-dec] .ck3-item h3')].map(h=>h.textContent),['Your direction','Sentences that are not quotes'],'the real comparison, in his language');
 assert.equal(doc.querySelector('[data-finding^="source-support-unassessed"] .ck3-hd .ck3-quiet').textContent,'Not compared with the page yet');
 assert.doesNotMatch(doc.querySelector('.ck3-col').textContent,/Unassessed|Literal|snapshot|Source support|Personal intent/);
 // His source names no speaker, so the page says that it cannot tell who is quoted, and never that no one is.
 await until(()=>doc.querySelector('[data-ck-unknown]'));
 assert.match(doc.querySelector('[data-ck-unknown] h3').textContent,/^The app can’t tell who said /);assert.doesNotMatch(doc.querySelector('.ck3-col').textContent,/No one is listed/);
 assert.ok(calls.some(c=>c.path==='/api/consent/desk'&&c.status===200),'consent.desk is read');
 assert.equal(doc.querySelector('[data-ck-truth] [data-cd-answer],[data-ck-truth] select,[data-ck-truth] input'),null,'read only: no answer is offered');
 assert.ok(calls.every(c=>!(c.method==='POST'&&/study-draft\/save|study-ai\/(accept|reject|finish)/.test(c.path))),'only the check is ever written');
 assert.equal(calls.filter(c=>c.status>=400).map(c=>c.path+' '+c.status).join(),'','nothing was refused');
});

test('real server: a held check on a subject with no source says why; an assistant\'s page can read and check but never writes words',{timeout:240000},async()=>{
 const {base:b}=await theWorld(),sub=await subjectOf(b,'the-first-cup');
 const {doc,calls,w}=await live(b,sub,{search:'?reviewActor=agent:claude-code'});
 // "Opened as ..." is not shown on the page; it stays for assistants as the title of the bar's status
 assert.doesNotMatch(doc.querySelector('#v2-main').textContent,/Opened as/);
 assert.match(doc.querySelector('[data-ck-status]').getAttribute('title'),/^Opened as Claude\b.*\. Check only reads the saved words/);
 doc.querySelector('[data-ck="run"]').click();
 await until(()=>doc.querySelector('[data-ck-state]').textContent==='Could not check yet');
 assert.match(doc.querySelector('[data-ck-main]').textContent,/There is no source to compare the quotes with yet\./);
 assert.equal(doc.querySelector('[data-find]'),null);
 assert.ok(calls.every(c=>!(c.method==='POST'&&!/study-draft\/check|presence|current-work\/read/.test(c.path))),'an assistant\'s page writes only a check receipt');
 assert.equal(w.localStorage.length,0,'nothing is kept on the device');
});

test('real server: a save made elsewhere arrives from the stream and the saved check is outdated', {timeout:240000},async()=>{
 const {base:b}=await theWorld(),sub=await subjectOf(b,CHECKED.slug),q=`?bindingId=${sub.root}&parentStudyId=${sub.id}`;
 const {doc,sources}=await live(b,sub);
 doc.querySelector('[data-ck="run"]').click();await until(()=>doc.querySelector('[data-ck-state]').textContent==='Checked: 1 to look at');
 const d=await getJSON(b,'/api/study-draft/read'+q);
 const saved=await postJSON(b,'/api/study-draft/save',{bindingId:sub.root,parentStudyId:sub.id,operationId:crypto.randomUUID(),expected:d.expected,operations:[{kind:'insert',id:crypto.randomUUID(),beforeId:null,raw:'One more line.'}]},'human:adrian');
 assert.equal(saved.status,200,JSON.stringify(saved.body));
 for(const s of sources)s.emit('change',{kind:'study-draft.save',cursor:99999,bootId:'b',scope:{kind:'draft',id:sub.root},operationId:'elsewhere'});
 await until(()=>doc.querySelector('[data-ck-state]').textContent==='The last check is out of date');
 assert.match(doc.querySelector('[data-ck-text]').textContent,/One more line\./,'the new words are shown');
 assert.equal(doc.querySelector('[data-ck="go"]'),null,'the old finding is not pointed at the new words');
 assert.equal(doc.querySelector('[data-flag]'),null,'and no paragraph is flagged for it');
});

test('Check follows the system: sizes from the master file, weights 400 and 600, corners 6 and 8, no pills, no em dash, no fetch, nothing written but the check',async()=>{
 const css=read('public/v3/screens/check.css').replace(/\/\*[\s\S]*?\*\//g,''),js=read('public/v3/screens/check.js');
 for(const m of css.matchAll(/(?:^|[;{\s])(font-size|font)\s*:\s*([^;}]*)/g))assert.doesNotMatch(m[2].replace(/var\([^()]*(?:\([^()]*\)[^()]*)*\)/g,'').replace(/\/\s*[\d.]+/g,''),/\d(px|rem|em|pt)\b/,'type sizes come from the master file: '+m[0]);
 // the interface: 13 and 14 only; his words in Lora may be larger (the page, part headings, the title)
 for(const m of css.matchAll(/font:\s*\d+\s+var\(--([\w-]+)\)[^;}]*var\(--font-(ui|words)\)/g)){if(m[2]==='ui')assert.match(m[1],/^size-(ui|detail)$/,'the interface face at 13 or 14: '+m[0]);else assert.match(m[1],/^(size-(body|card-title|page-title)|v3-piece-title)$/,m[0]);}
 for(const m of css.matchAll(/font:\s*(\d+)/g))assert.ok(['400','600','700'].includes(m[1]),m[0]);
 for(const m of css.matchAll(/font:700[^;}]*/g))assert.match(m[0],/--font-words/,'700 only for his title and headings in Lora');
 for(const m of css.matchAll(/border-radius:\s*([^;}!]+)/g))assert.match(m[1].trim(),/^(var\(--r-(control|surface)\)|2px)$/,'corners 6 and 8 (2 on the mark in the text): '+m[0]);
 assert.doesNotMatch(css,/:hover\{[^}]*(?:padding|margin|width|height|font|border-width|transform)/,'nothing moves on hover');
 assert.doesNotMatch(css,/dashed/,'no dashed box');assert.doesNotMatch(css+js.replace(/\/\*[\s\S]*?\*\//,''),/pill/i,'no pills');
 assert.doesNotMatch(css,/--c3-(warn|good|bad)|--fg-danger|--good|--bad\b/,'no colour but the three tones and the accent');
 assert.doesNotMatch(css+js,/\u2014/,'no em dash');
 assert.doesNotMatch(js,/\bfetch\s*\(/,'a command is never fetched');
 assert.doesNotMatch(js,/SpeechRecognition|webkitSpeech|getUserMedia/,'no speech');
 assert.doesNotMatch(css,/#[0-9a-fA-F]{3,8}\b|rgba?\(/,'only the app\'s colour tokens');
 assert.doesNotMatch(js,/study-draft\.save|study-ai\.(accept|reject|finish)|localStorage\.(set|remove)Item|document-study/,'it writes no words and keeps no record');
 // the one change to his words is check-words.js's, and it is made by his press on one finding, never by looking
 const both=read('public/v3/screens/check-words.js');assert.deepEqual([...both.matchAll(/v2\.call\('([^']+)'/g)].map(m=>m[1]),['study-draft.quote-link.places','study-draft.save','study-draft.quote-link.post']);assert.equal(js.split('cw.use(').length,2);assert.match(js,/act==='use'\)void use\(/);assert.doesNotMatch(both,/\u2014|\bfetch\s*\(|localStorage/);
 assert.doesNotMatch(js,/notBuilt|Not built yet/,'no "Not built yet" box: a real button to where it can be done, or nothing');
 // every rule, including each one inside an @media or @layer block
 const selectors=[];
 for(const m of css.matchAll(/([^{}@;]+)\{[^{}]*\}/g)){const sel=m[1].trim();if(sel)selectors.push(...sel.split(',').map(x=>x.trim()));}
 assert.ok(selectors.length>60,'the sheet was read: '+selectors.length);
 for(const sel of selectors)assert.match(sel,/^\.ck3[\s\[:.]|^\.v2-page\.ck3\b/,'every rule starts with .ck3: '+sel);
 assert.ok(selectors.includes('.ck3 .ck3-sheet'),'rules outside @media are read');
 assert.match(css,/\.ck3 \.ck3-work\{display:grid;grid-template-columns:minmax\(0,1fr\) 352px/,'the findings column keeps its place beside the page');
 assert.match(css,/@media \(max-width:850px\)\{[^@]*\.ck3 \.ck3-col\{order:-1/,'and stands above it on a phone');
 assert.match(css,/\.ck3 \.ck3-p,[^{]*\{[^}]*var\(--font-words\)/,'the page is in Lora');
 assert.match(css,/\.ck3 \.ck3-item\.ck3-now\{border-color:var\(--edge-accent\)\}/);
 assert.match(js,/import\('\/lib\/decision-coverage\.js'\)/,'decisions use the app\'s own coverage projection');
 // version three's own two files answer the route; version two's are not loaded here and are untouched
 const html=read('public/v3/index.html');
 assert.match(html,/<script src="screens\/check\.js"><\/script>/);assert.match(html,/<link rel="stylesheet" href="screens\/check\.css">/);
 assert.doesNotMatch(html,/\/v2\/screens\/check\.(js|css)/,'two files never claim one route');
 const {w}=await page();assert.equal(w.v2.screens().filter(x=>x.route==='check/:id').length,1);
 assert.match(read('public/v2/screens/check.js'),/Check saved draft/,'version two keeps its own Check');
});

// ---- small corrections after the last review ----
test('a refused consent.desk read says it could not be read, not that only Adrian can decide; People adds no sentence the existing Check lacks',async()=>{
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/consent/desk':[403,{error:'Only a person can do this.'}]})});await ready(doc);
 await until(()=>doc.querySelector('[data-ck-truth] [role="alert"]'));
 const said=doc.querySelector('[data-ck-truth] [role="alert"]').textContent;
 assert.match(said,/could not be read/);assert.doesNotMatch(said,/Only Adrian|decide|human|person can/i);
 assert.equal(doc.querySelector('[data-ck="truth"]').textContent,'Read them again');
 const ok=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/consent/desk':{claims:[],people:[{id:'x1',name:'Invented Person',appears:['One'],consent:{state:'not asked'}}],summary:{claims:0},release:{blockers:[]}}})});await ready(ok.doc);
 await until(()=>/Invented Person/.test(ok.doc.querySelector('[data-ck-truth]').textContent));
 assert.doesNotMatch(ok.doc.querySelector('[data-ck-truth]').textContent,/to give/);
 assert.equal(ok.doc.querySelector('[data-ck-truth] [data-ck-claims]'),null,'with no claims recorded, nothing is said about claims');
});

// ---- capture sources: the held state offers the list and the one button (piece B) ----
const HELD=receipt({status:'held',issues:[],quote:{status:'held',reason:'No captured SRC available.'},split:{status:'held',reason:'No captured SRC available.'}});
const PASSED=receipt({status:'checked',issues:[],quote:{status:'checked',output:'1 of 1 quoted passages found in the transcript.\n'},split:{status:'checked'}});
const LIST='/api/study-draft/capture-sources/list',CAPTURE='/api/study-draft/capture-sources';
const src=(extra={})=>({id:'src-1',title:'Interview transcript',kind:'transcript',hash:'a'.repeat(64),eligible:true,confirmedByYou:true,reviewed:true,captured:false,...extra});
const listOf=(sources,extra={})=>({bindingId:'root1',parentStudyId:'s1',canCapture:true,sourcesHash:null,hasQuoteSource:false,sources,...extra});

test('a check held for want of a source lists what Check can read, and one button captures exactly those; Check then runs again by itself', async()=>{
 let captured=false;
 const answers=base({'/api/study-draft/check':(u,body)=>body?PASSED:HELD,[LIST]:()=>listOf([src(),src({id:'src-2',title:'Studio note',kind:'markdown',eligible:false,confirmedByYou:false,reason:'Not confirmed by you yet. Confirm this material yourself before using it for Check.'})]),[CAPTURE]:()=>{captured=true;return {captured:[{sourceId:'src-1'}],sourcesHash:'f'.repeat(64)};}});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await until(()=>doc.querySelector('[data-ck-run] [data-cs-block] [data-cs=capture]'));
 assert.match(doc.querySelector('[data-ck-main] .ck3-says').textContent,/There is no source to compare the quotes with yet/);
 const items=[...doc.querySelectorAll('[data-cs-block] li')];
 assert.equal(items.length,2);
 assert.match(items[0].textContent,/Interview transcript/);assert.match(items[0].textContent,/Transcript/);assert.match(items[0].textContent,/Confirmed by you/);
 assert.match(items[1].textContent,/Studio note/);assert.match(items[1].textContent,/Not confirmed by you yet/,'what is not eligible says why, in the list\'s own words');
 assert.equal(doc.querySelectorAll('[data-cs=capture]').length,1,'one button');assert.equal(doc.querySelector('[data-cs=capture]').textContent,'Use it for Check');
 assert.ok(!doc.querySelector('[data-cs=capture]').classList.contains('ck3-pri')&&!doc.querySelector('[data-cs=capture]').classList.contains('pri'),'it is a plain button: the paper\'s own Check it again stays its one main button');
 assert.equal(doc.querySelectorAll('[data-ck-run] button.ck3-pri').length,1,'one primary in the card');
 assert.equal(doc.querySelector('[data-cs-block] .subj-cs-h h3').textContent,'Sources');
 assert.ok(calls.some(c=>c.path===LIST&&/bindingId=root1/.test(c.search)&&/parentStudyId=s1/.test(c.search)),'the list is asked for this subject\'s draft');
 const before=calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').length;
 doc.querySelector('[data-cs=capture]').click();
 await until(()=>captured);
 const post=calls.find(c=>c.method==='POST'&&c.path===CAPTURE);
 assert.deepEqual(plain(post.body.sources),[{sourceId:'src-1',sourceHash:'a'.repeat(64)}],'exactly the eligible ones shown');
 assert.equal(post.body.expectedSourcesHash,null);assert.equal(post.body.bindingId,'root1');assert.equal(post.body.parentStudyId,'s1');assert.match(post.body.operationId,/^[0-9a-f-]{36}$/);
 await until(()=>doc.querySelector('[data-ck-state][data-kind="ok"]'));
 assert.equal(calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').length,before+1,'Check ran again by itself, with no press on Check it now');
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'Checked','the real result, not held');
 assert.equal(doc.querySelector('[data-cs-block]'),null,'the list leaves once Check has what it needs');
 assert.match(doc.getElementById('v2-messages').textContent,/Check can now read this/);
});

test('with nothing eligible the held Check gives the list\'s reasons and a way back to the subject, and no button', async()=>{
 const answers=base({'/api/study-draft/check':[200,HELD],[LIST]:listOf([src({eligible:false,confirmedByYou:false,reviewed:false,reason:'Not reviewed yet. Review it before using it for Check.'}),src({id:'src-2',title:'Studio note',kind:'markdown',eligible:false,captured:true,reason:'Already used for Check.'})])});
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await until(()=>doc.querySelector('[data-cs-block] li'));
 assert.equal(doc.querySelector('[data-cs=capture]'),null);
 assert.match(doc.querySelector('[data-cs-block]').textContent,/Not reviewed yet\. Review it before using it for Check\./);assert.match(doc.querySelector('[data-cs-block]').textContent,/Used for Check/);assert.doesNotMatch(doc.querySelector('[data-cs-block]').textContent,/Already used/);
 assert.equal(doc.querySelector('[data-cs-block] a').getAttribute('href'),'#/subject/s1');assert.equal(doc.querySelector('[data-cs-block] a').textContent,'Back to the subject');
 const none=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,HELD],[LIST]:listOf([])})});await ready(none.doc);
 await until(()=>none.doc.querySelector('[data-cs-block]'));
 assert.match(none.doc.querySelector('[data-cs-block]').textContent,/Nothing is attached to this subject yet/);assert.equal(none.doc.querySelector('[data-cs=capture]'),null);
});

test('a damaged record shows the list\'s sentence and no button', async()=>{
 const sentence='The record of the sources added for Check is damaged, so nothing can be added until it is restored.';
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,HELD],[LIST]:listOf([],{canCapture:false,damaged:true,reason:sentence})})});await ready(doc);
 await until(()=>doc.querySelector('[data-cs-sentence]'));
 assert.equal(doc.querySelector('[data-cs-sentence]').textContent.trim(),sentence);assert.equal(doc.querySelector('[data-cs=capture]'),null);
});

test('only held-for-want-of-a-source checks offer it: no list is read for a check with no receipt, a finished one or a check held for another reason', async()=>{
 for(const rec of [null,PASSED,receipt({status:'held',issues:[],quote:{status:'held',reason:'Some quotations use marks this check cannot read.'},split:{status:'checked'},proof:{expected:EXPECTED,draftHash:'d1',sources:[{role:'source',id:'x'}]}})]){
  const {doc,calls}=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,rec],[LIST]:listOf([src()])})});await ready(doc);await settle(150);
  assert.equal(doc.querySelector('[data-cs-block]'),null);assert.ok(!calls.some(c=>c.path===LIST),'the list is read only when it is shown');
 }
});

test('on an assistant\'s page the list and button are there, and pressing shows the refusal; nothing is hidden or faked', async()=>{
 const answers=base({'/api/study-draft/check':[200,HELD],[LIST]:listOf([src()]),[CAPTURE]:[403,{error:'Only a human can decide this.'}]});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',search:'?reviewActor=agent:codex',answers});await ready(doc);
 await until(()=>doc.querySelector('[data-cs=capture]'));
 doc.querySelector('[data-cs=capture]').click();
 await until(()=>/Only Adrian can decide this/.test(doc.getElementById('v2-messages').textContent));
 assert.match(doc.getElementById('v2-messages').textContent,/Codex can propose it, not do it/);
 assert.ok(doc.querySelector('[data-cs=capture]'),'the button is still there');assert.equal(doc.querySelector('[data-cs-done]'),null,'it does not say Check can read anything');
 assert.equal(calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').length,0,'a refused capture does not run Check');
});

test('a stale capture is said once and the list is read again', async()=>{
 let n=0;const answers=base({'/api/study-draft/check':[200,HELD],[LIST]:()=>{n++;return listOf([src()]);},[CAPTURE]:[409,{error:'stale'}]});
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await until(()=>doc.querySelector('[data-cs=capture]'));
 doc.querySelector('[data-cs=capture]').click();
 await until(()=>/changed since it was opened here/.test(doc.getElementById('v2-messages').textContent));
 await until(()=>n>=2&&doc.querySelector('[data-cs=capture]'));
 assert.equal(doc.getElementById('v2-messages').textContent.match(/changed since it was opened here/g).length,1,'said once');
});


// ---- capture sources: Stop using a source, from Check's details and from its held state (stage 7) ----
const STOP='/api/study-draft/capture-sources/stop',HASH='c'.repeat(64);
const used=(extra={})=>src({eligible:false,captured:true,capturedCurrent:true,capturedHash:HASH,reason:'Already used for Check.',...extra});
const stoppedRow=()=>src({eligible:false,captured:false,stopped:true,stoppedAt:'2026-11-12T10:00:00.000Z',reason:'You stopped using this for Check.'});
const STALE=receipt({status:'stale',staleReason:'The source changed.',issues:[]});
const openDetails=async doc=>{const d=await until(()=>doc.querySelector('details[data-ck-proof]'));d.open=true;d.dispatchEvent(new doc.defaultView.Event('toggle'));return d;};

test('Check\'s details carry the Sources block without the capture button, so Stop is reachable when Check is not held; nothing is read until the details are opened', async()=>{
 const answers=base({'/api/study-draft/check':[200,PASSED],[LIST]:listOf([used(),src({id:'src-2',title:'Studio note',kind:'markdown'})],{sourcesHash:'e'.repeat(64),hasQuoteSource:true})});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);await settle(100);
 assert.equal(doc.querySelector('[data-cs-block]'),null);assert.ok(!calls.some(c=>c.path===LIST),'the list is read only once the details are opened');
 assert.equal(doc.querySelector('details[data-ck-proof] summary').textContent,'Details of this check');
 await openDetails(doc);
 await until(()=>doc.querySelector('details[data-ck-proof] [data-cs-block] [data-cs=stop]'));
 assert.equal(doc.querySelectorAll('[data-cs-block]').length,1);assert.equal(doc.querySelector('[data-cs=capture]'),null,'no capture button inside the details, even with an eligible source');
 const stop=doc.querySelector('[data-cs=stop]');assert.equal(stop.textContent.trim(),'Stop using for Check');assert.ok(stop.classList.contains('v2-ghost'));
 assert.equal(doc.querySelectorAll('[data-cs=stop]').length,1);assert.match(doc.querySelector('[data-cs-block]').textContent,/Used for Check/);
 assert.ok(doc.querySelector('details[data-ck-proof]').open,'the details stay open through repaints');
 assert.equal(doc.querySelector('[data-ck-main] > .subj-cs-block'),null,'one block only, and not in the main area');
});

test('stopping the only source from the details: the press sends what the list read, Check does not run by itself, and Check shows the held state with the block and Use for Check again', async()=>{
 let stopped=false;
 const answers=base({'/api/study-draft/check':(u,body)=>body?PASSED:stopped?STALE:PASSED,[LIST]:()=>listOf([stopped?stoppedRow():used()],{sourcesHash:stopped?'f'.repeat(64):'e'.repeat(64),hasQuoteSource:!stopped}),[STOP]:()=>{stopped=true;return {stopped:[{sourceId:'src-1',copiedHash:HASH}],sourcesHash:'f'.repeat(64)};}});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await openDetails(doc);
 const stop=await until(()=>doc.querySelector('[data-cs=stop]'));stop.focus();stop.click();
 await until(()=>stopped);
 const post=calls.find(c=>c.method==='POST'&&c.path===STOP);
 assert.deepEqual(plain({...post.body,operationId:'x'}),{bindingId:'root1',parentStudyId:'s1',expectedSourcesHash:'e'.repeat(64),sourceId:'src-1',copiedHash:HASH,operationId:'x'});assert.match(post.body.operationId,/^[0-9a-f-]{36}$/);
 await until(()=>/Check no longer reads this\./.test(doc.getElementById('v2-messages').textContent));
 await until(()=>/There is no source to check against yet/.test(doc.querySelector('[data-ck-main]')?.textContent||''));
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'Could not check yet');assert.doesNotMatch(doc.querySelector('[data-ck-main] .ck3-hd').textContent+doc.querySelector('[data-ck-main] .ck3-says').textContent,/Outdated|out of date|changed/i);
 assert.equal(doc.querySelector('[data-ck-state]').dataset.kind,'held');assert.equal(doc.querySelector('[data-ck-main] .ck3-hd .ck3-quiet').textContent,'No source to check against');
 const again=await until(()=>doc.querySelector('[data-ck-run] [data-cs-block] [data-cs=again]'));
 assert.equal(again.textContent.trim(),'Use for Check again');assert.match(doc.querySelector('[data-cs-src]').textContent,/Not used for Check\. You stopped it\./);
 assert.equal(doc.querySelector('details[data-ck-proof] [data-cs-block]'),null,'the block is not drawn twice');
 assert.equal(doc.activeElement,again,'focus is not lost');
 assert.equal(calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').length,0,'a stop does not run Check');
 assert.equal(doc.querySelector('[data-cs=capture]'),null,'the stopped source is not in the bulk press');
});

test('a stop that leaves a source for quotes leaves Check out of date, not held', async()=>{
 let stopped=false;
 const answers=base({'/api/study-draft/check':(u,body)=>body?PASSED:stopped?STALE:PASSED,[LIST]:()=>listOf([stopped?stoppedRow():used(),used({id:'src-2',title:'Studio note',kind:'markdown',capturedHash:'d'.repeat(64)})],{sourcesHash:'e'.repeat(64),hasQuoteSource:true}),[STOP]:()=>{stopped=true;return {sourcesHash:'f'.repeat(64)};}});
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await openDetails(doc);
 const stop=await until(()=>doc.querySelector('[data-cs=stop]'));stop.click();
 await until(()=>stopped);await until(()=>doc.querySelector('[data-ck-state]')?.textContent==='The last check is out of date');
 assert.doesNotMatch(doc.querySelector('[data-ck-main]').textContent,/no source to check against/i);
 await until(()=>doc.querySelector('details[data-ck-proof] [data-cs=again]'));assert.equal(doc.querySelectorAll('[data-cs=stop]').length,1,'the other source can still be stopped');
});

test('a check left out of date by a stop made elsewhere opens held when no source is left, and says out of date when one is', async()=>{
 const none=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,STALE],[LIST]:listOf([stoppedRow()],{sourcesHash:'f'.repeat(64),hasQuoteSource:false})})});await ready(none.doc);
 await until(()=>/There is no source to check against yet/.test(none.doc.querySelector('[data-ck-main]')?.textContent||''));
 assert.ok(none.doc.querySelector('[data-ck-run] [data-cs=again]'));assert.equal(none.doc.querySelector('[data-ck=reload]'),null);
 const some=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,STALE],[LIST]:listOf([used()],{sourcesHash:'e'.repeat(64),hasQuoteSource:true})})});await ready(some.doc);await settle(150);
 assert.equal(some.doc.querySelector('[data-ck-state]').textContent,'The last check is out of date');
 const damaged=await page({hash:'#/check/s1?piece=o1',answers:base({'/api/study-draft/check':[200,STALE],[LIST]:listOf([],{canCapture:false,damaged:true,reason:'The record is damaged.',hasQuoteSource:false})})});await ready(damaged.doc);await settle(150);
 assert.equal(damaged.doc.querySelector('[data-ck-state]').textContent,'The last check is out of date','a damaged record is not "no source"');
});

test('on an assistant\'s page Stop is shown; pressing it shows the server\'s refusal once, the list is not read again and Check does not move', async()=>{
 let lists=0;
 const answers=base({'/api/study-draft/check':[200,PASSED],[LIST]:()=>{lists++;return listOf([used()],{sourcesHash:'e'.repeat(64),hasQuoteSource:true});},[STOP]:[403,{error:'refused'}]});
 const {doc,calls}=await page({hash:'#/check/s1?piece=o1',search:'?reviewActor=agent:codex',answers});await ready(doc);
 await openDetails(doc);
 const stop=await until(()=>doc.querySelector('[data-cs=stop]'));stop.focus();stop.click();
 await until(()=>/Only Adrian can decide this/.test(doc.getElementById('v2-messages').textContent));
 assert.match(doc.getElementById('v2-messages').textContent,/Codex can propose it, not do it/);assert.equal(doc.getElementById('v2-messages').textContent.match(/Only Adrian can decide this/g).length,1);
 await settle(150);assert.equal(lists,1,'the list is read once');assert.ok(doc.querySelector('[data-cs=stop]'),'the control stays');
 assert.equal(doc.querySelector('[data-ck-state]').textContent,'Checked');assert.equal(calls.filter(c=>c.method==='POST'&&c.path==='/api/study-draft/check').length,0);
 assert.equal(doc.activeElement.dataset.cs,'stop','focus stays on the control');
});

test('Use for Check again then Stop: "Check can now read this" is gone from Check after the stop', async()=>{
 let phase='stopped';
 const answers=base({'/api/study-draft/check':(u,body)=>body?PASSED:phase==='used'?PASSED:STALE,[LIST]:()=>listOf([phase==='used'?used():stoppedRow()],{sourcesHash:'e'.repeat(64),hasQuoteSource:phase==='used'}),[STOP]:()=>{phase='stopped';return {stopped:[{sourceId:'src-1',copiedHash:HASH}],sourcesHash:'f'.repeat(64)};},'/api/study-draft/capture-sources':()=>{phase='used';return {captured:[{sourceId:'src-1'}],sourcesHash:'e'.repeat(64)};}});
 const {doc}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 const again=await until(()=>doc.querySelector('[data-ck-run] [data-cs=again]'));again.click();
 await until(()=>phase==='used');await settle(100);await openDetails(doc);
 await until(()=>doc.querySelector('details[data-ck-proof] [data-cs-done]'));
 const stop=await until(()=>doc.querySelector('[data-cs=stop]'));stop.click();
 await until(()=>doc.querySelector('[data-cs=again]')&&/Could not check yet/.test(doc.querySelector('[data-ck-state]')?.textContent||''));await settle(150);
 assert.equal(doc.querySelector('[data-cs-done]'),null,'nothing says Check can read this after a stop');
});

test('another tab\'s stop reaches Check\'s list through the change stream', async()=>{
 let stopped=false;
 const answers=base({'/api/study-draft/check':[200,STALE],[LIST]:()=>listOf([stopped?stoppedRow():used()],{sourcesHash:'e'.repeat(64),hasQuoteSource:!stopped})});
 const {doc,sources}=await page({hash:'#/check/s1?piece=o1',answers});await ready(doc);
 await openDetails(doc);await until(()=>doc.querySelector('[data-cs=stop]'));
 stopped=true;for(const s of sources)s.emit('change',{kind:'study-draft.capture-sources.stop',cursor:5,bootId:'b',scope:{kind:'draft',id:'root1'}});
 await until(()=>doc.querySelector('[data-cs=again]'));
 assert.match(doc.querySelector('[data-cs-src]').textContent,/Not used for Check\. You stopped it\./);
 await until(()=>doc.querySelector('[data-ck-state]')?.textContent==='Could not check yet'&&/There is no source to check against yet/.test(doc.querySelector('[data-ck-main] .ck3-says')?.textContent||''));
});
