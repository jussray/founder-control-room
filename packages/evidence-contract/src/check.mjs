#!/usr/bin/env node
/**
 * Conformance checker CLI.
 *
 * Usage:
 *   node src/check.mjs <repo-path> [--application <name>] [--out <file>]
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
 *  - BLOCKED when observation was attempted and prevented.
 * The checker is a static scan. It does not run the target's tests, call
 * its providers, or observe a live deployment; receipts say so in their
 * evidenceSource wherever that limits the claim.
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { createReceipt, validateReceipt } from "./receipt.mjs";
import { countRealFiles, scanStructure } from "./structure-scan.mjs";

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

/**
 * Run the conformance scan and return the receipts (not yet printed).
 * @param {string} repoPath
 * @param {{ application?: string }} [options]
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
  const testFiles = findFiles(
    root,
    (n) => /\.(test|spec)\.(mjs|cjs|js|ts|tsx)$/.test(n) || /\.test\.py$/.test(n)
  );
  const testCommand = pkg?.scripts?.test;
  if (testFiles.length > 0 && testCommand) {
    emit(
      "tests",
      "VERIFIED",
      "evidence-contract-checker scan: " + testFiles.length + " test files present and a test command is declared (\"" +
        String(testCommand).slice(0, 80) + "\"). Presence verified; PASS STATE NOT OBSERVED — this scan does not run the suite"
    );
  } else if (testFiles.length > 0) {
    emit(
      "tests",
      "INFERRED",
      "evidence-contract-checker scan: " + testFiles.length + " test files present but no declared test command; whether they run in CI is unproven"
    );
  } else {
    emit(
      "tests",
      "UNKNOWN",
      "evidence-contract-checker scan: no test files observed in the scanned locations"
    );
  }

  // --- deployment ----------------------------------------------------------
  const deployCandidates = [
    "docs/DOCUMENTATION_TRUTH_RECEIPT.json",
    "docs/deployment",
    "releases",
    ".github/workflows",
  ];
  const pinnedHeads = [];
  const truthReceipt = readJson(join(root, "docs/DOCUMENTATION_TRUTH_RECEIPT.json"));
  const collectShas = (value) => {
    if (typeof value === "string" && /^[0-9a-f]{40}$/.test(value)) pinnedHeads.push(value);
    else if (value && typeof value === "object") Object.values(value).forEach(collectShas);
  };
  if (truthReceipt) collectShas(truthReceipt);
  const hasDeploySurface = deployCandidates.some((p) => existsSync(join(root, p)));
  if (pinnedHeads.includes(commitSHA)) {
    emit(
      "deployment",
      "VERIFIED",
      "evidence-contract-checker scan: in-repo documentation truth receipt pins the current HEAD " +
        commitSHA + " as the documented release identity. In-repo record verified; the live provider deployment itself was not observed by this scan"
    );
  } else if (hasDeploySurface) {
    emit(
      "deployment",
      "INFERRED",
      "evidence-contract-checker scan: deployment surface exists (" +
        deployCandidates.filter((p) => existsSync(join(root, p))).join(", ") +
        ") but no in-repo artifact pins the current HEAD as deployed" +
        (pinnedHeads.length ? "; pinned SHAs found: " + [...new Set(pinnedHeads)].slice(0, 3).join(", ") : "") +
        ". Live deployment state is provider-side and not observed here"
    );
  } else {
    emit(
      "deployment",
      "UNKNOWN",
      "evidence-contract-checker scan: no deployment surface or release record observed"
    );
  }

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
  const target = args.find((a) => !a.startsWith("--"));
  const outIdx = args.indexOf("--out");
  const appIdx = args.indexOf("--application");
  if (!target) {
    console.error("usage: node src/check.mjs <repo-path> [--application <name>] [--out <file>]");
    process.exit(2);
  }
  try {
    const receipts = checkRepository(target, {
      application: appIdx >= 0 ? args[appIdx + 1] : undefined,
    });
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
