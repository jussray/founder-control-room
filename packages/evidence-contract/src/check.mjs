#!/usr/bin/env node
/**
 * Conformance checker CLI.
 *
 * Usage:
 *   node src/check.mjs <repo-path> [--application <name>] [--out <file>]
 *     [--deployment-receipt <json>] [--probe <json>] [--test-results <json>]
 *
 * Emits one EvidenceReceipt per criterion (inventory, structure, auth,
 * evidence, tests, deployment, recovery) as a JSON array. Every emitted
 * receipt is passed through validateReceipt before it leaves the process;
 * a receipt that fails validation is a checker bug and aborts the run.
 *
 * Honesty rules (TARGET.md: "no simulated success presented as actual
 * execution"):
 *  - VERIFIED only for facts the scan mechanically observes.
 *  - INFERRED when evidence exists but the conclusion needs judgment.
 *  - UNKNOWN when the scan cannot observe the criterion at all.
 *  - BLOCKED when observation was attempted and prevented, or when
 *    evidence contradicts the claim.
 * The checker is a static scan. It does not run the target's tests, call
 * its providers, or observe a live deployment; receipts say so in their
 * evidenceSource wherever that limits the claim.
 *
 * Hardened criteria (2026-12-02 execution audit: "Require commit SHAs,
 * test results, deployment receipts and production verification"):
 *  - tests: VERIFIED requires a test-result record (suite, exact
 *    commitSHA, pass/fail counts, observedAt) binding a green run to the
 *    commit under check. Presence alone caps at INFERRED; a bound red
 *    run is BLOCKED.
 *  - deployment: VERIFIED requires BOTH a hash-bound deployment receipt
 *    record for the exact commit AND a production probe whose observed
 *    live commit equals it. One side alone caps at INFERRED; neither is
 *    UNKNOWN; a probe that contradicts the receipt or the commit is
 *    BLOCKED with the mismatch named.
 * Records are discovered in the tree (evidence/, docs/, releases/ —
 * *deployment-receipt*.json / *test-results*.json) or supplied via
 * options/CLI flags. Invalid records are named in the receipt text and
 * treated as absent — never silently trusted, never silently dropped.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createReceipt, validateReceipt } from "./receipt.mjs";
import { countRealFiles, scanStructure } from "./structure-scan.mjs";
import {
  assessDeployment,
  validateDeploymentReceiptRecord,
  validateProductionProbe,
} from "./deployment-evidence.mjs";
import { assessTestResults, validateTestResultRecord } from "./test-results.mjs";

export const CRITERIA = Object.freeze([
  "inventory",
  "structure",
  "auth",
  "evidence",
  "tests",
  "deployment",
  "recovery",
]);

function git(root, args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

function findFiles(root, predicate, depth = 0, out = []) {
  if (depth > 4 || !existsSync(root)) return out;
  let entries;
  try {
    entries = readdirSync(root, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === ".git") continue;
    const p = join(root, entry.name);
    if (entry.isDirectory()) findFiles(p, predicate, depth + 1, out);
    else if (entry.isFile() && predicate(entry.name)) out.push(p);
  }
  return out;
}

const AUTH_DEPS = [
  "@supabase/supabase-js",
  "@clerk/clerk-sdk-node",
  "@clerk/nextjs",
  "next-auth",
  "@auth/core",
  "lucia",
  "passport",
  "jsonwebtoken",
  "jose",
  "@node-rs/argon2",
  "bcrypt",
  "firebase-admin",
];

const DEPLOYMENT_RECEIPT_PATHS = [
  "evidence/deployment-receipt.json",
  "docs/deployment-receipt.json",
  "releases/deployment-receipt.json",
];
const TEST_RESULT_PATHS = [
  "evidence/test-results.json",
  "docs/test-results.json",
  "test-results.json",
];

/**
 * Resolve one evidence record of a kind: an explicitly supplied record
 * wins over tree discovery. Whatever the source, the record is validated;
 * an invalid record is reported in `invalid` (named, with its errors)
 * and treated as absent.
 * @returns {{ record: object|null, invalid: string|null }}
 */
