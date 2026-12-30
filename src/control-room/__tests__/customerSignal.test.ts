import { describe, expect, it } from 'vitest';
import {
  aggregateSignals, detectStagnation, suggestFromCards, validateSignal,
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
    const cards = aggregateSignals([ev('help_needed', 'lead-pending', 2), ev('feedback_theme', 'slow-export', 5), ev('feedback_theme', 'rare-thing', 1)]);
    expect(cards[0].helpQueue).toBe(2);
    expect(cards[0].themes).toEqual([{ theme: 'slow-export', count: 5 }]);
  });
  it('suggestions rank people first and always require a founder tap', () => {
    const ev = (type: string, theme: string, count: number) => validateSignal({ ...base, type, theme, count })!;
    const s = suggestFromCards(aggregateSignals([ev('feedback_theme', 'slow-export', 9), ev('help_needed', 'lead-pending', 1)]));
    expect(s[0].action).toContain('help queue');
    expect(s.every((x) => x.requiresFounderTap)).toBe(true);
  });
});
