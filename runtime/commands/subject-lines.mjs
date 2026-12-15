// The lines Adrian keeps while he reads a transcript (runtime/services/subject-lines.mjs), for any subject. Anyone may read
// them, with the words as they are now; only Adrian keeps a line or lets one go.
export const SUBJECT_LINES_COMMANDS = Object.freeze([
  ['GET', '/api/subject-lines', ['parentStudyId', 'jobId?']],
  ['POST', '/api/subject-lines/keep'],
  ['POST', '/api/subject-lines/let-go'],
]);
/** Which words matter is his choice. */
export const SUBJECT_LINES_HUMAN_ONLY = Object.freeze(['POST /api/subject-lines/keep', 'POST /api/subject-lines/let-go']);
/** Body fields, shown in /api/capabilities. */
export const SUBJECT_LINES_BODY = Object.freeze({
  '/api/subject-lines/keep': ['parentStudyId', 'operationId', 'expectedRevision (0 when nothing is kept yet)', 'expectedHash (from the read)', 'jobId, indexes (the transcript\'s lines, in a row) and words (as they read on the page), or lineId (one he let go)'],
  '/api/subject-lines/let-go': ['parentStudyId', 'operationId', 'expectedRevision', 'expectedHash', 'lineIds'],
});