function resolveRecord(root, supplied, candidatePaths, filenameRe, validate, kind) {
  if (supplied !== undefined && supplied !== null) {
    const check = validate(supplied);
    return check.valid
      ? { record: supplied, invalid: null }
      : { record: null, invalid: kind + " record supplied via options is INVALID (" + check.errors.join(", ") + ")" };
  }
  const candidates = [
    ...candidatePaths.map((p) => join(root, p)),
    ...findFiles(root, (n) => filenameRe.test(n) && n.endsWith(".json")),
  ];
  for (const path of [...new Set(candidates)]) {
    if (!existsSync(path)) continue;
    const parsed = readJson(path);
    if (parsed === null) {
      return { record: null, invalid: kind + " record at " + path + " is unparseable JSON" };
    }
    const check = validate(parsed);
    return check.valid
      ? { record: parsed, invalid: null }
      : { record: null, invalid: kind + " record at " + path + " is INVALID (" + check.errors.join(", ") + ")" };
  }
  return { record: null, invalid: null };
}

/**
 * Run the conformance scan and return the receipts (not yet printed).
 * @param {string} repoPath
 * @param {{ application?: string,
 *           deploymentReceipt?: object,
 *           productionProbe?: object,
 *           testResults?: object }} [options]
 * @returns {import("./evidence-receipt.d.ts").EvidenceReceipt[]}
 */
