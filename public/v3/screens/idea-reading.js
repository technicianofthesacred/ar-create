/* Version three: how a long text on an idea's page is laid out to be read (idea-page.js). It finds who is speaking, the
   parts of the talk, and the file's own notes about itself, which wait behind “About this”. Only how it looks: every word
   shown is a word in the text, and nothing in the text is left out of both. */
(function(v2){
 'use strict';
 const {esc}=v2.ui,root=window,LONG=700,START=1500;
 const MARKED=/^#{1,6}\s|\*\*[^*\n]+\*\*|^\s*(?:[-*]|\d+\.)\s|^\s*\|.*\|\s*$/m,RULE=/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/,ROW=/^\s*\|.*\|\s*$/,DASHES=/^[\s|:-]+$/;
 const BOLD=/^\*\*([^*\n:]{1,48}):\*\*[ \t]*(.*)$/,PLAIN=/^(?:\[[\d:]+\]\s+)?([A-Z][\w .'’()?-]{0,40}): +(.*)$/,HEAD=/^#{1,6}\s+(.*?)\s*#*$/,PART=/^\*\*([^*\n]+[^*\n:])\*\*\s*$/,SESSION=/^Session \d+ · /;
 const KINDS=[[/^SRC\s*-\s*/,'Interview'],[/^BRIEF\s*-\s*/,'Brief'],[/^RESEARCH\s*-\s*/,'Research']];
 const bare=s=>s.replace(/\*\*/g,'').replace(/\[\[(?:[^\]|\n]*\|)?([^\]|\n]+)\]\]/g,'$1').trim();

 /** Marked text as it was meant to be read: headings, bold, lists and tables. */
 function formatted(text){
  const reader=root.studyReadableMarkdown;if(!reader)return `<p>${esc(text)}</p>`;const out=[];let kind='',part=[];
  const cells=l=>l.trim().slice(1,-1).split(/(?<!\\)\|/).map(c=>reader.inline(c.trim().replace(/\\\|/g,'|')));
  const end=()=>{
   if(kind==='row'){const [top,...rest]=part.filter(l=>!DASHES.test(l)).map(cells);if(top)out.push(`<div class="m3-table" tabindex="0" role="region" aria-label="Table"><table><thead><tr>${top.map(c=>`<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rest.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);}
   // The page and this part of it have the headings above these.
   else if(part.length)out.push(reader.render(part.join('\n')).replace(/<(\/?)h([1-3])>/g,(_,close,n)=>`<${close}h${n==='3'?4:3}>`));
   part=[];};
  const fenced=/^\s*```/m.test(text);
  for(const line of text.replace(/\r\n?/g,'\n').replace(/\[\[(?!term:)(?:[^\]|\n]*\|)?([^\]|\n]+)\]\]/g,'$1').split('\n')){
   if(!fenced&&RULE.test(line)){end();kind='';continue;}
   const now=!fenced&&ROW.test(line)?'row':'';if(now!==kind){end();kind=now;}part.push(line);}
  end();return out.join('');}
 const stamped=html=>html.replace(/\[(\d{2}:\d{2}:\d{2})\] ?/g,'<time>$1</time> ');
 const prose=text=>MARKED.test(text)||text.split('\n').some(l=>RULE.test(l))?formatted(text):text.split(/\n{2,}/).map(p=>`<p>${stamped(esc(p))}</p>`).join('');

 /** The people speaking in it, when it is a conversation: a name that opens a line three times or more. */
 function voices(lines){
  for(const [how,least] of [[BOLD,0],[PLAIN,.5]]){
   const names=new Map();for(const l of lines){const m=how.exec(l);if(m)names.set(m[1],(names.get(m[1])||0)+1);}
   for(const [n,c] of names)if(c<3)names.delete(n);const total=[...names.values()].reduce((a,b)=>a+b,0);
   if(names.size>1&&total>5&&total>=lines.filter(l=>l.trim()).length*least)return {how,names};}
  return null;}

 function read(h,words){
  const lines=words.replace(/\r\n?/g,'\n').split('\n'),talk=voices(lines);let name=h.title||'',kind=h.kind==='recording'?'Recording':talk?'Conversation':'Text';
  for(const [mark,says] of KINDS)if(mark.test(name)){name=name.replace(mark,'');kind=says;break;}
  const full=name;name=name.split(/\s*(?:\(|: | — )/)[0].trim()||full;
  let sub='',from=lines.findIndex(l=>l.trim()),top=/^#\s+(.*)$/.exec(lines[from]||'');
  if(top){from++;const t=bare(top[1]).replace(/^(?:Research|Brief|RAW)\s*[:–-]\s*/,'');sub=t===name?'':t.startsWith(name)&&/^\s*(?:[:(—–,-])/.test(t.slice(name.length))?t.slice(name.length).replace(/^\s*[:(—–,-]\s*/,'').replace(/\)$/,''):t;}
  else {from=Math.max(0,from);sub=full.slice(name.length).replace(/^\s*[:(—]\s*/,'').replace(/\)$/,'');}
  sub=sub.charAt(0).toUpperCase()+sub.slice(1);
  const out={name,sub,kind,date:'',minutes:Math.max(1,Math.round((words.match(/\S+/g)||[]).length/220)),blocks:[],about:''};
  const session=lines.map(l=>/^Session \d+ · ([^:]+):/.exec(l)).find(Boolean);if(session)out.date=session[1];
  if(!talk){for(const t of lines.slice(from).join('\n').split(/\n(?=#{1,6}\s)|\n{2,}(?!\s*(?:[-*]|\d+\.)\s|\s*\|)/))if(t.trim())out.blocks.push({text:t.trim()});return out;}
  const {how,names}=talk,turn=l=>{const m=how.exec(l);return m&&(names.has(m[1])||how===BOLD&&!m[2])?m:null;},known=(l,k)=>{const m=how.exec(l);if(!m||!names.has(m[1]))return false;
   // A name inside the file's own list of facts (“Interviewer: …”, “Date: …”, line under line) is not someone speaking.
   return how!==BOLD||!m[2]||![lines[k-1],lines[k+1]].some(x=>{const o=BOLD.exec(x||'');return o&&o[2]&&!names.has(o[1]);});};
  const heading=l=>HEAD.exec(l)?.[1]||PART.exec(l)?.[1]||(SESSION.test(l)?l:'');
  let first=lines.findIndex(known),last=lines.findLastIndex(known),end=lines.length;
  // The heading the talk starts under belongs to it; what stands before that is the file's own notes.
  if(how===PLAIN)first=from;else for(let k=first-1;k>=from;k--){const t=heading(lines[k]);if(t){if(!/^(full )?transcript$/i.test(t))first=k;break;}if(lines[k].trim()&&!RULE.test(lines[k]))break;}
  for(let k=last+1;k<lines.length;k++)if(/^#{1,2}\s/.test(lines[k])){end=k;break;}
  out.about=[...lines.slice(from,first),'',...lines.slice(end)].join('\n').replace(/^(?:\s*(?:-{3,})?\s*\n)+/,'').trim();if(!/\w/.test(out.about))out.about='';
  if(!out.date)for(const l of lines.slice(from,first)){const m=/^\s*(?:[-*]\s+)?\*\*(?:Interview )?Date:\*\*\s*(.+)$/.exec(l);if(m){out.date=bare(m[1]).replace(/\s*\([^)]{16,}\)/,'');break;}}
  const met=new Set();let now=null;
  for(const l of lines.slice(first,end)){
   const m=turn(l),title=!m&&heading(l);
   if(title){out.blocks.push({heading:bare(title).replace(/^Part \d+: /,'')});now=null;continue;}
   if(RULE.test(l))continue;
   if(m){if(now?.who!==m[1])out.blocks.push(now={who:m[1],says:met.has(m[1])||/\?/.test(m[1])?m[1].replace(/ \([^)?]*\)$/,''):m[1],lines:[]});else now.lines.push('');met.add(m[1]);const heard=/^\[[\d:]+\] /.exec(l)?.[0]||'';if(m[2])now.lines.push(heard+m[2]);continue;}
   if(!now){if(!l.trim())continue;out.blocks.push(now={lines:[]});}now.lines.push(l);}
  out.blocks=out.blocks.map(b=>b.lines?{who:b.who,says:b.says,text:b.lines.join('\n').replace(/\n{3,}/g,'\n\n').trim()}:b).filter(b=>b.heading||b.text||b.who);
  return out;}

 const block=b=>b.heading?`<h3>${esc(b.heading)}</h3>`:b.says?`<div class="m3-turn${/^Adrian\b/.test(b.who)?' me':''}"><b>${esc(b.says)}</b>${prose(b.text)}</div>`:prose(b.text);
 /** The laid-out words: all of them, or the first page's worth, ended between two people and never inside a sentence. */
 function body(r,all){
  let n=r.blocks.length;if(!all){let size=0;n=r.blocks.findIndex(b=>(size+=(b.text||b.heading||'').length)>START)+1||n;while(n>1&&r.blocks[n-1].heading)n--;}
  return {html:r.blocks.slice(0,n).map(block).join(''),more:n<r.blocks.length};}

 /** An idea's note, with a web address in it shown as a link and not spelled out. */
 function note(text){
  let research='';const words=String(text||'').replace(/(?:^|(?<=[.!?]\s))\s*Research\b[^.!?]*?(https:\/\/\S+)\s*$/,(_,url)=>{research=url;return '';}).trim();
  const html=words.split(/(https?:\/\/[^\s<>"]+)/).map((p,i)=>{if(!(i%2))return esc(p);const url=p.replace(/[.,;:!?)]+$/,'');let host='';try{host=new URL(url).hostname.replace(/^www\./,'');}catch{return esc(p);}return `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(host)}</a>${esc(p.slice(url.length))}`;}).join('');
  return {html,research};}

 v2.shared.reading=Object.freeze({LONG,MARKED,read,body,note,formatted,prose});
})(window.v2);
