import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {treeHashes} from './helpers/magazine-fixture.mjs';

// A running owner stages each journal month and each outbox descriptor beside its final name, then renames it. The staged
// file can be gone between listing and reading; every other file must still be hashed, and its loss must still be an error.
test('treeHashes leaves out only the files the journal and the activity outbox are still staging', t => {
 const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tree-hashes-'));
 t.after(() => fs.rmSync(root, {recursive: true, force: true}));
 const id = 'a'.repeat(64), put = rel => {fs.mkdirSync(path.dirname(path.join(root, rel)), {recursive: true}); fs.writeFileSync(path.join(root, rel), rel);};
 const kept = [`activity-outbox/${id}.json`, 'activity-outbox/notes.tmp', `activity-outbox/short.json.${randomUUID()}.tmp`, `magazine/${id}.json.${randomUUID()}.tmp`, 'journal/2026-12.jsonl'];
 for (const rel of kept) put(rel);
 put(`activity-outbox/${id}.json.${randomUUID()}.tmp`); put(`journal/2026-12.jsonl.${randomUUID()}.tmp`);
 assert.deepEqual(Object.keys(treeHashes(root)).sort(), [...kept].sort());
});
