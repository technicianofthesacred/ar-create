// A Carousel from the lines he kept, and its finished pictures (runtime/services/instagram-kept.mjs).
export const INSTAGRAM_KEPT_COMMANDS = Object.freeze([
  ['GET', '/api/instagram/kept-lines', ['id']],
  ['POST', '/api/instagram/from-kept'],
  ['GET', '/api/instagram/pictures', ['id']],
  ['POST', '/api/instagram/pictures'],
  ['POST', '/api/instagram/pictures/open'],
]);
/** The finished files go out from his own press, and only his press opens a folder on his Mac. */
export const INSTAGRAM_KEPT_HUMAN_ONLY = Object.freeze(['POST /api/instagram/pictures', 'POST /api/instagram/pictures/open']);
/** Body fields, shown in /api/capabilities. */
export const INSTAGRAM_KEPT_BODY = Object.freeze({
  '/api/instagram/from-kept': ['operationId', 'subject (or id, expectedRevision and expectedHash, to fill a Carousel with nothing in it yet)', 'title?', 'material:{transcripts:[{sourceId,sourceHash}],photos:[{sourceId,caption?}]} (the transcripts he put in use, and his photographs)'],
  '/api/instagram/pictures': ['id', 'operationId', 'expectedRevision', 'expectedHash'],
  '/api/instagram/pictures/open': ['id'],
});
