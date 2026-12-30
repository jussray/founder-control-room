import { describe, expect, it } from 'vitest';
import { checkEntitlement } from '../entitlementGate.js';

const AT = '2026-12-30T00:00:00Z';
describe('entitlementGate — no unpaid use of any piece', () => {
  it('unpaid/none denied; free without $1 intro denied', () => {
    expect(checkEntitlement(null, AT).allowed).toBe(false);
    expect(checkEntitlement({ kind: 'none' }, AT).reason).toBe('unpaid_denied');
  });
  it('active $1 intro allows free tier; expired intro denied', () => {
    expect(checkEntitlement({ kind: 'intro_1', expiresAt: '2027-01-30T00:00:00Z' }, AT).allowed).toBe(true);
    expect(checkEntitlement({ kind: 'intro_1', expiresAt: '2026-01-01T00:00:00Z' }, AT).allowed).toBe(false);
  });
  it('paid active allows, undated paid denied, founder allows', () => {
    expect(checkEntitlement({ kind: 'paid', expiresAt: '2027-12-30T00:00:00Z' }, AT).allowed).toBe(true);
    expect(checkEntitlement({ kind: 'paid' }, AT).allowed).toBe(false);
    expect(checkEntitlement({ kind: 'founder' }, AT).allowed).toBe(true);
  });
});
