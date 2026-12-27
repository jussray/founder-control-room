// Private, callable Atlas draft planner. Reuses the existing deterministic OODA
// evaluator; never mounts a route, calls a provider, creates a grant, or acts.
import {
  evaluateFounderOodaWorkflow,
  type EvaluateFounderOodaWorkflowInput,
  type FounderOodaWorkflowEvaluation,
} from '../mcp/github-truth/founderOodaWorkflow.js';

const OWNER='jussray';
const SHA=/^[a-f0-9]{40}$/;
const DIGEST=/^[a-f0-9]{64}$/;
const EVIDENCE_STATES=new Set(['evidence_complete','evidence_incomplete','evidence_conflicted']);
const LANE_STATES=new Set(['complete','incomplete','conflicted','blocked','not_applicable','candidate_only']);
const REVIEW_STATES=new Set(['clean','findings','pending','quota_blocked','unavailable','request_accepted_no_output']);
const IDENTITY_STATES=new Set(['verified','unverified']);
const tokenLike=/(?:^|[\/._-])(?:gh[pousr]_|github_pat_|sk[-_]|pk_(?:live|test)_|rk_(?:live|test)_|xox[baprs]-|eyJ[A-Za-z0-9_-]{12,})|[A-Za-z0-9_]{48,}/i;
const nonzeroSha=(v:unknown):v is string=>typeof v==='string'&&v.length===40&&SHA.test(v)&&!/^0+$/.test(v);
const optionalSha=(v:unknown)=>v===null||nonzeroSha(v);
const optionalDigest=(v:unknown)=>v===null||typeof v==='string'&&v.length===64&&DIGEST.test(v)&&!/^0+$/.test(v);
const boundedIdentity=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=256&&v===v.trim()&&!/[\u0000-\u001f\u007f]/.test(v);
function denseArray(value:unknown,limit:number,validate:(v:unknown)=>boolean):boolean {
  if(!Array.isArray(value)||value.length>limit)return false;
  for(let i=0;i<value.length;i++){
    const slot=Object.getOwnPropertyDescriptor(value,i);
    if(!slot||!Object.hasOwn(slot,'value')||!validate(slot.value))return false;
  }
  return true;
}
const validFindingCount=(v:unknown)=>v===undefined||v===null||typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;

function safeBranch(value:unknown):value is string{
  if(typeof value!=='string'||value.length>255||!/^[A-Za-z0-9]/.test(value)||/[^A-Za-z0-9._/-]/.test(value)||tokenLike.test(value)||
    value.includes('..')||value.includes('//')||value.endsWith('.')||value.endsWith('/'))return false;
  return value.split('/').every(part=>part.length>0&&!part.startsWith('.')&&!part.toLowerCase().endsWith('.lock'));
}
const REPOSITORY=/^jussray\/[a-z0-9][a-z0-9._-]{0,99}$/i;
type Gate=FounderOodaWorkflowEvaluation['nextGate'];
export const ATLAS_ENGINEERING_PROFILE=Object.freeze({
  id:'atlas',
  companion:'Vesper',
  contract:'fcr/atlas-engineering-draft@v1',
  visibility:'owner-private',
  executionAuthorized:false,
  mergeAuthorized:false,
  deploymentAuthorized:false,
} as const);

const DRAFT_INTENT=Object.freeze({
  reorient_and_repair:'draft_bounded_repair',
  serialize_mutation:'hold_parallel_writer_conflict',
  complete_exact_head_proof:'draft_exact_head_verification',
  obtain_independent_semantic_review:'draft_independent_review_request',
  hold_external_blocker:'hold_external_blocker',
  founder_final_required:'draft_founder_decision',
} as const satisfies Record<Gate,string>);

export interface AtlasEngineeringScope {
  repository:string;
  targetBranch:string;
  headSha:string;
}

function sanitizedScope(scope:AtlasEngineeringScope,current:EvaluateFounderOodaWorkflowInput['current']):AtlasEngineeringScope|null {
  if(typeof scope?.repository!=='string')return null;
  const repository=scope.repository.toLowerCase();
  if(!REPOSITORY.test(repository)||/[^a-z0-9._/-]/.test(repository)||repository.split('/')[0]!==OWNER||repository==='jussray/jbh-private'||tokenLike.test(repository)||
    !safeBranch(scope.targetBranch)||!nonzeroSha(scope.headSha)||
    typeof current?.repository!=='string'||current.repository.toLowerCase()!==repository||
    current.targetBranch!==scope.targetBranch||current.headSha!==scope.headSha)return null;
  return {repository,targetBranch:scope.targetBranch,headSha:scope.headSha};
}

