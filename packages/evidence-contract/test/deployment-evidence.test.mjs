import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  assessDeployment,
  createDeploymentReceiptRecord,
  validateDeploymentReceiptRecord,
} from "../src/deployment-evidence.mjs";
import { assessTestResults, validateTestResultRecord } from "../src/test-results.mjs";
import { checkRepository } from "../src/check.mjs";
import { validateReceipt } from "../src/receipt.mjs";

const HEAD = "a".repeat(40);
const OTHER = "b".repeat(40);
const NOW = "2026-12-02T12:00:00.000Z";

const receiptFor = (sha) =>
  createDeploymentReceiptRecord({
    repository: "jussray/example",
    commitSHA: sha,
    deployedAt: NOW,
    deployTarget: "cloudflare-worker:example@version-1",
  });
const probeFor = (sha) => ({
  deployTarget: "cloudflare-worker:example@version-1",
  observedCommitSHA: sha,
  observedAt: NOW,
  witness: "test probe",
});

// --- deployment receipt records -------------------------------------------

test("deployment receipt record: create/validate roundtrip; tampering breaks the hash", () => {
  const record = receiptFor(HEAD);
  assert.deepEqual(validateDeploymentReceiptRecord(record), { valid: true, errors: [] });
  const tampered = { ...record, deployTarget: "cloudflare-worker:other@version-9" };
  const result = validateDeploymentReceiptRecord(tampered);
  assert.equal(result.valid, false);
  assert.ok(result.errors.includes("HASH_MISMATCH"));
  const extra = { ...record, note: "trust me" };
  assert.equal(validateDeploymentReceiptRecord(extra).valid, false);
});

// --- the deployment ceiling -------------------------------------------------

test("ceiling: receipt without probe cannot exceed INFERRED", () => {
  const a = assessDeployment({ commitSHA: HEAD, receipt: receiptFor(HEAD) });
  assert.equal(a.status, "INFERRED");
  assert.match(a.notes.join(" "), /without a production probe/);
});

test("ceiling: probe without receipt cannot exceed INFERRED", () => {
  const a = assessDeployment({ commitSHA: HEAD, probe: probeFor(HEAD) });
  assert.equal(a.status, "INFERRED");
  assert.match(a.notes.join(" "), /no deployment receipt record/);
});

test("ceiling: neither receipt nor probe is UNKNOWN", () => {
  assert.equal(assessDeployment({ commitSHA: HEAD }).status, "UNKNOWN");
});

test("receipt + consistent probe is VERIFIED", () => {
  const a = assessDeployment({ commitSHA: HEAD, receipt: receiptFor(HEAD), probe: probeFor(HEAD) });
  assert.equal(a.status, "VERIFIED");
});

test("probe mismatch against the receipt is BLOCKED with the mismatch named", () => {
  const a = assessDeployment({ commitSHA: HEAD, receipt: receiptFor(HEAD), probe: probeFor(OTHER) });
  assert.equal(a.status, "BLOCKED");
  const text = a.notes.join(" ");
  assert.match(text, /PROBE MISMATCH/);
  assert.ok(text.includes(HEAD) && text.includes(OTHER), "both SHAs must be named");
});

test("probe mismatch against the commit under check is BLOCKED even without a receipt", () => {
  const a = assessDeployment({ commitSHA: HEAD, probe: probeFor(OTHER) });
  assert.equal(a.status, "BLOCKED");
  assert.match(a.notes.join(" "), /PROBE MISMATCH/);
});

test("probe of a different deploy target than the receipt binds is BLOCKED", () => {
  const a = assessDeployment({
    commitSHA: HEAD,
    receipt: receiptFor(HEAD),
    probe: { ...probeFor(HEAD), deployTarget: "cloudflare-worker:someone-else@version-1" },
  });
  assert.equal(a.status, "BLOCKED");
  assert.match(a.notes.join(" "), /PROBE MISMATCH: probe target/);
});

test("stale receipt (another commit) + probe at HEAD caps at INFERRED and names the staleness", () => {
  const a = assessDeployment({ commitSHA: HEAD, receipt: receiptFor(OTHER), probe: probeFor(HEAD) });
  assert.equal(a.status, "INFERRED");
  assert.match(a.notes.join(" "), /stale/);
});

test("probe that observes no commit identity cannot lift a receipt past INFERRED", () => {
  const a = assessDeployment({
    commitSHA: HEAD,
    receipt: receiptFor(HEAD),
    probe: probeFor(null),
  });
  assert.equal(a.status, "INFERRED");
  assert.match(a.notes.join(" "), /no commit identity/);
});

// --- the tests ceiling ------------------------------------------------------

const resultFor = (sha, passed, failed) => ({
  suite: "npm test",
  commitSHA: sha,
  passed,
  failed,
  observedAt: NOW,
});

test("test-result records: validation rejects bad shapes", () => {
  assert.deepEqual(validateTestResultRecord(resultFor(HEAD, 3, 0)), { valid: true, errors: [] });
  assert.equal(validateTestResultRecord(resultFor(HEAD, -1, 0)).valid, false);
  assert.equal(validateTestResultRecord({ ...resultFor(HEAD, 3, 0), extra: 1 }).valid, false);
  assert.equal(validateTestResultRecord(resultFor("xyz", 3, 0)).valid, false);
});

