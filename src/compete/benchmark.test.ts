import { describe, expect, it } from 'vitest';
import { compareBenchmarks } from './benchmark.js';

const base = { workloadHash: 'a'.repeat(64), cases: [
  { id: 'one', passed: true, durationMs: 100, costMicros: 10 },
  { id: 'two', passed: true, durationMs: 100, costMicros: 10 },
] };
describe('compete benchmark', () => {
  it('counts failed attempts in cost and time per success', () => {
    const result = compareBenchmarks(base, { ...base, cases: [
      { id: 'one', passed: true, durationMs: 50, costMicros: 5 },
      { id: 'two', passed: false, durationMs: 100, costMicros: 10 },
    ] });
    expect(result.candidate.successRate).toBe(0.5);
    expect(result.candidate.costPerSuccessMicros).toBe(15);
    expect(result.candidate.durationPerSuccessMs).toBe(150);
    expect(result.eligible).toBe(false);
  });
  it('rejects different workloads and duplicate cases', () => {
    expect(() => compareBenchmarks(base, { ...base, workloadHash: 'b'.repeat(64) })).toThrow();
    expect(() => compareBenchmarks(base, { ...base, cases: [base.cases[0], base.cases[0]] })).toThrow();
  });
  it('does not claim improvement with zero successes', () => {
    const result = compareBenchmarks(base, { ...base, cases: base.cases.map(c => ({ ...c, passed: false })) });
    expect(result.candidate.costPerSuccessMicros).toBeNull();
    expect(result.eligible).toBe(false);
  });
  it('rejects invalid metrics', () => {
    expect(() => compareBenchmarks(base, { ...base, cases: [{ ...base.cases[0], costMicros: -1 }, base.cases[1]] })).toThrow();
  });
  it('allows comparison with equal quality and lower measured cost', () => {
    const result = compareBenchmarks(base, { ...base, cases: base.cases.map(c => ({ ...c, costMicros: 5 })) });
    expect(result.eligible).toBe(true);
    expect(result.costReduction).toBe(0.5);
  });
});
