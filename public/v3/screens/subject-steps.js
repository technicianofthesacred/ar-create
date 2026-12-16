/* The steps of a subject, in three weights: the one that needs him now, what is done (with its result), and the rest said
   in a line. Pure: no page, no reading, nothing kept. subject-intake.js draws what this decides; the steps themselves and
   their states come from `subject.standing` and are never changed here. A step whose work is done in another place (the
   existing workspace, or the Magazine for a story) is never the one that needs him here: it is named in a line of its own.
   Runs under node --test too (tests/v3-subject-steps.test.mjs). */
(function(root){
 'use strict';
 const low=s=>s.charAt(0).toLowerCase()+s.slice(1),up=s=>s.charAt(0).toUpperCase()+s.slice(1),end=s=>!s?'':/[.?!]$/.test(s)?s:s+'.';
 const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);

 /** Can this step's work be done in version three? `o.magazine`: a Magazine story; `o.place`: the subject has a writing place
     of its own; `o.drawn`: this Carousel's slides are laid out; `o.hears`: words to hear again that have their own page. */
 function here(step,form,o={}){
  const article=form?.kind==='article',plan=form?.kind==='instagram';
  switch(step.id){
   case 'dish':case 'form':return true;
   case 'transcript':return step.state!=='flag'||o.hears>0;
   // The first draft of a Magazine story is an assistant's to propose; nothing on this page starts one.
   case 'words':return article&&!(o.magazine&&['todo','next'].includes(step.state));
   case 'check':return article;
   case 'photos':return !o.magazine&&!!o.place;
   case 'slides':case 'posttext':return plan&&!!o.drawn;
   case 'yes':case 'publish':return !o.magazine;
   default:return false;// what you have is its own card; the facts and choosing a story are done elsewhere
  }
 }
 /** The step that needs him: the one the standing names when it can be done here, else the first that can, flags first.
     A transcript still to read is asked for from its recording (subject-intake.js), so here it is only words to hear again. */
 function choose(steps,form,o={}){
  if(form?.out)return null;// he says it is out: nothing is left to ask for
  const can=steps.filter(s=>s.id!=='have'&&(s.id!=='transcript'||s.state==='flag')&&here(s,form,o)&&['flag','next','todo'].includes(s.state)),named=o.next?.step;
  const check=steps.find(s=>s.id==='check'&&s.state==='unknown'&&named==='check');// a check on file whose count is not on record
  return can.find(s=>s.id===named)||(check&&here(check,form,o)?check:null)||can.find(s=>s.state==='flag')||can.find(s=>s.state==='next')||can[0]||null;
 }
 /** What the card of the step that needs him says: its name, one or two sentences, and what the one button does. */
 function card(step,form,o={}){
  const note=String(step.note||''),n=parseInt(note,10)||0,title=api.title(step);
  switch(step.id){
   case 'transcript':return {title,body:(n===1?'One word was':count(n,'word')+' were')+' hard to hear. Listen, and say what was said.',go:'Hear '+(n===1?'the word':'the words')};
   case 'dish':return {title,body:(/possible dish/.test(note)?up(note)+(n===1?' is':' are')+' on the board. ':'')+'Say in one sentence what this is really about.',go:'Name the dish'};
   case 'form':return {title:'What it will be',body:'An article, a carousel, or something else. Each brings its own steps.',go:'Choose what it will be'};
   case 'words':return step.state==='flag'?{title,body:(n===1?'One suggestion is':count(n,'suggestion')+' are')+' waiting for your answer. Check comes after that.',go:n===1?'Look at the suggestion':'Look at the suggestions'}:{title,body:'Nothing is written yet.',go:'Start writing'};
   case 'photos':return {title,body:o.photos?'You have '+count(o.photos,'photograph')+', and none is placed yet.':'None is placed yet.',go:'Choose photographs'};
   case 'check':return {title,body:step.state==='unknown'?'A check is on file. Open it to see what it found.':step.state!=='flag'?'The words are written. Check compares what you quote with your sources.':n?count(n,'thing')+' to look at.':'The words should be checked again.',go:n&&step.state==='flag'?'See what Check found':'Open Check'};
   case 'slides':case 'posttext':return {title,body:step.id==='posttext'?'The slides are laid out. The words that go with them are not written yet.':end(note),go:step.id==='posttext'?'Write the post text':'Open the slides'};
   case 'yes':return note==='Not given for this piece yet'?{title,body:'Your earlier yes was for another piece. This one waits for its own.',go:'Give your yes'}:/^(Not answered yet|Your two answers)$/.test(note)?{title,body:'Two questions before it goes out: are you comfortable sharing it, and is it accurate?',go:'Answer the questions'}:{title,body:end(note),go:'Open the questions'};
   case 'publish':return {title:'It is ready to go out',body:'Publish or post it yourself. Then say here where it went.',go:'Say it is out'};
  }
  return {title,body:end(note),go:'Open'};
 }
 /** The result a finished step shows. `words`: his own sentence, drawn in the face his words have. */
 function result(step,o={}){
  if(step.id==='dish')return {title:'The dish',...(o.sentence?{words:o.sentence}:{say:end(step.note)})};
  const say=step.id==='check'?'Checked, nothing to look at.':step.id==='facts'&&o.magazine?'A research file is on record in the Magazine.':step.id==='publish'&&step.note==='Published'?'It is out.':end(step.note);
  return {title:step.id==='publish'&&step.note==='Published'?'Published':step.name,say};
 }
 const PHRASE={transcript:'the transcript',facts:'the facts',dish:'naming the dish',form:'the piece itself',words:'the words',photos:'the photographs',check:'the check',story:'the story',slides:'the slides',posttext:'the post text',publish:'saying it is out'};
 /** A step's name inside a sentence. */
 const phrase=step=>step.id==='yes'?(/^(Your|Their) yes$/.test(step.name)?low(step.name):step.name):step.id==='words'&&/slides/.test(step.name)?low(step.name):PHRASE[step.id]||low(step.name);
 const LABEL={transcript:'The transcript',facts:'The facts',dish:'Name the dish',form:'What it will be',words:'The words',photos:'Photographs',check:'Check',story:'The story',slides:'The slides',posttext:'The post text',publish:'Publishing'};
 /** A step's name on a button of its own, in the two lines under the cards ("Then", "In Advanced"). */
 const label=step=>step.id==='yes'||step.id==='words'&&/slides/.test(step.name||'')?step.name:LABEL[step.id]||step.name;
 /** A step's name as a heading. A form's name is written as the app writes it everywhere else: the Article. */
 const title=step=>String(step.name||'').replace(/\bin the article$/,'in the Article');
 /** What an opened step says of itself, in one sentence under its name. '' where the step's own tool says it.
     `o.place`: the photographs can be chosen on this page. */
 function about(step,form,o={}){
  switch(step.id){
   case 'photos':return !o.place?'':form?.kind==='article'?'Choose the photographs that go in the Article. You place them among the words next.':'Choose the photographs that go in this piece.';
   case 'dish':return 'Say in one sentence what this is really about.';
   case 'yes':return 'Two questions before it goes out: are you comfortable sharing it, and is it accurate?';
   case 'transcript':return step.state==='flag'?'Some words were hard to hear. Listen, and say what was said.':'';
  }
  return '';
 }
 /** The three weights. `o.held`: something else needs him first, so no step is offered as the one. */
 function weigh(steps=[],form=null,o={}){
  if(form?.out)return {now:null,done:steps.filter(s=>s.id!=='have'&&s.state==='done'),later:[],away:[]};
  const now=o.held?null:choose(steps,form,o),rest=steps.filter(s=>s.id!=='have'&&s!==now);
  return {now,done:rest.filter(s=>s.state==='done'),later:rest.filter(s=>s.state!=='done'&&(here(s,form,o)||s.state==='wait'&&['story','slides','posttext'].includes(s.id)&&form?.kind==='instagram')),
   away:rest.filter(s=>s.state!=='done'&&!here(s,form,o)&&!(s.state==='wait'&&['story','slides','posttext'].includes(s.id)&&form?.kind==='instagram'))};
 }
 /** Is it out with words that changed after their check? Nothing is asked of him, but it is not said that everything is done. */
 const behind=(steps=[],form=null)=>!!form?.out&&steps.some(s=>s.id==='check'&&s.state==='flag');
 const api=Object.freeze({behind,here,choose,card,result,phrase,label,title,about,weigh});
 root.ArSubjectSteps=api;
 if(typeof module==='object'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
