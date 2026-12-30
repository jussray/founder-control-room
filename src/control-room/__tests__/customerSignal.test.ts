import { describe, expect, it } from 'vitest';
import {
  aggregateSignals, detectStagnation, hasEntitlement, suggestFromCards, validateSignal,
} from '../customerSignal.js';

const base = { v: 1, type: 'help_needed', product: 'jussco-site', theme: 'lead-pending', count: 2, at: '2026-12-30T06:00:00Z', basis: 'founder_observed' };

describe('customer signal contract', () => {
  it('accepts an aggregate event with no customer content', () => {
    expect(validateSignal(base)?.count).toBe(2);
  });
  it('rejects any event carrying customer content or PII', () => {
    for (const k of ['email', 'message', 'name', 'userId', 'content', 'token']) {
      expect(validateSignal({ ...base, [k]: 'x' })).toBeNull();
    }
  });
  it('rejects free-text themes and unknown types', () => {
    expect(validateSignal({ ...base, theme: 'customer said the thing' })).toBeNull();
    expect(validateSignal({ ...base, type: 'chat_transcript' })).toBeNull();
  });
  it('detects stagnation from config thresholds, silent when progressing', () => {
    expect(detectStagnation({ product: 'storyengine', daysSinceProgress: 9, repeatedErrors: 0, abandonedFlows: 0, at: base.at })?.theme).toBe('no-progress');
    expect(detectStagnation({ product: 'storyengine', daysSinceProgress: 1, repeatedErrors: 0, abandonedFlows: 0, at: base.at })).toBeNull();
  });
  it('aggregates counts/themes only and hides sub-threshold themes', () => {
    const ev = (type: string, theme: string, count: number) => validateSignal({ ...base, type, theme, count })!;
    const cards = aggregateSignals([ev('help_needed', 'lead-pending', 2), ev('feedback_theme', 'slow-export', 5), ev('feedback_theme', 'rare-thing', 1)], { paid: true });
    expect(cards[0].helpQueue).toBe(2);
    expect(cards[0].themes).toEqual([{ theme: 'slow-export', count: 5 }]);
  });
  it('suggestions rank people first and always require a founder tap', () => {
    const ev = (type: string, theme: string, count: number) => validateSignal({ ...base, type, theme, count })!;
    const paid = { paid: true };
    const s = suggestFromCards(aggregateSignals([ev('feedback_theme', 'slow-export', 9), ev('help_needed', 'lead-pending', 1)], paid), paid);
    expect(s[0].action).toContain('help queue');
    expect(s.every((x) => x.requiresFounderTap)).toBe(true);
  });
  it('denies unpaid use of any control-room capability, fail-closed', () => {
    const ev = validateSignal(base)!;
    for (const unpaid of [undefined, null, { paid: false }, {} as never]) {
      expect(hasEntitlement(unpaid)).toBe(false);
      expect(aggregateSignals([ev], unpaid)).toEqual([]);
      expect(suggestFromCards([{ product: 'x', helpQueue: 1, themes: [], stagnationPings: 0, errorSpikes: 0, funnelDrops: 0 }], unpaid)).toEqual([]);
    }
    expect(hasEntitlement({ paid: true })).toBe(true);
    // Free tier rides the $1 intro: intro-entitled passes, no-intro denied above.
    expect(hasEntitlement({ introEntitled: true })).toBe(true);
    expect(aggregateSignals([ev], { introEntitled: true })).toHaveLength(1);
  });
});
