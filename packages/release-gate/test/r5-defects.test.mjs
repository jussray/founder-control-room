// R5 regression suite. Each defect test does three things:
//   1. REPRODUCE — the reconstructed R4 (legacy) validator ACCEPTS the defect.
//   2. FIX CHECK — the corrected R5 validator REJECTS it with the named code.
//   3. BASELINE — the clean fixture passes the R5 validator.
// A test here failing means the defect class is alive again (never-fail-twice).

import { test } from "node:test";
import assert from "node:assert/strict";
import { legacyValidateBundle, legacyCutoverEligible } from "../src/legacy-validator.mjs";
import {
  validateBundle,
  validateServiceBindingOwnership,
  validateReleaseSha,
  cutoverEligibility,
  validateSnapshotsAndExemptions,
  validateInventory,
} from "../src/validator.mjs";
import { cleanBundle, cleanLive, clone } from "./fixture.mjs";

// The legacy validator demanded exactly 61 repos; pad the fixture to 61 so
// legacy reproductions isolate the defect under test, not the count check.
function padTo61(bundle) {
  const b = clone(bundle);
  while (b.repositories.length < 61) {
    const i = b.repositories.length;
    b.repositories.push({
      name: `pad-${i}`,
      serviceBindings: [`svc-pad-${i}`],
      release: { deployedSha: `sha-${i}`, expectedSha: `sha-${i}` },
    });
  }
  return b;
}

test("baseline: clean bundle passes the R5 validator", () => {
  const r = validateBundle(cleanBundle(), cleanLive());
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.cutover.eligible, true);
});

test("baseline: clean bundle has no binding, sha, snapshot, or inventory errors", () => {
  const b = cleanBundle();
  const live = cleanLive();
  assert.deepEqual(validateServiceBindingOwnership(b), []);
  assert.deepEqual(validateSnapshotsAndExemptions(b, live), []);
  assert.deepEqual(validateInventory(b, live), []);
  for (const repo of b.repositories) assert.deepEqual(validateReleaseSha(repo, live), []);
});

// ---- Defect 1: shared service binding ------------------------------------
test("GUARD defect-1: two repositories sharing one service binding are rejected", () => {
  const defect = cleanBundle();
  defect.repositories[1].serviceBindings = ["svc-alpha"]; // beta claims alpha's binding

  const legacy = legacyValidateBundle(padTo61(defect));
  assert.equal(legacy.ok, true, "reproduction: R4 accepted the shared binding");

  const errors = validateServiceBindingOwnership(defect);
  assert.ok(errors.some((e) => e.code === "BINDING_SHARED"), "R5 must reject with BINDING_SHARED");
  assert.equal(validateBundle(defect, cleanLive()).ok, false);
});

// ---- Defect 2: stale SHA matching stale expected SHA ----------------------
test("GUARD defect-2: stale deployed SHA matching stale expected SHA is rejected", () => {
  const defect = cleanBundle();
  defect.repositories[0].release = { deployedSha: "stale999", expectedSha: "stale999" };
  const live = cleanLive(); // independently approved SHA stays aaa111

  const legacy = legacyValidateBundle(padTo61(defect));
  assert.equal(legacy.ok, true, "reproduction: R4 accepted stale==stale");

  const errors = validateReleaseSha(defect.repositories[0], live);
  assert.ok(errors.some((e) => e.code === "SHA_MISMATCH_LIVE"), "R5 must reject against the live approved SHA");
});

test("GUARD defect-2b: a bundle-sourced approved SHA is rejected as self-attested", () => {
  const live = cleanLive();
  live.approvedReleases.alpha = { sha: "aaa111", source: "bundle", observedAt: "2026-12-02T00:00:00Z" };
  const errors = validateReleaseSha(cleanBundle().repositories[0], live);
  assert.ok(errors.some((e) => e.code === "SHA_SELF_ATTESTED"));
});

test("GUARD defect-2c: no independent approved SHA on record is rejected", () => {
  const live = cleanLive();
  delete live.approvedReleases.beta;
  const errors = validateReleaseSha(cleanBundle().repositories[1], live);
  assert.ok(errors.some((e) => e.code === "SHA_NOT_INDEPENDENTLY_ESTABLISHED"));
});

