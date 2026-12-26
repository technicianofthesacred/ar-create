// Moments (runtime/services/moments.mjs): parts of recordings Adrian marked, and the ideas that hold them. Anyone may
// read them, with the words as they are now; marking, placing and letting go is his, and so are groups of moments and the
// links between them (runtime/services/moment-groups.mjs). An assistant may suggest one, and he keeps it or not.
export const MOMENTS_COMMANDS = Object.freeze([
  ['GET', '/api/moments', ['jobId?', 'ideaId?']],
  ['POST', '/api/moments/mark'], ['POST', '/api/moments/put'], ['POST', '/api/moments/take'], ['POST', '/api/moments/let-go'],
  ['POST', '/api/moments/group'], ['POST', '/api/moments/group-put'], ['POST', '/api/moments/group-take'], ['POST', '/api/moments/group-let-go'],
  ['POST', '/api/moments/link'], ['POST', '/api/moments/unlink'], ['POST', '/api/moments/suggest'], ['POST', '/api/moments/answer'],
]);
export const MOMENTS_HUMAN_ONLY = Object.freeze(['mark', 'put', 'take', 'let-go', 'group', 'group-put', 'group-take', 'group-let-go', 'link', 'unlink', 'answer'].map(a => 'POST /api/moments/' + a));
export const MOMENTS_BODY = Object.freeze({
  '/api/moments/mark': ['operationId', 'jobId (the recording)', 'from and to: [line, word], the first word and the last', 'words (as they read on the page)', 'ideaId? (the idea to put it in)'],
  '/api/moments/put': ['operationId', 'momentId', 'ideaId', 'before? (another moment in that idea; the end when left out)'],
  '/api/moments/take': ['operationId', 'momentId', 'ideaId'],
  '/api/moments/let-go': ['operationId', 'momentId', 'again? (true brings it back)'],
  '/api/moments/group': ['operationId', 'name', 'momentId? (its first moment)', 'groupId? (gives that group a new name)'],
  '/api/moments/group-put': ['operationId', 'groupId', 'momentId', 'before?'],
  '/api/moments/group-take': ['operationId', 'groupId', 'momentId'],
  '/api/moments/group-let-go': ['operationId', 'groupId', 'again? (true brings it back)'],
  '/api/moments/link': ['operationId', 'momentId', 'otherId', 'why? (one line)'],
  '/api/moments/unlink': ['operationId', 'linkId', 'again?'],
  '/api/moments/suggest': ['operationId', 'kind: group|link|idea', 'why (one plain line he will read)', 'group: name, momentIds', 'link: momentId, otherId', 'idea: momentId, ideaId'],
  '/api/moments/answer': ['operationId', 'suggestionId', 'keep: true|false', 'again? (true asks one he said no to once more)'],
});
