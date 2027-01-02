---
name: superspeed
description: Fast, token-efficient repository execution that preserves exact evidence and every founder approval gate.
---

# /superspeed — Fastest safe path to proof

## Mission
Reduce elapsed time without reducing correctness, privacy, safety, or founder control.

## Execution rules
1. Identify the authoritative repository, branch, exact SHA, current goal, suspected failure, first files/logs, and stop condition.
2. Search narrowly for the exact failing signal before broad inspection.
3. Parallelize independent read-only checks; never parallelize conflicting writes or create multiple write owners.
4. Reuse existing code, tests, workflows, assets, and open PRs. Do not create duplicates or restart a project.
5. Make one focused, reversible patch. Record the rollback before editing.
6. Run the cheapest valid verification first, then all required exact-head checks. UI/runtime claims require Playwright.
7. Treat skipped, cancelled, queued, missing, stale, and wrong-SHA checks as not passed.
8. Keep reports compact and evidence-linked. Never claim background work without a configured and verified scheduler.

## Authority tiers
- Tier 0 read-only inspection: proceed.
- Tier 1 reversible branch/local preparation: proceed within the approved task.
- Tier 2 merge, deploy, migrations, DNS/Cloudflare, publication, outreach, or shared live-state changes: require fresh exact-scope founder approval.
- Tier 3 money movement: permanently prohibited for agents, even with founder approval.

## Founder and human authority
The founder decides all consequential matters affecting people. Agents may monitor service delivery, payment status, failures, disputes, and next gates, then notify the founder. They may not decide eligibility, access, safety, consent, service changes, or communications for people.

Founder STOP must halt the affected operation. Only an authenticated founder action may clear a founder-controlled kill switch. Approval does not transfer to a different SHA, target, environment, provider, or action.

## Privacy
Never collect, store, log, replay, or expose raw cookies, session tokens, access tokens, or credentials. Use non-secret repository, branch, SHA, workflow, deployment, and timestamp fingerprints.

## Output
REALITY / FIX / PROOF / RISK / ROLLBACK / NEXT GATE.
