// Which step is the one that needs him, what a finished one shows, and which are named as done somewhere else.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const made = {module: {exports: {}}}; made.globalThis = made;
vm.runInNewContext(fs.readFileSync(new URL('../public/v3/screens/subject-steps.js', import.meta.url), 'utf8'), made);
const S = made.module.exports, plain = v => JSON.parse(JSON.stringify(v));
const step = (id, state, note = '', name = id) => ({id, state, note, name}), article = {kind: 'article'}, plan = {kind: 'instagram'};
const ids = list => [...list].map(s => s.id);

test('the step the app names is the one, when it can be done here', () => {
  const steps = [step('have', 'done'), step('facts', 'todo'), step('dish', 'todo'), step('words', 'done'), step('photos', 'flag'), step('check', 'next')];
  assert.equal(S.choose(steps, article, {place: true, next: {step: 'check'}}).id, 'check');
  assert.equal(S.choose(steps, article, {place: true}).id, 'photos', 'with none named, what is flagged comes first');
  assert.equal(S.choose(steps, article, {}).id, 'check', 'photographs have no place of their own here');
});
test('a step done somewhere else is never the one, and is named apart', () => {
  const steps = [step('facts', 'next'), step('publish', 'todo'), step('yes', 'wait')], w = S.weigh(steps, article, {next: {step: 'facts'}});
  assert.equal(w.now.id, 'publish', 'saying it is out is done here'); assert.deepEqual([ids(w.later), ids(w.away)], [['yes'], ['facts']]);
  const story = S.weigh([step('publish', 'todo'), step('facts', 'todo'), step('photos', 'flag'), step('check', 'flag', '1 thing to look at'), step('yes', 'todo')], article, {magazine: true, place: true});
  assert.equal(story.now.id, 'check'); assert.deepEqual(ids(story.away), ['publish', 'facts', 'photos', 'yes']);
});
test('every step is in exactly one place, and nothing waiting is offered', () => {
  const steps = ['transcript', 'facts', 'dish', 'words', 'photos', 'check', 'yes', 'publish', 'story', 'slides', 'posttext'];
  for (const form of [null, article, plan, {kind: 'post'}]) for (const state of ['done', 'next', 'flag', 'todo', 'wait', 'unknown']) for (const o of [{}, {magazine: true}, {place: true, drawn: true, hears: 2}, {held: true}]) {
    const all = steps.map(id => step(id, state)), w = S.weigh(all, form, o), where = [...(w.now ? [w.now.id] : []), ...ids(w.done), ...ids(w.later), ...ids(w.away)];
    assert.deepEqual(where.sort(), [...steps].sort(), JSON.stringify([form, state, o])); if (['wait', 'unknown', 'done'].includes(state) || o.held) assert.equal(w.now, null);
  }
});
test('a check on file whose count is not on record is still offered when it is what comes next', () => {
  const steps = [step('check', 'unknown')];
  assert.equal(S.choose(steps, article, {next: {step: 'check'}}).id, 'check'); assert.equal(S.choose(steps, plan, {next: {step: 'check'}}), null);
});
test('the card says what is asked and its button names what it opens', () => {
  assert.deepEqual(plain(S.card(step('check', 'flag', '1 thing to look at', 'Check'))), {title: 'Check', body: '1 thing to look at.', go: 'See what Check found'});
  assert.equal(S.card(step('transcript', 'flag', '2 words to confirm')).go, 'Hear the words');
  assert.match(S.card(step('photos', 'todo'), article, {photos: 4}).body, /^You have 4 photographs, and none is placed yet\.$/);
  for (const id of ['transcript', 'dish', 'form', 'words', 'photos', 'check', 'slides', 'posttext', 'yes']) for (const state of ['flag', 'next', 'todo']) {const c = S.card(step(id, state, '3 of something', 'A name'), article, {}); assert.match(c.body, /[.?!]$/, id); assert.doesNotMatch(c.go, /^(Open|Go|Next)$/, id); assert.doesNotMatch(c.body + c.go, /undefined|—/);}
});
test('a finished step shows its result, his own sentence as his own', () => {
  assert.deepEqual(plain(S.result(step('dish', 'done', 'Named on the board', 'Name the dish'), {sentence: 'What patience tastes like.'})), {title: 'The dish', words: 'What patience tastes like.'});
  assert.equal(S.result(step('check', 'done', 'Checked', 'Check')).say, 'Checked, nothing to look at.'); assert.equal(S.result(step('words', 'done', '78 words', 'The words')).say, '78 words.');
});
test('under the cards a step is named as a button names it, and a heading writes the Article as the app does', () => {
  const names = Object.fromEntries([['dish', 'Name the dish'], ['check', 'Check'], ['photos', 'Photographs in the article'], ['transcript', 'The transcript'], ['facts', 'The facts'], ['publish', 'Publish'], ['yes', 'Their yes']].map(([id, name]) => [id, S.label(step(id, 'todo', '', name))]));
  assert.deepEqual(names, {dish: 'Name the dish', check: 'Check', photos: 'Photographs', transcript: 'The transcript', facts: 'The facts', publish: 'Publishing', yes: 'Their yes'});
  assert.equal(S.label(step('words', 'todo', '', 'The words on the slides')), 'The words on the slides'); assert.equal(S.label(step('other', 'todo', '', 'A new step')), 'A new step');
  assert.equal(S.title(step('photos', 'todo', '', 'Photographs in the article')), 'Photographs in the Article'); assert.equal(S.title(step('photos', 'todo', '', 'The picture')), 'The picture');
  assert.equal(S.card(step('photos', 'todo', '', 'Photographs in the article'), article, {photos: 4}).title, 'Photographs in the Article');
});
test('an opened step says what it is for in one sentence, and promises photographs only where they can be chosen', () => {
  assert.equal(S.about(step('photos', 'todo'), article, {place: true}), 'Choose the photographs that go in the Article. You place them among the words next.');
  assert.equal(S.about(step('photos', 'todo'), {kind: 'post'}, {place: true}), 'Choose the photographs that go in this piece.'); assert.equal(S.about(step('photos', 'todo'), article, {}), '');
  assert.equal(S.about(step('transcript', 'done'), article), ''); assert.equal(S.about(step('facts', 'todo'), article), '');
  for (const id of ['dish', 'yes']) assert.match(S.about(step(id, 'todo'), article), /[.?]$/);
});
test('the first draft of a Magazine story cannot be started here; once there are words they are opened here', () => {
 assert.equal(S.here(step('words', 'next'), article, {magazine: true}), false); assert.equal(S.here(step('words', 'done'), article, {magazine: true}), true); assert.equal(S.here(step('words', 'next'), article), true);
});
test('a piece that is out with words changed since its check is behind; one that is not out, or still checked, is not', () => {
 const out = {...article, out: {where: 'x'}}; assert.equal(S.behind([step('check', 'flag')], out), true); assert.equal(S.behind([step('check', 'done')], out), false); assert.equal(S.behind([step('check', 'flag')], article), false); assert.equal(S.behind(), false);
});

test('a piece whose yes was given to another piece asks for its own, in one plain sentence', () => {
 const c = S.card({id: 'yes', name: 'Your yes', state: 'todo', note: 'Not given for this piece yet'}, {kind: 'instagram', name: 'Carousel'});
 assert.deepEqual([c.body, c.go], ['Your earlier yes was for another piece. This one waits for its own.', 'Give your yes']);
});
