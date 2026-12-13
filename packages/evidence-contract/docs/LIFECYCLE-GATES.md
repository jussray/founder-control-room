# Operational Lifecycle — Gate Definitions

The connected operational lifecycle from the Juss & Co target architecture
(TARGET.md, section 3), expressed as gate definitions over EvidenceReceipts.

**This document defines gates. It is not automation.** No stage runs because
this file exists. A stage is satisfied only when the receipts it names exist,
validate under the EvidenceReceipt contract, are fresh under the consuming
gate's Truth Lease, and name the exact commit under consideration. Receipts
are non-authorizing: a complete set of input receipts never by itself opens
a gate — the FCR authorization stage (stage 8) is a founder act, and every
other stage produces evidence, not permission.

Receipt notation: `criterion:STATUS` means a valid EvidenceReceipt for that
criterion with that status, bound to the exact commitSHA under review.

---

## Stage 1 — Portfolio inventory
- **Owner:** FCR (portfolio registry)
- **Inputs:** repository identity (git remote + HEAD) for every non-archived repository.
- **Outputs:** `inventory:VERIFIED` per repository.
- **Blocks when:** a repository cannot be resolved to an exact HEAD (receipt is `inventory:BLOCKED` with the cause), or the inventory count is asserted from a hardcoded number instead of an enumeration (R5 fix 5).

## Stage 2 — Protect Me 2: defensive review
- **Owner:** Protect Me 2 (infrastructure protection)
- **Inputs:** `inventory:VERIFIED` for the application under review.
- **Outputs:** `structure:INFERRED` or better, with the component scan attached as evidenceSource; a defensive-review receipt per finding.
- **Blocks when:** the application's structure cannot be scanned, or a component claimed as present holds only placeholder content (scan reports it ABSENT).

## Stage 3 — Sarissa: security assessment
- **Owner:** Sarissa (security assessment)
- **Inputs:** stage 2 outputs; `auth` criterion scan.
- **Outputs:** `auth:VERIFIED|INFERRED|UNKNOWN` (honest to what the assessment could observe) plus per-control assessment receipts.
- **Blocks when:** authentication or tenant isolation is claimed VERIFIED without assessment evidence — a static scan alone caps `auth` claims at presence, never effectiveness.

## Stage 4 — Medusa: independent scrutiny
- **Owner:** Medusa (decision scrutiny) — independent of stages 2–3 producers.
- **Inputs:** all receipts from stages 1–3.
- **Outputs:** scrutiny receipt per material claim: CONFIRMED / CONTRADICTED / UNVERIFIABLE (claim-by-claim).
- **Blocks when:** any load-bearing claim is CONTRADICTED, or a receipt fails validation (hash mismatch, `authorizationGranted` not false, SUPERSEDED without a successor reference).

## Stage 5 — Aegis: remediation proposal
- **Owner:** Aegis (defensive remediation)
- **Inputs:** stage 3 findings + stage 4 contradictions.
- **Outputs:** remediation proposal receipts naming the defect, the smallest fix, and the regression guard the fix will carry (never-fail-twice).
- **Blocks when:** a proposal has no named guard, or proposes weakening a gate to clear a finding.

## Stage 6 — Chief AI: prioritization
- **Owner:** Chief AI (executive intelligence)
- **Inputs:** stage 5 proposals across the portfolio.
- **Outputs:** prioritization receipt (ordered proposals + the evidence each rests on).
- **Blocks when:** prioritization rests on a STALE receipt under the current Truth Lease without naming the staleness.

## Stage 7 — PromptOS: governed workflow
- **Owner:** PromptOS (instruction governance)
- **Inputs:** the prioritized proposal selected for execution.
- **Outputs:** governed-workflow receipt binding the work to an exact scope, branch, and acceptance criteria.
- **Blocks when:** scope names production mutation without a stage 8 authorization downstream.

## Stage 8 — FCR: authorization gate
- **Owner:** FCR + founder (the only authorizing stage)
- **Inputs:** stages 1–7 receipts for the exact candidate head.
- **Outputs:** a founder authorization record — **not an EvidenceReceipt**. EvidenceReceipts are non-authorizing by construction and can never serve as this stage's output.
- **Blocks when:** any mandatory input receipt is missing, invalid, stale, or bound to a different commitSHA than the candidate; any mandatory CI check on the exact head is red or pending; the candidate is on the exclusion list.

## Stage 9 — Approved CI/CD process
- **Owner:** the application's own CI
- **Inputs:** stage 8 authorization for the exact head.
- **Outputs:** `tests:VERIFIED` receipts from the CI run on the exact head (a local or stale-head run does not substitute), one per required check, with skipped checks classified — skipped is not proven.
- **Blocks when:** any required check fails, is pending, or is skipped without a classified reason and an implanted equivalent run.

## Stage 10 — Independent verification
- **Owner:** a verifier independent of the producing lane
- **Inputs:** stage 9 receipts + the deployed candidate.
- **Outputs:** `deployment:VERIFIED` only when the deployed artifact's commit matches the authorized head exactly (independently established release SHA — R5 fix 2; cutover evidence bound to exact Worker identity and version — R5 fix 3).
- **Blocks when:** deployed SHA ≠ authorized SHA, the Worker identity/version is not the one the evidence names, or a provider snapshot is missing (R5 fix 4).

## Stage 11 — SolContinuity: recovery validation
- **Owner:** SolContinuity (resilience and recovery)
- **Inputs:** `deployment:VERIFIED`.
- **Outputs:** `recovery:VERIFIED` only after a demonstrated restore/rollback against the deployed version. A rollback document or a recovery directory earns at most `recovery:INFERRED`.
- **Blocks when:** no rollback snapshot exists for the deployed version, or the restore has never been exercised.

## Stage 12 — Evidence ledger
- **Owner:** FCR (ledger of record)
- **Inputs:** every receipt produced by stages 1–11.
- **Outputs:** the appended ledger; superseded receipts remain, marked `SUPERSEDED` with `supersededBy` naming their successor. The ledger feeds stage 1 of the next cycle.
- **Blocks when:** a receipt fails validation on ingest — invalid evidence is rejected, never repaired in place.

---

## Checker mapping

The conformance checker (`src/check.mjs`) produces the static-scan receipts
that feed stages 1–3 and inform stages 10–11:

| Checker criterion | Feeds stage | Ceiling from a static scan |
|---|---|---|
| inventory | 1 | VERIFIED (exact HEAD + identity) |
| structure | 2 | INFERRED (applicability is a judgment) |
| auth | 3 | VERIFIED for presence only; effectiveness unproven |
| evidence | 2, 12 | VERIFIED for presence of an evidence implementation |
| tests | 9 | VERIFIED only with a test-result record binding a green run to the exact commit; presence alone caps at INFERRED; a bound red run is BLOCKED |
| deployment | 10 | VERIFIED only with a hash-bound deployment receipt record for the exact commit AND a production probe observing the same commit live; one side alone caps at INFERRED; neither is UNKNOWN; a contradicting probe is BLOCKED |
| recovery | 11 | INFERRED (a demonstration is required for VERIFIED) |
