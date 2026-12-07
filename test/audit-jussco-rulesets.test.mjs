import { auditRequiredChecks } from '../scripts/audit-required-checks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectJusscoRulesetPreflight, planJusscoRulesetPreflight, RULESETS, PROTECTED_REFS, founderNativeReview, REQUIRED_CONTEXTS } from '../scripts/audit-jussco-rulesets.mjs';

const MAIN = 'a'.repeat(40);
function makeRuleset(id,name) {
  return {
    id,name,source:'jussray/jussray',target:'branch',enforcement:'active',
    updated_at:'2026-11-10T12:00:00Z',
    conditions:{ref_name:{include:name==='Governance'?['refs/heads/main']:['~ALL',...PROTECTED_REFS],exclude:[]}},
    bypass_actors:name==='Production'?[{actor_type:'RepositoryRole',actor_id:4,bypass_mode:'always'}]:[],
    rules:[
      {type:'pull_request',parameters:{required_approving_review_count:1,required_review_thread_resolution:true}},
      {type:'required_status_checks',parameters:{strict_required_status_checks_policy:name==='Production',required_status_checks:[]}},
      {type:'deletion'},...(name==='Production'?[{type:'creation'}]:[{type:'non_fast_forward'}]),
      {type:'required_deployments',parameters:{required_deployment_environments:['test']}},
    ],
  };
}
const input=()=>({
  governance:makeRuleset(RULESETS.Governance,'Governance'),
  production:makeRuleset(RULESETS.Production,'Production'),
  mainSha:MAIN,prHeadSha:'b'.repeat(40),prBaseSha:MAIN,prState:'open',prAuthor:'jussray',reviews:[],prNumber:115,draft:false,timeline:[],runs:[],autoMerge:null,
});
test('detects real rule drift while providing no mutation capability',()=>{
  const plan=planJusscoRulesetPreflight(input());
  assert.equal(plan.mutation,null);
  assert.equal(plan.authority.providerMutationAuthority,false);
  assert.equal(plan.authority.mergeAuthority,false);
  assert.equal(plan.disposition,'BLOCKED_PROVIDER_ATOMIC_PRECONDITION_UNAVAILABLE');
  assert.ok(plan.issues.includes('PRODUCTION_ALL_BRANCH_CREATION_LOCKOUT_RISK'));
  assert.ok(plan.issues.includes('NON_BYPASSABLE_REQUIRED_CHECK_MISSING:Review Gate Unit Tests'));
  assert.ok(plan.issues.includes('EXACT_HEAD_INDEPENDENT_HUMAN_REVIEW_MISSING'));
  assert.equal(plan.observations.production.deployments,1);
});
test('rejects changed identity, target, enforcement or repository',()=>{
  for (const key of ['id','name','source','target','enforcement']) {
    const bad=input();bad.governance[key]='attacker';
    assert.throws(()=>planJusscoRulesetPreflight(bad),/untrusted Governance identity/);
  }
});
test('rejects unknown, excluded, missing or duplicated protected refs',()=>{
  for (const values of [
    ['~ALL','refs/heads/main','refs/heads/evil'],
    ['~ALL','refs/heads/main'],
    ['~ALL',...PROTECTED_REFS,'refs/heads/Production'],
  ]) {
    const bad=input();bad.production.conditions.ref_name.include=values;
    assert.throws(()=>planJusscoRulesetPreflight(bad),/unexpected branch selectors|duplicate ref selectors/);
  }
  const excluded=input();excluded.production.conditions.ref_name.exclude=['refs/heads/main'];
  assert.throws(()=>planJusscoRulesetPreflight(excluded),/unexpected branch selectors/);
});
test('rejects stale PR identity and flags redundant native human review',()=>{
  const stale=input();stale.prBaseSha='c'.repeat(40);
  assert.throws(()=>planJusscoRulesetPreflight(stale),/not open and ready against the live main/);
  const invalid=input();
  assert.ok(planJusscoRulesetPreflight(invalid).issues.includes('GOVERNANCE_REDUNDANT_NATIVE_APPROVAL_POLICY'));
});
test('retains check producer identity and rejects duplicate contexts',()=>{
  const r=input();r.governance.rules[1].parameters.required_status_checks=[{context:'Repo Reality / exact-head',integration_id:15368}];
  assert.deepEqual(planJusscoRulesetPreflight(r).observations.governance.checks,
    [{context:'Repo Reality / exact-head',integration_id:15368}]);
  r.governance.rules[1].parameters.required_status_checks.push({context:'Repo Reality / exact-head',integration_id:3});
  assert.throws(()=>planJusscoRulesetPreflight(r),/duplicate required checks/);
});
test('only an independent human review on exact head counts',()=>{
  const r=input();
  r.reviews=[
    {user:{login:'independent',type:'User'},state:'APPROVED',commit_id:'b'.repeat(40),submitted_at:'2026-11-10T10:00:00Z'},
    {user:{login:'jussray',type:'User'},state:'APPROVED',commit_id:'b'.repeat(40),submitted_at:'2026-11-10T10:01:00Z'},
    {user:{login:'bot',type:'Bot'},state:'APPROVED',commit_id:'b'.repeat(40),submitted_at:'2026-11-10T10:02:00Z'},
  ];
  assert.equal(planJusscoRulesetPreflight(r).candidate.independentHumanReviewCount,1);
  r.reviews[0].commit_id='a'.repeat(40);
  assert.ok(planJusscoRulesetPreflight(r).issues.includes('EXACT_HEAD_INDEPENDENT_HUMAN_REVIEW_MISSING'));
  r.reviews[0].commit_id='b'.repeat(40);
  r.reviews.push({user:{login:'independent',type:'User'},state:'CHANGES_REQUESTED',
    commit_id:'b'.repeat(40),submitted_at:'2026-11-10T10:05:00Z'});
  assert.ok(planJusscoRulesetPreflight(r).issues.includes('EXACT_HEAD_INDEPENDENT_HUMAN_REVIEW_MISSING'));
});
test('uses explicit candidate and pinned GET operations; never PUTs',async()=>{
  const data=input();
  const pull={state:'open',draft:false,user:{login:'jussray'},head:{sha:'b'.repeat(40)},base:{sha:MAIN,ref:'main',repo:{full_name:'jussray/jussray'}}};
  const readbacks=[data.governance,data.production,{commit:{sha:MAIN}},pull,[],[],{total_count:0,workflow_runs:[]},pull,{commit:{sha:MAIN}}];
  const requests=[];
  const report=await collectJusscoRulesetPreflight({token:'test-only',prNumber:115,request:async(url,options)=>{
    const index=requests.length;requests.push({url,method:options.method});
    return {ok:true,status:200,json:async()=>readbacks[index]};
  }});
  assert.equal(report.repository,'jussray/jussray');
  assert.equal(requests.length,9); assert.ok(requests.every(x=>x.method==='GET'));
  assert.deepEqual(requests.map(x=>new URL(x.url).pathname),[
    '/repos/jussray/jussray/rulesets/26857902','/repos/jussray/jussray/rulesets/26428639',
    '/repos/jussray/jussray/branches/main','/repos/jussray/jussray/pulls/115',
    '/repos/jussray/jussray/pulls/115/reviews','/repos/jussray/jussray/issues/115/timeline',
    '/repos/jussray/jussray/actions/runs','/repos/jussray/jussray/pulls/115','/repos/jussray/jussray/branches/main',
  ]);
});
test('fails closed when trusted GitHub provider readback is absent',async()=>{
  const verbs=[];const request=async(_url,options)=>{verbs.push(options.method);return {ok:false,status:403};};
  await assert.rejects(()=>collectJusscoRulesetPreflight({token:'test',prNumber:115,request}),/HTTP 403/);
  await assert.rejects(()=>collectJusscoRulesetPreflight({token:'',prNumber:115,request}),/credential unavailable/);
  assert.ok(verbs.every(x=>x==='GET'));
});

