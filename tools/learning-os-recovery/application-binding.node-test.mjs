import test from 'node:test';
import assert from 'node:assert/strict';
import { applyBoundLearning } from '../../src/learning-os/applicationBinding.ts';

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const input = () => ({ learningId:id(1), originMissionId:id(2), targetMissionId:id(3), executionId:id(4), outcomeId:id(5), originDomain:'ci', targetDomain:'ci', howApplied:'Verified reuse in another mission' });
const transport = () => {
  const calls=[];
  return {calls,rpc:async (name,args)=>{calls.push({name,args});return {data:{id:id(1),state:'APPLIED'},error:null};}};
};
test('application binds intended target mission and exact outcome to one RPC', async()=>{
  const t=transport();const x=input();assert.equal(await applyBoundLearning(x,t.rpc),'APPLIED');
  assert.deepEqual(t.calls,[{name:'learning_apply_verified_bound',args:{p_learning_id:x.learningId,p_expected_state:'RETAINED',p_execution_id:x.executionId,p_outcome_id:x.outcomeId,p_expected_target_mission_id:x.targetMissionId,p_target_domain:'ci',p_how_applied:x.howApplied,p_cross_domain_reason:null,p_founder_permission_id:null}}]);
});
test('same mission, malformed target and extraneous same-domain approval are rejected before transport',async()=>{
  for(const delta of [{targetMissionId:id(2)},{targetMissionId:'bad'},{permissionId:id(6)},{crossDomainReason:'unnecessary authority'}]){
    const t=transport();await assert.rejects(()=>applyBoundLearning({...input(),...delta},t.rpc));assert.equal(t.calls.length,0);
  }
});
test('cross-domain application requires a scoped permission reference and meaningful reason',async()=>{
  const t=transport();await assert.rejects(()=>applyBoundLearning({...input(),targetDomain:'runtime'},t.rpc),/CROSS_DOMAIN/);assert.equal(t.calls.length,0);
  const x={...input(),targetDomain:'runtime',permissionId:id(6),crossDomainReason:'Same observed failure in runtime'};
  await applyBoundLearning(x,t.rpc);assert.equal(t.calls[0].args.p_founder_permission_id,id(6));assert.equal(t.calls[0].args.p_expected_target_mission_id,id(3));
});
test('wrong lesson, stale state and transport failure cannot become application proof',async()=>{
  for(const data of [{id:id(9),state:'APPLIED'},{id:id(1),state:'RETAINED'},null])await assert.rejects(()=>applyBoundLearning(input(),async()=>({data,error:null})),/RECEIPT_MISMATCH/);
  await assert.rejects(()=>applyBoundLearning(input(),async()=>({data:{id:id(1),state:'APPLIED'},error:{message:'synthetic private error'}})),e=>e.message==='LEARNING_APPLY_DENIED');
});