export function checkRepository(repoPath, options = {}) {
  const root = resolve(repoPath);
  if (!existsSync(root) || !statSync(root).isDirectory()) {
    throw new Error("checkRepository: not a directory: " + root);
  }
  let commitSHA;
  try {
    commitSHA = git(root, ["rev-parse", "HEAD"]);
  } catch {
    throw new Error(
      "checkRepository: cannot resolve git HEAD at " + root +
      "; receipts must name an exact commit, so an unversioned tree cannot be checked"
    );
  }
  let repository = basename(root);
  try {
    const remote = git(root, ["remote", "get-url", "origin"]);
    const m = remote.match(/github\.com[/:]([^/]+\/[^/.]+)/);
    if (m) repository = m[1];
  } catch { /* local-only repo: directory name is the identity we have */ }

  const pkg = readJson(join(root, "package.json"));
  const application = options.application || pkg?.name || basename(root);
  const observedAt = new Date().toISOString();
  const base = { application, repository, commitSHA, observedAt };
  const receipts = [];
  const emit = (criterion, status, evidenceSource) => {
    const receipt = createReceipt({ ...base, criterion, status, evidenceSource });
    const check = validateReceipt(receipt);
    if (!check.valid) {
      throw new Error("checker bug: emitted invalid receipt for " + criterion + ": " + check.errors.join(", "));
    }
    receipts.push(receipt);
  };

  // --- inventory -----------------------------------------------------------
  const identityBits = [];
  if (pkg?.name) identityBits.push("package.json name=" + pkg.name);
  if (existsSync(join(root, "README.md"))) identityBits.push("README.md present");
  emit(
    "inventory",
    "VERIFIED",
    "evidence-contract-checker scan: git HEAD " + commitSHA + "; " +
      (identityBits.length ? identityBits.join("; ") : "no package.json/README identity anchor")
  );

  // --- structure -----------------------------------------------------------
  const structure = scanStructure(root);
  const present = structure.filter((c) => c.present);
  const absent = structure.filter((c) => !c.present);
  emit(
    "structure",
    "INFERRED",
    "evidence-contract-checker scan: " + present.length + "/" + structure.length +
      " specced components hold real implementation [" +
      present.map((c) => c.name + "@" + c.location + "(" + c.realFiles + " files)").join(", ") +
      "]; absent or placeholder-only [" + absent.map((c) => c.name).join(", ") +
      "]. INFERRED: which components are applicable to this application is a founder judgment the scan cannot make"
  );

  // --- auth ----------------------------------------------------------------
  const authScan = structure.find((c) => c.name === "authentication");
  const authzScan = structure.find((c) => c.name === "authorization");
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) };
  const authDeps = AUTH_DEPS.filter((d) => d in deps);
  if (authScan.present && authzScan.present) {
    emit(
      "auth",
      "VERIFIED",
      "evidence-contract-checker scan: authentication implementation at " + authScan.location +
        " (" + authScan.realFiles + " real files); authorization surface at " + authzScan.location +
        ". Presence verified; tenant isolation and control effectiveness are NOT proven by a static scan"
    );
  } else if (authScan.present || authDeps.length > 0) {
    emit(
      "auth",
      "INFERRED",
      "evidence-contract-checker scan: " +
        (authScan.present
          ? "authentication at " + authScan.location + " but no distinct authorization surface found"
          : "no auth directory; auth-related dependencies present [" + authDeps.join(", ") + "]") +
        ". INFERRED: auth may live outside the scanned locations"
    );
  } else {
    emit(
      "auth",
      "UNKNOWN",
      "evidence-contract-checker scan: no authentication/authorization implementation or auth dependency observed in the scanned locations; absence is not proven"
    );
  }

  // --- evidence ------------------------------------------------------------
  const evidenceScan = structure.find((c) => c.name === "evidence");
  const receiptFiles = findFiles(root, (n) => /receipt/i.test(n) && /\.(json|mjs|ts)$/.test(n));
  if (evidenceScan.present) {
    emit(
      "evidence",
      "VERIFIED",
      "evidence-contract-checker scan: evidence implementation at " + evidenceScan.location +
        " (" + evidenceScan.realFiles + " real files)" +
        (receiptFiles.length ? "; " + receiptFiles.length + " receipt-named files in tree" : "")
    );
  } else if (receiptFiles.length > 0) {
    emit(
      "evidence",
      "INFERRED",
      "evidence-contract-checker scan: no evidence directory, but " + receiptFiles.length +
        " receipt-named files exist; whether they implement a shared receipt contract is not proven by name alone"
    );
  } else {
    emit(
      "evidence",
      "UNKNOWN",
      "evidence-contract-checker scan: no evidence implementation observed"
    );
  }

  // --- tests ---------------------------------------------------------------
  // Hardened: VERIFIED requires a test-result record binding a green run
  // to this exact commit. Presence alone caps at INFERRED.
  const testFiles = findFiles(
    root,
    (n) => /\.(test|spec)\.(mjs|cjs|js|ts|tsx)$/.test(n) || /\.test\.py$/.test(n)
  );
  const testRecord = resolveRecord(
    root, options.testResults, TEST_RESULT_PATHS, /test-results/, validateTestResultRecord, "test-result"
  );
  const testsAssessment = assessTestResults({
    commitSHA,
    record: testRecord.record,
    testFileCount: testFiles.length,
    hasTestCommand: Boolean(pkg?.scripts?.test),
  });
  emit(
    "tests",
    testsAssessment.status,
    "evidence-contract-checker scan: " + testsAssessment.notes.join("; ") +
      (testRecord.invalid ? "; " + testRecord.invalid + " — treated as absent" : "")
  );

  // --- deployment ----------------------------------------------------------
  // Hardened: VERIFIED requires a hash-bound deployment receipt record
  // for this exact commit AND a production probe whose observed live
  // commit equals it. Surface presence alone earns nothing.
  const deployRecord = resolveRecord(
    root, options.deploymentReceipt, DEPLOYMENT_RECEIPT_PATHS, /deployment-receipt/,
    validateDeploymentReceiptRecord, "deployment receipt"
  );
  let probe = null;
  let probeInvalid = null;
  if (options.productionProbe !== undefined && options.productionProbe !== null) {
    const probeCheck = validateProductionProbe(options.productionProbe);
    if (probeCheck.valid) probe = options.productionProbe;
    else probeInvalid = "production probe supplied via options is INVALID (" + probeCheck.errors.join(", ") + ") — treated as absent";
  }
  const deploymentAssessment = assessDeployment({
    commitSHA,
    receipt: deployRecord.record,
    probe,
  });
  const deploySurfaces = ["docs/deployment", "releases", ".github/workflows"]
    .filter((p) => existsSync(join(root, p)));
  emit(
    "deployment",
    deploymentAssessment.status,
    "evidence-contract-checker scan: " + deploymentAssessment.notes.join("; ") +
      (deployRecord.invalid ? "; " + deployRecord.invalid + " — treated as absent" : "") +
      (probeInvalid ? "; " + probeInvalid : "") +
      (deploySurfaces.length
        ? "; deployment surface present (" + deploySurfaces.join(", ") + ") — presence alone is not a deployment claim"
        : "")
  );

  // --- recovery ------------------------------------------------------------
  const recoveryScan = structure.find((c) => c.name === "recovery");
  const rollbackDocs = findFiles(join(root, "docs"), (n) => /rollback|recovery|restore/i.test(n));
  if (recoveryScan.present) {
    emit(
      "recovery",
      "VERIFIED",
      "evidence-contract-checker scan: recovery implementation at " + recoveryScan.location +
        " (" + recoveryScan.realFiles + " real files). Presence verified; a demonstrated restore/rollback is NOT proven by presence"
    );
  } else if (rollbackDocs.length > 0) {
    emit(
      "recovery",
      "INFERRED",
      "evidence-contract-checker scan: no recovery implementation directory; " + rollbackDocs.length +
        " rollback/recovery documents exist under docs/. Documentation is not a demonstrated recovery"
    );
  } else {
    emit(
      "recovery",
      "UNKNOWN",
      "evidence-contract-checker scan: no recovery implementation or rollback documentation observed"
    );
  }

  return receipts;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname);
