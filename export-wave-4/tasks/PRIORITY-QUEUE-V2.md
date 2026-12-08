# CHIEF — Priority Queue v2 (Lifecycle Stage 6): Full-Portfolio Pass

**Lane:** STAGE 6 — CHIEF PRIORITIZATION, v2 follow-on under Ray's /expand + /build order (2026-12-02). V1 ([CHIEF-PRIORITY-REPORT.md](sandbox://workspace/ecosystem-build-20261202/cyber-stages-5-7/CHIEF-PRIORITY-REPORT.md)) consumed Sarissa's original 7-repo pass; Sarissa has since assessed 53 repos ([SARISSA-PORTFOLIO-REPORT.md](sandbox://workspace/ecosystem-build-20261202/SARISSA-PORTFOLIO-REPORT.md)). V2 re-runs the **same prioritizer** over the 53-repo input.
**Posture:** READ-ONLY against `chief-ai-machine` — **no code was built in Chief, no target repo was touched, no GitHub calls were made.** Workspace artifact only.
**Run stamp:** `2026-12-02T13:37:22Z` (fixed in code as `OBSERVED_AT` so re-runs are byte-identical).
**Outputs:** [priority-queue-v2.json](sandbox://workspace/ecosystem-build-20261202/cyber-stages-5-7/priority-queue-v2.json) (SHA-256 `e1c8d3fcd5001c5d256530c23c34423125ea96919b725580ec04b8a967d27dda`) · [priority-receipts-v2.json](sandbox://workspace/ecosystem-build-20261202/cyber-stages-5-7/priority-receipts-v2.json) (SHA-256 `49212ceccfb4b0f9473454b044b7ce987c20968ce3adaa3a0c5848bdd8902a3a`) — both beside the stage-6 files in `cyber-stages-5-7/`.
**Production stays HOLD. Every artifact is non-authorizing: `authorizationGranted: false` in the queue header, in all 291 queue items, and in all 291 receipts.**

## What was built

Zero-dependency Node (>=20), no build step, in `~/workspace/ecosystem-build-20261202/cyber-stages-5-7/`:

- **`prioritize-v2.mjs`** — the v2 builder. Imports the priority rule, inclusion constants, remediation classes, and founder gates **unchanged** from `prioritize.mjs` (v1) — v2 changes the input (53-repo portfolio files), the artifact identity (`chief-priority-queue-v2`, queue IDs `CHIEF-Q2-*`, receipt criteria `chief/prioritization-v2/*`), and adds the worst-case-branch flagging below. Fails closed exactly as v1 did: any missing Sarissa receipt, any commit-SHA mismatch, or any emitted receipt failing validation throws and nothing ships.
- **`prioritize-v2.test.mjs`** — 12 tests (below), including the v1 regression contract.
- **`package.json`** — `npm test` now runs both suites (22 tests); `npm run prioritize:v2` / `npm run test:v2` for the v2 pass alone.

## Inclusion rule and count

Identical to v1: one item per (repo × dimension) where the repo's Sarissa band is **CRITICAL or HIGH** and the dimension is applicable with score **> 10** (only a verification field drops a dimension to 10; presence is never proof). All 53 assessed repos are CRITICAL (42) or HIGH (11), and every one contributes items.

**Count: 291 items** (227 on CRITICAL-band repos · 64 on HIGH-band repos), recomputed independently from the raw input by the test suite with exact set equality — nothing dropped, nothing invented. The 6 DEFERRED repos (Sekret-Bip-Bridge, sideshift-Juss-bridge-, alexa-commerce-engine-, exact-match-engine, exact-match-engine-, juss-content-engine-) are unscored, not safe; they enter only when the re-audit completion pass reads them and Sarissa scores the new rows. They are named in the queue artifact's `inputs.deferredRepos`.

## The priority rule — unchanged from v1

```
priorityScore = dimensionScore + exposureBonus + bandBonus

dimensionScore : Sarissa dimension score for this (repo × dimension)
exposureBonus  : +40 SAFETY     if dimension == authTenancy
                 +40 MONEY      if dimension == billingExposure
                 +35 MONEY-PATH if repo == jussray/JussPay AND dimension ∈
                                {evidenceShape, recovery, deploymentBinding}
                 0 otherwise
bandBonus      : +10 if repo band == CRITICAL, else 0

sort: priorityScore ↓, repo overallRisk ↓, dimensionScore ↓,
      repository ↑, dimension ↑   (total order ⇒ deterministic)
```

## Regression vs v1 — the #1 slot changed hands, by the rule, and here is the arithmetic

V1's top-3 keep their **exact priorityScores** in v2 — the rule did not change, so their arithmetic cannot: StoryEngine × authTenancy **145**, JussPay × evidenceShape **135**, JussPay × recovery **135**, all bound to the same assessed head SHAs as in v1. Their **ranks** move because the wider input adds items the 7-repo pass never saw:

- **Eight items tie at 145** — every CRITICAL-band repo with authTenancy 95 (95 + 40 SAFETY + 10 CRITICAL). V1's input contained exactly one of them (StoryEngine); the portfolio pass contains eight.
- **The displacer of rank 1 is `jussray/jussbeautifulhair1` × authTenancy.** Same 145 as StoryEngine; it wins the second sort key, repo overallRisk: **87.4 vs StoryEngine's 75.3**. The full 145-block orders as: jussbeautifulhair1 (87.4) → sync-party-game (82.4) → untold-stories-storefront (80.0) → Sekret-Bip-Parents (75.3, repo-asc) → **StoryEngine (75.3) at rank 5** → jungle-jinx (75.3) → jbh-private (75.0) → jussbeautifulhair-site (75.0).
- V1's ranks 2–3 (JussPay × evidenceShape, JussPay × recovery, both 135) land at **ranks 9–10**, behind the 145-block and ahead of the HIGH-band authTenancy 135s (chief-ai-machine, jussray, signal-loop — no band bonus).

The v2 test suite asserts all of this by name — displacer, arithmetic, tie-break key, and StoryEngine's exact landing rank — so a future rule edit that changes this outcome goes red with the reason attached, instead of silently re-pinning.

**One honesty rider on the new #1:** jussbeautifulhair1 is the inferred legacy duplicate of jussbeautifulhair-site, and its authTenancy 95 is a *worst-case-branch* score (next section). Rank 1 in v2 means **"drill this tree first"** — it does not mean "worst auth in the portfolio". The sharpest *drilled* auth finding remains StoryEngine × authTenancy at rank 5, behind its founder + Supabase gate, exactly where v1 put it in substance.

## Inherited caveat — the auth-95 worst-case group (flagged per item)

[SARISSA-PORTFOLIO-REPORT.md](sandbox://workspace/ecosystem-build-20261202/SARISSA-PORTFOLIO-REPORT.md) names ten repos whose authTenancy 95 is the scorer's **worst-case branch**: a counted data/api surface with no counted authentication/authorization, inherited from the audit's undrilled `src/` trees. The score records auth as *unverified on a present surface* — not drilled-and-absent. In the queue artifact each of those items carries `worstCaseBranch: true`, the caveat text, and a `remediationNote`; their remediation class is **verify-drill (drill the tree)** — the class the v1 rule already assigns authTenancy — and **no fix-auth work order may be opened from them**.

The ten: `jussbeautifulhair1` · `sync-party-game` · `untold-stories-storefront` · `jungle-jinx` · `Sekret-Bip-Parents` · `jbh-private` · `jussbeautifulhair-site` · `chief-ai-machine` · `signal-loop` · `jussray` (the profile repo). All ten sit at priority 145 (CRITICAL seven) or 135 (HIGH three) — ranks 1–4, 6–8, 11–13.

**StoryEngine × authTenancy is deliberately NOT flagged.** It shares the basis text and the 95, but the first Sarissa pass drilled StoryEngine, and the portfolio report's named group excludes it; its 95 stands as a drilled finding. The test suite pins this exclusion so the flag cannot drift onto it by basis-text matching.

## The ranked queue — top 25 of 291 (full queue in priority-queue-v2.json)

| Rank | ID | Repo × dimension | Dim | Prio | Exposure | Overall (band) | Remediation | Gate |
|---|---|---|---|---|---|---|---|---|
| 1 | CHIEF-Q2-001 | jussbeautifulhair1 × authTenancy † | 95 | **145** | SAFETY +40 | 87.4 CRITICAL | verify-drill | lane-executable |
| 2 | CHIEF-Q2-002 | sync-party-game × authTenancy † | 95 | **145** | SAFETY +40 | 82.4 CRITICAL | verify-drill | lane-executable |
| 3 | CHIEF-Q2-003 | untold-stories-storefront × authTenancy † | 95 | **145** | SAFETY +40 | 80.0 CRITICAL | verify-drill | lane-executable |
| 4 | CHIEF-Q2-004 | Sekret-Bip-Parents × authTenancy † | 95 | **145** | SAFETY +40 | 75.3 CRITICAL | verify-drill | lane-executable |
| 5 | CHIEF-Q2-005 | StoryEngine × authTenancy | 95 | **145** | SAFETY +40 | 75.3 CRITICAL | verify-drill | **founder + Supabase** |
| 6 | CHIEF-Q2-006 | jungle-jinx × authTenancy † | 95 | **145** | SAFETY +40 | 75.3 CRITICAL | verify-drill | lane-executable |
| 7 | CHIEF-Q2-007 | jbh-private × authTenancy † | 95 | **145** | SAFETY +40 | 75.0 CRITICAL | verify-drill | lane-executable |
| 8 | CHIEF-Q2-008 | jussbeautifulhair-site × authTenancy † | 95 | **145** | SAFETY +40 | 75.0 CRITICAL | verify-drill | lane-executable |
| 9 | CHIEF-Q2-009 | JussPay × evidenceShape | 90 | **135** | MONEY-PATH +35 | 70.3 CRITICAL | contract-adoption | **JussPay gate** |
| 10 | CHIEF-Q2-010 | JussPay × recovery | 90 | **135** | MONEY-PATH +35 | 70.3 CRITICAL | recovery-drill | **JussPay gate** |
| 11 | CHIEF-Q2-011 | chief-ai-machine × authTenancy † | 95 | 135 | SAFETY +40 | 67.9 HIGH | verify-drill | lane-executable |
| 12 | CHIEF-Q2-012 | jussray × authTenancy † | 95 | 135 | SAFETY +40 | 67.9 HIGH | verify-drill | lane-executable |
| 13 | CHIEF-Q2-013 | signal-loop × authTenancy † | 95 | 135 | SAFETY +40 | 67.9 HIGH | verify-drill | lane-executable |
| 14 | CHIEF-Q2-014 | JussPay × deploymentBinding | 85 | 130 | MONEY-PATH +35 | 70.3 CRITICAL | verify-drill | **JussPay gate** |
| 15 | CHIEF-Q2-015 | untold-stories-storefront × billingExposure | 75 | 125 | MONEY +40 | 80.0 CRITICAL | verify-drill | lane-executable |
| 16 | CHIEF-Q2-016 | Bip-Jr × authTenancy | 75 | 125 | SAFETY +40 | 76.1 CRITICAL | verify-drill | lane-executable |
| 17 | CHIEF-Q2-017 | jussbeautifulhair-site × billingExposure | 75 | 125 | MONEY +40 | 75.0 CRITICAL | verify-drill | lane-executable |
| 18 | CHIEF-Q2-018 | Ayure × authTenancy | 75 | 125 | SAFETY +40 | 71.1 CRITICAL | verify-drill | lane-executable |
| 19 | CHIEF-Q2-019 | Council-Bus × authTenancy | 75 | 125 | SAFETY +40 | 71.1 CRITICAL | verify-drill | lane-executable |
| 20 | CHIEF-Q2-020 | juss-co-ai-studio × authTenancy | 75 | 125 | SAFETY +40 | 71.1 CRITICAL | verify-drill | lane-executable |
| 21 | CHIEF-Q2-021 | JussPay × billingExposure | 75 | 125 | MONEY +40 | 70.3 CRITICAL | verify-drill | **JussPay gate** |
| 22 | CHIEF-Q2-022 | SleepWealth-Agent × authTenancy | 75 | 115 | SAFETY +40 | 63.7 HIGH | verify-drill | lane-executable |
| 23 | CHIEF-Q2-023 | THINK-TANK × authTenancy | 75 | 115 | SAFETY +40 | 63.7 HIGH | verify-drill | lane-executable |
| 24 | CHIEF-Q2-024 | founder-control-room × billingExposure | 75 | 115 | MONEY +40 | 58.3 HIGH | verify-drill | lane-executable |
| 25 | CHIEF-Q2-025 | Loveable-Sync × authTenancy | 60 | 110 | SAFETY +40 | 82.1 CRITICAL | verify-drill | lane-executable |

† = worst-case-branch item: the 95 is inherited from an undrilled `src/` tree; remediation is drill-the-tree, not fix-auth.

**Band counts:** 227 items on CRITICAL-band repos · 64 on HIGH-band repos.
**Remediation-class totals:** verify-drill 130 · contract-adoption 52 · recovery-drill 52 · config-witness 52 · founder-decision 5.
**Gate split:** **279 lane-executable** · **12 founder-gated** — the same three gates as v1, unchanged in scope: 6 JussPay items behind the JussPay release/arming gate, 5 ULTRATHINK-COUNCIL items behind the founder repo-existence confirmation (all classed `founder-decision`), and StoryEngine × authTenancy behind the founder + Supabase verification gate. No new gates were invented for the 46 added repos; where no gate exists, the artifact says so.

## Per-item content

As v1: target repo (+ application, family, exact head SHA), dimension, Sarissa score and basis, repo overall risk + band, priority score with components broken out, remediation class, owning founder gate named concretely, and the Sarissa receipt's criterion, status, commit SHA, and **evidenceHash copied from `sarissa-portfolio-receipts.json` at build time**. The builder throws if a matching Sarissa receipt is missing or its commit SHA disagrees with the assessment head — verified live in this run: 291 items built with **0 missing receipts and 0 SHA mismatches** against the 424-receipt portfolio file. V2 items additionally carry `worstCaseBranch` (boolean on every item) and, when true, `basisCaveat` + `remediationNote`.

## Receipts

**291 EvidenceReceipts emitted — one per queue item** — criterion `chief/prioritization-v2/<sarissa-dimension>`, application `chief-prioritizer`, bound to the target repo at its exact assessed head SHA. Status discipline mirrors the bound Sarissa receipt: **35 VERIFIED / 256 INFERRED**. The 35 VERIFIED are exactly the items inherited from the spot-checked re-audit repos (v1's 35); the wider portfolio rests on audit rows alone, so its receipts are INFERRED — the prioritizer does not upgrade them. ULTRATHINK-COUNCIL's 5 remain INFERRED (spot-check BLOCKED), as in v1.

**Validation:** 291/291 valid at issuance (builder fails closed otherwise) and **291/291 valid on independent re-validation** in a fresh process against the vendored checker; `authorizationGranted !== false` count: **0**.

## Proof

- **Tests: 22/22 pass, 0 fail, 0 skipped** — `npm test` in `cyber-stages-5-7/` (Node v24.22.1): v1's 10 untouched and green, plus v2's 12. V2 coverage: ingestion completeness (count + set equality recomputed from the 53-repo raw input, pinned at 291; all 53 repos contributing), evidence-hash authenticity against the portfolio receipts, determinism (rebuild byte-identical; on-disk files byte-identical to a fresh build), formula recomputation for all 291 items, **the v1 regression contract** (top-3 scores identical; displacer named with arithmetic; StoryEngine's rank pinned at 5; the 145-block's full ordering pinned), the worst-case group (exactly the report's ten repos flagged, all verify-drill, StoryEngine explicitly excluded), founder-gate counts (12 gated / 279 lane-executable; band split 227/64), receipt validity + status mirroring, hash-tamper detection, and the non-authorizing invariant.
- **Determinism witnessed at the file level:** CLI re-run produced byte-identical `priority-queue-v2.json` and `priority-receipts-v2.json` (SHA-256 above, hashes unchanged across runs).
- **Guard (never-fail-twice):** where v1's guard was a top-3 pin, v2's is a *regression contract*: scores of the v1 top-3 are pinned, and rank movement is permitted only through the named mechanism (equal score, higher tie-break), with the displacer asserted by name. Any future edit to bonuses, tie-breaks, or the worst-case group membership that changes an outcome goes red with the reason attached.

## Remaining depth — unchanged in kind from v1, wider in fact

1. **The queue is only as current as its input.** The portfolio rows rest on the audit + re-audit; the 6 DEFERRED repos are absent, three assessed rows are PARTIAL reads (truth-weaver, solcontinuity, Living-Truth), and sarissa/medusa/promptos are scored on pre-engine audit rows. A re-audit that drills `src/` trees would move the ten worst-case auth items first — that is precisely what their verify-drill class is asking for.
2. **Native consumption by Chief is still unbuilt** (by design — read-only lane): ingestion contract, queue store + lifecycle, gate routing of the 12 founder-gated items as one batch, and re-prioritization diffs on fresh Sarissa runs, as itemized in the v1 report. V2's `supersedes` header and distinct `CHIEF-Q2-*` / `prioritization-v2` namespaces exist so a consumer can hold both queues without collision.
3. **Hand-off to Aegis (stage 5)** can now consume the full 291-item queue in v1's work-order shape; the stage-5 proposals built from the 7-repo queue (46 work orders) are a subset of this input, not a contradiction of it.

**Bottom line:** stage 6 now ranks the whole assessed portfolio under the founder's unchanged rule — 291 receipted items, 279 of them lane-executable today. The headline movement is honest arithmetic, not drift: eight repos tie at the top score, the legacy JBH duplicate wins the tie-break and is flagged drill-first, the JussPay money path holds its scores at ranks 9–10 behind its gate, and the sharpest drilled finding in the portfolio — StoryEngine's tenant isolation — sits at rank 5 with its gate intact.
