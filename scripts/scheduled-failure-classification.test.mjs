import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify} from './scheduled-failure-classification.mjs';
const head='a'.repeat(40);
const run={id:1,run_attempt:1,event:'schedule',conclusion:'failure',head_branch:'main',head_sha:head,head_repository:{full_name:'jussray/founder-control-room'},name:'Portfolio Project Adapter Freshness'};
test('current scheduled failure is review only',()=>assert.equal(classify(run,head).disposition,'review-required'));
test('old head is historical',()=>assert.equal(classify(run,'b'.repeat(40)).disposition,'historical'));
test('success is ignored',()=>assert.equal(classify({...run,conclusion:'success'},head).disposition,'ignored'));
test('foreign repository is ignored',()=>assert.equal(classify({...run,head_repository:{full_name:'other/repo'}},head).disposition,'ignored'));
test('invalid head fails closed',()=>assert.equal(classify(run,null).disposition,'unknown'));
test('receipt grants no mutation authority',()=>assert.equal(classify(run,head).mutationAuthorized,false));

import {observeScheduledRecovery} from './scheduled-failure-classification.mjs';
const at = new Date('2026-12-01T05:06:00Z');
const priorHead='b'.repeat(40);
const failed = {...run, head_sha:priorHead, workflow_id:5, status:'completed', updated_at:'2026-12-01T05:00:00Z'};
const healthy = {...failed, id:2, head_sha:head, conclusion:'success', run_started_at:'2026-12-01T05:03:00Z', updated_at:'2026-12-01T05:05:00Z'};
const observation = {repository:run.head_repository.full_name, branch:'main', headSha:head, observedAtMs:at.getTime()-1000};
const check = {name:'Read-only audit',run_id:2,run_attempt:1,head_sha:head,status:'completed',conclusion:'success',completed_at:'2026-12-01T05:04:00Z'};
const assess = (overrides={}) => observeScheduledRecovery({failure:failed,recovery:healthy,before:observation,after:{...observation,observedAtMs:at.getTime()},nowMs:at.getTime(),requiredJobs:['Read-only audit'],jobs:[check],...overrides});
test('later complete same-workflow success at stable current main verifies the workflow only',()=>{
  assert.equal(assess().recovery,'verified_workflow_recovery');
  assert.equal(assess().issueClosureAuthorized,false);
  assert.equal(assess().mutationAuthorized,false);
});
test('older heads and a moved main cannot resolve the observed failure',()=>{
  assert.equal(assess({after:{...observation,headSha:priorHead}}).reason,'current_head_not_verified');
  assert.equal(assess({before:{...observation,observedAtMs:at.getTime()-120_001}}).reason,'current_head_not_verified');
});
test('other workflows, foreign repos, historical runs, and self-declared results do not qualify',()=>{
  assert.equal(assess({recovery:{...healthy,workflow_id:6}}).reason,'run_identity_mismatch');
  assert.equal(assess({recovery:{...healthy,head_repository:{full_name:'other/repo'}}}).reason,'run_identity_mismatch');
  assert.equal(assess({recovery:{...healthy,run_started_at:'2026-12-01T04:59:59Z'}}).reason,'not_a_later_completed_attempt');
  assert.equal(assess({recovery:{...healthy,conclusion:'success',status:'in_progress'}}).reason,'run_identity_mismatch');
});
test('duplicate, mixed-attempt, wrong head, skipped or absent required jobs do not qualify',()=>{
  assert.equal(assess({jobs:[check,check]}).reason,'required_job_not_successful');
  assert.equal(assess({jobs:[{...check,head_sha:priorHead}]}).reason,'job_evidence_incomplete');
  assert.equal(assess({jobs:[{...check,run_attempt:2}]}).reason,'job_evidence_incomplete');
  assert.equal(assess({jobs:[{...check,conclusion:'skipped'}]}).reason,'required_job_not_successful');
  assert.equal(assess({requiredJobs:[]}).reason,'job_evidence_incomplete');
  assert.equal(assess({jobs:[]}).reason,'job_evidence_incomplete');
});
test('a same-run retry must advance the attempt and preserve the original run head',()=>{
  assert.equal(assess({recovery:{...healthy,id:failed.id,run_attempt:2}}).reason,'not_a_later_completed_attempt');
  const failure={...failed,head_sha:head};
  assert.equal(assess({failure,recovery:{...healthy,id:failed.id}}).reason,'not_a_later_completed_attempt');
  assert.equal(assess({failure,recovery:{...healthy,id:failed.id,run_attempt:2},jobs:[{...check,run_id:failed.id,run_attempt:2}]}).recovery,'verified_workflow_recovery');
});
