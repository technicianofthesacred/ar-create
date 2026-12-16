import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withToolFolders} from '../runtime/tool-path.mjs';

const SYSTEM = '/usr/bin:/bin:/usr/sbin:/sbin';
const programs = ['ffmpeg', 'pdftotext'];
const holding = (...files) => file => files.includes(file);

test('a background start gains the folder that holds ffmpeg, after the system ones, and no other folder', () => {
  const ask = () => '/home/me/private/bin:/tools/bin:/usr/bin';
  assert.equal(withToolFolders(SYSTEM, {programs, ask, has: holding('/tools/bin/ffmpeg', '/tools/bin/pdftotext', '/home/me/private/bin/claude')}), SYSTEM + ':/tools/bin');
});
test('when everything is already found the shell is not asked and the order is kept', () => {
  const ask = () => assert.fail('the login shell was asked for nothing');
  assert.equal(withToolFolders('/tools/bin:/usr/bin', {programs, ask, has: holding('/tools/bin/ffmpeg', '/usr/bin/pdftotext')}), '/tools/bin:/usr/bin');
});
test('a program that is nowhere changes nothing', () => {
  assert.equal(withToolFolders('/usr/bin', {programs, ask: () => '/tools/bin', has: () => false}), '/usr/bin');
  assert.equal(withToolFolders('', {programs, ask: () => '', has: () => false}), SYSTEM);
});
test('a folder given relative to somewhere is never added', () => {
  assert.equal(withToolFolders('/usr/bin', {programs, ask: () => 'bin:.', has: file => !file.startsWith('/usr/bin')}), '/usr/bin');
});
test('the app applies it at startup, before any host tool is set', () => {
  const source = fs.readFileSync(new URL('../serve.mjs', import.meta.url), 'utf8');
  const applied = source.indexOf('process.env.PATH=withToolFolders(process.env.PATH)');
  assert.ok(applied > 0 && applied < source.indexOf('await createServer('));
});
