// The Teajia link: AR Create keeps what Adrian shares, Teajia shows what AR Create hands it.
//
//   Any Claude thread  ->  keep_this on the Teajia connector (a waiting room, not a store; the thread cannot reach this Mac)
//   Mac pulls          ->  list_kept: what still waits, oldest first
//   Mac keeps          ->  each one filed whole into the Library under "Kept from Claude/<yyyy-mm>": his exact words as a
//                          note, a photo as the photo itself, a film or link as a note holding the link
//   Mac answers        ->  mark_kept_taken with the Library id and hash; Teajia then drops its copy
//
//   Mac offers         ->  a photo of a tea (offer_photograph), his words on a tea (offer_tea_note) or an article
//                          draft (create_article_draft) to Teajia.
//                          Both land only in Adrian's own view there; he bumps a piece up to everyone, or takes it off.
//
// Pull, never push: Teajia cannot reach this Mac, so the Mac asks, and only when told to (the `teajia check` command or
// an assistant). There is no timer. Every write on Teajia is its own preview then confirm.
//
// The key (TEAJIA_MCP_TOKEN, Teajia's own Infisical project) is read when it is needed, from the environment and then
// from Infisical. It is never written to disk, logged, returned or put in an error message.
//
// An article offer carries only his words: every block must be found, exactly, in the Library source it names. An
// assistant's own sentences are proposals inside AR Create and never leave as his.
//
// This file uses only Node built-ins so the whole flow can be tested with a fake Teajia and a fake Library.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const KEY_NAME = 'TEAJIA_MCP_TOKEN';
/** Teajia's Infisical project id, committed in that repository's .infisical.json; an identifier, not a secret. */
export const TEAJIA_INFISICAL_PROJECT_ID = 'c308d284-e9c0-45aa-a45a-4d187ee2e4a8';
export const DEFAULT_BASE_URL = 'https://api.teajia.com';
export const KEPT_FOLDER = 'Kept from Claude';
export const TOOLS = Object.freeze({ list: 'list_kept', taken: 'mark_kept_taken', photo: 'offer_photograph', article: 'create_article_draft', note: 'offer_tea_note' });
const MAX_NOTE_CHARS = 4000;
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
const MAX_OFFER_PHOTO_BYTES = 12 * 1024 * 1024;
const MAX_PER_CHECK = 25;
const MAX_BLOCKS = 119, MAX_BLOCK_CHARS = 600;
const MAX_WISDOM_CLAIM_USES = 200;
const WISDOM_CLAIM_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*:[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const KINDS = new Set(['words', 'chat', 'photo', 'film', 'link']);
const BLOCK_TYPES = new Set(['intro', 'paragraph', 'section_heading', 'quote']);
const IMAGE_TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic' };

export const SETUP = Object.freeze({
  title: 'Connect AR Create to Teajia',
  intro: 'AR Create uses the same Teajia connector key the Teajia project already keeps in Infisical. It is never shown here.',
  steps: Object.freeze([
    `If Teajia's Infisical project already holds ${KEY_NAME}, there is nothing to do.`,
    'Otherwise make a key at teajia.com/admin/mcp-tokens with Everything ticked, then store it with the line below.',
  ]),
  command: `infisical secrets set --env=dev --path=/ --projectId ${TEAJIA_INFISICAL_PROJECT_ID} ${KEY_NAME}=<the key>`,
});

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');
const iso = (ms) => new Date(ms).toISOString();
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
export class LinkError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const fail = (message, status = 400) => { throw new LinkError(message, status); };
/** Spaces, line breaks and curly quotes do not change whose words they are. */
export const normalise = (value) => String(value).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

/** Explicit references to reviewed public Wisdom claims. No source text is part of a reference. */
function articleWisdomClaimUses(value, blockCount) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > MAX_WISDOM_CLAIM_USES) {
    fail(`Send at most ${MAX_WISDOM_CLAIM_USES} Wisdom claim references in a list.`);
  }
  const seen = new Set();
  return value.map((reference, index) => {
    const label = `Wisdom claim reference ${index + 1}`;
    if (!reference || typeof reference !== 'object' || Array.isArray(reference)) fail(`${label} must be an object.`);
    const fields = ['block_index', 'claim_id', 'rev_used', 'use_kind'];
    if (Object.keys(reference).some(field => !fields.includes(field))) fail(`${label} contains an unexpected field.`);
    const { block_index, claim_id, rev_used, use_kind } = reference;
    if (!Number.isSafeInteger(block_index) || block_index < 0 || block_index >= blockCount) {
      fail(`${label} must point to an existing body block.`);
    }
    if (typeof claim_id !== 'string' || !WISDOM_CLAIM_ID.test(claim_id)) fail(`${label} needs a claim ID written as page:section.`);
    if (!Number.isSafeInteger(rev_used) || rev_used < 1) fail(`${label} needs the positive revision used in the draft.`);
    if (use_kind !== 'prose') fail(`${label} must cite prose.`);
    const key = `${block_index}|${claim_id}`;
    if (seen.has(key)) fail(`${label} repeats a claim on the same body block.`);
    seen.add(key);
    return { block_index, claim_id, rev_used, use_kind };
  });
}

