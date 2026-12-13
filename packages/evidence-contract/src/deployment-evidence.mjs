/**
 * Deployment evidence: hash-bound deployment receipt records, production
 * probe witness records, and the deployment status ceiling.
 *
 * Added 2026-12-02 under the execution-audit action "Evidence: Require
 * commit SHAs, test results, deployment receipts and production
 * verification." Before this module, the checker could call a deployment
 * VERIFIED from an in-repo document that merely mentioned the HEAD, and
 * INFERRED from the mere existence of a deployment surface. Neither is a
 * deployment. Now:
 *
 *   VERIFIED  requires BOTH a valid deployment receipt record binding the
 *             exact commit AND a production probe whose observed live
 *             commit equals that commit.
 *   INFERRED  is the ceiling when only one side exists (receipt without
 *             probe, probe without receipt, or a receipt for another
 *             commit).
 *   BLOCKED   when a probe contradicts the claim: the live surface reports
 *             a different commit than the receipt or than the commit under
 *             check. The mismatch is named, never smoothed over.
 *   UNKNOWN   when neither a receipt nor a probe exists.
 *
 * A deployment receipt record is itself hash-bound (canonical form below),
 * so a record edited after the deploy — retargeted, re-dated, re-pointed
 * at another commit — fails validation and counts as no receipt.
 *
 * @typedef {import("./evidence-records.d.ts").DeploymentReceiptRecord} DeploymentReceiptRecord
 * @typedef {import("./evidence-records.d.ts").ProductionProbe} ProductionProbe
 * @typedef {import("./evidence-records.d.ts").DeploymentAssessment} DeploymentAssessment
 */

import { createHash } from "node:crypto";

const SHA_RE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const HASH_RE = /^[0-9a-f]{64}$/;

/** Every field a deployment receipt record may carry. Closed set. */
export const DEPLOYMENT_RECEIPT_FIELDS = Object.freeze([
  "commitSHA",
  "deployReceiptHash",
  "deployTarget",
  "deployedAt",
  "repository",
]);

/** Content fields covered by the record's canonical hash, lexicographic. */
export const DEPLOYMENT_HASHED_FIELDS = Object.freeze([
  "commitSHA",
  "deployTarget",
  "deployedAt",
  "repository",
]);

export const DEPLOYMENT_HASH_SPEC =
  "deployment-receipt/v1 — sha256, lowercase hex, of the UTF-8 string " +
  '"deployment-receipt/v1:" + JSON.stringify(orderedContent), where ' +
  "orderedContent contains exactly the record's content fields " +
  "(commitSHA, deployTarget, deployedAt, repository) with keys inserted " +
  "in lexicographic order and no whitespace.";

/**
 * @param {Omit<DeploymentReceiptRecord, "deployReceiptHash">} content
 * @returns {string} lowercase hex SHA-256
 */
export function computeDeploymentReceiptHash(content) {
  const ordered = {};
  for (const field of DEPLOYMENT_HASHED_FIELDS) ordered[field] = content[field];
  return createHash("sha256")
    .update("deployment-receipt/v1:" + JSON.stringify(ordered), "utf8")
    .digest("hex");
}

/**
 * Issue a deployment receipt record: stamps the canonical hash and
 * validates before returning.
 * @param {Omit<DeploymentReceiptRecord, "deployReceiptHash">} fields
 * @returns {DeploymentReceiptRecord}
 */
export function createDeploymentReceiptRecord(fields) {
  const record = { ...fields, deployReceiptHash: computeDeploymentReceiptHash(fields) };
  const result = validateDeploymentReceiptRecord(record);
  if (!result.valid) {
    const err = new Error(
      "createDeploymentReceiptRecord: record failed validation: " + result.errors.join(", ")
    );
    err.code = "INVALID_DEPLOYMENT_RECEIPT";
    err.errors = result.errors;
    throw err;
  }
  return record;
}

/**
 * @param {unknown} record
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateDeploymentReceiptRecord(record) {
  const errors = [];
  if (record === null || typeof record !== "object" || Array.isArray(record)) {
    return { valid: false, errors: ["NOT_AN_OBJECT"] };
  }
  for (const key of Object.keys(record)) {
    if (!DEPLOYMENT_RECEIPT_FIELDS.includes(key)) errors.push("UNKNOWN_FIELD:" + key);
  }
  for (const field of ["repository", "deployTarget"]) {
    if (typeof record[field] !== "string" || record[field].trim() === "") {
      errors.push("MISSING_OR_EMPTY:" + field);
    }
  }
  if (typeof record.commitSHA !== "string" || !SHA_RE.test(record.commitSHA)) {
    errors.push("INVALID_COMMIT_SHA");
  }
  if (typeof record.deployedAt !== "string" || Number.isNaN(Date.parse(record.deployedAt))) {
    errors.push("INVALID_DEPLOYED_AT");
  }
  if (typeof record.deployReceiptHash !== "string" || !HASH_RE.test(record.deployReceiptHash)) {
    errors.push("INVALID_RECEIPT_HASH_FORMAT");
  } else if (errors.length === 0) {
    if (computeDeploymentReceiptHash(record) !== record.deployReceiptHash) {
      errors.push("HASH_MISMATCH");
    }
  }
  return { valid: errors.length === 0, errors };
}

/** Every field a production probe witness record may carry. Closed set. */
export const PRODUCTION_PROBE_FIELDS = Object.freeze([
  "deployTarget",
  "observedAt",
  "observedCommitSHA",
  "witness",
]);

