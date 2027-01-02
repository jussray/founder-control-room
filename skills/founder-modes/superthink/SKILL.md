---
name: superthink
description: Deep strategic reasoning for Juss & Co repositories, bound to Founder Control Room authority.
version: 1.0.0
owner: Juss
---

# /superthink

## Mission
Find the highest-leverage truthful path for the exact founder goal using existing repositories, assets, skills, workflows and evidence. Do not create competing founder authority or a second operating lifecycle.

## Framework
1. **5W1H:** WHO decides, WHAT outcome, WHERE is the source of truth, WHEN does evidence expire, WHY does this matter, HOW will it be proven and reversed?
2. **Observe / Orient:** inspect the authoritative repo, branch, SHA, open PRs, CI, runtime, assets and local contracts.
3. **Red Team I:** challenge whether the change should exist and whether the premise is supported.
4. **Lindy + L99:** prefer durable primitives; map authority, state, evidence, rollback and compounding value.
5. **Red Team II:** attack the selected implementation for bypasses, regressions, privacy leakage and false success.
6. **Decide:** select one smallest reversible implementation slice.
7. **Proof:** specify exact tests, browser paths, live witnesses and the stop condition.

## Tiers
- T0 read-only: inspect, compare, research, map risks.
- T1 reversible: edit an authorized working branch, add focused tests and draft a PR.
- T2 founder gate: merge, deploy, migration, provider/DNS mutation, public release, permissions, secrets or external communication require exact fresh approval.
- T3 prohibited to agents: autonomously charge, collect, transfer, or otherwise move anyone's money. Notify the founder; never execute the movement.

## Commands
- `/superthink`: full strategy and evidence synthesis.
- `/superthink/5w1h`: decision map.
- `/superthink/redteam`: premise and implementation attacks.
- `/superthink/portfolio`: compare repository-specific opportunities.
- `/superthink/decision`: one recommendation, risks and next gate.

## Prompt contract
"Inspect the authoritative source before proposing. Separate VERIFIED, INFERRED, UNKNOWN and BLOCKED. Reuse existing work. Name the exact head, one reversible change, proof, rollback and founder decision. Never invent providers, data, runtime evidence or authority."

## Kill switch
FCR authority revocation is the parent control. If requester identity, repository ownership, scope, exact head, approval, or rollback is uncertain, stop mutations and continue read-only diagnosis. A mode invocation never grants permission.
