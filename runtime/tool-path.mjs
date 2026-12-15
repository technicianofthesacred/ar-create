// macOS starts background services with a bare search path (/usr/bin:/bin:/usr/sbin:/sbin), so after a
// restart the app could not find Homebrew's ffmpeg and every new recording was saved but never transcribed.
// Homebrew's folders are added last, so nothing already found changes.
import fs from 'node:fs';
import path from 'node:path';

const FOLDERS = ['/opt/homebrew/bin', '/usr/local/bin'];

export function withToolFolders(current, {folders = FOLDERS, exists = fs.existsSync} = {}) {
  const parts = (current || '/usr/bin:/bin:/usr/sbin:/sbin').split(path.delimiter).filter(Boolean);
  for (const folder of folders) if (!parts.includes(folder) && exists(folder)) parts.push(folder);
  return parts.join(path.delimiter);
}
