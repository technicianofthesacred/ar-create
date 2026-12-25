import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';
const lock=JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname,'../runtime/package-lock.json'),'utf8'));
const atLeast=(version,minimum)=>{const actual=version.split('.').map(Number),wanted=minimum.split('.').map(Number);for(let i=0;i<3;i++){if(actual[i]>wanted[i])return true;if(actual[i]<wanted[i])return false;}return true;};
test('every installed Tiptap core and ProseMirror view is past the advisory ranges',()=>{
 for(const [name,entry] of Object.entries(lock.packages)){
  if(name.endsWith('/@tiptap/core'))assert.ok(atLeast(entry.version,'3.30.5'),`${name} retains vulnerable Markdown attribute parsers`);
  if(name.endsWith('/prosemirror-view'))assert.ok(atLeast(entry.version,'1.42.3'),`${name} retains vulnerable paste handling`);
 }
});
test('Tiptap packages keep their exact matching peer family',()=>{const versions=new Set(Object.entries(lock.packages).filter(([name])=>/node_modules\/@tiptap\/[^/]+$/.test(name)).map(([,entry])=>entry.version));assert.equal(versions.size,1,'Mixed Tiptap families risk schema/peer incompatibility');});
test('live connections and process launching are past their December 2026 advisories',()=>{
 const study=JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname,'../mcp/study/package-lock.json'),'utf8')),seen=new Set();
 // A crafted connection could exhaust memory in ws (GHSA-37g9-w4hg-h9qr), and cross-spawn could be made to run extra commands on Windows (GHSA-ghv9-86vm-4v8m).
 for(const packages of [lock.packages,study.packages])for(const [name,entry] of Object.entries(packages))for(const [dependency,minimum] of [['ws','8.23.4'],['cross-spawn','7.1.2']])if(name.endsWith('node_modules/'+dependency)){seen.add(dependency);assert.ok(atLeast(entry.version,minimum),`${name} ${entry.version} is older than ${minimum}`);}
 assert.deepEqual([...seen].sort(),['cross-spawn','ws']);
});
test('the page reader is past the advisory that let a crafted page stop the app',()=>{
 // GHSA-wp8c-jm64-5g84. jsdom 25 asks for parse5 7, so runtime/package.json moves parse5 alone.
 const found=Object.entries(lock.packages).filter(([name])=>name.endsWith('node_modules/parse5'));
 assert.ok(found.length);for(const [name,entry] of found)assert.ok(atLeast(entry.version,'8.1.1'),name);
});
