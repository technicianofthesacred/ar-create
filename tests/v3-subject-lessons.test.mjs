// The pure half of what he changed (public/v3/screens/subject-lessons.js). Invented words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = f => fs.readFileSync(new URL('../public/v3/screens/' + f, import.meta.url), 'utf8'), ctx = {}; ctx.window = ctx; for (const f of ['write-ask.js', 'subject-lessons.js']) vm.runInNewContext(read(f), ctx);
const L = ctx.ArSubjectLessons, A = ctx.ArWriteAsk, esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const form = (state, more = {}) => ({kind: 'article', steps: [{id: 'check', state}], ...more});

test('the list comes when the article is checked or out, and not while he is still writing it', () => {
  assert.equal(L.finished({forms: [form('done')]}), true); assert.equal(L.finished({forms: [form('wait', {out: {on: '2026-12-15'}})]}), true);
  for (const state of ['todo', 'wait', 'flag']) assert.equal(L.finished({forms: [form(state)]}), false); assert.equal(L.finished(null), false); assert.equal(L.finished({forms: [{kind: 'instagram', out: {on: '2026-12-15'}, steps: []}]}), false);
  assert.equal(L.finished({facts: {magazine: {storyId: 'x'}}, forms: [form('done')]}), false, 'the Magazine keeps its own');
});
test('what he took out is struck through and nothing of his is; with little in common, all of it is', () => {
  assert.equal(L.struck('She ties the last knot at last.', 'She ties the last knot.', A.compare, esc).replace(/<\/?del>/g, ''), 'She ties the last knot at last.');
  assert.match(L.struck('She ties the last knot at last.', 'She ties the last knot.', A.compare, esc), /^She ties the last knot.*<del>.*at last.*<\/del>/);
  assert.equal(L.struck('A <new> dawn for craft.', 'The road takes an hour.', A.compare, esc), '<del>A &lt;new> dawn for craft.</del>'); assert.equal(L.struck('Ab.', 'Ab. And more.', null, esc), '<del>Ab.</del>');
});
test('it counts plainly, says nothing the app cannot do, and only ever asks for his own two commands', () => {
  assert.match(L.count(1), /a paragraph/); assert.match(L.count(3), /3 paragraphs/); const js = read('subject-lessons.js'), css = read('subject-lessons.css');
  assert.deepEqual([...new Set([...js.matchAll(/v2\.call\('([^']+)'/g)].map(m => m[1]))], ['voice-corrections.rewrites.get', 'voice-corrections.rewrites.post']); assert.doesNotMatch(js + css, /—|<svg|\bfetch\s*\(|rgba?\(|#[0-9a-f]{6}\b/i);
});
