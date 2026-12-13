import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assessFreshness,
  computeEvidenceHash,
  createReceipt,
  validateReceipt,
} from "../src/receipt.mjs";

const BASE = {
  application: "founder-control-room",
  repository: "jussray/founder-control-room",
  commitSHA: "99bd2e1b1205b4cbcf62d11602f496124ba2eb25",
  criterion: "inventory",
  observedAt: "2026-12-02T11:30:00.000Z",
  evidenceSource: "unit-test fixture",
  status: "VERIFIED",
};

test("a valid receipt passes validation", () => {
  const receipt = createReceipt(BASE);
  assert.equal(receipt.authorizationGranted, false);
  assert.match(receipt.evidenceHash, /^[0-9a-f]{64}$/);
  assert.deepEqual(validateReceipt(receipt), { valid: true, errors: [] });
});

test("authorizationGranted:true is refused at issuance", () => {
  assert.throws(
    () => createReceipt({ ...BASE, authorizationGranted: true }),
    (err) => err.code === "NON_AUTHORIZING_VIOLATION"
  );
});

test("authorizationGranted:true is rejected at validation even with a matching hash", () => {
  // A hostile producer who recomputes the hash over a granting receipt
  // still fails: the invariant is checked independently of the hash.
  const content = { ...BASE, authorizationGranted: true };
  const receipt = { ...content, evidenceHash: computeEvidenceHash(content) };
  const result = validateReceipt(receipt);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("NON_AUTHORIZING_VIOLATION"));
});

test("a missing authorizationGranted field is rejected", () => {
  const content = { ...BASE };
  const receipt = { ...content, evidenceHash: computeEvidenceHash({ ...content, authorizationGranted: false }) };
  delete receipt.authorizationGranted;
  const result = validateReceipt(receipt);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("NON_AUTHORIZING_VIOLATION"));
});

test("a tampered field fails the hash", () => {
  const receipt = createReceipt(BASE);
  const tampered = { ...receipt, criterion: "deployment" };
  const result = validateReceipt(tampered);
  assert.equal(result.valid, false);
  assert.deepEqual(result.errors, ["HASH_MISMATCH"]);
});

test("a tampered status fails the hash", () => {
  const receipt = createReceipt(BASE);
  const tampered = { ...receipt, status: "BLOCKED" };
  assert.deepEqual(validateReceipt(tampered).errors, ["HASH_MISMATCH"]);
});

test("SUPERSEDED without a reference fails at issuance and validation", () => {
  assert.throws(
    () => createReceipt({ ...BASE, status: "SUPERSEDED" }),
    (err) => err.code === "INVALID_RECEIPT" && err.errors.includes("SUPERSEDED_WITHOUT_REFERENCE")
  );
  const content = { ...BASE, status: "SUPERSEDED", authorizationGranted: false };
  const receipt = { ...content, evidenceHash: computeEvidenceHash(content) };
  const result = validateReceipt(receipt);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("SUPERSEDED_WITHOUT_REFERENCE"));
});

test("SUPERSEDED with a reference passes, and stripping the reference breaks it", () => {
  const successor = createReceipt({ ...BASE, criterion: "inventory" });
  const receipt = createReceipt({ ...BASE, status: "SUPERSEDED", supersededBy: successor.evidenceHash });
  assert.deepEqual(validateReceipt(receipt), { valid: true, errors: [] });
  const stripped = { ...receipt };
  delete stripped.supersededBy;
  const result = validateReceipt(stripped);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("SUPERSEDED_WITHOUT_REFERENCE"));
});

test("supersededBy on a non-SUPERSEDED receipt is rejected", () => {
  const content = { ...BASE, authorizationGranted: false, supersededBy: "abc123" };
  const receipt = { ...content, evidenceHash: computeEvidenceHash(content) };
  const result = validateReceipt(receipt);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("SUPERSEDED_BY_ON_NON_SUPERSEDED"));
});

test("unknown fields, bad status, and bad SHA are rejected", () => {
  const receipt = createReceipt(BASE);
  assert.ok(validateReceipt({ ...receipt, extra: 1 }).errors.some((e) => e.startsWith("UNKNOWN_FIELD")));
  const badStatus = { ...BASE, authorizationGranted: false, status: "PROBABLY" };
  assert.ok(
    validateReceipt({ ...badStatus, evidenceHash: computeEvidenceHash(badStatus) }).errors.includes("INVALID_STATUS")
  );
  const badSha = { ...BASE, authorizationGranted: false, commitSHA: "not-a-sha" };
  assert.ok(
    validateReceipt({ ...badSha, evidenceHash: computeEvidenceHash(badSha) }).errors.includes("INVALID_COMMIT_SHA")
  );
});

test("freshness reporting: CURRENT, STALE, FUTURE, INVALID", () => {
  const receipt = createReceipt(BASE); // observed 2026-12-02T11:30:00Z
  const hour = 3_600_000;
  assert.equal(
    assessFreshness(receipt, { now: "2026-12-02T12:00:00.000Z", maxAgeMs: hour }).state,
    "CURRENT"
  );
  const stale = assessFreshness(receipt, { now: "2026-12-04T12:00:00.000Z", maxAgeMs: hour });
  assert.equal(stale.state, "STALE");
  assert.ok(stale.ageMs > 48 * hour);
  assert.equal(
    assessFreshness(receipt, { now: "2026-12-02T11:00:00.000Z", maxAgeMs: hour }).state,
    "FUTURE"
  );
  assert.equal(
    assessFreshness({ observedAt: "not a date" }, { now: new Date(), maxAgeMs: hour }).state,
    "INVALID"
  );
});

test("hash is deterministic and field-order independent at issuance", () => {
  const a = createReceipt(BASE);
  const shuffled = {
    status: BASE.status,
    evidenceSource: BASE.evidenceSource,
    observedAt: BASE.observedAt,
    criterion: BASE.criterion,
    commitSHA: BASE.commitSHA,
    repository: BASE.repository,
    application: BASE.application,
  };
  const b = createReceipt(shuffled);
  assert.equal(a.evidenceHash, b.evidenceHash);
});
