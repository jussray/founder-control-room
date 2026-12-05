import assert from 'node:assert/strict';
import test from 'node:test';
import {readScheduledRetryEvidence} from './scheduled-failure-classification-readback.mjs';

const repo = 'jussray/founder-control-room';
const branch = '/repos/' + repo + '/branches/main';
const attempts = '/repos/' + repo + '/actions/runs/37/attempts/';
const jobPath = attempts + '2/jobs?per_page=100';
const sha = 'c'.repeat(40);
const timestamp = minute => '2026-12-01T08:' + minute + ':00Z';
function fixture() {
  const failure = {head_repository:{full_name:repo},head_branch:'main',event:'schedule',status:'completed',
    head_sha:sha,id:37,workflow_id:21,run_attempt:1,name:'Juss & Co portfolio evidence sync',
    conclusion:'failure',run_started_at:timestamp('01'),updated_at:timestamp('05')};
  const recovery = {...failure,run_attempt:2,conclusion:'success',run_started_at:timestamp('06'),updated_at:timestamp('10')};
  const job = {name:'Observe aggregate portfolio evidence (read-only)',run_id:37,run_attempt:2,head_sha:sha,
    status:'completed',conclusion:'success',completed_at:timestamp('09')};
  const values = new Map([[branch,{name:'main',commit:{sha}}],[attempts+'1',failure],[attempts+'2',recovery],
    [jobPath,{total_count:1,jobs:[job]}]]);
  const paths=[];
  const read = async path => {
    paths.push(path);
    if (!values.has(path)) throw Error('unexpected path');
    return values.get(path);
  };
  return {failure,recovery,job,values,paths,read,args:{eventRun:{...recovery},read,clock:()=>Date.parse(timestamp('11'))}};
}
test('exact readbacks establish only workflow retry evidence',async()=>{
  const f=fixture();
  const result=await readScheduledRetryEvidence(f.args);
  assert.equal(result.recovery,'verified_workflow_recovery');
  assert.equal(result.issueClosureAuthorized,false);
  assert.equal(result.mutationAuthorized,false);
  assert.deepEqual(f.paths,[branch,attempts+'1',attempts+'2',jobPath,branch]);
});
test('unknown workflow and first attempt never make a provider call',async()=>{
  const f=fixture();
  for(const override of [{name:'another workflow'},{run_attempt:1},{id:'37?override=1'}]) {
    const result=await readScheduledRetryEvidence({...f.args,eventRun:{...f.args.eventRun,...override}});
    assert.equal(result.reason,'unsupported_recovery_event');
  }
  assert.deepEqual(f.paths,[]);
});
test('a provider response for another attempt or workflow cannot pass',async()=>{
  const f=fixture();f.failure.workflow_id++;
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'attempt_readback_mismatch');
});
test('incomplete jobs fail closed',async()=>{
  const f=fixture();f.values.get(jobPath).total_count=101;
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'job_readback_incomplete');
});
test('a skipped required job cannot pass',async()=>{
  const f=fixture();f.job.conclusion='skipped';
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'required_job_not_successful');
});
test('branch movement after jobs were fetched cannot pass',async()=>{
  const f=fixture();let reads=0;
  f.args.read=async path=> path===branch && ++reads===2 ? {name:'main',commit:{sha:'d'.repeat(40)}} : f.read(path);
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'current_head_not_verified');
});
test('unavailable readback stays unverified with no provider error text',async()=>{
  const f=fixture();f.values.delete(attempts+'1');
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'provider_readback_unavailable');
});
test('attempt-scoped jobs may omit the attempt but cannot contradict it',async()=>{
  const f=fixture();delete f.job.run_attempt;
  assert.equal((await readScheduledRetryEvidence(f.args)).recovery,'verified_workflow_recovery');
  f.job.run_attempt=1;
  assert.equal((await readScheduledRetryEvidence(f.args)).reason,'job_evidence_incomplete');
});
