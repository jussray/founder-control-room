/**
 * EvidenceReceipt core: canonical hashing, issuance, validation, freshness.
 *
 * Zero dependencies (Node >= 20, node:crypto only) so the contract can be
 * consumed by any application in the portfolio without a build step.
 *
 * @typedef {import("./evidence-receipt.d.ts").EvidenceReceipt} EvidenceReceipt
 * @typedef {import("./evidence-receipt.d.ts").EvidenceReceiptContent} EvidenceReceiptContent
 * @typedef {import("./evidence-receipt.d.ts").ValidationResult} ValidationResult
 * @typedef {import("./evidence-receipt.d.ts").FreshnessReport} FreshnessReport
 */

import { createHash } from "node:crypto";

export const EVIDENCE_STATUSES = Object.freeze([
  "VERIFIED",
  "INFERRED",
  "UNKNOWN",
  "BLOCKED",
  "SUPERSEDED",
]);

/** Every field a receipt may carry: the specced fields plus the optional
 *  supersededBy extension. Anything else is rejected — a contract that
 *  silently ignores extra fields is not a contract. */
export const RECEIPT_FIELDS = Object.freeze([
  "application",
  "authorizationGranted",
  "commitSHA",
  "criterion",
  "evidenceHash",
  "evidenceSource",
  "observedAt",
  "repository",
  "status",
  "supersededBy",
]);

/** Content fields covered by the canonical hash (all fields except
 *  evidenceHash itself), listed in canonical lexicographic order. */
export const HASHED_FIELDS = Object.freeze([
  "application",
  "authorizationGranted",
  "commitSHA",
  "criterion",
  "evidenceSource",
  "observedAt",
  "repository",
  "status",
  "supersededBy",
]);

export const CANONICAL_HASH_SPEC =
  "evidence-receipt/v1 — sha256, lowercase hex, of the UTF-8 string " +
  '"evidence-receipt/v1:" + JSON.stringify(orderedContent), where ' +
  "orderedContent contains exactly the receipt's content fields (every " +
  "field except evidenceHash; supersededBy only when present) with keys " +
  "inserted in lexicographic order and no whitespace. Adding, removing, " +
  "or altering any content field after issuance — including supersededBy " +
  "— changes the hash and fails verification.";

const SHA_RE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;
const HASH_RE = /^[0-9a-f]{64}$/;

/**
 * Canonical hash input string for receipt content.
 * @param {EvidenceReceiptContent} content
 * @returns {string}
 */
export function canonicalHashInput(content) {
  const ordered = {};
  for (const field of HASHED_FIELDS) {
    if (content[field] !== undefined) ordered[field] = content[field];
  }
  return "evidence-receipt/v1:" + JSON.stringify(ordered);
}

/**
 * @param {EvidenceReceiptContent} content
 * @returns {string} lowercase hex SHA-256
 */
export function computeEvidenceHash(content) {
  return createHash("sha256").update(canonicalHashInput(content), "utf8").digest("hex");
}

/**
 * Issue a receipt: stamps authorizationGranted:false (any other supplied
 * value is refused, never silently corrected) and computes the hash.
 * The issued receipt is validated before it is returned.
 * @param {Omit<EvidenceReceiptContent, "authorizationGranted"> & { authorizationGranted?: false }} fields
 * @returns {EvidenceReceipt}
 */
export function createReceipt(fields) {
  if (fields === null || typeof fields !== "object" || Array.isArray(fields)) {
    throw new TypeError("createReceipt: fields object is required");
  }
  if (fields.authorizationGranted !== undefined && fields.authorizationGranted !== false) {
    const err = new Error(
      "createReceipt: receipts are non-authorizing; authorizationGranted must be false"
    );
    err.code = "NON_AUTHORIZING_VIOLATION";
    throw err;
  }
  const content = {
    application: fields.application,
    repository: fields.repository,
    commitSHA: fields.commitSHA,
    criterion: fields.criterion,
    observedAt: fields.observedAt,
    evidenceSource: fields.evidenceSource,
    status: fields.status,
    authorizationGranted: false,
  };
  if (fields.supersededBy !== undefined) content.supersededBy = fields.supersededBy;
  const receipt = { ...content, evidenceHash: computeEvidenceHash(content) };
  const result = validateReceipt(receipt);
  if (!result.valid) {
    const err = new Error(
      "createReceipt: issued receipt failed validation: " + result.errors.join(", ")
    );
    err.code = "INVALID_RECEIPT";
    err.errors = result.errors;
    throw err;
  }
  return receipt;
}

