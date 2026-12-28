import { describe, expect, it, vi } from 'vitest';
import { createChiefCapabilityPlanPreview } from '../chiefCapabilityPlanRpc.js';

const RELEASE_SHA = 'a'.repeat(40);
const RPC_CONTRACT = 'juss-v10/chief-fcr-rpc@v1';
const PLAN_CONTRACT = 'juss-v10/capability-plan@v1';

function binding(overrides: Record<string, unknown> = {}) {
  return {
    version: vi.fn(async () => ({
      ok: true,
      service: 'chief-ai',
      rpcContract: RPC_CONTRACT,
      capabilityPlanContract: PLAN_CONTRACT,
      releaseSha: RELEASE_SHA,
    })),
    createCapabilityPlan: vi.fn(async () => ({
      ok: true,
      status: 200,
      service: 'chief-ai',
      rpcContract: RPC_CONTRACT,
      capabilityPlanContract: PLAN_CONTRACT,
      releaseSha: RELEASE_SHA,
      result: {
        data: {
          capabilityPlan: {
            contract: PLAN_CONTRACT,
            selectedBy: 'chief-ai-machine',
            planHash: 'b'.repeat(64),
          },
          governanceBoundary: {
            executionAuthorized: false,
            founderApprovalRequired: true,
          },
        },
        error: null,
      },
    })),
    ingestBipEvidence: vi.fn(async () => { throw new Error('Unexpected Bip evidence RPC'); }),
    ...overrides,
  };
}

describe('FCR to standalone Chief capability-plan RPC', () => {
  it('checks the baked Chief identity and returns a non-authorizing proposal', async () => {
    const chief = binding();
    const proposal = { goalPlan: { goal: 'Review exact-head evidence' } };
    const preview = createChiefCapabilityPlanPreview(chief);

    const result = await preview(proposal);

    expect(chief.version).toHaveBeenCalledTimes(1);
    expect(chief.createCapabilityPlan).toHaveBeenCalledWith(proposal);
    expect(result).toMatchObject({
      service: 'chief-ai',
      releaseSha: RELEASE_SHA,
      result: {
        data: {
          capabilityPlan: { selectedBy: 'chief-ai-machine' },
          governanceBoundary: {
            executionAuthorized: false,
            founderApprovalRequired: true,
          },
        },
      },
    });
  });

  it('fails closed when the paired Chief RPC contract is stale', async () => {
    const chief = binding({
      version: vi.fn(async () => ({
        ok: true,
        service: 'chief-ai',
        rpcContract: 'juss-v9/chief-fcr-rpc@v1',
        capabilityPlanContract: PLAN_CONTRACT,
        releaseSha: RELEASE_SHA,
      })),
    });
    const preview = createChiefCapabilityPlanPreview(chief);

    await expect(preview({})).rejects.toThrow('chief_rpc_identity_or_contract_unverified');
    expect(chief.createCapabilityPlan).not.toHaveBeenCalled();
  });

  it('fails closed when the capability plan response comes from a different release', async () => {
    const chief = binding({
      createCapabilityPlan: vi.fn(async () => ({
        ok: true,
        status: 200,
        service: 'chief-ai',
        rpcContract: RPC_CONTRACT,
        capabilityPlanContract: PLAN_CONTRACT,
        releaseSha: 'c'.repeat(40),
        result: {},
      })),
    });
    const preview = createChiefCapabilityPlanPreview(chief);

    await expect(preview({})).rejects.toThrow('chief_capability_plan_rpc_rejected_or_release_drifted');
  });

  it('rejects an authorizing or malformed Chief response', async () => {
    const chief = binding({
      createCapabilityPlan: vi.fn(async () => ({
        ok: true,
        status: 200,
        service: 'chief-ai',
        rpcContract: RPC_CONTRACT,
        capabilityPlanContract: PLAN_CONTRACT,
        releaseSha: RELEASE_SHA,
        result: {
          data: {
            capabilityPlan: {
              contract: PLAN_CONTRACT,
              selectedBy: 'chief-ai-machine',
              planHash: 'b'.repeat(64),
            },
            governanceBoundary: {
              executionAuthorized: true,
              founderApprovalRequired: true,
            },
          },
          error: null,
        },
      })),
    });
    const preview = createChiefCapabilityPlanPreview(chief);

    await expect(preview({})).rejects.toThrow('chief_capability_plan_payload_invalid_or_authorizing');
  });
});
