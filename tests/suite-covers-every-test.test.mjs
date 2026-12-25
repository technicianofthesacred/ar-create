// For months about a hundred test files beside the code never ran, and nothing said so.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = file => readFileSync(path.join(root, file), 'utf8');
const globsIn = command => command.split(/\s+/).filter(word => word.endsWith('.test.mjs'));

test('npm test and CI both run every tracked test file', () => {
  const tracked = execFileSync('git', ['ls-files', '--', '*.test.mjs'], {cwd: root, encoding: 'utf8'}).trim().split('\n');
  assert.ok(tracked.length > 500, 'git lists the test files');
  const local = globsIn(JSON.parse(read('package.json')).scripts.test);
  const ci = globsIn(read('.github/workflows/ci.yml').split('\n').find(line => line.includes('node --test $CONCURRENCY')));
  assert.deepEqual(ci, local, 'npm test and CI name the same files');
  const missed = tracked.filter(file => !local.some(glob => path.matchesGlob(file, glob)));
  assert.deepEqual(missed, [], 'add the folder to npm test and .github/workflows/ci.yml');
});
