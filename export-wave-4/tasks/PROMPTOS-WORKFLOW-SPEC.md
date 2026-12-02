# PROMPTOS — Governed Workflow Specification (Lifecycle Stage 7)

**Status:** SPEC ONLY. **PromptOS implements none of this today.** No workflow engine, queue, chain store, or gate integration exists in the promptos repo as a result of this document, and nothing in this spec may be cited as evidence that it does. This spec describes the workflow PromptOS *would* implement to carry a cyber-lifecycle work order from intake to the stage-8 FCR authorization gate with its EvidenceReceipt chain intact.
**Basis:** the stage 2–6 engines as actually built (Protect Me 2 scanner, Sarissa scorer, Medusa claim-checker, Aegis remediation proposer, Chief prioritizer) and the stage-7 demonstration in this directory (`chain.json`, `GOVERNED-CHAIN-REPORT.md`), which ran this workflow's rules by hand on one work order — and halted at scrutiny, as the rules require.
**Non-authorizing:** every artifact this workflow produces carries `authorizationGranted: false`. The workflow transports evidence to an authorization decision; it never makes one.

---

## 1. Purpose and scope

The workflow governs ONE work order at a time: a (target repository × failing dimension or finding) pair, bound to an exact target commit SHA, carried through the lifecycle stages in fixed order. It exists to guarantee three properties the stage 2–6 lanes currently only observe by convention:

1. **Order** — no stage's output is consumed before the prior stage's link verifies.
2. **Continuity** — every stage's evidence is hash-linked to the stage before it, so the chain presented at the authorization gate is provably the chain the stages produced.
3. **Refusal** — the workflow halts, parks, or refuses on named conditions instead of smoothing them over, and every stop is itself receipted.

Out of scope: executing remediations (Aegis proposes; execution is a separate governed act), granting authorization (stage 8, FCR), merging, deploying, and any production activation (HOLD until a founder decision outside this workflow).

## 2. States

A work order is in exactly one state at a time. Every state transition emits a chain-link receipt (§4) — there are no unreceipted transitions.

| # | State | Entered when | Engine of record |
|---|---|---|---|
| S0 | `INTAKE` | A work order is opened from a Protect finding or a Sarissa failing dimension, bound to (repository, criterion/dimension, exact commit SHA) | workflow |
| S1 | `REVIEWED` | Protect Me 2 has scanned the target at the bound commit and its receipts are bound as hop 1 | Protect Me 2 (stage 2) |
| S2 | `ASSESSED` | A Sarissa assessment receipt for the work order's dimension is bound as the next hop | Sarissa (stage 3) |
| S3 | `SCRUTINIZED` | Medusa has checked the chain's premises and **all** checked claims classify CONFIRMED | Medusa (stage 4) |
| S3h | `HALTED_AT_SCRUTINY` | Any checked claim classifies CONTRADICTED or UNVERIFIABLE (terminal until unblocked, §3.3) | Medusa (stage 4) |
| S4 | `REMEDIATION_PROPOSED` | An Aegis work-order receipt and at least one proposal receipt are bound as the next hop | Aegis (stage 5) |
| S4p | `PARKED_BLOCKED` | The bound Aegis proposal class is BLOCKED (reason carried in the receipt) | Aegis (stage 5) |
| S5 | `PRIORITIZED` | A Chief priority receipt (queue position + score + named founder gate) is bound as the next hop | Chief prioritizer (stage 6) |
| S6 | `AT_AUTHORIZATION_GATE` | The complete chain verifies end to end and is presented to the stage-8 FCR authorization gate | workflow → FCR (stage 8) |
| S7 | `SUPERSEDED` | A fresh assessment at a new head replaces this work order's chain (old chain preserved, linked via `supersededBy`) | workflow |

`AT_AUTHORIZATION_GATE` is the last state this workflow owns. What happens at the gate — grant, denial, expiry — is FCR's record, not PromptOS's, and no state in this workflow is named or shaped like an approval.

## 3. Transition rules

### 3.1 The link-before-proceed rule (hard)

