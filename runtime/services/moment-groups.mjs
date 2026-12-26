// Groups of moments, and links between two moments: what he puts together himself, and what an assistant suggests for him
// to keep or not. They live in the moments record (moments.mjs), beside the moments they hold; these are the changes to it.
// A group has a name he gave it, never a label made for him, and a moment can be in many. A link joins two moments and says
// why in one line. A suggestion always says why too, changes nothing until he answers, and one he said no to is not made again.
import {randomUUID} from 'node:crypto';
import {StateError} from '../store.mjs';

const MAX_GROUPS=300,MAX_IN_GROUP=500,MAX_LINKS=5000,MAX_WAITING=200,MAX_NAME=120,MAX_WHY=300;
const fail=(message,status=400)=>{throw new StateError(message,status);};
const line=(value,max,what)=>{const text=typeof value==='string'?value.replace(/\s+/g,' ').trim():'';if(!text||text.length>max)fail(what+' is one line of up to '+max+' characters.');return text;};
const same=(a,b)=>a.toLocaleLowerCase()===b.toLocaleLowerCase();
const listOk=v=>v===undefined||Array.isArray(v)&&v.every(x=>x&&typeof x==='object'&&typeof x.id==='string');
/** A record from before there were groups has none of these and is still whole. */
export const groupsOk=v=>listOk(v.groups)&&(v.groups||[]).every(g=>typeof g.name==='string'&&Array.isArray(g.moments))&&listOk(v.links)&&listOk(v.suggestions);

const liveIn=record=>new Set(record.moments.filter(m=>!m.letGoAt).map(m=>m.id));
const has=(record,id)=>liveIn(record).has(id)||fail('That moment is not here.',404);
const groupOf=(record,id)=>(record.groups||[]).find(g=>g.id===id&&!g.letGoAt)||fail('That group is not here.',404);
const free=(record,name,but=null)=>{if((record.groups||[]).some(g=>!g.letGoAt&&g.id!==but&&same(g.name,name)))fail('There is already a group called “'+name+'”.',409);};
const joined=(record,a,b)=>(record.links||[]).find(l=>!l.letGoAt&&(l.a===a&&l.b===b||l.a===b&&l.b===a));

