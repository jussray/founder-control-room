import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeHistory,collectHistory} from './observe.mjs';
async function exercise(assert, summarizeHistory, collectHistory) {
  const old='a'.repeat(40),head='b'.repeat(40);
  const fail={id:1,run_attempt:1,head_sha:old,name:'CI',status:'completed',conclusion:'failure'};
  const green={...fail,run_attempt:2,conclusion:'success'};
  const later={...fail,id:2,head_sha:head,conclusion:'success'};
  const r=summarizeHistory(head,[old,head],[fail,green,later]);
  assert(r.historicalNonSuccess.length===1&&r.historicalNonSuccess[0].attempt===1,'failed attempt retained after rerun');
  assert(r.commits[0].state==='ALL_OBSERVED_RUNS_SUCCESS'&&!r.authorizesMerge,'latest success is not release authority');
  const f=summarizeHistory(head,[old,head],[{...later,head_sha:'c'.repeat(40)}]);
  assert(f.coverage==='INCOMPLETE'&&f.commits[1].state==='UNKNOWN_NO_RUNS','foreign run excluded');
  const s=summarizeHistory(head,[head],[{...later,conclusion:'skipped'}]);
  assert(s.commits[0].state==='NON_SUCCESS_OBSERVED','skipped is non-success');
  const d=summarizeHistory(head,[head],[later,{...later,conclusion:'failure'}]);
  assert(d.coverage==='INCOMPLETE','contradictory duplicate detected');
  const p=summarizeHistory(head,[head],[{...later,status:'queued',conclusion:null}]);
  assert(p.commits[0].state==='PENDING_OBSERVED','queued is not green');
  const get=async path=>{
    if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:2};
    if(path.includes('/commits?'))return [{sha:old},{sha:head}];
    if(path.includes('/attempts/1'))return fail;
    if(path.includes(`head_sha=${old}`))return {total_count:1,workflow_runs:[green]};
    if(path.includes(`head_sha=${head}`))return {total_count:1,workflow_runs:[later]};
    throw new Error('unexpected request');
  };
  const x=await collectHistory({repo:'example/repo',pr:7,head,get});
  assert(x.historicalNonSuccess.length===1&&x.coverage==='OBSERVED_SCOPE_ONLY','collector reads original attempt');
  const incomplete=await collectHistory({repo:'example/repo',pr:7,head,get,maxRequests:2});
  assert(incomplete.coverage==='INCOMPLETE'&&!incomplete.authorizesDeployment,'budget cannot hide missing observations');
  let rejected=false;try{await collectHistory({repo:'example/repo',pr:7,head,get:async path=>path.endsWith('/pulls/7')?{head:{sha:old},commits:2}:get(path)});}catch{rejected=true;}
  assert(rejected,'head mismatch rejected');
}
test('exact-head history, rerun retention, non-success and coverage boundaries',async()=>exercise((value,message)=>assert.ok(value,message),summarizeHistory,collectHistory));

const head='b'.repeat(40);
const row=id=>({id,head_sha:head,run_attempt:1,name:'CI',status:'completed',conclusion:'success'});
const first=Array.from({length:100},(_,i)=>row(i+1));
const observe=second=>collectHistory({repo:'example/repo',pr:7,head,get:async path=>{
  if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:1};
  if(path.includes('/commits?'))return [{sha:head}];
  if(path.endsWith('&page=1'))return {total_count:101,workflow_runs:first};
  return second;
}});
test('duplicate provider pages cannot inflate observed coverage',async()=>{
 const result=await observe({total_count:101,workflow_runs:[first[0]]});
 assert.equal(result.coverage,'INCOMPLETE');
 assert(result.gaps.includes(`duplicate_run_page:${head}`));
 assert.equal(result.commits[0].runAttempts.length,100);
});
test('provider count drift remains incomplete even with distinct results',async()=>{
 const result=await observe({total_count:100,workflow_runs:[row(101)]});
 assert.equal(result.coverage,'INCOMPLETE');
 assert(result.gaps.includes(`run_count_changed:${head}`));
});
test('stable unique pages preserve observed scope',async()=>{
 const result=await observe({total_count:101,workflow_runs:[row(101)]});
 assert.equal(result.coverage,'OBSERVED_SCOPE_ONLY');
 assert.equal(result.commits[0].runAttempts.length,101);
 assert.equal(result.authorizesMerge,false);
});