/** One kept thing as Teajia hands it, in AR Create's own words. Unknown kinds are refused, never guessed. */
export function readKept(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const id = String(entry.kept_id ?? entry.id ?? '').trim();
  const kind = String(entry.kind ?? '').trim();
  if (!id || id.length > 120 || !KINDS.has(kind)) return null;
  const words = typeof entry.words === 'string' ? entry.words : typeof entry.text === 'string' ? entry.text : '';
  const media = typeof entry.media_url === 'string' && /^https:\/\//.test(entry.media_url) ? entry.media_url : null;
  if (!words.trim() && !media) return null;
  const about = (Array.isArray(entry.about) ? entry.about : []).filter((a) => a && typeof a === 'object' && (a.name || a.id)).slice(0, 20)
    .map((a) => ({ type: String(a.type || 'idea').slice(0, 20), ...(a.id ? { id: String(a.id).slice(0, 120) } : {}), name: String(a.name || a.id).slice(0, 120) }));
  return { id, kind, words, media, about, saidWhere: typeof entry.said_where === 'string' ? entry.said_where.slice(0, 200) : null, saidAt: typeof entry.said_at === 'string' ? entry.said_at : (typeof entry.created_at === 'string' ? entry.created_at : null) };
}

/** The Library note for a kept thing: what it is about at the top, then his words exactly as kept. */
export function keptNote(kept) {
  const lines = ['---', `kept: ${JSON.stringify(kept.id)}`, `kind: ${kept.kind}`, 'from: Claude'];
  if (kept.saidWhere) lines.push(`said where: ${JSON.stringify(kept.saidWhere)}`);
  if (kept.saidAt) lines.push(`said at: ${kept.saidAt}`);
  if (kept.about.length) lines.push(`about: ${JSON.stringify(kept.about.map((a) => `${a.type}: ${a.name}`).join('; '))}`);
  if (kept.media) lines.push(`link: ${kept.media}`);
  lines.push('---', '');
  if (kept.words.trim()) lines.push(kept.words.replace(/\r\n/g, '\n'));
  if (kept.media && kept.kind !== 'photo') lines.push('', kept.media);
  return lines.join('\n').trimEnd() + '\n';
}
const safeName = (value) => normalise(value).replace(/[\\/:*?"<>|#^[\]]/g, '').slice(0, 60).trim();
/** His own first words lead the title; the Library already shows the date beside it. */
export function keptName(kept) {
  return safeName(kept.words.split(/\s+/).slice(0, 8).join(' ')) || safeName(kept.about[0]?.name || '') || kept.kind;
}

/** A Teajia connector call: JSON-RPC tools/call over HTTPS. Answers the tool's own object, or throws its words. */
export function createTeajiaClient({ readKey, fetcher = globalThis.fetch, baseUrl = DEFAULT_BASE_URL }) {
  const endpoint = new URL('/mcp', baseUrl).href;
  let schemas = null;
  async function rpc(method, params) {
    const { key } = await readKey();
    if (!key) fail('needs-key', 428);
    let response;
    try {
      response = await fetcher(endpoint, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: crypto.randomUUID(), method, params }) });
    } catch { fail('Teajia did not answer. Nothing was changed.', 502); }
    if (response.status === 401 || response.status === 403) fail('Teajia did not accept the connector key.', 401);
    if (!response.ok) fail(`Teajia answered ${response.status}. Nothing was changed.`, 502);
    let text = await response.text();
    // A streamed answer carries the JSON on its data line.
    if (/^(event|data):/m.test(text)) text = text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).pop() || '';
    let body; try { body = JSON.parse(text); } catch { fail('Teajia answered something unreadable. Nothing was changed.', 502); }
    if (body.error) { const said = String(body.error.message || 'refused').slice(0, 300); fail(`Teajia: ${said}`, /unknown tool/i.test(said) ? 501 : 502); }
    return body.result;
  }
  async function call(name, args) {
    const result = await rpc('tools/call', { name, arguments: args });
    let value = result?.structuredContent;
    if (!value) { try { value = JSON.parse(result?.content?.find((c) => c.type === 'text')?.text || 'null'); } catch { value = null; } }
    if (value && typeof value === 'object' && 'value' in value && Object.keys(value).length === 1) value = value.value;
    const said = (value && typeof value === 'object' && !Array.isArray(value) && typeof value.error === 'string' && (value.message ? `${value.message} (${value.error})` : value.error)) || (result?.isError && (result?.content?.[0]?.text || 'refused'));
    if (said) throw Object.assign(new LinkError(`Teajia ${name}: ${String(said).slice(0, 300)}`, /unknown tool/i.test(said) ? 501 : 409), { code: value?.error || null });
    return value;
  }
  /** Preview, then confirm with the ticket the preview gave. Answers {preview, result}. */
  async function confirmed(name, args) {
    const preview = await call(name, args);
    const ticket = preview?.confirmation_token;
    if (typeof ticket !== 'string' || !ticket) fail(`Teajia ${name} gave no confirmation step. Nothing was changed.`, 502);
    const result = await call(name, { ...args, confirm: ticket });
    return { preview: preview.preview ?? null, result };
  }
  /** Which arguments a tool takes, read once, so optional fields Teajia has not shipped yet are left out, not refused. */
  async function accepts(name, field) {
    if (!schemas) {
      try { const listed = await rpc('tools/list', {}); schemas = new Map((listed?.tools || []).map((t) => [t.name, new Set(Object.keys(t.inputSchema?.properties || {}))])); }
      catch (error) { if (error.status === 428 || error.status === 401) throw error; schemas = new Map(); }
    }
    return schemas.get(name)?.has(field) === true;
  }
  return { call, confirmed, accepts, has: async (name) => { await accepts(name, ''); return schemas.has(name); } };
}

