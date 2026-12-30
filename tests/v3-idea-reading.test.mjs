import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

// How a long text on an idea's page is laid out (public/v3/screens/idea-reading.js). Every word is invented.
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),window={v2:{ui:{esc},shared:{}}};
vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/idea-reading.js',import.meta.url),'utf8'),{window,URL});
const R=window.v2.shared.reading,plain=v=>JSON.parse(JSON.stringify(v)),read=(title,lines,kind='words')=>plain(R.read({title,kind},lines.join('\n')));
const TALK=['# Winter Rows: Straw and Lamps','','**Interview Date:** May 2, 2024','**Interviewer:** Adrian','**Grower:** Invented','','## Full Transcript','','**Part 1: The frost**','',...[1,2,3].flatMap(n=>['**Adrian:**','Question '+n+'?','','**Grower (Older):**','Answer '+n+'.','','And more '+n+'.','']),'## Next steps','','Ask again.'];

test('an interview opens where people speak; the file’s notes before and after wait in one place, and nothing is lost',()=>{
 const r=read('SRC - Winter Rows (Straw & Lamps)',TALK);
 assert.deepEqual([r.name,r.sub,r.kind,r.date],['Winter Rows','Straw and Lamps','Interview','May 2, 2024']);
 assert.deepEqual(r.blocks[0],{heading:'The frost'});assert.deepEqual(r.blocks.slice(1,5).map(b=>b.says),['Adrian','Grower (Older)','Adrian','Grower']);assert.equal(r.blocks[2].text,'Answer 1.\n\nAnd more 1.');
 assert.match(r.about,/Interviewer/);assert.match(r.about,/Ask again\.$/);const all=JSON.stringify(r);for(const n of [1,2,3])for(const w of ['Question ','Answer ','And more '])assert.ok(all.includes(w+n));
});
test('a plain transcript is read as a conversation, one person’s lines together, and unsure names stay unsure',()=>{
 const r=read('Market visit — bags and bamboo',['Session 1 · 4 May 2026: The market','',...[1,2,3].flatMap(n=>['Speaker 1: One '+n,'','Speaker 1: Two '+n,'','Speaker 2 (guess?): Three '+n,''])]);
 assert.deepEqual([r.name,r.sub,r.kind,r.date,r.about],['Market visit','Bags and bamboo','Conversation','4 May 2026','']);assert.equal(r.blocks[1].text,'One 1\n\nTwo 1');assert.ok(r.blocks.filter(b=>/guess/.test(b.who||'')).every(b=>b.says==='Speaker 2 (guess?)'));
});
test('a text that is not a conversation keeps all its words, and a long one stops between two parts',()=>{
 const lines=['A thought: it stays.','','Another <b>one</b>.','','x'.repeat(1600),'','The last.'],r=R.read({title:'A note',kind:'words'},lines.join('\n'));
 assert.equal(r.kind,'Text');assert.equal(r.about,'');const some=R.body(r,false),all=R.body(r,true);assert.equal(some.more,true);assert.doesNotMatch(some.html,/The last/);assert.equal(all.more,false);assert.match(all.html,/The last/);assert.match(all.html,/&lt;b&gt;one/);
});
test('a web address in a note is a link and never spelled out; the research has its own',()=>{
 assert.deepEqual(plain(R.note('How a pot pours. Research when you’re ready: section 5 of https://example.com/a/b')),{html:'How a pot pours.',research:'https://example.com/a/b'});
 const n=R.note('See https://www.example.com/a?b=1&c=2, then <write>.');assert.equal(n.research,'');assert.equal(n.html,'See <a href="https://www.example.com/a?b=1&amp;c=2" target="_blank" rel="noopener">example.com</a>, then &lt;write&gt;.');assert.equal(R.note('').html,'');
});
