import { createHash } from 'node:crypto';

const SOURCE_CHECKS = new Map([
  ['Test\u0000Run tests', 'unit-test'],
  ['Lint\u0000Lint', 'lint'],
  ['Type check\u0000Type check', 'typecheck'],
]);
const FAMILY = /^sha256:[a-f0-9]{64}$/;
const REPOSITORY = 'jussray/founder-control-room';

export function buildSourceCheckFamily(receipt) {
  const handoff = receipt?.handoff;
  if (receipt?.repository !== REPOSITORY || receipt.runConclusion !== 'failure' ||
      receipt.runAttempt !== 1 || !Number.isSafeInteger(receipt.workflowId) || receipt.workflowId < 1 ||
      handoff?.state !== 'LOCAL_PROPOSAL_ELIGIBLE' || handoff.reason !== 'known_failed_source_check' ||
      handoff.proposalEligible !== true || handoff.mutationAuthorized !== false ||
      handoff.retryAuthorized !== false || handoff.mergeAuthorized !== false ||
      handoff.deployAuthorized !== false || !Array.isArray(handoff.failedChecks) ||
      handoff.failedChecks.length < 1 || handoff.failedChecks.length > SOURCE_CHECKS.size) return null;

  const codes = handoff.failedChecks.map(item => typeof item?.job === "string" && typeof item?.step === "string"
    ? SOURCE_CHECKS.get(`${item.job}\u0000${item.step}`) : undefined);
  if (codes.some(code => !code) || new Set(codes).size !== codes.length) return null;
  const checkCodes = codes.toSorted();
  const subject = [REPOSITORY, receipt.workflowId, ...checkCodes];
  return Object.freeze({
    fingerprint: 'sha256:' + createHash('sha256').update(JSON.stringify(subject)).digest('hex'),
    checkCodes: Object.freeze(checkCodes),
    relation: 'same-check-family-not-confirmed-cause',
  });
}

// Imported Git history can only hold a proposal. It never clears a gate or creates new authority.
export function classifyRepeatRepair(family, commitMessages = []) {
  if (!FAMILY.test(family?.fingerprint ?? '') || !Array.isArray(commitMessages)) {
    return 'family-evidence-unavailable';
  }
  for (const raw of commitMessages.slice(0, 12)) {
    if (typeof raw !== 'string' || raw.length > 16000) continue;
    const lines = raw.trim().split(/\r?\n/);
    if (!/^fix\(ai-repair\): repair failed CI \[ai-repair [12]\/2\]$/.test(lines[0])) continue;
    const families = lines.filter(line => line.startsWith('Failure-Family: '));
    const attempts = lines.filter(line => /^Failure-Fingerprint: sha256:[a-f0-9]{64}$/.test(line));
    const runs = lines.filter(line => /^Failed-Run: [1-9][0-9]*$/.test(line));
    if (families.length === 1 && families[0] === `Failure-Family: ${family.fingerprint}` &&
        attempts.length === 1 && runs.length === 1) return 'repeated-check-family-needs-triage';
  }
  return 'no-matching-import-in-bounded-history';
}
