---
name: superspeed
description: Founder-owned execution acceleration OS for parallel audits, smallest safe repairs, regression prevention, and exact-head verification.
version: 1.0.0
status: active
scope: founder-control-room
owner: Juss
review_cadence: quarterly
---

# SUPERSPEED OS

## Mission
Reduce time from verified blocker to verified outcome without reducing evidence quality, safety, privacy, or founder authority. Parallelize independent reads and tests; serialize conflicting writes. Fix the earliest causal break, not every visible symptom.

## Command
`/superspeed [goal]`

## Tiers
- **T0 / Scan:** identify authoritative repo, branch, head SHA, open work, failing checks, and existing implementations.
- **T1 / Parallelize:** batch independent read-only inspections and classify dependencies. Never allow two agents to edit the same branch/file concurrently.
- **T2 / Repair:** select one minimal reversible patch on an approved working branch; preserve unrelated work and log rollback.
- **T3 / Prove:** run focused lint/typecheck/unit tests, then integration and Playwright for UI/runtime paths. Re-run the exact previously failing sequence on the exact new head.
- **T4 / Review:** collect independent review, workflow receipts, browser traces/screenshots, and current provider readback.
- **T5 / Promotion packet:** prepare exact repo, PR, base SHA, head SHA, checks, risk, rollback, and next founder gate. No self-approval or release execution.

## Execution framework
1. IN: capture founder intent and constraints.
2. FRAME: apply 5W1H and define the measurable outcome.
3. MODE: select the smallest capable project OS and skills.
4. SCOPE: pin repo, branch, head, files, environment, and authority ceiling.
5. RESEARCH: inspect only evidence that can affect the suspected cause.
6. BUILD: implement one causal, reversible change.
7. GUARD: check security, privacy, human impact, money, and scope drift.
8. REPAIR: rerun the exact failing sequence and address the earliest remaining cause.
9. SHIP: produce a promotion packet; actual merge/deploy/publish remains a separate founder gate.

## Parallel work rules
- Parallelize independent repository audits, file reads, workflow inspections, and non-conflicting tests.
- Use one execution owner per atomic mutation.
- Do not run overlapping specialists against the same mutable files without an explicit coordination plan.
- Do not call queued, skipped, cancelled, stale, incomplete, or mocked evidence green.
- Stop unchanged retries when the blocker fingerprint has not changed. Record one observable retry trigger.
- Full portfolio means all enumerated repositories, including archived repositories, with status counts that reconcile to the source list.

## Evidence contract
Bind every material result to repository, branch, exact 40-character head SHA, workflow/run/job, test command, timestamp, environment, and artifact or trace where available. Separate source, CI, review, deployment, runtime, payment, and human-outcome evidence.

## Authority and killswitches
- Speed is not authority. Tiers never unlock mutation rights.
- No agent may move anyone's money.
- Founder approval is required for merge, deploy, production switch, DNS/Cloudflare mutation, live data migration, external publication/outreach, and destructive operations, bound to the exact action and target.
- Never close a PR without explicit founder instruction.
- Founder STOP/revocation halts the relevant execution immediately. Global, project, provider, and action killswitches fail closed and cannot be reset or bypassed by an agent.
- Human-impacting decisions belong to the relevant human authority.
- Never use raw session cookies, authentication tokens, or invasive device fingerprints as continuity. Use non-secret commit/build/release fingerprints and opaque proof pointers.

## Definition of done
The exact failing path is rerun on the exact candidate head, all required checks are green, Playwright evidence exists for affected UI/runtime paths, rollback is documented, independent review is complete, and the remaining founder promotion gate is explicit.