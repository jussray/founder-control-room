import type { ReleaseGate } from './readiness.js';

/**
 * JussPay proof: sandbox checkout + entitlement must be witnessed.
 * Checkout disabled fail-closed is a correct state, not a PASS.
 */
export interface PaymentObservation {
  sandboxCheckoutProven: boolean;
  entitlementProven: boolean;
  duplicateChargePrevented: boolean;
  liveChargesEnabled: boolean;
  headSha: string;
  evidenceId: string;
}

export function paymentGate(head: string, obs: PaymentObservation): ReleaseGate {
  const base = { id: 'jusspay:sandbox-checkout-entitlement', required: true };
  const proven = obs.sandboxCheckoutProven && obs.entitlementProven && obs.duplicateChargePrevented;
  if (!proven) return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  if (obs.headSha !== head || !obs.evidenceId.trim()) {
    return { ...base, status: 'UNKNOWN', verifiedSha: '', evidenceId: '' };
  }
  return { ...base, status: 'PASS', verifiedSha: head, evidenceId: obs.evidenceId };
}
