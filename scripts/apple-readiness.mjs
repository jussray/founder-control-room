// Standalone product identities; this registry confers no execution authority.
export const products = Object.freeze(Object.fromEntries([
  ['fcr', 'founder-control-room', 'foundercontrolroom.org', 'governance', 'existing-mobile-client'],
  ['promptos', 'promptos', 'promptos.jussco.company', 'instruction-governance', 'native-client-required'],
  ['medusa', 'medusa', 'medusa.jussco.company', 'decision-scrutiny', 'runtime-required'],
  ['notes', 'juss-co-ai-studio', 'notes.jussco.company', 'field-notes', 'native-client-required'],
  ['sarissa', 'sarissa', 'sarissa.jussco.company', 'defensive-planning', 'runtime-required'],
  ['aegis', 'aegis', 'aegis.jussco.company', 'defensive-review', 'runtime-required'],
  ['protect', 'juss-protect-me', 'protect.jussco.company', 'personal-protection', 'native-client-required'],
  ['protect2', 'juss-protect-me-2', 'protect2.jussco.company', 'repository-protection', 'native-client-required'],
  ['chief', 'chief-ai-machine', 'chief.jussco.company', 'executive-intelligence', 'native-client-required'],
  ['sol', 'solcontinuity', 'sol.jussco.company', 'continuity', 'native-client-required'],
  ['sekretbip', 'Sekret-Bip', 'sekretbip.net', 'teen-family-wellness', 'existing-mobile-client'],
  ['truthweaver', 'truth-weaver', 'truthweaver.jussco.company', 'truth-analysis', 'native-client-required'],
].map(([id, repo, domain, role, carrier]) => [id, Object.freeze({ id, repo: `jussray/${repo}`, domain, role, carrier })])));

// A supplied receipt is a candidate reference, not independently verified evidence.
export function assessAppleReadiness(id, evidence = {}) {
  if (!Object.hasOwn(products, id)) throw new Error('unknown_product');
  const product = products[id];
  const gates = ['dns', 'appleDomain', 'developerRegistration', 'nativeBuild', 'deviceTest', 'storeApproval'];
  const receipts = Object.fromEntries(gates.map(gate => {
    const r = Object.hasOwn(evidence, gate) ? evidence[gate] : null;
    const matched = r && r.product === id && r.domain === product.domain && typeof r.reference === 'string' && r.reference.trim().length > 0;
    return [gate, matched ? 'receipt_supplied_unverified' : 'missing'];
  }));
  return { product, receipts, needsVerification: gates, canAuthorize: false, storeReady: false };
}
