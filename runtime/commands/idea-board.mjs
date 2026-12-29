// The idea board (runtime/services/idea-board.mjs): every idea for an article, a video, a reel or an Instagram post, by lane.
// An idea's own name, note, forms, series and photos are changed with research-topics.save; these place it on the board.
export const IDEA_BOARD_COMMANDS = Object.freeze([
  ['GET', '/api/ideas', []], ['GET', '/api/ideas/held', ['id']],
  ['POST', '/api/ideas/add'], ['POST', '/api/ideas/move'], ['POST', '/api/ideas/place'], ['POST', '/api/ideas/link'],
  ['POST', '/api/ideas/put'], ['POST', '/api/ideas/take'],
]);
// What is said and written in an idea is Adrian's own.
export const IDEA_BOARD_HUMAN_ONLY = Object.freeze(['POST /api/ideas/put', 'POST /api/ideas/take']);
export const IDEA_BOARD_BODY = Object.freeze({
  '/api/ideas/add': ['operationId', 'words (his exact words, never paraphrased) or sourceId (a Library source that holds them)', 'name? (a short title)', 'note? (one line on the angle)', 'stream? (Tea or Art)', 'forms? (article|video|reel|post)', 'series?:{name,part}', 'photos? (Library source ids)', 'piece?:{name, id?} (the artwork it is about)'],
  '/api/ideas/move': ['operationId', 'id', 'stage (idea|drafting|made|posted)', 'from? (the lane you read it in)', 'before? (an idea id in that lane)'],
  '/api/ideas/place': ['operationId', 'places:{"<idea id, or series:name>":{x,y} or null}'],
  '/api/ideas/link': ['operationId', 'a (idea id)', 'b (idea id)', 'note? (one line on why)', 'remove? (true)'],
  '/api/ideas/put': ['operationId', 'id (the idea)', 'words (his exact words) or sourceId (a recording in the Library)'],
  '/api/ideas/take': ['operationId', 'id (the idea)', 'sourceId'],
});
