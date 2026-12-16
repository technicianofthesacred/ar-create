import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

// Version three: one kind of sheet (public/v3/shell/sheet.css), and Capture under version three's frame. The sheet is
// version two's own code; only its look changes, and only where #v3-frame is on the page. Invented words only.
const require=createRequire(new URL('../runtime/package.json',import.meta.url)),{JSDOM}=require('jsdom');
const repo=path.resolve(import.meta.dirname,'..');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const windows=[];after(()=>{for(const w of windows)w.close();});
const settle=(ms=20)=>new Promise(r=>setTimeout(r,ms));

function page({three=true,human=true}={}){
 const dom=new JSDOM('<!doctype html>'+(three?'<div id="v3-frame"><button data-v2-capture>Capture</button></div>':'<div id="v2-app"><button data-v2-capture>Capture</button></div>'),{url:'http://local.test/'+(three?'v3':'v2')+'/index.html',runScripts:'outside-only',pretendToBeVisual:true});
 const w=dom.window;windows.push(w);const calls=[];
 w.eval(read('public/v2/shell/parts.js'));w.eval(read('public/v2/shell/capture.js'));
 const capture=w.V2Capture.create({
  call:async(name,input)=>{calls.push({name,input});if(name==='subject.standing')return {title:'Straw over the rows',facts:{bindingId:'b1',projectId:'p1'}};return {};},
  isHuman:()=>human,advanced:()=>'/document-study/index.html',href:(r,p={})=>'#/'+r.replace(/:(\w+)/g,(_,k)=>p[k]),expect:()=>({expectedRevision:0}),
 });
 return {w,doc:w.document,calls,capture,sheet:()=>w.document.querySelector('dialog.v2-capture')};
}
const text=el=>el.textContent.replace(/\s+/g,' ').trim();

test('Capture under version three: Close beside the title, four equal rows that say what happens, where it goes at the foot', async () => {
 const p=page();p.capture.open({});await settle();
 const d=p.sheet();assert.ok(d.classList.contains('v3-capture'));
 assert.equal(d.querySelector('header h2').textContent,'Capture');
 const close=d.querySelector('header [data-cap="close"]');assert.equal(close.getAttribute('aria-label'),'Close');
 const rows=[...d.querySelectorAll('.v3-cap-rows button.v3-cap-row')];
 assert.deepEqual(rows.map(r=>[r.querySelector('b').textContent,r.querySelector('.v3-cap-txt span').textContent]),[
  ['Speak','Say it. It is written out for you.'],['Photograph','Take one, or choose from this device.'],['Write a thought','A line or a page.'],['Ask a question','It goes to Research.']]);
 assert.equal(d.querySelector('.v2-tile,.rec'),null,'no tiles, and Speak has no filled look of its own');
 assert.equal(new Set(rows.map(r=>r.className)).size,1,'the four rows are the same kind');
 const foot=d.querySelector('[data-cap-to]');assert.equal(foot.textContent,'What you capture goes to the Library, to file later.');
 assert.equal(foot.querySelector('b'),null,'one quiet line');
 assert.ok(d.querySelector('[data-cap-view]').compareDocumentPosition(foot)&4,'the line sits under the rows, at the foot');
 close.click();await settle();assert.equal(p.sheet(),null,'Close closes it');
});

test('with a subject the foot names it; a way in with unsaved words says so; Close keeps what is not saved', async () => {
 const p=page();p.capture.open({subject:{id:'s1',name:'Straw over the rows'}});await settle(40);
 const d=p.sheet();assert.equal(d.querySelector('[data-cap-to]').textContent,'What you capture goes to Straw over the rows.');
 d.querySelector('[data-view="thought"]').click();
 assert.equal(d.querySelector('[data-cap-view]').dataset.capView,'thought');
 const ta=d.querySelector('[data-cap-text]');ta.value='A thought kept for later';ta.dispatchEvent(new p.w.Event('input',{bubbles:true}));
 d.querySelector('[data-cap="close"]').click();await settle();
 assert.ok(p.sheet(),'still open');assert.match(d.querySelector('[data-cap-msg]').textContent,/not saved yet/);
 d.querySelector('[data-cap="back"]').click();
 const row=d.querySelector('[data-view="thought"]');assert.equal(text(row),'Write a thoughtNot saved yet');assert.equal(row.querySelector('small').textContent,'Not saved yet');
 assert.equal(d.querySelectorAll('.v3-cap-row').length,4);
 row.click();assert.equal(d.querySelector('[data-cap-text]').value,'A thought kept for later','the words are still there');
 d.querySelector('[data-cap="discard"]').click();d.querySelector('[data-cap="close"]').click();await settle();assert.equal(p.sheet(),null);
});

test('version two keeps its own Capture: tiles, the line at the top, no Close button', async () => {
 const p=page({three:false});p.capture.open({});await settle();
 const d=p.sheet();assert.ok(!d.classList.contains('v3-capture'));
 assert.deepEqual([...d.querySelectorAll('.v2-cap4 button.v2-tile')].map(b=>b.textContent),['Speak','Photograph','Write a thought','Ask a question']);
 assert.ok(d.querySelector('.v2-tile.rec'));assert.equal(d.querySelector('[data-cap="close"],.v3-cap-row'),null);
 assert.match(d.querySelector('[data-cap-to]').innerHTML,/^Goes to <b>the Library, to file later<\/b>\. A question goes to Research\.$/);
 assert.ok(d.querySelector('[data-cap-to]').compareDocumentPosition(d.querySelector('[data-cap-view]'))&4,'the line stays above the tiles');
 assert.equal(d.querySelector('[data-cap-view]').getAttribute('data-cap-view'),'');
});

test('sheet.css reaches only sheets under version three\'s frame, and takes away the shadow and the blur', () => {
 const css=read('public/v3/shell/sheet.css').replace(/\/\*[\s\S]*?\*\//g,'');
 const selectors=[];for(const m of css.matchAll(/([^{}@;]+)\{[^{}]*\}/g)){const sel=m[1].trim();if(sel)selectors.push(...sel.split(',').map(s=>s.trim()));}
 assert.ok(selectors.length>20);
 for(const sel of selectors)assert.match(sel,/^(:where\(#v3-frame\)~dialog\.v2-sheet|(:root\[data-theme="dark"\] )?#v3-frame~dialog\.v2-sheet|(dialog)?\.v3-capture)/,sel+' starts under version three\'s frame');
 assert.match(css,/#v3-frame~dialog\.v2-sheet\{[^}]*box-shadow:none!important/);
 assert.match(css,/#v3-frame~dialog\.v2-sheet::backdrop\{[^}]*backdrop-filter:none!important/);
 assert.match(css,/:where\(#v3-frame\)~dialog\.v2-sheet\{[^}]*border:1px solid[^}]*border-radius:8px/);
 assert.match(css,/@media \(max-width:850px\)\{\s*:where\(#v3-frame\)~dialog\.v2-sheet\{[^}]*width:100%[^}]*margin:auto 0 0[^}]*border-radius:8px 8px 0 0/,'on a phone it rises from the bottom at full width');
 assert.doesNotMatch(css,/font-weight:(500|700)|border-radius:(1[0-9]|[1-57])px/,'the approved weights and corners only');
 const html=read('public/v3/index.html');
 assert.ok(html.indexOf('/v2/shell/capture.css')<html.indexOf('shell/sheet.css')&&html.indexOf('shell/sheet.css')<html.indexOf('screens/home.css'),'after version two\'s sheet, before every screen, so a screen can still widen its own sheet');
 assert.doesNotMatch(read('public/v2/index.html'),/sheet\.css/,'version two never loads it');
});
