import { describe, expect, it } from 'vitest';
import { buildInitiativeExecutionSnapshot } from './initiativeExecution.js';

function snapshot(date: string) {
  const value = buildInitiativeExecutionSnapshot('johnstown-ai-center', new Date(date + 'T12:00:00Z'));
  if (!value) throw new Error('Missing initiative snapshot');
  return value;
}

describe('initiative execution evidence at a given date', () => {
  it('uses only receipts observed on or before the requested UTC date', () => {
    const value = snapshot('2026-09-13');
    expect(value.evidenceObservedThrough).toBe('2026-09-09');
    expect(value.receipts.every((receipt) => receipt.observedAt <= '2026-09-13')).toBe(true);
    expect(value.receipts.some((receipt) => receipt.id === 'city:document-review:2026-09-14')).toBe(false);
  });

  it('cannot verify gates from evidence that has not been observed yet', () => {
    const value = snapshot('2026-09-08');
    expect(value.receipts).toHaveLength(0);
    expect(value.evidenceObservedThrough).toBe('');
    expect(value.gates.some((gate) => gate.status === 'VERIFIED' || gate.status === 'PARTIAL')).toBe(false);
    expect(value.authority.canAuthorize).toBe(false);
  });

  it('admits a receipt on its observation date and honors inclusive expiry', () => {
    const freshness = (date: string) => snapshot(date).receipts
      .find((receipt) => receipt.id === 'city:document-review:2026-09-14')?.freshness;
    expect(freshness('2026-09-14')).toBe('CURRENT');
    expect(freshness('2026-10-14')).toBe('CURRENT');
    expect(freshness('2026-10-15')).toBe('STALE');
  });
});
