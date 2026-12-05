# Awareness runbook — v1.1 reconstructed review draft

Provenance: reconstructed 2026-12-05 from phase instructions. Original unavailable. No operational or release approval implied.

## Execution order
0. Gate 0: real isolated save/list/get/idempotent re-save using founder-bound OAuth and independent DB readback; exact candidate and baseline, no production test credentials. C1 = local disposable Supabase; C3 = separately authorized isolated cloud project only if free capacity and isolation verified. No automatic paid upgrade. Stop on changed baseline and revalidate. Record failures and partial receipts.
0b. One documentation-only hygiene PR containing the four governing documents and integrity manifest. Verify original provenance or explicitly approve replacement drafts. Do not introduce logic in this PR.
1. Add agent identity, immutable event ledger, verified GitHub ingestion, deterministic delta and independent verification. Gate 1: two distinct provider clients, byte-identical deltas for the same authorized window. Supply actual GitHub App configuration through approved secret channels; replay the three known failures with receipts.
2. Introduce new leases and outbox without rewriting historical tables. Gate 2: exercise one actual repo in each mode; enforced out-of-lease push rejection, advisory detection, fencing, stale-base rejection, heartbeat/orphan reconciliation, durable external-write evidence. Inspect five reported bypass paths before enforcement; do not assume they remain present.
3. Permanent adversarial CI: two-provider delta equality; overlap enforcement/advisory detection; out-of-lease rejection/detection; revoked key and released leases; duplicate/out-of-order delivery consistency; dead-midclaim recovery. Gate 3 requires real CI with two providers.
4. Onboard agents with individual keys, scopes and immediate-assignment receipt. Dogfood through leases for 30 days; measure latency, conflicts, stale requests, orphans and duplicate rate. Gate 4 includes at least one real overlap reconciled and actual metrics.
5. Separate human/agent auth; implement entry screens, RLS, source consent/retention and browser authority protocol. Architecture review resolves D2 and open decisions before activation. Gate 5 requires staging traces and server-side negative tests. Only phases 4 and 5 may run concurrently after Gate 3 and applicable decision gates.

## Failure handling
- Provider errors, timeouts, missing ref and divergent SHA are not affirmative no-effect evidence. Quarantine ambiguous operations, preserve prepared receipts, independently read the exact target, review and resolve; never blindly replay.
- Reconciler every 60 seconds (proposed cadence): exclusive distributed claim, atomic state/ledger transition, compare-and-set against current lease/fence/operation state. Expire stale leases, reconcile orphaned writes before new conflicting work, inspect enforced bypass drift and suspend writes when drift cannot be resolved.
- Preserve successful existing production access. Use additive changes, least-privilege credentials, free standard runner or existing resources. Stop before spending or touching unrelated infrastructure. Do not delete history or publish private evidence.
- Record commit SHA, workflow run, actual criteria and scope. A green test is not production proof. Queued/cancelled checks and predecessor passes are not current-head success. Production deployment and runtime observation remain independent.
