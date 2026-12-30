// Entitlement gate (Ray, 2026-12-30): "do not share my stuff or let
// anyone who hasn't paid use even a piece of it." Every capability/signal
// access checks entitlement first, fail-closed. Each app's free tier is
// tied to the $1 intro: free access routes through an active $1-intro
// entitlement via proper channels only — no intro, no access. This gate
// checks entitlement state only; it never activates payment.

export const ENTITLEMENT_GATE_VERSION = 'fcr/entitlement-gate@v1' as const;

export type EntitlementKind = 'founder' | 'paid' | 'intro_1' | 'none';
export interface Entitlement {
  kind: EntitlementKind;
  /** ISO expiry for paid/intro; founder has none. */
  expiresAt?: string;
}

export interface EntitlementDecision {
  version: typeof ENTITLEMENT_GATE_VERSION;
  allowed: boolean;
  reason: 'founder' | 'paid_active' | 'intro_1_active' | 'unpaid_denied' | 'expired_denied';
  honest: string;
}

export function checkEntitlement(ent: Entitlement | null | undefined, at: string): EntitlementDecision {
  const deny = (reason: EntitlementDecision['reason'], honest: string): EntitlementDecision =>
    ({ version: ENTITLEMENT_GATE_VERSION, allowed: false, reason, honest });
  if (!ent || ent.kind === 'none') {
    return deny('unpaid_denied', 'No paid or $1-intro entitlement; access denied. Free tier routes through the $1 intro via proper channels only.');
  }
  if (ent.kind === 'founder') {
    return { version: ENTITLEMENT_GATE_VERSION, allowed: true, reason: 'founder', honest: 'Founder access.' };
  }
  const now = Date.parse(at);
  const exp = ent.expiresAt ? Date.parse(ent.expiresAt) : NaN;
  if (Number.isNaN(now) || Number.isNaN(exp) || exp <= now) {
    return deny('expired_denied', 'Entitlement expired or undated; access denied until renewed through proper channels.');
  }
  return ent.kind === 'paid'
    ? { version: ENTITLEMENT_GATE_VERSION, allowed: true, reason: 'paid_active', honest: 'Paid entitlement active.' }
    : { version: ENTITLEMENT_GATE_VERSION, allowed: true, reason: 'intro_1_active', honest: '$1-intro entitlement active; free tier rides the intro.' };
}
