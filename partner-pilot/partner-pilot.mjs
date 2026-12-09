// Advisory-only. Inputs must originate from a trusted evidence verifier.
export function partnerGate(evidence = {}) {
  const missing = ['agreement', 'tenantIsolation', 'billing', 'support', 'recovery'].filter(k => evidence?.[k] !== true);
  return { state: missing.length ? 'hold' : 'review', missing, canAuthorize: false };
}
