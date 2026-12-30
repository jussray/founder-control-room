// Customer-signal control room (Ray, 2026-12-30): repos/sites/apps emit
// aggregate business signals to the founder's Spaces. Customer content and
// PII never enter an event — counts, themes, and stall signals only.
// "Their stuff stays their stuff." Suggestions are one tap for the founder;
// nothing here acts on a customer account.

export const SIGNAL_TYPES = [
  'help_needed',
  'feedback_theme',
  'stagnation_signal',
  'error_spike',
  'funnel_drop',
] as const;
export type SignalType = (typeof SIGNAL_TYPES)[number];

export interface CustomerSignal {
  v: 1;
  type: SignalType;
  /** Emitting product slug, e.g. "jussco-site", "storyengine". */
  product: string;
  /** Coarse theme slug only — never free text from a customer. */
  theme: string;
  /** Aggregate count this event represents (>=1). */
  count: number;
  /** ISO timestamp of the observation window end. */
  at: string;
  /** Consent basis: product telemetry opt-in or founder-observed aggregate. */
  basis: 'telemetry_opt_in' | 'founder_observed' | 'public_aggregate';
}

export const SIGNAL_POLICY = Object.freeze({
  // Raw events are kept only long enough to aggregate; aggregates may persist.
  rawRetentionDays: 30,
  // A theme is shown to the founder only once this many customers hit it,
  // so a single customer is never identifiable from a card. help_needed is
  // exempt: a person asking for help is a queue count, still no content.
  minThemeCount: 3,
  piiAllowed: false,
  autoActOnCustomer: false,
  // Ray Dec 30: no unpaid use of any piece. Capability access is
  // entitlement-gated before aggregation/suggestion, fail-closed.
  entitlementRequired: true,
});

const SLUG = /^[a-z0-9][a-z0-9-]{0,63}$/;
// Keys that would carry customer content/PII; presence rejects the event.
const FORBIDDEN_KEYS = new Set([
  'name', 'email', 'phone', 'contact', 'message', 'content', 'text',
  'userId', 'user_id', 'accountId', 'account_id', 'customerId',
  'ip', 'address', 'password', 'token', 'secret',
]);

export function validateSignal(raw: unknown): CustomerSignal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const b = raw as Record<string, unknown>;
  for (const k of Object.keys(b)) if (FORBIDDEN_KEYS.has(k)) return null;
  if (b.v !== 1) return null;
  if (!SIGNAL_TYPES.includes(b.type as SignalType)) return null;
  if (typeof b.product !== 'string' || !SLUG.test(b.product)) return null;
  if (typeof b.theme !== 'string' || !SLUG.test(b.theme)) return null;
  if (!Number.isInteger(b.count) || (b.count as number) < 1 || (b.count as number) > 100000) return null;
  if (typeof b.at !== 'string' || Number.isNaN(Date.parse(b.at))) return null;
  if (!['telemetry_opt_in', 'founder_observed', 'public_aggregate'].includes(b.basis as string)) return null;
  return {
    v: 1, type: b.type as SignalType, product: b.product, theme: b.theme,
    count: b.count as number, at: b.at, basis: b.basis as CustomerSignal['basis'],
  };
}

export interface SignalThresholds {
  noProgressDays: number;
  repeatedErrorCount: number;
  abandonedFlowCount: number;
  errorSpikeCount: number;
  funnelDropPct: number;
}
export const DEFAULT_THRESHOLDS: SignalThresholds = Object.freeze({
  noProgressDays: 7,
  repeatedErrorCount: 3,
  abandonedFlowCount: 5,
  errorSpikeCount: 10,
  funnelDropPct: 30,
});

/** Stagnation detector: progress facts in, signal (or null) out. Config, not blockers. */
export function detectStagnation(
  facts: { product: string; daysSinceProgress: number; repeatedErrors: number; abandonedFlows: number; at: string; basis?: CustomerSignal['basis'] },
  thresholds: SignalThresholds = DEFAULT_THRESHOLDS,
): CustomerSignal | null {
  const reasons: string[] = [];
  if (facts.daysSinceProgress >= thresholds.noProgressDays) reasons.push('no-progress');
  if (facts.repeatedErrors >= thresholds.repeatedErrorCount) reasons.push('repeated-error');
  if (facts.abandonedFlows >= thresholds.abandonedFlowCount) reasons.push('abandoned-flow');
  if (!reasons.length) return null;
  return validateSignal({
    v: 1, type: 'stagnation_signal', product: facts.product,
    theme: reasons.join('-'), count: Math.max(1, facts.abandonedFlows),
    at: facts.at, basis: facts.basis ?? 'telemetry_opt_in',
  });
}

