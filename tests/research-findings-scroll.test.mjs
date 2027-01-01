import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../runtime/package.json',import.meta.url));
const {JSDOM}=require('jsdom');
const css=name=>fs.readFileSync(new URL('../public/document-study/'+name,import.meta.url),'utf8');

test('the long list of research findings has one lane that scrolls',()=>{
 // Same order as index.html. The findings flow is as tall as its words, so a box around it must scroll.
 const dom=new JSDOM(`<!doctype html><html><head><style>${css('study.css')}</style><style>${css('research-standard.css')}</style><style>${css('workbench-develop-match.css')}</style></head><body class="wbf-on"><div id="app"><main id="workspace" class="workspace wb-research"><section class="phaseReader flow-stage"><article class="flow-paper"><div class="research-standard"><div class="rsplit"><div class="rpts"><h2>A finding</h2></div></div></div></article></section></main></div></body></html>`);
 try{
  const w=dom.window,lanes=[];
  for(let n=w.document.querySelector('.rpts');n.id!=='app';n=n.parentElement)if(/auto|scroll/.test(w.getComputedStyle(n).overflowY))lanes.push(n.className);
  assert.deepEqual(lanes,['phaseReader flow-stage']);
 }finally{dom.window.close();}
});

test('the phone sheet for Recover writing never covers the research findings, which share its class',()=>{
 const fixed=css('draft-flow.css').match(/[^{}]*\{[^{}]*position:fixed[^{}]*\}/g).filter(rule=>/\.rp(?![\w-])/.test(rule.split('{')[0]));
 assert.ok(fixed.length,'the sheet keeps its fixed rule');
 for(const rule of fixed)assert.match(rule.split('{')[0],/#draft-recovery-task/);
});
