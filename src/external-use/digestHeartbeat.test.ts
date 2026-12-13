import { describe, expect, it } from 'vitest';
import { shouldSuppressEmptyDigest } from './digestHeartbeat.js';

const now = new Date('2026-12-03T20:00:00Z');
const empty = { itemCount: 0, newItemCount: 0, warnings: ['exa_unavailable', 'github_unavailable'] };
const receipt = {
  item_count: 0,
  new_item_count: 0,
  warnings: ['github_unavailable', 'exa_unavailable'],
  completed_at: '2026-12-03T19:00:00Z',
  resend_email_id: 'synthetic-message-id',
};

describe('external-use empty digest heartbeat', () => {
  it('suppresses identical empty warnings regardless of ordering', () => {
    expect(shouldSuppressEmptyDigest(empty, receipt, now)).toBe(true);
  });
  it('sends first observation', () => {
    expect(shouldSuppressEmptyDigest(empty, null, now)).toBe(false);
  });
  it('sends newly tracked evidence', () => {
    expect(shouldSuppressEmptyDigest({ ...empty, itemCount: 1, newItemCount: 1 }, receipt, now)).toBe(false);
  });
  it('preserves nonempty reports even without new evidence', () => {
    expect(shouldSuppressEmptyDigest({ ...empty, itemCount: 1 }, receipt, now)).toBe(false);
  });
  it('sends recovery and changed warnings', () => {
    expect(shouldSuppressEmptyDigest({ ...empty, warnings: [] }, receipt, now)).toBe(false);
    expect(shouldSuppressEmptyDigest({ ...empty, warnings: ['different_failure'] }, receipt, now)).toBe(false);
  });
  it('sends when the ledger becomes empty', () => {
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, item_count: 1 }, now)).toBe(false);
  });
  it('sends a heartbeat at the 24 hour boundary', () => {
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, completed_at: '2026-12-02T20:00:00Z' }, now)).toBe(false);
  });
  it('does not suppress when delivery acknowledgement is absent', () => {
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, resend_email_id: '' }, now)).toBe(false);
  });
  it('rejects invalid, future or malformed receipt evidence', () => {
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, completed_at: 'invalid' }, now)).toBe(false);
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, completed_at: '2026-12-03T21:00:00Z' }, now)).toBe(false);
    expect(shouldSuppressEmptyDigest(empty, { ...receipt, warnings: null }, now)).toBe(false);
  });
});
