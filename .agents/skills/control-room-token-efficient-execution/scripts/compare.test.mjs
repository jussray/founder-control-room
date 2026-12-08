import test from 'node:test';
import assert from 'node:assert/strict';
import { compare } from './compare.mjs';
const fixture = () => ({
  source: 'synthetic', task_class: 'debug', fixture_revision: 'fixture-1', rubric_revision: 'rubric-1', cache_state: 'cold', conditions_revision: 'conditions-1',
  baseline: {provider:'host-a',model_version:'model-1',skill_revision:'v1.2'},
  candidate: {provider:'host-a',model_version:'model-1',skill_revision:'v1.3'},
  tasks: ['a','b'].flatMap(pair_id => ['baseline','candidate'].map(variant => ({pair_id,variant,attempts:[{tokens:variant==='baseline'?100:40},{tokens:10}], elapsed_ms:variant==='baseline'?1000:800, first_useful_ms:400, success:true, quality_pass:true, mandatory_gates_pass:true})))
});
test('includes every attempt and computes matched savings',()=>{const r=compare(fixture());assert.equal(r.baseline.tokens_per_accepted,110);assert.equal(r.candidate.tokens_per_accepted,50);assert.ok(Math.abs(r.token_savings_pct-54.5454545)<1e-6);assert.equal(r.completion_latency_savings_pct,20);assert.equal(r.synthetic,true);assert.equal(r.promotion_authorized,false)});
test('rejects missing or duplicate matched variants',()=>{const x=fixture();x.tasks.pop();assert.throws(()=>compare(x),/pair/);const y=fixture();y.tasks.push(y.tasks[0]);assert.throws(()=>compare(y),/duplicate/)});
test('rejects unknown tokens rather than assuming zero',()=>{const x=fixture();x.tasks[0].attempts[0].tokens=null;assert.throws(()=>compare(x),/tokens/)});
test('rejects invalid times and empty attempts',()=>{const x=fixture();x.tasks[0].first_useful_ms=1001;assert.throws(()=>compare(x),/first_useful/);const y=fixture();y.tasks[0].attempts=[];assert.throws(()=>compare(y),/attempts/)});
test('failed attempts count and blocked gates prevent comparison claim',()=>{const x=fixture();x.tasks[1].mandatory_gates_pass=false;const r=compare(x);assert.equal(r.candidate.tokens_total,100);assert.equal(r.candidate.accepted,1);assert.equal(r.token_savings_pct,null);assert.equal(r.completion_latency_savings_pct,null)});
test('zero denominator cannot claim savings',()=>{const x=fixture();for(const row of x.tasks.filter(x=>x.variant==='baseline'))for(const a of row.attempts)a.tokens=0;assert.equal(compare(x).token_savings_pct,null)});
test('rejects unexpected payloads and invalid numeric values',()=>{const x=fixture();x.tasks[0].prompt='secret';assert.throws(()=>compare(x),/fields/);const y=fixture();y.tasks[0].attempts[0].tokens=-1;assert.throws(()=>compare(y),/tokens/)});
test('incomplete tasks retain elapsed and tokens without claiming verified speed',()=>{const x=fixture();x.tasks[1].success=false;x.tasks[1].quality_pass=false;x.tasks[1].first_useful_ms=null;const r=compare(x);assert.equal(r.candidate.incomplete,1);assert.equal(r.candidate.tokens_total,100);assert.equal(r.completion_latency_savings_pct,null)});
