// The facts looked up for a subject (runtime/services/subject-facts.mjs). Anyone may read them, each with its source; only
// Adrian starts a lookup, because it uses his Codex sign-in, and only he keeps a finding or leaves it out.
export const SUBJECT_FACTS_COMMANDS = Object.freeze([
  ['GET', '/api/subject-facts', ['parentStudyId']],
  ['POST', '/api/subject-facts/look'],
  ['POST', '/api/subject-facts/ask'],
  ['POST', '/api/subject-facts/decide'],
]);
export const SUBJECT_FACTS_HUMAN_ONLY = Object.freeze(['POST /api/subject-facts/look', 'POST /api/subject-facts/ask', 'POST /api/subject-facts/decide']);
/** Body fields, shown in /api/capabilities. */
export const SUBJECT_FACTS_BODY = Object.freeze({
  '/api/subject-facts/look': ['parentStudyId', 'bindingId', 'operationId', 'sourceIds (the subject\'s documents and notes to read)'],
  '/api/subject-facts/ask': ['parentStudyId', 'bindingId', 'operationId', 'sourceIds', 'question'],
  '/api/subject-facts/decide': ['parentStudyId', 'operationId', 'runId', 'findingId', 'keep (true, false, or null to take the answer back)'],
});
