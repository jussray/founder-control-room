import { describe, expect, it } from 'vitest';
import { checkUnderstanding, planLesson } from '../teachLane.js';

describe('teachLane', () => {
  it('plans plan->explain->practice->check routed to existing owners', () => {
    const p = planLesson('pricing a service', 'beginner', { kind: 'founder' });
    expect(p.steps.map((s) => s.stage)).toEqual(['plan', 'explain', 'practice', 'check']);
    expect(p.steps[2].owner).toBe('chief-ai-machine');
    expect(p.state).toBe('exists');
  });
  it('publishing is founder tap, never auto', () => {
    expect(planLesson('x', 'beginner', { kind: 'intro_1', expiresAt: '2999-01-01T00:00:00Z' }).publish.action).toBe('founder_tap');
  });
  it('rejects empty topic and bad level', () => {
    expect(() => planLesson(' ', 'beginner', { kind: 'founder' })).toThrow();
    expect(() => planLesson('x')).toThrow(/entitlement_denied/);
    expect(() => planLesson('x', 'beginner', { kind: 'none' })).toThrow(/entitlement_denied/);
    // @ts-expect-error guard test
    expect(() => planLesson('x', 'expert', { kind: 'founder' })).toThrow();
  });
  it('check understanding advances only on real pass', () => {
    expect(checkUnderstanding(['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'x']))
      .toEqual({ score: 0.8, passed: true, next: 'advance' });
    expect(checkUnderstanding(['a', 'z'], ['a', 'b']).next).toBe('re-explain');
    expect(() => checkUnderstanding(['a'], [])).toThrow();
  });
});
