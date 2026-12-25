import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import * as scrollLib from '../public/lib/carousel-scroll-test.js';

// Version three's slide studio (public/v3/screens/slides.js and slides.css): the route is version three's own, a
// Carousel from a subject's outputs opens read only in the approved look (Write's piece bar, the slide on the desk,
// four pieces of paper), and the wording is the approved wording. The screen runs in a DOM against a stand-in for v2
// that answers each command from a table; the scroll test is the app's own module. Invented words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const source=read('public/v3/screens/slides.js'),css=read('public/v3/screens/slides.css');
// The screen reads the scroll test with import(); in this DOM the same module is handed over instead.
assert.equal(source.split("import('/lib/carousel-scroll-test.js')").length,2);
const code=source.replace("import('/lib/carousel-scroll-test.js')",'Promise.resolve(window.__scroll)');
const windows=[];after(()=>{for(const w of windows)w.close();});
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const settle=(ms=30)=>new Promise(r=>setTimeout(r,ms));

const PIECE='aaaaaaaa-0000-4000-8000-000000000001',ARTICLE='aaaaaaaa-0000-4000-8000-000000000002';
const slide=(id,text,role='inner',template='M12')=>({id,role,text,credit:'',template,photos:[],paragraphIds:[]});
const carousel=()=>({id:PIECE,kind:'carousel',title:'The lantern night',placements:[],outputRevision:0,caption:'',slides:[slide('s1','The lantern night','cover','H6'),slide('s2','Lanterns went up at dusk.'),slide('s3','The wind came near midnight.'),{...slide('s4','Only string was left.','close'),credit:'A neighbour'}]});
const view=outputs=>({outputs,outputBindings:[{outputId:PIECE,wordOwner:{kind:'carousel-words'}}]});
const standing={id:'demo-lantern',title:'The lantern night',look:'teajia',facts:{bindingId:'b1'},forms:[{key:'out:'+ARTICLE,kind:'article',name:'Article',id:ARTICLE},{key:'out:'+PIECE,kind:'slides',name:'Carousel',id:PIECE}]};

async function mount({answers,params={id:PIECE},query={kind:'output',subject:'demo-lantern'},width=1000,render=null,scroll=scrollLib}={}) {
 const dom=new JSDOM('<!doctype html><div id="main"></div>',{url:'http://local.test/v3/index.html',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;windows.push(w);const calls=[];let def=null,adv=null,title=null;
 w.innerWidth=width;delete w.IntersectionObserver;delete w.ResizeObserver;w.__scroll=scroll;
 w.fetch=()=>Promise.reject(new Error('no fetch'));
 w.IG={T:{H6:{name:'Night bleed'},M12:{name:'Words only'}},render:render||((t,s)=>'<p data-t="'+t+'">'+esc(s.text)+'</p>')};
 w.v2={screen:d=>{def=d;},href:(r,p={},q)=>'#/'+r.replace(/:(\w+)/g,(_,k)=>p[k])+(q&&Object.keys(q).length?'?'+new URLSearchParams(q):''),
  advanced:o=>'/document-study/index.html?subject='+o.subject+'&piece='+o.piece+'&section='+o.section,
  call:async(name,input={})=>{calls.push({name,input});const a=answers[name];if(a===undefined)throw Object.assign(new Error('Unknown '+name),{kind:'refused'});if(a instanceof Error)throw a;return typeof a==='function'?a(input):JSON.parse(JSON.stringify(a));},
  isHuman:()=>true,actor:()=>'human:adrian',actorName:a=>a,brand:()=>{},
  ui:{esc,icon:n=>'<i data-ic="'+n+'"></i>',say(){return ()=>{};},reorder:()=>()=>{}}};
 w.eval(read('public/v2/shell/parts.js'));w.v2.ui.none=w.V2Parts.none;
 w.eval(code);
 const el=w.document.getElementById('main');el.innerHTML=def.render({});
 const aborter=new w.AbortController();
 await def.mount(el,{params,query,signal:aborter.signal,setTitle(t){title=t;},setAdvanced(o){adv=o;},on(){return ()=>{};}});
 await settle();
 return {w,doc:w.document,calls,def,adv:()=>adv,title:()=>title};
}
const ok={'subject.standing':standing,'study.outputs':()=>view([{id:ARTICLE,kind:'article',title:'x'},carousel()])};
const cur=doc=>[...doc.querySelectorAll('.s3-thumb')].findIndex(t=>t.getAttribute('aria-current')==='true');
const key=(w,k)=>w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));
const papers=doc=>[...doc.querySelectorAll('.s3-panel .s3-item')];
const txt=el=>el.textContent.replace(/\s+/g,' ').trim();

