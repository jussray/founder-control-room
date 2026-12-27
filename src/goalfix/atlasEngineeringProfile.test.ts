import { test, expect } from 'vitest';
import {buildAtlasEngineeringDraft} from './atlasEngineeringProfile.js';
import type {EvaluateFounderOodaWorkflowInput} from '../mcp/github-truth/founderOodaWorkflow.js';
import {INDEPENDENT_REVIEW_CONTRACT, independentReviewHash, type IndependentReviewReceipt} from '../review/independentReviewGate.js';
const ROOT='jussray/founder-control-room',BASE='a'.repeat(40),HEAD='b'.repeat(40),DIFF='d'.repeat(64);
const NOW='2026-12-26T08:00:00.000Z',OBS='2026-12-26T07:59:00.000Z';
const scope={repository:ROOT,targetBranch:'main',headSha:HEAD};
function fixture(overrides:Partial<EvaluateFounderOodaWorkflowInput>={}):EvaluateFounderOodaWorkflowInput {
  const r:IndependentReviewReceipt={
    contract:INDEPENDENT_REVIEW_CONTRACT,repository:ROOT,pullRequestNumber:42,baseSha:BASE,headSha:HEAD,
    diffHash:DIFF,policyHash:'9'.repeat(64),reviewer:{id:'synthetic-reader',kind:'semantic',provider:'github',runtime:'provider-review'},
    authorIdentity:'synthetic-writer',findings:[],verdict:'clear',summary:'fixture only',proposalOnly:true,
    mergeAuthorized:false,executionAuthorized:false,reviewHash:'',
  };
  r.reviewHash=independentReviewHash({...r,reviewHash:''});
  return {
    parallelAudit:{state:'evidence_complete',currentRepository:ROOT,currentTargetBranch:'main',currentBaseSha:BASE,
      currentHeadSha:HEAD,currentPrNumber:42,currentDiffFingerprint:DIFF,dependentProof:'current',findings:[]},
    current:{repository:ROOT,targetBranch:'main',baseSha:BASE,headSha:HEAD,prNumber:42,diffFingerprint:DIFF,
      evidenceState:'evidence_complete',observedAt:OBS,actorId:'synthetic-auditor',actorIdentityState:'verified'},
    machine:{lane:'machine',state:'complete',baseSha:BASE,headSha:HEAD,observedAt:OBS},
    provider:{lane:'provider',state:'candidate_only',baseSha:BASE,headSha:HEAD,observedAt:OBS},
    governance:{lane:'governance',state:'not_applicable',baseSha:BASE,headSha:HEAD,observedAt:OBS},
    providerRequired:false,governanceRequired:false,providerProofIndex:new Map(),
    reviewAttempts:[{reviewerId:r.reviewer.id,state:'clean',baseSha:BASE,headSha:HEAD,diffFingerprint:DIFF,
      observedAt:OBS,findingCount:0,reviewReceiptHash:r.reviewHash}],
    independentReviewReceiptIndex:new Map([[r.reviewHash,r]]),activeMutationLanes:['fixture-writer'],auditedAt:NOW,...overrides,
  };
}
const deny=(r:ReturnType<typeof buildAtlasEngineeringDraft>)=>{
  expect(r.id).toBe('atlas');expect(r.companion).toBe('Vesper');
  expect(r.executionAuthorized).toBe(false);expect(r.mergeAuthorized).toBe(false);
  expect(r.deploymentAuthorized).toBe(false);expect(r.sourceIndependentlyVerified).toBe(false);
  expect(r.visibility).toBe('owner-private');
};
test('Atlas drafts founder decision after actual clear OODA evaluation, with no action authority',()=>{
  const r=buildAtlasEngineeringDraft(scope,fixture());
  expect(r.status).toBe('draft_only');expect(r.draftIntent).toBe('draft_founder_decision');
  expect(r.workflow?.nextGate).toBe('founder_final_required');expect(r.workflow?.mergeAuthority).toBe('denied');deny(r);
});
test('machine evidence incomplete selects the real exact-head verification draft',()=>{
  const input=fixture();input.machine.state='incomplete';
  const r=buildAtlasEngineeringDraft(scope,input);
  expect(r.draftIntent).toBe('draft_exact_head_verification');deny(r);
});
test('stale parallel audit leads to bounded repair draft, not a merge',()=>{
  const input=fixture();input.parallelAudit.currentHeadSha='c'.repeat(40);
  const r=buildAtlasEngineeringDraft(scope,input);
  expect(r.draftIntent).toBe('draft_bounded_repair');deny(r);
});
test('parallel writers hold, provider candidate needs verification, blocked provider holds',()=>{
  const two=buildAtlasEngineeringDraft(scope,fixture({activeMutationLanes:['same','same']}));
  expect(two.draftIntent).toBe('hold_parallel_writer_conflict');expect(two.status).toBe('held');deny(two);
  const provider=buildAtlasEngineeringDraft(scope,fixture({providerRequired:true}));
  expect(provider.draftIntent).toBe('draft_exact_head_verification');deny(provider);
  const blocked=fixture({providerRequired:true});blocked.provider.state='blocked';
  const stopped=buildAtlasEngineeringDraft(scope,blocked);
  expect(stopped.draftIntent).toBe('hold_external_blocker');expect(stopped.status).toBe('held');deny(stopped);
});
test('untrusted scope or malformed observation cannot promote Atlas',()=>{
  for(const bad of [{...scope,repository:'someone-else/repo'},{...scope,repository:'jussray/jbh-private'},{...scope,headSha:'c'.repeat(40)}]){
    const r=buildAtlasEngineeringDraft(bad,fixture());expect(r.status).toBe('held');deny(r);
  }
  const malformed=buildAtlasEngineeringDraft(scope,{} as EvaluateFounderOodaWorkflowInput);
  expect(malformed.status).toBe('held');deny(malformed);
});
test('review pending produces independent review draft without raw observation or actor identity',()=>{
  const r=buildAtlasEngineeringDraft(scope,fixture({reviewAttempts:[]}));
  expect(r.draftIntent).toBe('draft_independent_review_request');
  expect(JSON.stringify(r).includes('synthetic-writer')).toBe(false);
  expect(JSON.stringify(r).includes('synthetic-auditor')).toBe(false);deny(r);
});