/**
 * Validate a receipt: shape, field rules, the non-authorizing invariant,
 * status-transition sanity, and hash integrity.
 * @param {unknown} receipt
 * @returns {ValidationResult}
 */
export function validateReceipt(receipt) {
  const errors = [];
  if (receipt === null || typeof receipt !== "object" || Array.isArray(receipt)) {
    return { valid: false, errors: ["NOT_AN_OBJECT"] };
  }
  for (const key of Object.keys(receipt)) {
    if (!RECEIPT_FIELDS.includes(key)) errors.push("UNKNOWN_FIELD:" + key);
  }
  const nonEmptyString = (field) => {
    if (typeof receipt[field] !== "string" || receipt[field].trim() === "") {
      errors.push("MISSING_OR_EMPTY:" + field);
    }
  };
  nonEmptyString("application");
  nonEmptyString("repository");
  nonEmptyString("criterion");
  nonEmptyString("evidenceSource");

  if (typeof receipt.commitSHA !== "string" || !SHA_RE.test(receipt.commitSHA)) {
    errors.push("INVALID_COMMIT_SHA");
  }
  if (typeof receipt.observedAt !== "string" || Number.isNaN(Date.parse(receipt.observedAt))) {
    errors.push("INVALID_OBSERVED_AT");
  }
  if (!EVIDENCE_STATUSES.includes(receipt.status)) {
    errors.push("INVALID_STATUS");
  }
  // Non-authorizing by construction: the field must be present and exactly
  // false. true, "false", 0, or a missing field all fail.
  if (receipt.authorizationGranted !== false) {
    errors.push("NON_AUTHORIZING_VIOLATION");
  }
  // Status-transition sanity: SUPERSEDED must name its successor; no other
  // status may carry a supersession reference.
  if (receipt.status === "SUPERSEDED") {
    if (typeof receipt.supersededBy !== "string" || receipt.supersededBy.trim() === "") {
      errors.push("SUPERSEDED_WITHOUT_REFERENCE");
    }
  } else if (receipt.supersededBy !== undefined) {
    errors.push("SUPERSEDED_BY_ON_NON_SUPERSEDED");
  }
  if (typeof receipt.evidenceHash !== "string" || !HASH_RE.test(receipt.evidenceHash)) {
    errors.push("INVALID_EVIDENCE_HASH_FORMAT");
  } else if (errors.length === 0) {
    // Hash is checked once the shape is sound, so a tampered field on an
    // otherwise well-formed receipt reports HASH_MISMATCH specifically.
    const content = { ...receipt };
    delete content.evidenceHash;
    if (computeEvidenceHash(content) !== receipt.evidenceHash) {
      errors.push("HASH_MISMATCH");
    }
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Freshness reporting (Truth Lease): a valid receipt can still be stale.
 * Freshness is reported, never folded into validity — a hash proves the
 * receipt has not changed, not that the observed fact is still true.
 * @param {EvidenceReceipt} receipt
 * @param {{ now?: Date|string|number, maxAgeMs: number }} options
 * @returns {FreshnessReport}
 */
export function assessFreshness(receipt, { now = new Date(), maxAgeMs } = {}) {
  if (typeof maxAgeMs !== "number" || !(maxAgeMs >= 0)) {
    throw new TypeError("assessFreshness: maxAgeMs (non-negative number) is required");
  }
  const observed = Date.parse(receipt?.observedAt ?? "");
  if (Number.isNaN(observed)) return { state: "INVALID", ageMs: null, maxAgeMs };
  const ageMs = new Date(now).getTime() - observed;
  if (ageMs < 0) return { state: "FUTURE", ageMs, maxAgeMs };
  return { state: ageMs <= maxAgeMs ? "CURRENT" : "STALE", ageMs, maxAgeMs };
}
