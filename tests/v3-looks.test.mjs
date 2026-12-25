import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

// Version three's Looks (public/v3/screens/looks.js and looks.css): a copy of version two's Looks drawn as a brand
// sheet in the app's own hand. The same commands and the same parts; the looks as plain-text tabs, each part its own
// paper, the rules split into Do and Do not, "Used by" as one sentence, and none of the three buttons that only
// answered "not built yet". Invented looks and words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const windows=[];after(()=>{for(const w of windows)w.close();});
const settle=(ms=40)=>new Promise(r=>setTimeout(r,ms));
const scriptsOf=html=>[...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m=>m[1]);
const stylesOf=html=>[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m=>m[1]);

/** A DOM with the screen mounted. `answers`: command -> value or function(input). Returns the page and the call log. */
async function mountLooks(answers,query={}){
 const dom=new JSDOM('<!doctype html><div id="main"></div>',{url:'http://local.test/v3/index.html#/looks',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;windows.push(w);const calls=[],messages=[];let def=null;
 w.CSS={escape:v=>String(v).replace(/["\\]/g,'\\$&')};
 w.fetch=()=>Promise.reject(new Error('no fetch'));
 w.v2={screen:d=>{def=d;},href:(r,p={},q)=>'#/'+r.replace(/:(\w+)/g,(_,k)=>p[k])+(q?'?'+new URLSearchParams(q):''),
  call:async(name,input={})=>{calls.push({name,input});const a=answers[name];if(a===undefined)throw Object.assign(new Error('Unknown '+name),{kind:'refused'});return typeof a==='function'?a(input):JSON.parse(JSON.stringify(a));},
  expect:r=>({expectedRevision:r?.revision??0,...(r?.hash?{expectedHash:r.hash}:{})}),isHuman:()=>true,actor:()=>'human:adrian',actorName:a=>a,brand:()=>{},
  ui:{esc,icon:()=>'',ring:()=>'',notBuilt:t=>'<p data-not-built>'+esc(t)+'</p>',say:t=>{messages.push(t);return ()=>{};},undo:t=>{messages.push(t);},reorder:()=>()=>{},sheet:()=>({})}};
 w.eval(read('public/v3/screens/looks.js'));
 const el=w.document.getElementById('main');el.innerHTML=def.render({});
 const aborter=new w.AbortController();
 await def.mount(el,{params:{},query,signal:aborter.signal,setTitle(){},setAdvanced(){},on(){return ()=>{};}});
 await settle();
 return {w,el,calls,messages,doc:w.document,def};
}
const submit=(w,form)=>form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
const tpl=(id,code,row='C',extra={})=>({id,code,name:'Layout '+code,formats:['carousel','post'],photos:1,roles:['cover','inner'],textParts:1,maxChars:400,rowLetter:row,row:'Row '+row,...extra});
const TEXT='---\nname: Teajia\ntypography:\n  headline:\n    fontFamily: Caudex\n  body:\n    fontFamily: EB Garamond\n  label:\n    fontFamily: Caudex\n---\n\n## Do\'s and Don\'ts\n\n- **Do** keep it calm.\n- **Do** crop photographs.\n- **Don\'t** use italics.\n- Never shout.\n';
const answersOf=(over={})=>({
 'instagram.templates':{templates:[tpl('T1','C1'),tpl('T2','C2'),tpl('T3','S1','S',{formats:['story']}),tpl('T4','S2','S',{formats:['reel']})],formats:{reel:{label:'Reel'}}},
 looks:{looks:[{id:'teajia',name:'Teajia',drawable:true},{id:'art',name:'Art',drawable:true}]},
 look:{id:'teajia',name:'Teajia',revision:0,hash:'x',source:'shipped',description:'An invented look.',roles:{dark:{ground:'#111111',box:'#222222',headline:'#eeeeee',supporting:'#cccccc',accent:'#aa8844'},light:{ground:'#eeeeee',headline:'#111111',accent:'#886622'},logo:{dark:'',light:'',wordmark:'inv'},fonts:{}},text:TEXT,wanted:[]},
 'look.assets':{assets:[{id:'wm',name:'Invented wordmark',kind:'logo'},{id:'s1',name:'Invented seal',kind:'mark',text:'佳'}]},
 accounts:{accounts:[{id:'teajia',name:'Teajia',service:'instagram',handle:'@inv',looks:['teajia']}],forLook:['teajia']},
 templates:{templates:[],next:{}},'instagram.plans':{plans:[{id:'plan-1',title:'An invented plan',drawnIn:{id:'teajia'},layouts:['carousel']}]},...over});

test('the route table: version three\'s two files answer Looks, in place of version two\'s',()=>{
 const html=read('public/v3/index.html'),scripts=scriptsOf(html),styles=stylesOf(html);
 assert.ok(scripts.includes('screens/looks.js'));assert.ok(!scripts.includes('/v2/screens/looks.js'),'never two files on one route');
 assert.ok(styles.includes('screens/looks.css'));assert.ok(!styles.includes('/v2/screens/looks.css'));
 assert.ok(scriptsOf(read('public/v2/index.html')).includes('screens/looks.js')||scriptsOf(read('public/v2/index.html')).some(s=>/looks\.js$/.test(s)),'version two keeps its own Looks');
 assert.equal(read('public/v2/index.html').includes('/v3/'),false);
});

test('the two files follow the rules of the screens',()=>{
 const js=read('public/v3/screens/looks.js'),whole=read('public/v3/screens/looks.css').replace(/\/\*[\s\S]*?\*\//g,'');
 // The specimens' faces are loaded here (version two's looks.css is not on this page); the rules below are about the app's own text.
 const FACE=/@font-face\{[^}]*\}/g,faces=whole.match(FACE)||[],css=whole.replace(FACE,'');
 for(const name of js.match(/SHIPPED=new Set\(\[([^\]]+)\]/)[1].match(/[^',]+/g)){const own=faces.filter(f=>f.includes("'"+name+"'"));assert.ok(own.length,name+' has a font file here, so "Shown in the look’s own faces" is true');
  for(const f of own){const url=f.match(/url\('([^']+)'/)[1];assert.ok(fs.existsSync(path.join(repo,'public',url))||fs.existsSync(path.join(repo,'runtime/public',url)),url);}}
 assert.ok(!/\bfetch\s*\(/.test(js),'every read and write is a command');
 assert.ok(!/localStorage|sessionStorage/.test(js),'keeps no record in the browser');
 assert.doesNotMatch(js.replace(/^\/\*[\s\S]*?\*\//,''),/not built/i,'nothing on this screen answers "not built yet"');
 assert.doesNotMatch(js,/data-lk="(talk|folder|tell)"/,'the three buttons that only said so are not drawn');
 assert.doesNotMatch(js,/class="lk-|\.lk-/,'none of version two\'s classes');
 const selectors=[];
 (function walk(src){let i=0;while(i<src.length){const open=src.indexOf('{',i);if(open<0)break;const prelude=src.slice(i,open).trim();let depth=1,j=open+1;while(j<src.length&&depth){if(src[j]==='{')depth++;else if(src[j]==='}')depth--;j++;}
  if(prelude.startsWith('@'))walk(src.slice(open+1,j-1));else selectors.push([prelude,src.slice(open+1,j-1)]);i=j;}})(css);
 assert.ok(selectors.length>50);
 for(const [list] of selectors)for(const one of list.split(/,(?![^(]*\))/))assert.match(one.trim(),/^\.v3-looks(?:$|[ .>:[])/,'every rule starts with .v3-looks: '+one);
 assert.ok(!/#[0-9a-f]{3,8}\b/i.test(css),'no colour of its own: the brand\'s colours come from the look');
 assert.doesNotMatch(css,/font-weight:\s*(500|700|800)|\b(500|700) var\(--size/,'weights 400 and 600 only');
 assert.doesNotMatch(css,/border-radius:\s*(?!6px|8px|50%|0)[0-9]/,'corners 6 and 8, and the round dot');
 assert.doesNotMatch(css,/font(?:-size)?:[^;}]*?\b\d+px(?!\s*[,)])(?=[^;}]*var\(--font)|font-size:\s*\d/,'type sizes come from the master\'s roles, the brand\'s specimens too');
});

test('the looks are plain-text tabs with their colour dot, and New look is a quiet button at the end of the line',async()=>{
 const {doc,calls}=await mountLooks(answersOf());
 const tabs=[...doc.querySelectorAll('.l3-tabs button[data-lk="look"]')];
 assert.deepEqual(tabs.map(b=>b.textContent),['Teajia','Art']);
 assert.ok(tabs.every(b=>b.classList.contains('ar-tab')),'the app\'s own tab');
 assert.deepEqual(tabs.map(b=>b.getAttribute('aria-pressed')),['true','false']);
 assert.match(tabs[0].querySelector('.l3-dot').getAttribute('style'),/#aa8844/,'the dot is the look\'s accent');
 const add=doc.querySelector('.l3-ctl > button[data-lk="import"]');
 assert.equal(add.textContent,'New look');assert.ok(add.classList.contains('ar-quiet'));assert.equal(add.closest('.l3-tabs'),null,'after the tabs, not one of them');
 assert.equal(doc.querySelector('h1').textContent,'Looks');
 tabs[1].click();await settle();
 assert.ok(calls.some(c=>c.name==='look'&&c.input.id==='art'),'choosing a tab reads that look');
});

test('the brand sheet: one paper for the logo and files, Posts to, then a paper for each part with its title',async()=>{
 const {doc}=await mountLooks(answersOf());
 const parts=[...doc.querySelectorAll('.l3-lk [data-lk-part]')].map(p=>p.dataset.lkPart);
 assert.deepEqual(parts,['identity','accounts','colour','type','assets','rules','templates','used','source']);
 assert.deepEqual([...doc.querySelectorAll('.l3-lk section.l3-item h2')].map(h=>h.textContent),['Posts to','Colour','Type','Logo, marks and graphics','Rules Claude follows','Slide templates']);
 const id=doc.querySelector('[data-lk-part="identity"]');
 assert.equal(id.querySelectorAll('.l3-logo').length,2,'the logo on dark and on light');
 assert.deepEqual([...id.querySelectorAll('.l3-files b')].map(b=>b.textContent),['DESIGN.md','Logo','Graphics','Templates']);
 assert.match(id.querySelector('.l3-files').textContent,/1 mark and drawing/);assert.match(id.querySelector('.l3-files').textContent,/4 slide layouts/);
 const colour=doc.querySelector('[data-lk-part="colour"]');
 assert.deepEqual([...colour.querySelectorAll('.l3-cols > div > p')].map(p=>p.textContent),['Dark posts','Light posts']);
 assert.equal(colour.querySelectorAll('.l3-sws li').length,10);assert.match(colour.textContent,/Boxes and bands/);
 assert.equal(colour.querySelector('.l3-sws code').textContent,'#111111');
 const type=doc.querySelector('[data-lk-part="type"]');
 assert.match(type.querySelector('.l3-sech').textContent,/Shown in the look\u2019s own faces/);
 const spec=[...type.querySelectorAll('.l3-specimen')];assert.equal(spec.length,3);
 assert.match(spec[0].getAttribute('style'),/font-family:'Caudex'/,'the specimen stays in the brand\'s own face');
 assert.match(spec[1].getAttribute('style'),/EB Garamond/);assert.equal(spec[2].textContent,'TEAJIA');
 const assets=doc.querySelector('[data-lk-part="assets"]');
 assert.equal(assets.querySelectorAll('.l3-assets li').length,2);assert.equal(assets.querySelector('.l3-seal').textContent,'佳');
 assert.match(doc.querySelector('[data-lk-part="source"]').textContent,/^Shipped with the app\. Saving a change keeps your own copy in your home, and that copy wins\. An invented look\.$/);
 assert.doesNotMatch(doc.body.textContent,/not built|Change it by talking|Open the folder|Tell it more|What Claude knows you like|carries this tint/);
 assert.equal(doc.querySelectorAll('[data-lk="talk"],[data-lk="folder"],[data-lk="tell"]').length,0);
});

test('rules are split into Do and Do not, without ticks and without saying the word twice',async()=>{
 const {doc}=await mountLooks(answersOf());
 const rules=doc.querySelector('[data-lk-part="rules"]');
 assert.deepEqual([...rules.querySelectorAll('[data-lk-rules="do"] li')].map(l=>l.textContent),['Keep it calm.','Crop photographs.']);
 assert.deepEqual([...rules.querySelectorAll('[data-lk-rules="do-not"] li')].map(l=>l.textContent),['Use italics.','Shout.']);
 assert.deepEqual([...rules.querySelectorAll('.l3-cols > div > p')].map(p=>p.textContent),['Do','Do not']);
 assert.equal(rules.querySelector('svg'),null,'no ticks');
 const plainRules=answersOf();plainRules.look.text='---\nname: T\n---\n\n## Do\'s and Don\'ts\n\nKeep it calm.\nLeave room.\n';
 const prose=await mountLooks(plainRules);
 assert.deepEqual([...prose.doc.querySelectorAll('[data-lk-part="rules"] .l3-rules li')].map(l=>l.textContent),['Keep it calm.','Leave room.']);
 assert.equal(prose.doc.querySelector('[data-lk-rules]'),null,'rules that are neither kind stay one list');
 const none=answersOf();none.look.text='---\nname: T\n---\n';
 assert.match((await mountLooks(none)).doc.querySelector('[data-lk-part="rules"]').textContent,/no rules written as a list yet/);
});

test('Slide templates keeps the one button that leads on, and Used by is one quiet sentence',async()=>{
 const {doc}=await mountLooks(answersOf());
 const t=doc.querySelector('[data-lk-part="templates"]');
 assert.match(t.querySelector('.l3-sech').textContent,/Slide templates4, drawn in this look/);
 const open=t.querySelector('a[data-lk-studio]');
 assert.equal(open.textContent,'Open them in the slide studio');assert.equal(open.getAttribute('href'),'#/slides/plan-1');assert.ok(open.classList.contains('ar-secondary'));
 assert.equal(t.querySelectorAll('.l3-tpl figure').length,2,'one drawing for each row of layouts');
 assert.match(t.querySelector('iframe').getAttribute('src'),/^\/api\/instagram\/preview\?id=plan-1&format=carousel&frame=0&layout=T1&plain=1$/);
 assert.equal(t.querySelector('figcaption').textContent,'C1 Layout C1');
 const used=doc.querySelector('[data-lk-part="used"]');
 assert.equal(used.tagName,'P');assert.equal(used.textContent,'Used by Carousel, Post, Story and Reel.');
 const noPlan=await mountLooks(answersOf({'instagram.plans':{plans:[]}}));
 assert.equal(noPlan.doc.querySelector('[data-lk-studio]'),null);
 assert.match(noPlan.doc.querySelector('[data-lk-part="templates"]').textContent,/The slide studio opens from a Carousel\. Make one from a subject first\. 4 shipped layouts\./);
});

test('Posts to names each account once, and an account is saved with its handle and link; a refused link is explained in the form',async()=>{
 const sent=[];
 const {doc,w}=await mountLooks(answersOf({'account.save':i=>{sent.push(i);if(i.link==='nope')throw Object.assign(new Error('The link must be a web address.'),{kind:'refused'});return {id:'x'};}}));
 const part=()=>doc.querySelector('[data-lk-part="accounts"]');
 assert.deepEqual([...part().querySelectorAll('.l3-accts li')].map(l=>l.textContent),['Teajia on Instagram']);
 assert.match(part().textContent,/An account is separate from a look, so one look can post to several\./);
 assert.ok(part().querySelector('[data-lk="acct-open"]').classList.contains('ar-secondary'));
 part().querySelector('[data-lk="acct-open"]').click();
 const form=()=>doc.querySelector('[data-lk-form="acct"]');
 form().querySelector('[name="name"]').value='Invented account';form().querySelector('[name="handle"]').value='@inv';form().querySelector('[name="link"]').value='nope';
 submit(w,form());await settle();
 assert.equal(sent[0].link,'nope');assert.equal(sent[0].handle,'@inv');assert.deepEqual(sent[0].looks,['teajia']);
 assert.match(doc.querySelector('.l3-bad').textContent,/web address/);
 assert.equal(form().querySelector('[name="name"]').value,'Invented account','what he typed stays when the app refuses it');
 form().querySelector('[name="link"]').value='';submit(w,form());await settle();
 assert.equal(sent.length,2);assert.equal(form(),null,'the form closes once the account is saved');
});

test('Bring one in adds a mark through look.asset.add with the look\'s revision',async()=>{
 const added=[];
 const {doc,w,messages}=await mountLooks(answersOf({'look.asset.add':i=>{added.push(i);return {ok:true};}}));
 doc.querySelector('[data-lk="asset-open"]').click();
 const form=doc.querySelector('[data-lk-form="asset"]');
 form.querySelector('[name="name"]').value='Invented seal two';form.querySelector('[name="kind"]').value='mark';form.querySelector('[name="text"]').value='家';
 submit(w,form);await settle();
 assert.equal(added.length,1);assert.equal(added[0].id,'teajia');assert.equal(added[0].expectedRevision,0);assert.equal(added[0].expectedHash,'x');
 assert.deepEqual(JSON.parse(JSON.stringify(added[0].asset)),{id:'invented-seal-two',name:'Invented seal two',kind:'mark',text:'家'});
 assert.ok(messages.some(m=>/is now part of Teajia/.test(m)));
});

test('importing a look shows every guess, lets one be corrected, refuses a name another look has, and saves only the corrected text',async()=>{
 const saved=[];
 const text='---\nname: Art\ncolors:\n  a: "#101010"\n  b: "#f0f0f0"\n---\n# slides: x\nslides:\n  dark:\n    ground: "{colors.a}"\n    headline: "{colors.b}"\n';
 const {doc,w}=await mountLooks(answersOf({'look.import':{id:'grove',name:'Art',text,keptOwnSlides:false,guesses:[{role:'dark.ground',value:'{colors.a}',why:'It is the darkest.'},{role:'dark.headline',value:'{colors.b}',why:'It reads best.'}]},'look.save':i=>{saved.push(i);return {id:i.id};}}));
 doc.querySelector('[data-lk="import"]').click();
 assert.equal(doc.querySelector('[data-lk="import"]').getAttribute('aria-pressed'),'true');
 assert.equal(doc.querySelector('.l3-lk'),null,'the import takes the sheet\'s place');
 submit(w,doc.querySelector('[data-lk-form="read"]'));await settle();
 assert.match(doc.querySelector('.l3-bad').textContent,/Paste the text of a DESIGN\.md first/);
 doc.querySelector('[name="text"]').value=text;
 submit(w,doc.querySelector('[data-lk-form="read"]'));await settle();
 assert.equal(doc.querySelectorAll('.l3-guesses li').length,2);
 assert.match(doc.querySelector('.l3-guesses').textContent,/Dark posts, ground/);assert.match(doc.querySelector('.l3-guesses').textContent,/It is the darkest/);
 const g=doc.querySelector('[data-lk="guess"][data-i="0"]');g.value='#202020';g.dispatchEvent(new w.Event('input',{bubbles:true}));
 submit(w,doc.querySelector('[data-lk-form="save"]'));await settle();
 assert.equal(saved.length,0);assert.match(doc.querySelector('.l3-bad').textContent,/already called "Art"/);
 doc.querySelector('[data-lk-form="save"] [name="name"]').value='Grove';
 submit(w,doc.querySelector('[data-lk-form="save"]'));await settle();
 assert.equal(saved.length,1);assert.equal(saved[0].id,'grove');
 assert.match(saved[0].text,/^name: "Grove"$/m);assert.match(saved[0].text,/ground: "#202020"/);assert.match(saved[0].text,/headline: "\{colors\.b\}"/);
});

test('a look with nothing set says so and offers the import; Cancel brings the sheet back',async()=>{
 const {doc}=await mountLooks(answersOf({look:{id:'bare',name:'Bare',revision:0,text:'',roles:null,wanted:[]}}));
 assert.match(doc.querySelector('.l3-empty').textContent,/Nothing is set for this look/);
 const go=doc.querySelector('.l3-empty [data-lk="import"]');assert.ok(go.classList.contains('ar-primary'));
 go.click();assert.ok(doc.querySelector('[data-lk-form="read"]'));
 doc.querySelector('[data-lk="import-cancel"]').click();assert.ok(doc.querySelector('.l3-empty'));
});

test('looks that cannot be read say so in the page',async()=>{
 const answers=answersOf();delete answers.looks;
 const {doc}=await mountLooks(answers);
 assert.ok(doc.querySelector('.l3-body .v2-msg[data-tone="bad"]'));
});
