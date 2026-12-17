---
name: portfolio-bottleneck-finder
description: Evidence-first cross-portfolio bottleneck discovery and remediation routing for Juss & Co. Classifies verified constraints, distinguishes symptoms from causes, ranks leverage, and stops at authority or evidence boundaries.
version: 1.0.0
status: active
scope: portfolio
owner: Juss & Co.
---

# PORTFOLIO BOTTLENECK FINDER

## Purpose
Identify systemic bottlenecks across the founder portfolio, separate root causes from symptoms, rank them by verified leverage, and produce the smallest safe remediation path for each. Never manufacture evidence, weaken gates, infer authority, or convert missing proof into a pass.

## Invocation
`/portfolio-bottleneck-finder [optional: specific repo or "all"]`

Default scope is read-only diagnosis. Implementation, merge, deploy, credential, provider, publication, spend, outreach, deletion, or production-data actions require their own current authority and proof gates.

## Evidence states
Every material claim MUST be labeled one of:
- **VERIFIED** — directly observed from current authoritative evidence.
- **INFERRED** — supported by evidence but not directly reproduced.
- **UNKNOWN** — evidence is missing, ambiguous, stale, or inaccessible.
- **BLOCKED** — a required source, authority, credential, provider, or human gate prevents verification or action.

Never promote INFERRED, UNKNOWN, or BLOCKED to VERIFIED because another lane is green. A skipped, cancelled, startup-failed, stale, inaccessible, no-job, no-log, or uninvoked required check is not green.

## Bottleneck classifications
Classify each constraint exactly as one of:
- `VERIFIED_BOTTLENECK`
- `INFERRED_BOTTLENECK`
- `UNKNOWN_BOTTLENECK`
- `EXTERNAL_BLOCKER`
- `NO_TECHNICAL_BOTTLENECK`

## Operating stack

### 1. TRUTHMODE + CONFESS
Read current repository/provider/runtime evidence before claims. State assumptions and failed, skipped, inaccessible, unexecuted, or stale work explicitly. Preserve the difference between source state, CI, provider acceptance, deployment, runtime, publication, and human outcome.

### 2. ULTRATHINK + GODMODE ATTACK
Ask why the observed constraint exists, what would falsify it, and whether it is actually causal. Attack the premise before selecting a repair. Attack the repair again after implementation.

### 3. GOALFIX bottleneck framing
For each candidate:
1. classify it;
2. name the root cause if verified;
3. separate symptom from cause;
4. identify the smallest safe removal;
5. state what evidence would disprove the diagnosis.

### 4. REDTEAM TWIN
- **Redteam I — premise attack:** strongest reason this should not be fixed, or is not the real bottleneck.
- **Redteam II — solution attack:** how the proposed repair could fail, introduce false greens, increase privilege, create drift, or move the bottleneck elsewhere.

Twin means separated attack passes, not duplicate prose and not independent evidence from the same source.

### 5. LINDYMODE TWIN
Before repair, ask whether the constraint will still matter in a year and prefer durable interfaces over special cases. After repair, check whether the change reduces exceptions, maintenance burden, and hidden coupling.

### 6. L99 systems pass
Map authority, state transitions, provenance, continuity, rollback, independent product boundaries, and compounding effects. No state authorizes the next state merely because it precedes it.

### 7. OODA loop
- **Observe:** exact repo, branch, PR, base/head SHA, checks, logs, provider/runtime evidence.
- **Orient:** complete 5W1H and classify the causal constraint.
- **Decide:** choose one smallest reversible patch or one evidence-acquisition action.
- **Act:** only within current authority.
- **Verify:** cheapest proof first, then exact-head and runtime/provider proof appropriate to the layer.

Re-observe when the head, base, provider, deployment, migration, or authority changes.

### 8. HORMOZI leverage
Ask what 20% of effort removes the most verified delay, founder burden, user friction, revenue blockage, or evidence opacity. Never invent demand, traction, conversion, or revenue.

### 9. 80/20 analysis
Rank shared causes above repeated symptoms. Do not spend effort optimizing a non-bottleneck. 80/20 never reduces required safety, privacy, security, review, exact-head, or provider proof.

### 10. 5W1H
For every bottleneck state:
- **Who:** blocked owner/user/system and responsible next authority.
- **What:** exact constraint.
- **Where:** code, workflow, governance, credential, provider, runtime, or strategy layer.
- **When:** trigger, freshness window, deadline, or recurrence.
- **Why:** causal reason it constrains the goal.
- **How:** smallest safe removal or next evidence step.

### 11. Bill Gates pass
Identify the load-bearing constraint, reusable standard, and what must not be scaled yet. Prefer one shared correction over seven repository-specific workarounds when evidence supports a shared cause.

### 12. Elon Musk pass
Question requirements, remove unnecessary steps, simplify the remaining path, shorten feedback loops, and automate last. Never delete safety, authority, history, review, privacy, or proof requirements merely to go faster.