function makeGroup(record,name,moments,{at,by}){
 free(record,name);if((record.groups||[]).filter(g=>!g.letGoAt).length>=MAX_GROUPS)fail('There are '+MAX_GROUPS+' groups, which is as many as this holds.',409);
 const group={id:randomUUID(),name,moments:[...new Set(moments)],at,by};(record.groups||=[]).push(group);return group.id;
}
function makeLink(record,a,b,why,{at,by}){
 if(a===b)fail('A link joins two different moments.');has(record,a);has(record,b);
 const had=joined(record,a,b);if(had){if(why)had.why=why;return had.id;}
 if((record.links||[]).length>=MAX_LINKS)fail('There are '+MAX_LINKS+' links, which is as many as this holds.',409);
 const link={id:randomUUID(),a,b,why,at,by};(record.links||=[]).push(link);return link.id;
}
/** The changes that are his: each works on the next record and answers with the id it touched. */
export const GROUP_CHANGES=Object.freeze({
 /** A new group, with its first moment when one is named, or a new name for one he has. */
 group:{fields:['groupId','name','momentId'],what:'group',work(record,i,now){
  const name=line(i.name,MAX_NAME,'A group\'s name');if(i.momentId!==undefined)has(record,i.momentId);
  if(i.groupId===undefined)return makeGroup(record,name,i.momentId===undefined?[]:[i.momentId],now);
  if(i.momentId!==undefined)fail('Name the group, or put a moment in it; not both at once.');
  const g=groupOf(record,i.groupId);free(record,name,g.id);g.name=name;return g.id;}},
 /** Put a moment in a group, at the end or before another. */
 'group-put':{fields:['groupId','momentId','before'],what:'put in a group',work(record,i){
  const g=groupOf(record,i.groupId);has(record,i.momentId);const list=g.moments.filter(id=>id!==i.momentId),at=i.before==null?list.length:list.indexOf(i.before);
  if(at<0||i.before===i.momentId)fail('This group changed since you looked. Read it again; nothing was changed.',409);
  if(list.length>=MAX_IN_GROUP)fail('A group holds up to '+MAX_IN_GROUP+' moments.',409);
  list.splice(at,0,i.momentId);g.moments=list;return g.id;}},
 'group-take':{fields:['groupId','momentId'],what:'taken out of a group',work(record,i){
  const g=groupOf(record,i.groupId);if(!g.moments.includes(i.momentId))fail('That moment is not in this group.',404);g.moments=g.moments.filter(id=>id!==i.momentId);return g.id;}},
 /** Let a group go, or bring it back. Its moments stay marked either way. */
 'group-let-go':{fields:['groupId','again'],what:'group let go',work(record,i,{at}){
  const g=(record.groups||[]).find(x=>x.id===i.groupId);if(!g||!!g.letGoAt!==(i.again===true))fail('That group is not here.',404);
  if(i.again===true){free(record,g.name,g.id);delete g.letGoAt;}else g.letGoAt=at;return g.id;}},
 link:{fields:['momentId','otherId','why'],what:'link',work(record,i,now){return makeLink(record,i.momentId,i.otherId,i.why===undefined||i.why===''?'':line(i.why,MAX_WHY,'Why they belong together'),now);}},
 unlink:{fields:['linkId','again'],what:'link let go',work(record,i,{at}){
  const l=(record.links||[]).find(x=>x.id===i.linkId);if(!l||!!l.letGoAt!==(i.again===true))fail('That link is not here.',404);
  if(i.again===true){if(joined(record,l.a,l.b))fail('These two are linked already.',409);delete l.letGoAt;}else l.letGoAt=at;return l.id;}},
 /** His answer to a suggestion: keep it, and it happens; or not this, and it is not suggested again. again:true asks it once more. */
 answer:{fields:['suggestionId','keep','again'],what:'suggestion answered',async work(record,i,now,{intoIdea}){
  const s=(record.suggestions||[]).find(x=>x.id===i.suggestionId);if(!s)fail('That suggestion is not here.',404);
  if(i.again===true){if(s.answer!=='no')fail('Only a suggestion you said no to can be asked again.',409);delete s.answer;delete s.answeredAt;return s.id;}
  if(typeof i.keep!=='boolean')fail('keep is true or false.');if(s.answer)fail('You answered this one already.',409);
  if(i.keep){
   if(s.kind==='group'){const live=liveIn(record);s.madeId=makeGroup(record,s.name,s.moments.filter(id=>live.has(id)),now);}
   else if(s.kind==='link')s.madeId=makeLink(record,s.momentId,s.otherId,s.why,now);
   else{has(record,s.momentId);await intoIdea(s.ideaId,s.momentId);}
  }
  s.answer=i.keep?'yes':'no';s.answeredAt=now.at;return s.id;}},
});
export const SUGGEST_FIELDS=Object.freeze(['kind','name','momentIds','momentId','otherId','ideaId','why']);
/** What an assistant may do: suggest that moments belong in one group, that two are linked, or that one fits an idea. */
export function suggest(record,i,{at,by},{ideas}){
 const why=line(i.why,MAX_WHY,'Why they belong together'),live=liveIn(record);let s;
 if(i.kind==='group'){
  const name=line(i.name,MAX_NAME,'A group\'s name'),moments=Array.isArray(i.momentIds)?[...new Set(i.momentIds)]:[];
  if(moments.length<2||moments.length>MAX_IN_GROUP)fail('Suggest a group of two moments or more.');moments.forEach(id=>has(record,id));free(record,name);
  s={kind:'group',name,moments};
 }else if(i.kind==='link'){
  has(record,i.momentId);has(record,i.otherId);if(i.momentId===i.otherId)fail('A link joins two different moments.');if(joined(record,i.momentId,i.otherId))fail('These two are linked already.',409);
  s={kind:'link',momentId:i.momentId,otherId:i.otherId};
 }else if(i.kind==='idea'){
  has(record,i.momentId);if(!ideas.has(i.ideaId))fail('There is no such idea on the board.',404);if((record.ideas[i.ideaId]||[]).includes(i.momentId))fail('That moment is in this idea already.',409);
  s={kind:'idea',momentId:i.momentId,ideaId:i.ideaId};
 }else fail('kind is group, link or idea.');
 const key=x=>x.kind==='group'?'group '+[...x.moments].sort().join(' '):x.kind==='link'?'link '+[x.momentId,x.otherId].sort().join(' '):'idea '+x.momentId+' '+x.ideaId;
 const before=(record.suggestions||[]).find(x=>key(x)===key(s)&&x.answer!=='yes');
 if(before)fail(before.answer==='no'?'He said no to this one. Leave it.':'This is suggested already and waits for him.',409);
 if((record.suggestions||[]).filter(x=>!x.answer).length>=MAX_WAITING)fail(MAX_WAITING+' suggestions are waiting for him. Leave him those first.',409);
 s={id:randomUUID(),...s,why,at,by};(record.suggestions||=[]).push(s);return s.id;
}
/** What of these is live, with only live moments in it. A suggestion whose moments are gone, or that he did by hand since, is not shown. */
export function groupsNow(record){
 const live=liveIn(record);
 return {
  groups:(record.groups||[]).filter(g=>!g.letGoAt).map(g=>({id:g.id,name:g.name,moments:g.moments.filter(id=>live.has(id)),at:g.at})),
  links:(record.links||[]).filter(l=>!l.letGoAt&&live.has(l.a)&&live.has(l.b)).map(({id,a,b,why})=>({id,a,b,why})),
  suggestions:(record.suggestions||[]).filter(s=>!s.answer&&(s.kind==='group'?s.moments.filter(id=>live.has(id)).length>1:live.has(s.momentId)&&(s.kind==='link'?live.has(s.otherId)&&!joined(record,s.momentId,s.otherId):!(record.ideas[s.ideaId]||[]).includes(s.momentId))))
   .map(({answer,answeredAt,madeId,...s})=>s.kind==='group'?{...s,moments:s.moments.filter(id=>live.has(id))}:s),
 };
}
