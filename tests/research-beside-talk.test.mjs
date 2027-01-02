// The Research page beside the talk: joined findings, honest labels, and every part still reachable. All words here are invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../runtime/package.json',import.meta.url));
const {JSDOM}=require('jsdom');
const read=name=>fs.readFileSync(new URL('../public/document-study/'+name,import.meta.url),'utf8');
const load=(name,context={module:{exports:{}}})=>{vm.runInNewContext(read(name),context);return context.module.exports;};
const adapter=load('research-standard-adapter.js'),model=load('research-beside-talk-model.js');
const plain=value=>JSON.parse(JSON.stringify(value));

const talk={name:'SRC - River Day.md',path:'/src',role:'source',hash:'a'.repeat(64),raw:`# River Day

**Interview by:** Someone

## Full Transcript

**Adrian:**
[00:00:10] The river froze every winter when I was small. Like my uncle used to say: cold makes honest people.

**Rosa:**
[00:01:00] They had a word for thin ice, "glass bread," and the whole town used it. It was probably a silly name.

**Adrian:**
[00:02:00] I never went back.

**Rosa:**
[00:03:00] Nor did I.

**Adrian:**
[00:04:00] And the bridge was gone.

**Rosa:**
[00:05:00] The boats came at dawn.`};
const research={name:'RESEARCH - River Day.md',path:'/research',role:'research',hash:'b'.repeat(64),raw:`# Research
Verified 2026-03-02 by hand.
## 1. Claims
### Facts
- **R1** Adrian 00:10, the river froze every winter · confirmed · usable · ice records run for ninety years · example.org ice table (strong)
- **R1b** thinner ice after the dam · mixed · qualified (one local page) · example.com dam page (lead)
- **R2** Rosa 01:00, a word for thin ice, "glass bread" · corrected · qualified · the word named the bread, not the ice · example.net words (lead)
- **R3** Adrian 04:00, the bridge fell in one night · unconfirmed · held back · no record of a date · example.com bridge (lead)
### Opinions (stay as quotes)
- Rosa 05:00, boats at dawn were the best sight (context: a view many share)
### Wisdom
- **W1** Adrian 00:10, "cold makes honest people"
## 3. Wisdom
- **W1** to trace: ask the uncle's family
## 4. Speaker check
Rosa:
- **S1** 01:00 "They had a word for thin ice, 'glass bread'" · corrected fact · say it right in narration (R2)
- **S2** 01:00 "probably a silly name" · a little dismissive · keep her "probably"
`};
const records=[talk,research];
const build=()=>plain(model.build({points:adapter.parse(records).points,units:adapter.talk(records),checked:model.checkedOn(records)}));

