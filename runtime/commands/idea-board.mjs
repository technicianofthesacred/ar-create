// The idea board (runtime/services/idea-board.mjs): every idea for an article, a reel or an Instagram post, by lane.
// An idea's own name, note, forms, series and photos are changed with research-topics.save; these place it on the board.
export const IDEA_BOARD_COMMANDS = Object.freeze([
  ['GET', '/api/ideas', []],
  ['POST', '/api/ideas/add'], ['POST', '/api/ideas/move'], ['POST', '/api/ideas/place'], ['POST', '/api/ideas/link'],
]);
export const IDEA_BOARD_BODY = Object.freeze({
  '/api/ideas/add': ['operationId', 'words (his exact words, never paraphrased) or sourceId (a Library source that holds them)', 'name? (a short title)', 'note? (one line on the angle)', 'stream? (Tea or Art)', 'forms? (article|reel|post)', 'series?:{name,part}', 'photos? (Library source ids)'],
  '/api/ideas/move': ['operationId', 'id', 'stage (idea|drafting|made|posted)', 'from? (the lane you read it in)', 'before? (an idea id in that lane)'],
  '/api/ideas/place': ['operationId', 'places:{"<idea id, or series:name>":{x,y} or null}'],
  '/api/ideas/link': ['operationId', 'a (idea id)', 'b (idea id)', 'note? (one line on why)', 'remove? (true)'],
});
