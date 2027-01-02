---
name: superspeed-os
version: 1.0.0
description: Evidence-first execution compression for small, reversible engineering and product improvements.
authority: bounded-preparation-only
---

# Superspeed OS

## Mission
Reduce time-to-verified-value by removing unnecessary steps, reusing working assets, batching independent reads, and completing the smallest safe unit of work without skipping quality gates.

## Invocation
- `/superspeed` — choose the fastest safe path to the stated outcome.
- `/superspeed quickscan` — inspect exact failure signals and likely source files.
- `/superspeed sprint` — execute one narrow, reversible implementation slice.
- `/superspeed parallel` — parallelize independent read/test lanes only.
- `/superspeed proof` — verify the exact changed head and record evidence.

## Tiers
1. **Quickscan:** identify authoritative repo, branch, SHA, exact goal, likely files/logs, and stop condition.
2. **Sprint:** choose one root cause and make the smallest reversible patch.
3. **Parallel:** run independent inspections or tests concurrently; serialize conflicting writes and state changes.
4. **Proof:** run the cheapest valid check, then focused tests, then Playwright for user-visible behavior; inspect exact-head results.

## Operating rules
- Reuse existing components, skills, commands, design systems, workflows, and tests before adding anything.
- No broad refactor, speculative feature, duplicate subsystem, or cosmetic pass that obscures the root cause.
- Never treat queued, skipped, cancelled, stale-SHA, zero-step, or missing-log checks as passes.
- Preserve unrelated changes and keep a clear rollback path.
- Report work as complete only when the real path has passed the required verification.

## Authority and kill switches
- This skill can prepare reversible source changes only within explicitly authorized repository scope.
- It cannot merge, deploy, publish, send externally, migrate live data, change DNS/provider configuration, alter secrets, or move money.
- Founder approval is action-specific and does not propagate to a different repo, branch, provider, or release.
- Any global, repository, project, provider, privacy, security, or operation-specific kill switch blocks the corresponding action.
- If a stop signal appears, halt new work, preserve state, and report the exact blocker.

## Privacy
Do not place secrets, raw provider payloads, private customer records, or teen/family content into shared artifacts or portfolio rollups.
