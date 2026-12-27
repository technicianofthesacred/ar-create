import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
const {JSDOM}=createRequire(new URL('../runtime/package.json',import.meta.url))('jsdom');
const source=fs.readFileSync(new URL('../public/v3/screens/write.js',import.meta.url),'utf8');
const parts=fs.readFileSync(new URL('../public/v2/shell/parts.js',import.meta.url),'utf8');
const id='mag-invented-maker',piece=id+':article';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
const tick=()=>new Promise(r=>setImmediate(r));
const read=()=>({selection:{storyId:id,pieceId:piece,edition:'working'},authority:{kind:'magazine',storyId:id,pieceId:piece,partKey:'article',path:'Workflow/3-Develop/DEV - Invented.md',title:'Invented article'},document:{text:'Invented saved words.',hash:'a'.repeat(64)},projection:[{id:'p',words:'Invented saved words.',safe:true,blockHash:'b'.repeat(64)}],paragraphs:[]});
const form={key:'mag:'+piece,id:piece,kind:'article',name:'Article',title:'Invented article',owner:{kind:'magazine',storyId:id,pieceId:piece}};
const standing=()=>({title:'Full invented subject',forms:[form,{key:'other',id:'other',kind:'carousel',name:'Carousel'}],facts:{}});
const questions={editable:true,questions:[{index:0,title:'When was the invented visit?',text:true,options:[],context:[],other:false,answered:false},{index:1,title:'Which invented title?',text:true,options:[],context:[],other:false,answered:true,value:'A saved invented answer'}]};
function page(t,{subject=id,selected=piece,answer=read(),standingResult,questionResponse=questions,readSource}={}){
 const dom=new JSDOM('<div id="mount"></div>',{url:'http://invented.test/',runScripts:'outside-only',pretendToBeVisual:true}),w=dom.window,calls=[],wait=deferred();let screen;
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 w.V2Client={uuid:()=> 'invented-uuid'};
 w.v2={shared:{},ui:{esc,icon:()=>'',say(){},notBuilt:()=>''},screen:s=>screen=s,isHuman:()=>true,href:(route,params,query)=>'#/'+route.replace(':id',params?.id||'')+(query?.piece?'?piece='+query.piece:''),advanced:()=> '#/advanced',brand(){},call:async(name,input)=>{calls.push({name,input});if(name==='subject.standing')return standingResult||wait.promise;if(name==='magazine.working-draft.read'){if(answer instanceof Error)throw answer;return structuredClone(typeof answer==='function'?answer():answer);}if(name==='magazine.article-questions')return structuredClone(questionResponse);if(name==='magazine.read'&&readSource)return readSource(input.path);throw Error('Unexpected call: '+name);}};
 w.eval(parts);
 w.eval(source);
 const controller=new w.AbortController(),ctx={params:{id:subject},query:{piece:selected},signal:controller.signal,setTitle:title=>w.document.title=title,setAdvanced(){},on(){}};
 const el=w.document.getElementById('mount');el.innerHTML=screen.render();const ready=screen.mount(el,ctx);
 t.after(()=>{controller.abort();screen.unmount();dom.window.close();});
 return {w,el,calls,ready,release:value=>wait.resolve(value),screen};
}
test('exact registered Magazine words and questions open while full standing is pending, with one working read',async t=>{
 const p=page(t);await tick();await tick();
 assert.match(p.el.querySelector('[data-wr-text]')?.textContent||'',/Invented saved words/);
 assert.ok(p.el.querySelector('[data-wr-question-toggle]'));
 assert.equal(p.calls.filter(c=>c.name==='magazine.working-draft.read').length,1);
 assert.deepEqual(p.calls.map(c=>c.name),['magazine.working-draft.read','magazine.article-questions','subject.standing']);
 const input=p.el.querySelector('[name=answer]'),manuscript=p.el.querySelector('[data-wr-text]'),answered=p.el.querySelector('.wr-question-answer');
 p.el.querySelector('[data-wr-question-toggle]').click();input.value='An unfinished invented answer';input.focus();input.setSelectionRange(3,8);
 const teaRecordId='6a303983-2b45-47c3-b5ec-098cab4bf63c';
 assert.equal(p.el.querySelector('[data-wr-story-heading] a'),null);
 p.release({...standing(),teaRecordId});await p.ready;await tick();await tick();
 const tea=p.el.querySelector('[data-wr-story-heading] a');
 assert.equal(tea?.href,'https://www.teajia.com/admin/compass?tab=library&entry='+teaRecordId);
 assert.equal(tea.target,'_blank');
 assert.equal(tea.rel,'noopener noreferrer');
 const press=new p.w.MouseEvent('mousedown',{bubbles:true,cancelable:true});
 tea.querySelector('svg').dispatchEvent(press);
 assert.equal(press.defaultPrevented,true,'opening the record keeps focus in the editor');
 assert.equal(p.el.querySelector('[name=answer]'),input);assert.equal(input.value,'An unfinished invented answer');assert.equal(p.w.document.activeElement,input);assert.equal(input.selectionStart,3);assert.equal(input.selectionEnd,8);
 assert.equal(p.el.querySelector('.wr-question-answer'),answered);assert.match(answered.textContent,/A saved invented answer/);
 assert.equal(p.el.querySelector('[data-wr-text]'),manuscript);assert.match(p.el.querySelector('.wr-back').textContent,/Full invented subject/);assert.match(p.el.querySelector('.wr-tabs').textContent,/Carousel/);
 assert.equal(p.calls.filter(c=>c.name==='magazine.working-draft.read').length,1);
 assert.doesNotMatch(p.el.textContent,/Edit in Magazine/);
});
for(const [label,alter]of [['selection story',r=>r.selection.storyId='mag-foreign'],['selection piece',r=>r.selection.pieceId='foreign:article'],['selection edition',r=>r.selection.edition='published'],['owner kind',r=>r.authority.kind='native'],['owner story',r=>r.authority.storyId='mag-foreign'],['owner piece',r=>r.authority.pieceId='foreign:article'],['owner part',r=>r.authority.partKey='caption'],['missing owner',r=>delete r.authority],['missing document',r=>delete r.document]]){
 test('unverified '+label+' falls back to standing before rendering',async t=>{const r=read();alter(r);const p=page(t,{answer:r});await tick();await tick();assert.equal(p.el.querySelector('[data-wr-text]'),null);assert.equal(p.calls.filter(c=>c.name==='subject.standing').length,1);});
}
for(const [label,opts]of [['ordinary native subject',{subject:'native-invented',selected:'native-invented:article'}],['omitted piece',{selected:null}],['another piece',{selected:id+':caption'}],['foreign piece',{selected:'mag-foreign:article'}]]){
 test(label+' keeps the existing standing path',async t=>{const p=page(t,opts);await tick();assert.equal(p.calls[0].name,'subject.standing');assert.equal(p.calls.filter(c=>c.name==='magazine.working-draft.read').length,0);});
}
test('a failed native owner read falls back to the existing locate path',async t=>{const p=page(t,{answer:new Error('Invented read failure')});await tick();await tick();assert.deepEqual(p.calls.map(c=>c.name),['magazine.working-draft.read','subject.standing']);assert.equal(p.el.querySelector('[data-wr-text]'),null);});
test('late standing after leaving the screen cannot hydrate a replacement screen',async t=>{const p=page(t);await tick();await tick();p.screen.unmount();p.el.innerHTML='<p>Another invented screen</p>';p.release(standing());await tick();await tick();assert.equal(p.el.textContent,'Another invented screen');});