/**
 * A probe record is a witness statement, not a hash-bound record: it names
 * who probed, what surface, when, and which commit the live surface
 * reported (null when the surface reports no commit identity at all).
 * @param {unknown} probe
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateProductionProbe(probe) {
  const errors = [];
  if (probe === null || typeof probe !== "object" || Array.isArray(probe)) {
    return { valid: false, errors: ["NOT_AN_OBJECT"] };
  }
  for (const key of Object.keys(probe)) {
    if (!PRODUCTION_PROBE_FIELDS.includes(key)) errors.push("UNKNOWN_FIELD:" + key);
  }
  for (const field of ["deployTarget", "witness"]) {
    if (typeof probe[field] !== "string" || probe[field].trim() === "") {
      errors.push("MISSING_OR_EMPTY:" + field);
    }
  }
  if (typeof probe.observedAt !== "string" || Number.isNaN(Date.parse(probe.observedAt))) {
    errors.push("INVALID_OBSERVED_AT");
  }
  if (
    probe.observedCommitSHA !== null &&
    (typeof probe.observedCommitSHA !== "string" || !SHA_RE.test(probe.observedCommitSHA))
  ) {
    errors.push("INVALID_OBSERVED_COMMIT_SHA");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * The deployment ceiling, as a pure function so it can be tested without
 * a filesystem. Inputs are pre-validated records (or null). Invalid
 * records must be filtered by the caller and reported separately — an
 * invalid record is named in the receipt text, never silently trusted
 * and never silently dropped.
 *
 * @param {{ commitSHA: string, receipt?: DeploymentReceiptRecord|null, probe?: ProductionProbe|null }} input
 * @returns {DeploymentAssessment}
 */
export function assessDeployment({ commitSHA, receipt = null, probe = null }) {
  const notes = [];
  const receiptForHead = receipt !== null && receipt.commitSHA === commitSHA;

  if (receipt) {
    notes.push(
      "deployment receipt record binds commit " + receipt.commitSHA +
      " to target \"" + receipt.deployTarget + "\" at " + receipt.deployedAt +
      " (deployReceiptHash " + receipt.deployReceiptHash.slice(0, 12) + "…)"
    );
    if (!receiptForHead) {
      notes.push(
        "receipt does NOT bind the commit under check " + commitSHA + " — it is stale for this claim"
      );
    }
  }
  if (probe) {
    notes.push(
      "production probe via " + probe.witness + " at " + probe.observedAt +
      " observed live commit " + (probe.observedCommitSHA ?? "(surface reports no commit identity)")
    );
  }

  // Contradictions first: a probe of a different target than the receipt
  // binds, a live surface that disagrees with a receipt binding THIS
  // commit, or a live surface that disagrees with the commit under check
  // itself — each blocks the claim outright. A stale receipt (another
  // commit) makes no claim about this commit, so it cannot block a probe
  // that agrees with it.
  if (probe && receipt && probe.deployTarget !== receipt.deployTarget) {
    notes.push(
      "PROBE MISMATCH: probe target \"" + probe.deployTarget +
      "\" is not the receipt's deploy target \"" + receipt.deployTarget + "\""
    );
    return { status: "BLOCKED", notes };
  }
  if (probe && probe.observedCommitSHA) {
    if (receiptForHead && probe.observedCommitSHA !== receipt.commitSHA) {
      notes.push(
        "PROBE MISMATCH: live surface reports " + probe.observedCommitSHA +
        " but the deployment receipt binds " + receipt.commitSHA
      );
      return { status: "BLOCKED", notes };
    }
    if (probe.observedCommitSHA !== commitSHA) {
      notes.push(
        "PROBE MISMATCH: live surface reports " + probe.observedCommitSHA +
        " but the commit under check is " + commitSHA
      );
      return { status: "BLOCKED", notes };
    }
  }

  if (receiptForHead && probe && probe.observedCommitSHA === commitSHA) {
    return { status: "VERIFIED", notes };
  }
  if (receiptForHead && probe) {
    notes.push("probe ran but the surface reports no commit identity; consistency with the receipt is not established");
    return { status: "INFERRED", notes };
  }
  if (receiptForHead) {
    notes.push("receipt without a production probe: the deploy event is recorded, the live surface was not observed");
    return { status: "INFERRED", notes };
  }
  if (probe && probe.observedCommitSHA === commitSHA) {
    notes.push("live surface observed at the commit under check, but no deployment receipt record binds the deploy event");
    return { status: "INFERRED", notes };
  }
  if (receipt || probe) {
    return { status: "INFERRED", notes };
  }
  notes.push("no deployment receipt record and no production probe: the deployment state of this commit is not observed");
  return { status: "UNKNOWN", notes };
}