export interface AggregateCard {
  product: string;
  helpQueue: number;
  themes: { theme: string; count: number }[];
  stagnationPings: number;
  errorSpikes: number;
  funnelDrops: number;
}

/** Entitlement gate (Ray Dec 30): paid entitlement required before any
 *  control-room capability is used. Missing/unpaid/unknown = denied. */
export interface Entitlement { paid?: boolean; introEntitled?: boolean; plan?: string }
/** Free tier = $1-intro entitled state via proper channels only (Ray Dec 30).
 *  Paid or $1-intro entitled passes; unpaid/no-intro is denied fail-closed.
 *  This checks entitlement state only — it never activates payment. */
export function hasEntitlement(e: Entitlement | null | undefined): boolean {
  return e?.paid === true || e?.introEntitled === true;
}

/** Aggregate validated events into founder cards: counts/themes only.
 *  Unpaid callers get nothing — gate runs before any capability access. */
export function aggregateSignals(events: CustomerSignal[], entitlement?: Entitlement | null): AggregateCard[] {
  if (!hasEntitlement(entitlement)) return [];
  const byProduct = new Map<string, AggregateCard & { themeCounts: Map<string, number> }>();
  for (const e of events) {
    let card = byProduct.get(e.product);
    if (!card) {
      card = { product: e.product, helpQueue: 0, themes: [], stagnationPings: 0, errorSpikes: 0, funnelDrops: 0, themeCounts: new Map() };
      byProduct.set(e.product, card);
    }
    if (e.type === 'help_needed') card.helpQueue += e.count;
    else if (e.type === 'stagnation_signal') card.stagnationPings += e.count;
    else if (e.type === 'error_spike') card.errorSpikes += e.count;
    else if (e.type === 'funnel_drop') card.funnelDrops += e.count;
    else card.themeCounts.set(e.theme, (card.themeCounts.get(e.theme) ?? 0) + e.count);
  }
  return [...byProduct.values()].map(({ themeCounts, ...card }) => ({
    ...card,
    themes: [...themeCounts.entries()]
      .filter(([, count]) => count >= SIGNAL_POLICY.minThemeCount)
      .map(([theme, count]) => ({ theme, count }))
      .sort((a, b) => b.count - a.count),
  })).sort((a, b) => b.helpQueue - a.helpQueue);
}

export interface BuilderSuggestion {
  product: string;
  action: string;
  why: string;
  /** Money/people first: help queue outranks themes. */
  rank: number;
  /** Always a founder tap; never auto-acts on a customer account. */
  requiresFounderTap: true;
}

export function suggestFromCards(cards: AggregateCard[], entitlement?: Entitlement | null): BuilderSuggestion[] {
  if (!hasEntitlement(entitlement)) return [];
  const out: BuilderSuggestion[] = [];
  for (const c of cards) {
    if (c.helpQueue > 0) out.push({ product: c.product, action: `Answer the ${c.product} help queue (${c.helpQueue} waiting)`, why: 'people first — a waiting customer is the money move', rank: 100 + c.helpQueue, requiresFounderTap: true });
    if (c.stagnationPings > 0) out.push({ product: c.product, action: `Unblock ${c.product} stagnation (${c.stagnationPings} stalled)`, why: 'prevent the trial/frustration stall before it churns', rank: 80 + c.stagnationPings, requiresFounderTap: true });
    if (c.errorSpikes > 0) out.push({ product: c.product, action: `Fix ${c.product} error spike (${c.errorSpikes})`, why: 'errors block progress and payment', rank: 70 + c.errorSpikes, requiresFounderTap: true });
    if (c.funnelDrops > 0) out.push({ product: c.product, action: `Repair ${c.product} funnel drop (${c.funnelDrops})`, why: 'a dropping funnel is leaking buyers', rank: 60 + c.funnelDrops, requiresFounderTap: true });
    for (const t of c.themes) out.push({ product: c.product, action: `Address ${c.product} theme "${t.theme}" (${t.count} customers)`, why: 'repeated feedback theme, aggregate only', rank: 40 + t.count, requiresFounderTap: true });
  }
  return out.sort((a, b) => b.rank - a.rank);
}