test('founder UI auto-squash counts on exact head, never authorizes FCR mutation',()=>{
  const r=input();
  r.runs=[{head_sha:r.prHeadSha,event:'pull_request',created_at:'2026-12-06T05:16:00Z'}];
  r.timeline=[{event:'auto_squash_enabled',actor:{login:'jussray'},performed_via_github_app:null,created_at:'2026-12-06T05:20:39Z'}];
  r.autoMerge={enabled_by:{login:'jussray'}};
  const plan=planJusscoRulesetPreflight(r);
  assert.equal(plan.candidate.founderNativeReview.ok,true);
  assert.equal(plan.authority.mergeAuthority,false);
  assert.ok(!plan.issues.includes('EXACT_HEAD_INDEPENDENT_HUMAN_REVIEW_MISSING'));
  for (const bad of [
    {...r.timeline[0],performed_via_github_app:{slug:'app'}},
    {...r.timeline[0],performed_via_github_app:undefined},
    {...r.timeline[0],created_at:'2026-12-06T05:00:00Z'},
  ]) assert.equal(founderNativeReview({head:r.prHeadSha,timeline:[bad],runs:r.runs,autoMerge:r.autoMerge}).ok,false);
  assert.equal(founderNativeReview({head:r.prHeadSha,timeline:[...r.timeline,{event:'auto_merge_disabled',created_at:'2026-12-06T05:22:00Z'}],runs:r.runs,autoMerge:r.autoMerge}).ok,false);
  assert.equal(founderNativeReview({head:r.prHeadSha,timeline:r.timeline,runs:[],autoMerge:r.autoMerge}).ok,false);
  assert.equal(founderNativeReview({head:r.prHeadSha,timeline:r.timeline,runs:r.runs,autoMerge:null}).ok,false);
});
test('disabled governance and bypassable checks never satisfy native protection',()=>{
  const r=input(); r.governance.enforcement='disabled';
  r.production.rules[1].parameters.required_status_checks=REQUIRED_CONTEXTS.map(context=>({context,integration_id:15368}));
  const plan=planJusscoRulesetPreflight(r);
  assert.ok(plan.issues.includes('GOVERNANCE_ENFORCEMENT_NOT_ACTIVE'));
  assert.ok(plan.issues.includes('NON_BYPASSABLE_REQUIRED_CHECK_MISSING:Independent Review Evidence'));
  assert.equal(plan.mutation,null);
});

