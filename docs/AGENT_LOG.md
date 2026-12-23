# Agent log

## 2026-12-23 — founder-approved canonical Gate 0 recovery carrier
- Ported verified recovery source from overlapping protected draft #979 into focused #1413 following founder approval. Preserve both histories. Scope: trusted main only, pinned checkout, exact expected_head_sha, authoritative verifier first/after, pending waits, only AUDIT_MISSING permits one dispatch, bounded retries, fail closed on every other reason. Producer/verifier unchanged.
- Evidence: 37 focused Node regression tests passed on helper and test source; exact hosted successor still required. No dispatch, merge, deploy, secrets, provider mutation, or changes to branch protection. Rollback: reviewed revert; preserve all history. First exact-base native audit and independent approval still required.
- Concurrent #1413 successor 06661ad had classifier tests using escaped literal backslash-n instead of newline; local reproduction failed. Preserve its classifier and package test integration, fix newline and exact exit-code policy, add pending classification, call classifier from trusted recovery helper. No unrelated source overwritten.
