/* Version three: Check. The saved words of one Article on the same Lora sheet as Read, read only, with the findings column
   beside them (above them on a phone). Every thing in the column is one piece of paper drawn by one function, item(): a
   title, one quiet line, then his words in Lora or a plain sentence, and at most one row of buttons under a hairline. The
   one waiting for him has the accent edge. Titles say in his language what Check looked at and never more than the app
   knows: a part that was only read, not compared, says "Not compared with the page yet". No pills and no system words.
   Address: #/check/<subject>?piece=<output id>.

   It is a copy of version two's Check (public/v2/screens/check.js) with the same machinery: study-draft.read for the saved
   words, study-draft.check.get for the saved check, study-draft.check.post to run it (the revision he read goes with it),
   check-words.js for what was said where a quote differs, which puts the recording's words in only when he presses,
   and study-draft.check.keep when he keeps his own;
   current-work.read and study-ai.read for the decisions in the piece, compared by the app's own /lib/decision-coverage.js,
   and consent.desk for the claims and people. Nothing but his press on one finding changes the draft. A change
   to the saved draft, the check or the decisions arrives from the change stream and is shown. The bar and the finding of
   the piece's words are Write's (v2.shared.write.bar and .locate). Every class is ck3- and every rule in check.css starts
   with .ck3; the data- attributes are version two's. */
