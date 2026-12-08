import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { checkRepository } from "../src/check.mjs";
import { scanStructure } from "../src/structure-scan.mjs";
import { validateReceipt } from "../src/receipt.mjs";

const packageDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = resolve(packageDir, "..", "..");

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

test("fixture tree: real implementation counts, placeholders and empty dirs do not", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-contract-fixture-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  writeFileSync(join(dir, "package.json"), JSON.stringify({
    name: "fixture-app",
    scripts: { test: "node --test test/" },
    dependencies: { jose: "^5.0.0" },
  }));
  writeFileSync(join(dir, "README.md"), "# fixture-app\n");
  mkdirSync(join(dir, "frontend"), { recursive: true });
  writeFileSync(join(dir, "frontend", "app.js"), "export const answer = 42;\n".repeat(4));
  mkdirSync(join(dir, "backend"), { recursive: true });
  writeFileSync(join(dir, "backend", "index.js"), "TODO\n"); // placeholder stub
  mkdirSync(join(dir, "docs"), { recursive: true }); // empty directory
  mkdirSync(join(dir, "test"), { recursive: true });
  writeFileSync(join(dir, "test", "app.test.mjs"), "import { test } from 'node:test';\ntest('x', () => {});\n");

  const head = gitInitRepo(dir);
  // Hardened tests criterion (2026-12-02): VERIFIED is earned by a
  // test-result record binding a green run to the exact commit, so the
  // fixture supplies one. Presence alone would cap at INFERRED.
  const receipts = checkRepository(dir, {
    testResults: {
      suite: "node --test test/",
      commitSHA: head,
      passed: 1,
      failed: 0,
      observedAt: "2026-12-02T12:00:00.000Z",
    },
  });
  assert.equal(receipts.length, 7);
  for (const receipt of receipts) {
    assert.deepEqual(validateReceipt(receipt), { valid: true, errors: [] });
    assert.equal(receipt.authorizationGranted, false);
    assert.equal(receipt.commitSHA, head);
  }
  const byCriterion = Object.fromEntries(receipts.map((r) => [r.criterion, r]));

  // Hand-verified expectations for the fixture:
  assert.equal(byCriterion.inventory.status, "VERIFIED");
  assert.equal(byCriterion.structure.status, "INFERRED");
  assert.match(byCriterion.structure.evidenceSource, /frontend@frontend/);
  assert.ok(byCriterion.structure.evidenceSource.includes("backend"), "placeholder-only backend must report absent");
  assert.ok(byCriterion.structure.evidenceSource.includes("docs"), "empty docs dir must report absent");
  // No auth directory, but a real auth dependency (jose) -> INFERRED, never VERIFIED.
  assert.equal(byCriterion.auth.status, "INFERRED");
  // Test files + a test-result record binding a green run to this exact
  // commit -> VERIFIED (the record, not the presence, earns it).
  assert.equal(byCriterion.tests.status, "VERIFIED");
  assert.match(byCriterion.tests.evidenceSource, /test-result record/);
  assert.match(byCriterion.tests.evidenceSource, /passed 1, failed 0/);
  // No deployment surface, no evidence implementation in the fixture.
  assert.equal(byCriterion.deployment.status, "UNKNOWN");
  assert.equal(byCriterion.evidence.status, "UNKNOWN");
  assert.equal(byCriterion.recovery.status, "UNKNOWN");
});

test("checker refuses an unversioned tree (receipts must name an exact commit)", () => {
  const dir = mkdtempSync(join(tmpdir(), "evidence-contract-nogit-"));
  try {
    writeFileSync(join(dir, "README.md"), "# no git here\n");
    assert.throws(() => checkRepository(dir), /cannot resolve git HEAD/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("self-check: checker against founder-control-room matches a hand-verified sample", () => {
  const receipts = checkRepository(repoRoot);
  assert.equal(receipts.length, 7);
  for (const receipt of receipts) {
    assert.deepEqual(validateReceipt(receipt), { valid: true, errors: [] });
    assert.equal(receipt.application, "founder-control-room");
    assert.equal(receipt.repository, "jussray/founder-control-room");
  }
  const byCriterion = Object.fromEntries(receipts.map((r) => [r.criterion, r]));

  // Spot-check 1 (inventory): VERIFIED, and the commit is the live HEAD
  // resolved independently of the checker.
  const liveHead = execFileSync("git", ["-C", repoRoot, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  assert.equal(byCriterion.inventory.status, "VERIFIED");
  assert.equal(byCriterion.inventory.commitSHA, liveHead);

  // Spot-check 2 (evidence): FCR has a real src/evidence implementation
  // (evidenceLifecycle.ts et al.), so the criterion is VERIFIED.
  assert.equal(byCriterion.evidence.status, "VERIFIED");
  assert.match(byCriterion.evidence.evidenceSource, /src\/evidence/);

  // Spot-check 3 (structure components, hand-verified against the tree):
  // docs/ and .github/workflows hold hundreds of real files; there is no
  // sdk component anywhere in FCR's layout.
  const structure = Object.fromEntries(scanStructure(repoRoot).map((c) => [c.name, c]));
  assert.equal(structure.docs.present, true);
  assert.ok(structure.docs.realFiles > 50);
  assert.equal(structure.workflows.present, true);
  assert.equal(structure.tests.present, true);
  assert.equal(structure.sdk.present, false);
  assert.equal(byCriterion.structure.status, "INFERRED");

  // Spot-check 4 (auth): src/auth holds the session/membrane implementation.
  assert.equal(byCriterion.auth.status, "VERIFIED");
  assert.match(byCriterion.auth.evidenceSource, /src\/auth/);

  // Hardened deployment ceiling (2026-12-02): this bare run supplies no
  // deployment receipt record and no production probe, so the status is
  // UNKNOWN — surface presence alone no longer earns INFERRED. VERIFIED
  // would require a hash-bound receipt for this HEAD plus a consistent
  // live probe (see test/deployment-evidence.test.mjs).
  assert.equal(byCriterion.deployment.status, "UNKNOWN");
  assert.match(byCriterion.deployment.evidenceSource, /no deployment receipt record and no production probe/);

  // Hardened tests ceiling: FCR carries no test-result record binding a
  // run to this commit, so presence caps at INFERRED — never VERIFIED.
  assert.equal(byCriterion.tests.status, "INFERRED");
  assert.match(byCriterion.tests.evidenceSource, /no test-result record/);
});
