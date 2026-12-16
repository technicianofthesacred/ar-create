// The pure half of Check's two sentences (public/v3/screens/check-words.js): which quoted words a finding is about, what was
// said nearest to them, which words differ, and when nothing is near enough to show. Then what he keeps as he wrote it
// (runtime/services/study-draft-checks.mjs), and a quote of two lines in a row. Invented words only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {createStudyDraftChecks} from '../runtime/services/study-draft-checks.mjs';
import {transcriptLines} from '../runtime/services/study-quote-links.mjs';
import {withActor} from '../runtime/services/actor.mjs';
import {digest} from '../runtime/services/files.mjs';
const ctx = {}; ctx.window = ctx; vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/check-words.js', import.meta.url), 'utf8'), ctx);
const {quoteAt, beside, tokens, KEEPS} = ctx.ArCheckWords, plain = v => JSON.parse(JSON.stringify(v));
const LINES = [['Mrs. Oda', 'The straw goes on twenty days before we pick. Not nineteen.'], ['Adrian', 'And if the rain comes early?'], ['Mrs. Oda', 'Then we wait.'], ['Mrs. Oda', 'You cannot hurry a leaf that is wet.']];
const job = randomUUID(), mark = (i, [who, words]) => `<!-- ar-segment:${job}:${i} -->\n**${who} [00:00:${String(i * 10).padStart(2, '0')}–00:00:${String(i * 10 + 6).padStart(2, '0')}]:** ${words}`;
const raw = '# A talk\n\n' + LINES.map((l, i) => mark(i, l)).join('\n\n') + '\n', recording = {jobId: job, id: 'talk', title: 'A talk', lines: transcriptLines(raw)};
const shown = (text, list) => {let at = 0, out = ''; for (const m of list) {out += text.slice(at, m.from) + '[' + text.slice(m.from, m.to) + ']'; at = m.to;} return out + text.slice(at);};
const pair = quote => {const b = beside(quote, [recording]); return b && [shown(quote, b.mineMarks), shown(b.text, b.saidMarks)];};

test('one changed word is marked on both sides, and nothing else is', () => {
  assert.deepEqual(pair('The straw goes on thirty days before we pick.'), ['The straw goes on [thirty] days before we pick.', 'The straw goes on [twenty] days before we pick']);
  assert.deepEqual(pair('the straw goes on, TWENTY days, before they pick'), ['the straw goes on, TWENTY days, before [they] pick', 'The straw goes on twenty days before [we] pick'], 'capitals and punctuation are not differences, as in the check itself');
});
test('a word added is marked on his side only, a word left out on the recording’s only, and neighbours are one mark', () => {
  assert.deepEqual(pair('You really cannot hurry a leaf that is wet'), ['You [really] cannot hurry a leaf that is wet', 'You cannot hurry a leaf that is wet']);
  assert.deepEqual(pair('You cannot hurry a leaf that wet'), ['You cannot hurry a leaf that wet', 'You cannot hurry a leaf that [is] wet']);
  assert.deepEqual(pair('You cannot hurry some old leaf that is wet'), ['You cannot hurry [some old] leaf that is wet', 'You cannot hurry [a] leaf that is wet']);
});
test('two lines of one voice are one sentence beside his, tied line by line; two voices are never run together', () => {
  const quote = 'Then we wait. You must not hurry a leaf that is wet', b = beside(quote, [recording]);
  assert.equal(b.text, 'Then we wait. You cannot hurry a leaf that is wet'); assert.deepEqual([b.speaker, b.start, b.end], ['Mrs. Oda', 20, 36]);
  assert.deepEqual(plain(b.ties.map(t => [t.quote, raw.slice(t.line.from + t.at, t.line.from + t.at + t.quote.length), b.text.slice(t.within, t.within + t.quote.length)])), [['Then we wait.', 'Then we wait.', 'Then we wait.'], ...[['You cannot hurry a leaf that is wet']].map(([x]) => [x, x, x])]);
  const across = beside('Not nineteen. And if the rain comes early', [recording]); assert.equal(across.speaker, 'Adrian'); assert.equal(across.text, 'And if the rain comes early');
});
test('a sentence that nobody said has nothing beside it: no likeness is guessed', () => {
  for (const q of ['The kettle sings before the guests arrive.', 'Never', 'The road goes over a hill', 'we']) assert.equal(beside(q, [recording]), null, q);
  assert.equal(beside('The straw goes on thirty days', []), null);
});
test('the quoted words are found once, whole, inside quote marks, or not at all', () => {
  const long = 'One two three. ' + 'Four five six. '.repeat(12), text = 'She said “' + long.trim() + '” and left.';
  assert.equal(quoteAt(text, long.slice(0, 140), true).text, long.trim(), 'a long quote is named by its beginning and compared whole');
  assert.equal(quoteAt('She said “we wait … and wait” twice.', 'we wait', false).text, 'we wait');
  assert.equal(quoteAt('“we wait” and “we wait”', 'we wait'), null); assert.equal(quoteAt('He thought: we wait here.', 'we wait'), null, 'words outside quote marks are his own'); assert.equal(quoteAt('“Then” we wait.', 'we wait'), null);
  assert.deepEqual(plain(tokens('Don’t — wait!').map(t => t.w)), ["don't", 'wait']); assert.equal(KEEPS('It is *hers*'), false); assert.equal(KEEPS('It is hers.'), true);
});

