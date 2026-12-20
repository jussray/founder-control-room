import type { ReleaseGate } from './readiness.js';

/** Merged is not deployed: production identity must equal the exact head. */
export interface DeploymentObservation {
  productionSha: string | null;
  observedAt: string | null;
  evidenceId: string;
}

export function deploymentGate(head: string, obs: DeploymentObservation): ReleaseGate {
  const base = { id: 'cloudflare:deployed-version', required: true };
  if (!obs.productionSha) {
    return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  }
  if (obs.productionSha !== head) {
    return { ...base, status: 'FAIL', verifiedSha: obs.productionSha, evidenceId: obs.evidenceId };
  }
  if (!obs.observedAt || !obs.evidenceId.trim()) {
    return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  }
  return { ...base, status: 'PASS', verifiedSha: head, evidenceId: obs.evidenceId };
}
