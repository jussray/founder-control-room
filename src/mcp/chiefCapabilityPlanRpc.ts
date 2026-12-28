import type { ChiefAiEvidenceServiceBinding } from '../worker/handler.js';

const FULL_SHA = /^[0-9a-f]{40}$/i;
const HASH = /^[0-9a-f]{64}$/i;
const RPC_CONTRACT = 'juss-v10/chief-fcr-rpc@v1';
const PLAN_CONTRACT = 'juss-v10/capability-plan@v1';

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

/**
 * Build the proposal-only Chief capability-plan adapter over Cloudflare's
 * private same-account service binding. Both sides must identify the same
 * baked Chief artifact; public URL fallbacks are deliberately not used when
 * the production binding is supplied.
 */
export function createChiefCapabilityPlanPreview(
  binding: ChiefAiEvidenceServiceBinding,
): (proposal: Record<string, unknown>) => Promise<unknown> {
  return async (proposal) => {
    const version = record(await binding.version());
    const releaseSha = typeof version.releaseSha === 'string' ? version.releaseSha.trim().toLowerCase() : '';

    if (
      version.ok !== true
      || version.service !== 'chief-ai'
      || version.rpcContract !== RPC_CONTRACT
      || version.capabilityPlanContract !== PLAN_CONTRACT
      || !FULL_SHA.test(releaseSha)
    ) {
      throw new Error('chief_rpc_identity_or_contract_unverified');
    }

    const response = record(await binding.createCapabilityPlan(proposal));
    if (
      response.ok !== true
      || response.status !== 200
      || response.service !== 'chief-ai'
      || response.rpcContract !== RPC_CONTRACT
      || response.capabilityPlanContract !== PLAN_CONTRACT
      || typeof response.releaseSha !== 'string'
      || response.releaseSha.trim().toLowerCase() !== releaseSha
    ) {
      throw new Error('chief_capability_plan_rpc_rejected_or_release_drifted');
    }

    const payload = record(response.result);
    const data = record(payload.data);
    const plan = record(data.capabilityPlan);
    const governance = record(data.governanceBoundary);
    if (
      payload.error !== null
      || plan.contract !== PLAN_CONTRACT
      || plan.selectedBy !== 'chief-ai-machine'
      || typeof plan.planHash !== 'string'
      || !HASH.test(plan.planHash)
      || governance.executionAuthorized !== false
      || governance.founderApprovalRequired !== true
    ) {
      throw new Error('chief_capability_plan_payload_invalid_or_authorizing');
    }

    return response;
  };
}
