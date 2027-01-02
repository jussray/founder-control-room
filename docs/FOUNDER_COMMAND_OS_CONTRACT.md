# Founder Command OS Contract

Status: private development candidate; not deployed.
Owner: Juss & Co founder.
Scope: Founder Control Room command semantics and the reusable contract for repository-specific control rooms.

## Purpose

Extend the existing Founder Control Room. Do not replace its current command deck, agents, policies, skills, or release workflows. Each repository control room must retain its own product identity, specialized command vocabulary, skills, and workflows while inheriting the common founder-authority boundary.

## Commands

### `/superspeed`

Run the smallest valid high-throughput workflow.

1. Inspect the authoritative repository, branch, exact head, current diff, and relevant failures first.
2. Batch independent read-only inspections and tests; do not parallelize conflicting writes.
3. Choose the smallest reversible repair that addresses a demonstrated cause.
4. Run the cheapest meaningful verification first, then escalate to focused tests and Playwright when UI behavior changes.
5. Report measured elapsed time and actual checks only. Never skip required checks, reuse stale evidence, weaken gates, or claim background execution without a configured and observed scheduler.

### `/superthink`

Run a deeper decision and risk review without exposing private chain-of-thought.

1. Frame the outcome, owner, source of truth, scope, timing, rationale, and verification method (5W1H).
2. Separate VERIFIED, INFERRED, UNKNOWN, FAILED, and BLOCKED facts.
3. Compare the smallest viable repair with the current implementation and identify regressions, security boundaries, privacy effects, and rollback.
4. Use adversarial tests for authority bypass, stale evidence, duplicate events, partial failure, replay, and service non-delivery where relevant.
5. Return concise conclusions, evidence, uncertainty, and the single next founder gate. Do not reveal hidden reasoning traces.

Both commands are workflow selectors, not permission grants. Neither changes the authorization tier of an action.

## Capability tiers

- Tier 0 — Read-only: repository, CI, deployment, logs, and evidence inspection.
- Tier 1 — Reversible preparation: local edits, tests, private branches, and draft artifacts within explicitly authorized scope.
- Tier 2 — Founder approval required: merges, production deployments, shared-data migrations, access changes, user-facing service changes, and consequential human decisions.
- Tier 3 — Hard stop until explicit, action-specific approval: money movement or payment activation, DNS/Cloudflare routing changes, public publishing/outreach, force pushes, destructive changes, live database migrations, and closure of any PR.

Approval is bound to the exact target and arguments. A changed target, SHA, payload, or scope requires fresh approval. No agent may self-approve.

## Money and people

No agent, workflow, delegated tool, provider adapter, or automation may request, collect, charge, debit, transfer, withdraw, spend, purchase, subscribe, invoice, refund, change payouts, or otherwise move anyone's money. Notify the founder about payment events, service failures, disputes, delivery gaps, and the next gate; never perform the financial action.

Any decision affecting a person—including access, eligibility, consent, safety, service, communications, or data use—is reserved to the founder or the relevant user's own explicit consent where applicable. User authentication and authorization remain independent from founder authentication. Never expose founder credentials or internal controls to user-facing mirrors.

## Kill-switch hierarchy

1. Portfolio stop — pause delegated automation across the portfolio.
2. Repository stop — pause automation for one repository.
3. Agent stop — revoke one agent's ability to act.
4. Provider stop — disable one integration.
5. Capability stop — deny a specific action class.
6. Promotion stop — block release or production promotion.

Switches must fail closed, be enforced server-side at the action boundary, emit a tamper-evident audit receipt, and require authorized recovery. An agent cannot change, bypass, or reactivate its own switch. A switch being documented is not proof it is implemented; every switch requires a negative-path regression test.

## Repository-specific OS requirement

Each repository adapter must define its own:
- OS name, owner, purpose, and supported user-facing surface;
- command registry with non-overlapping command ownership;
- capability tiers and allowed/denied action map;
- skills and frameworks based on existing repository code;
- founder-only control surface and separate user-facing permission mirror;
- kill-switch wiring and recovery procedure;
- tests proving inheritance, denial, audit, and rollback.

Do not clone generic prompts or create arbitrary command counts. Command and skill inventories must solve observed workflows, have a named owner, and include tests. Preserve existing product behavior and source history.

## Evidence and release

For every claim, bind evidence to repository, branch, exact commit SHA, workflow/run ID, and timestamp. States are MISSING, VERIFYING, VERIFIED, FAILED, or BLOCKED. A skipped, cancelled, queued, stale, or missing check is not a pass. UI changes require Playwright evidence. No PR closes without explicit founder instruction. No merge or production promotion occurs automatically.

## Required receipt

- REALITY: verified state and exact head.
- FIX: files and behavior changed.
- PROOF: commands, tests, workflow links, and runtime evidence.
- RISK: remaining uncertainty and failure modes.
- ROLLBACK: exact reversible action.
- NEXT GATE: one exact founder decision.

## Rollback

This document is a policy candidate on a private development branch. Revert its commit to remove it. No runtime enforcement, deployment, publishing, billing, or production switch is implied by this document.
