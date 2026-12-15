import {provenance,currentActor,AGENT_ACTORS} from './actor.mjs';
import {revalidateNativeSourcedProposal} from './native-sourced-proposal.mjs';
import {acceptedGuidanceBody} from '../public/lib/guidance-body.js';
import {conceptContextProjection,CONCEPT_CONTEXT_ROLE} from './concept-markdown.mjs';
import fs from 'node:fs';import path from 'node:path';import {randomUUID} from 'node:crypto';
import {atomicWrite,digest,ensurePrivateDirectory,readJson,regular,resolveInside} from './files.mjs';
import {capture,apply,inlineMap} from './draft-correspondence.mjs';
import {proposalEditable,openingProposalTarget,continuationProposalTarget,articleDraftProposalTarget,scopedRevisionProposalTargets} from './native-proposal-capability.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status});};
const stable=v=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.entries(x).sort(([a],[b])=>a.localeCompare(b))):x);
const same=(a,b)=>stable(a)===stable(b);
const fields=(v,allowed)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))fail('Unsupported argument fields.',400);};
const identifier=v=>{if(!uuid.test(v||''))fail('Explicit UUID required.',400);return v;};
// Within a read phase, keep the same error priority and drain all started reads
// before the serial bridge can admit a subsequent operation.
async function readInParallel(reads){
 return (await Promise.allSettled(reads)).map(result=>{
  if(result.status==='rejected')throw result.reason;
  return result.value;
 });
}
function changes(baseline,replacements){
 if(!Array.isArray(replacements)||!replacements.length||replacements.length>30)fail('Choose 1–30 supported paragraph replacements.',400);
 const used=new Set(),ops=[],out=[];
 for(const change of replacements){fields(change,['id','words']);const row=baseline.projection.find(p=>p.id===change.id);if(used.has(change.id))fail('Duplicate paragraph replacement.',400);used.add(change.id);
  if(!proposalEditable(row))fail('Only supported plain paragraphs can change; protected formatting is retained.');
  const words=change.words;if(typeof words!=='string'||!words.trim()||words.length>12000||!words.isWellFormed()||/[\r\n\x00-\x1f\[\]*_`<>=]/.test(words)||words.includes('%%'))fail('Use supported plain paragraph wording without Markdown syntax.',400);
  let from=0;while(from<row.words.length&&from<words.length&&row.words[from]===words[from])from++;let to=row.words.length,end=words.length;while(to>from&&end>from&&row.words[to-1]===words[end-1]){to--;end--;}
  if(row.words!==words)ops.push({kind:'text',id:row.id,from,to,insert:words.slice(from,end),seenBlockHash:row.blockHash});out.push({id:row.id,words,before:row.words});
 }
 if(!ops.length)fail('Proposal contains no wording change.',400);
 const model=capturedModel(baseline);
 const candidateRaw=apply(model,baseline.raw,ops).raw;
 return {operations:ops,replacements:out,candidateRaw};
}
function openingChanges(baseline,requestId,options){
 if(!Array.isArray(options)||options.length<2||options.length>3)fail('Stage two or three short opening options.',400);
 const target=openingProposalTarget(baseline),ids=new Set(),wordsSet=new Set(),blockId='opening:'+requestId;
 const candidates=options.map(option=>{fields(option,['id','words']);identifier(option.id);if(ids.has(option.id)||wordsSet.has(option.words))fail('Opening options need distinct identities and words.',400);ids.add(option.id);wordsSet.add(option.words);
  const words=option.words;if(typeof words!=='string'||!words.trim()||words.length>4000||!words.isWellFormed()||/[\r\n\x00-\x1f\[\]*_`<>=]/.test(words)||words.includes('%%'))fail('Use one short ordinary paragraph per opening option.',400);
  const mapped=inlineMap(words);if(!mapped.safe||mapped.blockKind!=='paragraph'||mapped.words!==words||mapped.notes||mapped.reworks.length)fail('Opening options must be exact ordinary prose paragraphs without structural markup.',400);
  let payload;if(target.kind==='replace')payload=changes(baseline,[{id:target.id,words}]);else{const model=capturedModel(baseline);if(model.blocks.some(b=>b.id===blockId))fail('Opening block identity is already used.');const operations=[{kind:'insert',id:blockId,beforeId:target.beforeId,raw:words}],candidateRaw=apply(model,baseline.raw,operations).raw;payload={operations,replacements:[{id:blockId,words,before:'',openingInsertion:true}],candidateRaw};}
  return {id:option.id,words,...payload};});
 return {kind:'opening-options',target,options:candidates,replacements:candidates.flatMap(c=>c.replacements)};
}
function continuationChanges(baseline,requestId,continuation,paragraphs,openingModel){
 if(!Array.isArray(paragraphs)||!paragraphs.length||paragraphs.length>30||paragraphs.reduce((n,p)=>n+(typeof p==='string'?p.length:64001),0)>64000)fail('Stage 1–30 ordinary continuation paragraphs under 64,000 characters.',400);
 const target=continuationProposalTarget(baseline,continuation.opening,openingModel),operations=[],replacements=[];
 for(const [index,words]of paragraphs.entries()){if(typeof words!=='string'||!words.trim()||words.length>4000||!words.isWellFormed()||/[\r\n\x00-\x1f\[\]*_`<>=]/.test(words)||words.includes('%%'))fail('Use one short ordinary paragraph for each continuation entry.',400);const mapped=inlineMap(words);if(!mapped.safe||mapped.blockKind!=='paragraph'||mapped.words!==words||mapped.notes||mapped.reworks.length)fail('Continuation entries must be exact ordinary prose paragraphs without structural markup.',400);const id='continuation:'+requestId+':'+index;if(baseline.projection.some(r=>r.id===id))fail('Continuation block identity is already used.');operations.push({kind:'insert',id,beforeId:target.beforeId,raw:words});replacements.push({id,words,before:'',continuationInsertion:true});}
 const model=structuredClone(openingModel);model.blocks.forEach((b,i)=>{if(b.raw!==baseline.projection[i].raw)fail('Continuation baseline changed.');b.id=baseline.projection[i].id;});
 return {kind:'article-continuation',target,operations,replacements,candidateRaw:apply(model,baseline.raw,operations).raw};
}
function capturedModel(baseline){
 const model=capture(baseline.raw,'native-proposal-baseline');
 // A fresh parse may add a zero-byte terminal row after the native writer’s
 // trailing separator. It owns no bytes or words; retain the saved topology.
 while(model.blocks.length>baseline.projection.length&&model.blocks.at(-1).raw===''&&model.blocks.at(-1).separator==='')model.blocks.pop();
 if(model.blocks.length!==baseline.projection.length)fail('Baseline topology changed.');
 model.blocks.forEach((block,index)=>{const row=baseline.projection[index];
  // A saved paragraph can own a newline that a fresh donor parse assigns
  // to its trailing separator. Move only those exact newline bytes back; keep
  // the saved paragraph boundary, hash and every rendered byte unchanged.
  if(block.raw!==row.raw&&typeof row.raw==='string'&&row.raw.startsWith(block.raw)){const suffix=row.raw.slice(block.raw.length);if(/^(?:\r?\n)+$/.test(suffix)&&block.separator.startsWith(suffix)){block.raw=row.raw;block.separator=block.separator.slice(suffix.length);}}
  if(block.raw!==row.raw||digest(block.raw)!==row.blockHash)fail('Baseline paragraph mapping changed.');block.id=row.id;
 });
 if(model.prefix+model.blocks.map(block=>block.raw+block.separator).join('')!==baseline.raw)fail('Baseline bytes changed.');
 return model;
}
const editorialPurpose=purpose=>['article-draft','scoped-revision'].includes(purpose);
function editorialIntent(baseline,purpose,instruction,targetParagraphIds){
 if(typeof instruction!=='string'||!instruction.trim()||instruction.length>2000||!instruction.isWellFormed()||/[\x00-\x1f\x7f]/.test(instruction))fail('Say what this writing should do in a short instruction.',400);
 return {schema:'ar-create.native-editorial-intent.v1',purpose,instruction,...(purpose==='article-draft'?{target:articleDraftProposalTarget(baseline)}:{targets:scopedRevisionProposalTargets(baseline,targetParagraphIds)})};
}
function articleDraftChanges(baseline,requestId,paragraphs,retainedIds){
 const target=articleDraftProposalTarget(baseline);
 if(!Array.isArray(paragraphs)||!paragraphs.length||paragraphs.length>30||paragraphs.reduce((n,p)=>n+(typeof p==='string'?p.length:64001),0)>64000)fail('Stage 1–30 ordinary article paragraphs under 64,000 characters.',400);
 const model=capturedModel(baseline),operations=[],replacements=[];
 for(const [index,words]of paragraphs.entries()){
  if(!READ_THROUGH_WORDS(words)||words.length>4000)fail('Use one short ordinary paragraph for each article entry.',400);
  const mapped=inlineMap(words);if(!mapped.safe||mapped.blockKind!=='paragraph'||mapped.words!==words||mapped.notes||mapped.reworks.length)fail('Article entries must be ordinary paragraphs without structural markup.',400);
  const id=retainedIds?.[index]??'article:'+requestId+':'+index;if(baseline.projection.some(row=>row.id===id))fail('Article block identity is already used.');
  operations.push({kind:'insert',id,beforeId:target.beforeId,raw:words});replacements.push({id,words,before:'',articleDraftInsertion:true});
 }
 return {kind:'article-draft',target,operations,replacements,candidateRaw:apply(model,baseline.raw,operations).raw};
}
function scopedRevisionChanges(baseline,replacements){
 const targets=scopedRevisionProposalTargets(baseline,baseline.request.targetParagraphIds),ids=targets.map(row=>row.id);
 if(!Array.isArray(replacements)||replacements.length!==ids.length||new Set(replacements.map(row=>row?.id)).size!==ids.length||replacements.some(row=>!ids.includes(row?.id)))fail('Revise exactly the captured target paragraphs; the proposal cannot widen or omit its scope.');
 for(const replacement of replacements){
  if(typeof replacement.words!=='string')fail('Use ordinary paragraphs for scoped revision.',400);
  const mapped=inlineMap(replacement.words);if(!mapped.safe||mapped.blockKind!=='paragraph'||mapped.words!==replacement.words||mapped.notes||mapped.reworks.length)fail('Scoped revision must retain ordinary paragraph structure.',400);
 }
 return {kind:'scoped-revision',targets,...changes(baseline,ids.map(id=>replacements.find(row=>row.id===id)))};
}
function sourcedChanges(baseline,requestId,sourcedParagraph,sourcedEvidence){
 revalidateNativeSourcedProposal({payload:{sourcedParagraph,sourcedEvidence},context:baseline});
 const model=capturedModel(baseline);
 const id='sourced:'+requestId,operations=sourcedParagraph===null?[]:[{kind:'insert',id,beforeId:null,raw:sourcedParagraph}];
 return {kind:'sourced-paragraph',sourcedParagraph,sourcedEvidence:structuredClone(sourcedEvidence),operations,replacements:sourcedParagraph===null?[]:[{id,words:sourcedParagraph,before:'',sourcedInsertion:true}],candidateRaw:operations.length?apply(model,baseline.raw,operations).raw:baseline.raw};
}
/** Adrian's rewrite of a sourced paragraph lands where the proposal would have; the sourced claims remain the record of what was proposed. */
function sourcedEditChanges(baseline,requestId,words){
 const mapped=inlineMap(words);if(!mapped.safe||mapped.blockKind!=='paragraph'||mapped.words!==words||mapped.notes||mapped.reworks.length)fail('Keep your rewrite to one ordinary paragraph without structural markup.',400);
 const model=capturedModel(baseline),id='sourced:'+requestId,operations=[{kind:'insert',id,beforeId:null,raw:words}];
 return {kind:'sourced-paragraph',operations,replacements:[{id,words,before:'',sourcedInsertion:true}],candidateRaw:apply(model,baseline.raw,operations).raw};
}
const READ_THROUGH_WORDS=w=>typeof w==='string'&&w.trim()&&w.length<=12000&&w.isWellFormed()&&!/[\r\n\x00-\x1f\[\]*_`<>=]/.test(w)&&!w.includes('%%');
/**
 * Adrian's read-through (3 November 2026). He reads the whole draft, rewrites or marks what is not him,
 * and finishes. Paragraphs he left alone count as read; marked ones stay out of the writing.
 */
function readThroughSelection(proposed,args){
 const edits=args.edits??[],marks=args.marks??[],ids=new Set(proposed.map(p=>p.id));
 if(!Array.isArray(edits)||!Array.isArray(marks)||edits.length>30||marks.length>30)fail('Send up to 30 rewrites and 30 marks.',400);
 const editBy=new Map(),markBy=new Map();
 for(const edit of edits){fields(edit,['id','words']);if(!ids.has(edit.id)||editBy.has(edit.id))fail('Each rewrite names one paragraph of this draft, once.',400);if(!READ_THROUGH_WORDS(edit.words))fail('Use ordinary paragraph wording without Markdown syntax.',400);editBy.set(edit.id,edit.words);}
 for(const mark of marks){fields(mark,['id','note']);if(!ids.has(mark.id)||markBy.has(mark.id))fail('Each mark names one paragraph of this draft, once.',400);if(editBy.has(mark.id))fail('A paragraph is either rewritten or marked as not you, not both.',400);if(mark.note!==undefined&&mark.note!==null&&(typeof mark.note!=='string'||mark.note.length>2000||!mark.note.isWellFormed()))fail('Keep a note under 2,000 characters.',400);markBy.set(mark.id,typeof mark.note==='string'&&mark.note.trim()?mark.note.trim():null);}
 const changed=p=>editBy.has(p.id)&&editBy.get(p.id)!==p.words;
 return {kept:proposed.filter(p=>!markBy.has(p.id)).map(p=>({...p,words:editBy.has(p.id)?editBy.get(p.id):p.words,edited:changed(p)})),
  readThrough:{schema:'ar-create.read-through.v1',role:'human-read-through-of-ai-draft',
   read:proposed.filter(p=>!markBy.has(p.id)&&!changed(p)).map(p=>p.id),
   edited:proposed.filter(changed).map(p=>({id:p.id,before:p.words,after:editBy.get(p.id)})),
   marked:proposed.filter(p=>markBy.has(p.id)).map(p=>({id:p.id,words:p.words,note:markBy.get(p.id)}))}};
}
export function createStudyBridge({dataDir,drafts,binding,humanDirection,editorialPlan,projectMaterial,learning,guidance,assistanceDirection,validateStandInTarget}){
 identifier(binding?.bindingId);if(typeof binding.parentStudyId!=='string'||!binding.parentStudyId)fail('Explicit parent study required.',400);binding=structuredClone(binding);
 if(humanDirection!==undefined&&typeof humanDirection?.context!=='function')fail('Supply the existing authoritative human direction service.',400);
 if(editorialPlan!==undefined&&typeof editorialPlan?.context!=='function')fail('Supply the existing authoritative editorial plan adapter.',400);
 if(projectMaterial!==undefined&&typeof projectMaterial?.context!=='function')fail('Supply the existing authoritative project material adapter.',400);
 if(learning!==undefined&&(typeof learning?.context!=='function'||typeof learning?.catalog!=='function'))fail('Supply the existing authoritative saved learning adapter.',400);
 if(guidance!==undefined&&typeof guidance?.get!=='function')fail('Supply the maintained shared guidance owner.',400);
 const root=ensurePrivateDirectory(dataDir,'study-mcp-requests'),humanRoot=ensurePrivateDirectory(dataDir,'study-mcp-human-saves');let pending=Promise.resolve();
 const serial=fn=>{const op=pending.then(fn);pending=op.catch(()=>{});return op;};
 const location=id=>path.join(root,identifier(id));const current=()=>drafts.read(binding);
 async function sharedGuidance(){
  if(!guidance)return undefined;
  const sheet=await guidance.get(),layers={};
  for(const key of ['voice','positions','recipe']){if(typeof sheet[key]!=='string'||typeof sheet.refs?.[key]?.hash!=='string')fail('Shared guidance is unavailable; reopen it before preparing.');const body=acceptedGuidanceBody(sheet[key]);layers[key]={body,hash:digest(body),revision:sheet.revision,fileHash:sheet.refs[key].hash,ref:{id:sheet.refs[key].id,scope:'shared'}};}
  return {role:'accepted-shared-writing-guidance-not-evidence-or-approved-prose',layers};
 }
 async function guidanceFreshness(r){
  const captured=r.baseline.guidance,current=await sharedGuidance();
  if(captured===undefined&&current===undefined)return;
  if(!captured||!current||captured.role!==current.role||['voice','positions','recipe'].some(key=>captured.layers?.[key]?.hash!==current.layers[key].hash||digest(captured.layers[key].body)!==captured.layers[key].hash))fail('Shared writing guidance changed or is unavailable. Prepare a current request; preserve proposed and accepted words.');
 }
 async function direction(){
  if(!humanDirection)return undefined;
  // Resolve the fixed owned part, without selecting it or guessing from the active piece.
  const key='owned-draft:'+binding.bindingId,file=resolveInside(dataDir,'study-project-bindings/'+digest(key)+'.json',{missing:true});let owned=readJson(file,null),subjectOnly=false;
  if(!owned){const value=await current(),b=value.binding;if(b?.id!==binding.bindingId||b.parentStudyId!==binding.parentStudyId||b.authority!=='owned-working-copy'||b.status!=='ready'||value.readiness?.ready!==true||b.kind!=='output-fork'||!uuid.test(b.sourceBindingId||'')||b.derivedFrom?.bindingId!==b.sourceBindingId||!uuid.test(b.canonicalOutputId||'')||b.outputId!==b.canonicalOutputId)fail('Ready exact owned part binding required for human direction context.');const parent=await humanDirection.read({parentStudyId:binding.parentStudyId,scope:'project'}),scope=parent.scope;if(!scope||scope.kind!=='project'||scope.parentStudyId!==binding.parentStudyId||scope.projectId!==scope.parentProjectId||scope.documentId!==scope.parentDocumentId)fail('Exact parent subject Direction is unavailable for this child.');owned={schema:'ar-create.study-binding.v1',status:'ready',projectKey:key,projectId:scope.projectId,documentId:scope.documentId};subjectOnly=true;}
  if(!owned||owned.schema!=='ar-create.study-binding.v1'||owned.status!=='ready'||owned.projectKey!==key||!uuid.test(owned.projectId||'')||!uuid.test(owned.documentId||''))fail('Ready exact owned part binding required for human direction context.');
  const captured=await humanDirection.context(owned.projectId,{documentId:owned.documentId});
  if(captured?.schema!=='ar-create.study-human-direction-context.v1'||!['human-authored-editorial-direction-not-evidence-or-source-quotation',CONCEPT_CONTEXT_ROLE].includes(captured.role)||captured.projectId!==owned.projectId||captured.documentId!==owned.documentId||captured.outputId!==null||!Array.isArray(captured.records))fail('Human direction context belongs to another owned part.');
  for(const item of captured.records){const scope=item.scope;if(subjectOnly&&scope?.kind!=='project')fail('An independent child cannot adopt another part’s Direction.');const mixed=item.role===CONCEPT_CONTEXT_ROLE;if(!mixed&&conceptContextProjection(item.body))fail('Mixed concept material cannot be promoted to human editorial direction.');const projection=mixed&&typeof item.sourceSnapshot?.body==='string'?conceptContextProjection(item.sourceSnapshot.body):null;if(mixed&&(!projection||Object.keys(projection).some(key=>!same(item[key],projection[key]))))fail('Mixed concept attribution changed.');if(!['human-authored-editorial-direction-not-evidence-or-source-quotation',CONCEPT_CONTEXT_ROLE].includes(item.role)||scope?.parentStudyId!==binding.parentStudyId||!['project','part'].includes(scope.kind)||typeof item.body!=='string'||digest(mixed?item.sourceSnapshot.body:item.body)!==item.hash||!Number.isSafeInteger(item.revision)||item.revision<1||typeof item.updatedAt!=='string'||scope.kind==='part'&&(scope.bindingId!==binding.bindingId||scope.projectId!==owned.projectId||scope.documentId!==owned.documentId)||scope.kind==='project'&&(scope.projectId!==scope.parentProjectId||scope.documentId!==scope.parentDocumentId))fail('Scoped human direction capture identity, revision or exact wording changed.');}
  if(captured.role!==(captured.records.some(item=>item.role===CONCEPT_CONTEXT_ROLE)?CONCEPT_CONTEXT_ROLE:'human-authored-editorial-direction-not-evidence-or-source-quotation'))fail('Direction context attribution changed.');
  if(captured.hash!==digest(JSON.stringify(captured.records)))fail('Human direction authority capture hash changed.');
  return structuredClone(captured);
 }
 async function resolvedDirection(){return assistanceDirection?assistanceDirection.captureForBinding(binding):undefined;}
 async function resolvedDirectionFreshness(r){const before=r.baseline.assistanceDirection,now=await resolvedDirection();if(before===undefined&&now===undefined)return;if(!before||!now||before.fingerprint!==now.fingerprint)fail('Captured inherited Direction or override context changed; prepare a current request.');}
 async function directionFreshness(r){
  const captured=r.baseline.humanDirection;
  if(!humanDirection){if(captured!==undefined)fail('This request requires its authoritative human direction service before acceptance.');return;}
  const latest=await direction();
  // Old requests are usable only while they omit no human decision.
  if(captured===undefined&&!latest.records.length)return;
  if(captured===undefined||!same(captured,latest))fail('Applicable human direction changed: stale request; preserve candidate and human words.');
 }
 async function plan(acceptedOpening){
  if(!editorialPlan)return undefined;
  const captured=await editorialPlan.context(binding,acceptedOpening?{acceptedOpening}:undefined),{hash,...payload}=captured||{};
  if(payload.schema!=='ar-create.study-editorial-plan-context.v1'||payload.role!=='saved-editorial-plan-not-evidence-source-quotation-or-approved-prose'||!same(payload.binding,binding)||!Array.isArray(payload.records)||!Array.isArray(payload.selections)||hash!==digest(stable(payload)))fail('Editorial plan authority identity or hash changed.');
  return structuredClone(captured);
 }
 async function planFreshness(r,acceptedOpening=false,moved=false){
  if(!editorialPlan){if(r.baseline.editorialPlan!==undefined)fail('This request requires its authoritative editorial plan adapter before acceptance.');return;}
  // The proven opening write changes native expected metadata; every plan/source/choice field must still match.
  const latest=await plan(acceptedOpening);let captured=r.baseline.editorialPlan;if((acceptedOpening||moved)&&captured&&latest){const {expected:oldExpected,hash:oldHash,...oldPlan}=captured,{expected:newExpected,hash:newHash,...newPlan}=latest;if(same(oldPlan,newPlan)&&same(oldExpected,r.record.expected))captured=latest;}if(!same(captured,latest))fail('Applicable saved research choices or plan/brief changed: stale request; preserve candidate and human words.');
 }
 async function material(sourceIds){
  if(!projectMaterial)return undefined;
  const captured=await projectMaterial.context(binding,sourceIds===undefined?{}:{sourceIds}),{hash,...payload}=captured||{};
  if(payload.schema!=='ar-create.study-project-material-context.v1'||payload.role!=='attached-parent-material-not-verified-evidence-or-approved-prose'||!same(payload.binding,binding)||!Array.isArray(payload.records)||hash!==digest(stable(payload)))fail('Parent material authority identity or hash changed.');
  return structuredClone(captured);
 }
 async function materialFreshness(r){
  const captured=r.baseline.projectMaterial;if(captured===undefined)return;
  if(!projectMaterial)fail('This request requires its authoritative project material adapter before acceptance.');
  if(!same(captured,await material(captured.records.map(r=>r.id))))fail('Selected parent material revision or exact review changed: stale request; preserve candidate and source words.');
 }
 async function learningContext(answerIds){
  if(!answerIds?.length)return undefined;if(!learning)fail('Saved learning is unavailable for this request.');
  const captured=await learning.context(binding,{answerIds}),{hash,...value}=captured||{};
  if(value.schema!=='ar-create.study-learning-context.v1'||value.role!=='ai-learning-not-established-fact'||!same(value.binding,binding)||!uuid.test(value.parent?.projectId||'')||!uuid.test(value.parent?.documentId||'')||!uuid.test(value.part?.projectId||'')||!uuid.test(value.part?.documentId||'')||value.parent.projectId===value.part.projectId||!same(value.answerIds,answerIds)||!Array.isArray(value.units)||value.units.length!==answerIds.length||value.units.some((unit,i)=>unit.id!==answerIds[i]||unit.kind!=='research-answer'||unit.role!=='ai-learning-not-established-fact'||unit.reviewState!=='unreviewed'||typeof unit.body!=='string'||unit.hash!==digest(JSON.stringify(unit.data)))||hash!==digest(stable(value)))fail('Saved learning capture identity, role or hash changed.');return structuredClone(captured);
 }
 async function learningFreshness(r){const captured=r.baseline.learning;if(captured===undefined)return;if(!learning)fail('This request requires its saved learning owner before use.');if(!same(captured,await learningContext(r.record.answerIds)))fail('Selected saved learning changed: stale request; preserve candidate and source words.');}
 async function learningCatalog(){
  if(!learning)return {};
  try{const value=await learning.catalog(binding);if(value?.schema!=='ar-create.study-learning-catalog.v1'||!same(value.binding,binding)||!uuid.test(value.parent?.projectId||'')||!uuid.test(value.parent?.documentId||'')||!Array.isArray(value.records)||new Set(value.records.map(r=>r.id)).size!==value.records.length||value.records.some(r=>!uuid.test(r.id||'')||typeof r.question!=='string'||typeof r.eligible!=='boolean'||r.eligible&&r.reason!==null||!r.eligible&&typeof r.reason!=='string'||Object.keys(r).some(k=>!['id','question','answerHash','keptAt','status','createdAt','eligible','reason'].includes(k))))fail('Saved learning catalog returned another or incomplete parent scope.');return {answerCatalog:structuredClone(value.records),learningParent:structuredClone(value.parent)};}
  catch(error){return {answerCatalog:[],learningParent:null,learningError:error.message};}
 }
 function contractsSnapshot(){
  const events=[];
  for(const name of fs.readdirSync(humanRoot).filter(name=>uuid.test(name.slice(0,-5))&&name.endsWith('.json'))){const value=readJson(path.join(humanRoot,name),null);if(!['ar-create.study-mcp-human-contract.v1','ar-create.study-mcp-standin-contract.v1'].includes(value?.schema)||!same(value.binding,binding))continue;const standIn=value.schema==='ar-create.study-mcp-standin-contract.v1';if(value.operationId!==name.slice(0,-5)||!Number.isSafeInteger(value.revision)||value.revision<1||(standIn?value.role!=='explicit-agent-stand-in-intent-not-evidence-or-manuscript'||value.decisionRole!=='stand-in'||!AGENT_ACTORS.includes(value.actor)||Object.hasOwn(value.input||{},'humanDecision'):value.input?.humanDecision!==true)||digest(stable(value.input))!==value.inputHash||!['protect','release-protection','override-rejection','restore-rejection','set-piece-guidance','clear-piece-guidance'].includes(value.input.kind))fail('Saved human proposal contract changed; preserve decision records.');events.push(value);}
  events.sort((a,b)=>a.revision-b.revision);if(events.some((event,index)=>event.revision!==index+1))fail('Human proposal contract revision chain changed; preserve history.');
  const protections=events.filter(e=>e.input.kind==='protect').map(e=>({id:e.operationId,role:e.schema==='ar-create.study-mcp-standin-contract.v1'?'stand-in-selected-exact-native-wording':'human-selected-exact-native-wording',author:e.schema==='ar-create.study-mcp-standin-contract.v1'?'agent':'human',...(e.actor?{actor:e.actor}:{}),...(e.decisionRole?{decisionRole:e.decisionRole}:{}),selectedFrom:'saved-native-DEV',binding,paragraphId:e.input.paragraphId,text:e.input.text,from:e.input.from,to:e.input.to,selectionBlockHash:e.input.seenBlockHash,selectedExpected:e.input.expected,reason:e.input.reason||null,createdAt:e.createdAt,active:!events.some(release=>release.input.kind==='release-protection'&&release.input.protectionId===e.operationId)}));
  const rejections=[];
  for(const id of fs.readdirSync(root).filter(id=>uuid.test(id))){const record=readJson(path.join(root,id,'request.json'),null);if(!same(record?.binding,binding))continue;const r=load(id),human=r.decision?.humanRejection;if(!human)continue;if(r.decision.status!=='rejected'||human.humanDecision!==true||human.role!=='human-rejection-of-ai-proposal-not-approved-prose'||human.reasonHash!==digest(human.reason||'')||!same(human.binding,binding)||typeof human.reason!=='string'||!human.reason.trim()||!same(human.replacements,r.proposal.payload.replacements)||human.replacementsHash!==digest(stable(human.replacements)))fail('Saved human rejection reason or exact rejected wording changed.');const overrides=events.filter(e=>['override-rejection','restore-rejection'].includes(e.input.kind)&&e.input.rejectedRequestId===id),latest=overrides.at(-1);rejections.push({requestId:id,role:human.role,reasonRole:'human-authored-rejection-reason',replacementsRole:'rejected-ai-proposal-wording-not-approved-prose',binding,proposalHash:r.proposal.hash,reason:human.reason,replacements:human.replacements,rejectedAt:r.decision.createdAt,retryAllowed:latest?.input.kind==='override-rejection',...(latest?{overrideOperationId:latest.operationId,overrideReason:latest.input.reason}:{})});}
  rejections.sort((a,b)=>a.rejectedAt.localeCompare(b.rejectedAt)||a.requestId.localeCompare(b.requestId));
  const pieceGuidance=[];for(const key of ['voice','recipe','direction']){const latest=events.filter(e=>['set-piece-guidance','clear-piece-guidance'].includes(e.input.kind)&&e.input.key===key).at(-1);if(latest?.input.kind==='set-piece-guidance')pieceGuidance.push({key,body:latest.input.body,hash:digest(latest.input.body),role:'instruction-not-facts',binding,operationId:latest.operationId,actor:latest.actor||'unknown(pre-provenance)',...(latest.decisionRole?{decisionRole:latest.decisionRole}:{}),createdAt:latest.createdAt});}
  const snapshot={schema:'ar-create.study-mcp-proposal-contracts.v1',role:events.some(e=>e.schema==='ar-create.study-mcp-standin-contract.v1')?'explicit-scoped-proposal-intent-not-evidence-or-manuscript':'explicit-human-proposal-intent-not-evidence-or-manuscript',binding,protections,rejections,events,...(events.some(e=>['set-piece-guidance','clear-piece-guidance'].includes(e.input.kind))?{pieceGuidance}:{})};return {...snapshot,hash:digest(stable(snapshot))};
 }
 function captureContracts(){const snapshot=contractsSnapshot();return snapshot.events.length||snapshot.rejections.length?snapshot:undefined;}
 function contractFreshness(r){const now=captureContracts();if(r.baseline.humanContracts===undefined&&now===undefined)return;if(!same(r.baseline.humanContracts,now))fail('Human proposal contracts changed: stale request; preserve candidate and direct human words.');}
 function enforceContracts(baseline,payload){
  const snapshot=contractsSnapshot(),changed=payload.replacements.filter(row=>row.words!==row.before);
  for(const protection of snapshot.protections.filter(p=>p.active)){const proposed=changed.filter(row=>row.id===protection.paragraphId);if(!proposed.length)continue;const row=baseline.projection.find(row=>row.id===protection.paragraphId);if(!row||row.words.indexOf(protection.text)<0||row.words.indexOf(protection.text)!==row.words.lastIndexOf(protection.text))fail('Protected wording is missing or protection has diverged after a human edit; explicitly release or reselect protection.');if(proposed.some(change=>change.words.indexOf(protection.text)<0||change.words.indexOf(protection.text)!==change.words.lastIndexOf(protection.text)))fail('Proposal changes or drops protected exact wording; release protection explicitly first.');}
  for(const rejection of snapshot.rejections.filter(r=>!r.retryAllowed))for(const rejected of rejection.replacements)if(changed.some(row=>(row.id===rejected.id||row.openingInsertion&&rejected.openingInsertion||row.continuationInsertion&&rejected.continuationInsertion||(row.articleDraftInsertion||rejected.articleDraftInsertion))&&row.words===rejected.words))fail('Exact rejected wording cannot be proposed again without an explicit human override: '+rejection.requestId);
 }
 async function proposalContract(args,standIn=false){
  const kinds=['protect','release-protection','override-rejection','restore-rejection','set-piece-guidance','clear-piece-guidance'];
  fields(args,['kind','operationId',...(standIn?[]:['humanDecision']),'expectedContractHash','expected','paragraphId','seenBlockHash','from','to','text','protectionId','rejectedRequestId','reason','key','body']);identifier(args.operationId);
  if(standIn){if(!AGENT_ACTORS.includes(currentActor()?.actor)||typeof validateStandInTarget!=='function')fail('Stand-in contracts require a registered test copy and agent actor.',403);await validateStandInTarget(binding);}else if(args.humanDecision!==true)fail('An explicit human decision is required for a proposal contract.',403);
  if(!kinds.includes(args.kind))fail('Choose a supported proposal contract.',400);
  const allowedByKind={protect:['expected','paragraphId','seenBlockHash','from','to','text'],'release-protection':['protectionId'],'override-rejection':['rejectedRequestId'],'restore-rejection':['rejectedRequestId'],'set-piece-guidance':['key','body'],'clear-piece-guidance':['key']};fields(args,['kind','operationId',...(standIn?[]:['humanDecision']),'expectedContractHash','reason',...allowedByKind[args.kind]]);
  if(args.reason!==undefined&&(typeof args.reason!=='string'||!args.reason.trim()||args.reason.length>4000||!args.reason.isWellFormed()))fail('Keep an explicit reason under 4000 characters.',400);
  const schema=standIn?'ar-create.study-mcp-standin-contract.v1':'ar-create.study-mcp-human-contract.v1',file=path.join(humanRoot,args.operationId+'.json'),prior=readJson(file,null);if(prior){if(prior.schema!==schema||!same(prior.binding,binding)||!same(prior.input,args)||standIn&&prior.actor!==currentActor().actor)fail('Operation already has a different proposal contract payload.');return contractsSnapshot();}
  const now=await current(),before=contractsSnapshot();if(args.expectedContractHash!==before.hash)fail('Proposal contracts changed: stale decision; refresh before applying it.');
  if(args.kind==='protect'){
   if(!same(args.expected,now.expected))fail('Native draft changed: stale protection selection.');const row=now.projection?.find(row=>row.id===args.paragraphId);
   if(!proposalEditable(row)||row.blockHash!==args.seenBlockHash)fail('Protection requires the exact current supported native paragraph/hash.');
   if(typeof args.text!=='string'||!args.text||!args.text.isWellFormed()||!Number.isInteger(args.from)||!Number.isInteger(args.to)||args.from<0||args.to<=args.from||args.to>row.words.length||row.words.slice(args.from,args.to)!==args.text||row.words.indexOf(args.text)!==args.from||row.words.lastIndexOf(args.text)!==args.from)fail('Select unambiguous exact native wording; guessed or repeated phrase selections are refused.',400);
  }else if(['set-piece-guidance','clear-piece-guidance'].includes(args.kind)){
   if(!['voice','recipe','direction'].includes(args.key))fail('Choose voice, recipe or direction for this exact piece.',400);
   if(args.kind==='set-piece-guidance'&&(typeof args.body!=='string'||!args.body.trim()||args.body.length>8000||!args.body.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(args.body)))fail('Keep exact piece guidance under 8000 readable characters.',400);
   if(args.kind==='clear-piece-guidance'&&(!args.reason||!before.pieceGuidance?.some(row=>row.key===args.key)))fail('Clear one active piece instruction with an explicit reason.',400);
  }else{
   if(!args.reason)fail('Record the reason for releasing or reversing this contract.',400);
   if(args.kind==='release-protection'){identifier(args.protectionId);if(!before.protections.some(p=>p.id===args.protectionId&&p.active))fail('Only an active protection of this exact part can be released.');}
   else{identifier(args.rejectedRequestId);if(!before.rejections.some(r=>r.requestId===args.rejectedRequestId))fail('Only an explicit human rejection of this exact part can be overridden or restored.');}
  }
  if(standIn){await validateStandInTarget(binding);if(contractsSnapshot().hash!==before.hash||!same((await current()).expected,now.expected))fail('Stand-in target or contract changed before saving.');}
  const event={schema,role:standIn?'explicit-agent-stand-in-intent-not-evidence-or-manuscript':'explicit-human-proposal-intent-not-evidence-or-manuscript',actor:currentActor()?.actor||'unknown(in-process)',...(standIn?{decisionRole:'stand-in'}:{}),binding,operationId:args.operationId,revision:before.events.length+1,input:structuredClone(args),inputHash:digest(stable(args)),createdAt:new Date().toISOString()};write(file,event,true);return contractsSnapshot();
 }
 async function humanContract(args){return proposalContract(args);}
 function write(file,value,exclusive=false){atomicWrite(file,JSON.stringify(value,null,2)+'\n',{exclusive});}
 function openingChoice(openingRequestId,selectedOptionId){
  identifier(openingRequestId);identifier(selectedOptionId);if(readJson(path.join(location(openingRequestId),'request.json'),null)?.purpose!=='opening-options')fail('Continue only an existing opening-options request.');const r=load(openingRequestId),chosen=r.proposal?.payload.options?.find(o=>o.id===selectedOptionId),decision=r.decision;
  if(r.record.purpose!=='opening-options'||r.proposal?.payload.kind!=='opening-options'||decision?.status!=='accepted'||decision.selectedOptionId!==selectedOptionId||!chosen)fail('Continue only this exact recorded human-chosen opening.');
  if(decision.candidateHash!==digest(chosen.candidateRaw)||!same(decision.operations,chosen.operations)||!same(decision.reviewedReplacements,chosen.replacements))fail('The accepted opening receipt differs from its exact chosen option.');
  const before=capturedModel(r.baseline);const model=apply(before,r.baseline.raw,chosen.operations).snapshot;return{r,chosen,decision,model};
 }
 async function continuationOrigin(openingRequestId,selectedOptionId,now){
  const {r,chosen,decision,model}=openingChoice(openingRequestId,selectedOptionId);if(now.binding.textOutputKind&&now.binding.textOutputKind!=='article')fail('Article continuation is unavailable for another text output kind.');
  const inspected=await drafts.inspect({...binding,operationId:decision.operationId}),change=inspected.receipt?.changes?.find(c=>c.relativePath.startsWith('Workflow/3-Develop/'));
  if(inspected.receipt?.state!=='committed'||change?.afterHash!==decision.candidateHash)fail('The chosen opening has no exact committed owner receipt.');
  if(now.raw!==chosen.candidateRaw)fail('The writing changed after the chosen opening. Preserve current words and review the opening again.');
  const planLineage={schema:'ar-create.accepted-opening-plan-lineage.v1',binding:structuredClone(binding),operationId:decision.operationId,beforeExpected:structuredClone(r.record.expected),afterExpected:structuredClone(now.expected),beforeHash:digest(r.baseline.raw),afterHash:decision.candidateHash};
  await contextFreshness(r,now,planLineage);const row=now.projection.find(p=>p.id===chosen.replacements[0].id),opening={id:row?.id,words:chosen.words,blockHash:row?.blockHash},target=continuationProposalTarget(now,opening,model);
  return {schema:'ar-create.native-article-continuation.v1',planLineage,instructions:'Continue the exact human-chosen opening as ordinary article paragraphs using only this captured context and saved editorial direction. Keep the opening and closing intent exact. Preserve uncertainty and source attribution; never invent personal memories, actions, feelings or facts. Stage a separate proposal only; no model executes or words save here.',openingRequestId,selectedOptionId,opening,target,receipt:{operationId:decision.operationId,proposalHash:r.proposal.hash,candidateHash:decision.candidateHash},sourceIds:[...r.record.sourceIds],answerIds:[...(r.record.answerIds||[])]};
 }
 function load(id){const dir=location(id),record=readJson(path.join(dir,'request.json'),null);if(!record)fail('Unknown request not found.',404);if(record.schema!=='ar-create.study-mcp-request.v1'||!same(record.binding,binding)||record.id!==id)fail('Request belongs to another study binding.');
  const baselineFile=path.join(dir,'baseline.json');regular(baselineFile);const raw=fs.readFileSync(baselineFile);if(digest(raw)!==record.baselineHash)fail('Captured baseline changed.');const baseline=JSON.parse(raw);if(!same(baseline.binding.id,binding.bindingId)||baseline.binding.parentStudyId!==binding.parentStudyId)fail('Captured identity changed.');if(!same(baseline.expected,record.expected))fail('Captured native expected revision changed.');
  if(baseline.humanDirection!==undefined){if(record.humanDirectionHash!==digest(JSON.stringify(baseline.humanDirection)))fail('Captured human direction request hash changed.');}else if(record.humanDirectionHash!==undefined)fail('Human direction capture is missing from this request.');
  if(baseline.humanContracts!==undefined){if(record.humanContractsHash!==digest(stable(baseline.humanContracts)))fail('Captured human proposal contracts hash changed.');}else if(record.humanContractsHash!==undefined)fail('Human proposal contract capture is missing.');
  if(baseline.guidance!==undefined){if(record.guidanceHash!==digest(stable(baseline.guidance)))fail('Captured shared guidance hash changed.');}else if(record.guidanceHash!==undefined)fail('Shared guidance capture is missing.');
  if(baseline.editorialPlan!==undefined){if(record.editorialPlanHash!==digest(stable(baseline.editorialPlan)))fail('Captured editorial plan request hash changed.');}else if(record.editorialPlanHash!==undefined)fail('Editorial plan capture is missing.');
  if(baseline.learning!==undefined){if(record.learningHash!==digest(stable(baseline.learning))||!same(record.answerIds,baseline.learning.answerIds))fail('Captured saved learning request hash or selection changed.');}else if(record.learningHash!==undefined||record.answerIds?.length)fail('Saved learning capture is missing.');
  const optionalInstruction=purpose=>['opening-options','article-continuation'].includes(purpose);
  if(record.requestHash!==undefined||optionalInstruction(baseline.purpose)&&baseline.request!==undefined||optionalInstruction(record.purpose)&&record.request!==undefined){
   if(record.purpose!==baseline.purpose||!same(record.request,baseline.request)||record.requestHash!==digest(stable({purpose:record.purpose,request:baseline.request})))fail('Captured request instruction or purpose changed.');
  }
  if(editorialPurpose(record.purpose)||editorialPurpose(baseline.purpose)){
   if(record.purpose!==baseline.purpose||!same(record.request,baseline.request)||!same(record.intent,editorialIntent(baseline,record.purpose,baseline.request?.instruction,baseline.request?.targetParagraphIds))||record.intentHash!==digest(stable(record.intent)))fail('Captured editorial instruction, targets or purpose changed.');
  }
  if(record.purpose==='opening-options'&&!same(record.opening?.target,openingProposalTarget(baseline)))fail('Captured opening boundary changed.');
  if(record.purpose==='article-continuation'&&(record.continuationHash!==digest(stable(record.continuation))||!same(record.continuation?.target,continuationProposalTarget(baseline,record.continuation?.opening,openingChoice(record.continuation?.openingRequestId,record.continuation?.selectedOptionId).model))))fail('Captured article continuation boundary changed.');
  let proposal=readJson(path.join(dir,'proposal.json'),null),decision=readJson(path.join(dir,'decision.json'),null);if(proposal){if(proposal.requestId!==id||digest(stable(proposal.payload))!==proposal.hash||proposal.humanDirectionHash!==record.humanDirectionHash||proposal.humanContractsHash!==record.humanContractsHash||proposal.editorialPlanHash!==record.editorialPlanHash||proposal.guidanceHash!==record.guidanceHash||proposal.learningHash!==record.learningHash)fail('Captured proposal changed.');}
  if(proposal?.payload.kind==='opening-options'){if(record.purpose!=='opening-options'||!same(proposal.payload,openingChanges(baseline,record.id,proposal.payload.options?.map(o=>({id:o.id,words:o.words})))))fail('Opening option operations differ from their exact captured words or boundary.');}
  if(proposal&&(record.purpose==='article-continuation'||proposal.payload.kind==='article-continuation')&&(record.purpose!=='article-continuation'||proposal.payload.kind!=='article-continuation'||!same(proposal.payload,continuationChanges(baseline,record.id,record.continuation,proposal.payload.replacements?.map(p=>p.words),openingChoice(record.continuation.openingRequestId,record.continuation.selectedOptionId).model))))fail('Continuation operations differ from their captured ordinary paragraphs or insertion boundary.');
  if(proposal&&(record.purpose==='sourced-paragraph'||proposal.payload.kind==='sourced-paragraph')&&(record.purpose!=='sourced-paragraph'||!same(proposal.payload,sourcedChanges(baseline,record.id,proposal.payload.sourcedParagraph,proposal.payload.sourcedEvidence))))fail('Sourced paragraph operations or evidence changed.');
  if(proposal&&(editorialPurpose(record.purpose)||editorialPurpose(proposal.payload.kind))){
   const expected=record.purpose==='article-draft'?articleDraftChanges(baseline,record.id,proposal.payload.replacements?.map(row=>row.words)):record.purpose==='scoped-revision'?scopedRevisionChanges(baseline,proposal.payload.replacements?.map(({id,words})=>({id,words}))):null;
   if(!expected||!same(proposal.payload,expected))fail('Editorial proposal differs from its exact captured intent and scope.');
  }
  if(decision&&(decision.requestId!==id||decision.proposalHash!==proposal?.hash||decision.humanDirectionHash!==record.humanDirectionHash||decision.humanContractsHash!==record.humanContractsHash||decision.editorialPlanHash!==record.editorialPlanHash||decision.guidanceHash!==record.guidanceHash||decision.learningHash!==record.learningHash))fail('Decision receipt differs from proposal.');return {dir,record,baseline,proposal,decision};
 }
 async function contextFreshness(r,now,acceptedOpening=false,moved=false){
  for(const source of r.baseline.sources.filter(source=>source.origin==='current-owned-author-page'))if(source.id!=='author-page:'+binding.bindingId||source.role!=='author-page'||source.hash!==digest(now.raw)&&!moved&&!(acceptedOpening?.schema==='ar-create.accepted-opening-plan-lineage.v1'&&same(acceptedOpening.binding,binding)&&source.hash===acceptedOpening.beforeHash&&digest(now.raw)===acceptedOpening.afterHash))fail('The cited current page changed. Prepare a fresh request.');
  for(const s of r.baseline.sources.filter(s=>!['current-parent-library-material','current-owned-author-page'].includes(s.origin))){
   const actual=now.context.records.find(x=>x.id===s.id);
   if(!actual||actual.copiedHash!==s.hash)fail('Selected source capture changed.');
  }
  await readInParallel([
   guidanceFreshness(r),directionFreshness(r),resolvedDirectionFreshness(r),
   planFreshness(r,acceptedOpening,moved),materialFreshness(r),learningFreshness(r)
  ]);
  contractFreshness(r);
 }
 // A revision of named paragraphs is about those paragraphs. He goes on writing while one is made, so it stands for as long
 // as each of them is byte for byte what it was when he asked; a word changed in one of them sets it aside, as before.
 const targetsStand=(r,now)=>r.record.purpose==='scoped-revision'&&same(now.binding,r.baseline.binding)&&r.record.intent.targets.every(t=>{const row=now.projection?.find(p=>p.id===t.id);return row?.blockHash===t.seenBlockHash&&proposalEditable(row);});
 /** The same request over the piece as it stands now, for the one save that uses it. The captured request is not changed. */
 const asItStands=(r,now)=>same(now.expected,r.record.expected)?r:{...r,record:{...r.record,expected:now.expected},baseline:{...r.baseline,raw:now.raw,projection:now.projection,expected:now.expected,paths:now.paths}};
 async function freshness(r){const now=await current(),moved=!same(now.expected,r.record.expected);if(moved&&!targetsStand(r,now))fail('Draft changed: stale request; preserve candidate and human words.');await contextFreshness(r,now,r.record.purpose==='article-continuation'?r.record.continuation.planLineage:undefined,moved);if(r.record.purpose==='article-continuation'){const proof=await continuationOrigin(r.record.continuation.openingRequestId,r.record.continuation.selectedOptionId,now);if(!same(proof,r.record.continuation))fail('The accepted opening continuation proof changed.');}return now;}
 async function review(id){const r=load(id);let stale=false,reason,continuationReadiness;if(r.record.purpose==='opening-options'&&r.decision?.status==='accepted'){try{const origin=await continuationOrigin(id,r.decision.selectedOptionId,await current());continuationReadiness={eligible:true,sourceIds:origin.sourceIds,answerIds:origin.answerIds};}catch(error){continuationReadiness={eligible:false,reason:error.message};}}try{await freshness(r)}catch(error){stale=true;reason=error.message;}return {id,...(r.baseline.request?{instruction:r.baseline.request.instruction,request:structuredClone(r.baseline.request)}:{}),...(editorialPurpose(r.record.purpose)?{purpose:r.record.purpose,instruction:r.baseline.request.instruction,request:structuredClone(r.baseline.request),intent:structuredClone(r.record.intent)}:{}),...(r.record.purpose==='sourced-paragraph'?{purpose:'sourced-paragraph',instruction:r.baseline.request.instruction,sourcedEvidence:r.proposal?.payload.sourcedEvidence??null}:{}),...(continuationReadiness?{continuationReadiness}:{}),...(r.record.continuation?{purpose:r.record.purpose,continuation:r.record.continuation}:{}),status:r.decision?.status??(r.proposal?'pending':'prepared'),stale,reason,expected:r.record.expected,replacements:r.proposal?.payload.kind==='opening-options'?[]:r.proposal?.payload.replacements??[],...(r.record.purpose==='opening-options'?{purpose:r.record.purpose,opening:r.record.opening,openingOptions:r.proposal?.payload.options?.map(o=>({id:o.id,words:o.words,before:o.replacements[0].before,kind:r.proposal.payload.target.kind}))||[],selectedOptionId:r.decision?.selectedOptionId||null}:{}),...(r.baseline.guidance!==undefined?{guidance:structuredClone(r.baseline.guidance)}:{}),candidateRaw:r.proposal?.payload.candidateRaw??null,...(r.baseline.learning!==undefined?{learning:structuredClone(r.baseline.learning)}:{}),...(r.baseline.projectMaterial!==undefined?{projectMaterial:structuredClone(r.baseline.projectMaterial)}:{}),...(r.baseline.humanDirection!==undefined?{humanDirection:structuredClone(r.baseline.humanDirection)}:{}),...(r.baseline.humanContracts!==undefined?{humanContracts:structuredClone(r.baseline.humanContracts)}:{}),...(r.baseline.editorialPlan!==undefined?{editorialPlan:structuredClone(r.baseline.editorialPlan)}:{}),...(r.baseline.assistanceDirection!==undefined?{assistanceDirection:structuredClone(r.baseline.assistanceDirection)}:{}),decision:r.decision??null};}
 async function accept(args){fields(args,['requestId','operationId','replacements','optionId']);identifier(args.operationId);const r=load(args.requestId);if(editorialPurpose(r.record.purpose))fail('Read the whole proposal and Finish in the app; this intent cannot use Accept.');if(r.record.purpose==='sourced-paragraph'&&(args.replacements!==undefined||args.optionId!==undefined||!r.proposal?.payload.operations.length))fail('Only the exact reviewed sourced paragraph can be accepted; open questions add no words.');if(r.record.purpose==='article-continuation'&&(args.replacements!==undefined||args.optionId!==undefined))fail('Use the immutable continuation proposal without caller replacements or another opening option.');if(r.proposal?.payload.kind==='opening-options'){if(args.replacements!==undefined)fail('Choose a reviewed opening option without replacement words.');identifier(args.optionId);if(!r.proposal.payload.options.some(o=>o.id===args.optionId))fail('Choose one exact reviewed opening option.');if(['accepted','committing'].includes(r.decision?.status)&&args.optionId!==r.decision.selectedOptionId)fail('This request already has another opening choice.');}if(r.decision?.status==='accepted'){if(args.optionId!==undefined&&args.optionId!==r.decision.selectedOptionId)fail('This request already has another opening choice.');return current();}if(r.decision?.status==='rejected')fail('Request was rejected. Prepare new work.');if(!r.proposal)fail('No proposal to review.');
  if(r.decision?.status==='committing'&&await resumeCommitting(r,args.operationId))return current();
  await freshness(r);let payload;if(r.proposal.payload.kind==='opening-options'){if(args.replacements!==undefined)fail('Choose a reviewed opening option without replacement words.');identifier(args.optionId);payload=r.proposal.payload.options.find(o=>o.id===args.optionId);if(!payload)fail('Choose one exact reviewed opening option.');}else{if(args.optionId!==undefined)fail('This is not an opening-options request.');payload=args.replacements?changes(r.baseline,args.replacements):r.proposal.payload;}enforceContracts(r.baseline,payload);
  return commit(r,args.operationId,payload,args.optionId?{selectedOptionId:args.optionId}:{});
 }
 /** True when an interrupted acceptance already committed; otherwise only its exact operation may retry. */
 async function resumeCommitting(r,operationId){
  let inspected;try{inspected=await drafts.inspect({...binding,operationId:r.decision.operationId});}catch(error){if(error.status!==404&&error.code!=='ENOENT')throw error;}
  if(inspected){if(inspected.receipt.state!=='committed')fail('Interrupted acceptance requires explicit journal recovery; preserve candidate.');
   const change=inspected.receipt.changes.find(c=>c.relativePath.startsWith('Workflow/3-Develop/'));if(change?.afterHash!==r.decision.candidateHash)fail('Committed journal differs from acceptance.');
   write(path.join(r.dir,'decision.json'),{...r.decision,status:'accepted',finishedAt:new Date().toISOString()});return true;
  }
  if(operationId!==r.decision.operationId)fail('Resume the exact interrupted acceptance operation.');
  // A crash between the decision and native intent is not authorization to
  // recover words. Recheck freshness and exact payload before retrying.
  return false;
 }
 async function commit(r,operationId,payload,extra){
  const decision={provenance:provenance(),...(AGENT_ACTORS.includes(currentActor()?.actor)?{decisionRole:'stand-in'}:{}),requestId:r.record.id,status:'committing',proposalHash:r.proposal.hash,...extra,operationId,candidateHash:digest(payload.candidateRaw),...(r.record.humanDirectionHash!==undefined?{humanDirectionHash:r.record.humanDirectionHash}:{}),...(r.record.humanContractsHash!==undefined?{humanContractsHash:r.record.humanContractsHash}:{}),...(r.record.editorialPlanHash!==undefined?{editorialPlanHash:r.record.editorialPlanHash}:{}),...(r.record.guidanceHash!==undefined?{guidanceHash:r.record.guidanceHash}:{}),...(r.record.learningHash!==undefined?{learningHash:r.record.learningHash}:{}),expected:r.record.expected,operations:payload.operations,reviewedReplacements:payload.replacements,createdAt:new Date().toISOString()};
  if(r.decision){const {createdAt:oldTime,provenance:oldProvenance,...prior}=r.decision,{createdAt:newTime,provenance:newProvenance,...retry}=decision;decision.provenance=oldProvenance||decision.provenance;if(!same(prior,retry))fail('Interrupted acceptance payload differs; preserve the original decision.');}
  const guard=assistanceDirection?await assistanceDirection.captureWriteGuard(r.baseline.assistanceDirection):null;if(assistanceDirection&&typeof guard?.validate!=='function')fail('Direction final-read guard is unavailable.');
  // Persist the existing decision only after owner guards pass at the native
  // intent boundary. Interrupted authorized intents keep their exact recovery.
  const beforeIntent=()=>{const checked=guard?.validate();if(checked&&typeof checked.then==='function')fail('Direction final-read guard must be synchronous.');if(!r.decision)write(path.join(r.dir,'decision.json'),decision,true);};
  if(!guard)beforeIntent();
  const saved=await drafts.save({...binding,operationId,expected:r.record.expected,operations:payload.operations},guard?{beforeIntent}:undefined);
  if(digest(saved.raw)!==decision.candidateHash)fail('Saved candidate bytes differ; inspect journal.');write(path.join(r.dir,'decision.json'),{...decision,status:'accepted',finishedAt:new Date().toISOString()});return saved;
 }
 // Adrian finishes reading a draft (3 November 2026). This replaces the per-paragraph Accept:
 // his rewrites go in as his words, marked paragraphs stay out, and the rest counts as read.
 async function finish(args){fields(args,['requestId','operationId','edits','marks']);identifier(args.operationId);let r=load(args.requestId);
  if(!r.proposal)fail('There is no draft to read through yet.');
  if(r.proposal.payload.kind==='opening-options')fail('An opening is a choice. Use the selected opening instead.',400);
  if(r.decision&&r.decision.operationId===args.operationId&&r.decision.readThrough&&r.decision.status!=='committing')return {...(await current()),readThrough:r.decision.readThrough};
  if(r.decision&&r.decision.status!=='committing')fail('This draft was already finished or decided. Prepare new work.');
  if(r.decision?.status==='committing'&&await resumeCommitting(r,args.operationId))return {...(await current()),readThrough:r.decision.readThrough};
  r=asItStands(r,await freshness(r));
  const {kept,readThrough}=readThroughSelection(r.proposal.payload.replacements||[],args);
  let taken=kept;if(!r.proposal.payload.kind||r.record.purpose==='scoped-revision')taken=kept.filter(p=>p.words!==p.before);
  if(!taken.length){
   // Nothing of the draft is his: record the read-through and leave the writing as it is.
   write(path.join(r.dir,'decision.json'),{provenance:provenance(),requestId:r.record.id,proposalHash:r.proposal.hash,...(r.record.humanDirectionHash!==undefined?{humanDirectionHash:r.record.humanDirectionHash}:{}),...(r.record.humanContractsHash!==undefined?{humanContractsHash:r.record.humanContractsHash}:{}),...(r.record.editorialPlanHash!==undefined?{editorialPlanHash:r.record.editorialPlanHash}:{}),...(r.record.guidanceHash!==undefined?{guidanceHash:r.record.guidanceHash}:{}),...(r.record.learningHash!==undefined?{learningHash:r.record.learningHash}:{}),status:'rejected',operationId:args.operationId,readThrough,createdAt:new Date().toISOString()},true);
   return {...(await current()),readThrough};
  }
  let payload;
  if(r.record.purpose==='article-draft')payload=articleDraftChanges(r.baseline,r.record.id,taken.map(p=>p.words),taken.map(p=>p.id));
  else if(r.record.purpose==='article-continuation')payload=continuationChanges(r.baseline,r.record.id,r.record.continuation,taken.map(p=>p.words),openingChoice(r.record.continuation.openingRequestId,r.record.continuation.selectedOptionId).model);
  else if(r.record.purpose==='sourced-paragraph')payload=taken[0].edited?sourcedEditChanges(r.baseline,r.record.id,taken[0].words):r.proposal.payload;
  else if(r.record.purpose==='scoped-revision'){
   const scoped={...r.baseline,request:{...r.baseline.request,targetParagraphIds:taken.map(p=>p.id)}};
   payload=scopedRevisionChanges(scoped,taken.map(p=>({id:p.id,words:p.words})));
  }else payload=changes(r.baseline,taken.map(p=>({id:p.id,words:p.words})));
  enforceContracts(r.baseline,payload);
  return {...(await commit(r,args.operationId,payload,{readThrough})),readThrough};
 }
 return {
  read:()=>serial(async()=>{
   const before=await current(),catalog=await material(),savedLearning=await learningCatalog(),page={id:'author-page:'+binding.bindingId,title:'Your current page',role:'author-page',origin:'current-owned-author-page',hash:digest(before.raw),missing:false,eligible:true,canPrepare:true,review:{state:'current-owned-page',basis:'exact-native-expected-revision-not-fact-verification',hash:digest(before.raw)}};
   const retained=before.context.records.map(r=>{const eligible=!r.missing&&['source','context','research','brief','notes','map','plan'].includes(r.role);return {id:r.id,title:r.title||path.basename(r.sourcePath||r.id),role:r.role,origin:'retained-owned-capture',hash:r.copiedHash,missing:!!r.missing,eligible,canPrepare:eligible,review:{state:'retained-capture',basis:'existing-owned-capture-selection',hash:r.copiedHash}};});
   const attached=(catalog?.records||[]).map(r=>({id:r.id,title:r.title||r.id,kind:r.kind,role:r.role,origin:r.origin,hash:r.hash,missing:!!r.missing,eligible:r.eligible===true,canPrepare:r.eligible===true,review:r.review?{state:r.review.state,basis:r.review.basis,hash:r.review.hash,...(r.review.transcript?{canonicalTranscript:{jobId:r.review.transcript.jobId,coherent:r.review.transcript.coherent,reviewStatus:r.review.transcript.reviewStatus}}:{})}:{state:'unavailable'},...(r.reason?{reason:r.reason}:{})}));
   return {...before,sourceCatalog:[page,...retained,...attached],...(catalog?{projectMaterial:catalog}:{}),...savedLearning};
  }),
  prepare:args=>serial(async()=>{fields(args,['sourceIds','answerIds','purpose','openingRequestId','selectedOptionId','instruction','targetParagraphIds']);if(args.instruction!==undefined&&(!['opening-options','article-continuation','sourced-paragraph','article-draft','scoped-revision'].includes(args.purpose)||typeof args.instruction!=='string'||!args.instruction.trim()||args.instruction.length>2000||!args.instruction.isWellFormed()||/[\x00-\x1f\x7f]/.test(args.instruction)))fail('Use a short paragraph request.',400);if(args.purpose==='sourced-paragraph'&&args.instruction===undefined)fail('Say what this paragraph should do.',400);if(args.purpose!==undefined&&!['opening-options','article-continuation','sourced-paragraph','article-draft','scoped-revision'].includes(args.purpose))fail('Unknown preparation purpose.',400);if(args.purpose!=='article-continuation'&&(args.openingRequestId!==undefined||args.selectedOptionId!==undefined))fail('Opening choice references require an explicit article continuation.',400);const answerIds=args.answerIds===undefined?[]:args.answerIds;if(!Array.isArray(answerIds)||answerIds.length>30||new Set(answerIds).size!==answerIds.length||answerIds.some(id=>!uuid.test(id||'')))fail('Choose up to 30 unique answer UUIDs.',400);if(!Array.isArray(args.sourceIds)||!args.sourceIds.length||args.sourceIds.length>30||new Set(args.sourceIds).size!==args.sourceIds.length)fail('Select explicit source/context records.',400);const before=await current();if(!before.readiness.ready||!before.projection)fail('Complete journal recovery before preparing.');
   if(args.purpose!=='scoped-revision'&&args.targetParagraphIds!==undefined)fail('Paragraph targets require an explicit scoped revision.',400);
   const intent=editorialPurpose(args.purpose)?editorialIntent(before,args.purpose,args.instruction,args.targetParagraphIds):undefined;
   const continuation=args.purpose==='article-continuation'?await continuationOrigin(args.openingRequestId,args.selectedOptionId,before):undefined;if(continuation&&(!same(args.sourceIds,continuation.sourceIds)||!same(answerIds,continuation.answerIds)))fail('Continue with the exact selected opening source and learning context.');
   const catalog=await material(),selectedParentIds=args.sourceIds.filter(id=>catalog?.records.some(r=>r.id===id));
   if(selectedParentIds.some(id=>before.context.records.some(r=>r.id===id)))fail('Source origin is ambiguous; retained capture and current parent material must remain distinct.');
   const projectMaterialCapture=selectedParentIds.length?await material(selectedParentIds):undefined;
   const sources=args.sourceIds.map(id=>{if(id==='author-page:'+binding.bindingId){if(before.context.records.some(record=>record.id===id)||catalog?.records.some(record=>record.id===id))fail('Current page source identity is ambiguous.');return {id,role:'author-page',origin:'current-owned-author-page',hash:digest(before.raw),raw:before.raw};}const parent=projectMaterialCapture?.records.find(r=>r.id===id);if(parent)return {...parent};const r=before.context.records.find(r=>r.id===id&&!r.missing&&['source','context','research','brief','notes','map','plan'].includes(r.role));if(!r)fail('Unknown or unselected source role.',400);return {id:r.id,role:r.role,sourcePath:r.sourcePath,hash:r.copiedHash,raw:r.raw};});
   if(projectMaterialCapture!==undefined&&!same(projectMaterialCapture,await material(selectedParentIds)))fail('Parent material changed during request preparation.');
   const guidanceCapture=await sharedGuidance(),humanContractsCapture=captureContracts();
   const [humanDirectionCapture,assistanceDirectionCapture,editorialPlanCapture,learningCapture]=await readInParallel([
    direction(),resolvedDirection(),plan(continuation?.planLineage),learningContext(answerIds)
   ]);
   if(editorialPlanCapture!==undefined){if(!same(editorialPlanCapture,await plan(continuation?.planLineage))||!same((await current()).expected,before.expected))fail('Editorial plan or native draft changed while preparing; refresh request.');}
   if(humanDirectionCapture!==undefined){const latest=await current();if(!same(latest.expected,before.expected))fail('Draft changed while preparing request; preserve human words.');if(!same(humanDirectionCapture,await direction()))fail('Human direction changed while preparing request; refresh before proposing.');}
   if(!same(humanContractsCapture,captureContracts()))fail('Human proposal contracts changed while preparing; refresh the request.');
   if(projectMaterialCapture!==undefined&&!same(projectMaterialCapture,await material(selectedParentIds)))fail('Parent material changed during request preparation.');
   if(!same((await current()).expected,before.expected))fail('Native draft changed during request preparation.');
   if(learningCapture!==undefined&&!same(learningCapture,await learningContext(answerIds)))fail('Selected saved learning changed while preparing request.');
   if(guidanceCapture!==undefined&&!same(guidanceCapture,await sharedGuidance()))fail('Shared writing guidance changed during preparation.');
   if(continuation&&!same(continuation,await continuationOrigin(args.openingRequestId,args.selectedOptionId,await current())))fail('The accepted opening or its context changed during preparation.');
   if(assistanceDirectionCapture!==undefined&&assistanceDirectionCapture.fingerprint!==(await resolvedDirection()).fingerprint)fail('Inherited Direction changed during preparation.');
   const id=randomUUID(),baseline={...(args.instruction!==undefined?{purpose:args.purpose,request:{instruction:args.instruction,...(args.purpose==='scoped-revision'?{targetParagraphIds:intent.targets.map(row=>row.id)}:{})}}:{}),...(assistanceDirectionCapture!==undefined?{assistanceDirection:assistanceDirectionCapture}:{}),...(learningCapture!==undefined?{learning:learningCapture}:{}),...(guidanceCapture!==undefined?{guidance:guidanceCapture}:{}),...(projectMaterialCapture!==undefined?{projectMaterial:projectMaterialCapture}:{}),binding:before.binding,raw:before.raw,projection:before.projection,sources,expected:before.expected,paths:before.paths,...(humanDirectionCapture!==undefined?{humanDirection:humanDirectionCapture}:{}),...(humanContractsCapture!==undefined?{humanContracts:humanContractsCapture}:{}),...(editorialPlanCapture!==undefined?{editorialPlan:editorialPlanCapture}:{})},raw=JSON.stringify(baseline,null,2)+'\n';const opening=args.purpose==='opening-options'?{schema:'ar-create.native-opening.v1',target:openingProposalTarget(baseline),instructions:'Prepare two or three short first-person opening alternatives from this exact captured source, kept learning and saved direction. Preserve protected words and uncertainty. Do not invent memories, actions, emotions or researched facts. Stage options only; no model runs here and no whole draft continues before an explicit human choice.'}:undefined;const dir=ensurePrivateDirectory(root,id);atomicWrite(path.join(dir,'baseline.json'),raw,{exclusive:true});const record={...(learningCapture!==undefined?{learningHash:digest(stable(learningCapture)),answerIds:[...answerIds]}:{}),...(guidanceCapture!==undefined?{guidanceHash:digest(stable(guidanceCapture))}:{}),...(intent?{purpose:args.purpose,request:structuredClone(baseline.request),intent,intentHash:digest(stable(intent))}:args.purpose==='sourced-paragraph'?{purpose:'sourced-paragraph'}:opening?{purpose:'opening-options',opening}:continuation?{purpose:'article-continuation',continuation,continuationHash:digest(stable(continuation))}:{}),...(baseline.request?{request:structuredClone(baseline.request),requestHash:digest(stable({purpose:args.purpose,request:baseline.request}))}:{}),schema:'ar-create.study-mcp-request.v1',id,binding,expected:before.expected,baselineHash:digest(raw),...(humanDirectionCapture!==undefined?{humanDirectionHash:digest(JSON.stringify(humanDirectionCapture))}:{}),...(humanContractsCapture!==undefined?{humanContractsHash:digest(stable(humanContractsCapture))}:{}),...(editorialPlanCapture!==undefined?{editorialPlanHash:digest(stable(editorialPlanCapture))}:{}),sourceIds:args.sourceIds,createdAt:new Date().toISOString(),modelExecuted:false};write(path.join(dir,'request.json'),record,true);return record;}),
  context:args=>serial(async()=>{fields(args,['requestId']);const r=load(args.requestId);if(editorialPurpose(r.record.purpose)||r.record.purpose==='article-continuation'||learning||r.baseline.learning!==undefined||guidance||r.baseline.guidance!==undefined||projectMaterial||r.baseline.projectMaterial!==undefined||editorialPlan||r.baseline.editorialPlan!==undefined||assistanceDirection||r.baseline.assistanceDirection!==undefined||humanDirection||r.baseline.humanDirection!==undefined||r.baseline.humanContracts!==undefined||captureContracts()!==undefined)await freshness(r);else await current();return structuredClone({...r.baseline,...(r.record.purpose?{purpose:r.record.purpose}:{}),...(r.record.intent?{intent:r.record.intent}:{}),...(r.record.opening?{opening:r.record.opening}:{}),...(r.record.continuation?{continuation:r.record.continuation}:{})});}),
  propose:args=>serial(async()=>{fields(args,['requestId','replacements','openingOptions','continuationParagraphs','sourcedParagraph','sourcedEvidence','draftParagraphs']);const r=load(args.requestId);await freshness(r);if(r.decision)fail('Request already has a decision.');if(r.record.purpose==='article-draft'&&(args.draftParagraphs===undefined||Object.keys(args).some(key=>!['requestId','draftParagraphs'].includes(key)))||r.record.purpose!=='article-draft'&&args.draftParagraphs!==undefined)fail('Use the exact prepared article-draft contract.');if(r.record.purpose==='scoped-revision'&&Object.keys(args).some(key=>!['requestId','replacements'].includes(key)))fail('Use the exact prepared scoped-revision contract.');if(args.openingOptions!==undefined&&(r.record.purpose!=='opening-options'||args.replacements!==undefined)||r.record.purpose==='opening-options'&&args.openingOptions===undefined)fail('Use the exact prepared opening-options contract.');if(args.continuationParagraphs!==undefined&&(r.record.purpose!=='article-continuation'||args.replacements!==undefined||args.openingOptions!==undefined)||r.record.purpose==='article-continuation'&&args.continuationParagraphs===undefined)fail('Use the exact prepared article-continuation contract.');if(r.record.purpose==='sourced-paragraph'&&(args.sourcedEvidence===undefined||args.replacements!==undefined||args.openingOptions!==undefined||args.continuationParagraphs!==undefined)||r.record.purpose!=='sourced-paragraph'&&(args.sourcedEvidence!==undefined||args.sourcedParagraph!==undefined))fail('Use the exact prepared sourced-paragraph contract.');const payload=r.record.purpose==='article-draft'?articleDraftChanges(r.baseline,r.record.id,args.draftParagraphs):r.record.purpose==='scoped-revision'?scopedRevisionChanges(r.baseline,args.replacements):r.record.purpose==='sourced-paragraph'?sourcedChanges(r.baseline,r.record.id,args.sourcedParagraph,args.sourcedEvidence):args.continuationParagraphs!==undefined?continuationChanges(r.baseline,r.record.id,r.record.continuation,args.continuationParagraphs,openingChoice(r.record.continuation.openingRequestId,r.record.continuation.selectedOptionId).model):args.openingOptions!==undefined?openingChanges(r.baseline,r.record.id,args.openingOptions):changes(r.baseline,args.replacements);enforceContracts(r.baseline,payload);const proposal={requestId:r.record.id,...(r.record.humanDirectionHash!==undefined?{humanDirectionHash:r.record.humanDirectionHash}:{}),...(r.record.humanContractsHash!==undefined?{humanContractsHash:r.record.humanContractsHash}:{}),...(r.record.editorialPlanHash!==undefined?{editorialPlanHash:r.record.editorialPlanHash}:{}),...(r.record.guidanceHash!==undefined?{guidanceHash:r.record.guidanceHash}:{}),...(r.record.learningHash!==undefined?{learningHash:r.record.learningHash}:{}),payload,hash:digest(stable(payload)),createdAt:new Date().toISOString()};if(r.proposal){if(r.proposal.hash!==proposal.hash)fail('Proposal already exists; inspect review rather than retry different words.');}else write(path.join(r.dir,'proposal.json'),proposal,true);return review(r.record.id);}),
  review:args=>serial(()=>{fields(args,['requestId']);return review(args.requestId);}),
  /** Paragraphs that came in from a draft and stand in his words now: the machine's words and his, read and never written.
      The last accepted draft of a paragraph counts; one he put back as it was before the draft is not a rewrite. */
  rewritten:()=>serial(async()=>{
   const rows=new Map((await current()).projection.map(p=>[p.id,p])),last=new Map();
   for(const id of fs.readdirSync(root).filter(id=>uuid.test(id)).filter(id=>same(readJson(path.join(root,id,'request.json'),null)?.binding,binding))){
    const r=load(id);if(r.decision?.status!=='accepted'||!Array.isArray(r.proposal?.payload?.replacements))continue;
    const marked=new Set((r.decision.readThrough?.marked||[]).map(m=>m.id)),at=r.decision.finishedAt||r.decision.createdAt;
    for(const p of r.proposal.payload.replacements)if(!marked.has(p.id)&&!(last.get(p.id)?.at>at))last.set(p.id,{requestId:id,paragraphId:p.id,at,before:p.words,was:p.before});
   }
   return {items:[...last.values()].flatMap(({was,...item})=>{const after=rows.get(item.paragraphId)?.words;return typeof after==='string'&&after.trim()&&after!==item.before&&after!==was?[{...item,after}]:[];})};
  }),
  list:()=>serial(async()=>({items:await Promise.all(fs.readdirSync(root).filter(id=>uuid.test(id)).filter(id=>same(readJson(path.join(root,id,'request.json'),null)?.binding,binding)).map(async id=>{const r=await review(id);return {id,...(load(id).record.purpose?{purpose:load(id).record.purpose}:{}),status:r.status,stale:r.stale,...(r.decision?.readThrough?{readThrough:true}:{}),...(r.purpose==='sourced-paragraph'&&r.status==='accepted'?{appliedToParagraphIds:(r.decision?.operations||[]).filter(op=>['insert','replace'].includes(op.kind)&&typeof op.id==='string').map(op=>op.id),appliedDecisionRole:r.decision?.decisionRole||null,appliedActor:r.decision?.provenance?.actor||null}:{}),sourceIds:[...load(id).record.sourceIds],...(load(id).record.answerIds?{answerIds:[...load(id).record.answerIds]}:{}),createdAt:load(id).record.createdAt};}))})),
  accept:args=>serial(()=>accept(args)),
  finish:args=>serial(()=>finish(structuredClone(args))),
  contracts:()=>serial(async()=>{await current();return contractsSnapshot();}),
  humanContract:args=>serial(()=>humanContract(structuredClone(args))),
  standInContract:args=>serial(()=>proposalContract(structuredClone(args),true)),
  reject:args=>serial(async()=>{
   fields(args,['requestId','reason','humanDecision','expectedContractHash','standInReason']);if(args.standInReason!==undefined&&(!AGENT_ACTORS.includes(currentActor()?.actor)||typeof args.standInReason!=='string'||!args.standInReason.trim()||args.standInReason.length>2000||args.reason!==undefined))fail('Use an agent-labelled stand-in reason.',400);const r=load(args.requestId);if(!r.proposal||r.decision&&r.decision.status!=='rejected')fail('Only a pending proposal can be rejected.');
   const explicit=args.reason!==undefined;if(explicit&&(args.humanDecision!==true||typeof args.reason!=='string'||!args.reason.trim()||args.reason.length>4000||!args.reason.isWellFormed()))fail('Record an explicit human rejection reason under 4000 characters.',400);
   if(!explicit&&(args.humanDecision!==undefined||args.expectedContractHash!==undefined))fail('A human rejection contract requires an explicit reason.',400);
   if(r.decision){if(explicit&&r.decision.humanRejection?.reason!==args.reason||!explicit&&r.decision.humanRejection)fail('Rejection already has a different human reason; use an explicit override rather than replacing it.');return review(r.record.id);}
   if(explicit&&args.expectedContractHash!==contractsSnapshot().hash)fail('Human proposal contracts changed: refresh before rejecting with this reason.');
   write(path.join(r.dir,'decision.json'),{provenance:provenance(),...(AGENT_ACTORS.includes(currentActor()?.actor)?{decisionRole:'stand-in',standInReason:args.standInReason||null}:{}),requestId:r.record.id,proposalHash:r.proposal.hash,...(r.record.humanDirectionHash!==undefined?{humanDirectionHash:r.record.humanDirectionHash}:{}),...(r.record.humanContractsHash!==undefined?{humanContractsHash:r.record.humanContractsHash}:{}),...(r.record.editorialPlanHash!==undefined?{editorialPlanHash:r.record.editorialPlanHash}:{}),...(r.record.guidanceHash!==undefined?{guidanceHash:r.record.guidanceHash}:{}),...(r.record.learningHash!==undefined?{learningHash:r.record.learningHash}:{}),status:'rejected',createdAt:new Date().toISOString(),...(explicit?{humanRejection:{humanDecision:true,role:'human-rejection-of-ai-proposal-not-approved-prose',binding,reason:args.reason,reasonHash:digest(args.reason),replacements:structuredClone(r.proposal.payload.replacements),replacementsHash:digest(stable(r.proposal.payload.replacements))}}:{})},true);return review(r.record.id);
  }),
  saveHuman:args=>serial(async()=>{
   fields(args,['expected','replacements','operationId']);identifier(args.operationId);const file=path.join(humanRoot,args.operationId+'.json'),prior=readJson(file,null);
   if(prior){if(!same(prior.binding,binding)||!same(prior.input,args))fail('Operation already has a different payload.');
    try{const inspected=await drafts.inspect({...binding,operationId:args.operationId});if(inspected.receipt.state==='committed')return current();fail('Interrupted human save requires explicit journal recovery.');}catch(e){if(e.code!=='ENOENT')throw e;}
   }
   const before=await current();if(!same(before.expected,args.expected))fail('Draft changed: stale human save; keep local words.');const payload=prior?.payload??changes(before,args.replacements);
   if(!prior)write(file,{binding,input:args,payload},true);
   return drafts.save({...binding,operationId:args.operationId,expected:args.expected,operations:payload.operations});
  })
 };
}