function singleCommitFixture(readRuns) {
  return collectHistory({repo:'example/repo',pr:7,head,get:async path=>{
    if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:1};
    if(path.includes('/commits?'))return [{sha:head}];
    return readRuns();
  }});
}
test('one transient provider failure is retried within the observation budget',async()=>{
  let calls=0;
  const result=await singleCommitFixture(()=>{
    if(++calls===1)throw new Error('github_http_503');
    return {total_count:1,workflow_runs:[row(1)]};
  });
  assert.equal(calls,2);
  assert.equal(result.coverage,'OBSERVED_SCOPE_ONLY');
  assert.equal(result.authorizesMerge,false);
});
test('rate-limit responses are not retried and raw provider messages stay out of receipts',async()=>{
  let calls=0;
  const rate=await singleCommitFixture(()=>{calls++;throw new Error('github_http_429');});
  assert.equal(calls,1);
  assert.equal(rate.coverage,'INCOMPLETE');
  assert.ok(rate.gaps.includes(`observation_cause:github_http_429:${head}`));
  const raw=await singleCommitFixture(()=>{throw new Error('synthetic sensitive provider response');});
  assert.equal(raw.coverage,'INCOMPLETE');
  assert.ok(raw.gaps.includes(`observation_cause:unknown:${head}`));
  assert.doesNotMatch(JSON.stringify(raw),/synthetic sensitive/);
});
test('a repeated transport failure stays incomplete and cannot authorize anything',async()=>{
  let calls=0;
  const result=await singleCommitFixture(()=>{calls++;throw new Error('github_transport_unavailable');});
  assert.equal(calls,2);
  assert.equal(result.coverage,'INCOMPLETE');
  assert.ok(result.gaps.includes(`observation_cause:github_transport_unavailable:${head}`));
  assert.equal(result.authorizesMerge,false);
  assert.equal(result.authorizesDeployment,false);
  assert.equal(result.productionReadinessProven,false);
});

test('default budget covers a long-lived 182-commit PR including prior attempts',async()=>{
  const commits=Array.from({length:182},(_,i)=>(i+1).toString(16).padStart(40,'0'));
  const head=commits.at(-1);
  let requests=0;
  const result=await collectHistory({repo:'example/repo',pr:7,head,get:async path=>{
    requests++;
    if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:commits.length};
    if(path.includes('/commits?')){
      const page=Number(new URL('https://api.github.com'+path).searchParams.get('page'));
      return commits.slice((page-1)*100,page*100).map(sha=>({sha}));
    }
    if(path.includes('/attempts/1'))return {id:1,run_attempt:1,head_sha:commits[0],name:'CI',status:'completed',conclusion:'failure'};
    const sha=new URL('https://api.github.com'+path).searchParams.get('head_sha');
    const index=commits.indexOf(sha);
    assert.ok(index>=0);
    return {total_count:1,workflow_runs:[{id:index+1,run_attempt:index===0?2:1,head_sha:sha,name:'CI',status:'completed',conclusion:'success'}]};
  }});
  assert.equal(result.coverage,'OBSERVED_SCOPE_ONLY');
  assert.equal(result.commits.length,182);
  assert.equal(result.historicalNonSuccess.length,1);
  assert.equal(result.authorizesMerge,false);
  assert.equal(requests,187);
});

test('history stays incomplete beyond the provider commit-list cap',async()=>{
  const result=await collectHistory({repo:'example/repo',pr:7,head,get:async path=>{
    assert.ok(path.endsWith('/pulls/7'));
    return {head:{sha:head},commits:251};
  }});
  assert.equal(result.coverage,'INCOMPLETE');
  assert.ok(result.gaps.includes('commit_budget_exceeded'));
  assert.equal(result.authorizesMerge,false);
});

test('provider rate limits stop collection rather than consuming the remaining budget',async()=>{
  const old='a'.repeat(40);
  let reads=0;
  const result=await collectHistory({repo:'example/repo',pr:7,head,get:async path=>{
    if(path.endsWith('/pulls/7'))return {head:{sha:head},commits:2};
    if(path.includes('/commits?'))return [{sha:old},{sha:head}];
    reads++;
    throw Error('github_http_429');
  }});
  assert.equal(reads,1);
  assert.equal(result.coverage,'INCOMPLETE');
  assert.ok(result.gaps.includes('observation_cause:github_http_429:'+old));
  assert.equal(result.authorizesMerge,false);
});
