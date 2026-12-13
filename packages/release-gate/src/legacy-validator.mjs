// LEGACY (R4) VALIDATOR — RECONSTRUCTION FOR REPRODUCTION ONLY.
//
// The R4 bundle's source was never located in any jussray repository or in
// this workspace (see R5-REPORT.md). This module reconstructs the R4
// acceptance semantics EXACTLY as the R4 continued audit describes them, so
// the four reproduced defects can be demonstrated against the audit's own
// contract before the corrected validator is applied. It is used only by
// tests. Never ship this as a gate.

export function legacyValidateBundle(bundle) {
  const errors = [];
  const repos = bundle.repositories ?? [];

  // R4 behavior: repository count checked against a hardcoded 61.
  if (repos.length !== 61) {
    errors.push({ code: "REPO_COUNT", detail: `expected 61, got ${repos.length}` });
  }

  for (const repo of repos) {
    const rel = repo.release ?? {};
    // R4 defect 2: the bundle's own expectedSha is trusted as the authority.
    // A stale deployed SHA matching a stale expected SHA is accepted.
    if (rel.deployedSha !== rel.expectedSha) {
      errors.push({ code: "SHA_MISMATCH", repo: repo.name });
    }
    // R4 defect 4b: an exemption is accepted on its own claim.
    if (repo.deploymentExemption && rel.deployedSha !== rel.expectedSha) {
      errors.pop();
    }
  }
  // R4 defect 1: service bindings are never cross-checked for shared ownership.
  // R4 defect 3: cutover evidence is not bound to live Worker identity/version,
  // and a missing rollback snapshot does not affect review eligibility.
  // R4 defect 4a: missing provider snapshots are not rejected.
  return { ok: errors.length === 0, errors };
}

export function legacyCutoverEligible(bundle) {
  // R4: presence of a cutover record alone made it eligible for review.
  return Boolean(bundle.cutover);
}
