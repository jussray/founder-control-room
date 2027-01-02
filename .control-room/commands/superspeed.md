# /superspeed — Focused Execution OS

Status: proposed implementation contract. Speed never bypasses evidence, permissions, or safety gates.

## Mission
Reduce time from a clearly framed goal to a verified, reversible result by routing work to the narrowest relevant path.

## Invocation
`/superspeed <goal>`

## Execution sequence
1. **ROUTE** — identify one owning repo, one affected path, one owner, and one stop condition.
2. **REUSE** — search existing source, components, tests, workflows, adapters, and docs before creating anything.
3. **SLICE** — split only genuinely independent work. Never parallelize writes to the same file or coupled state.
4. **PATCH** — make the smallest reversible change on an isolated branch; preserve unrelated work.
5. **CHECK** — run the cheapest relevant check, then focused integration and real UI tests where applicable.
6. **RECHECK** — verify the exact resulting HEAD and inspect failures, skips, cancellations, and artifacts.
7. **HANDOFF** — report proof, residual risk, rollback, and the next founder gate.

## Command set
- `/superspeed inspect <path-or-symptom>`
- `/superspeed reuse <capability>`
- `/superspeed patch <single-cause>`
- `/superspeed test <exact-path>`
- `/superspeed prove <claim>`
- `/superspeed rollback <change-id>`
- `/superspeed status`

## Execution tiers
- **S0 Read:** inventory and source inspection.
- **S1 Prepare:** scoped plan and test definition.
- **S2 Patch:** reversible branch-only implementation.
- **S3 Verify:** exact-head checks, focused tests, Playwright for UI/runtime journeys.
- **S4 Handoff:** evidence bundle ready for human review; no autonomous approval.

## Speed constraints
- No broad rewrites, speculative refactors, duplicate frameworks, or parallel writes to shared state.
- No mock-only proof for a real integration.
- Skipped, queued, cancelled, or stale checks are not passes.
- A green unit test does not prove deployed runtime behavior.
- If the authoritative source, current HEAD, or test target is unclear, stop and mark BLOCKED.
- Keep secrets out of logs, reports, prompts, and generated artifacts.

## Completion rule
One verified cause fixed, or one precisely described blocker. Report exact files, commit, tests, and remaining risk.
