import { collectCloudflareBuild } from './cloudflareBuildObservation.js';
/** Read-only review kernel. Adapter observations are not independent proof or authority. */
type Registry = Readonly<Record<string, string>>;
const phases = ['local_test', 'ci_check', 'source_inspection', 'deployment_observation', 'runtime_observation'] as const;
type Phase = typeof phases[number];
type Outcome = 'pass' | 'fail' | 'blocked' | 'unknown';
const outcomes = ['pass', 'fail', 'blocked', 'unknown'] as const;
type Plan = Readonly<{ project: string; repo: string; head: string; artifact: string }>;
type Witness = Readonly<{ repo: string; head: string; artifact: string; phase: Phase; outcome: Outcome; observedAt: string; evidence: string }>;
const exact = (value: unknown, keys: string): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join(',') === keys.split(',').sort().join(',');
const hex = (value: unknown, pattern: RegExp): value is string => typeof value === 'string' && pattern.test(value);
const iso = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
export function createReviewPlan(registry: Registry, raw: unknown): Plan {
  if (!exact(raw, 'project,head,artifact') || typeof raw.project !== 'string' || !Object.hasOwn(registry, raw.project) || !hex(raw.head, /^[0-9a-f]{40}$/) || !hex(raw.artifact, /^[0-9a-f]{64}$/)) throw new Error('Invalid release plan');
  const repo = registry[raw.project];
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error('Invalid configured repository');
  return Object.freeze({ project: raw.project, repo, head: raw.head, artifact: raw.artifact });
}
function validateWitness(p: Plan, value: unknown): Witness | null {
  if (!exact(value, 'repo,head,artifact,phase,outcome,observedAt,evidence') || value.repo !== p.repo || value.head !== p.head || value.artifact !== p.artifact || !phases.includes(value.phase as Phase) || !outcomes.includes(value.outcome as Outcome) || !iso(value.observedAt) || !hex(value.evidence, /^[0-9a-f]{64}$/)) return null;
  return Object.freeze({ repo: p.repo, head: p.head, artifact: p.artifact, phase: value.phase as Phase, outcome: value.outcome as Outcome, observedAt: value.observedAt, evidence: value.evidence });
}
export async function runReleaseChecks(registry: Registry, rawPlans: readonly unknown[], adapter: (p: Plan) => Promise<unknown>, concurrency = 4) {
  if (!Array.isArray(rawPlans) || rawPlans.length < 1 || rawPlans.length > 10 || typeof adapter !== 'function' || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('Invalid release batch');
  const plans = rawPlans.map(p => createReviewPlan(registry, p));
  if (new Set(plans.map(p => p.repo.toLowerCase())).size !== plans.length) throw new Error('Duplicate repository');
  const check = async (p: Plan) => {
    try {
      const witness = validateWitness(p, await adapter(p));
      if (witness) return { project: p.project, status: 'adapter_reported_only' as const, witness };
    } catch { /* Do not leak provider errors. */ }
    return { project: p.project, status: 'blocked' as const };
  };
  const rows: Awaited<ReturnType<typeof check>>[] = [];
  for (let i = 0; i < plans.length; i += concurrency) rows.push(...await Promise.all(plans.slice(i, i + concurrency).map(check)));
  return rows;
}
export function buildReviewPacket(p: Plan, observations: readonly unknown[]) {
  const valid = observations.map(value => validateWitness(p, value)).filter((value): value is Witness => value !== null);
  const gates = Object.fromEntries(phases.map(phase => {
    const rows = valid.filter(row => row.phase === phase).sort((a, b) => b.observedAt.localeCompare(a.observedAt));
    const latest = rows[0];
    if (!latest) return [phase, 'unknown'];
    const tied = rows.filter(row => row.observedAt === latest.observedAt);
    return [phase, tied.every(row => row.outcome === latest.outcome) ? latest.outcome : 'blocked'];
  })) as Record<Phase, Outcome>;
  return { project: p.project, repo: p.repo, head: p.head, artifact: p.artifact, gates, evidenceTrust: 'adapter_reported_only' as const, authority: 'none' as const, activation: false as const };
}

/** The configured server caller supplies the provider target and token; no release authority is inferred. */
export async function reviewWithCloudflareBuild(p: Plan, observations: readonly unknown[], target: Parameters<typeof collectCloudflareBuild>[1], token: string, fetcher: typeof fetch = fetch) {
  const packet = buildReviewPacket(p, observations);
  return { ...packet, providerBuild: await collectCloudflareBuild(p, target, token, fetcher) };
}
