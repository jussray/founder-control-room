# Agent Log

## 2026-12-23 — founder-approved canonical Gate 0 recovery carrier
- Ported verified recovery source from overlapping protected draft #979 into focused #1413 following founder approval. Preserve both histories. Scope: trusted main only, pinned checkout, exact expected_head_sha, authoritative verifier first/after, pending waits, only AUDIT_MISSING permits one dispatch, bounded retries, fail closed on every other reason. Producer/verifier unchanged.
- Evidence: 37 focused Node regression tests passed on helper and test source; exact hosted successor still required. No dispatch, merge, deploy, secrets, provider mutation, or changes to branch protection. Rollback: reviewed revert; preserve all history. First exact-base native audit and independent approval still required.
- Concurrent #1413 successor 06661ad had classifier tests using escaped literal backslash-n instead of newline; local reproduction failed. Preserve its classifier and package test integration, fix newline and exact exit-code policy, add pending classification, call classifier from trusted recovery helper. No unrelated source overwritten.

## 2026-12-23 — #1410 IP control and project awareness
- Base: b784f86838b7d8f6e9c8dcfc8da48da931430d3e. Prior candidate fca5b29350f3011e774a04477c5f2817a56f42e5.
- Why: founder requested separate project control-room awareness, legitimate controlled-grant recovery, exact evidence and no false-green outcomes. New schema remains review-only and no production write authority is exposed.
- Fix: historic Lint step failed Sauce Guard dynamic log classification in two schema-probe logs; preserve assertions with one fixed event code. Add existing explicit founder route limiter before identity resolution on all four external-use read paths; no relaxation of authentication or global limiter.
- Evidence: exact historic lint job 158450776633 had zero ESLint errors and Sauce Guard failure. Current CodeQL route-rate-limit alert observed. Local evidence: 28 focused Vitest checks, 9 isolated PostgreSQL assertions, 11 Sauce Guard tests, changed-source guard zero findings, targeted ESLint and typecheck pass. Hosted exact candidate, CodeQL readback and independent approval remain pending.
- Rollback: revert the reviewed candidate commit through the protected PR lane, never force-push or delete unmerged work. No migration was applied.
- Founder feedback: observe and deliver Step 1 audit before changes; exact-head required checks, no self-approval or HOLD release, no $1 introductory offers; no credential actions or live migrations. Preserve project branding and separately authenticated scope.
