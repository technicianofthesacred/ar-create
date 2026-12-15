// Everything added to a subject comes through here: the file goes into the subject's own Library folder, becomes one of
// its sources the way the Capture sheet does it, and is then worked on without being asked. A recording starts its
// transcript; a PDF or a Word file is read. One step failing never loses the file, and every step says what happened.
import fs from 'node:fs';
import path from 'node:path';
import {createHash, randomUUID} from 'node:crypto';
import {Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {StateError} from '../store.mjs';
import {ensurePrivateDirectory} from './files.mjs';
import {documentKind, readDocument} from './document-text.mjs';

/** The largest single file. A three-hour interview in an uncompressed format is about 2 GB. */
export const MAX_UPLOAD = 4 * 1024 * 1024 * 1024;

export function createSubjectIntake({dataDir, library, recordings, bindings, attachStudy, attachProject, read = readDocument}) {
  const waiting = ensurePrivateDirectory(dataDir, 'source-uploads');
  // An upload cut off by a restart was never a file of his: the page still shows it as not added.
  for (const name of fs.readdirSync(waiting)) if (/^[a-f0-9-]{36}\.part$/.test(name)) fs.rmSync(path.join(waiting, name), {force: true});
  const reading = new Map();

  /** The subject's own folder. A subject that has never held material gets its folder here, as opening Material does. */
  async function place(subject) {
    if (subject === undefined || subject === null) return null;
    if (typeof subject !== 'object' || Array.isArray(subject) || Object.keys(subject).some(key => !['parentStudyId', 'bindingId', 'title'].includes(key)) || typeof subject.parentStudyId !== 'string' || !subject.parentStudyId.trim()) throw new StateError('Name the subject with its parentStudyId.', 400);
    let home;
    try { home = await bindings.lookup({projectKey: subject.parentStudyId}); } catch (error) {
      if (error.status !== 404) throw error;
      const made = await bindings.select({projectKey: subject.parentStudyId, title: (subject.title || '').trim().slice(0, 256) || 'Untitled subject', operationId: randomUUID()});
      home = {projectId: made.projectId, documentId: made.documentId};
    }
    return {parentStudyId: subject.parentStudyId, bindingId: subject.bindingId || null, projectId: home.projectId, documentId: home.documentId, folder: 'Projects/' + home.projectId};
  }

  /** One of the subject's sources, by the same two owners the Capture sheet uses. Being in the subject's folder already
      counts as being with it, so a refusal here is said and loses nothing. */
  async function attach(home, sourceId) {
    let problem = null;
    if (home.bindingId) try { await attachStudy({bindingId: home.bindingId, parentStudyId: home.parentStudyId, projectId: home.projectId, documentId: home.documentId, operationId: randomUUID(), sourceIds: [sourceId]}); return null; } catch (error) { problem = error.message; }
    try { await attachProject({projectId: home.projectId, operationId: randomUUID(), sourceIds: [sourceId]}); return null; } catch (error) { return problem || error.message; }
  }

  /** Read a document's words and keep them beside it. Asking twice at once waits for the same reading. */
  function readWords(source, home = null) {
    if (reading.has(source.id)) return reading.get(source.id);
    const work = (async () => {
      const {file} = await library.blob(source.id), result = await library.keepDocumentText({id: source.id, title: source.title || source.name, reading: await read(file, source.rel_path)});
      if (home && result.text) result.attachError = await attach(home, result.text.id);
      return result;
    })().finally(() => reading.delete(source.id));
    reading.set(source.id, work); return work;
  }

  /** What follows a file being kept. `receipt` is changed in place: source, recordingError, attachError, document. */
  async function after(receipt, home) {
    const source = receipt.source;
    if (source.kind === 'audio') { try { await recordings.retain(source, {start: true}); } catch (error) { receipt.recordingError = error.message; } }
    const document = documentKind(source.rel_path);
    if (document || source.kind === 'other') {
      try { const done = await readWords(source, home); receipt.source = done.source; if (done.text) receipt.textSourceId = done.text.id; if (done.attachError) receipt.attachError = done.attachError; } catch (error) { receipt.documentError = error.message; }
    } else if (home) { const problem = await attach(home, source.id); if (problem) receipt.attachError = problem; }
    return receipt;
  }

  return {
    place, after,
    /** A file sent as plain bytes: written straight to disk, so its size never has to fit in memory. */
    async receive(stream, {name, subject, length = null}) {
      if (typeof name !== 'string' || !name.trim() || name.length > 240 || /[\/\\\x00-\x1f]/.test(name) || /^\.+$/.test(name)) throw new StateError('The file needs a plain name.', 400);
      const tooBig = () => new StateError('This file is over 4 GB, which is more than the app takes in one piece.', 413);
      if (Number(length) > MAX_UPLOAD) throw tooBig();
      const home = await place(subject), file = path.join(waiting, randomUUID() + '.part'), hash = createHash('sha256');
      let size = 0;
      const measure = new Transform({transform(chunk, _encoding, next) { size += chunk.length; if (size > MAX_UPLOAD) return next(tooBig()); hash.update(chunk); next(null, chunk); }});
      try {
        await pipeline(stream, measure, fs.createWriteStream(file, {flags: 'wx', mode: 0o600}));
        if (!size) throw new StateError('This file is empty, so there was nothing to add.', 400);
        const kept = await library.importPath({folder: home?.folder || '', name, file, hash: hash.digest('hex')});
        const receipt = {ok: true, source: kept.source, ...(kept.same ? {same: true} : {})};
        return kept.same ? receipt : await after(receipt, home);
      } catch (error) {
        fs.rmSync(file, {force: true});
        if (error.code === 'ENOSPC') throw new StateError('This Mac is out of space, so the file was not added.', 507);
        if (error.code === 'ERR_STREAM_PREMATURE_CLOSE' || error.code === 'ECONNRESET') throw new StateError('The file stopped arriving part of the way. Nothing was kept.', 400);
        throw error;
      }
    },
    /** Read one document again: after a reader was missing, or for a document kept before the app could read them. */
    async readAgain(input) {
      if (!input || Object.keys(input).some(key => !['sourceId', 'subject'].includes(key)) || typeof input.sourceId !== 'string') throw new StateError('Choose one document by its sourceId.', 400);
      const {source} = await library.blob(input.sourceId);
      if (!documentKind(source.rel_path)) throw new StateError('This is not a document with words to read.', 400);
      if (source.document?.state === 'read' && source.document.textSourceId) try { await library.blob(source.document.textSourceId); return {source, textSourceId: source.document.textSourceId, reused: true}; } catch (error) { if (error.status !== 404) throw error; }
      const done = await readWords(source, await place(input.subject));
      return {source: done.source, textSourceId: done.text?.id || null, ...(done.attachError ? {attachError: done.attachError} : {})};
    },
  };
}
