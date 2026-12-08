export interface BenchmarkCase {
  id: string;
  passed: boolean;
  durationMs: number;
  costMicros: number;
}
export interface BenchmarkRun {
  workloadHash: string;
  cases: readonly BenchmarkCase[];
}
function summarize(run: BenchmarkRun) {
  if (!/^[a-f0-9]{64}$/.test(run.workloadHash) || !run.cases.length) throw new Error('Invalid workload');
  const ids = new Set<string>();
  let successes = 0, cost = 0, duration = 0;
  for (const c of run.cases) {
    if (!c.id.trim() || ids.has(c.id) || typeof c.passed !== 'boolean' ||
        !Number.isSafeInteger(c.costMicros) || c.costMicros < 0 ||
        !Number.isFinite(c.durationMs) || c.durationMs < 0) throw new Error('Invalid benchmark case');
    ids.add(c.id);
    successes += Number(c.passed);
    cost += c.costMicros;
    duration += c.durationMs;
    if (!Number.isSafeInteger(cost) || !Number.isFinite(duration)) throw new Error('Metric overflow');
  }
  return { ids, successRate: successes / run.cases.length,
    costPerSuccessMicros: successes ? cost / successes : null,
    durationPerSuccessMs: successes ? duration / successes : null };
}
function reduction(base: number | null, candidate: number | null): number | null {
  return base !== null && base > 0 && candidate !== null ? (base - candidate) / base : null;
}
/** Compares supplied observations only; does not authenticate evidence or authorize execution. */
export function compareBenchmarks(baselineRun: BenchmarkRun, candidateRun: BenchmarkRun) {
  const { ids: baselineIds, ...baseline } = summarize(baselineRun);
  const { ids: candidateIds, ...candidate } = summarize(candidateRun);
  if (baselineRun.workloadHash !== candidateRun.workloadHash ||
      baselineIds.size !== candidateIds.size ||
      [...baselineIds].some(id => !candidateIds.has(id))) throw new Error('Workloads differ');
  const eligible = baseline.successRate > 0 && candidate.successRate >= baseline.successRate;
  return { baseline, candidate, eligible,
    costReduction: eligible ? reduction(baseline.costPerSuccessMicros, candidate.costPerSuccessMicros) : null,
    durationReduction: eligible ? reduction(baseline.durationPerSuccessMs, candidate.durationPerSuccessMs) : null,
    evidenceStatus: 'supplied-unverified' as const, executionAllowed: false as const };
}
