// The living page of a subject (runtime/services/story-page.mjs): what the story is about, the one thing now, the story so
// far in his words, and what it has become. Anyone may read it. An assistant turns the page; only Adrian answers it.
export const STORY_PAGE_COMMANDS = Object.freeze([
  ['GET', '/api/story-page', ['parentStudyId']],
  ['POST', '/api/story-page/turn'],
  ['POST', '/api/story-page/answer'],
]);
/** What he chooses, says or skips is his. */
export const STORY_PAGE_HUMAN_ONLY = Object.freeze(['POST /api/story-page/answer']);
/** Body fields, shown in /api/capabilities. */
export const STORY_PAGE_BODY = Object.freeze({
  '/api/story-page/turn': ['parentStudyId', 'operationId', 'expectedRevision (0 for a new page)', 'expectedHash (from the read)', 'about? (one line)', 'lines?:[{jobId,indexes,words?}|{words,dictated:true}, quote?] (the whole story in order: each line is a place in a recording, or his exact words carried in)', 'now?:{kicker?,question,layout?:ask|words|covers|clips,pick?,panels?:[{label?,words?,jobId?,indexes?,face?:voice|plain,tone?:dark|light|warm,foot?}],hint?} or null', 'becomes?:[{id?,kind:post|carousel|article|video|other,title,words?,link?,clips?:[{jobId,indexes,words?}]}] (all of it)'],
  '/api/story-page/answer': ['parentStudyId', 'operationId', 'momentId? (the thing answered)', 'one of: choice (a panel key), recording (the Library source he just spoke), skip:true'],
});
