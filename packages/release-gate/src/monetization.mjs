// Observations must be supplied by independent, trusted readers; this pure
// function cannot authenticate them and never grants release authority.
export function reviewMonetizationEvidence(candidate, live = {}) {
  const valid = typeof candidate?.repository === 'string' && candidate.repository.length > 0 &&
    /^[0-9a-f]{40}$/.test(candidate.sha ?? '') &&
    typeof candidate.zone === 'string' && candidate.zone.length > 0;
  const matches = receipt => valid && receipt?.repository === candidate.repository && receipt.sha === candidate.sha;
  const source = live?.sourcePolicy;
  const provider = live?.provider;
  const runtime = live?.runtime;
  const sourcePolicyPassed = Boolean(matches(source) && source.workflow === 'cloudflare-monetization-gate.yml' && source.conclusion === 'success');
  const providerPassed = Boolean(valid && provider?.zone === candidate.zone &&
    ['sellerEligible', 'resourceRights', 'originValidation', 'publicRoutesFree'].every(key => provider[key] === true));
  const runtimePassed = Boolean(matches(runtime) && runtime.zone === candidate.zone &&
    ['sandboxPaid', 'unpaidRejected', 'forgedRejected', 'noDoubleCharge'].every(key => runtime[key] === true));
  return { sourcePolicyPassed, providerPassed, runtimePassed,
    eligibleForReview: sourcePolicyPassed && providerPassed && runtimePassed,
    authorizesActivation: false };
}
