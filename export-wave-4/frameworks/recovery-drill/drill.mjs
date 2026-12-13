/**
 * Recovery drill — lifecycle stage 11 (SolContinuity) reusable form.
 *
 * Target: any application directory that is (a) snapshot-able (its state is
 * files on disk) and (b) self-verifying (it ships a validator + tests).
 * Reference target: the Juss & Co Domain Registry.
 *
 * Legs:
 *   1. SNAPSHOT   content-addressed manifest (per-file SHA-256) + blob store
 *   2. RESTORE    materialize a clean directory from the snapshot alone
 *   3. VERIFY     byte-for-byte hash check + target's validator + test suite
 *   4. CORRUPT & RECOVER  damage a third copy, prove detection, restore, re-verify
 *   5. RECEIPTS   one EvidenceReceipt (criterion "recovery", non-authorizing)
 *                 per leg, minted with the target repo's own evidence module
 *
 * Production data is never touched: source is read-only; all writes happen
 * under the drill workdir. Zero dependencies (Node >= 20).
 *
 * Usage: node drill.mjs <sourceDir> <workDir> <application> <repository> <commitSHA>
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync,
  statSync, writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const [sourceDir, workDir, application, repository, commitSHA] = process.argv.slice(2);
if (!sourceDir || !workDir || !application || !repository || !commitSHA) {
  console.error("usage: node drill.mjs <sourceDir> <workDir> <application> <repository> <commitSHA>");
  process.exit(2);
}

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");
const now = () => new Date().toISOString();
const results = { application, repository, commitSHA, startedAt: now(), legs: {} };

function walk(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === ".git") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else if (entry.isFile()) out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

function hashTree(dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const buf = readFileSync(join(dir, rel));
    files[rel] = { sha256: sha256(buf), size: buf.length };
  }
  return files;
}

function run(cmd, args, cwd, logFile) {
  let out = "", code = 0;
  try {
    out = execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    code = e.status ?? 1;
    out = (e.stdout ?? "") + (e.stderr ?? "");
  }
  writeFileSync(logFile, out);
  return { code, out };
}

/* ---------------- Leg 1: snapshot ---------------- */
const snapDir = join(workDir, "snapshot");
const blobsDir = join(snapDir, "blobs");
rmSync(snapDir, { recursive: true, force: true });
mkdirSync(blobsDir, { recursive: true });

