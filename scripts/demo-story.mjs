// The invented demo's living page (#/story/demo-straw-over-the-rows): two invented recordings laid out as the recording
// owner keeps them, and the page turned to one of three moments through the app's own commands, as an assistant would.
//   node scripts/demo-story.mjs [spoken|research|ready]     (the running demo: AR_CREATE_URL, default http://127.0.0.1:8854)
// `npm run demo` writes the recordings before the server starts (seedStoryRecordings); `npm run demo:fill` turns the page
// to its first moment (seedStoryPage). Running this by hand turns it to another one, to look at each.
// Every word is invented: there is no Mrs. Oda, no garden and no sound in the files. Port 8841 is refused.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {markdownTranscript, readableTranscript} from '../runtime/services/magazine/outputs.mjs';
import {digest} from '../runtime/services/files.mjs';
import {assertInventedDemo} from './demo-instagram.mjs';

export const STORY_SUBJECT = 'demo-straw-over-the-rows';
const ODA = 'A morning with Mrs. Oda (invented)', NOTE = 'Walking back from the garden (invented)';
const words = text => text.split(' ').map((word, i) => ({word: ' ' + word, start: i * .4, end: i * .4 + .3, probability: .95}));
const said = (start, speaker, text) => ({start, end: start + Math.max(2, text.split(' ').length * .4), speaker, text, words: words(text), avg_logprob: -.3});
/** The two recordings. Ids are fixed so writing them twice changes nothing. */
export const STORY_RECORDINGS = [
 {id: '0d5a0001-0000-4000-8000-00000000a001', story: ODA, speakers: [{id: 'oda', name: 'Mrs. Oda'}, {id: 'adrian', name: 'Adrian'}], segments: [
  said(0, 'oda', 'Twenty days before we pick. Not nineteen. My mother counted on her fingers and so do I.'),
  said(9, 'adrian', 'And what do you do in those twenty days?'),
  said(14, 'oda', 'Nothing. Then we wait. I watch.'),
  said(19, 'oda', 'The sweetness stays inside because it has nowhere to go.'),
  said(26, 'adrian', 'In April the rows go dark. Straw is laid over the frames by hand, a little thicker every day.'),
 ]},
 {id: '0d5a0002-0000-4000-8000-00000000a002', story: NOTE, speakers: [{id: 'adrian', name: 'Adrian'}], segments: [
  said(0, 'adrian', 'I kept asking what she does in those twenty days. The answer was nothing. She watches.'),
  said(8, 'adrian', 'It tastes like something that was not rushed.'),
  said(13, 'adrian', 'She told me the sweetness stays inside because it has nowhere to go. In the dark the leaf holds on to what it would have spent on the sun.'),
  said(26, 'adrian', 'By the end the light under the straw is the colour of weak tea.'),
 ]},
];

/** Writes the two finished recordings into an invented home's data folder. Call before the server starts. */
export function seedStoryRecordings(dataDir, {at = Date.now()} = {}) {
 const dir = path.join(dataDir, 'recordings'), jobs = path.join(dir, '.transcription-jobs'), inbox = path.join(dir, 'vault/Workflow/0-Inbox');
 for (const rec of STORY_RECORDINGS) {
  const output = path.join(dir, 'Story', rec.id), raw = path.join(inbox, `RAW-${rec.id}.md`), audio = path.join(dir, 'Story', rec.id + '.wav');
  for (const p of [output, jobs, inbox]) fs.mkdirSync(p, {recursive: true});
  fs.writeFileSync(raw, 'Invented RAW. No recording exists.'); fs.writeFileSync(audio, 'Invented bytes, not sound.');
  const job = {id: rec.id, output, source: audio, raw, rawCandidateSha256: digest(fs.readFileSync(raw)), story: rec.story, language: 'en', state: 'done', transcriptReady: true, started: new Date(at).toISOString()};
  const result = {language: 'en', speakers: rec.speakers, segments: rec.segments, metadata: {review: {status: 'unreviewed'}}};
  fs.writeFileSync(path.join(jobs, rec.id + '.json'), JSON.stringify(job));
  for (const [name, value] of Object.entries({'transcript.json': JSON.stringify(result), 'transcript.md': markdownTranscript(job, result, {conversationTimestamps: true}), 'transcript.txt': readableTranscript(result)})) fs.writeFileSync(path.join(output, name), value);
 }
 return STORY_RECORDINGS.map(r => r.id);
}