const human = {actor: 'human:adrian', client: 'ui'}, agent = {actor: 'agent:codex', client: 'cli'};
function fixture(t, words) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kept-quotes-')); t.after(() => fs.rmSync(dir, {recursive: true, force: true})); const file = path.join(dir, 'talk.md'); fs.writeFileSync(file, raw);
  const scope = {bindingId: randomUUID(), parentStudyId: 'invented-garden'}; let said = words;
  const drafts = {read: async () => ({binding: {id: scope.bindingId, parentStudyId: scope.parentStudyId}, raw: said, expected: {workflow: {draft: digest(said)}}, projection: said.split('\n\n').map((r, i) => ({id: 'p' + i, raw: r, words: r, blockHash: digest(r)})), context: {records: []}, addedSources: {records: [{id: 'talk', role: 'source', added: true, copiedPath: file, copiedHash: digest(raw)}]}})};
  const checks = createStudyDraftChecks({dataDir: dir, drafts}), run = async () => checks.run({...scope, operationId: randomUUID(), expected: (await drafts.read()).expected});
  return {dir, scope, checks, run, change: w => {said = w;}, keep: (who, record, issueId, keep = true) => withActor(who, () => checks.keep({...scope, operationId: randomUUID(), checkId: record.checkId, issueId, keep}))};
}
test('a quote of two lines said one after the other is found: the app’s own markers between them are not words', async t => {
  const f = fixture(t, '“Then we wait. You cannot hurry a leaf that is wet.”'), r = await f.run(); assert.equal(r.status, 'checked'); assert.deepEqual(r.issues, []);
  f.change('“Then we wait. You must not hurry a leaf that is wet.”'); assert.equal((await f.run()).status, 'needs-review');
});
test('a quote he keeps stays kept through the next check, until he changes it or looks at it again; the check itself is never rewritten', async t => {
  const one = '“The straw goes on thirty days before we pick.”', two = '“You must hurry a leaf.”', f = fixture(t, one + '\n\n' + two), r = await f.run(); assert.equal(r.issues.length, 2); const mine = r.issues.find(i => /thirty/.test(i.message));
  const kept = await f.keep(human, r, mine.id); assert.deepEqual(kept.issues.map(i => !!i.kept), r.issues.map(i => i === mine)); assert.equal(kept.issues.find(i => i.kept).kept.by, 'human:adrian'); assert.equal(kept.status, 'needs-review');
  const files = fs.readdirSync(path.join(f.dir, 'study-draft-checks'), {recursive: true}).filter(n => n.endsWith(r.checkId + '.json')); assert.doesNotMatch(fs.readFileSync(path.join(f.dir, 'study-draft-checks', files[0]), 'utf8'), /"kept"/);
  f.change(one + '\n\n' + two + '\n\nA plain line.'); const next = await f.run(); assert.equal(next.issues.filter(i => i.kept).length, 1, 'not asked again after another check');
  const open = await f.keep(human, next, next.issues.find(i => i.kept).id, false); assert.equal(open.issues.filter(i => i.kept).length, 0); await f.keep(human, next, mine.id); f.change(one.replace('thirty', 'forty') + '\n\n' + two); assert.equal((await f.run()).issues.filter(i => i.kept).length, 0, 'changed words are looked at afresh');
});
test('only Adrian keeps a quote, only against the check he read, and only a quote', async t => {
  const f = fixture(t, '“The straw goes on thirty days before we pick.”'), r = await f.run(), id = r.issues[0].id;
  await assert.rejects(f.keep(agent, r, id), e => e.status === 403); await assert.rejects(f.keep(human, r, 'split-1'), /not a quote/); await assert.rejects(f.keep(human, {checkId: randomUUID()}, id), /changed since you read/);
  f.change('“The straw goes on thirty days before we pick.” Yes.'); await assert.rejects(f.keep(human, r, id), e => e.status === 409); assert.equal((await f.checks.read(f.scope)).issues.some(i => i.kept), false);
});
