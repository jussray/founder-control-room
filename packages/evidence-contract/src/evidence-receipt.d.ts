/**
 * EvidenceReceipt — the shared Juss & Co evidence contract.
 *
 * Exact type from the ecosystem target architecture
 * (~/workspace/ecosystem-build-20261202/TARGET.md, "Shared evidence contract").
 *
 * Receipts are NON-AUTHORIZING BY CONSTRUCTION: `authorizationGranted` is the
 * literal type `false`, so a receipt that grants authorization is
 * unrepresentable in TypeScript. The runtime validator
 * (src/receipt.mjs) enforces the same rule for untyped producers: any value
 * other than exactly `false` is rejected with NON_AUTHORIZING_VIOLATION.
 *
 * A receipt is evidence about one criterion, observed at one moment, for one
 * exact commit. It is never an approval, a merge gate pass, or a deployment
 * authorization. A hash proves the receipt's fields have not changed since
 * issuance; it does not prove the observed fact is still true (Truth Lease).
 */

export type EvidenceStatus =
  | "VERIFIED"
  | "INFERRED"
  | "UNKNOWN"
  | "BLOCKED"
  | "SUPERSEDED";

export interface EvidenceReceipt {
  /** Application identity, e.g. "founder-control-room". */
  application: string;
  /** Repository the evidence was observed in, e.g. "jussray/founder-control-room". */
  repository: string;
  /** Exact commit the evidence describes (full 40- or 64-char hex SHA). */
  commitSHA: string;
  /** The single criterion this receipt speaks to, e.g. "inventory", "auth". */
  criterion: string;
  /** ISO-8601 timestamp of the observation. */
  observedAt: string;
  /**
   * SHA-256 over the canonical serialization of the receipt's content
   * fields. Canonical form is defined in src/receipt.mjs (CANONICAL_HASH_SPEC)
   * and README.md: the string "evidence-receipt/v1:" followed by
   * JSON.stringify of the content fields with keys in lexicographic order,
   * no whitespace, UTF-8 encoded. Stored as lowercase hex, no prefix.
   */
  evidenceHash: string;
  /** Where the evidence came from, e.g. "evidence-contract-checker scan: src/auth (6 real files)". */
  evidenceSource: string;
  status: EvidenceStatus;
  /** Always false. Receipts never grant authorization. */
  authorizationGranted: false;
  /**
   * Optional extension (the specced fields above are unchanged):
   * required when status is "SUPERSEDED" — the evidenceHash of the receipt
   * that supersedes this one, or another unambiguous reference to it.
   * Forbidden for every other status.
   */
  supersededBy?: string;
}

/** Content fields covered by the canonical hash (evidenceHash itself excluded). */
export type EvidenceReceiptContent = Omit<EvidenceReceipt, "evidenceHash">;

export type FreshnessState = "CURRENT" | "STALE" | "FUTURE" | "INVALID";

export interface FreshnessReport {
  state: FreshnessState;
  /** Milliseconds between observedAt and the evaluation instant; null when observedAt is unparseable. */
  ageMs: number | null;
  /** The maxAgeMs the evaluation was made against. */
  maxAgeMs: number;
}

export interface ValidationResult {
  valid: boolean;
  /** Machine-readable failure codes; empty when valid. */
  errors: string[];
}