const [A, B] = STORY_RECORDINGS.map(r => r.id), at = (jobId, ...indexes) => ({jobId, indexes});
const OPENING = at(B, 0), TASTE = at(B, 1), SWEET = at(B, 2), ROWS = at(A, 4), LIGHT = at(B, 3);
/** The three moments of the approved drawing: what he sees after speaking, after research, and when there is enough. */
export const MOMENTS = {
 spoken: {lines: [[OPENING], [OPENING, TASTE]], now: {kicker: 'From what you just said', question: 'Which opening sounds like you?', pick: true, panels: [
  {label: 'starts with you', ...OPENING}, {label: 'starts with the garden', ...ROWS}], hint: 'Say "A", "B", "neither", or just keep talking.'}},
 research: {lines: [[OPENING, TASTE], [OPENING, TASTE, SWEET]], now: {kicker: 'From research', question: 'The books and Mrs. Oda disagree. What do you make of it?', panels: [
  {label: 'She said, at the start of the recording', ...at(A, 0)}, {label: 'Two growers\' guides say', face: 'plain', words: 'Shade goes on for about two to three weeks, and longer in a cool spring.'}],
  hint: 'Say what you think, and it becomes part of the story. Or say "skip".'}},
 ready: {lines: [[OPENING, ROWS, SWEET], [OPENING, ROWS, LIGHT, SWEET, TASTE]], now: {kicker: 'Ready when you are', question: 'There is enough here for a carousel. Which cover feels right?', layout: 'covers', panels: [
  {label: 'her line, dark', tone: 'dark', foot: 'Straw over the rows, 1 of 7', ...at(A, 2), words: 'Then we wait.'},
  {label: 'the number, light', tone: 'light', foot: 'Straw over the rows, 1 of 7', words: 'Twenty days, not nineteen.'},
  {label: 'your line, warm', tone: 'warm', foot: 'Straw over the rows, 1 of 7', ...OPENING, words: 'She watches.'}], hint: 'Say "B, but darker", "not yet", or anything else.'},
  becomes: [
   {kind: 'post', title: 'A short post, from four of your lines', words: 'I kept asking what she does in those twenty days. The answer was nothing. She watches.\n\nIn April the rows go dark. Straw is laid over the frames by hand, a little thicker every day.\n\nIt tastes like something that was not rushed.'},
   {kind: 'video', title: 'Half a minute, in your voice and hers', clips: [OPENING, {...at(A, 0)}, {...at(A, 2)}, SWEET]}]},
};

/** Turns the demo's page to one moment, as an assistant: two turns, so the second one's new lines are marked. */
export async function seedStoryPage(base = process.env.AR_CREATE_URL || 'http://127.0.0.1:8854', {moment = 'spoken', fetch: fetchFn = fetch} = {}) {
 const origin = await assertInventedDemo(base, fetchFn), m = MOMENTS[moment]; if (!m) throw Error('Choose one of: ' + Object.keys(MOMENTS).join(', ') + '.');
 const call = async (route, body) => {
  const r = await fetchFn(origin + route, {method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', 'X-AR-Actor': 'agent:claude-code', 'X-AR-Client': 'http'}, body: body && JSON.stringify(body)});
  const v = await r.json().catch(() => ({})); if (!r.ok) throw Error(route.split('?')[0] + ': ' + r.status + ' ' + v.error); return v;
 };
 const page = () => call('/api/story-page?parentStudyId=' + STORY_SUBJECT);
 const turn = async change => { const now = await page(); return call('/api/story-page/turn', {parentStudyId: STORY_SUBJECT, operationId: crypto.randomUUID(), expectedRevision: now.revision, expectedHash: now.hash, ...change}); };
 await turn({about: 'A garden where the main work is waiting.', lines: m.lines[0], now: null, becomes: []});
 await new Promise(r => setTimeout(r, 5));
 return turn({lines: m.lines[1], now: m.now, ...(m.becomes ? {becomes: m.becomes} : {})});
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
 try { const page = await seedStoryPage(undefined, {moment: process.argv[2] || 'spoken'}); console.log('The page shows: ' + page.now.question + '\nOpen: ' + (process.env.AR_CREATE_URL || 'http://127.0.0.1:8854') + '/v3/index.html#/story/' + STORY_SUBJECT); }
 catch (e) { console.error(e.message); process.exitCode = 1; }
}
