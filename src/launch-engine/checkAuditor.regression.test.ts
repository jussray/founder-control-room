import { describe, expect, it } from 'vitest';
import { auditChecks, type CheckRun } from './checkAuditor.js';
const head = 'a'.repeat(40);
const run: CheckRun = { name: 'CI', headSha: head, conclusion: 'success', completedAt: '2026-12-25T12:00:00Z' };
describe('exact-head audit evidence regression', () => {
  it('empty required check inventory is unknown', () => expect(auditChecks(head, [], [], 'receipt').gate.status).toBe('UNKNOWN'));
  it('blank evidence cannot prove a check', () => expect(auditChecks(head, ['CI'], [run], ' ').gate.status).toBe('UNKNOWN'));
  it('invalid commit cannot prove a check', () => expect(auditChecks('a', ['CI'], [{ ...run, headSha: 'a' }], 'receipt').gate.status).toBe('UNKNOWN'));
  it('unknown provider conclusion remains unknown', () => expect(auditChecks(head, ['CI'], [{ ...run, conclusion: 'neutral' as CheckRun['conclusion'] }], 'receipt').gate.status).toBe('UNKNOWN'));
  it('actual exact-head success remains pass', () => expect(auditChecks(head, ['CI'], [run], 'receipt').gate.status).toBe('PASS'));
  it('failed check remains fail', () => expect(auditChecks(head, ['CI'], [{ ...run, conclusion: 'failure' }], 'receipt').gate.status).toBe('FAIL'));
  it('conditional skip retains existing contract', () => expect(auditChecks(head, ['CI'], [{ ...run, conclusion: 'skipped', skipKind: 'condition', skipCondition: 'paths filter', diffTriggersCondition: false }], 'receipt').gate.status).toBe('PASS'));
});
