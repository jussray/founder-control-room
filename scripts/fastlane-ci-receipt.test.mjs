import test from 'node:test';
import assert from 'node:assert/strict';
import { assess, REQUIRED } from './fastlane-ci-receipt.mjs';
const head = 'a'.repeat(40);
const needs = () => Object.fromEntries(REQUIRED.map(id => [id, {result:'success'}]));
const input = (jobs=needs(), extra={}) => ({head, actualHead:head, runId:'123', attempt:'1', jobs, ...extra});
test('complete exact-head successful run produces non-authorizing receipt',()=>{
  const r=assess(input()); assert.equal(r.state,'PASS'); assert.equal(r.jobs.length,11); assert.equal(r.externalExecution,false); assert.equal(r.deploymentVerified,false);
});
for(const state of ['failure','cancelled','skipped','timed_out','neutral','unknown']) test(`${state} is not success`,()=>{
  const jobs=needs(); jobs.test.result=state; const r=assess(input(jobs)); assert.equal(r.state,'BLOCKED'); assert.equal(r.jobs.find(j=>j.id==='test').result,state);
});
test('missing job blocks',()=>{const jobs=needs(); delete jobs.test; assert.equal(assess(input(jobs)).state,'BLOCKED');});
test('unexpected job blocks contract drift',()=>{const jobs=needs(); jobs.extra={result:'success'}; assert.equal(assess(input(jobs)).state,'BLOCKED');});
test('stale checkout blocks even when all jobs pass',()=>assert.equal(assess(input(needs(),{actualHead:'b'.repeat(40)})).state,'BLOCKED'));
test('invalid identity and malformed inputs block',()=>{for(const extra of [{head:'x'},{runId:''},{attempt:'0'},{jobs:null},{jobs:[]}])assert.equal(assess(input(needs(),extra)).state,'BLOCKED');});
test('untrusted job outputs are not retained in receipt',()=>{const jobs=needs(); jobs.test.outputs={secret:'PRIVATE'}; assert.doesNotMatch(JSON.stringify(assess(input(jobs))),/PRIVATE/);});