test('a rejected quick owner read still opens through the existing standing owner and normal working read',async t=>{
 let reads=0;const p=page(t,{answer:()=>{const r=read();if(++reads===1)r.authority.storyId='mag-foreign';return r;}});
 await tick();assert.equal(p.el.querySelector('[data-wr-text]'),null);p.release(standing());await p.ready;await tick();
 assert.match(p.el.querySelector('[data-wr-text]').textContent,/Invented saved words/);assert.equal(reads,2);
});
test('foreign background forms and metadata cannot replace the verified owner navigation',async t=>{
 const p=page(t);await tick();await tick();const manuscript=p.el.querySelector('[data-wr-text]'),input=p.el.querySelector('[name=answer]');
 p.release({title:'Foreign metadata',teaRecordId:'b8331005-0c53-4311-8f29-dd31e34f9ca9',forms:[{...form,owner:{kind:'magazine',storyId:'mag-foreign',pieceId:piece}}]});await tick();await tick();
 assert.equal(p.el.querySelector('[data-wr-story-heading] a'),null);
 assert.equal(p.el.querySelector('[data-wr-text]'),manuscript);assert.equal(p.el.querySelector('[name=answer]'),input);assert.doesNotMatch(p.el.querySelector('.wr-back').textContent,/Foreign/);
});

const passage = 'The <steam> rose.';
const sourcePath = 'Workflow/1-Source/SRC - Invented.md';
const linkedQuestion = (base, file = sourcePath) => ({
 ...base, reads: [{file}], line: {said: passage}
});
const result = p => p.w.document.querySelector('[data-wr-source-result]');
const close = p => p.w.document.querySelector('dialog [data-v2-close]').click();

