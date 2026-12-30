# Customer-signal control room

Ray's order, 2026-12-30: wire repos/sites/apps customer requests to her
Spaces as a control room — not customer business content, only what she
should know business-wise: trends, feedback themes, a ping when a customer
needs help or progress stagnates, preventing the trial/frustration stalls
she hit building. FCR is that builder/suggester.

## Contract (v1, `src/control-room/customerSignal.ts`)
Event types: `help_needed`, `feedback_theme`, `stagnation_signal`,
`error_spike`, `funnel_drop`. Fields: version, type, product slug, theme
slug, aggregate count, timestamp, consent basis
(`telemetry_opt_in` | `founder_observed` | `public_aggregate`).

## Privacy law in code
- No customer content or PII in events — forbidden keys (name, email,
  message, userId, …) reject the event; themes are slugs, never free text.
- Themes surface only at >=3 customers, so one customer is never
  identifiable from a card. Help queue is a count only.
- Raw events retained 30 days max; aggregates may persist.
- Suggestions always require a founder tap; nothing auto-acts on a
  customer account.

## Stagnation detector
Config thresholds (`DEFAULT_THRESHOLDS`, overridable): no progress 7 days,
repeated errors 3, abandoned flows 5, error spike 10, funnel drop 30%.
Thresholds are config, never hardcoded launch blockers.

## Suggester
Ranked money/people first: help queue > stagnation > error spike > funnel
drop > feedback theme. Each suggestion is one tap for Ray.

## Emitters (batches of ten)
Batch 1: company site (`jussray` repo, `workers/customer-signal-emitter.mjs`,
lead-queue count -> `help_needed`, fail-closed until
`CONTROL_ROOM_SIGNAL_URL` is configured by the founder) + StoryEngine
stagnation facts. Remaining repos staged in batches of ten under the
WIP/budget law; each emitter is counts/themes only.

## Spaces
Support Command + Ray Command show aggregate cards (trends, themes, help
queue counts, stagnation pings) from this feed on refresh. Counts/themes
only — customer stuff stays theirs.

## Entitlement law (Ray, 2026-12-30)
No unpaid use of any piece: aggregation and suggestions check a paid
entitlement before capability access and fail closed (unpaid/missing =
empty result, no partial output). Free tier = $1-intro entitled state via
proper channels only; unpaid/no-intro denied. Entitlement state is
checked, never charged — no payment activation here. Internal mechanics/sauce are never
exposed in events, cards, or suggestions.