/**
 * `local`: the Library as the link sees it.
 *   importFile({folder, name, bytes}) -> {id, hash}
 *   readText(sourceId) -> {text, hash, name}
 *   readBytes(sourceId) -> {bytes, hash, name}
 */
export function createTeajiaLink({ dataDir, readKey, local, fetcher = globalThis.fetch, baseUrl = DEFAULT_BASE_URL, now = Date.now, emit = () => {} } = {}) {
  if (!dataDir || typeof readKey !== 'function' || !local) throw new Error('The Teajia link needs a data folder, a key reader and the Library.');
  const dir = path.join(dataDir, 'teajia-link'), keptDir = path.join(dir, 'kept'), offersDir = path.join(dir, 'offers'), stateFile = path.join(dir, 'state.json');
  const teajia = createTeajiaClient({ readKey, fetcher, baseUrl });
  let running = null;
  const offering = new Map();

  const writeJson = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const temp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 1), { mode: 0o600 }); fs.renameSync(temp, file);
  };
  const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } };
  const keptFile = (id) => path.join(keptDir, `${sha256(String(id)).slice(0, 32)}.json`);
  const offerFile = (operationId) => { if (!UUID.test(operationId || '')) fail('Use a fresh operationId (a UUID).'); return path.join(offersDir, `${operationId.toLowerCase()}.json`); };
  const all = (folder) => { try { return fs.readdirSync(folder).filter((n) => n.endsWith('.json')).map((n) => readJson(path.join(folder, n))).filter(Boolean); } catch { return []; } };
  const readState = () => readJson(stateFile) || {};
  const saveKept = (record) => { record.updatedAt = iso(now()); writeJson(keptFile(record.keptId), record); return record; };

  async function keyState() {
    const { key, slow } = await readKey();
    return key ? 'ready' : slow ? 'key-slow' : 'needs-key';
  }
  async function status() {
    const kept = all(keptDir), offers = all(offersDir), state = readState();
    const key = await keyState();
    return {
      state: running ? 'checking' : key,
      lastCheck: state.lastCheck || null,
      kept: { total: kept.length, taken: kept.filter((r) => r.phase === 'taken').length, waitingOnTeajia: kept.filter((r) => r.phase === 'kept').length, setAside: kept.filter((r) => r.phase === 'set-aside').length },
      offers: { total: offers.length, sent: offers.filter((r) => r.phase === 'offered').length },
      ...(key === 'needs-key' ? { setup: SETUP } : {}),
    };
  }
  function keptList() {
    return all(keptDir).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
      .map(({ keptId, kind, about, saidWhere, saidAt, phase, source, note, createdAt, updatedAt }) => ({ keptId, kind, about, saidWhere, saidAt, phase, source: source || null, note: note || null, createdAt, updatedAt }));
  }
  function offerList() {
    return all(offersDir).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  /** The Library screen's own folder, so everything kept sits together. Filing still counts if this step fails. */
  async function showTogether(ids) { try { await local.fileUnder?.(KEPT_FOLDER, ids); } catch { /* the source is kept either way */ } }
  /** Files one kept thing into the Library, whole. Answers the Library receipt. */
  async function file(kept) {
    const folder = `${KEPT_FOLDER}/${String(kept.saidAt && Number.isFinite(Date.parse(kept.saidAt)) ? kept.saidAt : iso(now())).slice(0, 7)}`;
    const name = keptName(kept);
    if (kept.kind === 'photo' && kept.media) {
      let response;
      try { response = await fetcher(kept.media, { redirect: 'follow', signal: AbortSignal.timeout(60_000) }); } catch { fail('The photo could not be fetched.', 502); }
      if (!response.ok) fail(`The photo link answered ${response.status}.`, 502);
      const type = String(response.headers.get('content-type') || '').split(';')[0].trim();
      if (!type.startsWith('image/')) fail('The photo link did not give a picture.', 415);
      const declared = Number(response.headers.get('content-length') || 0);
      if (declared > MAX_MEDIA_BYTES) fail('The photo is larger than 25 MB.', 413);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > MAX_MEDIA_BYTES) fail('The photo is larger than 25 MB.', 413);
      const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/gif': 'gif' }[type] || 'jpg';
      const photo = await local.importFile({ folder, name: `${name}.${extension}`, bytes });
      const filed = [photo.id];
      // His words about the photo, if he said any, sit beside it as a note that names it.
      if (kept.words.trim()) filed.push((await local.importFile({ folder, name: `${name}.md`, bytes: Buffer.from(keptNote(kept), 'utf8') })).id);
      await showTogether(filed);
      return photo;
    }
    const note = await local.importFile({ folder, name: `${name}.md`, bytes: Buffer.from(keptNote(kept), 'utf8') });
    await showTogether([note.id]);
    return note;
  }

  /** Asks Teajia once for what waits, keeps each in the Library and tells Teajia it was taken. */
  async function check() {
    if (running) return running;
    running = (async () => {
      const key = await keyState();
      if (key !== 'ready') return { state: key, message: key === 'needs-key' ? 'Needs the Teajia connector key, see setup.' : 'The key store did not answer in time. Nothing was asked.', ...(key === 'needs-key' ? { setup: SETUP } : {}) };
      const result = { state: 'checked', kept: 0, taken: 0, setAside: 0, problems: [] };
      // Anything kept here before but not yet told to Teajia is told first.
      for (const record of all(keptDir).filter((r) => r.phase === 'kept')) await tellTaken(record, result);
      let listed;
      try { listed = await teajia.call(TOOLS.list, { waiting: true, limit: MAX_PER_CHECK }); }
      catch (error) {
        if (error.status === 501) return { state: 'teajia-not-ready', message: 'Teajia does not have its keep door yet. Nothing was asked.' };
        if (error.status === 401) return { state: 'key-refused', message: 'Teajia did not accept the connector key.' };
        throw error;
      }
      const entries = Array.isArray(listed) ? listed : Array.isArray(listed?.entries) ? listed.entries : Array.isArray(listed?.kept) ? listed.kept : [];
      for (const entry of entries) {
        const kept = readKept(entry);
        if (!kept) { result.problems.push('One entry could not be read and was left on Teajia.'); continue; }
        const before = readJson(keptFile(kept.id));
        if (before?.phase === 'taken' || before?.phase === 'set-aside') continue;
        let record = before || { keptId: kept.id, kind: kept.kind, about: kept.about, saidWhere: kept.saidWhere, saidAt: kept.saidAt, phase: 'new', createdAt: iso(now()), attempts: 0 };
        if (!record.source) {
          try {
            const receipt = await file(kept);
            record = saveKept({ ...record, phase: 'kept', source: { id: receipt.id, hash: receipt.hash }, note: null });
            result.kept++;
            emit('kept', { keptId: kept.id, sourceId: receipt.id });
          } catch (error) {
            record.attempts = (record.attempts || 0) + 1;
            record.note = String(error.message || 'Could not be kept.').slice(0, 200);
            if (record.attempts >= 3) { record.phase = 'set-aside'; result.setAside++; }
            saveKept(record); result.problems.push(record.note); continue;
          }
        }
        await tellTaken(record, result);
      }
      writeJson(stateFile, { ...readState(), lastCheck: { at: iso(now()), kept: result.kept, taken: result.taken } });
      result.message = result.kept || result.taken ? `Kept ${plural(result.kept, 'thing', 'things')} from Claude.` : 'Nothing was waiting.';
      return result;
    })();
    try { return await running; } finally { running = null; }
  }
  async function tellTaken(record, result) {
    try {
      await teajia.confirmed(TOOLS.taken, { kept_id: record.keptId, ar_source_id: record.source.id, ar_source_hash: record.source.hash });
      saveKept({ ...record, phase: 'taken', note: null }); result.taken++;
    } catch (error) {
      if (error.code === 'already_taken') { saveKept({ ...record, phase: 'taken', note: null }); result.taken++; return; }
      // Kept here already; Teajia is told again on the next check. Its copy stays until then.
      saveKept({ ...record, note: String(error.message || 'Teajia was not told yet.').slice(0, 200) });
      result.problems.push('Kept here; Teajia will be told on the next check.');
    }
  }

  /**
   * Offers one piece to Teajia, where it lands only in Adrian's own view.
   *   {operationId, kind:'photo', sourceId, productId}
   *   {operationId, kind:'note', sourceId, productId, words}   (his exact words from the source)
   *   {operationId, kind:'article', sourceId, title, subtitle?, blocks:[{type, text}], wisdomClaimUses?}
   * The same operationId answers the same record again; a different input under it is refused.
   */
  async function offer(input = {}) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Send the offer as an object.');
    const allowed = { photo: ['operationId', 'kind', 'sourceId', 'productId'], note: ['operationId', 'kind', 'sourceId', 'productId', 'words'], article: ['operationId', 'kind', 'sourceId', 'title', 'subtitle', 'blocks', 'wisdomClaimUses'] }[input.kind];
    if (!allowed) fail('kind is photo, note or article.');
    const extra = Object.keys(input).filter((k) => !allowed.includes(k));
    if (extra.length) fail(`Unknown fields: ${extra.join(', ')}.`);
    const file = offerFile(input.operationId);
    if (typeof input.sourceId !== 'string' || !input.sourceId.trim()) fail('Name the Library source the piece comes from (sourceId).');
    const fingerprint = sha256(JSON.stringify(input));
    const before = readJson(file);
    if (before) { if (before.fingerprint !== fingerprint) fail('This operationId already offered something else.', 409); if (before.phase === 'offered') return { ...before, replayed: true }; }
    if (offering.has(input.operationId)) return offering.get(input.operationId);
    const work = (async () => {
      const key = await keyState();
      if (key !== 'ready') fail(key === 'needs-key' ? 'Needs the Teajia connector key, see setup.' : 'The key store did not answer in time.', 428);
      let tool, args, source;
      if (input.kind === 'photo') {
        if (typeof input.productId !== 'string' || !input.productId.trim()) fail('Name the tea (productId from search_tea).');
        const read = await local.readBytes(input.sourceId);
        const type = IMAGE_TYPES[path.extname(read.name || '').toLowerCase()];
        if (!type) fail('That source is not a photo.', 415);
        if (read.bytes.length > MAX_OFFER_PHOTO_BYTES) fail('The photo is larger than 12 MB.', 413);
        source = { id: input.sourceId, hash: read.hash };
        tool = TOOLS.photo;
        args = { product_id: input.productId.trim(), image_base64: read.bytes.toString('base64'), mime_type: type, share: 'offered' };
      } else if (input.kind === 'note') {
        if (typeof input.productId !== 'string' || !input.productId.trim()) fail('Name the tea (productId from search_tea).');
        if (typeof input.words !== 'string' || !input.words.trim()) fail('Send his words on the tea.');
        if (input.words.length > MAX_NOTE_CHARS) fail(`A tea note is at most ${MAX_NOTE_CHARS} characters.`);
        const read = await local.readText(input.sourceId);
        if (typeof read.text !== 'string') fail('That source has no text to quote from.', 415);
        if (!normalise(read.text).includes(normalise(input.words))) fail('These are not his words as kept. Copy them exactly from the source; rewording stays a proposal in AR Create.', 422);
        source = { id: input.sourceId, hash: read.hash };
        tool = TOOLS.note;
        args = { product_id: input.productId.trim(), words: input.words.trim() };
      } else {
        const title = typeof input.title === 'string' ? input.title.trim() : '';
        if (!title || title.length > 160) fail('Give the article a title (up to 160 characters).');
        if (input.subtitle !== undefined && (typeof input.subtitle !== 'string' || input.subtitle.length > 300)) fail('The subtitle is text up to 300 characters.');
        if (!Array.isArray(input.blocks) || !input.blocks.length || input.blocks.length > MAX_BLOCKS) fail(`Send 1 to ${MAX_BLOCKS} blocks.`);
        const read = await local.readText(input.sourceId);
        if (typeof read.text !== 'string') fail('That source has no text to quote from.', 415);
        const said = normalise(read.text);
        const blocks = input.blocks.map((block, i) => {
          if (!block || !BLOCK_TYPES.has(block.type) || typeof block.text !== 'string' || !block.text.trim()) fail(`Block ${i + 1} needs a type (intro, paragraph, section_heading or quote) and its text.`);
          if (block.text.length > MAX_BLOCK_CHARS) fail(`Block ${i + 1} is longer than ${MAX_BLOCK_CHARS} characters; cut it at one of his sentences.`);
          // Headings are the piece's own signposts; everything a reader takes as his words must be his words.
          if (block.type !== 'section_heading' && !said.includes(normalise(block.text))) fail(`Block ${i + 1} is not in his words as kept. Copy it exactly from the source; rewording stays a proposal in AR Create.`, 422);
          return { type: block.type, text: block.text.trim() };
        });
        source = { id: input.sourceId, hash: read.hash };
        tool = TOOLS.article;
        args = { title, ...(input.subtitle ? { subtitle: input.subtitle.trim() } : {}), body: blocks };
        const claimUses = articleWisdomClaimUses(input.wisdomClaimUses, blocks.length);
        if (claimUses.length) {
          if (!(await teajia.accepts(tool, 'wisdom_claim_uses'))) {
            fail('This Teajia connector cannot receive Wisdom claim references yet.', 409);
          }
          args.wisdom_claim_uses = claimUses;
        }
      }
      if (await teajia.accepts(tool, 'ar_source_id')) Object.assign(args, { ar_source_id: source.id, ar_source_hash: source.hash });
      const record = { operationId: input.operationId.toLowerCase(), fingerprint, kind: input.kind, source, productId: input.productId || null, title: input.title || null, phase: 'offering', createdAt: before?.createdAt || iso(now()) };
      writeJson(file, record);
      try {
        const { result } = await teajia.confirmed(tool, args);
        const teajiaIds = pick(result, ['photograph_id', 'photo_id', 'journal_entry_id', 'sitting_id', 'article_id', 'id', 'slug', 'product_id', 'url']);
        const done = { ...record, phase: 'offered', teajia: teajiaIds, offeredAt: iso(now()) };
        writeJson(file, done); emit('offered', { kind: input.kind, sourceId: source.id });
        return done;
      } catch (error) {
        writeJson(file, { ...record, phase: 'not-offered', note: String(error.message).slice(0, 300) });
        throw error;
      }
    })();
    offering.set(input.operationId, work);
    try { return await work; } finally { offering.delete(input.operationId); }
  }
  const pick = (value, keys) => {
    const found = {};
    const walk = (v, depth) => { if (!v || typeof v !== 'object' || depth > 3) return; for (const [k, x] of Object.entries(v)) { if (keys.includes(k) && (typeof x === 'string' || typeof x === 'number') && !(k in found)) found[k] = x; else walk(x, depth + 1); } };
    walk(value, 0); return found;
  };

  return { status, check, offer, kept: keptList, offers: offerList, setup: () => SETUP };
}
