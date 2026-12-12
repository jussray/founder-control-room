export type ProofStatus = 'verified' | 'warning' | 'blocked' | 'unknown';

export interface ProofSignal {
  id: string;
  provider: 'github' | 'supabase' | 'cloudflare' | 'playwright' | 'legal' | 'atlassian';
  label: string;
  status: ProofStatus;
  evidence: string[];
  checkedAt: string | null;
}

export interface ProofEngineSnapshot {
  projectSlug: string;
  score: number;
  status: 'ready' | 'conditional' | 'blocked';
  signals: ProofSignal[];
  blockers: string[];
  generatedAt: string;
}

// Match the existing one-hour evidence freshness lease; expiry is fail-closed.
const READINESS_MAX_AGE_MS = 60 * 60 * 1000;

const WEIGHT: Record<ProofStatus, number> = {
  verified: 1,
  warning: 0.5,
  unknown: 0.25,
  blocked: 0,
};

// The Bip release policy is explicit; arbitrary partial provider coverage is not readiness.
export const BIP_REQUIRED_PROOF_IDS = [
  'github:main-head',
  'github:required-checks',
  'cloudflare:deployed-version',
  'playwright:live-version',
  'playwright:critical-journeys',
  'supabase:privacy-acceptance',
  'atlassian:release-acceptance',
  'atlassian:no-unresolved-blockers',
] as const;

export const FCR_REQUIRED_PROOF_IDS = [
  'github:main-head',
  'github:required-checks',
  'github:release-provenance',
  'cloudflare:deployed-version',
  'playwright:live-version',
  'playwright:critical-journeys',
] as const;

function exactCommit(signal: ProofSignal | undefined): string | null {
  const refs = signal?.evidence.filter((ref) => ref.startsWith('commit:')) ?? [];
  if (refs.length !== 1 || !/^commit:[0-9a-f]{40}$/.test(refs[0])) return null;
  return refs[0].slice(7);
}

function evaluateRequiredCriteria(signals: ProofSignal[], requiredIds: readonly string[]): { score: number; blockers: string[] } {
  const blockers: string[] = [];
  const matching = (id: string) => signals.filter((signal) => signal.id === id);
  const heads = matching('github:main-head');
  const expected = heads.length === 1 && heads[0].provider === 'github' && heads[0].status === 'verified'
    ? exactCommit(heads[0]) : null;
  let passed = 0;
  for (const id of requiredIds) {
    const matches = matching(id);
    const signal = matches[0];
    if (matches.length !== 1) blockers.push(`${id}: ${matches.length ? 'ambiguous proof' : 'missing mandatory proof'}`);
    else if (signal.provider !== id.split(':')[0]) blockers.push(`${id}: wrong provider`);
    else if (signal.status !== 'verified') blockers.push(`${id}: ${signal.status}`);
    else if (!expected || exactCommit(signal) !== expected) blockers.push(`${id}: exact-head proof mismatch or missing`);
    else if (!signal.evidence.some((ref) => !ref.startsWith('commit:'))) blockers.push(`${id}: missing independent evidence reference`);
    else passed++;
  }
  return { score: Math.round(100 * passed / requiredIds.length), blockers };
}

export function buildProofEngineSnapshot(
  projectSlug: string,
  signals: ProofSignal[],
  now = new Date(),
): ProofEngineSnapshot {
  const checkedNow = now.getTime();
  const bounded = signals.map((signal) => {
    const evidence = signal.evidence
      .filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
      .slice(0, 20);
    let invalidReason: string | null = null;

    // A source-reported "verified" status alone is insufficient to establish freshness.
    if (signal.status === 'verified') {
      const checkedAtMs = signal.checkedAt ? Date.parse(signal.checkedAt) : NaN;
      if (!evidence.length) invalidReason = 'missing evidence';
      else if (!Number.isFinite(checkedAtMs)) invalidReason = 'missing or invalid verification time';
      else if (checkedAtMs > checkedNow) invalidReason = 'future-dated verification';
      else if (checkedNow - checkedAtMs > READINESS_MAX_AGE_MS) invalidReason = 'stale verification';
    }

    return {
      signal: { ...signal, evidence, status: invalidReason ? 'blocked' as const : signal.status },
      invalidReason,
    };
  });
  const boundedSignals = bounded.map((item) => item.signal);
  let score = boundedSignals.length === 0
    ? 0
    : Math.round(
        (boundedSignals.reduce((sum, signal) => sum + WEIGHT[signal.status], 0) /
          boundedSignals.length) *
          100,
      );
  const blockers = bounded
    .filter((item) => item.signal.status === 'blocked')
    .map(({ signal, invalidReason }) => `${signal.provider}: ${signal.label}${invalidReason ? ` (${invalidReason})` : ''}`);
  if (boundedSignals.length === 0) blockers.push('proof-engine: no proof signals observed');
  const requiredIds = projectSlug === 'sekret-bip' ? BIP_REQUIRED_PROOF_IDS
    : projectSlug === 'founder-control-room' ? FCR_REQUIRED_PROOF_IDS : null;
  if (requiredIds) {
    const required = evaluateRequiredCriteria(boundedSignals, requiredIds);
    score = required.score;
    blockers.push(...required.blockers);
  }
  const status = blockers.length > 0 ? 'blocked' : score === 100 ? 'ready' : 'conditional';

  return {
    projectSlug,
    score,
    status,
    signals: boundedSignals,
    blockers,
    generatedAt: now.toISOString(),
  };
}