A hop's chain link may be minted **only after** the previous link verifies: the previous link receipt passes the evidence-contract validator, its `previousLink` resolves to the actual prior link (or `GENESIS` for hop 1), and every source hash it binds resolves to a real, valid source receipt. If any check fails, the transition is refused and the refusal is recorded (a workflow event naming the failed check) — the chain is never "repaired" by editing a receipt; a broken link means the chain restarts from the last verified hop with fresh source receipts.

### 3.2 Source authenticity

Each hop binds source receipts produced by that stage's actual engine, at the work order's bound commit SHA (engine-self-bound receipts, e.g. Medusa's, are bound by hash from the link, which itself carries the target commit). A hop may not bind a receipt whose repository or criterion does not match the work order, nor a receipt copied from a different run than the one the workflow invoked or ingested. Presence of a receipt file is never sufficient — the hash must resolve and validate at mint time.

### 3.3 Scrutiny halt (hard)

If Medusa classifies **any** premise claim CONTRADICTED or UNVERIFIABLE, the workflow transitions to `HALTED_AT_SCRUTINY`: the scrutiny hop's link is minted as the terminal link with status BLOCKED, carrying the failing claim, its classification, and the reason verbatim. **No downstream hop may be minted while halted** — including when downstream source receipts already exist (they are recorded as unlinked downstream sources, never as hops). The halt names its unblock condition (e.g. a new Medusa reproducer kind, a corrected source record, a re-read after a rate limit clears). Unblocking re-runs scrutiny and re-mints from the scrutiny hop; it never edits the halted chain in place.

*Demonstrated:* the stage-7 demo chain halted here — the Sarissa-score premise was UNVERIFIABLE because Medusa has no reproducer kind for assessment records (`GOVERNED-CHAIN-REPORT.md`).

### 3.4 BLOCKED proposals park

An Aegis proposal of class BLOCKED transitions the work order to `PARKED_BLOCKED` with the proposal's reason carried in the hop link (e.g. sequenced behind a founder/ops action, or target unreachable). Parked is not failed and not queued: the work order leaves the active queue, keeps its full chain, and re-enters at `REMEDIATION_PROPOSED` only when the named blocking condition is receipted as resolved. BLOCKED proposals are batched for the founder as one list, never dripped as individual asks.

### 3.5 Prioritization and the founder gate

The priority hop binds the Chief receipt as produced — queue position, score arithmetic, and the named founder gate travel in the receipt. The workflow does not re-rank, does not drop gated items, and does not treat "lane-executable" (no founder gate) as authorization: it means only that no *additional* founder gate stands between prioritization and the stage-8 gate.

### 3.6 Supersession

A re-assessment at a new target head opens a NEW chain; the old chain transitions to `SUPERSEDED` with the contract's `supersededBy` mechanism naming the new chain's genesis link. Superseded chains are immutable and remain verifiable. Rank movement or a disappeared finding is recorded through supersession, never by overwriting.

### 3.7 No silent anything

Every refusal, halt, park, and supersession is a receipt or a workflow event bound to the chain. A work order that vanishes from a queue without a terminal receipt is a workflow defect, and a periodic witness (a re-verification pass over all open chains, in the spirit of the sibling engines' guards) must be able to detect it.

## 4. Receipt-chain requirements

1. **Shape.** Every link and source receipt is an EvidenceReceipt in the FCR evidence-contract shape (the shared contract staged at `packages/evidence-contract`), validated at issuance and again at every transition. One canonical hash: `sha256("evidence-receipt/v1:" + JSON.stringify(content fields in lexicographic order, evidenceHash excluded))`.
2. **Hash-linking.** Link *n*'s evidence binds (a) its hop's stage and engine, (b) the evidenceHash of every source receipt it consumes, and (c) the previous link's evidenceHash — `GENESIS` for link 1. Verification must resolve (c) against the actual previous receipt object, not against a stored string: the demo's tamper test A (a re-minted link with a foreign previousLink and a *valid own hash*) must fail verification. Checking receipt hashes alone is explicitly insufficient.
3. **Non-authorizing, structurally.** `authorizationGranted: false` on every link, source, and workflow artifact, enforced by the contract module so a granting receipt is unrepresentable — not by reviewer vigilance. **No stage 2–7 artifact, chain, verification result, or workflow state can satisfy the stage-8 FCR authorization gate.** A complete, valid, fully CONFIRMED chain arrives at the gate as *evidence for* a decision; the gate's decision is a separate FCR act with its own receipts.
4. **Whole-chain verification at the gate.** Presentation at `AT_AUTHORIZATION_GATE` requires a fresh end-to-end verification (every link valid, every hash-link resolves, order intact, no links past a halt) run at presentation time — a verification result from mint time does not carry forward.
5. **Determinism of fixtures, honesty of clocks.** Test/demo chains may use fixed timestamps for byte-determinism (sibling-lane convention); production links are timestamped at mint time. Either way, a receipt's `observedAt` never claims an observation the stage did not make.
6. **Status discipline.** Link statuses come only from the contract set (VERIFIED / INFERRED / UNKNOWN / BLOCKED / SUPERSEDED). A link never upgrades its source's status: an INFERRED source (e.g. an audit-only assessment, a plan-only proposal) yields at most an INFERRED-strength claim about that hop, recorded as such.

## 5. What the stage-7 demonstration proved — and did not

Proved (on one work order, JussPay × recovery): links mint from real stage receipts in order; hash-links resolve and the chain verifies under two independent implementations of the contract validator; a re-minted foreign-link forgery is caught by link resolution; a stored-receipt mutation is caught by the contract hash; the scrutiny halt fires, receipts itself, and blocks downstream minting even though downstream receipts exist.

Not proved / not built: queue behavior over many work orders, concurrent chains, supersession in practice, gate presentation to a real FCR surface, any PromptOS-side code, any persistence, any operator UI. The demonstration was a hand-run of these rules in a lane workspace; the workflow below is the implementation this spec asks a founder decision to authorize.

## 6. Founder decisions PromptOS's native implementation still needs

None of these is decided by this spec, by the demonstration, or by any stage 2–7 artifact:

1. **Structural home.** Where the workflow lives: a PromptOS-native module, a service in the FCR governance hub (where the evidence contract is staged), or a standalone lane service PromptOS calls. This decides repo, ownership, and which PR discipline the code lands under.
2. **Runtime and persistence.** Execution model (the sibling engines are zero-dependency Node CLIs with file artifacts; a native workflow may need a queue store, scheduled witnesses, and concurrent-chain safety those CLIs deliberately lack) and where chains are stored so gate presentation can re-verify them years later.
3. **Queue operation.** Who operates the prioritized queue day to day: which lanes may mint links, who runs the periodic chain witness, who batches PARKED_BLOCKED and founder-gated items for the founder, and what cadence.
4. **Engine invocation vs ingestion.** Whether the workflow invokes each stage engine itself (fresh runs per work order) or ingests lane-produced artifacts (the demo ingested stage 3/5/6 artifacts and invoked stages 2/4). Invocation is fresher; ingestion matches how lanes actually run today. The Medusa unblock (a reproducer kind for Sarissa assessment records) lands in Medusa either way, but the workflow's freshness guarantees differ.
5. **Binding convention.** One commit-binding rule for engine receipts: target-commit binding (Sarissa/Aegis/Chief pattern) vs engine-commit binding (Medusa's current pattern, bridged by the link). The chain is unambiguous under either, but a native implementation should pick one and hold engines to it.
6. **Gate interface.** The exact shape in which a verified chain is presented to the stage-8 FCR authorization gate, and how the gate's outcome (grant / denial / expiry) is receipted back and linked — without any PromptOS artifact ever recording itself as the grant.

## 7. Non-claims

- PromptOS does **not** implement this workflow today; this document is the specification for a future, separately authorized build.
- The stage-7 demonstration chain is **halted**, not complete: hops 4–5 were never minted, and its `chain.json` says so.
- Nothing in this workflow, its receipts, or its verification results authorizes a remediation, a merge, a deploy, or any production change. Production stays HOLD independently of any chain state, including a hypothetical fully-CONFIRMED chain at `AT_AUTHORIZATION_GATE`.