if (isMain) {
  const args = process.argv.slice(2);
  const VALUE_FLAGS = ["--out", "--application", "--deployment-receipt", "--probe", "--test-results"];
  const flagValue = (name) => {
    const idx = args.indexOf(name);
    return idx >= 0 ? args[idx + 1] : undefined;
  };
  const target = args.find((a, i) => !a.startsWith("--") && !VALUE_FLAGS.includes(args[i - 1]));
  if (!target) {
    console.error(
      "usage: node src/check.mjs <repo-path> [--application <name>] [--out <file>] " +
      "[--deployment-receipt <json>] [--probe <json>] [--test-results <json>]"
    );
    process.exit(2);
  }
  const readRecordFile = (path, kind) => {
    const parsed = readJson(resolve(path));
    if (parsed === null) throw new Error("cannot read " + kind + " record file: " + path);
    return parsed;
  };
  try {
    const receipts = checkRepository(target, {
      application: flagValue("--application"),
      deploymentReceipt: flagValue("--deployment-receipt")
        ? readRecordFile(flagValue("--deployment-receipt"), "deployment receipt")
        : undefined,
      productionProbe: flagValue("--probe")
        ? readRecordFile(flagValue("--probe"), "production probe")
        : undefined,
      testResults: flagValue("--test-results")
        ? readRecordFile(flagValue("--test-results"), "test-result")
        : undefined,
    });
    const outIdx = args.indexOf("--out");
    const json = JSON.stringify(receipts, null, 2) + "\n";
    if (outIdx >= 0) {
      const { writeFileSync } = await import("node:fs");
      writeFileSync(args[outIdx + 1], json);
      console.error("wrote " + receipts.length + " receipts to " + args[outIdx + 1]);
    } else {
      process.stdout.write(json);
    }
  } catch (err) {
    console.error("check failed: " + err.message);
    process.exit(1);
  }
}
