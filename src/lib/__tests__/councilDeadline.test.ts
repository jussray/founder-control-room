import { describe, expect, it, vi } from 'vitest';
import { councilRoundCountdown, prepareCouncilDeadlineHold, runCouncilRound } from '../councilRound.js';
import { buildOperatorRelayResponse } from '../operatorRelayProviderResult.js';
import type { OperatorRelayAdapter } from '../operatorRelayDispatch.js';
const input = () => ({ goal:'Timed Council review', initiator:'fcr' as const, seed:'A', seats:[{operator:'claude-code' as const, capability:'propose' as const}] });
const blocked: OperatorRelayAdapter = async request => buildOperatorRelayResponse(request,{answer:'blocked',status:'blocked',evidenceRefs:[],completedAt:new Date().toISOString()});
describe('Council deadline',()=>{
  it('shows countdown and clamps expired to zero',()=>{
    expect(councilRoundCountdown(180000,1).countdown).toBe('03:00');
    expect(councilRoundCountdown(180000,180001).expired).toBe(true);
  });
  it('bounds a hung provider and holds uncertain outcome without redispatch',async()=>{
    let calls=0;
    const adapter: OperatorRelayAdapter=async()=>{calls++;return new Promise(()=>{});};
    const row=await runCouncilRound({...input(),roundTimeoutMs:30},{'claude-code':adapter});
    expect(row.transcript.state).toBe('interrupted');
    expect(row.transcript.interruption?.reason).toBe('ROUND_DEADLINE_OUTCOME_UNKNOWN');
    expect(prepareCouncilDeadlineHold(row.transcript)).toMatchObject({verdict:'HOLD',deliveryStatus:'PREPARED_NOT_SENT',authorizesAction:false});
    await expect(runCouncilRound({...input(),resumeFrom:row.transcript},{'claude-code':adapter})).rejects.toThrow(/expired or uncertain/);
    expect(calls).toBe(1);
  });
  it('retains original deadline across a blocked round resume',async()=>{
    const row=await runCouncilRound(input(),{'claude-code':blocked});
    expect(row.transcript.deadline?.deadlineAtMs).toBe((row.transcript.deadline?.startedAtMs ?? 0)+180000);
    await expect(runCouncilRound({...input(),resumeFrom:row.transcript,roundTimeoutMs:900000},{'claude-code':blocked})).rejects.toThrow(/reset/);
    const resumed=await runCouncilRound({...input(),resumeFrom:row.transcript},{'claude-code':blocked});
    expect(resumed.transcript.deadline).toEqual(row.transcript.deadline);
  });
});

// Simulate the existing authority reader only in this isolated unit-test module.
vi.mock('../../switchboard/store.js', () => ({ readEffectiveDesiredState: async () => 'on' }));