test('the slides route is version three\'s own: its two files in index.html, never version two\'s', () => {
 const html=read('public/v3/index.html');
 assert.match(html,/<script src="screens\/slides\.js"><\/script>/);assert.match(html,/<link rel="stylesheet" href="screens\/slides\.css">/);
 assert.doesNotMatch(html,/\/v2\/screens\/slides\.(js|css)/,'two files never claim one route');
 assert.match(source,/v2\.screen\(\{id:'slides',title:'Slides',route:'slides\/:id'/);
 assert.match(read('public/v2/index.html'),/screens\/slides\.js/,'version two keeps its own');
});

test('the bar is Write\'s bar: the subject\'s name is the way back, the forms are tabs, the count, one button to Advanced', async () => {
 const {doc,calls,adv,title}=await mount({answers:ok});
 const bar=doc.querySelector('.s3-bar');
 const back=bar.querySelector('.s3-back');
 assert.equal(txt(back),'The lantern night');assert.equal(back.getAttribute('aria-label'),'Back to The lantern night');
 assert.equal(back.getAttribute('href'),'#/subject/demo-lantern?form=out%3A'+PIECE);
 const tabs=[...bar.querySelectorAll('.s3-tabs a')];
 assert.deepEqual(tabs.map(a=>[a.textContent,a.getAttribute('aria-current')]),[['Article',null],['Carousel','page']]);
 assert.equal(tabs[0].getAttribute('href'),'#/write/demo-lantern?piece='+ARTICLE,'Article opens Write on that piece');
 assert.equal(bar.querySelector('[data-s3-status]').textContent,'4 slides');
 const links=[...doc.querySelectorAll('a')].filter(a=>/Advanced/.test(a.textContent));
 assert.deepEqual(links.map(a=>a.textContent),['Change it in Advanced','Change it in Advanced'],'one in the bar, one under the papers for a phone');
 for(const a of links)assert.equal(a.getAttribute('href'),'/document-study/index.html?subject=demo-lantern&piece='+PIECE+'&section=arrange');
 assert.ok(links[0].closest('.s3-bar .s3-advw'));assert.ok(links[1].closest('.s3-panel .s3-advp'));
 assert.equal(bar.querySelector('[data-s3-tools]').children.length,0,'room kept for what comes next');
 assert.deepEqual(calls.map(c=>c.name),['subject.standing','study.outputs'],'only reads are sent');
 assert.equal(title(),'The lantern night');assert.equal(JSON.stringify(adv()),JSON.stringify({subject:'demo-lantern',piece:PIECE,section:'arrange'}));
 assert.equal(doc.querySelectorAll('textarea,input,[contenteditable]').length,0,'nothing that changes it');
});

test('the old wording is gone: no "read only", no grey box, no "About this Carousel", no Swipe or ticks', async () => {
 const {doc}=await mount({answers:ok});
 const all=txt(doc.querySelector('.v3-slides'));
 assert.doesNotMatch(all,/read only|Open in Advanced|About this Carousel|kept in this Carousel itself|Swipe|✓|countable checks|Biggest fix|Back to The lantern night/i);
 assert.equal(doc.querySelector('.sl-ro,.sl-rochip,.sl-bar,.st-v,.st-mark'),null);
});

test('four pieces of paper: the words in his face with the layout, the one piece of advice, this slide\'s checks, every slide', async () => {
 const {doc}=await mount({answers:ok});
 const p=papers(doc);assert.deepEqual(p.map(x=>x.dataset.s3),['words','advice','this','every']);
 assert.deepEqual(p.map(x=>x.querySelector('h3').textContent),['The cover','Scroll test','This slide','Every slide']);
 assert.equal(p[0].querySelector('.s3-words').textContent,'The lantern night');
 assert.equal(p[0].querySelector('.s3-about').textContent,'Layout Night bleed. No photograph on this slide.');
 assert.equal(txt(p[1]),'Scroll testAdvice from the saved words. It never changes them.No caption yet. Its first line shows under the post; treat it as a second hook.');
 assert.equal(p[2].querySelector('.s3-quiet').textContent,'3 of 3 checks pass');
 assert.deepEqual([...p[2].querySelectorAll('.s3-chk p')].map(txt),['Short enough to take in at a glance. 3 words.','One thought, not a summary. Reads as one thought.','Kept back, not repeated later. No later slide repeats it.']);
 const rows=[...p[3].querySelectorAll('.s3-every li')];
 assert.deepEqual(rows.map(li=>[...li.children].map(c=>c.textContent)),[['1','The cover.'],['2','One short idea.'],['3','One short idea.'],['4','The close.']]);
 assert.deepEqual(rows.map(li=>li.getAttribute('aria-current')),['true',null,null,null]);
 assert.equal(p[3].querySelector('.s3-pf a').textContent,'Read the carousel guide');assert.equal(p[3].querySelector('.s3-pf a').getAttribute('target'),'_blank');
});

test('another slide shows its own words and its own line; For your eye opens the questions under its button', async () => {
 const {w,doc}=await mount({answers:ok});
 key(w,'End');assert.equal(cur(doc),3);
 let p=papers(doc);
 assert.equal(p[0].querySelector('h3').textContent,'The close');assert.equal(p[0].querySelector('.s3-words').textContent,'Only string was left.');
 assert.match(txt(p[0]),/Who said itA neighbour/);assert.equal(p[0].querySelector('.s3-about').textContent,'Layout Words only. No photograph on this slide.');
 assert.deepEqual([...p[2].querySelectorAll('.s3-chk p')].map(txt),['The close.']);assert.equal(p[2].querySelector('.s3-quiet'),null,'the three checks are the cover\'s');
 assert.equal(p[3].querySelector('li[aria-current]').firstChild.textContent,'4');
 key(w,'ArrowLeft');assert.equal(papers(doc)[0].querySelector('h3').textContent,'Slide 3');
 const eye=()=>doc.querySelector('[data-sl="eye"]');
 assert.equal(eye().textContent,'For your eye');assert.equal(eye().getAttribute('aria-expanded'),'false');assert.equal(doc.querySelector('.s3-eye'),null);
 eye().click();assert.equal(eye().getAttribute('aria-expanded'),'true');
 const list=doc.querySelector('.s3-eye');assert.equal(list.children.length,5);assert.ok(eye().closest('.s3-pf').compareDocumentPosition(list)&4,'under the button, so the button does not move');
 eye().click();assert.equal(doc.querySelector('.s3-eye'),null);
});

test('a caption is its own paper; without the scroll test the words paper still stands', async () => {
 const c=carousel();c.caption='The street, one night in spring.';
 let r=await mount({answers:{...ok,'study.outputs':()=>view([c])}});
 assert.deepEqual(papers(r.doc).map(x=>x.dataset.s3),['words','advice','this','every','post']);
 assert.equal(papers(r.doc)[4].querySelector('.s3-words').textContent,'The street, one night in spring.');
 assert.doesNotMatch(txt(papers(r.doc)[1]),/No caption yet/);
 r=await mount({answers:ok,scroll:null});
 assert.deepEqual(papers(r.doc).map(x=>x.dataset.s3),['words']);
});

test('keys, buttons, the row of slides and a swipe move between slides', async () => {
 const {w,doc}=await mount({answers:ok});
 assert.equal(doc.querySelectorAll('.s3-thumb').length,4);assert.equal(cur(doc),0);
 assert.equal(txt(doc.querySelector('[data-cap]')),'CoverSlide 1 of 4');
 const prev=doc.querySelector('[data-sl="prev"]'),next=doc.querySelector('[data-sl="next"]');
 assert.equal(prev.getAttribute('aria-label'),'The slide before');assert.equal(next.getAttribute('aria-label'),'The next slide');assert.ok(prev.disabled);
 key(w,'ArrowRight');assert.equal(cur(doc),1);assert.equal(doc.querySelector('.s3-words').textContent,'Lanterns went up at dusk.');
 key(w,'End');assert.equal(cur(doc),3);assert.ok(doc.querySelector('[data-sl="next"]').disabled);
 key(w,'Home');assert.equal(cur(doc),0);key(w,'ArrowLeft');assert.equal(cur(doc),0,'it stops at the first slide');
 doc.querySelector('.s3-thumb[data-n="2"]').click();assert.equal(cur(doc),2);
 doc.querySelector('[data-sl="next"]').click();assert.equal(cur(doc),3);
 const big=doc.querySelector('.s3-big');
 const ev=(type,x)=>{const e=new w.MouseEvent(type,{bubbles:true,clientX:x,clientY:10});Object.defineProperty(e,'pointerType',{value:'touch'});big.dispatchEvent(e);};
 ev('pointerdown',200);ev('pointerup',60);assert.equal(cur(doc),3,'a swipe left at the last slide stays');
 ev('pointerdown',60);ev('pointerup',200);assert.equal(cur(doc),2,'a swipe right goes earlier');
});

test('the drawings are the renderer\'s own, untouched: the same page in a sandboxed frame, only "no photo matched" left off', async () => {
 const c=carousel();c.slides[1].photos=[{src:'/api/sources/blob?id=abc',x:10,y:20},{src:'https://evil.test/x.png',x:1,y:2}];
 const got=[];
 const drawn=(t,s)=>'<section style="width:1080px;height:1350px"><div style="width:100%;height:100%;display:flex;background:#241f1a;color:#8d806b;font:34px Caudex,Georgia,serif">no photo matched</div><p data-t="'+t+'">'+esc(s.text)+'</p></section>';
 const {doc}=await mount({answers:{...ok,'study.outputs':()=>view([c])},render:(t,s)=>{got.push(s.photos);return drawn(t,s);}});
 const frames=[...doc.querySelectorAll('iframe')];assert.equal(frames.length,5);
 for(const f of frames){assert.equal(f.getAttribute('sandbox'),'allow-same-origin');assert.doesNotMatch(f.srcdoc,/<script/);}
 const big=doc.querySelector('.s3-big iframe').srcdoc;
 assert.ok(big.includes(drawn('H6',{text:'The lantern night'}).replace('>no photo matched</div>','></div>')),'the renderer\'s markup, whole, with only those words left off');
 assert.doesNotMatch(big,/no photo matched/);assert.match(big,/background:#241f1a/,'its ground stays as drawn');
 assert.equal(JSON.stringify(got[1]),JSON.stringify([{src:'/api/sources/blob?id=abc',x:10,y:20},{src:'',x:1,y:2}]),'only library photographs get through');
 // version two's file draws the same page apart from those words
 const v2doc=read('public/v2/screens/slides.js').match(/function slideDoc\(slide,title\)\{[\s\S]*?\n \}/)[0],v3doc=source.match(/function slideDoc\(slide,title\)\{[\s\S]*?\n \}/)[0];
 assert.equal(v3doc.replace(/\n  \/\/[^\n]*/g,'').replace("String(IG.render(slide.template,one,{logo:LOGO})).split('>no photo matched</div>').join('></div>')","IG.render(slide.template,one,{logo:LOGO})"),v2doc);
 assert.match(css,/\.v3-slides \.s3-big iframe\{[^}]*width:1080px;height:1350px;[^}]*transform:scale\(var\(--k,\.3\)\)/);
 assert.match(css,/\.v2-page\.v3-slides\.sl\{[^}]*--bigw:min\(670px,max\(220px,calc\(\(100dvh - 200px\) \* \.8\)\)\)/,'the slide keeps its size');
});

test('without a Carousel: "No Carousel is open", one quiet line, Back to the Desk; other dead ends say what and lead back', async () => {
 let r=await mount({answers:ok,query:{kind:'output'}});
 let n=r.doc.querySelector('[data-s3-none]');
 assert.equal(n.querySelector('h1').textContent,'No Carousel is open');assert.equal(n.querySelector('p').textContent,'Open a Carousel from its subject to see its slides.');
 assert.deepEqual([...n.querySelectorAll('a')].map(a=>[a.textContent,a.getAttribute('href')]),[['Back to the Desk','#/desk']]);assert.equal(r.calls.length,0);
 r=await mount({answers:{'instagram.plan.get':Object.assign(new Error('Name the plan by its id.'),{status:400,kind:'refused'})},params:{id:'none'},query:{}});
 n=r.doc.querySelector('[data-s3-none]');
 assert.equal(txt(n),'No Carousel is openOpen a Carousel from its subject to see its slides.Back to the Desk');assert.doesNotMatch(txt(r.doc.body),/Name the plan by its id/);
 r=await mount({answers:{'instagram.plan.get':Object.assign(new Error('No Instagram plan has that id.'),{status:404,kind:'refused'})},query:{}});
 assert.equal(r.doc.querySelector('[data-s3-none] h1').textContent,'No Carousel is open');
 r=await mount({answers:{'instagram.plan.get':Object.assign(new Error('The app could not answer. Nothing was changed.'),{status:500,kind:'failed'})},query:{}});
 assert.equal(txt(r.doc.querySelector('[data-s3-none]')),'The slides could not be readThe app could not answer. Nothing was changed.Back to the Desk');
 r=await mount({answers:{...ok,'study.outputs':()=>view([carousel()])},params:{id:'nope'}});
 n=r.doc.querySelector('[data-s3-none]');assert.match(n.querySelector('h1').textContent,/was not found/);
 assert.deepEqual([...n.querySelectorAll('a')].map(a=>[a.textContent,a.getAttribute('href')]),[['Back to The lantern night','#/subject/demo-lantern']]);
 r=await mount({answers:{...ok,'study.outputs':Object.assign(new Error('This changed since it was opened here.'),{status:409,kind:'stale'})},params:{id:'nope'}});
 assert.match(r.doc.querySelector('[data-s3-none] h1').textContent,/was not found/,'an output the subject does not have');
 r=await mount({answers:{...ok,'study.outputs':()=>view([{id:ARTICLE,kind:'article',title:'x'}])},params:{id:ARTICLE}});
 assert.match(r.doc.querySelector('[data-s3-none] h1').textContent,/not a Carousel/);
 r=await mount({answers:{...ok,'subject.standing':new Error('The subject could not be read.')}});
 assert.match(txt(r.doc.querySelector('[data-s3-none]')),/could not be read/);
});

test('without kind=output the screen still reads an Instagram plan and never the Outputs commands', async () => {
 const r=await mount({answers:{'instagram.plan.get':{id:PIECE,title:'Straw',subject:'demo-straw',layouts:{}}},query:{}});
 assert.deepEqual(r.calls.map(c=>c.name),['instagram.plan.get']);
 const n=r.doc.querySelector('[data-sl-empty]');assert.ok(n,'a plan with no slides gets its own page');
 assert.equal(n.querySelector('h1').textContent,'No slides yet');
 assert.deepEqual([...n.querySelectorAll('a')].map(a=>a.textContent),['Back to the subject','Open in Advanced']);
 assert.match(source,/instagram\.layout[\s\S]*instagram\.placed[\s\S]*template\.decide/,'the plan studio keeps its commands');
});

test('slides.css keeps to the system and to its own root', () => {
 const plain=css.replace(/\/\*[\s\S]*?\*\//g,'');
 const selectors=[];for(const m of plain.matchAll(/([^{}@;]+)\{[^{}]*\}/g)){const sel=m[1].trim();if(sel&&!/^(from|to|\d+%)$/.test(sel))selectors.push(...sel.split(/,(?![^(]*\))/).map(s=>s.trim()));}
 assert.ok(selectors.length>200);
 for(const sel of selectors)assert.match(sel,/^(\.v2-page)?\.v3-slides\b/,sel+' starts with the screen\'s own root');
 const own=plain.slice(0,plain.indexOf('.v2-page.v3-slides.sl{'));assert.ok(own.length>3000);
 assert.doesNotMatch(own,/#[0-9a-f]{3,8}\b/i,'colours are the app\'s tokens');
 assert.doesNotMatch(own,/font-weight:(?!400|600)\d|font:(?!400|600)\d{3}/,'weights 400 and 600');
 for(const m of own.matchAll(/border-radius:([^;}]+)/g))assert.match(m[1],/^(6px|8px)$/,'corners 6 and 8: '+m[1]);
 for(const m of own.matchAll(/font:\d{3} ([^\/ ]+)/g))assert.match(m[1],/^var\(--size-(ui|detail|body)\)$/,'sizes 13 and 14 (15 for his words): '+m[1]);
 assert.match(own,/\.v3-slides \.s3-words\{[^}]*var\(--font-words\)/,'his words in Lora');
 assert.match(own,/\.v3-slides \.s3-thumb\[aria-current="true"\] \.s3-fr\{outline:2px solid var\(--fg-main\)/,'the slide he is on has a plain dark outline');
 assert.doesNotMatch(own,/--warm|--fg-accent|box-shadow:var|blur\(/,'no accent, shadow or blur in the frame round the slide');
 assert.doesNotMatch(own,/:hover\{[^}]*(padding|margin|width|height|font|border-width|transform)/,'nothing moves on hover');
 assert.match(own,/\.v3-slides \.s3-bar\{[^}]*height:var\(--s3-bar\)[^}]*background:var\(--v3-band\)[^}]*border-bottom:1px solid var\(--edge-strong\)[^}]*overflow:hidden;white-space:nowrap/,'one line, the band\'s colour, one clear edge');
 assert.match(own,/@media \(max-width:850px\)\{[\s\S]*\.v3-slides \.s3-bar\{[^}]*grid-template-rows:43px 43px;height:86px/,'two fixed lines on a phone');
 assert.match(own,/\.v3-slides \.s3-stage\{order:1[\s\S]*\.v3-slides \.s3-rail\{order:2[\s\S]*\.v3-slides \.s3-panel\{order:3/,'on a phone: the slide, the row of slides, the papers');
 assert.ok(!/—/.test(source)&&!/—/.test(css));assert.ok(!/\bfetch\s*\(/.test(source));
});