// Shared control-room provider identity regression cases.
const observedHead='d'.repeat(40);
const observedRepo='example/control-room';
const providerFixture=()=>({repository:observedRepo,headSha:observedHead,baseSha:MAIN,mainSha:MAIN,complete:true,rulesets:[{id:1,source:observedRepo,target:'branch',enforcement:'active',rules:[{type:'required_status_checks',parameters:{required_status_checks:[{context:'gate',integration_id:15368},{context:'missing',integration_id:15368},{context:'wrong',integration_id:15368},{context:'skip',integration_id:15368}]}},{type:'required_deployments',parameters:{required_deployment_environments:['production']}}]}],checkRuns:[{id:1,name:'gate',head_sha:observedHead,status:'completed',conclusion:'failure',app:{id:15368}},{id:2,name:'gate',head_sha:observedHead,status:'completed',conclusion:'success',app:{id:15368}},{id:3,name:'wrong',head_sha:observedHead,status:'completed',conclusion:'success',app:{id:85455}},{id:4,name:'skip',head_sha:observedHead,status:'completed',conclusion:'skipped',app:{id:15368}}]});
test('separates missing contexts, wrong producers, latest attempts and skipped checks',()=>{const r=auditRequiredChecks(providerFixture());assert.deepEqual(r.observations[0].checks.map(c=>c.state),['SUCCESS','MISSING_CHECK_RUN','PRODUCER_MISMATCH','NON_SUCCESS_REQUIRES_APPLICABILITY']);assert.equal(r.observations[0].checks[0].checkId,2);assert.deepEqual(r.observations[0].deploymentEnvironments,['production']);assert.equal(r.deploymentEvidence,'NOT_INSPECTED');assert.equal(r.authority.merge,false);});
test('rejects stale check evidence and incomplete pagination',()=>{const f=providerFixture();f.checkRuns[0].head_sha=MAIN;assert.throws(()=>auditRequiredChecks(f),/unbound/);assert.throws(()=>auditRequiredChecks({...providerFixture(),complete:false}),/complete/);});
test('does not treat disabled rulesets as active or stale bases as current',()=>{const f=providerFixture();f.rulesets[0].enforcement='disabled';f.baseSha='e'.repeat(40);const r=auditRequiredChecks(f);assert.equal(r.baseCurrent,false);assert.deepEqual(r.observations[0].checks,[]);assert.equal(r.authority.providerMutation,false);});
test('rejects zero sentinel SHAs even when observations otherwise agree',()=>{for(const field of ['headSha','baseSha','mainSha']){const f=providerFixture();f[field]='0'.repeat(40);if(field==='headSha')for(const c of f.checkRuns)c.head_sha=f.headSha;assert.throws(()=>auditRequiredChecks(f),/exact repository and SHAs/);}});
test('rejects conflicting copies of a check ID regardless of input order',()=>{for(const conflict of [{conclusion:'failure'},{name:'other'},{app:{id:85455}},{status:'in_progress'}]){const f=providerFixture();f.checkRuns.push({...f.checkRuns[1],...conflict});assert.throws(()=>auditRequiredChecks(f),/conflicting check evidence/);f.checkRuns.reverse();assert.throws(()=>auditRequiredChecks(f),/conflicting check evidence/);}});
test('allows identical check observations without changing classification',()=>{const f=providerFixture();const expected=auditRequiredChecks(f);f.checkRuns.push({...f.checkRuns[1]});assert.deepEqual(auditRequiredChecks(f),expected);});