test('a time under a name opens the turn even when its words hold a colon',()=>{
 const units=adapter.talk(records);
 assert.equal(units.length,6);assert.match(units[0].text,/^The river froze/);assert.equal(units[0].speaker,'Adrian');
});
test('repeated findings join into one, and none of their words are lost',()=>{
 const {findings}=build();
 assert.deepEqual(findings.map(f=>f.ids.length),[2,2,1,1,2,1]);
 const word=findings.find(f=>/glass bread/.test(f.title));
 assert.equal(word.status,'Needs a fix');assert.match(word.found.join(' '),/named the bread/);assert.match(word.todo.join(' '),/Say it right in narration\./);
 assert.match(findings[0].found.join(' '),/Thinner ice after the dam\. One local page\./);
 const shown=new Set(findings.flatMap(f=>f.ids));for(const p of adapter.parse(records).points)assert.ok(shown.has(p.id),p.title);
});
test('the label is the record’s own verdict, grouped by what has to be done',()=>{
 const {findings,groups,checked}=build();
 assert.deepEqual(findings.map(f=>[f.status,f.group]),[['Holds up','ok'],['Needs a fix','off'],['No proof found','off'],['Rosa’s view','ok'],['To trace','follow'],['A little dismissive','share']]);
 assert.deepEqual(groups.map(g=>g.count),[2,1,1,2].map((_,i)=>findings.filter(f=>f.group===groups[i].key).length));
 assert.equal(checked,'2 March 2026');
 const undeclared=plain(model.build({points:adapter.parse([{...research,raw:'# Research\n## 1. Claims\n- A fact with nothing recorded beside it\n'}]).points}));
 assert.equal(undeclared.findings[0].status,'Not checked yet');
});
test('each finding sits at its turn with the line it is about, whatever the quote marks',()=>{
 const {findings,turns}=build(),line=id=>{for(const t of turns)for(const m of t.marks)if(m.id===id)return t.text.slice(m.from,m.to);};
 const word=findings.find(f=>/glass bread/.test(f.title));assert.equal(word.turn,1);assert.match(line(word.id),/^They had a word for thin ice, "glass bread/);
 assert.equal(line(findings.find(f=>f.status==='To trace').id),'cold makes honest people');
 for(const t of turns)for(let i=1;i<t.marks.length;i++)assert.ok(t.marks[i].from>=t.marks[i-1].to);
});
test('a source keeps its name and says its grade in plain words',()=>{
 assert.deepEqual(plain(model.source('example.com dam page (lead)')),{name:'example.com dam page',grade:'a lead, not a final source',link:'example.com'});
 assert.equal(model.source('an old book').link,'');
});

function page({bindings=[],planReady=false,source=talk.raw}={}){
 const records=[{...talk,raw:source},research];
 const dom=new JSDOM('<!doctype html><body><div id="app"><main id="workspace"></main></div></body>',{runScripts:'outside-only',url:'http://127.0.0.1/'}),w=dom.window,calls=[];
 const points=plain(adapter.parse(records).points);
 w.matchMedia=()=>({matches:false});w.current=()=>w.project;w.project={id:'hk',view:'record',viewedStage:3,title:'River Day'};
 w.ResearchStandardAdapter=adapter;w.ResearchBesideTalkModel=model;
 w.ResearchStandard={talk:()=>({points,records,key:'one'}),plan:(id,pointId)=>({ready:planReady,bindings,needsDraft:!planReady,bindingId:'b',saved:'',narration:'',anchorId:'',paragraphs:planReady?[{id:'p1',text:'First words'}]:[],reason:planReady?'':'There is no text to add this to yet. Start one first.'}),setPlan:(...a)=>calls.push(['plan',...a]),selectPart:()=>{},snapshot:()=>({scope:{projectId:'hk'}}),decide:async v=>{calls.push(['decide',v]);}};
 const ws=w.document.getElementById('workspace'),old=()=>{ws.innerHTML=`<div class="research-standard">${points.map(p=>`<section data-research-point="${p.id}"><section class="research-work-tools"><button data-research-work-tool="depth"></button><button data-research-ask-point></button><div class="research-work-panel"></div></section></section>`).join('')}</div>`;for(const b of ws.querySelectorAll('[data-research-ask-point]')){const panel=b.parentElement.querySelector('.research-work-panel');b.onclick=()=>{panel.append('asked');calls.push(['ask',b.closest('[data-research-point]').dataset.researchPoint]);};}};
 old();w.eval(read('research-beside-talk.js'));w.researchBesideTalk.sync();
 const $=s=>w.document.querySelector(s),$$=s=>[...w.document.querySelectorAll(s)];
 return {w,ws,old,calls,$,$$,click:s=>(typeof s==='string'?$(s):s).click(),points};
}
test('one finding is open at a time, a filter shows only its own, and the way back is on the page',()=>{
 const p=page();
 assert.equal(p.$$('.rbt-note').length,6);assert.equal(p.$$('.rbt-note.open').length,1);assert.match(p.$('.rbt-note.open').textContent,/glass bread/);
 p.click(p.$$('.rbt-head')[0]);assert.equal(p.$$('.rbt-note.open').length,1);assert.match(p.$('.rbt-note.open').textContent,/Holds up/);
 p.click('[data-rbt-filter=share]');assert.equal(p.$$('.rbt-note').length,1);assert.match(p.$('.rbt-note.open').textContent,/dismissive/);
 p.click('[data-rbt-more]');assert.ok(p.ws.classList.contains('rbt-more'));assert.ok(p.$('.research-standard'));p.click('[data-rbt-more]');assert.ok(!p.ws.classList.contains('rbt-more'));
});
test('a redraw of the page keeps the open finding, and leaving Research puts the page away',()=>{
 const p=page();p.click(p.$$('.rbt-head')[0]);p.old();p.w.researchBesideTalk.sync();
 assert.match(p.$('.rbt-note.open').textContent,/Holds up/);
 p.w.project={...p.w.project,viewedStage:4};p.w.researchBesideTalk.sync();assert.equal(p.$('.rbt'),null);assert.ok(!p.ws.classList.contains('rbt-on'));
});
test('the plan is saved only by a press, through its own owner, for the finding that is open',async()=>{
 const p=page({planReady:true});p.click('[data-rbt-mode=use]');assert.deepEqual(p.calls,[]);
 const words=p.$('[data-rbt-narration]');words.value='My way';words.dispatchEvent(new p.w.Event('input',{bubbles:true}));
 p.click('[data-rbt-decide=include]');await new Promise(r=>setTimeout(r));
 const saved=p.calls.find(c=>c[0]==='decide')[1];assert.equal(saved.decision,'include');assert.equal(saved.pointId,p.points.find(x=>x.label==='R2').id);assert.match(p.$('.rbt-note.open').textContent,/Your text is unchanged/);
});
test('with no text to add to, the page says so and offers the way there',()=>{
 const p=page();p.click('[data-rbt-mode=use]');assert.match(p.$('.rbt-work').textContent,/no text to add this to yet/);assert.ok(p.$('[data-research-open-draft]'));assert.equal(p.$('[data-rbt-decide]'),null);
});
test('asking borrows the question tool and gives it back',()=>{
 const p=page();p.click('[data-rbt-mode=ask]');assert.match(p.$('.rbt-work').textContent,/asked/);
 p.click('[data-rbt-mode=ask]');assert.equal(p.$('.rbt-work'),null);assert.equal(p.$$('.research-work-tools .research-work-panel').length,p.points.length);
});
test('another part of the app can open a finding by any of the records joined into it',()=>{
 const p=page(),s1=p.points.find(x=>x.label==='S1');p.click('[data-rbt-filter=share]');assert.equal(p.w.researchBesideTalk.open(s1.id),true);assert.match(p.$('.rbt-note.open').textContent,/glass bread/);assert.equal(p.w.researchBesideTalk.open('nothing'),false);
});
test('words from a record are shown as words, never run',()=>{
 const html=read('research-beside-talk.js');assert.doesNotMatch(html,/—/);
 const bad=plain(model.build({points:adapter.parse([{...research,raw:'# Research\n## 1. Claims\n- **R1** <img src=x onerror=1> · confirmed · usable · fine\n'}]).points}));assert.match(bad.findings[0].title,/<img/);assert.match(html,/esc\(f\.title\)/);
});
test('a question goes to the text the page has chosen, even before that text is opened in Write',async()=>{
 const dom=new JSDOM('<div id="host"></div>',{runScripts:'outside-only'}),w=dom.window,urls=[];
 w.eval(read('research-discussion.js'));w.ResearchStandard={plan:(id,pointId)=>id==='hk'&&pointId==='p1'?{bindingId:'text-1'}:null};
 const input=w.document.createElement('textarea'),open=pointId=>w.ArResearchDiscussion.mount(w.document.getElementById('host'),{request:{scope:{projectId:'hk',outputId:'text-1',revision:'r'},pointId},title:'Ice',origin:{recordPath:'/r',recordHash:'a'.repeat(64),originalText:'Ice'},assertCurrent(){},input,api:async url=>{urls.push(url);throw Error('stop');}});
 const first=open('p1');await new Promise(r=>setTimeout(r));assert.match(urls[0],/study\/research\?bindingId=text-1&parentStudyId=hk/);first.destroy?.();
 urls.length=0;open('p2');await new Promise(r=>setTimeout(r));assert.match(urls[0],/first-flow\/binding/);
});
test('a long turn is shown in short paragraphs, cut only between sentences, with every word kept',()=>{
 const text='The river froze every winter when I was small, and we crossed it on foot to reach the school on the other side. My uncle carried the lamp for us. He said, "Walk slowly. Listen to the ice. It will tell you when to stop, and if it says nothing at all then it is thick enough to carry a horse and a cart and all of us besides." We believed him every time. Nobody ever fell in, although the older boys liked to say that they had, and the teacher marked us late all the same. I still think of that lamp when the evenings turn cold, and of his hand.';
 const from=text.indexOf('We believed'),to=text.indexOf('fell in')+7,cuts=plain(model.breaks(text,[{from,to}]));
 assert.ok(cuts.length>=1);
 for(const at of cuts){assert.match(text.slice(0,at),/[.!?]"?\s$/);assert.ok(at<=from||at>=to,'never inside a marked line');assert.equal((text.slice(0,at).match(/"/g)||[]).length%2,0,'never inside a quotation');}
 assert.deepEqual(plain(model.breaks('A short answer. Nothing more.')),[]);
 const long=talk.raw.replace('I never went back.',text),p=page({source:long}),shown=p.$$('.rbt-said').map(n=>[...n.querySelectorAll('p')]).find(ps=>/river froze every winter when I was small, and/.test(ps[0].textContent));
 assert.ok(shown.length>1);assert.equal(shown.map(n=>n.textContent.trim()).join(' '),text);
});
