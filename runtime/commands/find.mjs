// Find (runtime/services/find.mjs): one ranked list over subjects, Magazine stories, ideas, Library text and photo names.
// Read-only and local: no model, no network, and nothing about what was typed is kept. `concept.sources.search` stays the
// exact, literal search that quoting a source relies on.
export const FIND_COMMANDS = Object.freeze([
  ['GET', '/api/find', ['query', 'limit?']],
]);