for (const [label, source, expected] of [
 ['unique verbatim quote', {path:sourcePath,text:'The bowls were cold.\n'+passage+'\nNext line.'}, passage],
 ['quote in header and body', {path:sourcePath,text:'---\ntitle: '+passage+'\n---\n'+passage}, passage],
 ['repeated quote', {path:sourcePath,text:passage+'\nOther: '+passage}, /more than once/],
 ['different returned path', {path:'Workflow/1-Source/Other.md',text:passage}, /source is unavailable/],
 ['missing quote', {path:sourcePath,text:'The steam was rising.'}, /changed or are missing/],
 ['only a partial word', {path:sourcePath,text:'BeforeThe <steam> rose.'}, /changed or are missing/],
 ['complete quotation among partial matches', {path:sourcePath,text:'Before'+passage+'\nThe recorded line follows.\n'+passage}, passage],
 ['missing file', {path:sourcePath,exists:false}, /source is unavailable/],
]) {
 test('review source refuses ambiguity and preserves question state: '+label, async t=>{
  const questionResponse={...questions,questions:[linkedQuestion(questions.questions[0]),questions.questions[1]]};
  const p=page(t,{questionResponse,readSource:()=>source});await tick();
  const toggle=p.el.querySelector('[data-wr-question-toggle]'),answer=p.el.querySelector('[name=answer]');
  const draft=p.el.querySelector('[data-wr-text]');
  answer.value='Words still being written';answer.setSelectionRange(3,11,'backward');
  toggle.click();await tick();
  if(typeof expected==='string'){
   const marks=result(p).querySelectorAll('mark');
   assert.ok(marks.length===1&&marks[0].textContent===expected,'only the recorded words are marked');
   assert.equal(result(p).querySelector('steam'),null,'source markup stays as literal text');
  }else{
   assert.ok(expected.test(result(p).textContent),'expected source status '+expected);
   assert.equal(result(p).querySelector('mark'),null);
  }
  close(p);
  assert.equal(result(p),null);
  assert.equal(p.el.querySelector('[data-wr-question-toggle]'),toggle);
  assert.equal(p.el.querySelector('[data-wr-text]'),draft);
  assert.equal(p.el.querySelector('[name=answer]'),answer);
  assert.equal(answer.value,'Words still being written');
  assert.deepEqual([answer.selectionStart,answer.selectionEnd,answer.selectionDirection],[3,11,'backward']);
  assert.equal(p.el.querySelector('[data-wr-question-select="0"]').getAttribute('aria-pressed'),'true');
  const paths=p.calls.filter(c=>c.name==='magazine.read').map(c=>c.input.path);
  assert.deepEqual(paths,typeof expected==='string'?[sourcePath,sourcePath]:[sourcePath],
   'a positive highlight rechecks only the exact source, while a refusal needs one read');
 });
}

test('a closed source read cannot overwrite a different question’s sheet', async t=>{
 const late=deferred(),otherPath='Workflow/1-Source/SRC - Other.md';
 const questionResponse={...questions,questions:[linkedQuestion(questions.questions[0]),linkedQuestion(questions.questions[1],otherPath)]};
 const p=page(t,{questionResponse,readSource:path=>path===sourcePath?late.promise:{path,text:'Second question context: '+passage}});
 await tick();
 p.el.querySelector('[data-wr-question-toggle]').click();
 assert.match(result(p).textContent,/Opening source/);
 close(p);
 p.el.querySelector('[data-wr-question-select="1"]').click();await tick();
 assert.ok(result(p)?.textContent.includes('Second question context'),'the second question owns the source sheet');
 late.resolve({path:sourcePath,text:'First question context: '+passage});await tick();
 assert.ok(result(p)?.textContent.includes('Second question context'),'the second question owns the source sheet');
 assert.equal(p.w.document.querySelectorAll('dialog').length,1);
 p.screen.unmount();
 assert.equal(result(p),null);
});

for(const absent of ['reads','line']){
 test('question without '+absent+' cannot borrow an anchor', async t=>{
  const first=linkedQuestion(questions.questions[0]);delete first[absent];
  const questionResponse={...questions,questions:[first,linkedQuestion(questions.questions[1])]};
  const p=page(t,{questionResponse});await tick();
  p.el.querySelector('[data-wr-question-toggle]').click();
  assert.ok(result(p).textContent.includes('no exact passage link'),'the incomplete link is explained');
  assert.equal(p.calls.some(c=>c.name==='magazine.read'),false);
  close(p);
 });
}
