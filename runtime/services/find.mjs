// Find: the best places for half-remembered words. It gathers what can be found, each from its own owner's read, and
// hands it to the pure ranking in ../find-rank.mjs. It writes nothing and keeps no copy on disk.
//   subjects   subjects.standing (never an archived one), by title, with the story's working name and other names
//   stories    the registered Magazine drafts of those subjects, read through the Magazine; a hit opens the subject
//   ideas      research topics and ideas, by name and note (never one he let go)
//   library    the readable Library text that concept.sources.search may read, the same files and the same size limit
//   photos     Library pictures by title and file name only; what a picture shows is not described anywhere
// A source that cannot be read is counted, not hidden: `unread` says how many, and `missing` names a whole part that failed.
import {StateError} from '../store.mjs';
import {prepare, rank} from '../find-rank.mjs';
import {frontmatter} from './magazine-vault/kinds.mjs';

export const FIND = 'ar-create.find.v1';
const MAX_SOURCES = 1000, MAX_BYTES = 524288, MAX_LIMIT = 20;
const pictures = s => s.kind === 'image' || /\.(jpe?g|png|heic|webp|gif|tiff?)$/i.test(s.rel_path || s.name || '');
const fileWords = name => String(name || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_.]+/g, ' ');

export function createFind({library, standing, topics, magazine} = {}) {
 const ready = new Map(); // key -> {stamp, piece}: prepared pieces, reused while their words have not changed
 const piece = (key, stamp, make) => {const had = ready.get(key); if (had?.stamp === stamp) return had.piece; const made = prepare(make()); ready.set(key, {stamp, piece: made}); return made;};

 async function subjects(state) {
  if (!standing) return [];
  const rows = (await standing.all()).subjects.filter(s => s?.id && !s.archived), stories = new Map();
  for (const s of standing.stories ? await standing.stories() : []) {if (!stories.has(s.subjectId)) stories.set(s.subjectId, []); stories.get(s.subjectId).push(s);}
  return rows.map(s => {
   const names = [], texts = [], stamps = [];
   for (const story of stories.get(s.id) || []) {
    names.push(story.name);
    for (const rel of story.draftRels) {
     let file = null; try {file = magazine.read({path: rel});} catch {}
     if (typeof file?.text !== 'string') {state.unread++; continue;}
     const {meta} = frontmatter(file.text), body = file.text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replace(/%%[\s\S]*?%%/g, ' ');
     names.push(...[].concat(meta?.title || [], meta?.aliases || []).filter(x => typeof x === 'string'));
     texts.push(body); stamps.push(file.hash);
    }
   }
   const said = [...new Set(names)].filter(n => n !== s.title);
   return piece('subject:' + s.id, JSON.stringify([s.title, said, stamps]), () => ({kind: texts.length ? 'story' : 'subject', id: s.id, title: s.title || 'Untitled subject', names: said, text: texts.join('\n\n')}));
  });
 }
 async function ideas() {
  if (!topics) return [];
  return (await topics.list({})).topics.map(t => piece('idea:' + t.id, JSON.stringify([t.name, t.note]), () => ({kind: 'idea', id: t.id, title: t.name, text: t.note || ''})));
 }
 async function sources(state) {
  if (!library) return [];
  const rows = (await library.tree()).sources.filter(s => !s.sourceUnavailable && !s.missing), out = [];
  const text = rows.filter(s => s.cardEligibility?.eligible === true);
  state.truncated = text.length > MAX_SOURCES;
  for (const row of text.slice(0, MAX_SOURCES)) {
   let s; try {s = await library.snapshot(row.id, {includeBody: true});} catch (error) {if (!Number.isInteger(error?.status)) throw error; state.unread++; continue;}
   if (typeof s.text !== 'string' || Buffer.byteLength(s.raw || '') > MAX_BYTES || s.transcriptState?.managed && !s.transcriptState.coherent) {state.unread++; continue;}
   const title = s.title || s.name || 'Library source';
   out.push(piece('library:' + s.id, s.hash + title, () => ({kind: 'library', id: s.id, title, text: s.text})));
  }
  for (const s of rows) if (pictures(s)) {const title = s.title || s.name || 'Photo'; out.push(piece('photo:' + s.id, title + s.name, () => ({kind: 'photo', id: s.id, title, names: [fileWords(s.name)]})));}
  return out;
 }

 async function find(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).some(k => !['query', 'limit'].includes(k))) throw new StateError('Find takes query and limit.', 400);
  const {query} = input, limit = input.limit === undefined ? 10 : Number(input.limit);
  if (typeof query !== 'string' || !query.trim() || Buffer.byteLength(query) > 1024 || query.includes('\0')) throw new StateError('Say what to find, in a few words.', 400);
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > MAX_LIMIT) throw new StateError('limit must be a whole number from 1 to 20.', 400);
  const state = {unread: 0, truncated: false}, parts = {subjects: () => subjects(state), ideas: () => ideas(), library: () => sources(state)}, missing = [], pieces = [];
  const names = Object.keys(parts), read = await Promise.allSettled(names.map(n => parts[n]()));
  read.forEach((r, i) => {if (r.status === 'fulfilled') pieces.push(...r.value); else missing.push(names[i]);});
  if (missing.length === names.length) throw new StateError('Nothing could be read to search.', 503);
  if (!missing.length) {const live = new Set(pieces); for (const [key, had] of ready) if (!live.has(had.piece)) ready.delete(key);}
  const {results, matched} = rank(query, pieces, {limit});
  return {schema: FIND, query, results, matched, looked: pieces.length, unread: state.unread, truncated: state.truncated, missing};
 }
 return {find};
}

// One per running app, held by its Library, so a second app on the same home never answers with the first one's readers.
const instances = new WeakMap();
/** GET /api/find. Returns false for any other path. */
export async function handleFind(request, response, {library, services}) {
 const url = new URL(request.url || '/', 'http://local.invalid');
 if (url.pathname !== '/api/find') return false;
 const send = (status, body) => {response.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'}); response.end(JSON.stringify(body));};
 try {
  if (request.method !== 'GET') {response.setHeader('Allow', 'GET'); throw new StateError('Use GET.', 405);}
  const input = Object.fromEntries(url.searchParams); if ([...url.searchParams.keys()].length !== Object.keys(input).length) throw new StateError('Name each field once.', 400);
  if (!instances.has(library)) instances.set(library, createFind({library, ...await services()}));
  send(200, await instances.get(library).find(input));
 } catch (error) {if (!error.status) console.error(error); send(Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500, {error: error.status ? error.message : 'The search could not be done.'});}
 return true;
}
