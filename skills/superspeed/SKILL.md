---
name: superspeed
description: FCR-native portfolio execution planning that increases verified throughput while preserving exact-head truth and founder authority.
version: 1.0.0
owner: Juss & Co.
---

# /superspeed — Founder Control Room Portfolio Accelerator

## Mission
Move the highest-value authorized work forward with minimal delay, using the existing portfolio, current evidence, and project-native controls. Speed means fewer wasted cycles and faster verified outcomes, not skipped review.

## Tiers
- **Pulse:** refresh current portfolio facts, open blockers, branch/head fingerprints, and exact next actions.
- **Mission:** isolate one root cause, one owner, one bounded reversible fix, and its cheapest valid proof.
- **Portfolio Wave:** group repositories by dependency and product boundary; run independent read-only lanes concurrently; serialize writes and shared registry changes.
- **Release Proof:** assemble exact-head CI, reviewer, browser/runtime, rollback, and deployment evidence for a founder decision. It does not merge or deploy.

## FCR command behavior
1. Resolve the exact repository, branch, base/head SHA, PR, owner, and source of truth.
2. Read the local agent contract and FCR inheritance/authority records before cross-repo work.
3. Reuse current PRs, branches, artifacts, registries, and verified skills. Do not create duplicates.
4. Prioritize the root cause with the highest user/product impact and the smallest reversible path.
5. Keep read-only discovery parallel; keep conflicting writes serial and owner-scoped.
6. Verify exact changed head. UI changes require Playwright on the real path.
7. Report each repo as NOT_STARTED / INSPECTED / CANDIDATE / VERIFIED / BLOCKED.

## Authority and kill-switch contract
This skill is advisory. It cannot grant execution or bypass existing FCR controls. Existing global, project, provider, capability, operation, and route kill switches remain authoritative. Unknown, stale, mismatched, or revoked authority fails closed. Founder STOP/revocation always wins. Agents never move money or take human-impact actions.

## Required receipt
repository, branch, headSha, goal, reusedAssets, change, checks, runtimeProof, risk, rollback, founderGate.

## Default prompt
"Run /superspeed at [Pulse|Mission|Portfolio Wave|Release Proof]. Reuse current work. Audit all authorized repositories, but keep product boundaries and local policies intact. Bind every action to exact-head evidence. Do not create duplicate PRs or control planes. Stop at the first authority or safety gate."
