// Customer-signal ingestion core (Ray, 2026-12-30) — hub side of the
// control-room wire. Accepts ONLY aggregate customer-signal v1 events
// (contract in ./customerSignal.ts, PR #1458): counts/themes/stalls,
// PII/content keys reject, customer stuff stays theirs.
// Fail-closed until armed by founder config; arming is a switch flip and
// therefore hers — this module never arms itself.

import {
  aggregateSignals, suggestFromCards, validateSignal,
  type AggregateCard, type BuilderSuggestion, type CustomerSignal,
} from './customerSignal.js';

import { checkEntitlement, type Entitlement } from './entitlementGate.js';

export const SIGNAL_INGESTION_VERSION = 'fcr/signal-ingestion@v1' as const;
export const MAX_BATCH = 100;

export interface IngestResult {
  version: typeof SIGNAL_INGESTION_VERSION;
  ok: boolean;
  /** fail_closed = not armed; rejected = nothing valid; accepted = aggregated. */
  state: 'fail_closed' | 'entitlement_denied' | 'rejected' | 'accepted';
  accepted: number;
  rejected: number;
  cards: AggregateCard[];
  suggestions: BuilderSuggestion[];
  honest: string;
}

/** Ingest a batch (single event object or array). Pure: no storage, no
 *  network, no customer-account action. Persistence/Space feed wiring is
 *  the caller's carrier; suggestions stay founder-tap. */
export function ingestSignals(raw: unknown, opts: { armed: boolean; entitlement?: Entitlement | null; at?: string }): IngestResult {
  const base: Pick<IngestResult, 'version' | 'cards' | 'suggestions'> =
    { version: SIGNAL_INGESTION_VERSION, cards: [], suggestions: [] };
  if (!opts.armed) {
    return { ...base, ok: false, state: 'fail_closed', accepted: 0, rejected: 0,
      honest: 'Ingestion not armed by founder config; nothing accepted, nothing stored.' };
  }
  const gate = checkEntitlement(opts.entitlement, opts.at ?? new Date().toISOString());
  if (!gate.allowed) {
    return { ...base, ok: false, state: 'entitlement_denied', accepted: 0, rejected: 0,
      honest: `Entitlement denied (${gate.reason}); no signal access, no sauce/internals in events or cards.` };
  }
  const batch = Array.isArray(raw) ? raw : [raw];
  if (!batch.length || batch.length > MAX_BATCH) {
    return { ...base, ok: false, state: 'rejected', accepted: 0, rejected: batch.length,
      honest: `Batch must hold 1..${MAX_BATCH} aggregate events.` };
  }
  const valid: CustomerSignal[] = [];
  let rejected = 0;
  for (const item of batch) {
    const v = validateSignal(item);
    if (v) valid.push(v); else rejected += 1;
  }
  if (!valid.length) {
    return { ...base, ok: false, state: 'rejected', accepted: 0, rejected,
      honest: 'No valid aggregate events; PII/content-bearing events reject whole.' };
  }
  // customerSignal re-checks entitlement in its own shape; map the
  // already-passed gate decision ($1 intro stays intro, never paid).
  const signalEntitlement = gate.reason === 'intro_1_active'
    ? { introEntitled: true } : { paid: true };
  const cards = aggregateSignals(valid, signalEntitlement);
  return {
    version: SIGNAL_INGESTION_VERSION, ok: true, state: 'accepted',
    accepted: valid.length, rejected, cards,
    suggestions: suggestFromCards(cards, signalEntitlement),
    honest: 'Aggregate counts/themes only; suggestions require founder tap; no customer account touched.',
  };
}

/** Space feed shape: cards + top suggestions, counts/themes only. */
export function spaceFeed(result: IngestResult, at: string) {
  return {
    version: SIGNAL_INGESTION_VERSION, at,
    cards: result.cards,
    suggestions: result.suggestions.slice(0, 10),
  };
}