const sourceFiles = hashTree(sourceDir);
for (const [rel, meta] of Object.entries(sourceFiles)) {
  const blobPath = join(blobsDir, meta.sha256);
  if (!existsSync(blobPath)) cpSync(join(sourceDir, rel), blobPath);
}
// The dataset's own evidence hashes ride inside the snapshot as data and are
// also surfaced in the manifest so the receipt leg can cite them.
const seedReceipts = JSON.parse(readFileSync(join(sourceDir, "evidence", "seed-receipts.json"), "utf8"));
const manifestCore = { sourceCommit: commitSHA, createdAt: now(), files: sourceFiles };
const snapshotId = sha256(Buffer.from(JSON.stringify(manifestCore)));
const manifest = {
  snapshotId,
  ...manifestCore,
  datasetEvidence: {
    registryJsonSha256: sourceFiles["data/registry.json"].sha256,
    seedReceiptCount: Array.isArray(seedReceipts) ? seedReceipts.length : seedReceipts.receipts?.length ?? null,
    seedReceiptsFileSha256: sourceFiles["evidence/seed-receipts.json"].sha256,
  },
};
writeFileSync(join(snapDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
results.legs.snapshot = {
  observedAt: manifest.createdAt, snapshotId,
  fileCount: Object.keys(sourceFiles).length,
  blobCount: readdirSync(blobsDir).length,
  manifestSha256: sha256(readFileSync(join(snapDir, "manifest.json"))),
  datasetEvidence: manifest.datasetEvidence,
};
console.log(`LEG1 snapshot: ${results.legs.snapshot.fileCount} files, snapshotId=${snapshotId}`);

/* ---------------- restore + verify helpers ---------------- */
function restoreFromSnapshot(targetDir, { wipe }) {
  if (wipe) rmSync(targetDir, { recursive: true, force: true });
  mkdirSync(targetDir, { recursive: true });
  const manifestFiles = new Set(Object.keys(manifest.files));
  // remove anything not in the manifest (repair semantics on a dirty dir)
  for (const rel of walk(targetDir)) {
    if (!manifestFiles.has(rel)) rmSync(join(targetDir, rel), { force: true });
  }
  for (const [rel, meta] of Object.entries(manifest.files)) {
    const dest = join(targetDir, rel);
    mkdirSync(dirname(dest), { recursive: true });
    cpSync(join(blobsDir, meta.sha256), dest);
  }
}

function verifyTree(dir) {
  const actual = hashTree(dir);
  const missing = [], mismatched = [], extra = [];
  for (const [rel, meta] of Object.entries(manifest.files)) {
    if (!actual[rel]) missing.push(rel);
    else if (actual[rel].sha256 !== meta.sha256) mismatched.push(rel);
  }
  for (const rel of Object.keys(actual)) if (!manifest.files[rel]) extra.push(rel);
  return { ok: missing.length + mismatched.length + extra.length === 0, checked: Object.keys(actual).length, missing, mismatched, extra };
}

function verifyFunctionally(dir, tag) {
  const v = run("node", ["src/validate.mjs", "data/registry.json"], dir, join(workDir, "logs", `${tag}-validate.log`));
  // The repo's own test invocation is `node --test tests/*.test.mjs` (shell
  // glob); pass the same file set explicitly — a bare "tests/" path is
  // treated as a module by Node >= 22 and never runs the suite.
  const testFiles = readdirSync(join(dir, "tests")).filter((f) => f.endsWith(".test.mjs")).sort().map((f) => join("tests", f));
  const t = run("node", ["--test", ...testFiles], dir, join(workDir, "logs", `${tag}-test.log`));
  const summary = (t.out.match(/ℹ (tests|suites|pass|fail|skipped) \d+/g) ?? []).join(", ");
  return { validatorExit: v.code, testExit: t.code, testSummary: summary || t.out.trim().split("\n").slice(-8).join(" | ") };
}

/* ---------------- Leg 2 + 3: clean restore, verify ---------------- */
const restoredDir = join(workDir, "restored");
restoreFromSnapshot(restoredDir, { wipe: true });
results.legs.restore = { observedAt: now(), target: "restored/", fromSnapshotId: snapshotId };
const v1 = verifyTree(restoredDir);
const f1 = verifyFunctionally(restoredDir, "restored");
results.legs.verify = { observedAt: now(), byteForByte: v1, functional: f1 };
console.log(`LEG2/3 restore+verify: byteForByte ok=${v1.ok} (${v1.checked} files), validator=${f1.validatorExit}, tests=${f1.testExit}`);

/* ---------------- Leg 4: corrupt & recover ---------------- */
const corruptDir = join(workDir, "corrupted");
restoreFromSnapshot(corruptDir, { wipe: true });
const corruption = [
  { op: "delete", path: "data/registry.json" },
  { op: "delete", path: "tests/registry.test.mjs" },
  { op: "modify", path: "src/validate.mjs", how: "appended 37 bytes of junk" },
  { op: "truncate", path: "evidence/seed-receipts.json", how: "truncated to 64 bytes" },
  { op: "extra-file", path: "data/stray.json", how: "file not present in snapshot" },
];
for (const c of corruption) {
  const p = join(corruptDir, c.path);
  if (c.op === "delete") rmSync(p, { force: true });
  else if (c.op === "modify") writeFileSync(p, readFileSync(p, "utf8") + "\n// CORRUPTION ".padEnd(37, "x"));
  else if (c.op === "truncate") writeFileSync(p, readFileSync(p).subarray(0, 64));
  else if (c.op === "extra-file") { mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, "{\"stray\":true}\n"); }
}
const detected = verifyTree(corruptDir);
restoreFromSnapshot(corruptDir, { wipe: false }); // repair in place from snapshot alone
const v2 = verifyTree(corruptDir);
const f2 = verifyFunctionally(corruptDir, "recovered");
results.legs.corruptRecover = {
  observedAt: now(), corruption,
  detectionBeforeRepair: { ok: detected.ok, missing: detected.missing, mismatched: detected.mismatched, extra: detected.extra },
  afterRepair: { byteForByte: v2, functional: f2 },
};
console.log(`LEG4 corrupt-recover: detected ok=${detected.ok} (missing=${detected.missing.length}, mismatched=${detected.mismatched.length}, extra=${detected.extra.length}); after repair ok=${v2.ok}, validator=${f2.validatorExit}, tests=${f2.testExit}`);

/* ---------------- Leg 5: receipts ---------------- */
const evidence = await import(pathToFileURL(join(sourceDir, "src", "evidence.mjs")).href);
const legStatus = (ok) => (ok ? "VERIFIED" : "BLOCKED");
const receiptSpecs = [
  { leg: "snapshot", observedAt: results.legs.snapshot.observedAt,
    source: `recovery-drill leg 1 (snapshot): content-addressed manifest sha256=${results.legs.snapshot.manifestSha256}; snapshotId=${snapshotId}; ${results.legs.snapshot.fileCount} files, ${results.legs.snapshot.blobCount} unique blobs; dataset data/registry.json sha256=${manifest.datasetEvidence.registryJsonSha256}`,
    ok: true },
  { leg: "restore", observedAt: results.legs.restore.observedAt,
    source: `recovery-drill leg 2 (restore): clean directory materialized from snapshot ${snapshotId} alone (blob store + manifest; source tree not read)`,
    ok: true },
  { leg: "verify", observedAt: results.legs.verify.observedAt,
    source: `recovery-drill leg 3 (verify): restored tree byte-for-byte vs manifest: ${v1.checked} files checked, missing=${v1.missing.length} mismatched=${v1.mismatched.length} extra=${v1.extra.length}; target validator exit=${f1.validatorExit}; target test suite exit=${f1.testExit} (${f1.testSummary})`,
    ok: v1.ok && f1.validatorExit === 0 && f1.testExit === 0 },
  { leg: "corrupt-recover", observedAt: results.legs.corruptRecover.observedAt,
    source: `recovery-drill leg 4 (corrupt-and-recover): ${corruption.length} corruptions (${corruption.map((c) => c.op + " " + c.path).join("; ")}) detected by hash check (missing=${detected.missing.length} mismatched=${detected.mismatched.length} extra=${detected.extra.length}); repaired in place from snapshot ${snapshotId}; post-repair byte-for-byte ok=${v2.ok}; validator exit=${f2.validatorExit}; tests exit=${f2.testExit}`,
    ok: !detected.ok && v2.ok && f2.validatorExit === 0 && f2.testExit === 0 },
];
results.receipts = [];
for (const spec of receiptSpecs) {
  const receipt = evidence.createReceipt({
    application, repository, commitSHA, criterion: "recovery",
    observedAt: spec.observedAt, evidenceSource: spec.source, status: legStatus(spec.ok),
  });
  const file = join(workDir, "receipts", `recovery-${spec.leg}.json`);
  writeFileSync(file, JSON.stringify(receipt, null, 2) + "\n");
  results.receipts.push({ leg: spec.leg, file: `receipts/recovery-${spec.leg}.json`, evidenceHash: receipt.evidenceHash, status: receipt.status });
  console.log(`LEG5 receipt ${spec.leg}: ${receipt.status} ${receipt.evidenceHash}`);
}

results.finishedAt = now();
results.verdict =
  results.legs.verify.byteForByte.ok && f1.validatorExit === 0 && f1.testExit === 0 &&
  !detected.ok && v2.ok && f2.validatorExit === 0 && f2.testExit === 0
    ? "RECOVERY DEMONSTRATED" : "RECOVERY INCOMPLETE";
writeFileSync(join(workDir, "drill-results.json"), JSON.stringify(results, null, 2) + "\n");
console.log(`VERDICT: ${results.verdict}`);