function validEvidence(input:EvaluateFounderOodaWorkflowInput):boolean{
  const c=input.current,p=input.parallelAudit;
  if(!c||!p||!EVIDENCE_STATES.has(c.evidenceState)||!EVIDENCE_STATES.has(p.state)||
    !IDENTITY_STATES.has(c.actorIdentityState)||
    (c.actorIdentityState==='verified'?!boundedIdentity(c.actorId):c.actorId!==''&&!boundedIdentity(c.actorId))||!['current','stale'].includes(p.dependentProof)||
    !optionalSha(c.baseSha)||!nonzeroSha(c.headSha)||!optionalDigest(c.diffFingerprint)||
    !optionalSha(p.currentBaseSha)||!optionalSha(p.currentHeadSha)||!optionalDigest(p.currentDiffFingerprint)||
    (p.currentTargetBranch!==null&&!safeBranch(p.currentTargetBranch))||
    typeof input.providerRequired!=='boolean'||typeof input.governanceRequired!=='boolean')return false;
  for(const [name,lane] of [['machine',input.machine],['provider',input.provider],['governance',input.governance]] as const){
    if(!lane||lane.lane!==name||!LANE_STATES.has(lane.state)||!optionalSha(lane.baseSha)||!optionalSha(lane.headSha))return false;
  }
  if(!denseArray(input.reviewAttempts,512,v=>Boolean(v)&&typeof v==='object')||
     !denseArray(input.activeMutationLanes,64,boundedIdentity))return false;
  for(const review of input.reviewAttempts){
    if(!review||!boundedIdentity(review.reviewerId)||!validFindingCount(review.findingCount)||!REVIEW_STATES.has(review.state)||!optionalSha(review.baseSha)||!optionalSha(review.headSha)||!optionalDigest(review.diffFingerprint))return false;
  }
  // Only recognized typed observations enter the existing evaluator; no raw
  // actor, provider, receipt or branch values from individual evidence items
  // are projected by the Atlas wrapper.
  if(!(input.providerProofIndex instanceof Map)||!(input.independentReviewReceiptIndex instanceof Map))return false;
  for(const witness of input.providerProofIndex.values()){
    if(!witness||!IDENTITY_STATES.has(witness.identityState)||!['observed_complete','candidate_only'].includes(witness.outcome)||
       !optionalSha(witness.baseSha)||!optionalSha(witness.headSha)||!optionalDigest(witness.diffFingerprint)||!safeBranch(witness.targetBranch))return false;
  }
  for(const receipt of input.independentReviewReceiptIndex.values()){
    if(!receipt||!boundedIdentity(receipt.reviewer?.id)||!boundedIdentity(receipt.authorIdentity)||!['clear','needs_review','blocked'].includes(receipt.verdict)||!['semantic','deterministic'].includes(receipt.reviewer?.kind)||
       !nonzeroSha(receipt.baseSha)||!nonzeroSha(receipt.headSha))return false;
  }
  return true;
}

function held(reason:'scope_unverified'|'observation_invalid'){
  return Object.freeze({...ATLAS_ENGINEERING_PROFILE,status:'held' as const,reason,
    draftIntent:'hold_scope_or_evidence' as const,sourceIndependentlyVerified:false,
    workflow:null,scope:null});
}

/** Internal callers supply existing runtime observations, not arbitrary chat
 * approvals. This pure draft planner does not establish installation identity
 * or any action authority; the existing host and release gates remain required.
 */
export function buildAtlasEngineeringDraft(scope:AtlasEngineeringScope,input:EvaluateFounderOodaWorkflowInput){
  try{
    const safeScope=sanitizedScope(scope,input?.current);
    if(!safeScope)return held('scope_unverified');
    if(!validEvidence(input))return held('observation_invalid');
    const workflow=evaluateFounderOodaWorkflow(input);
    const draftIntent=DRAFT_INTENT[workflow.nextGate];
    const status=workflow.nextGate==='serialize_mutation'||workflow.nextGate==='hold_external_blocker'?'held':'draft_only';
    return Object.freeze({...ATLAS_ENGINEERING_PROFILE,status,
      draftIntent,sourceIndependentlyVerified:false,
      scope:Object.freeze(safeScope),
      workflow:Object.freeze({state:workflow.state,nextGate:workflow.nextGate,
        semanticReview:workflow.semanticReview,dependentProof:workflow.dependentProof,
        mutationMode:workflow.mutationMode,mergeAuthority:workflow.mergeAuthority,
        findings:Object.freeze([...workflow.findings]),
        reasoningProfile:Object.freeze([...workflow.reasoningProfile])})});
  }catch{return held('observation_invalid');}
}