(function(v2){
 'use strict';
 const {esc,icon}=v2.ui,root=window,doc=document;
 const uuid=()=>root.V2Client.uuid();

 // ---------- pure helpers (pinned by tests/v3-check.test.mjs) ----------
 /** Two values with the same content, whatever their key order. */
 function same(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&same(a[k],b[k]));
 }
 /** The passages he can see: an empty protected placeholder is hidden, as in Write. Used only when Write's own is missing. */
 function rowsOf(read){
  const own=v2.shared.write?.rowsOf;if(typeof own==='function')return own(read);
  return (read?.projection||[]).filter(b=>!(b.safe===false&&String(b.words||'')==='')).map(b=>({id:b.id,kind:b.blockKind||'paragraph',words:String(b.words||''),safe:b.safe!==false}));
 }
 /** A saved check covers the saved words only when it names this piece and the very revision he reads now. */
 function receiptCurrent(receipt,read,{bindingId,parentStudyId}){
  return !!receipt&&!!read&&receipt.bindingId===bindingId&&receipt.parentStudyId===parentStudyId&&receipt.status!=='stale'&&same(receipt.proof?.expected,read.expected);
 }
 /** How a part of the check turned out, in plain words that say only what was compared: quoted words against the source
     kept for this piece, letter for letter, and whether two quoted lines come from one paragraph of it. */
 function outcome(check,type){
  const status=check?.status;
  if(status==='checked-pass')return 'Every quote is in your source, word for word';
  if(status==='checked-no-split')return 'None found';
  if(status==='not-applicable')return type==='quote'?'No quotes to check':'No pairs of quotes to compare';
  if(status==='failed')return 'Some quoted words are not in your source';
  if(status==='split-detected')return 'A quote may be split in two';
  if(status==='unsupported'||status==='held')return 'Could not be compared here';
  return 'Not finished';
 }
 /** Why, when the check says why (or when it cannot say a pass). */
 function reason(check){
  if(check?.reason)return check.reason==='No captured SRC available.'?'There is no source to compare the quotes with yet.':check.reason;
  if(check?.status==='unsupported')return 'Some quotes use marks or languages this check cannot read. Compare them by eye.';
  if(check?.status==='not-applicable')return 'Nothing was compared here, so this is not a pass.';
  return '';
 }
 /** "1 of 2 quoted passages found" out of the quote guard's own output, or null when it says no such thing. */
 function quoteCounts(check){
  const m=/(\d+) of (\d+) quoted passages? found/i.exec(String(check?.output||''));
  return m?{found:Number(m[1]),of:Number(m[2])}:null;
 }
 /** The state of the check: the heading of the column, and the sentence the "Check this piece" paper says. `count` is
     how many findings the check lists. The one that needs him (kind none, old, held or bad) gets the accent edge. */
 function stateOf(receipt,current,count=0){
  if(!receipt)return {label:'Not checked yet',line:'Check compares the quotes in your saved words with your sources, word for word, and lists only what you should look at. Your words are not changed.',kind:'none'};
  if(!current)return {label:'The last check is out of date',line:'Your words or your sources changed since this check. Check it again to cover them as they are now.',kind:'old'};
  const status=receipt.status;
  if(status==='checked')return {label:'Checked',line:'This check covers your saved words as they are now.',kind:'ok'};
  if(status==='needs-review')return {label:count?'Checked: '+count+' to look at':'Checked: something to look at',line:'This check covers your saved words as they are now.',kind:'review'};
  if(status==='held')return {label:'Could not check yet',line:'The check could not compare your quotes.',kind:'held'};
  return {label:'The check did not finish',line:'This check did not finish. Check it again.',kind:'bad'};
 }
 /** Why a held check is held: each distinct reason once, in plain words. */
 function heldWhy(receipt){
  if(!receipt||receipt.status!=='held')return '';
  const said=[];
  for(const part of [receipt.integrity,receipt.source,receipt.quote,receipt.split,receipt.photos]){
   const r=reason(part);if(r&&!said.includes(r)&&part?.status!=='available'&&part?.status!=='checked')said.push(r);
  }
  return said.join(' ')||receipt.error||'';
 }
 /** A finding of the check in plain words: its title, what to do, and the quoted words. The check knows only that words
     were not found letter for letter (or look split, or cannot be read by it), so the titles say only that. */
 function finding(issue){
  const text=String(issue?.message||issue?.text||'Something to look at');
  if(text.startsWith('NOT FOUND:'))return {title:'A quote is not in your source',action:'These quoted words were not found in your source, word for word. Compare them with it.',words:issue.locator?.passage||/^NOT FOUND: "(.*)"$/.exec(text)?.[1]};
  if(text.startsWith('INVALID BRACKET:'))return {title:'Words in brackets to look at',action:'Compare the words in brackets with your source.'};
  if(text.startsWith('SPLIT ('))return {title:'A quote may be split in two',action:'See whether these quoted lines come from one paragraph of your source.'};
  if(/outside ASCII word tokenization/i.test(text))return {title:'A quote this check cannot read',action:'A quote uses letters this check cannot match, such as Chinese or accented words. Compare it with the source by eye.'};
  return {title:issue?.severity==='held'?'A passage this check cannot read':'Something to look at',action:text.replace(/^UNSUPPORTED:\s*/,'')};
 }
 /** Why a finding cannot be pointed to on the page. */
 const locatorNote=text=>/No unique passage locator/i.test(text||'')?'The check could not point to one place on the page.':text||'';
 /** The paragraph's words with the passage marked, as markup; null when the passage is not in them. */
 function passageMarkup(words,passage){
  const w=String(words??''),p=String(passage??'');if(!p)return null;
  const at=w.indexOf(p);if(at<0||w.indexOf(p,at+1)>=0)return null;
  return esc(w.slice(0,at))+'<mark class="ck3-mark">'+esc(p)+'</mark>'+esc(w.slice(at+p.length));
 }
 /** "Saved 14:02", or the day and time when it was not today. */
 function whenLabel(iso,now=new Date()){
  try{
   const d=new Date(iso);if(Number.isNaN(d.getTime()))return '';
   const time=d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hour12:false});
   const sameDay=d.getFullYear()===now.getFullYear()&&d.getMonth()===now.getMonth()&&d.getDate()===now.getDate();
   return sameDay?time:d.toLocaleDateString('en-GB',{day:'numeric',month:'short'})+', '+time;
  }catch{return '';}
 }
 /** "at 14:02" today, "on 3 Dec, 14:02" another day; '' when the time cannot be read. */
 const atWords=(iso,now=new Date())=>{const w=whenLabel(iso,now);return !w?'':/,/.test(w)?'on '+w:'at '+w;};

 // ---------- the papers of the column ----------
 /** One piece of paper in the findings column. Everything Check shows is drawn by this, so every finding, of any kind, has
     one shape: `title`; `quiet`, one quiet line (`need` puts it in the accent, for what he must act on); then, each only
     when given, `label` (a quiet label) over `words` (his or someone's words, in Lora), `says` (a plain sentence, or a
     list of them), `more` (markup already made safe) and `acts` (markup of at most one row of buttons, under a hairline).
     `now` is the accent edge: the one waiting for him, or the one he is on. `attrs` is markup of extra attributes. */
 function item({title,quiet='',need=false,label='',words='',says='',more='',acts='',now=false,attrs=''}={}){
  const lines=(Array.isArray(says)?says:[says]).filter(Boolean);
  return `<section class="ck3-item${now?' ck3-now':''}"${attrs?' '+attrs:''}><div class="ck3-hd"><h3>${esc(title)}</h3>${quiet?`<p class="ck3-quiet${need?' ck3-need':''}">${esc(quiet)}</p>`:''}</div>${
   words?`<div class="ck3-wd">${label?`<p class="ck3-quiet">${esc(label)}</p>`:''}<p class="ck3-words">${esc(words)}</p></div>`:''}${
   lines.map(t=>`<p class="ck3-says">${esc(t)}</p>`).join('')}${more}${acts?`<div class="ck3-acts">${acts}</div>`:''}</section>`;
 }
 const NOT_COMPARED='Not compared with the page yet';
 const passagesWord=n=>n===1?'1 passage':n+' passages';
 /** A decision in the piece, in his language. The comparison (/lib/decision-coverage.js) only finds exact words; anything
     about meaning it reads and does not judge, and the titles say so: "Not compared with the page yet". `need` marks the
     ones where exact words were found missing or present, which he should look at. */
 function decisionPlain(f){
  const record=f?.evidence?.record||{},kind=f?.navigation?.decision?.kindOfChoice;
  switch(f?.code){
   case 'intent-unassessed':
    if(!record.field&&!String(record.body||'').trim())return {title:'Your direction',quiet:'Nothing to compare yet',says:'No direction for this piece was found to compare with the page.'};
    return record.field==='adoptedDirection'?{title:'What you said this is about',quiet:NOT_COMPARED,label:'Your sentence'}:{title:'Your direction',quiet:NOT_COMPARED,label:'What you said this piece is'};
   case 'direction-unassessed':return {title:kind==='title'?'The title you chose':kind==='angle'?'The angle you chose':'The direction you chose',quiet:NOT_COMPARED,label:'What you chose'};
   case 'direction-unavailable':return {title:'The direction you chose',quiet:'Could not be read',says:'Your saved choices of angle and title could not be read for this piece.'};
   case 'guidance-unassessed':return {title:'Your instruction for this piece',quiet:NOT_COMPARED,label:'What you asked for'};
   case 'protected-paragraph-unassessed':return {title:'Words you kept exact',quiet:'On the page, letter for letter',label:'The words',says:'Whether they still stand in their own paragraph was not compared.'};
   case 'protected-literal-absent':return {title:'Words you kept exact are not on the page',quiet:'Not found, letter for letter',need:true,label:'The words',says:'Look at the paragraph they were in. Moved or restyled words are not recognised.'};
   case 'protection-unassessed':return {title:'Words you kept exact',quiet:'Could not be read',says:'This kept phrase has no exact words to compare.'};
   case 'rejected-literal-present':return {title:'Words you turned down are on the page',quiet:'Found, letter for letter',need:true,label:'The words',says:'This does not say who put them there.'};
   case 'rejection-meaning-unassessed':return {title:'Words you turned down',quiet:'Not on the page, letter for letter',label:'The words',says:'Other wordings of the same idea were not compared.'};
   case 'rejected-direction-literal-present':return {title:'Words from a direction you turned down are on the page',quiet:'Found, letter for letter',need:true,label:'The words',says:'Turning a direction down once does not forbid its words now. Look at what you chose since.'};
   case 'rejected-direction-unassessed':return {title:'A direction you turned down',quiet:'Its words are not on the page',label:'The words',says:'Whether the piece follows it anyway was not compared.'};
   case 'source-stale':return {title:'A source changed since you chose from it',quiet:'Compare your quote with the source as it is now',need:true,label:'The passage you chose'};
   case 'source-freshness-unassessed':return {title:'A source could not be read again',quiet:'Not known whether it changed'};
   case 'source-support-unassessed':{
    const n=Number(record.selectedSourceCount)||0;
    return n?{title:'Your sources',quiet:passagesWord(n)+' chosen. '+NOT_COMPARED,says:'Whether each sentence rests on a source was not compared.'}
     :{title:'Sentences that are not quotes',quiet:NOT_COMPARED,says:'Check compares your quotes with your sources. No passage is chosen for the other sentences, so they are not compared.'};
   }
   case 'native-contracts-unavailable':return {title:'Words you kept or turned down',quiet:'Could not be read for this piece',says:'So nothing was compared with them.'};
   case 'decision-scope-unavailable':return {title:'A decision made for another piece',quiet:'Left out of this check'};
   case 'context-incomplete':return {title:'Some background is missing',quiet:'Part of this piece’s sources or notes could not be read in full'};
   case 'unsaved-writing-excluded':return {title:'Unsaved words are open somewhere',quiet:'Only saved words are compared'};
   default:return {title:'Something to look at',quiet:'',says:String(f?.message||'')};
  }
 }
 const decisionWeight=code=>({'protected-literal-absent':0,'rejected-literal-present':0,'rejected-direction-literal-present':0,'source-stale':0,'intent-unassessed':1,'direction-unassessed':1,'guidance-unassessed':2,'protected-paragraph-unassessed':2,'native-contracts-unavailable':3,'source-support-unassessed':5,'context-incomplete':6}[code]??4);
 const savedAtOf=read=>v2.shared.read?.savedAtOf?.(read)||null;
 v2.shared.check=Object.freeze({same,receiptCurrent,outcome,reason,quoteCounts,stateOf,heldWhy,finding,locatorNote,passageMarkup,whenLabel,atWords,item,decisionPlain,decisionWeight});

 let live=null;// the open screen, so leaving it can clean up

 v2.screen({id:'check',route:'check/:id',title:'Check',
  render:()=>'<div class="v2-page wr ck3" data-ck><p class="wr-wait" role="status">Opening the check.</p></div>',
  mount(el,ctx){live=open(el.querySelector('[data-ck]'),ctx);return live.ready;},
  unmount(){live?.leave();live=null;}});

 function open(page,ctx){
  const id=ctx.params.id,human=v2.isHuman();
  const st={loc:null,story:null,mag:null,magAt:null,magRecord:null,none:false,read:null,rows:[],receipt:null,receiptNote:'',unconfirmed:false,busy:false,error:'',hit:null,mine:new Set(),
   dec:{state:'idle',packet:null,report:null,note:'',busyOn:null},truth:{state:'idle',desk:null,note:''},quoted:{key:'',open:'',text:'',note:'',busy:false}};
  let timer=null,gone=false,wanted=false,draftRead=0,receiptRead=0;
  const $=sel=>page.querySelector(sel);
  const W=()=>v2.shared.write||{};
  // ===== capture sources: BEGIN. The list and the one button come from the subject screen (v2.shared.subject); without it this screen does without. =====
  const cs=(()=>{
   const make=v2.shared.subject?.createCaptureSources;if(typeof make!=='function')return null;
   return make({scope:()=>st.loc?.bindingId&&!st.story?{bindingId:st.loc.bindingId,parentStudyId:id}:null,paint:()=>{if(!aborted())paintRun();},
    // The words did not change, but the captured sources did: read both again, then Check runs again by itself.
    after:async()=>{await Promise.all([loadDraft(),loadReceipt()]);if(aborted())return;void run();},
    // A stop is not a capture: Check does not run by itself. The saved check reads out of date, and the list says whether a source is left.
    stopped:async()=>{await Promise.all([loadDraft(),loadReceipt()]);if(aborted())return;paintRun();paintWords();},signal:ctx.signal});
  })();
  /** A held check that is held only for want of a source: the one case the list and button are for. */
  const noSourceHeld=c=>!!c&&c.status==='held'&&(c.quote?.reason==='No captured SRC available.'||(Array.isArray(c.proof?.sources)&&!c.proof.sources.some(x=>x?.role==='source')));
  /** The list says no source for quotes is left (and the record is whole). Read only when the list has been read. */
  const quoteGone=()=>{const L=cs?.state.list;return !!L&&!L.__error&&!L.damaged&&L.hasQuoteSource===false;};
  /** A saved check that reads out of date because the last source was stopped: held, as when there never was one. */
  const stoppedHeld=(c,cur)=>!!c&&!cur&&quoteGone();
  const HELD_STOP={label:'Could not check yet',line:'There is no source to check against yet.',kind:'held'};
  const UNCONFIRMED={label:'Saved revision not confirmed',line:'Load the current saved draft before using this check.',kind:'old'};
  // ===== capture sources: END =====
  const aborted=()=>gone||ctx.signal.aborted;
  const scope=()=>({bindingId:st.loc.bindingId,parentStudyId:id});
  const piece=()=>st.loc?.piece||undefined;
  const adv=section=>v2.advanced({subject:id,piece:piece(),section});
  const yesHref=()=>!st.story&&st.loc?.form?.key?v2.href('subject/:id',{id},{form:st.loc.form.key,step:'yes'}):'';
  const writeHref=()=>v2.href('write/:id',{id},{piece:piece()});

  // ---------- his sentence beside what was said (check-words.js) ----------
  const cw=v2.shared['check-words']?.({st,esc,page,human,scope,aborted,uuid,B:'ck3-b',BP:'ck3-b ck3-pri',paintRun:()=>paintRun(),note:t=>{st.note=t;paintRun();}})||null;
  const lookCloser=()=>{void cw?.load().then(()=>{if(aborted()||!$('[data-ck-run]'))return;pick();paintRun();paintWords();});};
  /** The findings are met one at a time: the first quote that can be set beside the recording is open until he opens another. */
  function pick(){
   if(!cw||st.busy||!current()||st.hit&&currentFindings().some(f=>f.n===st.hit.n&&!f.kept))return;
   const f=currentFindings().find(f=>f.onPage&&!f.kept&&cw.of(f));st.hit=f?{n:f.n,id:f.native,passage:cw.of(f).quote.text}:st.hit?.finding?st.hit:null;
  }

  // ---------- reading ----------
  async function loadDraft(){
   const ticket=++draftRead;
   let read;
   try{
    read=st.story
     ?await v2.call('magazine.working-draft.read',{storyId:st.story.storyId,pieceId:st.story.pieceId,edition:'working'})
     :await v2.call('study-draft.read',scope());
   }catch(error){
    if(aborted()||ticket!==draftRead)return false;
    if(!st.story){st.unconfirmed=true;st.hit=null;}
    throw error;
   }
   if(aborted()||ticket!==draftRead)return false;
   if(st.story?read.document?.hash!==st.read?.document?.hash:!same(read.expected,st.read?.expected))st.hit=null;
   st.read=read;st.rows=st.story?W().storyRows(read):rowsOf(read);st.unconfirmed=false;return true;
  }
  // ---------- a Magazine story: what magazine.check finds in its saved words, read only ----------
  // The check names the quoted passages it could not find in the captured transcript and any quote that looks split. It
  // saves nothing and changes nothing. Recording a check (magazine.mechanical-check) is Adrian's own decision and has no
  // screen here yet. A story has no decisions record and no claims desk of its own, so those say so where they cannot answer.
  async function loadStoryCheck(){
   const read=st.read,path=read?.authority?.path;
   if(!path){st.mag=null;return;}
   const [result,record]=await Promise.all([
    v2.call('magazine.check',{draft:path}),
    v2.call('magazine.mechanical-check.get',{parentStudyId:id,storyId:st.story.storyId,pieceId:st.story.pieceId}).catch(()=>null)]);
   if(aborted()||st.read!==read)return;
   st.mag=result;st.magAt=new Date().toISOString();st.magRecord=record&&record.record?record.record:null;
  }
  function uniquePassageRow(passage){
   let match=null;
   for(const row of st.rows){
    const at=row.words.indexOf(passage);
    if(at<0)continue;
    if(match||row.words.indexOf(passage,at+1)>=0)return null;
    match=row;
   }
   return match;
  }
  /** The findings of a story's check, in the same words as any piece's: a quote not found, a possible split. */
  function storyFindings(){
   const m=st.mag;if(!m)return [];
   const out=[];
   (m.quotes?.notFound||[]).forEach(passage=>out.push({f:finding({message:'NOT FOUND: "'+passage+'"',locator:{passage}}),passage}));
   if(m.splits&&m.splits.ok===false)(m.splits.lines||[]).forEach(line=>out.push({f:finding({message:String(line)}),passage:''}));
   const checked=current();
   return out.map((x,n)=>{
    const row=checked&&x.passage?uniquePassageRow(x.passage):null;
    return {n,f:x.f,issue:{locator:{passage:x.passage}},native:row?row.id:null,onPage:!!row,old:false};
   });
  }
  async function loadReceipt(){
   const ticket=++receiptRead;
   try{
    const receipt=await v2.call('study-draft.check.get',scope());if(aborted()||ticket!==receiptRead)return;
    st.receipt=receipt&&typeof receipt==='object'?receipt:null;st.receiptNote='';
   }catch(error){if(aborted()||ticket!==receiptRead)return;st.receiptNote=error.message||'The saved check could not be read.';}
  }
  const current=()=>st.story?!!st.mag&&st.mag.draft?.hash===st.read?.document?.hash:!st.unconfirmed&&receiptCurrent(st.receipt,st.read,{bindingId:st.loc?.bindingId,parentStudyId:id});
  /** Unsaved words in Write on this device are his alone and are not part of what is checked. Only the human is told. */
  function deviceWords(){
   if(!human)return false;
   if(st.story){try{return v2.shared.read?.storyUnsaved?.(st.story)||false;}catch{return false;}}
   if(!st.loc?.bindingId)return false;
   return v2.shared.read?.unsavedOnDevice?.(st.loc.bindingId,st.read?.projection||[])||false;
  }

  // ---------- drawing ----------
  const B='ck3-b',BP='ck3-b ck3-pri',BQ='ck3-b ck3-q';// the ordinary, the main and the quiet button
  const AGENT_NOTE=human?'':'Opened as '+v2.actorName(v2.actor())+'. Check only reads the saved words; a check can still be run and is saved.';
  const fallbackBar=()=>`<div class="wr-bar" data-wr-bar><a class="wr-back" href="${esc(v2.href('subject/:id',{id}))}" aria-label="Back to the subject">${icon('back')}<span>Back to the subject</span></a><span class="wr-sp"></span></div>`;
  /** The bar keeps only the saved status, as Read's does: "Saved 14:06" when the draft says when, "Saved" when it does not.
      An assistant's note about how it was opened is the status's title; Adrian is not shown it. */
  const savedText=()=>{if(!st.read)return '';const at=savedAtOf(st.read);return at&&W().savedLabel?W().savedLabel(at):'Saved';};
  function bar(){
   const t=savedText(),title=AGENT_NOTE||t;
   const right=`<span class="wr-status ck3-status"${t?'':' hidden'} data-ck-status title="${esc(title)}"><span class="wr-st-ic">${icon('check')}</span><span class="wr-saved" data-ck-bar>${esc(t)}</span><span class="wr-saved-s" data-ck-bar-s aria-hidden="true">${esc(t)}</span></span>`;
   try{
    if(typeof W().bar==='function')return W().bar({id,forms:st.loc.forms||[],form:st.loc.form,piece:piece()||null,mode:'check',right,title:st.loc.standing?.title||''});
   }catch{/* the plain bar below */}
   return fallbackBar();
  }
  /** The state of the check, said once, as the heading of the column. */
  function stateNow(){
   if(st.busy)return {label:'Checking',kind:'busy'};
   if(!st.read)return {label:'',kind:'none'};
   if(st.story){const n=st.mag?storyFindings().length:0;return !st.mag?{label:'Not checked yet',kind:'none'}:n?{label:'Checked: '+n+' to look at',kind:'review'}:{label:'Checked',kind:'ok'};}
   const cur=current();
   if(st.unconfirmed&&st.receipt)return UNCONFIRMED;
   if(stoppedHeld(st.receipt,cur))return HELD_STOP;
   return stateOf(settled(st.receipt),cur,left(st.receipt));
  }
  /** What is still his to look at: a quote he kept as he wrote it is settled, and a check with nothing else left is checked. */
  const left=c=>(c?.issues||[]).filter(i=>!i.kept).length;
  const settled=c=>c?.status==='needs-review'&&c.issues?.length&&!left(c)?{...c,status:'checked'}:c;
  const stateLabel=()=>stateNow().label;
  function shell(){
   page.innerHTML=`${bar()}
   <div class="ck3-work" data-ck-work>
    <article class="ck3-sheet"><div class="ck3-txt">
     <h1 class="ck3-title">${esc(st.loc.form?.title||st.loc.standing?.title||'')}</h1>
     <div class="ck3-text" data-ck-text></div>
    </div></article>
    <aside class="ck3-col" aria-label="The check">
     <div class="ck3-h" role="status"><h2 data-ck-state></h2></div>
     <div class="ck3-group" data-ck-quoted hidden></div>
     <div class="ck3-group" data-ck-on hidden></div>
     <div class="ck3-group" data-ck-run></div>
     <div class="ck3-group" data-ck-dec></div>
     <div class="ck3-group" data-ck-truth></div>
     <p class="ck3-quiet ck3-foot" data-ck-limits>Check compares exact words. Meaning, voice and consent stay yours to judge.</p>
    </aside>
   </div>`;
   paintRun();paintWords();paintDec();paintTruth();
  }
  // ---------- the people he quotes and has not answered for (consent.desk, quoted) ----------
  const waiting=()=>st.truth.desk?.quoted?.pending||[];
  const quotedName=v=>v.name||'A voice with no name yet';
  /** The top of the list: each person once, with their quotes, and his answer. One he is answering for has its field open. */
  function quotedPaper(v,now){
   const q=st.quoted,open=q.key===v.key?q.open:'',busy=q.busy?' disabled':'',k=`data-key="${esc(v.key)}"${busy}`,others=(st.truth.desk?.people||[]).filter(p=>p.id!==v.personId);
   const btn=(act,label,main)=>`<button type="button" class="${main&&now?BP:B}" data-ck="${act}" ${k}>${esc(label)}</button>`;
   const field=(label,name,value,hint)=>`<label class="ck3-field"><span>${esc(label)}</span><input type="text" data-ck-field="${name}" maxlength="${name==='name'?200:1000}" value="${esc(value)}" placeholder="${esc(hint)}"${busy}></label>`;
   const more=open==='name'?field('Whose voice is this?','name',q.text,'Their name'):open==='reason'?field('Why is there no need to ask?','reason',q.text,'For example, she agreed when we recorded'):'';
   const acts=!human?'':open==='name'?btn('quoted-save','Add them to ask',true)+btn('quoted-close','Back')
    :open==='reason'?btn('quoted-save','Keep this answer',true)+btn('quoted-close','Back')
    :btn('quoted-ask','Add them to ask',true)+btn('quoted-no','No need to ask')+btn('quoted-me','This is me');
   const same=human&&!open&&others.length?`<div class="ck3-same"><p class="ck3-quiet">Already listed under another name?</p>${others.map(p=>`<button type="button" class="${BQ}" data-ck="quoted-same" data-person="${esc(p.id)}" ${k}>${esc(p.name)}</button>`).join('')}</div>`:'';
   return `<li data-voice="${esc(v.key)}"><b>${esc(quotedName(v))}</b>${v.name?'':`<p class="ck3-quiet">${esc(v.label)} in the recording</p>`}${v.quotes.map(t=>`<p class="ck3-words">“${esc(t)}”</p>`).join('')}${human&&!open?'<p class="ck3-says">Have they agreed to be quoted?</p>':''}${more}${acts?`<div class="ck3-ask">${acts}</div>`:''}${same}</li>`;
  }
  function paintQuoted(){
   const box=$('[data-ck-quoted]');if(!box)return;const list=waiting(),n=list.length,q=st.quoted,now=stateNow().kind==='ok'; // while a finding or the check itself waits, that one is the paper marked as now, with the filled button
   const html=(!n?'':list[0].unread?item({title:'People in this piece',quiet:'The app could not see who is quoted just now',need:true,says:'Your yes waits until it can.',now,attrs:'data-ck-asking role="alert"',acts:`<button type="button" class="${B}" data-ck="truth">Look again</button>`})
    :item({title:'People in this piece',quiet:n===1?'1 person quoted, not asked yet':n+' people quoted, not asked yet',need:true,now,attrs:'data-ck-asking',
     more:`<ul class="ck3-list">${list.map(v=>quotedPaper(v,now)).join('')}</ul>${q.note?`<p class="ck3-says ck3-need" role="alert">${esc(q.note)}</p>`:''}${human?'':'<p class="ck3-says">Only Adrian answers for the people quoted.</p>'}`}))+unknownPaper();
   box.hidden=!html;if(box._html===html)return;
   const a=doc.activeElement,typing=a&&box.contains(a)&&a.matches('[data-ck-field]')?[a.selectionStart,a.selectionEnd]:null;
   keepFocus(box,()=>{box._html=html;box.innerHTML=html;});
   if(typing){const f=box.querySelector('[data-ck-field]');if(f){f.focus({preventScroll:true});f.setSelectionRange(...typing);}}
  }
  /** Quotes the app can put nobody to, said plainly: a page with none waiting would read as nobody quoted. It holds nothing. */
  function unknownPaper(){
   const q=st.truth.desk?.quoted,list=q?.unknown||[],n=list.length,add=`<a class="${B}" href="${esc(yesHref()||adv('share'))}">Add a person</a>`;
   if(q?.looked===false)return st.rows.some(r=>/["“「『]/.test(r.words))?item({title:'Who is quoted here',quiet:'The app could not look for the people quoted in this piece',attrs:'data-ck-unknown',says:'If you quote someone, add them, so they are asked before you share it.',acts:add}):'';
   if(!n)return '';
   const line=t=>`<p class="ck3-words">“${esc(t)}”</p>`;
   return item({title:n===1?'The app can’t tell who said this quote':'The app can’t tell who said '+n+' of your quotes',quiet:n===1?'It is not in a recording that names who is speaking':'They are not in a recording that names who is speaking',attrs:'data-ck-unknown',
    more:list.slice(0,3).map(line).join('')+(n>3?`<details class="ck3-proof"><summary>Show ${n-3} more</summary>${list.slice(3).map(line).join('')}</details>`:''),
    says:n===1?'If someone else said it, add that person, so they are asked before you share it.':'If someone else said them, add that person, so they are asked before you share it.',acts:add});
  }
  function openQuoted(key,open){st.quoted={key,open,text:'',note:'',busy:false};paintQuoted();($('[data-ck-field]')||$(`[data-ck="quoted-ask"][data-key="${CSS.escape(key)}"]`))?.focus({preventScroll:true});}
  async function answerQuoted(voiceKey,answer){
   const desk=st.truth.desk,q=st.quoted;if(!human||q.busy||!desk)return;
   st.quoted={...q,key:voiceKey,busy:true,note:''};paintQuoted();
   try{
    const next=await v2.call('consent.voices.answer',{parentStudyId:id,pieceKey:'main',operationId:uuid(),expectedRevision:desk.revision,expectedHash:desk.hash,voiceKey,...answer});if(aborted())return;
    st.quoted={key:'',open:'',text:'',note:'',busy:false};st.truth.token=(st.truth.token||0)+1;st.truth.desk=next;st.truth.state='ready';paintTruth();
    const to=$('[data-ck-quoted] [data-ck]')||$('[data-ck-on] a')||$('[data-ck-people]');if(to){if(!to.matches('a,button'))to.tabIndex=-1;to.focus({preventScroll:true});}
   }catch(error){if(aborted())return;st.quoted={...st.quoted,busy:false,note:error.message||'That answer was not saved.'};paintQuoted();if(error.status===409)void loadTruth();}
  }
  function quotedAct(act,b){
   const key=b.dataset.key,v=waiting().find(x=>x.key===key),q=st.quoted;
   if(act==='quoted-back')void answerQuoted(key,{as:'open'});
   else if(!v)return;
   else if(act==='quoted-ask')v.name?void answerQuoted(key,{as:'person'}):openQuoted(key,'name');
   else if(act==='quoted-no')openQuoted(key,'reason');
   else if(act==='quoted-close')openQuoted(key,'');
   else if(act==='quoted-me')void answerQuoted(key,{as:'me'});
   else if(act==='quoted-same')void answerQuoted(key,{as:'person',personId:b.dataset.person});
   else if(act==='quoted-save'){const t=q.text.trim();if(!t){q.note=q.open==='name'?'Write their name first.':'Write a short reason first.';paintQuoted();$('[data-ck-field]')?.focus();return;}
    void answerQuoted(key,q.open==='name'?{as:'person',name:t}:{as:'not-needed',reason:t});}
  }
  function paintBar(){
   paintQuoted();
   const s=stateNow(),h=$('[data-ck-state]'),on=$('[data-ck-on]');
   // Nothing is left to look at: what comes after Check is his yes.
   if(on){const go=human&&s.kind==='ok'?yesHref():'',given=!!st.truth.desk?.release?.released?.current,html=!go||st.truth.state==='idle'||st.truth.state==='reading'&&!st.truth.desk?'':waiting().length?item({title:'Next, your yes',says:waiting()[0].unread?'This waits until the app can see who is quoted.':waiting().length===1&&waiting()[0].name?'This waits until you have answered for '+waiting()[0].name+'.':'This waits until you have answered for everyone you quote.',acts:`<button type="button" class="${BP}" disabled>Answer the questions</button>`}):given?item({title:'Next, put it out',says:'Your yes is given. Publish or post it yourself, then say where it went.',acts:`<a class="${BP}" href="${esc(v2.href('subject/:id',{id},{form:st.loc.form.key}))}">Back to the subject</a>`}):item({title:'Next, your yes',says:'Two questions before it goes out: are you comfortable sharing it, and is it accurate?',acts:`<a class="${BP}" href="${esc(go)}">Answer the questions</a>`});on.hidden=!html;if(on._html!==html){on._html=html;on.innerHTML=html;}}
   if(h){h.textContent=s.kind==='ok'&&waiting().length?(waiting().length===1?'One thing before your yes':'Before your yes'):s.label;h.dataset.kind=s.kind;}
   const t=savedText(),status=$('[data-ck-status]');
   if(status){status.hidden=!t;status.title=AGENT_NOTE||t;const a=$('[data-ck-bar]'),b=$('[data-ck-bar-s]');if(a)a.textContent=t;if(b)b.textContent=t;}
  }
  /** Repaint a part of the screen and put his focus back on the same control. */
  function keepFocus(box,draw){
   const a=doc.activeElement,mark=a&&box?.contains(a)?{ck:a.dataset.ck,n:a.dataset.n,cs:a.dataset.cs,src:a.dataset.src}:null;
   draw();
   if(mark?.ck){const t=box.querySelector(`[data-ck="${CSS.escape(mark.ck)}"]${mark.n!==undefined?`[data-n="${CSS.escape(mark.n)}"]`:''}`);if(t&&!t.disabled)t.focus({preventScroll:true});}
   // a Sources control keeps focus through a repaint: the same control on the same source
   else if(mark?.cs&&mark.src){const t=[...box.querySelectorAll('[data-cs]')].find(x=>x.dataset.cs===mark.cs&&x.dataset.src===mark.src);if(t)t.focus({preventScroll:true});}
  }
  const currentFindings=()=>{
   if(st.story)return storyFindings();
   if(!st.receipt)return [];
   const cur=current();// an outdated check still lists its findings, marked as older, and points at nothing on the new words
   return (st.receipt.issues||[]).map((issue,n)=>{
    const f=finding(issue),native=issue.locator?.kind==='native-paragraph'?issue.locator.nativeId:null;
    const row=native&&st.rows.find(r=>r.id===native),passage=issue.locator?.passage;
    const onPage=!!(cur&&row&&(!passage||passageMarkup(row.words,passage)));
    return {n,f,issue,native,onPage,old:!cur,kept:issue.kept||null};
   });
  };
  /** The two lines a finished check says about the quotes, inside its paper. */
  const results=rows=>`<dl class="ck3-res">${rows.map(([name,said,small])=>`<div><dt>${esc(name)}</dt><dd>${esc(said)}${small?`<small>${esc(small)}</small>`:''}</dd></div>`).join('')}</dl>`;
  /** One finding of the check, as its own paper. The one he pressed has the accent edge. */
  function findingItem(x){
   const {n,f,issue,onPage,old}=x,both=cw?.of(x)||null,open=st.hit?.n===n;
   if(both&&open)return item({...cw.paper(x,both,{busy:st.settling,unsaved:deviceWords()}),now:true,attrs:`data-find="${n}" data-ck-both`});
   const mine=human&&cw&&onPage&&!old&&String(issue?.message||'').startsWith('NOT FOUND:')&&(!both)?cw.keepButton(n,st.settling):'';
   const quiet=old?'From the check before your words changed':onPage?'':locatorNote(issue?.locator?.reason)||'The check could not point to one place on the page.';
   return item({title:f.title,quiet,label:f.words?'The quoted words':'',words:f.words||'',says:[f.action,old?'Check it again to find this on the page as it is now.':''],now:st.hit?.n===n,attrs:`data-find="${n}"${old?' data-old="true"':''}`,
    acts:onPage?`<button type="button" class="${B}" data-ck="go" data-n="${n}" aria-pressed="${st.hit?.n===n}">Show it on the page</button>`+mine:''});
  }
  /** The quotes he kept as he wrote them, counted and folded away, each with a way to look at it again. */
  function keptItem(list){
   if(!list.length)return '';
   return item({title:list.length===1?'1 quote kept as you wrote it':list.length+' quotes kept as you wrote them',attrs:'data-ck-kept',more:`<details class="ck3-proof" data-ck-kept-list${st.keptOpen?' open':''}><summary data-ck="kept">Show ${list.length===1?'it':'them'}</summary><ul class="ck3-list">${list.map(({n,f})=>`<li><p class="ck3-words">${esc(f.words||'')}</p>${human?`<button type="button" class="${BQ}" data-ck="unkeep" data-n="${n}"${st.settling?' disabled':''}>Look at it again</button>`:''}</li>`).join('')}</ul></details>`});
  }
  const deviceNote=()=>deviceWords()?'<p class="ck3-says ck3-need" data-ck-note role="status">You have unsaved words in Write on this device. A check covers the saved words only.</p>':'';
  const runButton=(again,off,second)=>`<button type="button" class="${second||again&&stateNow().kind==='ok'?B:BP}" data-ck="run"${off?' disabled':''}>${st.busy?'Checking':again?'Check it again':'Check it now'}</button>`;
  function paintStoryRun(box){
   keepFocus(box,()=>{
    const m=st.mag,finds=m&&!st.busy?storyFindings():[],empty=!st.rows.some(r=>r.words.trim()),cur=current();
    const says=st.busy?'Checking. Your words are not changed.':empty?'Nothing is written yet. Write some words, then check them here.':!m?'Check compares the quotes in your saved words with the transcript kept for this story, word for word, and lists only what you should look at. Your words are not changed.':cur?'This check covers your saved words as they are now.':'Your saved words changed since this check. Check it again.';
    const q=m?.quotes,counts=q?(q.passages?`${q.found} of ${q.passages} quoted passages are in the transcript, word for word`:'No quotes to check'):'';
    const res=m?results([['Quotes',counts,q&&q.narration?q.narration+(q.narration===1?' paragraph has no quotation marks and was not compared.':' paragraphs have no quotation marks and were not compared.'):''],['Split quotes',m.splits?.ok===false?'A quote may be split in two':'None found','']]):'';
    const src=m?.source?.path?`Compared with ${m.source.path.split('/').pop()}.`:m?'No transcript is kept for this story, so its quotes could not be compared.':'';
    const rec=st.magRecord?`A check was recorded${st.magRecord.finishedAt?' '+esc(atWords(st.magRecord.finishedAt)):''}.`:'No check has been recorded for this story.';
    const details=`<details class="ck3-proof"><summary>Details of this check</summary><p>This check only reads the saved words. It saves nothing.</p>${src?`<p>${esc(src)}</p>`:''}${m?`<p>${esc('Fingerprint of the checked words: '+(m.draft?.hash||''))}</p>`:''}<p>${rec}</p><p>Recording a check is your own decision.</p></details>`;
    box.innerHTML=item({title:'Check this piece',quiet:m?(cur?'Checked '+atWords(st.magAt):'Checked before your words changed'):'Your saved words',says,now:!m||!cur,attrs:'data-ck-main',
     more:deviceNote()+(st.error?`<p class="ck3-says ck3-need" role="alert">${esc(st.error)}</p>`:'')+res+(m&&!st.busy&&src&&!m.source?.path?`<p class="ck3-says">${esc(src)}</p>`:'')+details,
     acts:runButton(!!m,st.busy||empty||!st.read)+(empty?`<a class="${B}" href="${esc(writeHref())}">Go to Write</a>`:'')})
     +finds.map(findingItem).join('');
   });
   paintBar();
  }
  function paintRun(){
   const box=$('[data-ck-run]');if(!box)return;
   if(st.story)return paintStoryRun(box);
   keepFocus(box,()=>{
    const c=st.receipt,cur=current(),held=!st.unconfirmed&&stoppedHeld(c,cur);
    const s=st.unconfirmed&&c?UNCONFIRMED:held?HELD_STOP:stateOf(settled(c),cur,left(c)),why=heldWhy(c),empty=!st.rows.some(r=>r.words.trim());
    // capture sources: a saved check that reads out of date needs the list, to know whether a stop took the last source
    if(cs&&c&&!cur&&!st.busy)cs.ensure();
    const mainBlock=!!cs&&!st.busy&&(noSourceHeld(c)||held);
    const all=c&&!st.busy?currentFindings():[],finds=all.filter(x=>!x.kept),keeps=cur?all.filter(x=>x.kept):[];
    const stale=c&&!cur&&!held;
    const quotes=c?(()=>{const n=quoteCounts(c.quote),said=outcome(c.quote,'quote');return said+(n&&(c.quote?.status==='failed'||n.found)?': '+n.found+' of '+n.of+' found':'');})():'';
    const res=c&&s.kind!=='held'?results([['Quotes',quotes,reason(c.quote)],['Split quotes',outcome(c.split,'split'),reason(c.split)]]):'';
    const proof=c?`<details class="ck3-proof" data-ck-proof${st.proofOpen?' open':''}><summary data-ck="proof">Details of this check</summary>${cs&&!mainBlock&&st.proofOpen?cs.block({noCapture:true}):''}${c.staleReason?`<p>${esc(c.staleReason)}</p>`:''}<p>The check reads only exact words. It does not judge meaning and it approves nothing.</p><p>${esc('Saved '+whenLabel(c.finishedAt||c.createdAt))}</p>${c.checkId?`<p>${esc('Number of this check: '+c.checkId)}</p>`:''}<p>${esc('Fingerprint of the checked words: '+(c.proof?.draftHash??''))}</p>${(c.proof?.sources||[]).map(x=>`<p>${esc((x.role||'')+' '+(x.id||'')+', fingerprint '+(x.hash||''))}</p>`).join('')}<h4>What the quote check wrote</h4><pre>${esc(c.quote?.output||reason(c.quote)||'Nothing was written.')}</pre><h4>What the split check wrote</h4><pre>${esc(c.split?.output||reason(c.split)||'Nothing was written.')}</pre></details>`:'';
    const saved=savedAtOf(st.read);
    const tried=atWords(c?.finishedAt||c?.createdAt);
    const quiet=!c?(saved?'The words saved '+atWords(saved):'Your saved words'):held?'No source to check against':st.unconfirmed?'Saved revision not confirmed':!cur?'Checked before your words or sources changed':s.kind==='held'||s.kind==='bad'?('Tried '+tried).trim():('Checked '+tried).trim();
    const says=st.busy?'Checking. Your words are not changed.':empty?'Nothing is written yet. Write some words, then check them here.':s.kind==='held'&&why?why:s.line;
    box.innerHTML=item({title:'Check this piece',quiet,says,now:s.kind!=='ok'&&s.kind!=='review',attrs:`data-ck-main data-kind="${esc(st.busy?'busy':s.kind)}"`,
     more:(mainBlock?cs.block({back:v2.href('subject/:id',{id})}):'')+deviceNote()
      +(st.error?`<p class="ck3-says ck3-need" role="alert">${esc(st.error)}</p>`:'')+(st.receiptNote?`<p class="ck3-says ck3-need" role="alert">${esc(st.receiptNote)}</p>`:'')+(st.note?`<p class="ck3-says ck3-need" role="status">${esc(st.note)}</p>`:'')
      +res+(c&&c.error?`<p class="ck3-says ck3-need">${esc(c.error)}</p>`:'')+proof,
     acts:runButton(!!c,st.busy||empty||!st.read,human&&finds.some(x=>st.hit?.n===x.n&&cw?.of(x)))+(stale||st.error||st.receiptNote?`<button type="button" class="${BQ}" data-ck="reload">Read the saved words again</button>`:'')+(empty?`<a class="${B}" href="${esc(writeHref())}">Go to Write</a>`:'')})
     +finds.map(findingItem).join('')+keptItem(keeps);
   });
   paintBar();
  }
  function rowHTML(r,flags){
   const hit=st.hit&&st.hit.id===r.id,flagged=flags.has(r.id);
   const body=hit?(passageMarkup(r.words,st.hit.passage)||esc(r.words)):esc(r.words);
   const attrs=` data-ck-p="${esc(r.id)}"${hit?' data-hit="true"':''}${flagged?' data-flag="true"':''} tabindex="-1"`;
   if(r.kind==='heading')return `<h2 class="ck3-ph"${attrs}>${body}</h2>`;
   if(r.kind==='blockquote')return `<blockquote class="ck3-pq"${attrs}>${body}</blockquote>`;
   return `<p class="ck3-p"${attrs}>${body}</p>`;
  }
  function paintWords(){
   const box=$('[data-ck-text]');if(!box)return;
   const active=doc.activeElement;
   const keep=st.hit&&active?.dataset?.ckP===st.hit.id&&box.contains(active)?st.hit.id:null;
   const flags=new Set(currentFindings().filter(x=>x.onPage&&!x.kept).map(x=>x.native));
   const rows=st.rows.filter(r=>r.words.trim());
   box.innerHTML=rows.length?rows.map(r=>rowHTML(r,flags)).join(''):`<p class="ck3-quiet" role="status">There are no saved words in this piece yet. <a href="${esc(writeHref())}">Write them in Write</a>, then check them here.</p>`;
   if(keep)box.querySelector(`[data-ck-p="${CSS.escape(keep)}"][data-hit="true"]`)?.focus({preventScroll:true});
  }

  // ---------- pressing a finding: its words come into view on the page ----------
  function show(n){
   const f=currentFindings().find(x=>x.n===n);if(!f||!f.onPage)return;
   st.hit={n,id:f.native,passage:cw?.of(f)?.quote.text||f.issue.locator?.passage||f.f.words||''};cw?.stop();st.note='';
   paintWords();paintRun();
   const el=$(`[data-ck-p="${CSS.escape(f.native)}"]`);if(!el)return;
   const calm=root.matchMedia&&root.matchMedia('(prefers-reduced-motion: reduce)').matches;
   try{el.scrollIntoView({block:'center',behavior:calm?'auto':'smooth'});}catch{/* not scrollable here */}
   try{el.focus({preventScroll:true});}catch{/* nothing to focus */}
  }

  // ---------- settling a finding: his press only ----------
  async function settle(n,work){
   const f=currentFindings().find(x=>x.n===n);if(!f||!current()||!human||!cw||st.settling||st.busy)return;
   st.settling=true;st.note='';cw.stop();paintRun();
   try{await work(f);}
   catch(error){if(aborted())return;
    if(error.kind==='stale'){await Promise.all([loadDraft(),loadReceipt(),cw.load()]).catch(()=>{});st.note='The words changed meanwhile, so nothing was changed here. Check it again.';}
    else st.note=error.message||'That could not be saved. Your words are as they were.';}
   finally{st.settling=false;if(!aborted()){pick();paintRun();paintWords();}}
  }
  const keep=(n,yes)=>settle(n,async f=>{
   const operationId=uuid();st.mine.add(operationId);
   st.receipt=await v2.call('study-draft.check.keep',{...scope(),operationId,checkId:st.receipt.checkId,issueId:f.issue.id,keep:yes});st.hit=null;
  });
  /** The words he was shown go in, and the check runs again by itself, because it covered the words as they were. */
  const use=n=>settle(n,async f=>{
   const both=cw.of(f);if(!both||deviceWords())return;
   const {operationId,saved}=await cw.use(both);if(aborted())return;
   const can=(saved?.history||[]).some(h=>h.operationId===operationId&&h.canUndo);
   if(can)v2.ui.undo('The recording’s words are in.',()=>takeBack(operationId));else v2.ui.say('The recording’s words are in.',{tone:'good'});
   await loadDraft();st.settling=false;await run();
  });
  async function takeBack(operationId){
   try{const fresh=await v2.call('study-draft.read',scope()),own=uuid();st.mine.add(own);await v2.call('study-draft.undo',{...scope(),operationId:own,expected:fresh.expected,undoOperationId:operationId});}
   catch(error){if(!aborted())v2.ui.say(error.message,{tone:'bad'});return;}
   if(aborted())return;await loadDraft();await run();
  }

  // ---------- the check ----------
  async function run(){
   if(st.busy||!st.read)return;
   st.busy=true;st.error='';st.note='';st.hit=null;cw?.stop();paintRun();paintWords();
   const operationId=uuid();st.mine.add(operationId);
   try{
    if(st.story){if(await loadDraft())await loadStoryCheck();}
    else{
     const ticket=++receiptRead;
     const receipt=await v2.call('study-draft.check.post',{...scope(),expected:st.read.expected,operationId});
     if(aborted()||ticket!==receiptRead)return;
     st.receipt=receipt;st.receiptNote='';st.unconfirmed=true;
     await loadDraft();await cw?.load();if(aborted())return;
    }
   }catch(error){
    if(aborted())return;
    if(st.story)st.error=(v2.shared.writeStory?.storyWords(error))||'This check could not finish. Your words remain unchanged.';
    else if(error.kind==='stale'){
     await Promise.all([loadDraft(),loadReceipt()]);
     st.error='The saved words changed before the check started. Press Check it now to cover the new words.';
    }else st.error=error.message||'This check could not finish. Your words remain unchanged.';
   }finally{
    st.busy=false;
    if(!aborted()){pick();paintRun();paintWords();if(wanted)soon();}
   }
  }
  async function reload(){
   if(st.busy)return;
   st.error='';cs?.reset();
   try{await loadAll();}catch(error){if(aborted())return;st.error=error.message||'The saved draft could not be read.';}
   if(aborted())return;
   paintRun();paintWords();loadDecisions();loadTruth();
  }
  /** The saved words and what a check says of them: a story's from the Magazine, any other piece's from its saved receipt. */
  async function loadAll(){
   if(st.story){if(await loadDraft())await loadStoryCheck();return;}
   await Promise.all([loadDraft(),loadReceipt(),cw?.load()]);if(!aborted())pick();
  }
  function soon(){
   wanted=true;clearTimeout(timer);
   timer=setTimeout(async()=>{
    if(aborted()||!st.loc||st.none||!st.read)return;// nothing is open to keep up with yet, or this story has no draft
    if(st.busy)return;// shown after the check, which asks again
    wanted=false;
    try{await loadAll();}catch{
     if(!aborted()){paintRun();paintWords();}
     return;
    }
    if(aborted())return;
    paintRun();paintWords();loadDecisions();loadTruth();
   },250);
  }

  // ---------- decisions in this piece ----------
  const rootBindingId=()=>st.loc?.standing?.facts?.bindingId||null;
  const selector=()=>({parentStudyId:id,rootBindingId:rootBindingId(),outputId:piece()});
  const decisionsPossible=()=>!st.story&&!!piece()&&!!rootBindingId()&&st.loc.native!==false;
  let coverage=null;
  const coverageModule=()=>coverage||=import('/lib/decision-coverage.js');
  async function loadDecisions(){
   const d=st.dec,token=d.token=(d.token||0)+1;
   if(!decisionsPossible()){d.state='none';d.packet=null;d.report=null;paintDec();return;}
   d.state='reading';d.note='';paintDec();
   try{
    const packet=await v2.call('current-work.read',{selector:selector()});
    if(aborted()||token!==d.token)return;
    if(packet.piece?.wordOwner?.kind!=='native'||packet.piece.wordOwner.bindingId!==st.loc.bindingId||packet.piece.words?.hash!==st.read?.expected?.workflow?.draft)throw Error('The saved words changed while your decisions were read. Read them again.');
    const {projectDecisionCoverage}=await coverageModule();
    if(aborted()||token!==d.token)return;
    d.packet=packet;d.report=projectDecisionCoverage(packet,{selector:selector(),expectedFingerprint:packet.fingerprint});d.state='ready';
   }catch(error){
    if(aborted()||token!==d.token)return;
    d.packet=null;d.report=null;d.state='error';
    d.note=error.kind==='stale'?'The saved words or your decisions changed while they were being read. Read them again.':error.message||'Your saved decisions could not be read.';
   }
   paintDec();
  }
  const againButton=`<button type="button" class="${B}" data-ck="decisions">Read them again</button>`;
  function paintDec(){
   const box=$('[data-ck-dec]');if(!box)return;
   keepFocus(box,()=>{
    const d=st.dec,report=d.report;
    // A Magazine story has no decisions of its own to read, and a piece Check cannot open has none here: nothing is said.
    if(st.story||!decisionsPossible()||d.state==='none'){box.innerHTML='';return;}
    if(d.state==='idle'||d.state==='reading'){box.innerHTML='<p class="ck3-quiet ck3-pad" role="status">Reading your direction and decisions.</p>';return;}
    if(d.state==='error'||!report){box.innerHTML=item({title:'Your direction and decisions could not be read',quiet:'Nothing was compared with them',need:true,says:d.note||'',attrs:'role="alert"',acts:againButton});return;}
    if(report.status!=='partial'){
     box.innerHTML=item(report.status==='stale'
      ?{title:'Your words or decisions changed while they were read',quiet:'Nothing was compared',need:true,attrs:'role="status"',acts:againButton}
      :{title:'Your direction and decisions could not be compared',quiet:'They are not kept where Check can read them for these saved words',attrs:'role="status"',acts:againButton});
     return;
    }
    const rows=[...report.findings].sort((a,b)=>decisionWeight(a.code)-decisionWeight(b.code)).map(f=>{
     const record=f.evidence?.record,words=f.evidence?.replacement?.words||record?.body||record?.text||record?.value||record?.quote||f.evidence?.selected?.quote;
     const nav=f.navigation||{},p=decisionPlain(f);
     const canReview=!!(nav.recordedParagraph?.paragraphId&&record?.selectionBlockHash&&record?.text&&nav.passages?.length);
     return item({title:p.title,quiet:p.quiet,need:p.need,label:words?p.label||'The words':'',words:words||'',
      says:[p.says||'',record?.reason?'Your reason: '+record.reason:''],now:!!f.id&&st.hit?.finding===f.id,attrs:`data-finding="${esc(f.id)}"`,
      more:record?.decisionRole==='stand-in'?'<p class="ck3-quiet" data-ck-standin>An invented decision, for testing</p>':'',
      acts:canReview?`<button type="button" class="${B}" data-ck="passage" data-n="${esc(f.id)}"${d.busyOn?' disabled':''}>Show it on the page</button>`:''});
    }).join('');
    box.innerHTML=(d.msg?`<p class="ck3-quiet ck3-pad" role="status">${esc(d.msg)}</p>`:'')+rows;
   });
  }
  // ---------- claims and people, read only (consent.desk, as the existing Check reads it) ----------
  const STATE_WORDS={'not-asked':'Not asked yet','asked':'Asked, waiting','yes':'Yes','yes-with-changes':'Yes, with changes','no':'No'};
  const clock=ms=>{const t=Math.floor(ms/1000);return Math.floor(t/60)+':'+String(t%60).padStart(2,'0');};
  function sourceWords(src){
   if(src.type==='recording')return 'Recording '+src.title+' at '+clock(src.atMs)+(src.quote?': “'+src.quote+'”':'');
   if(src.type==='photo')return 'Photo: '+src.title;
   return 'Library: '+src.title+(src.quote?', “'+(src.quote.length>140?src.quote.slice(0,140)+'…':src.quote)+'”':'');
  }
  /** A claim or quote he should look at, as its own paper: one marked doubtful, one with no source, or a quote whose
      words are not its source's. The desk records these; Check only shows them. */
  function claimItem(c){
   const what=c.kind==='quote'?'quote':'claim',src=c.source?sourceWords(c.source):'';
   if(c.status==='doubtful')return item({title:'A doubtful '+what,quiet:c.doubt?.reason||'Marked doubtful',need:true,label:'The '+what,words:c.text,says:src,attrs:'data-claim="doubtful"'});
   if(!c.source||c.status==='unsourced')return item({title:'A '+what+' with no source',quiet:'Not linked to a recording, passage or photograph yet',need:true,label:'The '+what,words:c.text,attrs:'data-claim="unsourced"'});
   return item({title:'A quote that differs from its source',quiet:'The words are not the same as the source’s',need:true,label:'The quote',words:c.text,says:src,attrs:'data-claim="differs"'});
  }
  function personLine(p,desk){
   const blocker=(desk.release?.blockers||[]).find(b=>b.personId===p.id);
   const state=(STATE_WORDS[p.consent?.state]||p.consent?.state||'')+(blocker&&!['not asked yet','asked, no answer yet'].includes(blocker.reason)?'. '+blocker.reason:'')+(p.consent?.changes?'. Changes: '+p.consent.changes:'');
   return `<li><b>${esc(p.name)}</b>${(p.appears||[]).length?` <span class="ck3-quiet">${esc(p.appears.join(', '))}</span>`:''}<p class="ck3-quiet${blocker?' ck3-need':''}">${esc(state)}</p></li>`;
  }
  async function loadTruth(){
   const t=st.truth,token=t.token=(t.token||0)+1;
   t.state='reading';t.note='';paintTruth();
   try{
    const desk=await v2.call('consent.desk',{parentStudyId:id,pieceKey:'main'});
    if(aborted()||token!==t.token)return;
    if(!desk||!Array.isArray(desk.claims)||!Array.isArray(desk.people))throw Error('The claims and people for this piece could not be read.');
    t.desk=desk;t.state='ready';
   }catch(error){
    if(aborted()||token!==t.token)return;
    const plainRead='The claims and people for this piece could not be read.';
    t.desk=null;t.state='error';t.note=error.kind==='owner-only'||!error.message?plainRead:error.message;
   }
   paintTruth();
  }
  function paintTruth(){
   const box=$('[data-ck-truth]');if(!box)return;
   paintBar();
   keepFocus(box,()=>{
    const t=st.truth,d=t.desk;
    if(t.state==='error'||(t.state==='ready'&&!d)){box.innerHTML=item({title:'The claims and people could not be read',quiet:'Nothing is shown for them',need:true,says:t.note||'',attrs:'role="alert"',acts:`<button type="button" class="${B}" data-ck="truth">Read them again</button>`});return;}
    if(!d){box.innerHTML='<p class="ck3-quiet ck3-pad" role="status">Reading the claims and people for this piece.</p>';return;}
    const s=d.summary||{},order={doubtful:0,unsourced:1,sourced:2};
    const sorted=[...d.claims].sort((a,b)=>(order[a.status]??3)-(order[b.status]??3));
    const look=c=>c.status==='doubtful'||c.status==='unsourced'||!c.source||c.fidelity==='differs from source';
    const fine=sorted.filter(c=>!look(c));
    const count=d.claims.length?`${d.claims.length} recorded, ${fine.length} with a source and nothing to look at`:'';
    // Claims are shown only when some are recorded: the ones to look at each on their own paper, the rest in one.
    const claims=sorted.filter(look).map(claimItem).join('')+(d.claims.length?item({title:'Claims and quotes',quiet:count,attrs:'data-ck-claims',
     more:fine.length?`<details class="ck3-proof"><summary>The ${fine.length===1?'one':fine.length} with a source</summary><ul class="ck3-list">${fine.map(c=>`<li data-claim="sourced"><p class="ck3-words">${esc(c.text)}</p><p class="ck3-quiet">${esc(sourceWords(c.source))}</p></li>`).join('')}</ul></details>`:''}):'');
    // His yes and the people are asked on the subject's own page; a Magazine story's are kept in the Magazine.
    const here=yesHref(),shareLink=label=>here?`<a class="${B}" href="${esc(here)}">${esc(label)}</a>`:`<a class="${B}" href="${esc(adv('share'))}" title="Opens Share in Advanced">${esc(label)}${icon('out')}</a>`;
    // Whoever he quoted and does not need to ask, with a way to change his mind. Someone to be asked is listed above.
    const rest=(d.quoted?.settled||[]).filter(v=>(v.as==='not-needed'||v.as==='me')&&!v.elsewhere);
    const people=d.people.length
     ?item({title:waiting().length?'Already listed':'People in this piece',quiet:d.people.length===1?'1 person listed':d.people.length+' people listed',attrs:'data-ck-people',more:`<ul class="ck3-list">${d.people.map(p=>personLine(p,d)).join('')}</ul>`,says:here?'Their answers are kept with your yes.':'Their answers are kept in Share.',acts:shareLink(here?'Open their answers':'Open Share')})
     :item({title:'People in this piece',quiet:rest.length?'No one is waiting to be asked':'No one is listed',attrs:'data-ck-people',says:'If someone is named, pictured or quoted, list them, so their consent is asked before you share it.',acts:shareLink('Add a person')});
    const settled=rest.length?item({title:'Quoted, no need to ask',attrs:'data-ck-settled',more:`<ul class="ck3-list">${rest.map(v=>`<li><b>${esc(v.name||v.label)}</b><p class="ck3-quiet">${esc(v.as==='me'?'Your own voice':v.reason||'')}</p>${human?`<button type="button" class="${B}" data-ck="quoted-back" data-key="${esc(v.key)}"${st.quoted.busy?' disabled':''}>Change this</button>`:''}</li>`).join('')}</ul>`}):'';
    // Someone quoted and waiting at the top, or a quote nobody could be put to, is said once, there.
    box.innerHTML=claims+((waiting().length||!rest.length&&unknownPaper())&&!d.people.length?'':people)+settled;
   });
  }
  /** Review passage: the packet is read again, the recorded paragraph is found exactly, and only then shown. */
  async function reviewPassage(findingId){
   const d=st.dec,f=d.report?.findings.find(x=>x.id===findingId),packet=d.packet;if(!f||!packet||d.busyOn)return;
   d.busyOn=findingId;d.msg='Making sure the saved words have not changed.';paintDec();
   try{
    const fresh=await v2.call('current-work.read',{selector:selector()});
    if(aborted())return;
    if(fresh.fingerprint!==packet.fingerprint)throw Error('The saved words or your decisions changed. Read them again before following this finding.');
    const record=f.evidence?.record,pid=f.navigation?.recordedParagraph?.paragraphId;
    const native=await v2.call('study-ai.read',scope());
    if(aborted())return;
    const matches=(native.projection||[]).filter(row=>row.id===pid);
    if(native.expected?.workflow?.draft!==packet.piece.words.hash||matches.length!==1||matches[0].blockHash!==record.selectionBlockHash||!String(matches[0].words||'').includes(record.text))throw Error('The paragraph these words were in has changed, so it cannot be shown exactly. No place was guessed.');
    const el=$(`[data-ck-p="${CSS.escape(pid)}"]`);
    if(!el)throw Error('These exact words are not on the page as it is shown. Read them again.');
    st.hit={n:-1,finding:findingId,id:pid,passage:record.text};d.msg='';paintWords();paintRun();
    const again=$(`[data-ck-p="${CSS.escape(pid)}"]`),calm=root.matchMedia&&root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try{again.scrollIntoView({block:'center',behavior:calm?'auto':'smooth'});}catch{/* not scrollable here */}
    try{again.focus({preventScroll:true});}catch{/* nothing to focus */}
   }catch(error){if(!aborted())d.msg=error.message||'This passage could not be shown.';}
   finally{d.busyOn=null;if(!aborted())paintDec();}
  }

  // ---------- events ----------
  function onClick(e){
   if(cs&&page.contains(e.target)&&cs.handle(e.target)){e.preventDefault();return;}
   const b=e.target.closest?.('[data-ck]');if(!b||!page.contains(b))return;
   const act=b.dataset.ck;
   if(act==='run')void run();
   else if(act==='reload')void reload();
   else if(act==='go')show(Number(b.dataset.n));
   else if(act==='use')void use(Number(b.dataset.n));
   else if(act==='keep'||act==='unkeep')void keep(Number(b.dataset.n),act==='keep');
   else if(act==='hear'){const f=currentFindings().find(x=>x.n===Number(b.dataset.n)),both=f&&cw?.of(f);if(both)cw.hear(both);}
   else if(act==='decisions')void loadDecisions();
   else if(act==='truth')void loadTruth();
   else if(act.startsWith('quoted-'))quotedAct(act,b);
   else if(act==='passage')void reviewPassage(b.dataset.n);
  }
  page.addEventListener('click',onClick);
  const onField=e=>{if(e.target.matches?.('[data-ck-field]'))st.quoted.text=e.target.value;};
  page.addEventListener('input',onField);
  const onEnter=e=>{if(e.key==='Enter'&&!e.isComposing&&e.target.matches?.('[data-ck-field]')){e.preventDefault();$('[data-ck="quoted-save"]')?.click();}};
  page.addEventListener('keydown',onEnter);
  const onStorage=e=>{if(e?.key&&(st.story?String(e.key).startsWith(v2.shared.writeStory?.STORY_KEY(st.story)||'\0'):v2.shared.read?.draftSlot?.(e.key,st.loc?.bindingId)))paintRun();};
  root.addEventListener('storage',onStorage);
  // capture sources: the Sources list inside the details is read and drawn once they are opened
  const onToggle=e=>{const d=e.target;if(d?.matches?.('details[data-ck-kept-list]')){st.keptOpen=d.open;return;}if(!d?.matches?.('details[data-ck-proof]')||st.proofOpen===d.open)return;st.proofOpen=d.open;if(d.open&&cs)paintRun();};
  page.addEventListener('toggle',onToggle,true);
  ctx.on({kinds:['study-draft*','current-work*','study-ai*','concept*','study.outputs*','consent*','magazine*']},e=>{
   if(e&&!e.reset&&e.operationId&&st.mine.has(e.operationId))return;// this screen's own check
   if(!st.story&&st.receipt&&e?.scope?.id===st.loc?.bindingId&&v2.shared.read?.changesWords?.(e.kind)){
    st.unconfirmed=true;st.hit=null;paintRun();paintWords();
   }
   soon();
  });
  ctx.on({},e=>{if(e?.reset)soon();});
  // Another tab's stop or capture: read the list again (the old one stays on screen meanwhile), then draw.
  ctx.on({kinds:['study-draft.capture-sources*']},()=>{void cs?.refresh();});

  // ---------- opening ----------
  function plain(text,{link=true,home=false,title='This piece could not be opened',top='',more=[]}={}){
   page.innerHTML=top+v2.ui.none({title,lines:[text],cls:'ck3-none',actions:[...more,home?{href:v2.href('desk'),label:'Back to the Desk'}:{href:v2.href('subject/:id',{id}),label:'Back to the subject'},...(link?[{href:adv('check'),label:'Open in Advanced',kind:'quiet',out:true}]:[])]});
  }
  async function ready(){
   try{
    if(typeof W().locate!=='function'){plain('Check could not find this piece’s words here, because the writing screen that finds them did not load. It opens in Advanced.');return;}
    let loc;
    try{loc=await W().locate(id,ctx.query.piece||undefined);}catch(error){if(aborted())return;if(v2.ui.subjectGone(error)){plain(v2.ui.NO_SUBJECT.lines[0],{link:false,home:true,title:v2.ui.NO_SUBJECT.title});return;}plain(error.message||'Try again in a moment.',{link:false,home:true,title:'This subject could not be opened'});return;}
    if(aborted())return;
    st.loc=loc||{};
    ctx.setTitle(st.loc.standing?.title||'Check');if(st.loc.standing?.look)v2.brand(st.loc.standing.look);
    ctx.setAdvanced({subject:id,piece:piece(),section:'check'});
    if(ctx.query.piece&&!st.loc.form){plain('It is not one of this subject’s Articles, or it does not exist.',{link:false,title:'This piece could not be found'});return;}
    if(!st.loc.form){plain('This subject has no Article yet.',{link:false,title:'Nothing to check yet',top:bar(),more:[{href:v2.href('write/:id',{id},{start:st.loc.forms?.length?'article':undefined}),label:'Write the first words',kind:'primary'}]});return;}
    if(st.loc.story){
     st.story=st.loc.story;
     const S=v2.shared.writeStory;
     if(S&&await S.storyHasNoDraft(st.story)){if(aborted())return;st.none=true;plain('This story has no draft yet. The first draft is written with an assistant, in the Magazine.',{link:false,title:'Nothing to check yet',top:bar(),more:[{href:v2.advanced({}),label:'Open the Magazine in Advanced',out:true}]});return;}
     try{await loadDraft();if(aborted())return;await loadStoryCheck();}catch(error){if(aborted())return;plain((S?.storyWords(error))||'This story’s words could not be checked.');return;}
     if(aborted())return;
     shell();loadTruth();return;
    }
    if(st.loc.native===false||!st.loc.bindingId){plain('The words of this piece are not kept where Check can open them. Check them in Advanced.');return;}
    await loadDraft();if(aborted())return;
    await loadReceipt();if(aborted())return;
    shell();loadDecisions();loadTruth();lookCloser();
   }catch(error){if(aborted())return;plain(error.message||'This piece could not be opened.');}
  }
  function leave(){
    gone=true;clearTimeout(timer);cw?.leave();page.removeEventListener('click',onClick);page.removeEventListener('input',onField);page.removeEventListener('keydown',onEnter);page.removeEventListener('toggle',onToggle,true);root.removeEventListener('storage',onStorage);
  }
  return {ready:ready(),leave,state:st};
 }
})(window.v2);
