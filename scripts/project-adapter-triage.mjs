const SHA = /^[0-9a-f]{40}$/;
const MAX_RECEIPT_AGE_MS = 10 * 60_000;
const RUN = /^[1-9]\d*$/;

function validRun(value) {
  return typeof value === 'string' && RUN.test(value);
}

function exactBlobs(expected, actual) {
  return Boolean(expected && actual)
    && typeof expected === 'object' && !Array.isArray(expected)
    && typeof actual === 'object' && !Array.isArray(actual)
    && Object.keys(expected).length > 0
    && Object.keys(expected).length === Object.keys(actual).length
    && Object.entries(expected).every(([path, sha]) =>
      typeof sha === 'string' && SHA.test(sha) && Object.hasOwn(actual, path) && actual[path] === sha);
}

// This function produces a proposal only. There is no issue client or execution hook.
export function planFreshnessIncident(receipt, { checkoutSha, runId, runAttempt, adapters, now = Date.now() }) {
  const hold = (reason) => ({ decision: 'review-needed', reason, authorizesIssueWrite: false });
  if (!receipt || receipt.schemaVersion !== 1 || receipt.kind !== 'portfolio-project-adapter-freshness'
    || receipt.source !== 'github-api-read' || receipt.mutationAuthorized !== false
    || receipt.providerMutationPerformed !== false || typeof receipt.allFresh !== 'boolean') {
    return hold('invalid-receipt');
  }
  if (typeof checkoutSha !== 'string' || !SHA.test(checkoutSha) || receipt.checkoutSha !== checkoutSha
    || !validRun(runId) || !validRun(runAttempt) || receipt.runId !== runId || receipt.runAttempt !== runAttempt) {
    return hold('wrong-run-identity');
  }
  const observed = typeof receipt.checkedAt === 'string' ? Date.parse(receipt.checkedAt) : NaN;
  if (!Number.isFinite(observed) || new Date(observed).toISOString() !== receipt.checkedAt
    || !Number.isFinite(now) || observed > now || now - observed > MAX_RECEIPT_AGE_MS) {
    return hold('stale-or-invalid-receipt');
  }
  const expected = new Map(adapters.map(adapter => [adapter.id, adapter]));
  if (!expected.size || expected.size !== adapters.length || !Array.isArray(receipt.results)
    || receipt.adapterCount !== expected.size || receipt.results.length !== expected.size
    || new Set(receipt.results.map(item => item?.adapterId)).size !== expected.size
    || receipt.results.some(item => !expected.has(item?.adapterId))) {
    return hold('incomplete-or-foreign-adapter-set');
  }
  if (!receipt.allFresh) return hold('freshness-verifier-reported-drift-or-missing-proof');

  for (const item of receipt.results) {
    const adapter = expected.get(item.adapterId);
    const assessment = item.assessment;
    if (item.repository !== adapter.repository || item.auditedHead !== adapter.auditedSourceHead
      || typeof item.currentHead !== 'string' || !SHA.test(item.currentHead)
      || item.mainHeadConfirmedAfterBlobRead !== true || item.mutationAuthorized !== false
      || item.providerMutationPerformed !== false || assessment?.state !== 'verified'
      || assessment.freshness !== 'fresh'
      || !Array.isArray(assessment.contractPathsMissing) || assessment.contractPathsMissing.length !== 0
      || !Array.isArray(assessment.contractPathsDrifted) || assessment.contractPathsDrifted.length !== 0
      || !exactBlobs(adapter.auditedContractBlobs, item.auditedContractBlobs)
      || !exactBlobs(adapter.auditedContractBlobs, item.observedContractBlobs)) {
      return hold('incomplete-or-inconsistent-source-proof');
    }
  }
  return {
    decision: 'consider-closure',
    reason: 'fresh-complete-source-proof',
    authorizesIssueWrite: false,
  };
}
