/**
 * Evidence record types consumed by the conformance checker.
 *
 * These are the machine records the hardened criteria bind to
 * (2026-12-02 execution-audit action: "Require commit SHAs, test results,
 * deployment receipts and production verification"). They are inputs to
 * EvidenceReceipt issuance, not receipts themselves: a checker receipt
 * cites them in its evidenceSource; the records never authorize anything.
 */

export interface DeploymentReceiptRecord {
  /** Repository the deployment belongs to, e.g. "jussray/founder-control-room". */
  repository: string;
  /** Exact commit that was deployed (full 40- or 64-char hex SHA). */
  commitSHA: string;
  /** ISO-8601 timestamp of the deployment. */
  deployedAt: string;
  /**
   * Where it was deployed, naming the provider identity — e.g. a Worker
   * name + version id, a Pages project + deployment id, a release name.
   */
  deployTarget: string;
  /**
   * SHA-256 over the record's content fields, canonical form
   * "deployment-receipt/v1" (defined in src/deployment-evidence.mjs).
   * A record edited after issuance fails validation and counts as no
   * receipt.
   */
  deployReceiptHash: string;
}

export interface ProductionProbe {
  /** The deploy target that was probed; must correspond to the claim. */
  deployTarget: string;
  /**
   * The commit the live surface reported for itself (e.g. a /version
   * endpoint's SHA), or null when the surface reports no commit identity.
   */
  observedCommitSHA: string | null;
  /** ISO-8601 timestamp of the probe. */
  observedAt: string;
  /** Who/what probed and how — an unambiguous witness reference. */
  witness: string;
}

export interface DeploymentAssessment {
  status: "VERIFIED" | "INFERRED" | "UNKNOWN" | "BLOCKED";
  /** Human-readable reasons, in order, including any named mismatch. */
  notes: string[];
}

export interface TestResultRecord {
  /** The suite that ran, e.g. "npm test" or a CI job name. */
  suite: string;
  /** Exact commit the run describes (full 40- or 64-char hex SHA). */
  commitSHA: string;
  passed: number;
  failed: number;
  skipped?: number;
  /** ISO-8601 timestamp of the run. */
  observedAt: string;
}

export interface TestResultsAssessment {
  status: "VERIFIED" | "INFERRED" | "UNKNOWN" | "BLOCKED";
  notes: string[];
}
