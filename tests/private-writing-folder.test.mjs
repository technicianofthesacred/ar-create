// A host may keep its own writing files (profiles, lessons) outside Git: privateEditorialDir, laid out like editorial/.
// All content here is invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {inspect} from '../scripts/install-mag-clients.mjs';
import {loadConfig} from '../config.mjs';
import {EDITORIAL_ROOT, ruleLocation} from '../runtime/services/editorial-rules.mjs';
import {createMagazineVault} from '../runtime/services/magazine-vault/index.mjs';
import {buildMagazineFixture} from './helpers/magazine-fixture.mjs';

const KEYS = ['AR_CREATE_PRIVATE_EDITORIAL_ROOT', 'AR_CREATE_EDITORIAL_SKILL_ROOT'];
function folder(t, files) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ar-private-writing-')));
  for (const [rel, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, rel)), {recursive: true}); fs.writeFileSync(path.join(dir, rel), text); }
  const prior = KEYS.map(k => process.env[k]);
  delete process.env.AR_CREATE_EDITORIAL_SKILL_ROOT; process.env.AR_CREATE_PRIVATE_EDITORIAL_ROOT = dir;
  t.after(() => { KEYS.forEach((k, i) => { if (prior[i] === undefined) delete process.env[k]; else process.env[k] = prior[i]; }); fs.rmSync(dir, {recursive: true, force: true}); });
  return dir;
}

test('a rule in the private folder is used; anything it lacks still comes from editorial/', t => {
  const dir = folder(t, {'LESSONS.md': 'invented lessons'});
  assert.deepEqual(ruleLocation('mag/LESSONS.md'), {root: dir, rel: 'LESSONS.md'});
  assert.deepEqual(ruleLocation('arcreate/brands/teajia.md'), {root: EDITORIAL_ROOT, rel: 'brands/teajia.md'});
  assert.deepEqual(ruleLocation('mag/stages/source.md'), {root: EDITORIAL_ROOT, rel: 'stages/mag/source.md'});
});

test('the carousel guide stays the repo\'s own, and a link in the private folder is not followed', t => {
  const dir = folder(t, {'stages/arcreate/carousel-guide.md': 'x', 'elsewhere.md': 'y'});
  fs.symlinkSync(path.join(dir, 'elsewhere.md'), path.join(dir, 'LESSONS.md'));
  assert.equal(ruleLocation('arcreate/stages/carousel-guide.md').root, EDITORIAL_ROOT);
  assert.equal(ruleLocation('mag/LESSONS.md').root, EDITORIAL_ROOT);
});

test('a brand profile is read from the private folder, even one the repo does not have', t => {
  folder(t, {'brands/personal.md': 'invented profile', 'brands/only-here.md': 'invented too'});
  const f = buildMagazineFixture(); t.after(f.cleanup);
  const vault = createMagazineVault({vaultRoot: f.vault, dataDir: f.data, editorialRoot: EDITORIAL_ROOT});
  assert.equal(vault.brandRead({id: 'personal'}).text, 'invented profile');
  assert.equal(vault.brandRead({id: 'only-here'}).text, 'invented too');
  assert.equal(vault.brandRead({id: 'teajia'}).text, fs.readFileSync(path.join(EDITORIAL_ROOT, 'brands/teajia.md'), 'utf8'));
});

test('the setting takes a real folder outside the checkout, and is off by default', t => {
  const dir = folder(t, {'LESSONS.md': 'x'}), data = path.join(dir, 'data'), file = path.join(dir, 'local.json'); fs.mkdirSync(data);
  const load = extra => { fs.writeFileSync(file, JSON.stringify({dataDir: data, allowScratchRoots: true, ...extra})); return loadConfig({AR_CREATE_CONFIG: file}); };
  assert.equal(load({}).privateEditorialDir, null);
  assert.equal(load({privateEditorialDir: dir}).privateEditorialDir, dir);
  assert.throws(() => load({privateEditorialDir: EDITORIAL_ROOT}), /outside the package checkout/);
  assert.throws(() => load({privateEditorialDir: path.join(dir, 'missing')}));
});

test('the client installer adds a general version, but never puts it over an owner\'s own installed file', t => {
  const dir = folder(t, {'general.md': 'Yours lives in privateEditorialDir.\n', 'owner.md': 'invented owner text\n'});
  const row = to => ({from: path.join(dir, 'general.md'), to: path.join(dir, to), label: to, originalSha: null, isNew: true, mode: 0o644});
  const [over, fresh] = inspect([row('owner.md'), row('not-there.md')], {versions: () => [createHash('sha256').update('invented owner text\n').digest('hex')]});
  assert.match(over.action, /^kept/);
  assert.equal(fresh.action, 'add');
});
