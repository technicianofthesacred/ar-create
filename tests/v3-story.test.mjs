// The pure half of the living page (public/v3/screens/story.js): what it says about new lines, his answers and the bar.
// Invented words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../public/v3/screens/' + f, import.meta.url), 'utf8'), load = f => {const c = {}; c.window = c; vm.runInNewContext(read(f), c); return c;};
const S = load('story.js').ArStory, NOW = new Date(2026, 11, 16, 15);

test('the story says what is new and since when, or how long it is', () => {
  assert.equal(S.sinceWords(new Date(2026, 11, 16, 9).toISOString(), NOW), 'since earlier today'); assert.equal(S.sinceWords(new Date(2026, 11, 15, 23).toISOString(), NOW), 'since yesterday');
  assert.equal(S.sinceWords(new Date(2026, 11, 12).toISOString(), NOW), 'since 12 December'); assert.equal(S.sinceWords(null, NOW), ''); assert.equal(S.sinceWords('never', NOW), '');
  assert.equal(S.storyNote({fresh: ['a', 'b'], since: new Date(2026, 11, 16, 9).toISOString(), words: 40}, NOW), '2 new lines since earlier today'); assert.equal(S.storyNote({fresh: ['a'], since: null, words: 9}, NOW), '1 new line');
  assert.equal(S.storyNote({fresh: [], words: 212}, NOW), '212 words'); assert.equal(S.storyNote({fresh: [], words: 1}, NOW), '1 word'); assert.equal(S.storyNote({fresh: [], words: 0}, NOW), '');
});
test('the one thing says where it comes from, and each answer is said as it is', () => {
  assert.equal(S.kickerOf({kicker: 'From research', layout: 'words'}), 'From research'); assert.equal(S.kickerOf({layout: 'covers'}), 'Ready when you are'); assert.equal(S.kickerOf({layout: 'ask'}), 'For you');
  assert.equal(S.answerWords({choice: 'B'}), 'You chose B.'); assert.equal(S.answerWords({skipped: true}), 'You skipped this.');
  assert.equal(S.answerWords({recording: 'x', heard: {state: 'written', words: 'A, but darker.'}}), 'You said: “A, but darker.”'); assert.match(S.answerWords({recording: 'x', heard: {state: 'writing'}}), /being written out/);
  assert.match(S.answerWords({recording: 'x', heard: {state: 'saved'}}), /kept; it is not written out yet/); assert.match(S.answerWords({recording: 'x', heard: {state: 'failed'}}), /could not be written out/); assert.match(S.answerWords({recording: 'x', heard: {state: 'written', words: ''}}), /nothing could be made out/);
});
test('the bar says one thing: listening, keeping, what it heard, or that only he speaks here', () => {
  assert.match(S.barWords({rec: {state: 'idle'}, human: true}), /Nothing else on the page needs pressing/); assert.match(S.barWords({rec: {state: 'recording'}, human: true}), /Press Stop/); assert.match(S.barWords({rec: {state: 'saving'}, human: true}), /Keeping/);
  assert.equal(S.barWords({rec: {state: 'idle', problem: 'No microphone was found.'}, last: {heard: {state: 'saved'}}, human: true}), 'No microphone was found.'); assert.match(S.barWords({rec: {state: 'idle'}, last: {heard: {state: 'written', words: 'Neither.'}}, human: true}), /You said: “Neither\.”/);
  assert.match(S.barWords({rec: {state: 'idle'}, human: false}), /Only Adrian speaks here/);
});
test('what it has become is said plainly, and who put it together', () => {
  assert.equal(S.becomeNote({kind: 'video', clips: [1, 2, 3, 4], seconds: 27}), '4 clips, 0:27 in all'); assert.equal(S.becomeNote({kind: 'post', words: 'She watches. It waits.'}), '4 words'); assert.equal(S.becomeNote({kind: 'article'}), '');
  assert.deepEqual(['agent:claude-code', 'agent:chatgpt', 'human:adrian', 'cron:nightly'].map(S.whoWords), ['Claude', 'ChatGPT', 'you', 'an assistant']); assert.equal(S.clock(95), '1:35');
  assert.equal(S.audioName(new Date(2026, 11, 16, 9, 5, 7), 'audio/mp4'), 'Spoken 2026-12-16 09.05.07.m4a');
});
test('the page knows three commands, sends a recording through the app\'s own door, and keeps to the app\'s tokens', () => {
  const js = read('story.js'), css = read('story.css');
  assert.deepEqual([...new Set([...js.matchAll(/v2\.call\('([^']+)'/g)].map(m => m[1]))].sort(), ['story-page', 'story-page.answer', 'subject.standing']); assert.match(js, /v2\.upload\(blob,/);
  assert.doesNotMatch(js + css, /—|\bfetch\s*\(|localStorage|rgba?\(|#[0-9a-f]{3,8}\b|font-size:\s*\d/i);
  for (const rule of css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map(r => r.trim()).filter(r => r && !r.startsWith('@') && r.includes('{'))) {const sel = rule.slice(0, rule.indexOf('{')).trim(); if (/^(\d+%|from|to)$/.test(sel)) continue; assert.match(sel, /^(\.v2-page)?\.st3\b/, 'every rule starts with .st3: ' + sel);}
});