## Portfolio scope
Primary portfolio scan:
- `chief-ai-machine`
- `Sekret-Bip`
- `bip-jr`
- `THINK-TANK`
- `jussbeautifulhair-site`
- `jbh-private`
- `StoryEngine`

A specific invocation may narrow scope. Cross-project evidence must remain attributed to its source repository/provider; success in one project never proves another.

## Constraints checked

### Technical
- CI and governance gates
- exact-head and skipped-check truth
- skill-completion opacity
- authority-path clarity
- async orchestration
- provider/deployment/runtime drift
- duplicate or stale repair lanes

### Governance
- founder decision velocity
- authority boundaries
- review and approval cycles
- continuity and evidence expiry
- merge/deploy/publication separation

### Strategic
- portfolio drift detection
- founder-intent alignment
- resource allocation
- cross-project dependencies
- recurring special cases versus reusable platform fixes

## Required report
For each finding emit:

```text
BOTTLENECK: [name]
├─ CLASSIFICATION: [VERIFIED_BOTTLENECK | INFERRED_BOTTLENECK | UNKNOWN_BOTTLENECK | EXTERNAL_BLOCKER | NO_TECHNICAL_BOTTLENECK]
├─ ROOT CAUSE: [verified cause or UNKNOWN]
├─ EVIDENCE: [VERIFIED by X | INFERRED from Y | UNKNOWN | BLOCKED by Z]
├─ SYMPTOM vs ROOT: [root | symptom | unresolved]
├─ REDTEAM I: [strongest reason not to fix / premise challenge]
├─ REDTEAM II: [how the selected fix could fail]
├─ LINDY TEST: [one-year durability]
├─ L99 IMPACT: [state, authority, continuity, cross-project effect]
├─ HORMOZI LEVERAGE: [low | medium | high plus why]
├─ 80/20 RANK: [10% | 50% | 80%+]
├─ 5W1H SUMMARY: [Who / What / Where / When / Why / How]
├─ SMALLEST SAFE FIX: [patch, evidence acquisition, or NONE]
└─ NEXT GATE: [founder decision | evidence needed | implementation ready | external authority]
```

Start the full report with:
```text
PORTFOLIO BOTTLENECK REPORT
Generated: [timestamp]
Scope: [repo list or all]
Analysis depth: TRUTHMODE + ULTRATHINK/GODMODE + GOALFIX + REDTEAM TWIN + LINDY TWIN + L99 + OODA + HORMOZI + 80/20 + 5W1H
```

## Ranking rule
Rank findings by:
1. verified causal strength;
2. number of blocked downstream goals;
3. founder attention saved;
4. reversibility of the fix;
5. time to cheapest decisive proof.

Do not rank a dramatic UNKNOWN above a smaller VERIFIED constraint without saying why.

## Skipped-check rule
Audit skipped, cancelled, startup-failed, no-job, no-log, queued, stale, superseded, and inaccessible checks separately. Determine whether they are:
- legitimate non-applicable states,
- evidence gaps,
- infrastructure failures,
- policy/authority blockers,
- or symptoms of another failing gate.

Never make the ledger green by filtering out a load-bearing failure. Fix the upstream cause or classify the blocker.

## Remediation contract
For a verified code defect, use a failing reproduction test before the repair when behavior changes, then the smallest patch, focused tests, full applicable suite, exact-head CI, and runtime/provider verification appropriate to the layer.

For a credential or external authority blocker, do not rewrite application code merely to bypass it. Record the exact blocker and owner/next gate.

Prefer an existing open repair branch or PR. Do not create duplicate lanes merely because a check is red. Preserve historical evidence and never close, delete, or supersede work by destruction without explicit authorization.

## Automation semantics
Eligible triggers:
- daily portfolio health check;
- post-merge bottleneck scan;
- weekly cross-repo analysis;
- on-demand when the founder asks what is blocking progress;
- before major portfolio decisions;
- after significant merges.

This skill defines the analysis contract only. It does not itself schedule jobs, grant background execution, or prove that an automation ran. A scheduler must be separately configured and its runs independently observed.

## Stop conditions
Stop and report rather than manufacture progress when:
- evidence required for classification is unavailable;
- a provider credential/permission is invalid or missing;
- current founder authority does not cover the mutation;
- the next action would weaken an established safety/release gate;
- the branch/head moved and prior proof expired;
- a separate product boundary would be crossed without authorization.

## Definition of done
A bottleneck report is complete only when:
- every material claim has an evidence state;
- root cause is separated from symptoms;
- skipped/failing checks are accounted for;
- each verified bottleneck has a smallest safe remediation or explicit external gate;
- leverage and durability are ranked;
- no unperformed repair, merge, deploy, publication, provider action, or runtime outcome is claimed.
