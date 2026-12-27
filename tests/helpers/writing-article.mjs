// Seed only the article and optional suggestion a real Write test needs.
export async function writingArticle(base, slug) {
 const id='demo-'+slug;
 const title=slug[0].toUpperCase()+slug.slice(1).replaceAll('-',' ');
 const send=async(route,query={},body,actor='human:adrian')=>{
  const url=new URL(route,base);
  url.search=new URLSearchParams(query).toString();
  const response=await fetch(url,{
   method:body?'POST':'GET',signal:AbortSignal.timeout(30000),
   headers:{'Content-Type':'application/json',Origin:base,'X-AR-Actor':actor,'X-AR-Client':'cli'},
   body:body?JSON.stringify(body):undefined,
  });
  const result=await response.json();
  if(!response.ok)throw new Error(`${route} for ${slug}: ${response.status} ${result.error}`);
  return result;
 };
 const created=await send('/api/study-draft/create-collection',{}, {parentStudyId:id,title,operationId:crypto.randomUUID()});
 const binding=created.binding.id,scope={parentStudyId:id,bindingId:binding};
 const before=await send('/api/study-draft/read',scope);
 const withSuggestion=['ink-on-warm-paper','shade-and-patience','small-paintings-of-doors'].includes(slug);
 const paragraphs=[
  `${title} began with something small that was noticed and then kept.`,
  'It would have been easy to pass by. Looking again showed how much was already there.',
  'The part that surprised most was how little needed to be added. Most of the work was waiting.',
  'Asked about it later, the answer was short and plain, and it said more than a long one would have.',
  'There is a quiet order to it once you see it, each step leaning on the one before.',
  'What remains is simple: a thing made slowly, and a reason to make another.',
 ];
 const operations=paragraphs.slice(0,withSuggestion?2:paragraphs.length).map(raw=>({
  kind:'insert',id:crypto.randomUUID(),beforeId:before.projection.at(-1)?.id??null,raw,
 }));
 await send('/api/study-draft/save',{}, {...scope,expected:before.expected,operations,operationId:crypto.randomUUID()});
 const draft=await send('/api/study-draft/read',scope);
 const group={rootBindingId:binding,parentStudyId:id};
 const outputs=await send('/api/study/outputs',group);
 await send('/api/study/outputs/create',{}, {...group,kind:'article',sourceBindingId:binding,
  expectedNative:draft.expected,expectedOutput:outputs.expectedOutput,operationId:crypto.randomUUID()});
 if(withSuggestion){
  const first=operations[0].id;
  const prep=await send('/api/study-ai/prepare',scope,{sourceIds:['author-page:'+binding],
   purpose:'scoped-revision',instruction:'Make the first paragraph clearer.',targetParagraphIds:[first]},'agent:codex');
  await send('/api/study-ai/propose',{...scope,requestId:prep.id},{requestId:prep.id,
   replacements:[{id:first,words:'It began with something small, noticed and then kept: '+title.toLowerCase()+'.'}]},'agent:codex');
 }
 const standing=await send('/api/subject/standing',{parentStudyId:id});
 const piece=standing.forms.find(form=>form.kind==='article');
 if(!piece)throw new Error(`Synthetic article missing for ${slug}`);
 return {id,binding,piece:piece.id,title};
}
