// The Teajia link's commands for the one registry (runtime/commands.mjs). The app, the CLI and MCP all reach it through
// these routes. Checking is on demand only: there is no timer that asks Teajia.
export const TEAJIA_LINK_COMMANDS = Object.freeze([
  ['GET', '/api/teajia-link'],
  ['GET', '/api/teajia-link/setup'],
  ['GET', '/api/teajia-link/kept'],
  ['GET', '/api/teajia-link/offers'],
  ['POST', '/api/teajia-link/check'],
  ['POST', '/api/teajia-link/offer'],
]);
/**
 * Nothing here is Adrian's alone. Keeping files his shares whole; an offer lands only in his own view on Teajia, where
 * bumping it up to everyone stays his. An article offer carries only his exact words from the source it names.
 */
export const TEAJIA_LINK_HUMAN_ONLY = Object.freeze([]);
export const TEAJIA_LINK_BODY = Object.freeze({
  '/api/teajia-link/check': ['(no fields) asks Teajia once for what Claude threads kept, files each into the Library and tells Teajia it was taken'],
  '/api/teajia-link/offer': ['operationId (fresh UUID)', 'kind:photo|note|article', 'sourceId (the Library source it comes from)', 'productId? (photo, note: the tea, from search_tea)', 'words? (note: his exact words from the source, up to 4000 characters)', 'title? (article)', 'subtitle? (article)', 'blocks? (article: [{type:intro|paragraph|section_heading|quote, text}], each text exactly his words in the source)', 'wisdomClaimUses? (article: [{block_index, claim_id, rev_used, use_kind:prose}], with zero-based body block indexes)'],
});
