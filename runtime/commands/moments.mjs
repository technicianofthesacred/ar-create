// Moments (runtime/services/moments.mjs): parts of recordings Adrian marked, and the ideas that hold them. Anyone may
// read them, with the words as they are now; marking, placing and letting go is his.
export const MOMENTS_COMMANDS = Object.freeze([
  ['GET', '/api/moments', ['jobId?', 'ideaId?']],
  ['POST', '/api/moments/mark'], ['POST', '/api/moments/put'], ['POST', '/api/moments/take'], ['POST', '/api/moments/let-go'],
]);
export const MOMENTS_HUMAN_ONLY = Object.freeze(['mark', 'put', 'take', 'let-go'].map(a => 'POST /api/moments/' + a));
export const MOMENTS_BODY = Object.freeze({
  '/api/moments/mark': ['operationId', 'jobId (the recording)', 'from and to: [line, word], the first word and the last', 'words (as they read on the page)', 'ideaId? (the idea to put it in)'],
  '/api/moments/put': ['operationId', 'momentId', 'ideaId', 'before? (another moment in that idea; the end when left out)'],
  '/api/moments/take': ['operationId', 'momentId', 'ideaId'],
  '/api/moments/let-go': ['operationId', 'momentId', 'again? (true brings it back)'],
});
