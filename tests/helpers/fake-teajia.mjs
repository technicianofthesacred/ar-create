// A fake Teajia connector for the Teajia link tests: the keep tools and the offer tools, every write preview then confirm.
import http from 'node:http';
import {randomUUID} from 'node:crypto';

export const KEY='k'.repeat(40);
export const PHOTO=Buffer.from([0xff,0xd8,0xff,0xe0,1,2,3,4]);

/** A Teajia connector with the three keep tools and the two offer tools; every write is preview then confirm. */
export async function startTeajia({entries=[],keepDoor=true,acceptsArFields=true,acceptsWisdomClaims=false}={}){
 const waiting=new Map(entries.map(e=>[e.kept_id,{...e}]));
 const seen={calls:[],confirms:[],unauthorised:0,photoFetches:0};
 const tickets=new Map();
 const tools=[...(keepDoor?['list_kept','mark_kept_taken']:[]),'offer_photograph','create_article_draft','offer_tea_note'];
 const server=http.createServer(async(req,res)=>{
  const chunks=[];for await(const c of req)chunks.push(c);
  if(req.url.startsWith('/media/')){seen.photoFetches++;res.writeHead(200,{'content-type':'image/jpeg'});res.end(PHOTO);return;}
  if(req.headers.authorization!=='Bearer '+KEY){seen.unauthorised++;res.writeHead(401,{'content-type':'application/json'});res.end('{"error":"unauthorized"}');return;}
  const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const answer=result=>{res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:body.id,result}));};
  if(body.method==='tools/list'){answer({tools:tools.map(name=>({name,inputSchema:{type:'object',properties:{confirm:{},...(acceptsArFields?{ar_source_id:{},ar_source_hash:{}}:{}),...(name==='create_article_draft'&&acceptsWisdomClaims?{wisdom_claim_uses:{}}:{})}}}))});return;}
  const {name,arguments:args}=body.params;seen.calls.push({name,args});
  const out=value=>answer({content:[{type:'text',text:JSON.stringify(value)}],structuredContent:value});
  if(!tools.includes(name)){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({jsonrpc:'2.0',id:body.id,error:{code:-32601,message:'Unknown tool: '+name}}));return;}
  if(name==='mark_kept_taken'&&waiting.get(args.kept_id)?.taken){out({error:'already_taken',message:'Taken already.'});return;}
  if(!acceptsArFields&&('ar_source_id' in args)){out({error:'unknown field ar_source_id'});return;}
  if(name==='list_kept'){out({entries:[...waiting.values()].filter(e=>!e.taken)});return;}
  if(!args.confirm){const t=randomUUID();tickets.set(t,{name,args});out({preview:{tool:name},confirmation_token:t});return;}
  const ticket=tickets.get(args.confirm);tickets.delete(args.confirm);
  const {confirm,...rest}=args;
  if(!ticket||ticket.name!==name||JSON.stringify(ticket.args)!==JSON.stringify(rest)){out({error:'invalid_or_expired_confirmation_token'});return;}
  seen.confirms.push({name,args:rest});
  if(name==='mark_kept_taken'){const e=waiting.get(args.kept_id);if(e){e.taken=true;delete e.words;}out({ok:true});return;}
  if(name==='offer_photograph'){out({ok:true,photograph_id:'ph-1',product_id:args.product_id});return;}
  if(name==='offer_tea_note'){out({committed:true,journal_entry_id:'j-3',sitting_id:'s-4'});return;}
  out({ok:true,article_id:'art-9',slug:'a-cup'});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 return {origin,seen,waiting,close:()=>new Promise(r=>server.close(r))};
}

