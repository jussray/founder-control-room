import { describe, expect, it } from 'vitest';
import { ingestSignals, spaceFeed } from '../signalIngestion.js';

const ev = (over: Record<string, unknown> = {}) => ({
  v: 1, type: 'help_needed', product: 'jussco-site', theme: 'lead-queue',
  count: 2, at: '2026-12-30T06:30:00Z', basis: 'founder_observed', ...over,
});

describe('signalIngestion', () => {
  it('fail-closed until armed: nothing accepted', () => {
    const r = ingestSignals(ev(), { armed: false });
    expect(r.state).toBe('fail_closed');
    expect(r.accepted).toBe(0);
  });
  it('accepts aggregate, returns card + founder-tap suggestion', () => {
    const r = ingestSignals([ev(), ev({ type: 'stagnation_signal', theme: 'no-progress', count: 1 })], { armed: true, entitlement: { kind: 'founder' } });
    expect(r.state).toBe('accepted');
    expect(r.cards[0].helpQueue).toBe(2);
    expect(r.cards[0].stagnationPings).toBe(1);
    expect(r.suggestions[0].requiresFounderTap).toBe(true);
  });
  it('PII/content events reject, valid siblings still aggregate', () => {
    const r = ingestSignals([ev(), ev({ email: 'a@b.c' }), ev({ message: 'hi' })], { armed: true, entitlement: { kind: 'founder' } });
    expect(r.accepted).toBe(1);
    expect(r.rejected).toBe(2);
    expect(JSON.stringify(r)).not.toContain('a@b.c');
  });
  it('oversize/empty batch rejected; space feed is counts only', () => {
    expect(ingestSignals([], { armed: true, entitlement: { kind: 'founder' } }).state).toBe('rejected');
    expect(ingestSignals(ev(), { armed: true }).state).toBe('entitlement_denied');
    expect(ingestSignals(ev(), { armed: true, entitlement: { kind: 'none' } }).accepted).toBe(0);
    const feed = spaceFeed(ingestSignals(ev(), { armed: true, entitlement: { kind: 'founder' } }), '2026-12-30T06:30:00Z');
    expect(feed.cards[0].product).toBe('jussco-site');
  });
});
