// The words in a PDF or a Word file, read on this Mac: pdftotext (Homebrew's poppler) for PDFs and macOS's own textutil
// for Word, rich text and OpenDocument files. Nothing leaves the machine. A document that cannot be read is named as such
// with a plain reason, and `again` says whether trying once more could help.
import path from 'node:path';
import {execFile} from 'node:child_process';
import {withToolFolders} from '../tool-path.mjs';

const WORD = new Set(['.doc', '.docx', '.rtf', '.rtfd', '.odt']);
/** The largest text the Library keeps readable is 2 MB; leave room for the heading above it. */
const MAX_TEXT = 1_900_000;
const TIMEOUT = 90_000;

/** 'pdf', 'word' or null: what kind of document the reader can open, from the file's name. */
export const documentKind = name => {const ext = path.extname(String(name || '')).toLowerCase(); return ext === '.pdf' ? 'pdf' : WORD.has(ext) ? 'word' : null;};

function run(program, args, {env = process.env} = {}) {
  return new Promise(resolve => {
    execFile(program, args, {env: {...env, PATH: withToolFolders(env.PATH)}, timeout: TIMEOUT, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8'}, (error, stdout, stderr) => resolve({error, stdout: stdout || '', stderr: stderr || ''}));
  });
}

/** A PDF's text comes in printed lines. Lines of one paragraph are joined; a short line keeps its own break. */
export function paragraphs(text) {
  const blocks = text.replace(/\r\n?/g, '\n').replace(/\f/g, '\n\n').replace(/[ \t]+\n/g, '\n').split(/\n{2,}/);
  return blocks.map(block => {
    const lines = block.split('\n').map(line => line.trim()).filter(Boolean), widest = Math.max(0, ...lines.map(line => line.length));
    return lines.reduce((out, line, i) => {
      if (!i) return line;
      const before = lines[i - 1];
      if (/[a-zà-ÿ]-$/.test(out) && /^[a-zà-ÿ]/.test(line)) return out.slice(0, -1) + line;
      return out + (widest > 50 && before.length > widest * 0.6 ? ' ' : '\n') + line;
    }, '');
  }).filter(Boolean).join('\n\n');
}

const failed = (reason, message, again, extra = {}) => ({state: again ? 'failed' : 'kept', reason, message, ...extra});

/** Read one document. Answers {state:'read', text, words, pages?}, or {state:'failed'|'kept', reason, message}: `failed`
    when trying again can help, `kept` when the file is simply one without words the app can read. */
export async function readDocument(file, name = file, {programs = {}, env = process.env} = {}) {
  const kind = documentKind(name);
  if (!kind && /\.(heic|heif)$/i.test(name)) return failed('unreadable-kind', 'This photograph is in a format the app cannot show yet (HEIC). It is kept as it is. Added again as a JPEG, it will show.', false);
  if (!kind) return failed('unreadable-kind', 'This kind of file has no words the app can read. It is kept as it is.', false);
  const pdf = kind === 'pdf';
  const {error, stdout, stderr} = pdf ? await run(programs.pdftotext || 'pdftotext', ['-enc', 'UTF-8', '-q', file, '-'], {env}) : await run(programs.textutil || '/usr/bin/textutil', ['-convert', 'txt', '-encoding', 'UTF-8', '-stdout', file], {env});
  const what = pdf ? 'PDF' : 'document';
  if (error) {
    if (error.code === 'ENOENT') return failed('reader-missing', `The part that reads ${pdf ? 'PDFs' : 'Word files'} is not on this Mac. The file itself is safe.`, true);
    if (error.killed) return failed('too-slow', `Reading this ${what} took too long and was stopped. The file itself is safe.`, true);
    if (/password|encrypt/i.test(stderr) || pdf && error.code === 3) return failed('locked', `This ${what} is locked, so its words could not be read. It is kept as it is.`, false);
    return failed('damaged', `This ${what} could not be opened. The file may be damaged. It is kept as it is.`, false);
  }
  // pdftotext ends every page with a form feed.
  const pages = pdf ? (stdout.match(/\f/g) || []).length || null : null;
  const text = pdf ? paragraphs(stdout) : stdout.replace(/\r\n?/g, '\n').replace(/[\u2028\v\f]/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const words = (text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
  if (!words) return pdf ? failed('scan', 'This PDF is a scan with no text in it. It is kept as a picture.', false, {pages}) : failed('empty', 'There are no words in this document. It is kept as it is.', false);
  if (Buffer.byteLength(text) > MAX_TEXT) return failed('too-long', `The text of this ${what} is longer than the app can hold in one piece. It is kept as it is.`, false, {pages});
  return {state: 'read', text, words, pages};
}
