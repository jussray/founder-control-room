import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyCompletedAttempt,readCompletedAttempt} from './scheduled-failure-classification-outcomes.mjs';
const cases=[["zero-step",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]}]},"zero-step-failure-review"],["mixed cancellation",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":2,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]},{"id":2,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"cancelled","name":"Build","steps":[]}]},"interrupted-review"],["mixed skip",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":2,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]},{"id":2,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"skipped","name":"Build","steps":[]}]},"conditional-job-review"],["neutral",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"neutral","name":"Build","steps":[]}]},"conditional-job-review"],["timeout",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"timed_out","name":"Build","steps":[]}]},"interrupted-review"],["executed",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"executed-failure-review"],["security",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"GitGuardian Security Checks","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"security-or-authority-review"],["payment",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Billing contract","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"payment-review"],["executed plus skip",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":2,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]},{"id":2,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"skipped","name":"Build","steps":[]}]},"executed-failure-review"],["missing step cause",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Setup","conclusion":"success"}]}]},"evidence-missing"],["empty",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":0,"jobs":[]},"workflow-no-jobs"],["duplicate",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":2,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]},{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]}]},"evidence-missing"],["wrong attempt",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":2,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]}]},"evidence-missing"],["wrong SHA",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb","status":"completed","conclusion":"failure","name":"Build","steps":[]}]},"evidence-missing"],["missing page",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":3,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[]}]},"evidence-missing"],["unknown outcome",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":null,"name":"Build","steps":[]}]},"evidence-missing"],["invalid step",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Test","conclusion":null}]}]},"evidence-missing"],["cancelled run",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"cancelled"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"success","name":"Build","steps":[]}]},"interrupted-review"],["foreign repo",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"other/repo"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"unsupported-subject"],["unapproved workflow",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"Unapproved","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"unsupported-subject"],["PR event",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"pull_request","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]}]},"unsupported-subject"],["no required success proof",{"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},{"total_count":1,"jobs":[{"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"success","name":"Build","steps":[]}]},"evidence-missing"]];
for(const [name,run,page,expected] of cases)test(name,()=>{const x=classifyCompletedAttempt(run,page);assert.equal(x.disposition,expected);for(const flag of ['mutationAuthorized','retryAuthorized','mergeAuthorized','deploymentVerified'])assert.equal(x[flag],false);});
const run={"id":7,"workflow_id":2,"run_attempt":3,"head_repository":{"full_name":"jussray/founder-control-room"},"head_branch":"main","head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","name":"CI","event":"push","status":"completed","conclusion":"failure"},code={"id":1,"run_id":7,"run_attempt":3,"head_sha":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","status":"completed","conclusion":"failure","name":"Build","steps":[{"number":1,"name":"Run unit tests","conclusion":"failure"}]};
for(const kind of ['normal','historical','moved','wrong-attempt','outage','invalid-id'])test('provider '+kind,async()=>{
 let branchReads=0;const read=async path=>{if(kind==='outage')throw Error('fixture');if(path.endsWith('/branches/main')){branchReads++;return {name:'main',commit:{sha:kind==='historical'||(kind==='moved'&&branchReads===2)?'b'.repeat(40):run.head_sha}};}if(path.endsWith('/jobs?per_page=100'))return {total_count:1,jobs:[code]};return kind==='wrong-attempt'?{...run,run_attempt:2}:run;};
 const x=await readCompletedAttempt({eventRun:kind==='invalid-id'?{...run,id:'7?x=1'}:run,read});
 assert.equal(x.disposition,{normal:'executed-failure-review',historical:'historical-head',moved:'current-head-moved','wrong-attempt':'attempt-identity-mismatch',outage:'provider-readback-unavailable','invalid-id':'unsupported-subject'}[kind]);
 assert.equal(x.mutationAuthorized,false);assert.equal(x.retryAuthorized,false);
});
test('existing workflow runs the classifier with read-only permissions and exact candidate checkout',()=>{
 const workflow=readFileSync(new URL('../.github/workflows/scheduled-failure-classification.yml',import.meta.url),'utf8');
 assert.match(workflow,/actions: read/);assert.doesNotMatch(workflow,/contents:\s*write|actions:\s*write/);
 assert.match(workflow,/readCompletedAttempt/);assert.match(workflow,/node --test scripts\/scheduled-failure-classification\*\.test\.mjs/);
});


test('critical main push workflows receive the same non-authorizing classification contract', () => {
  const critical = ['Playwright E2E','Verification Core','Documentation Truth','PR Continuity','Control Room Test Ledger'];
  for (const name of critical) {
    const subject = {...run,name,event:'push',run_attempt:1};
    const page = {total_count:1,jobs:[{...code,run_attempt:1}]};
    const receipt = classifyCompletedAttempt(subject,page);
    assert.equal(receipt.disposition,'executed-failure-review',name);
    assert.equal(receipt.mutationAuthorized,false);
    assert.equal(receipt.retryAuthorized,false);
    assert.equal(receipt.mergeAuthorized,false);
    assert.equal(receipt.deploymentVerified,false);
  }
});

test('critical workflow PR failures remain observation-only outside the main classifier', () => {
  const subject = {...run,name:'Playwright E2E',event:'pull_request',head_branch:'feature/failure'};
  assert.equal(classifyCompletedAttempt(subject,{total_count:1,jobs:[code]}).disposition,'unsupported-subject');
});

test('classifier workflow subscribes to critical main control-room checks and preserves receipts', () => {
  const workflow=readFileSync(new URL('../.github/workflows/scheduled-failure-classification.yml',import.meta.url),'utf8');
  for (const name of ['Playwright E2E','Verification Core','Documentation Truth','PR Continuity','Control Room Test Ledger']) {
    assert.ok(workflow.includes('- '+name), 'missing workflow_run subscription: '+name);
  }
  assert.match(workflow,/scheduled-failure-classification-receipt-/);
  assert.match(workflow,/artifacts\/scheduled-failure-classification\.json/);
  assert.doesNotMatch(workflow,/contents:\s*write|actions:\s*write/);
});


test('main-only recovery listeners reject PR branches before creating follow-up runs',()=>{
  for (const file of ['scheduled-failure-classification.yml','ai-failure-repair.yml']) {
    const workflow=readFileSync(new URL('../.github/workflows/'+file,import.meta.url),'utf8');
    const subscription=workflow.match(/^  workflow_run:\n(?:    [^\n]*\n|      [^\n]*\n)+/m)?.[0]??'';
    assert.match(subscription,/^    branches:\s*\[main\]\s*$/m,file+' must filter source branch at the event boundary');
    assert.match(subscription,/^    types:\s*\[completed\]\s*$/m);
    assert.match(workflow,/^  pull_request:/m,file+' retains PR contract verification');
    assert.match(workflow,/github\.event\.workflow_run\.head_repository\.full_name == github\.repository/);
    assert.match(workflow,/github\.event\.workflow_run\.head_branch == 'main'/);
  }
});

test('scheduled Main Release Provenance failures receive the non-authorizing classifier contract', () => {
  const subject = {...run, name:'Main Release Provenance', event:'schedule', run_attempt:1};
  const page = {total_count:1,jobs:[{...code,run_attempt:1}]};
  const receipt = classifyCompletedAttempt(subject,page);
  assert.equal(receipt.disposition,'executed-failure-review');
  assert.equal(receipt.mutationAuthorized,false);
  assert.equal(receipt.retryAuthorized,false);
  assert.equal(receipt.mergeAuthorized,false);
  assert.equal(receipt.deploymentVerified,false);
});

test('exact current-main manual Worker Reconcile failure receives only a non-authorizing repair handoff',async()=>{
 const subject={...run,name:'FCR Worker Reconcile',event:'workflow_dispatch',run_attempt:1};
 const page={total_count:1,jobs:[{...code,run_attempt:1,name:'Worker Reconcile Authority and Exact-Head Gate',steps:[{number:1,name:'Preflight public Worker proof access (read-only)',conclusion:'failure'}]}]};
 const read=async path=>path.endsWith('/branches/main')?{name:'main',commit:{sha:subject.head_sha}}:path.includes('/jobs?')?page:subject;
 const a=await readCompletedAttempt({eventRun:subject,read});
 assert.equal(a.disposition,'security-or-authority-review');
 assert.equal(a.handoff.state,'HOLD');
 assert.equal(a.handoff.reason,'protected_worker_reconcile_review');
 assert.equal(a.handoff.route,'FCR Worker Reconcile');
 assert.equal(a.handoff.proposalEligible,false);
 assert.match(a.handoff.fingerprint,/^sha256:[a-f0-9]{64}$/);
 for(const flag of ['mutationAuthorized','retryAuthorized','mergeAuthorized','deployAuthorized'])assert.equal(a.handoff[flag],false);
 assert.equal(a.deploymentVerified,false);
 assert.equal((await readCompletedAttempt({eventRun:subject,read})).handoff.fingerprint,a.handoff.fingerprint);
 const historical=await readCompletedAttempt({eventRun:subject,read:async path=>path.endsWith('/branches/main')?{name:'main',commit:{sha:'b'.repeat(40)}}:path.includes('/jobs?')?page:subject});
 assert.equal(historical.disposition,'historical-head');assert.equal(historical.handoff,undefined);
 for(const changed of [{name:'Other Workflow'},{head_branch:'feature'},{event:'push'},{conclusion:'success'}]){
  const rejected=await readCompletedAttempt({eventRun:{...subject,...changed},read});
  assert.equal(rejected.disposition,'unsupported-subject');
 }
 const workflow=readFileSync(new URL('../.github/workflows/scheduled-failure-classification.yml',import.meta.url),'utf8');
 assert.match(workflow,/^      - FCR Worker Reconcile$/m);
 assert.match(workflow,/github\.event\.workflow_run\.event == 'workflow_dispatch' && github\.event\.workflow_run\.name == 'FCR Worker Reconcile'/);
 assert.match(workflow,/needs\.classify\.result == 'success' && github\.event\.workflow_run\.event != 'workflow_dispatch'/);
 assert.doesNotMatch(workflow,/actions:\s*write|contents:\s*write/);
});
