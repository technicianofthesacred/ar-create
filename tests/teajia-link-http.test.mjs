// The Teajia link through the real server, the real Library, the CLI and the command registry. A fake Teajia connector
// stands in; the key is injected, nothing here reads a real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {syntheticHome} from '../scripts/demo.mjs';
import {createServer} from '../runtime/server.mjs';
import {run} from '../agents/cli/ar-create.mjs';
import {startTeajia,KEY} from './helpers/fake-teajia.mjs';

const repo=path.resolve(import.meta.dirname,'..');
const words={kept_id:'k-http',kind:'words',words:'Tea is the reason we sat down.\nThe talk was the reason we stayed.',about:[{type:'sit',name:'Porch sit'}],said_at:'2026-12-16T04:00:00Z'};

async function setup(t){
 const fixture=syntheticHome(),config=JSON.parse(fs.readFileSync(fixture.config,'utf8'));
 const teajia=await startTeajia({entries:[words],acceptsWisdomClaims:true});
 const server=await createServer({dataDir:config.dataDir,publicDir:path.join(repo,'public'),studyOriginalRoots:config.studyOriginalRoots,sharedArticles:true,researchEnabled:false,
  teajiaLink:{readKey:async()=>({key:KEY}),baseUrl:teajia.origin}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 t.after(async()=>{await new Promise(r=>server.close(r));await teajia.close();fs.rmSync(fixture.dir,{recursive:true,force:true});});
 const url='http://127.0.0.1:'+server.address().port;
 const cli=async(args,input,actor='agent:claude-code')=>run(['--url',url,'--actor',actor,...args,...(input?['--input','-']:[])],{stdin:async()=>JSON.stringify(input)});
 return {url,cli,teajia,capabilities:await (await fetch(url+'/api/capabilities')).json()};
}

test('the link is in the registry and the CLI; reads are read-only, nothing is human-only',async t=>{
 const f=await setup(t),byName=Object.fromEntries(f.capabilities.commands.map(c=>[c.name,c]));
 const names=['teajia-link','teajia-link.setup','teajia-link.kept','teajia-link.offers','teajia-link.check','teajia-link.offer'];
 for(const name of names){assert.ok(byName[name],name);assert.deepEqual(byName[name].actors,['any'],name);assert.equal(byName[name].section,'outputs',name);}
 for(const name of names.slice(0,4))assert.equal(byName[name].readOnly,true,name);
 for(const name of names.slice(4))assert.notEqual(byName[name].readOnly,true,name);
 assert.match(JSON.stringify((await run(['--help'])).result.commands),/teajia status\|setup\|check\|kept\|offers\|offer/);
});

test('an agent keeps from Teajia into the real Library, then offers those exact words back as an article draft',async t=>{
 const f=await setup(t);
 const checked=await f.cli(['teajia','check'],{});
 assert.equal(checked.exitCode,0,JSON.stringify(checked.result));
 assert.equal(checked.result.kept,1);assert.equal(checked.result.taken,1);
 const folders=await (await fetch(f.url+'/api/library/folders?domain=library')).json();
 const shelf=folders.folders.find(x=>x.name==='Kept from Claude');
 assert.ok(shelf,'one Library folder holds what was kept');
 const kept=await f.cli(['teajia','kept']);
 const [record]=kept.result.kept;
 assert.equal(record.phase,'taken');
 assert.ok(shelf.sourceIds.includes(record.source.id));
 const source=await f.cli(['library','read'],{sourceId:record.source.id});
 assert.equal(source.exitCode,0,JSON.stringify(source.result));
 assert.ok(String(source.result.text||source.result.source?.text||JSON.stringify(source.result)).includes('Tea is the reason we sat down.'));
 const wisdomClaimUses = [{ block_index: 0, claim_id: 'menghai-county:mengsong-naka', rev_used: 2, use_kind: 'prose' }];
 const offered=await f.cli(['teajia','offer'],{operationId:randomUUID(),kind:'article',sourceId:record.source.id,title:'Why we stayed',wisdomClaimUses,blocks:[{type:'paragraph',text:'Tea is the reason we sat down.'},{type:'quote',text:'The talk was the reason we stayed.'}]});
 assert.equal(offered.exitCode,0,JSON.stringify(offered.result));
 assert.equal(offered.result.phase,'offered');
 const sent=f.teajia.seen.confirms.find(c=>c.name==='create_article_draft').args;
 assert.deepEqual(sent.wisdom_claim_uses, wisdomClaimUses);
 assert.equal(sent.ar_source_id,record.source.id);assert.equal(sent.ar_source_hash,record.source.hash);
 const refused=await f.cli(['teajia','offer'],{operationId:randomUUID(),kind:'article',sourceId:record.source.id,title:'x',blocks:[{type:'paragraph',text:'Words he never said.'}]});
 assert.notEqual(refused.exitCode,0);assert.match(JSON.stringify(refused.result),/not in his words/);
 for(const output of [checked,kept,offered])assert.ok(!JSON.stringify(output).includes(KEY));
});
