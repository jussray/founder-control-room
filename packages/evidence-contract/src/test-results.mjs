/**
 * Test-result records and the tests-criterion ceiling.
 *
 * Added 2026-12-02 under the execution-audit action "Evidence: Require
 * commit SHAs, test results, deployment receipts and production
 * verification." Before this module, the checker called tests VERIFIED
 * when test files and a test command merely existed — presence dressed
 * as a result. Now VERIFIED requires a test-result record binding a run
 * of a named suite to the exact commit under check, with pass/fail
 * counts:
 *
 *   VERIFIED  a record for the exact commit, failed = 0, passed > 0.
 *   BLOCKED   a record for the exact commit with failed > 0 — the suite
 *             is red at this commit and the counts are named.
 *   INFERRED  the ceiling for everything weaker: presence without a
 *             record, a record for another commit (stale), or a record
 *             of an empty run (0 passed, 0 failed proves nothing).
 *   UNKNOWN   no test files and no record observed.
 *
 * @typedef {import("./evidence-records.d.ts").TestResultRecord} TestResultRecord
 * @typedef {import("./evidence-records.d.ts").TestResultsAssessment} TestResultsAssessment
 */

const SHA_RE = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

/** Every field a test-result record may carry. Closed set. */
export const TEST_RESULT_FIELDS = Object.freeze([
  "commitSHA",
  "failed",
  "observedAt",
  "passed",
  "skipped",
  "suite",
]);

/**
 * @param {unknown} record
 * @returns {{ valid: boolean, errors: string[] }}
 */
export function validateTestResultRecord(record) {
  const errors = [];
  if (record === null || typeof record !== "object" || Array.isArray(record)) {
    return { valid: false, errors: ["NOT_AN_OBJECT"] };
  }
  for (const key of Object.keys(record)) {
    if (!TEST_RESULT_FIELDS.includes(key)) errors.push("UNKNOWN_FIELD:" + key);
  }
  if (typeof record.suite !== "string" || record.suite.trim() === "") {
    errors.push("MISSING_OR_EMPTY:suite");
  }
  if (typeof record.commitSHA !== "string" || !SHA_RE.test(record.commitSHA)) {
    errors.push("INVALID_COMMIT_SHA");
  }
  if (typeof record.observedAt !== "string" || Number.isNaN(Date.parse(record.observedAt))) {
    errors.push("INVALID_OBSERVED_AT");
  }
  for (const field of ["passed", "failed"]) {
    if (!Number.isInteger(record[field]) || record[field] < 0) {
      errors.push("INVALID_COUNT:" + field);
    }
  }
  if (record.skipped !== undefined && (!Number.isInteger(record.skipped) || record.skipped < 0)) {
    errors.push("INVALID_COUNT:skipped");
  }
  return { valid: errors.length === 0, errors };
}

/**
 * The tests ceiling, as a pure function. The record input is a
 * pre-validated record (or null); invalid records are the caller's to
 * name, never to trust.
 *
 * @param {{ commitSHA: string, record?: TestResultRecord|null, testFileCount: number, hasTestCommand: boolean }} input
 * @returns {TestResultsAssessment}
 */
export function assessTestResults({ commitSHA, record = null, testFileCount, hasTestCommand }) {
  const notes = [];
  if (testFileCount > 0) {
    notes.push(
      testFileCount + " test files present" +
      (hasTestCommand ? " and a test command is declared" : " but no declared test command")
    );
  }
  if (record) {
    notes.push(
      "test-result record: suite \"" + record.suite + "\" at commit " + record.commitSHA +
      " — passed " + record.passed + ", failed " + record.failed +
      (record.skipped !== undefined ? ", skipped " + record.skipped : "") +
      ", observed " + record.observedAt
    );
    if (record.commitSHA === commitSHA) {
      if (record.failed > 0) {
        notes.push("the bound suite is RED at the commit under check");
        return { status: "BLOCKED", notes };
      }
      if (record.passed > 0) {
        return { status: "VERIFIED", notes };
      }
      notes.push("the bound run is empty (0 passed, 0 failed): an empty run proves nothing");
      return { status: "INFERRED", notes };
    }
    notes.push("record does NOT bind the commit under check " + commitSHA + " — it is stale for this claim");
    return { status: "INFERRED", notes };
  }
  if (testFileCount > 0) {
    notes.push("presence only: no test-result record binds a run to this commit, and a bare \"tests exist\" no longer earns VERIFIED");
    return { status: "INFERRED", notes };
  }
  notes.push("no test files and no test-result record observed in the scanned locations");
  return { status: "UNKNOWN", notes };
}