// ---- Defect 3: cutover evidence not bound to Worker identity/version -----
test("GUARD defect-3: wrong Worker identity makes the cutover ineligible", () => {
  const defect = cleanBundle();
  defect.cutover.workerId = "w-WRONG";
  assert.equal(legacyCutoverEligible(defect), true, "reproduction: R4 deemed it eligible");
  const r = cutoverEligibility(defect, cleanLive());
  assert.equal(r.eligible, false);
  assert.ok(r.reasons.some((x) => x.startsWith("WORKER_IDENTITY_MISMATCH")));
});

test("GUARD defect-3b: wrong Worker version makes the cutover ineligible", () => {
  const defect = cleanBundle();
  defect.cutover.workerVersion = "v0-old";
  const r = cutoverEligibility(defect, cleanLive());
  assert.equal(r.eligible, false);
  assert.ok(r.reasons.some((x) => x.startsWith("WORKER_VERSION_MISMATCH")));
});

test("GUARD defect-3c: missing rollback snapshot makes the cutover ineligible", () => {
  const defect = cleanBundle();
  delete defect.cutover.rollbackSnapshot;
  assert.equal(legacyCutoverEligible(defect), true, "reproduction: R4 deemed it eligible");
  const r = cutoverEligibility(defect, cleanLive());
  assert.equal(r.eligible, false);
  assert.ok(r.reasons.includes("ROLLBACK_SNAPSHOT_MISSING"));
});

// ---- Defect 4: missing snapshots + unverified exemptions ------------------
test("GUARD defect-4: a missing provider snapshot is rejected", () => {
  const defect = cleanBundle();
  delete defect.providerSnapshots.supabase;
  const legacy = legacyValidateBundle(padTo61(defect));
  assert.equal(legacy.ok, true, "reproduction: R4 accepted the missing snapshot");
  const errors = validateSnapshotsAndExemptions(defect, cleanLive());
  assert.ok(errors.some((e) => e.code === "SNAPSHOT_MISSING"));
});

test("GUARD defect-4b: a stale provider snapshot is rejected", () => {
  const defect = cleanBundle();
  defect.providerSnapshots.github = { hash: "gh-OLD" };
  const errors = validateSnapshotsAndExemptions(defect, cleanLive());
  assert.ok(errors.some((e) => e.code === "SNAPSHOT_STALE"));
});

test("GUARD defect-4c: an unverified deployment exemption is rejected", () => {
  const defect = cleanBundle();
  defect.repositories[0].release = { deployedSha: "zzz000", expectedSha: "aaa111" };
  defect.repositories[0].deploymentExemption = { reason: "trust me" };
  const errors = validateSnapshotsAndExemptions(defect, cleanLive());
  assert.ok(errors.some((e) => e.code === "EXEMPTION_UNVERIFIED"));
  // And the exemption does not rescue the SHA mismatch either.
  assert.equal(validateBundle(defect, cleanLive()).ok, false);
});

test("verified exemption with independent evidence is admitted (but SHA still binds)", () => {
  const b = cleanBundle();
  b.repositories[0].deploymentExemption = {
    reason: "documented",
    verifiedBy: "independent-audit",
    evidenceHash: "ev-1",
    evidenceSource: "cloudflare-live-read",
  };
  const errors = validateSnapshotsAndExemptions(b, cleanLive());
  assert.ok(!errors.some((e) => e.code === "EXEMPTION_UNVERIFIED"));
});

// ---- Fix 5: no hardcoded repository count ---------------------------------
test("GUARD fix-5: inventory is derived from the live source, never a literal count", () => {
  const b = cleanBundle(); // 2 repos — legacy would fail this on count alone
  assert.equal(legacyValidateBundle(b).ok, false, "legacy hardcode rejects a valid 2-repo world");
  assert.deepEqual(validateInventory(b, cleanLive()), [], "R5 derives the count from live inventory");

  const drift = cleanBundle();
  drift.repositories.push({ name: "ghost", serviceBindings: [], release: {} });
  const errors = validateInventory(drift, cleanLive());
  assert.ok(errors.some((e) => e.code === "REPO_NOT_LIVE" && e.repo === "ghost"));
});
