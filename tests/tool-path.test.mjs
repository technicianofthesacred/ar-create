import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withToolFolders} from '../runtime/tool-path.mjs';

const all = () => true;
test('a background start gains Homebrew folders, after the system ones', () => {
  assert.equal(withToolFolders('/usr/bin:/bin:/usr/sbin:/sbin', {exists: all}), '/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin:/usr/local/bin');
});
test('folders already listed keep their place and missing folders are not added', () => {
  assert.equal(withToolFolders('/opt/homebrew/bin:/usr/bin', {exists: all}), '/opt/homebrew/bin:/usr/bin:/usr/local/bin');
  assert.equal(withToolFolders('/usr/bin', {exists: () => false}), '/usr/bin');
});
test('an empty path still finds the system tools', () => {
  assert.equal(withToolFolders('', {exists: () => false}), '/usr/bin:/bin:/usr/sbin:/sbin');
});
test('the app applies it at startup, before any host tool is set', () => {
  const source = fs.readFileSync(new URL('../serve.mjs', import.meta.url), 'utf8');
  const applied = source.indexOf('process.env.PATH=withToolFolders(process.env.PATH)');
  assert.ok(applied > 0 && applied < source.indexOf('await createServer('));
});
