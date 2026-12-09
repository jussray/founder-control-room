import { describe, expect, it } from 'vitest';
import { buildCheckRemediationProposal, deriveCheckRemediationSignal } from '../remediationSignal.js';

const head = 'a'.repeat(40);
const event = { action: 'completed', repository: { full_name: 'jussray/example' },
  check_run: { name: 'schema', status: 'completed', conclusion: 'failure', head_sha: head, remediation_pr_number: 7 } };
const evidence = { sourceEventId: 'event-1', evidenceId: 'evidence-1' };

describe('check remediation intake', () => {
  it('creates a minimized approval-required proposal tied to persisted evidence', () => {
    const signal = deriveCheckRemediationSignal(event);
    expect(signal).toEqual({ repository: 'jussray/example', pr: 7, head, kind: 'ci_failed', checkFingerprint: expect.stringMatching(/^[a-f0-9]{64}$/) });
    const proposal = buildCheckRemediationProposal(event, evidence);
    expect(proposal).toMatchObject({
      actionType: 'remediation_review', resourceType: 'pull_request', resourceId: '7',
      requiresApproval: true, payload: { ...signal, ...evidence, target: 'codex' },
    });
    expect(proposal?.idempotencyKey).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.keys(proposal?.payload ?? {}).sort()).toEqual([
      'checkFingerprint', 'evidenceId', 'head', 'kind', 'pr', 'repository', 'sourceEventId', 'target',
    ]);
  });
  it('deduplicates the same subject and distinguishes successor heads', () => {
    const first = buildCheckRemediationProposal(event, evidence);
    expect(buildCheckRemediationProposal(event, { ...evidence, evidenceId: 'other' })?.idempotencyKey)
      .toBe(first?.idempotencyKey);
    expect(buildCheckRemediationProposal({ ...event, check_run: { ...event.check_run, head_sha: 'b'.repeat(40) } }, evidence)?.idempotencyKey)
      .not.toBe(first?.idempotencyKey);
  });
  it('separates unrelated failed checks on the same head and retains a stable lane fingerprint across heads', () => {
    const first = buildCheckRemediationProposal(event, evidence);
    const second = buildCheckRemediationProposal({ ...event, check_run: { ...event.check_run, name: 'PRIVATE_MARKER' } }, evidence);
    const successor = buildCheckRemediationProposal({ ...event, check_run: { ...event.check_run, head_sha: 'b'.repeat(40) } }, evidence);
    expect(first?.idempotencyKey).not.toBe(second?.idempotencyKey);
    if (!first?.payload || !successor?.payload) throw new Error('Expected persisted remediation proposals with payloads');
    expect(first.payload.checkFingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(first.payload.checkFingerprint).toBe(successor.payload.checkFingerprint);
    expect(first?.idempotencyKey).not.toBe(successor?.idempotencyKey);
    expect(second?.requiresApproval).toBe(true);
    expect(JSON.stringify(second)).not.toContain('PRIVATE_MARKER');
  });
  it('retains cancellation as a distinct approval-required review on the same exact check lane', () => {
    const cancelled = { ...event, check_run: { ...event.check_run, conclusion: 'cancelled' } };
    const failed = buildCheckRemediationProposal(event, evidence);
    const proposal = buildCheckRemediationProposal(cancelled, evidence);
    expect(proposal).toMatchObject({
      requiresApproval: true,
      payload: { kind: 'ci_cancelled', head, checkFingerprint: failed?.payload?.checkFingerprint },
    });
    expect(proposal?.idempotencyKey).not.toBe(failed?.idempotencyKey);
    expect(buildCheckRemediationProposal(cancelled, { ...evidence, evidenceId: 'other' })?.idempotencyKey)
      .toBe(proposal?.idempotencyKey);
    expect(buildCheckRemediationProposal(cancelled, { ...evidence, evidenceId: '' })).toBeNull();
  });
  it('rejects a null Git SHA for failed and cancelled remediation events', () => {
    for (const conclusion of ['failure', 'cancelled']) {
      const candidate = { ...event, check_run: { ...event.check_run, conclusion, head_sha: '0'.repeat(40) } };
      expect(deriveCheckRemediationSignal(candidate)).toBeNull();
      expect(buildCheckRemediationProposal(candidate, evidence)).toBeNull();
    }
  });
  it('rejects missing and malformed check identities', () => {
    for (const name of [undefined, '', '   ', 'a'.repeat(256), 'line\nbreak']) {
      expect(buildCheckRemediationProposal({ ...event, check_run: { ...event.check_run, name } }, evidence)).toBeNull();
    }
  });
  it('does not propose work without valid failed-check metadata and persisted evidence references', () => {
    for (const candidate of [
      null, [], { ...event, action: 'created' },
      { ...event, repository: { full_name: 'other/example' } },
      { ...event, check_run: { ...event.check_run, conclusion: 'success' } },
      { ...event, check_run: { ...event.check_run, conclusion: 'skipped' } },
      { ...event, check_run: { ...event.check_run, remediation_pr_number: 0 } },
      { ...event, check_run: { ...event.check_run, head_sha: 'abc' } },
      { ...event, check_run: { ...event.check_run, remediation_pr_number: '7' } },
    ]) expect(buildCheckRemediationProposal(candidate, evidence)).toBeNull();
    expect(buildCheckRemediationProposal(event, { ...evidence, evidenceId: '' })).toBeNull();
    expect(buildCheckRemediationProposal(event, { ...evidence, sourceEventId: '' })).toBeNull();
  });
});
