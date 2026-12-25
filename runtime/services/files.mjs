import fs from 'node:fs';
import {AsyncLocalStorage} from 'node:async_hooks';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { StateError } from '../store.mjs';
// A request-scoped observer can prepare a recoverable activity pointer before
// an owner's receipt commits. It never changes bytes or runs in other requests.
const writeObserver=new AsyncLocalStorage();
export const observeAtomicWrites=(observer,run)=>writeObserver.run(observer,run);
export const withoutAtomicWriteObserver=run=>writeObserver.run(null,run);
export const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export function safeRel(value, allowEmpty = true) {
  if (typeof value !== 'string' || value.length > 1024 || value.includes('\\') || /[\x00-\x1f\x7f]/.test(value) || path.isAbsolute(value)) throw new StateError('Use a relative library path.');
  const parts = value.split('/');
  if ((!allowEmpty && !value) || parts.some(p => p === '..' || p === '.' || p.startsWith('.') || p.includes('.sync-conflict-') || (!p && value))) throw new StateError('Hidden files, conflicts and traversal paths are not available.');
  return value;
}
// macOS exposes /tmp and /var as host-owned symlinks into /private; Linux has real
// /tmp and /var directories. Expand only those two aliases, and only when this host
// actually resolves them into /private, so a root still compares exactly to its
// realpath and every other symlinked root is still refused on both platforms.
export function systemAliasPath(file) {
  const alias = /^\/(tmp|var)(?=\/|$)/.exec(file)?.[0];
  if (!alias) return file;
  let real; try { real = fs.realpathSync(alias); } catch { return file; }
  return real === '/private' + alias ? real + file.slice(alias.length) : file;
}
export function regular(file) {
  const stat = fs.lstatSync(file);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new StateError('Source must be a regular file.', 403);
  if (stat.nlink > 1) throw new StateError('Linked files are read-only.', 403);
  return stat;
}
export function resolveInside(root, rel, { missing = false, directory = false, createParents = false } = {}) {
  safeRel(rel);
  let current = root;
  const parts = rel ? rel.split('/') : [];
  const rootStat = fs.lstatSync(root);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new StateError('Library root must be a real directory.', 403);
  for (let i = 0; i < parts.length; i++) {
    current = path.join(current, parts[i]);
    const final = i === parts.length - 1;
    if (!fs.existsSync(current) && !fs.lstatSync(current, { throwIfNoEntry: false })) {
      if (createParents && (!final || directory)) fs.mkdirSync(current, { mode: 0o700 });
      else if (final && missing) return current;
      else throw new StateError('Folder or source was not found.', 404);
    }
    const stat = fs.lstatSync(current);
    if (stat.isSymbolicLink() || (!final && !stat.isDirectory())) throw new StateError('Symlink paths are not available.', 403);
    if (final && directory && !stat.isDirectory()) throw new StateError('Expected a folder.');
  }
  const real = fs.realpathSync(current);
  if (real !== fs.realpathSync(root) && !real.startsWith(fs.realpathSync(root) + path.sep)) throw new StateError('Path escapes the library.', 403);
  return current;
}
export function atomicWrite(file, bytes, { exclusive = false, expectedHash = null } = {}) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (stat) { regular(file); if (exclusive) throw new StateError('A different file already uses that name.', 409); }
  const temporary = `${file}.${randomUUID()}.tmp`;
  let fd;
  try {
    fd = fs.openSync(temporary, 'wx', 0o600); fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    if (expectedHash !== null && (!fs.existsSync(file) || digest(fs.readFileSync(file)) !== expectedHash)) throw new StateError('File changed during save. Refresh before saving.', 409);
    const observed=writeObserver.getStore()?.({file,bytes,phase:'before'});
    if (exclusive) fs.linkSync(temporary, file); else fs.renameSync(temporary, file);
    const dir = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
    if(observed)writeObserver.getStore()?.({file,bytes,phase:'after',observed});
  } finally { if (fd !== undefined) fs.closeSync(fd); fs.rmSync(temporary, { force: true }); }
}
/** Add one line to a growing private record and force it to disk, without reading or rewriting what is already there.
 * A line cut short by a power cut is left as it is, on a line of its own, and never joins the next one. */
