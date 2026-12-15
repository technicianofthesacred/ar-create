// macOS starts background services with a bare search path (/usr/bin:/bin:/usr/sbin:/sbin), so after a
// restart the app could not find ffmpeg and every new recording was saved but never transcribed.
// When a program the app runs is missing, ask the owner's login shell where its programs are, and add only
// the folders that hold a missing one. They go last, so nothing already found changes, and no folder name
// from one machine is written here.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const SYSTEM = '/usr/bin:/bin:/usr/sbin:/sbin';
const PROGRAMS = ['ffmpeg', 'ffprobe', 'pdftotext'];
const MARK = '__tool_path__';
const split = value => String(value || '').split(path.delimiter).filter(Boolean);

const canRun = file => {try {fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile();} catch {return false;}};

let remembered;
function loginShellPath() {
  if (remembered !== undefined) return remembered;
  try {
    const shell = process.env.SHELL || os.userInfo().shell || '/bin/sh';
    const out = execFileSync(shell, ['-lc', `printf '${MARK}%s${MARK}' "$PATH"`], {
      env: {HOME: os.homedir(), PATH: SYSTEM}, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
    });
    remembered = out.split(MARK)[1] || '';
  } catch {remembered = '';}
  return remembered;
}

export function withToolFolders(current, {programs = PROGRAMS, ask = loginShellPath, has = canRun} = {}) {
  const parts = split(current || SYSTEM);
  const missing = () => programs.filter(name => !parts.some(folder => has(path.join(folder, name))));
  if (missing().length) for (const folder of split(ask())) {
    if (path.isAbsolute(folder) && !parts.includes(folder) && missing().some(name => has(path.join(folder, name)))) parts.push(folder);
  }
  return parts.join(path.delimiter);
}
