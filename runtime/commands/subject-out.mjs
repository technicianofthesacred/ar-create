// Whether a piece is out, and where (runtime/services/subject-out.mjs). Anyone may read it; only Adrian says it or takes it back.
// The app posts and publishes nothing.
export const SUBJECT_OUT_COMMANDS = Object.freeze([
  ['GET', '/api/subject-out', ['parentStudyId']],
  ['POST', '/api/subject-out/say'],
  ['POST', '/api/subject-out/take-back'],
]);
export const SUBJECT_OUT_HUMAN_ONLY = Object.freeze(['POST /api/subject-out/say', 'POST /api/subject-out/take-back']);
/** Body fields, shown in /api/capabilities. */
export const SUBJECT_OUT_BODY = Object.freeze({
  '/api/subject-out/say': ['parentStudyId', 'operationId', 'expectedRevision (0 when nothing is out yet)', 'form (the piece\'s key in subject.standing)', 'where (a web address, or a few words)', 'on (the day, YYYY-MM-DD)'],
  '/api/subject-out/take-back': ['parentStudyId', 'operationId', 'expectedRevision', 'id (from the read)'],
});
