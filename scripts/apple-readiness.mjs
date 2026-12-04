// Standalone product identities; this registry confers no execution authority.
export const products = Object.freeze(Object.fromEntries([
  ['fcr', 'founder-control-room', 'foundercontrolroom.org', 'governance', 'existing-mobile-client'],
  ['promptos', 'promptos', 'promptos.jussco.company', 'instruction-governance', 'native-client-required'],
  ['medusa', 'medusa', 'medusa.jussco.company', 'decision-scrutiny', 'native-source-candidate'],
  ['notes', 'juss-co-ai-studio', 'notes.jussco.company', 'field-notes', 'native-source-candidate'],
  ['sarissa', 'sarissa', 'sarissa.jussco.company', 'defensive-planning', 'native-source-candidate'],
  ['aegis', 'aegis', 'aegis.jussco.company', 'defensive-review', 'native-source-candidate'],
  ['protect', 'juss-protect-me', 'protect.jussco.company', 'personal-protection', 'native-source-candidate'],
  ['protect2', 'juss-protect-me-2', 'protect2.jussco.company', 'repository-protection', 'native-source-candidate'],
  ['chief', 'chief-ai-machine', 'chief.jussco.company', 'executive-intelligence', 'native-source-candidate'],
  ['sol', 'solcontinuity', 'sol.jussco.company', 'continuity', 'native-source-candidate'],
  ['sekretbip', 'Sekret-Bip', 'sekretbip.net', 'teen-family-wellness', 'existing-mobile-client'],
  ['truthweaver', 'truth-weaver', 'truthweaver.jussco.company', 'truth-analysis', 'native-source-candidate'],
].map(([id, repo, domain, role, carrier]) => [id, Object.freeze({ id, repo: `jussray/${repo}`, domain, role, carrier })])));

// Historical GitHub workflow observations, independently read on 2026-12-03.
// A successful scoped run is not a current branch, deployment, signed build, or release attestation.
export const developmentObservations = Object.freeze(Object.fromEntries([
  ["fcr","b9b5f94718d5f1e80878062c99c81237b2b78b42",47201897080,"native-source"],
  ["promptos","75a538402ecac4da0238726692161f54936d2a7d",47210257122,"authentication-contract"],
  ["medusa","d4093025cba60dfbfc41188b197026ab998284e4",47215176079,"native-source"],
  ["notes","99074f7f60470f59f5d6ed0cbd430f8419127a88",47229966862,"native-source"],
  ["sarissa","6f428c7bf59f9a06188504225a90a544ccdc7129",47216450322,"native-source"],
  ["aegis","f1b4cf8ab2680a9ac02dac0e0d0014a9a72f280b",47217117606,"native-source"],
  ["protect","b9645222f7db35233ab5235426e4514975b26723",47230155336,"native-source"],
  ["protect2","394ee1fcff21c2cdef49d9a70bf9cf45e11aaffe",47230908331,"native-source"],
  ["chief","5ef9394cd1d71ee5ef33030fbbc86989b1d88f33",47183436358,"native-source"],
  ["sol","fa517c09ac61d64a7666a81ae6edbfa4b6e06785",47212189344,"native-source"],
  ["sekretbip","a5ec6e353fc526017b65614fe07df14e6bbd04c4",47183031915,"store-contract"],
  ["truthweaver","0b9693a74e353404ed6610f447eda37eba85d7fd",47210134815,"native-source"],
].map(([id, sha, runId, scope]) => [id, Object.freeze({
  product: id, repo: products[id].repo, domain: products[id].domain,
  sha, runId, scope, conclusion: 'success', observedOn: '2026-12-03',
  reference: `https://github.com/${products[id].repo}/actions/runs/${runId}`,
})])));

// Matching a supplied subject does not authenticate that subject or refresh a historical receipt.
export function describeDevelopmentEvidence(id, subject = {}) {
  if (!Object.hasOwn(products, id)) throw new Error('unknown_product');
  const observation = developmentObservations[id];
  const supplied = subject && typeof subject === 'object';
  const matches = supplied && subject.repo === observation.repo &&
    subject.domain === observation.domain && subject.sha === observation.sha;
  return {
    observation,
    subjectMatch: matches ? 'supplied_subject_matches_historical_receipt' : 'unconfirmed_or_different',
    currentHeadVerified: false, signedBuildVerified: false, productionVerified: false, canAuthorize: false,
  };
}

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
  return { product, receipts, needsVerification: gates, development: describeDevelopmentEvidence(id), canAuthorize: false, storeReady: false };
}
