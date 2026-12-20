import { createHash } from 'node:crypto';
import type { ReconcileResult } from '../reconciliation/types.js';

type JsonRecord = Record<string, unknown>;

export type CheckRemediationSignal = {
  repository: string;
  pr: number;
  head: string;
  kind: 'ci_failed' | 'ci_cancelled';
  checkFingerprint: string;
};

function record(value: unknown): JsonRecord | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : undefined;
}

/** Persisted webhook metadata is a candidate, never proof of live PR state. */
export function deriveCheckRemediationSignal(payload: unknown): CheckRemediationSignal | null {
  const event = record(payload);
  const check = record(event?.check_run);
  const repository = record(event?.repository)?.full_name;
  const pr = check?.remediation_pr_number;
  const head = check?.head_sha;
  const name = check?.name;
  if (event?.action !== 'completed' || check?.status !== 'completed' ||
      (check.conclusion !== 'failure' && check.conclusion !== 'cancelled') ||
      typeof repository !== 'string' || !/^jussray\/[a-z0-9_.-]{1,100}$/i.test(repository) ||
      typeof pr !== 'number' || !Number.isSafeInteger(pr) || pr < 1 ||
      typeof head !== 'string' || !/^[a-f0-9]{40}$/i.test(head) || /^0+$/.test(head) ||
      typeof name !== 'string' || !name.trim() || name.length > 255 || /[\x00-\x1f\x7f]/.test(name)) return null;
  // Stable lane identity across heads, not a diagnosis or root-cause claim.
  const checkFingerprint = createHash('sha256').update(JSON.stringify([
    'github-check-lane-v1', repository.toLowerCase(), name.trim(),
  ])).digest('hex');
  return { repository, pr, head: head.toLowerCase(), kind: check.conclusion === 'cancelled' ? 'ci_cancelled' : 'ci_failed', checkFingerprint };
}

/** A proposal is stored locally; it does not authorize relay, mutation, or spending. */
export function buildCheckRemediationProposal(
  payload: unknown,
  evidence: { sourceEventId: string; evidenceId: string },
): ReconcileResult['proposedActions'][number] | null {
  const signal = deriveCheckRemediationSignal(payload);
  if (!signal || !evidence.sourceEventId.trim() || !evidence.evidenceId.trim()) return null;
  const key = createHash('sha256').update(JSON.stringify([
    signal.repository.toLowerCase(), signal.pr, signal.head, signal.kind, signal.checkFingerprint,
  ])).digest('hex');
  return {
    actionType: 'remediation_review',
    resourceType: 'pull_request',
    resourceId: String(signal.pr),
    requiresApproval: true,
    idempotencyKey: key,
    payload: { ...signal, target: 'codex', ...evidence },
  };
}
