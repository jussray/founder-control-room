import { describe, expect, it } from 'vitest';
import { buildCheckRemediationProposal, deriveCheckRemediationSignal } from '../remediationSignal.js';

const head = 'a'.repeat(40);
const event = { action: 'completed', repository: { full_name: 'jussray/example' },
  check_run: { status: 'completed', conclusion: 'failure', head_sha: head, remediation_pr_number: 7 } };
const evidence = { sourceEventId: 'event-1', evidenceId: 'evidence-1' };

describe('check remediation intake', () => {
  it('creates a minimized approval-required proposal tied to persisted evidence', () => {
    const signal = deriveCheckRemediationSignal(event);
    expect(signal).toEqual({ repository: 'jussray/example', pr: 7, head, kind: 'ci_failed' });
    const proposal = buildCheckRemediationProposal(event, evidence);
    expect(proposal).toMatchObject({
      actionType: 'remediation_review', resourceType: 'pull_request', resourceId: '7',
      requiresApproval: true, payload: { ...signal, ...evidence, target: 'codex' },
    });
    expect(proposal?.idempotencyKey).toMatch(/^[a-f0-9]{64}$/);
    expect(Object.keys(proposal?.payload ?? {}).sort()).toEqual([
      'evidenceId', 'head', 'kind', 'pr', 'repository', 'sourceEventId', 'target',
    ]);
  });
  it('deduplicates the same subject and distinguishes successor heads', () => {
    const first = buildCheckRemediationProposal(event, evidence);
    expect(buildCheckRemediationProposal(event, { ...evidence, evidenceId: 'other' })?.idempotencyKey)
      .toBe(first?.idempotencyKey);
    expect(buildCheckRemediationProposal({ ...event, check_run: { ...event.check_run, head_sha: 'b'.repeat(40) } }, evidence)?.idempotencyKey)
      .not.toBe(first?.idempotencyKey);
  });
  it('does not propose work without valid failed-check metadata and persisted evidence references', () => {
    for (const candidate of [
      null, [], { ...event, action: 'created' },
      { ...event, repository: { full_name: 'other/example' } },
      { ...event, check_run: { ...event.check_run, conclusion: 'cancelled' } },
      { ...event, check_run: { ...event.check_run, remediation_pr_number: 0 } },
      { ...event, check_run: { ...event.check_run, head_sha: 'abc' } },
      { ...event, check_run: { ...event.check_run, remediation_pr_number: '7' } },
    ]) expect(buildCheckRemediationProposal(candidate, evidence)).toBeNull();
    expect(buildCheckRemediationProposal(event, { ...evidence, evidenceId: '' })).toBeNull();
    expect(buildCheckRemediationProposal(event, { ...evidence, sourceEventId: '' })).toBeNull();
  });
});
