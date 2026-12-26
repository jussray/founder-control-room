import type { Gate, ReleaseGate } from './readiness.js';

/**
 * Exact-head check audit. Skipped is not proven: a skip counts only as
 * skipped-by-condition with the workflow condition cited and the diff shown
 * not to trigger it. Needs-chain skips and unreplaced cancellations block.
 */
export type CheckConclusion = 'success' | 'failure' | 'skipped' | 'cancelled' | 'pending' | 'startup_failure';

export interface CheckRun {
  name: string;
  headSha: string;
  conclusion: CheckConclusion;
  completedAt: string;
  skipKind?: 'condition' | 'needs-chain';
  skipCondition?: string;
  diffTriggersCondition?: boolean;
  supersededByCompleted?: boolean;
}

export interface CheckAudit {
  gate: ReleaseGate;
  blockers: string[];
  classified: Record<string, Gate>;
}

export function auditChecks(head: string, requiredNames: string[], runs: CheckRun[], evidenceId: string): CheckAudit {
  const blockers: string[] = [];
  const classified: Record<string, Gate> = {};
  if (!/^[0-9a-f]{40}$/.test(head)) blockers.push('checks: exact head required');
  if (requiredNames.length === 0) blockers.push('checks: required inventory unavailable');
  if (!evidenceId?.trim()) blockers.push('checks: evidence receipt required');
  const exact = runs.filter((r) => r.headSha === head);
  if (runs.length > 0 && exact.length === 0) blockers.push('checks: no runs on exact head — stale proof does not transfer');
  for (const name of requiredNames) {
    const matches = exact.filter((r) => r.name === name)
      .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
    const latest = matches[0];
    if (!latest) { classified[name] = 'UNKNOWN'; blockers.push(`${name}: missing on exact head`); continue; }
    switch (latest.conclusion) {
      case 'success': classified[name] = 'PASS'; break;
      case 'failure':
      case 'startup_failure':
        classified[name] = 'FAIL'; blockers.push(`${name}: ${latest.conclusion}`); break;
      case 'pending': classified[name] = 'UNKNOWN'; blockers.push(`${name}: pending`); break;
      case 'cancelled':
        if (latest.supersededByCompleted) classified[name] = 'SKIPPED';
        else { classified[name] = 'UNKNOWN'; blockers.push(`${name}: cancelled without completed replacement — not proof`); }
        break;
      case 'skipped':
        if (latest.skipKind === 'condition' && latest.skipCondition && latest.diffTriggersCondition === false) {
          classified[name] = 'SKIPPED';
        } else {
          classified[name] = 'UNKNOWN';
          blockers.push(`${name}: skipped without condition proof — not proof`);
        }
        break;
      default:
        classified[name] = 'UNKNOWN'; blockers.push(`${name}: unknown provider conclusion`);
        break;
    }
  }
  const status: Gate = Object.values(classified).includes('FAIL')
    ? 'FAIL' : blockers.length ? 'UNKNOWN' : 'PASS';
  return {
    gate: { id: 'github:required-checks', required: true, status, verifiedSha: status === 'PASS' ? head : '', evidenceId: status === 'PASS' ? evidenceId : '' },
    blockers,
    classified,
  };
}
