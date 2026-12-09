# Awareness protocol — v2.1 reconstructed review draft

Provenance: reconstructed from the supplied phase instructions and code review discussion, 2026-12-05. Original bytes unavailable. Not an approved substitute or production authority.

## Identity and event protocol
- FCR owns canonical event sequence and ledger authority. Founder-authorized Ed25519 public-key registration binds agent, key ID, project, environment and allowed scope. Revocation must be checked at acceptance time; preserve key history for historical signature verification.
- Agents sign canonical, domain-separated intents binding identity, event type, delivery ID, project/repository/environment, payload digest and applicable base sequence. FCR independently authenticates and signs the committed event envelope. Do not treat caller-provided ledger positions or hashes as authoritative.
- Append inside one transaction: lock the applicable durable chain head (including genesis), recheck authorization and deduplication, allocate next sequence, link previous hash, persist complete envelope and update head. Use exact decimal strings for bigint wire values. Authenticated identical replays return the existing receipt; conflicting delivery IDs reject. Preserve immutable history.
- Ingest verified GitHub deliveries with per-repository monotonic ordering and deduplication. Retain source observation time separately from authoritative sequence; do not fabricate missing events or silently reinterpret out-of-order delivery. Reconcile three identified failed deliveries only after source evidence is available.
- Provide authorized bounded event deltas since a cursor, canonical ordering and byte-stable encoding. Clients read the same fixed window against the same grant; two independent provider clients must return byte-identical canonical event data. Verification compares claimed state to independent provider evidence with explicit scope and timestamp.

## Leases and write preparation
- Bind resource identity to project, repository, environment and resource type. Acquire atomically with exact current base sequence, holder identity, monotonically increasing durable fencing token, bounded TTL and server time. Expired, revoked or orphaned leases cannot authorize writes. Heartbeats and release require holder and fencing identity.
- Enforced mode requires FCR to be the sole authorized bypass actor; suspension on invariant drift must not silently downgrade enforcement. Advisory mode detects and reports overlaps and out-of-lease writes within one reconciliation cycle. Preserve historical controller_leases.
- Durable PREPARED outbox entry and signed ledger receipt precede any external write capability. Bind operation to lease/fence/base sequence, exact intended Git commit/ref or canonical browser action, target scope and idempotency identity. Claim atomically; reject replay. Confirm observed external result independently before APPLIED. ABORTED requires affirmative evidence of no effect; uncertain effects remain quarantined for reconciliation, not blind retry.

## Browser boundary (Phase 5 only)
- Browser is an execution surface, never authority. Issue a single-use server-expiring capability (hard maximum five minutes) only after durable preparation and required founder approval. Bind executor audience, agent, origin, environment, lease/fence/base sequence and action hash. Canonicalize origins and check redirects. Treat click/fill as potentially mutating.
- Evidence must identify the exact capability, executor, action, target, time and digest. Playwright trace is required for the specified browser witness; screenshots supplement it. Console/network observations do not independently prove database state.
- D6–D8 remain unresolved review decisions (session closure/revocation, read/write ledger scope, environment allowlists); no assumed acceptance. No browser implementation or activation before its phase gate.