test("tests ceiling: a bound green record earns VERIFIED; presence alone caps at INFERRED", () => {
  const bound = assessTestResults({
    commitSHA: HEAD, record: resultFor(HEAD, 10, 0), testFileCount: 5, hasTestCommand: true,
  });
  assert.equal(bound.status, "VERIFIED");
  const presence = assessTestResults({
    commitSHA: HEAD, record: null, testFileCount: 5, hasTestCommand: true,
  });
  assert.equal(presence.status, "INFERRED");
  assert.match(presence.notes.join(" "), /no longer earns VERIFIED/);
});

test("tests ceiling: a bound red record is BLOCKED; a stale or empty record caps at INFERRED; nothing is UNKNOWN", () => {
  assert.equal(
    assessTestResults({ commitSHA: HEAD, record: resultFor(HEAD, 9, 1), testFileCount: 5, hasTestCommand: true }).status,
    "BLOCKED"
  );
  assert.equal(
    assessTestResults({ commitSHA: HEAD, record: resultFor(OTHER, 9, 0), testFileCount: 5, hasTestCommand: true }).status,
    "INFERRED"
  );
  assert.equal(
    assessTestResults({ commitSHA: HEAD, record: resultFor(HEAD, 0, 0), testFileCount: 5, hasTestCommand: true }).status,
    "INFERRED"
  );
  assert.equal(
    assessTestResults({ commitSHA: HEAD, record: null, testFileCount: 0, hasTestCommand: false }).status,
    "UNKNOWN"
  );
});

// --- checker integration ----------------------------------------------------

function gitInitRepo(dir) {
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: "evidence-contract-test",
    GIT_AUTHOR_EMAIL: "test@example.invalid",
    GIT_COMMITTER_NAME: "evidence-contract-test",
    GIT_COMMITTER_EMAIL: "test@example.invalid",
  };
  execFileSync("git", ["init", "-q", dir], { env });
  execFileSync("git", ["-C", dir, "add", "-A"], { env });
  execFileSync("git", ["-C", dir, "commit", "-qm", "fixture"], { env });
  return execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
}

function makeFixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "evidence-contract-hardened-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "package.json"), JSON.stringify({
    name: "hardened-fixture",
    scripts: { test: "node --test test/" },
  }));
  mkdirSync(join(dir, "test"), { recursive: true });
  writeFileSync(join(dir, "test", "app.test.mjs"), "import { test } from 'node:test';\ntest('x', () => {});\n");
  const head = gitInitRepo(dir);
  return { dir, head };
}

test("checker: supplied receipt + consistent probe yields deployment VERIFIED; mismatched probe yields BLOCKED", (t) => {
  const { dir, head } = makeFixture(t);
  const receipt = createDeploymentReceiptRecord({
    repository: "fixture/hardened",
    commitSHA: head,
    deployedAt: NOW,
    deployTarget: "cloudflare-worker:fixture@version-1",
  });
  const ok = Object.fromEntries(
    checkRepository(dir, {
      deploymentReceipt: receipt,
      productionProbe: {
        deployTarget: "cloudflare-worker:fixture@version-1",
        observedCommitSHA: head,
        observedAt: NOW,
        witness: "fixture probe",
      },
    }).map((r) => [r.criterion, r])
  );
  assert.equal(ok.deployment.status, "VERIFIED");
  assert.deepEqual(validateReceipt(ok.deployment), { valid: true, errors: [] });

  const bad = Object.fromEntries(
    checkRepository(dir, {
      deploymentReceipt: receipt,
      productionProbe: {
        deployTarget: "cloudflare-worker:fixture@version-1",
        observedCommitSHA: OTHER,
        observedAt: NOW,
        witness: "fixture probe",
      },
    }).map((r) => [r.criterion, r])
  );
  assert.equal(bad.deployment.status, "BLOCKED");
  assert.match(bad.deployment.evidenceSource, /PROBE MISMATCH/);
});

test("checker: an in-tree test-result record binds the tests criterion; a tampered deployment record is named and ignored", (t) => {
  const { dir, head } = makeFixture(t);
  // Written after the commit on purpose: discovery reads the working
  // tree, and HEAD still names the commit the record binds.
  mkdirSync(join(dir, "evidence"), { recursive: true });
  writeFileSync(join(dir, "evidence", "test-results.json"), JSON.stringify(resultFor(head, 7, 0)));
  const tampered = { ...receiptFor(head), deployTarget: "cloudflare-worker:forged@version-9" };
  writeFileSync(join(dir, "evidence", "deployment-receipt.json"), JSON.stringify(tampered));

  const byCriterion = Object.fromEntries(checkRepository(dir).map((r) => [r.criterion, r]));
  assert.equal(byCriterion.tests.status, "VERIFIED");
  assert.match(byCriterion.tests.evidenceSource, /test-result record/);
  // The tampered record fails its hash: named in the text, treated as
  // absent, so deployment falls to UNKNOWN — never trusted, never hidden.
  assert.equal(byCriterion.deployment.status, "UNKNOWN");
  assert.match(byCriterion.deployment.evidenceSource, /INVALID \(HASH_MISMATCH\)/);
});
