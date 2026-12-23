/**
 * Failure classification. Missing evidence is not a failed test, and
 * historical provenance blockers are their own evidence-recovery lane —
 * never current application defects, never auto-marked green.
 */
export type FailureClass =
  | 'failed-test'
  | 'missing-evidence'
  | 'stale-evidence'
  | 'skipped-unproven'
  | 'provenance-blocker'
  | 'credential-gated'
  | 'unknown';

export interface FailureInput {
  kind: string;
  detail?: string;
  evidencePresent?: boolean;
  exactHead?: boolean;
}

export interface ClassifiedFailure {
  class: FailureClass;
  lane: 'repair' | 'evidence-recovery' | 'founder-credential' | 'diagnose';
  blocksLaunch: true;
}

export function classifyFailure(input: FailureInput): ClassifiedFailure {
  const text = `${input.kind} ${input.detail ?? ''}`.toLowerCase();
  if (/provenance|direct-push|missing_trusted|unreviewed_first_parent/.test(text)) {
    return { class: 'provenance-blocker', lane: 'evidence-recovery', blocksLaunch: true };
  }
  if (/credential|secret|token|blank|missing.*key/.test(text)) {
    return { class: 'credential-gated', lane: 'founder-credential', blocksLaunch: true };
  }
  if (/skipped|cancelled/.test(text)) return { class: 'skipped-unproven', lane: 'repair', blocksLaunch: true };
  if (input.evidencePresent === false || /missing|no successful|not found|unproven|unknown/.test(text)) {
    return { class: 'missing-evidence', lane: 'evidence-recovery', blocksLaunch: true };
  }
  if (input.exactHead === false || /stale/.test(text)) {
    return { class: 'stale-evidence', lane: 'evidence-recovery', blocksLaunch: true };
  }
  if (/fail|error|red/.test(text)) return { class: 'failed-test', lane: 'repair', blocksLaunch: true };
  return { class: 'unknown', lane: 'diagnose', blocksLaunch: true };
}

export function summarizeFailures(inputs: FailureInput[]): Record<FailureClass, number> {
  const counts = {
    'failed-test': 0, 'missing-evidence': 0, 'stale-evidence': 0,
    'skipped-unproven': 0, 'provenance-blocker': 0, 'credential-gated': 0, unknown: 0,
  } satisfies Record<FailureClass, number>;
  for (const input of inputs) counts[classifyFailure(input).class]++;
  return counts;
}
