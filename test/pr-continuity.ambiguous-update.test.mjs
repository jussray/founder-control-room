import test from 'node:test';
import assert from 'node:assert/strict';
import {observeAmbiguousUpdate} from '../scripts/pr-continuity-ambiguous-update.mjs';
const before='a'.repeat(40), after='b'.repeat(40);
const snapshot=(headSha,status)=>({headSha,status});
function fixture(observations){
  let reads=0, guards=0;const waits=[];
  return {options:{before,providerStatus:502,observe:async()=>{const value=observations[reads++];if(value instanceof Error)throw value;return value;},assertGeneration:async()=>{guards++;},wait:async ms=>{waits.push(ms);}},counts:()=>({reads,guards,waits})};
}
test('ambiguous PUT is reconciled by bounded reads of a changed current head',async()=>{
  const f=fixture([snapshot(before,'behind'),snapshot(after,'ahead')]);
  assert.deepEqual(await observeAmbiguousUpdate(f.options),snapshot(after,'ahead'));
  assert.deepEqual(f.counts(),{reads:2,guards:4,waits:[2000,2000]});
});
test('unconfirmed writes preserve provider failure and never count as current',async()=>{
  const f=fixture(Array.from({length:15},()=>snapshot(before,'identical')));
  await assert.rejects(observeAmbiguousUpdate(f.options),/GITHUB_API_502: ambiguous branch update not verified/);
  assert.equal(f.counts().reads,15);
});
test('root movement during observation invalidates apparent recovery',async()=>{
  const f=fixture([snapshot(after,'ahead')]);let guards=0;
  f.options.assertGeneration=async()=>{if(++guards===2)throw Error('ROLLOVER_GENERATION_MOVED');};
  await assert.rejects(observeAmbiguousUpdate(f.options),/ROLLOVER_GENERATION_MOVED/);
});
test('failed observation preserves original ambiguous-write status',async()=>{
  const f=fixture([Error('read failure')]);
  await assert.rejects(observeAmbiguousUpdate(f.options),/GITHUB_API_502: ambiguous branch update not verified/);
  assert.equal(f.counts().reads,1);
});
test('malformed or stale observed head cannot become proof',async()=>{
  const f=fixture([snapshot('not-a-sha','ahead'),snapshot(after,'diverged'),snapshot(after,'identical')]);
  assert.deepEqual(await observeAmbiguousUpdate(f.options),snapshot(after,'identical'));
  assert.equal(f.counts().reads,3);
});
