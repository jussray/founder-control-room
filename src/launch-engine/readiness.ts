import type { ProofSignal } from '../proof-engine/readiness.js';

/**
 * Launch-engine readiness kernel (Dot architecture, 2026-12-17).
 * Extends proof-engine/readiness: that module scores proof signals;
 * this module is the fail-closed release decision over exact-head gates.
 * It grants no authority — it only computes whether evidence permits launch.
 */
export type Gate = 'PASS' | 'FAIL' | 'UNKNOWN' | 'SKIPPED';

export interface ReleaseGate {
  id: string;
  required: boolean;
  status: Gate;
  verifiedSha: string;
  evidenceId: string;
}

const SHA = /^[0-9a-f]{40}$/;

/** Central release decision. Fail closed: anything but exact-head PASS blocks. */
export function canLaunch(head: string, gates: ReleaseGate[]): boolean {
  const required = gates.filter((g) => g.required);
  return Boolean(head) && SHA.test(head) &&
    required.length > 0 &&
    required.every((g) =>
      g.status === 'PASS' &&
      g.verifiedSha === head &&
      Boolean(g.evidenceId?.trim()),
    );
}

export interface ReadinessVerdict {
  canLaunch: boolean;
  head: string;
  blockers: string[];
  authority: 'none';
}

export function evaluateReadiness(head: string, gates: ReleaseGate[]): ReadinessVerdict {
  const blockers: string[] = [];
  if (!SHA.test(head ?? '')) blockers.push('head: missing or not an exact 40-char SHA');
  const required = gates.filter((g) => g.required);
  if (required.length === 0) blockers.push('gates: no required gates defined — readiness is UNKNOWN, not PASS');
  const seen = new Set<string>();
  for (const gate of required) {
    if (seen.has(gate.id)) blockers.push(`${gate.id}: ambiguous duplicate gate`);
    seen.add(gate.id);
    if (gate.status !== 'PASS') blockers.push(`${gate.id}: ${gate.status}`);
    else if (gate.verifiedSha !== head) blockers.push(`${gate.id}: verifiedSha does not match exact head`);
    else if (!gate.evidenceId?.trim()) blockers.push(`${gate.id}: PASS without evidenceId is not proof`);
  }
  return { canLaunch: blockers.length === 0 && canLaunch(head, gates), head, blockers, authority: 'none' };
}

/** Map an existing proof-engine signal onto a release gate without re-scoring it. */
export function gateFromProofSignal(signal: ProofSignal, required = true): ReleaseGate {
  const commit = signal.evidence.find((ref) => /^commit:[0-9a-f]{40}$/.test(ref));
  const evidence = signal.evidence.find((ref) => !ref.startsWith('commit:'));
  return {
    id: signal.id,
    required,
    status: signal.status === 'verified' ? 'PASS' : signal.status === 'blocked' ? 'FAIL' : 'UNKNOWN',
    verifiedSha: commit ? commit.slice(7) : '',
    evidenceId: evidence ?? '',
  };
}