export function appendLine(file, line, { attempts = 3 } = {}) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false }); if (stat) regular(file);
  const fd = fs.openSync(file, fs.constants.O_RDWR | fs.constants.O_APPEND | fs.constants.O_CREAT | fs.constants.O_NOFOLLOW, 0o600);
  let opened;
  try {
    opened = fs.fstatSync(fd);
    const last = Buffer.alloc(1); if (opened.size) fs.readSync(fd, last, 0, 1, opened.size - 1);
    fs.writeFileSync(fd, (opened.size && last[0] !== 10 ? '\n' : '') + line + '\n'); fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  if (!stat) { const dir = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); } }
  // An older release writes this file whole and swaps it in. If that happened meanwhile, the line belongs in the new one.
  const now = fs.lstatSync(file, { throwIfNoEntry: false });
  if (now?.ino === opened.ino && now.dev === opened.dev) return;
  if (attempts <= 1) throw new StateError('File changed during save. Refresh before saving.', 409);
  if (!now || !fs.readFileSync(file, 'utf8').split('\n').includes(line)) appendLine(file, line, { attempts: attempts - 1 });
}
/** Replace a small private record whole: a spare file, forced to disk, then swapped in. A power cut leaves the old one
 * or the new one, never an empty one. Unlike atomicWrite it is not part of a request's saved activity. */
export function durableReplace(file, bytes) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    const fd = fs.openSync(temporary, 'wx', 0o600);
    try { fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(temporary, file);
    const dir = fs.openSync(path.dirname(file), 'r'); try { fs.fsyncSync(dir); } finally { fs.closeSync(dir); }
  } finally { fs.rmSync(temporary, { force: true }); }
}
/** Keep the version about to be replaced, in history/<name>/ beside the record; the newest `keep` stay. */
export function keepEarlier(file, { keep = 40, now = Date.now } = {}) {
  let bytes; try { bytes = fs.readFileSync(file); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const dir = path.join(path.dirname(file), 'history', path.basename(file, '.json'));
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const names = () => fs.readdirSync(dir).filter(name => /^\d{15}-[a-f0-9]{8}\.json$/.test(name)).sort();
  const before = names(), mark = digest(bytes).slice(0, 8);
  if (before.at(-1)?.endsWith(`-${mark}.json`)) return path.join(dir, before.at(-1));
  // Always after the last one kept, also when two saves land in one millisecond or the clock steps back.
  const at = Math.max(now(), Number(before.at(-1)?.slice(0, 15) || 0) + 1), kept = path.join(dir, `${String(at).padStart(15, '0')}-${mark}.json`);
  durableReplace(kept, bytes);
  for (const old of names().slice(0, -keep)) fs.rmSync(path.join(dir, old), { force: true });
  return kept;
}
export function readJson(file, fallback) {
  if (!fs.existsSync(file)) return structuredClone(fallback);
  regular(file);
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { throw new Error(`Cannot read ${path.basename(file)}; existing data preserved: ${error.message}`); }
}

/** For trusted backend names (including private dot directories), not API paths. */
export function ensurePrivateDirectory(root, relative = '') {
  if (path.isAbsolute(relative) || relative.split(path.sep).some(p => p === '..') || relative.includes('\0')) throw new Error('Backend directory escapes its data root.');
  let current = root;
  const rootStat = fs.lstatSync(root);
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error('Data root must be a real directory.');
  for (const part of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const found = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!found) fs.mkdirSync(current, { mode: 0o700 });
    else if (found.isSymbolicLink() || !found.isDirectory()) throw new Error('Backend directory cannot be a symlink or file.');
  }
  return current;
}