test('Atlas rejects zero SHA and control-, email- or token-shaped branch scopes without echoing them',()=>{
  for(const branch of ['main\nrelease','main\n','private@example.invalid','feature/ghp_fixturetokenvalue','feature/github_pat_fixture','feature/'+'x'.repeat(48),'feature/../other','feature/branch.lock','feature//other']){
    const input=fixture();input.current.targetBranch=branch;input.parallelAudit.currentTargetBranch=branch;
    const r=buildAtlasEngineeringDraft({...scope,targetBranch:branch},input);
    expect(r.status).toBe('held');expect(r.scope).toBe(null);
    expect(JSON.stringify(r).includes(branch)).toBe(false);deny(r);
  }
  for(const badSha of ['0'.repeat(40),HEAD+'\n']){
    const input=fixture();input.current.headSha=badSha;input.parallelAudit.currentHeadSha=badSha;
    const r=buildAtlasEngineeringDraft({...scope,headSha:badSha},input);
    expect(r.status).toBe('held');expect(r.scope).toBe(null);deny(r);
  }
});
test('Atlas rejects unknown current, parallel and lane evidence states rather than drafting',()=>{
  for(const mutate of [
    (i:EvaluateFounderOodaWorkflowInput)=>{i.current.evidenceState='bogus' as never;},
    (i:EvaluateFounderOodaWorkflowInput)=>{i.parallelAudit.state='bogus' as never;},
    (i:EvaluateFounderOodaWorkflowInput)=>{i.provider.state='bogus' as never;},
    (i:EvaluateFounderOodaWorkflowInput)=>{i.reviewAttempts=[{...i.reviewAttempts[0]!,state:'bogus' as never}];},
    (i:EvaluateFounderOodaWorkflowInput)=>{i.machine.baseSha='0'.repeat(40);},
  ]){
    const input=fixture();mutate(input);
    const r=buildAtlasEngineeringDraft(scope,input);expect(r.status).toBe('held');expect(r.scope).toBe(null);deny(r);
  }
});
test('ordinary safe branch grammar stays callable and repository scope is canonicalized',()=>{
  const input=fixture();input.current.targetBranch='release/task-fix.v2';input.parallelAudit.currentTargetBranch='release/task-fix.v2';
  const r=buildAtlasEngineeringDraft({...scope,repository:'JUSSRAY/FOUNDER-CONTROL-ROOM',targetBranch:'release/task-fix.v2'},input);
  expect(r.status).toBe('draft_only');expect(r.scope?.repository).toBe(ROOT);expect(r.scope?.targetBranch).toBe('release/task-fix.v2');deny(r);
});

test('Atlas rejects blank or malformed verified actor identity without projecting it',()=>{
  for(const actorId of ['', '   ', 'actor\nprivate', 'x'.repeat(257)]){
    const input=fixture();input.current.actorId=actorId;
    const r=buildAtlasEngineeringDraft(scope,input);
    expect(r.status).toBe('held');expect(r.scope).toBe(null);deny(r);
  }
  const unknown=fixture();unknown.current.actorId='';unknown.current.actorIdentityState='unverified';
  const r=buildAtlasEngineeringDraft(scope,unknown);
  expect(r.draftIntent==='draft_founder_decision').toBe(false);deny(r);
});
test('Atlas does not silently discard blank, sparse or accessor writer observations',()=>{
  const sparse=['fixture-writer'];sparse.length=2;
  let accessed=false;const accessor=['fixture-writer'];Object.defineProperty(accessor,1,{get(){accessed=true;return 'another';},enumerable:true});
  for(const writers of [['fixture-writer',''],['fixture-writer','  '],['fixture-writer','writer\nprivate'],sparse,accessor]){
    const r=buildAtlasEngineeringDraft(scope,fixture({activeMutationLanes:writers}));
    expect(r.status).toBe('held');expect(r.scope).toBe(null);deny(r);
  }
  expect(accessed).toBe(false);
});
test('Atlas rejects negative, fractional, unsafe or nonnumeric finding counts as malformed evidence',()=>{
  for(const findingCount of [-1,0.5,Number.MAX_SAFE_INTEGER+1,Infinity,'0' as never]){
    const input=fixture();input.reviewAttempts=[{...input.reviewAttempts[0]!,findingCount}];
    const r=buildAtlasEngineeringDraft(scope,input);
    expect(r.status).toBe('held');expect(r.scope).toBe(null);deny(r);
  }
  const input=fixture();input.reviewAttempts=[{...input.reviewAttempts[0]!,findingCount:null}];
  const r=buildAtlasEngineeringDraft(scope,input);expect(r.draftIntent).toBe('draft_founder_decision');deny(r);
});
