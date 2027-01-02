/* Research beside the talk: the retained record's own words, arranged by what Adrian has to do.
   Reads only. Joins repeated findings, places each at the turn it came from, and never adds a verdict. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;if(root)root.ResearchBesideTalkModel=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const GROUPS=[['off','Could be off'],['follow','To follow up'],['share','Before you share it'],['ok','Holds up, or yours to say']];
 const DOMAIN=/\b(?:[a-z0-9-]+\.)+(?:com|org|net|gov|edu|info|io|co|tw|hk|cn|jp|fr|de|uk|tea)\b(?:\/[^\s;,)]*)?/i;
 const REF=/\s*\((?:[RWS]\d+[a-z]?)(?:,\s*[RWS]\d+[a-z]?)*\)/g;
 const ATTR=/^([\p{L}][\p{L} .’'-]*?)(?:\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+to\s+\d{1,2}:\d{2}(?::\d{2})?)?|\s*\([^)]*\)),\s*/u;
 const clean=s=>String(s||'').replace(/\*\*([^*]+)\*\*/g,'$1').trim();
 const sentence=s=>{const t=clean(s).replace(REF,'').trim();return t?t[0].toUpperCase()+t.slice(1):'';};
 const stop=t=>!t||/[.!?…”"]$/.test(t)?t:t+'.';
 const mine=name=>/^adrian\b/i.test(name||'');
 const seconds=value=>{const m=String(value||'').match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);return m?(m[3]===undefined?+m[1]*60+ +m[2]:+m[1]*3600+ +m[2]*60+ +m[3]):null;};
 const clock=n=>n===null?'':n>=3600?Math.floor(n/3600)+':'+String(Math.floor(n%3600/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
 const COMMON=new Set('the and that this with for was were are not but you your they them their his her its our has had have from into about what when who how all any just really only very more most some than then there here been being people things thing'.split(' '));
 const words=s=>[...new Set((String(s).toLocaleLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}-]{2,}/gu)||[]).filter(w=>!COMMON.has(w)).map(w=>w.replace(/(?<=\p{L}{3})s$/u,'')))];
 const shared=(a,b)=>{const B=new Set(words(b));return words(a).filter(w=>B.has(w)).length;};
 const quoted=s=>[...String(s).matchAll(/“([^”\n]+)”|"([^"\n]+)"/g)].map(m=>m[1]||m[2]);

 // One line of the record, in parts. The record separates them with a middle dot.
 function read(point){
  const raw=clean(String(point.originalText||'').split(/\n\s*\n/)[0].replace(/^\s*(?:[-*]|\d+\.)\s+/,'').replace(/^\*\*[RWS]\d+[a-z]?\*\*\s*/i,'')),parts=raw.split(/\s+·\s+/),status=point.declaredStatus||{},first=parts[0]||'';
  const attr=first.match(ATTR),speaker=attr?clean(attr[1]):/^\s*\d{1,2}:\d{2}/.test(first)?point.speaker||'':point.spoken?.[0]?.speaker||'';
  const at=seconds(first)??seconds(point.spoken?.[0]?.location),out={id:point.id,point,label:point.label||'',kind:point.kind,speaker:speaker||point.speaker||'',at,verdict:(status.verdict||'').toLowerCase().split(/\s/)[0],found:[],todo:[],sources:[],quotes:[...(point.spoken||[]).map(s=>s.quote)],refs:[...raw.matchAll(/\(([RWS]\d+[a-z]?)[,)]/g)].map(m=>m[1])};
  const labelled=point.truthStatus?.state==='retained-labelled-finding',derived=!!point.derivedProvenance||!point.declaredStatus;
  if(labelled||derived){const c=point.clarity||{};out.title=sentence(point.title);out.found=[c.supported,c.uncertain,c.rawNote,c.recordedStatement,c.evidenceNeeded].filter(Boolean).map(sentence);out.todo=[c.storyImplication].filter(Boolean).map(sentence);out.type=derived&&point.evidence?.status==='usable'?'checked':'open';return out;}
  if(point.kind==='research-note'){out.title=sentence(point.title);out.found=[sentence(sentence(raw).startsWith(out.title)?sentence(raw).slice(out.title.length).replace(/^[\s.:,]+/,''):raw)].filter(Boolean);out.type='note';return out;}
  const split=rest=>{for(const part of rest){if(DOMAIN.test(part))out.sources.push(...part.split(/;\s*(?![^(]*\))/).map(s=>s.trim()).filter(Boolean));else if(out.sources.length||/^(?:ask|cut|keep|trim|correct|hold|leave|never|narrate)\b/i.test(part))out.todo.push(sentence(part));else out.found.push(sentence(part));}};
  if(point.kind==='speaker-check'){
   const text=first.replace(ATTR,'').replace(/^\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s+to\s+\d{1,2}:\d{2}(?::\d{2})?)?,?\s*/,'');
   out.type='wording';out.title=sentence(text);out.quotes.push(...quoted(first).flatMap(q=>q.split(/…|\.\.\./)));out.issue=sentence(parts[1]);out.todo=parts.slice(2).map(sentence).filter(Boolean);return out;
  }
  let claim=first.replace(ATTR,'');
  if(/^W/i.test(out.label)){out.type='thread';out.quotes.push(...quoted(claim));if(attr||out.quotes.length&&/^["“]/.test(claim))out.title=sentence(claim);else{const trace=claim.match(/^to trace:\s*(.*)$/is);if(trace){out.trace=true;out.todo.push(...trace[1].split(/;\s+/).map(sentence));}else out.found.push(sentence(claim));}split(parts.slice(1));return out;}
  if(/opinion/i.test(point.part||'')){
   out.type='view';const also=claim.match(/^(.*?);\s*([\p{L}][\p{L} .’'-]*?)\s+(\d{1,2}:\d{2}),\s*(.+)$/u);if(also){claim=also[1];out.found.push('Also '+(mine(also[2])?'you':also[2])+' at '+clock(seconds(also[3]))+': '+also[4]);}
   const note=claim.match(/^(.*?)\s*\((.+)\)\s*$/s);if(note){claim=note[1];for(const piece of note[2].replace(/^context:\s*/i,'').split(/;\s*(?=\S*\.\w)/))if(DOMAIN.test(piece))out.sources.push(piece.trim());else out.found.push(sentence(piece));}
   out.quotes.push(...quoted(claim));out.title=sentence(claim);split(parts.slice(1));return out;
  }
  out.type='claim';out.quotes.push(...quoted(claim));out.title=sentence(claim);
  const limit=(status.use||'').match(/\((.+)\)\s*$/s);if(limit)out.found.push(sentence(limit[1]));out.use=(status.use||'').toLowerCase();
  split(parts.slice(1).filter(part=>part!==status.verdict&&part!==status.use));return out;
 }
 const VERDICT={confirmed:'Holds up',mixed:'Partly right',corrected:'Needs a fix',unconfirmed:'No proof found'};

 function finding(lead,joined){
  const all=[lead,...joined],wording=joined.filter(i=>i.type==='wording'),pick=key=>[...new Set(all.flatMap(i=>i[key]))];
  const timed=all.find(i=>i.at!==null&&i.speaker)||all.find(i=>i.at!==null)||lead,who=timed.speaker,item={id:lead.id,ids:all.map(i=>i.id),title:all.find(i=>i.title)?.title||'Untitled finding',speaker:who,at:timed.at,quotes:pick('quotes').map(q=>q.trim()).filter(Boolean),found:[...new Set(all.filter(i=>i===lead||i.type!=='claim').flatMap(i=>i.found))],todo:pick('todo'),sources:pick('sources')};
  for(const extra of joined.filter(i=>i.type==='claim'))if(extra.title)item.found.push([extra.title,...extra.found].map(stop).join(' '));
  for(const extra of wording)if(extra.issue&&!/^corrected fact/i.test(extra.issue))item.found.unshift('How it was said: '+extra.issue[0].toLowerCase()+extra.issue.slice(1));
  const ask=item.todo.some(t=>/^ask\b/i.test(t));
  if(lead.type==='claim'){
   item.status=lead.verdict==='confirmed'&&wording.length?'Needs a fix':VERDICT[lead.verdict]||'Not checked yet';
   item.group=lead.verdict==='confirmed'?wording.length?'off':'ok':lead.verdict==='unconfirmed'&&ask||!VERDICT[lead.verdict]?'follow':'off';
   if(!item.todo.length)item.todo=[lead.use.startsWith('usable')?'You can use this in your text.':lead.use.startsWith('held')?'Leave it out until this is settled.':lead.use.startsWith('quote')?'Keep it as a quote.':lead.verdict&&item.found.length?'Use it only with the limit above.':'Check it before you rely on it.'];
  }else if(lead.type==='view'){item.group=wording.length?'share':'ok';item.status=wording.length?wording[0].issue:mine(who)?'Your view':who?who+'’s view':'An opinion';if(!item.todo.length)item.todo=['Keep it as '+(mine(who)?'your own words.':'a quote.')];}
  else if(lead.type==='thread'){item.group='follow';item.status=all.some(i=>i.trace)?'To trace':'A link to follow';}
  else if(lead.type==='wording'){item.group='share';item.status=lead.issue||'Check the wording';}
  else if(lead.type==='checked'){item.group='ok';item.status='Has a source';}
  else{item.group='follow';item.status=lead.type==='note'?'A note to look into':'Not settled yet';}
  item.found=item.found.map(stop);item.todo=item.todo.map(stop);return item;
 }

 function join(items){
  const byLabel=new Map(),taken=new Set(),leads=new Map();
  for(const i of items)if(i.label&&/^[RW]/i.test(i.label)&&!byLabel.has(i.label))byLabel.set(i.label,i);
  const attach=(lead,i)=>{if(!lead||lead===i||taken.has(lead))return false;taken.add(i);if(!leads.has(lead))leads.set(lead,[]);leads.get(lead).push(i);return true;};
  for(const i of items){
   if(/^[RW]/i.test(i.label)){const base=byLabel.get(i.label);if(base!==i){attach(base,i);continue;}const parent=i.label.match(/^([RW]\d+)[a-z]$/i);if(parent&&i.at===null)attach(byLabel.get(parent[1]),i);}
   else if(i.type==='wording'&&i.refs.length)attach(byLabel.get(i.refs[0]),i);
  }
  const views=items.filter(i=>i.type==='view');
  for(const i of items)if(!taken.has(i)&&!leads.has(i)&&i.at!==null&&(i.type==='wording'||i.type==='open'||i.type==='checked'))attach(views.find(v=>v.speaker===i.speaker&&v.at===i.at&&shared(v.title,i.title+' '+i.quotes.join(' '))>=2),i);
  return items.filter(i=>!taken.has(i)).map(i=>finding(i,leads.get(i)||[]));
 }

 // Curly and straight quotes, and the record's own ellipses, must not hide a line that is really there.
 const flat=s=>String(s).replace(/[“”"‘’]/g,"'").toLocaleLowerCase();
 function place(text,item){
  const hay=flat(text);if(hay.length!==text.length)return null;
  for(const quote of [...item.quotes].sort((a,b)=>b.length-a.length)){const q=flat(quote).replace(/[\s.,;:']+$/,'');if(q.length<4)continue;const at=hay.indexOf(q);if(at>=0)return {from:at,to:at+q.length};}
  const want=words(item.title);if(want.length<2)return null;let best=null,tie=false;
  for(const m of text.matchAll(/[^.!?]+[.!?]*["”]?/g)){const n=shared(item.title,m[0]),lead=m[0].match(/^\s*/)[0].length;if(!best||n>best.n){best={n,from:m.index+lead,to:m.index+m[0].trimEnd().length};tie=false;}else if(n===best.n)tie=true;}
  return best&&!tie&&best.n>=2&&best.n*2>=want.length?{from:best.from,to:best.to}:null;
 }
 /* Where a long turn takes a breath: after a whole sentence, never inside a marked line or a quotation. No word changes. */
 function breaks(text,marks=[]){
  const at=[],ends=/(?:[.!?…]["”’)\]]*\s+(?=\S)|[。！？][」』”]*(?=\S))/g,pairs=(text.match(/"/g)||[]).length%2===0;let start=0,m;
  while((m=ends.exec(text))){const end=m.index+m[0].length,before=text.slice(0,end),wide=text.slice(start,end).replace(/[\u3400-\u9fff]/g,'xx').length;
   if(/\n\s*\n/.test(m[0])){start=end;continue;}
   if(wide<170||text.length-end<70||/^[a-z]/.test(text.slice(end))||pairs&&(before.match(/"/g)||[]).length%2||(before.match(/“/g)||[]).length>(before.match(/”/g)||[]).length||marks.some(k=>k.from<end&&end<k.to))continue;
   at.push(end);start=end;}
  return at;
 }
 function build({points=[],units=[],checked=''}={}){
  const findings=join(points.map(read)),turns=units.map((unit,index)=>({index,speaker:unit.speaker,at:seconds(unit.location)??seconds(unit.text.match(/^\s*\[([\d:]+)\]/)?.[1]),text:unit.text.replace(/\[\d{1,2}:\d{2}(?::\d{2})?\]\s*/g,'').trim(),marks:[],findings:[]}));
  for(const item of findings){
   let turn=null;
   if(item.at!==null){turn=turns.find(t=>t.at===item.at&&t.speaker===item.speaker)||turns.find(t=>t.at===item.at)||turns.filter(t=>t.at!==null&&t.at<=item.at).at(-1);}
   else turn=turns.find(t=>item.quotes.some(q=>q.length>11&&flat(t.text).includes(flat(q))))||null;
   if(!turn){item.turn=null;continue;}
   item.turn=turn.index;turn.findings.push(item.id);const mark=place(turn.text,item);if(mark)turn.marks.push({...mark,id:item.id,group:item.group});
  }
  for(const turn of turns){turn.marks.sort((a,b)=>a.from-b.from||b.to-a.to);let end=0;turn.marks=turn.marks.filter(m=>{if(m.from<end)return false;end=m.to;return true;});turn.breaks=breaks(turn.text,turn.marks);
   const order=new Map(turn.marks.map((m,i)=>[m.id,i]));turn.findings.sort((a,b)=>(order.get(a)??99)-(order.get(b)??99));}
  return {findings,turns,checked,groups:GROUPS.map(([key,label])=>({key,label,count:findings.filter(f=>f.group===key).length}))};
 }
 // "pathofcha.com part 1 (lead)" keeps its own words; the grade is said in plain ones.
 function source(text){
  const grade=/\bleads?\)?$/i.test(text.trim())||/\(leads?\)/i.test(text)?'a lead, not a final source':/strong\)?$/i.test(text.trim())?'a strong source':/\(reference\)/i.test(text)?'a general reference':'';
  const name=text.replace(/\s*\((?:leads?|strong|reference)\)/gi,'').replace(/,\s*strong\)/i,')').trim(),link=name.match(DOMAIN)?.[0]||'';return {name,grade,link};
 }
 const checkedOn=records=>{for(const r of records||[]){const m=/RESEARCH\b/i.test(r.name||'')&&String(r.raw||'').match(/^(?:Verified|Checked)\s+(\d{4})-(\d{2})-(\d{2})/m);if(m)return new Date(Date.UTC(+m[1],m[2]-1,+m[3])).toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});}return '';};
 const named=records=>{const r=(records||[]).find(r=>/(?:^|\s)SRC\s*-/i.test(r.name||'')&&!/machine/i.test(r.name));return r?r.name.replace(/^.*?SRC\s*-\s*/i,'').replace(/\.md$/i,''):'';};
 return {breaks,named,GROUPS,build,source,checkedOn,clock,mine};
});
