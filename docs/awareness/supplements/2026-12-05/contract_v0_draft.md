# Awareness interface contract — v0 reconstructed draft

Provenance: reconstructed 2026-12-05 from supplied design and review. Not the missing original. Names below are proposed interface requirements, not a claim about installed MCP tools or deployed schemas.

## Proposed interfaces
- Register/revoke agent: founder-only authority; key ID, public key, project/environment scope, lifecycle and immutable audit receipt.
- Events: authorized project/repo scope, since-sequence, bounded fixed window; canonical event entries and next cursor. Sequence and fencing values represented as exact decimal strings. Independent verify returns explicit verified/conflict/unknown status and evidence reference, not a caller echo.
- Acquire/heartbeat/release lease: signed caller intent; canonical resource scope, exact base sequence, lease ID/fencing token, holder, server expiry. Return explicit denial for stale/future sequence, expired/revoked/mismatched authority, conflicting lease or invalid TTL. No resurrection by heartbeat.
- Prepare/claim/finalize: durable op ID and idempotency key; exact target, intended commit SHA or browser action digest, lease/fence/base sequence, agent, evidence and expiry. Atomic transitions and independent provider readback. State names beyond PREPARED/APPLIED/ABORTED/ABORTED_AMBIGUOUS require schema review. Reconciliation must never mark a null read as proved no effect.
- Preserve existing fcr_save_task_checkpoint, fcr_list_task_checkpoints and fcr_get_task_checkpoint. Existing save accepts projectId, destinationOperator and nine required continuation fields: sourceMode, taskId, intentRef, contextRefs, completedSteps, remainingStepIds, nextActionRef, pendingDecisionRefs, observation. List is project-scoped and bounded; get is project/task-scoped. Existing founder-bound OAuth and reference-only authority boundaries remain intact. Checkpoints never authorize execution.

## Data invariants
Immutable ledger, atomic chain update, canonical encoding, verified signature and revocation, project/repo/environment isolation, identical retry deduplication, conflict rejection, append-only receipts, durable fencing and outbox. No production changes from a test witness. Database privileges and RLS reviewed against actual schema; private evidence not exposed through public reads.

## Decision record
D1: optional per-app paywall, authentication separate from payment. D2: provider choice deferred to Gate 4 architecture review; no assumption of shared authentication. D3: founder-only cross-tenant intelligence, counts only. D4: retention per source and user consent. D5: per-source opt-in default-off for B2 with visible off switch. D6–D8: pending explicit decision on session closure/manual revocation, founder writes vs ordinary reads in ledger, and environment origin allowlists. No implementation may treat those proposed defaults as accepted.
