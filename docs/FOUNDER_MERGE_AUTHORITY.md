# Founder Merge Authority

A fixed Ubuntu 22.04 image is required for the eleven jobs that invoke the pinned Git bootstrap. The runner choice does not substitute for an exact-candidate CI pass or founder release approval.

## Merge-queue candidate authority and evidence

The load-bearing `.github/workflows/ci.yml` must trigger on `merge_group` `checks_requested` and bind its exact candidate to `github.event.merge_group.head_sha`; a prior PR-head check cannot prove the queued combined candidate. Documentation Truth, Test Discovery, and Migration Lint must evaluate the merge-group event's `base_sha` with the existing full-SHA and ancestor safeguards, without treating a historical PR base or push-before SHA as a merge-group base. The native queue may proceed only when the provider-observed required check names and exact queued candidate have completed successfully, including Required Gate and Playwright; source changes and earlier green PR checks do not authorize integration. Preserve the independent founder-final approval boundary for in-app merges and the existing founder-selected native auto-merge distinction. A missing or red queue check means blocked, not silently approved.

## Simulator-staged edits are not merge approvals

The existing `POST /approvals/:missionId/patch` may write a bounded simulator-staged `repository-source` edit only after authenticated mission checks, current provider branch identity, pinned policy SHA, live source hashes and idempotent reservation. The GitHub provider must reject moved heads before its non-forced mission-branch commit. A staged artifact or successful sandbox branch patch is not a deterministic independent review, founder-final approval, exact-head merge authorization, Playwright production witness, or deployment authority.

Documentation Truth and the test-discovery ratchet must evaluate PR changes against the freshly resolved target branch, with exact-SHA fetch and candidate-ancestry validation. A stored PR-event base can predate inherited main changes and cannot replace that live observation. Push events retain their exact before-SHA range. Resolution, fetch, or ancestry failures block the associated proof; a corrected input or passing gate never supplies founder-final merge approval.

## Current founder decision

Juss grants Founder Control Room and its governed operators the merge capability/authority class, but **does not grant standing approval to execute any specific merge**.

Every repository merge requires a fresh, explicit founder approval bound to the exact repository, pull request number, current base SHA, and current head SHA. If that exact approval is absent, ambiguous, or stale, the acting AI or operator must ask and stop. `review`, `merge review`, `approved`, `cont`, `continue`, `implement`, successful CI, mergeability, or `merge_authority: true` do not by themselves authorize the merge unless the founder explicitly approves that exact candidate for merge. Any base/head movement expires the approval and requires a new one.

`merge_authority: true` therefore means the merge capability is available. It does **not** mean `merge_approved: true`, and it must never be treated as an execution token.

For Founder Control Room itself, the canonical human authority model is now **founder-final review**:

```text
deterministic independent review
-> exact provider PR/base/head + diff readback
-> authenticated founder final approval of that exact candidate
-> last-moment ref freshness check
-> merge
```

Founder final approval is a separate authority class. It must never be mislabeled as independent semantic review.

## Supplemental semantic-review broker integrity

A semantic review result may only be attributed to its uniquely configured executor identity and exact review subject. Mismatched or ambiguous executor configuration and outcomes attempting to supply broker-owned identity fields must block review without granting fallback or merge authority. A passing local broker regression is source evidence only; it is not a live external provider review, deterministic witness, or founder-final approval.

## Canonical merge-approval rule

For every governed repository:

```text
merge capability available
+ exact-head evidence sufficient
+ explicit founder approval for exact repo/PR/base/head
= merge may execute
```

If the last term is missing, the system asks. It does not infer approval from prior conversation, a review request, a previous candidate, another repository, successful checks, or a continuity marker. Approval is single-candidate and non-transferable.

## Merge conditions

A merge is appropriate only when:

- the repository, pull request, target branch, and exact head SHA are verified;
- fresh explicit founder approval is bound to that exact repository, PR number, current base SHA, and current head SHA;
- the intended scope is understood and no unrelated work is being smuggled into the change;
- code, configuration, docs, schemas, generated artifacts, and release-impacting changes have been reviewed;
- required checks have genuinely executed and passed, or a documented infrastructure failure has been classified and distinguished from code-test evidence;
- **Quality Gate jobs on pull requests must checkout and verify the exact `github.event.pull_request.head.sha`; GitHub's synthetic PR merge ref is merge-simulation evidence and cannot satisfy exact-head proof for the candidate;**
- FCR `Required Gate` includes the secret-free exact-head Cloudflare bridge authority contract, and that dependency must succeed whenever the required gate is used; live Cloudflare/GitHub provider state remains separate evidence;
- FCR `Required Gate` depends on the `python-tests` job, which also runs the runtime-kernel receipt checker tests; a passing checker run is receipt-consistency evidence only and grants no merge, founder, or provider authority;
- zero-step/no-log GitHub Actions failures are classified as `runner_startup_failure` or `workflow_no_jobs`, not as code regressions;
- a `workflow_step_failure` is not waved away as infrastructure when logs show a real failing command, assertion, build, type, lint, or Playwright step;
- Playwright has passed for any changed user-facing web/runtime path, or is explicitly inapplicable;
- Founder Control Room release-truth evidence has been checked when the change affects release, deployment, cross-repo coordination, or incident interpretation;
- Cloudflare build/deploy evidence has been checked when Cloudflare is part of the release path, while keeping Cloudflare truth separate from GitHub Actions truth;
- **Documentation truth** has been reconciled for truth-sensitive architecture, authority, provider, publishing, capability, workflow, or launch changes;
- no unresolved critical review thread remains;
- privacy, security, brand, IP, credential, sauce, and user-data boundaries remain intact;
- rollback or safe forward-fix is understood;
- the merge itself does not silently execute a separately gated action.

## Governed branch-creation authority

Repository branch creation is a separate reversible mutation class and does not inherit merge authority. In `src/http/routes/approvals.ts`, an authenticated founder execute request may reach `RepositoryProvider.createBranch(...)` only after a fresh `create_branch` proof is present, FCR issues an `AuthorityEnvelopeV1` for capability `github.repository.create_branch`, and the execution is durably reserved under the same idempotency key before provider mutation.

The authority issuance/expiry window begins at the server-observed execute request time injected by the HTTP edge, never at the proof receipt creation timestamp. Proof freshness remains a separate precondition, so a still-valid near-TTL proof cannot mint an authority envelope that is effectively expired at issuance while execution-time expiry remains fail-closed.

The envelope binds the exact mission intent, authenticated actor/approver, repository scope, proposal hash, branch arguments, mission-state fingerprint, consequence class, tool-call identity, issuance/expiry window, and idempotency key. Immediately before the provider write, FCR must re-read current mission state, re-derive the execution context, and pass the original envelope through `executeAuthorizedCreateBranch()`. Changed state, arguments, repository scope, tool call, expiry, idempotency, capability, or envelope integrity must fail closed before GitHub can be mutated. A pending or ambiguous execution must reconcile before retry rather than minting a replacement write from uncertainty.

This source/runtime membrane proves only that the branch-creation path is governed when that code executes. CI or unit green does not prove a live GitHub branch was created, and successful branch creation does not grant merge, deploy, publication, secret, database, billing, or destructive authority.

## Independent review + founder-final authority for Founder Control Room merges

The Founder Control Room in-app merge path keeps **deterministic independent review load-bearing**. For GitHub's native queue, the authenticated founder's own **Enable Auto-merge** selection is the human merge instruction; the FCR native GitHub source policy requires **zero additional approving reviews**. A queued Auto-merge is not a formal GitHub `APPROVED` review event and never becomes a separate in-app FCR founder-final token.

For `jussray/founder-control-room` the canonical path requires, at minimum:

- an exact open pull request whose repository, base ref/SHA, head ref/SHA, and author identity match the founder-approved mission;
- a canonical exact diff hash from the provider comparison;
- at least one deterministic independent review receipt with a passed provider-backed witness on the exact head;
- P0/P1 blocked findings and unresolved P2 findings to remain merge-blocking;
- exact-head machine evidence required by the mission;
- an authenticated founder-final receipt bound to the exact PR number, base SHA, head SHA, founder identity, and approval time;
- the founder-final receipt to remain fresh inside the merge proof window;
- the provider PR identity and diff to be re-read after approval;
- the mutable head to be re-read immediately before provider integration;
- the live base ref to be re-resolved immediately before provider integration and to equal the pinned reviewed base SHA, failing closed with `Base moved after verification` (HTTP 409) if `main` advanced after review; and
- the founder-final policy presented to the evaluator to match the server-owned deterministic founder-final policy.

The canonical founder-final policy is intentionally narrow:

```text
requiredSemanticReviews: 0
requireDeterministicReview: true
blockOnP2: true
trustedSemanticReviewerIds: []
founderFinalApprovalRequired: true
```

A caller cannot turn deterministic review off, weaken P2 handling, substitute model output for founder authority, redefine the policy, or reuse a founder approval against another PR/base/head. The deterministic review receipt itself remains proposal-only and non-authorizing. The authenticated founder-final receipt supplies the final human authority after the independent proof layer passes.

### Founder-controlled native Auto-merge policy (source; live provider separately observed)

The canonical **founder-only native source policy** requires zero additional GitHub approving reviews and does not require Code Owner or last-push approval from a second person. The founder's authenticated GitHub Auto-merge selection is the native merge instruction. GitHub's existing pull-request path, required checks, exact-head freshness, review-thread resolution, stale-evidence invalidation, CodeQL security scanning, force-push/deletion protection, and separate strict-freshness membrane remain load-bearing.

Deterministic independent review and the authenticated founder-final receipt **remain required for an AI-initiated FCR in-app merge**. They are separate from GitHub's native Auto-merge path and cannot be falsely inferred from the click. An automated reviewer, issue comment, PR description, or queued status never grants a new in-app authority envelope.

No external GitHub human reviewer is a prerequisite for the current founder-only native policy. The governance preflight may report availability of eligible collaborators as observational data, but it must not block the founder-only source phase for lack of an outside reviewer. A future move to require outside human approval would need a new explicit founder decision and current provider readback.

Repository source policy and live provider state remain separate truths. Merely changing this source declaration does not prove GitHub is enforcing the independent-review phase. Provider reconciliation may occur only through the trusted current-main governance path with an exact founder-bound main SHA, an auditable approval reference, canonical GitHub App authority, and authoritative post-write readback. Until that reconciliation succeeds, the observed live ruleset must be reported exactly as observed rather than relabeled to match source intent.

### Deterministic witness production and bootstrap truth

The deterministic-review producer must derive repository, pull request, base/head identity, author, complete diff identity, rule version, findings, verdict, and receipt hash from provider-observed state. A caller cannot supply a trusted reviewer identity, verdict, policy, check conclusion, witness name, or trusted App identity and have that become review authority.

A clear proposal-only receipt may be published as the exact derived `Independent Review / ...` GitHub Check Run only through the repository provider's narrow deterministic-review witness capability. For Founder Control Room production construction, that capability requires the repository-scoped installation credential minted from server-owned `GITHUB_APP_ID` plus `GITHUB_PRIVATE_KEY`; the bounded `GITHUB_TOKEN` local/development fallback must fail closed for deterministic witness publication. After publication, FCR must read the exact-head signal back from GitHub and require the provider-recorded Check Run App issuer to equal the trusted numeric `GITHUB_APP_ID` before treating the witness as current evidence.

Trusted witness ignition must execute from code that is already integrated and running as exact current FCR `main`; candidate-controlled pull-request workflows, candidate preview deployments, stale deployed releases, and PAT-only environments are not trusted witness issuers. The founder-runtime `POST /review/deterministic-witness/:pullRequestNumber` surface is the canonical ignition shape once that code is lawfully integrated, deployed, and re-observed as the exact merged release. It accepts only a positive pull-request number after the existing same-origin, rate-limit, authenticated-founder, and privileged-execution membranes; repository/provider identity remains server-owned; the running full `GIT_SHA` must equal provider-resolved GitHub `main` before witness production and again after publication/reconciliation; the producer returns the complete deterministic receipt; and retry uses reconcile-before-create so an already-existing exact trusted witness is reused rather than blindly duplicated. A default-branch workflow is only an equivalent ignition surface if it preserves those same invariants. The runtime route, any equivalent dispatch workflow, its runner, the deterministic producer/publisher, and the credential-bearing invocation boundary are deterministic-review trust roots and cannot certify their own bootstrap through the normal producer.

Receipt production, Check Run creation, readback, complete receipt handoff, and route success remain non-authorizing on their own. They never supply founder-final, merge, deploy, secret, provider-policy, database, billing, publication, or destructive-action authority. A candidate that changes the deterministic producer, independent-review gate, merge consumer, trusted witness publication boundary, or trusted ignition surface is a trust-root self-modification and must not certify itself through that same producer. Initial trust-root integration remains blocked until the separately explicit, exact-candidate, auditable constitutional authority path in issue #418 is invoked; ordinary `approved`, `cont`, machine green, mergeability, model review, or bypass capability do not invoke that exception.

### Legacy pinned semantic-review missions

Missions already approved under the earlier server-owned semantic-review policy may continue to validate that pinned policy for compatibility. In that historical mode, `FCR_TRUSTED_SEMANTIC_REVIEWER_IDS` remains the server-owned trusted semantic reviewer set and author self-review still cannot satisfy independent semantic review.

New canonical FCR founder-final approvals do **not** depend on `FCR_TRUSTED_SEMANTIC_REVIEWER_IDS`. Do not revive that environment variable as a requirement for the founder-final path.

### In-app FCR authority is not the live GitHub ruleset

The source/runtime FCR merge membrane and the **live GitHub repository ruleset are a separate provider gate**.

A correct in-app founder-final review engine does not prove that GitHub's web/API merge surface independently enforces the intended current phase, stale-review dismissal, thread resolution, strict status freshness, bypass actors, or bypass modes. Those provider protections require their own current GitHub readback.

Do not claim repository-wide GitHub governance is fixed merely because the FCR source gate is strong. Conversely, a GitHub merge that occurred outside the in-app FCR path does not prove the in-app deterministic-review + founder-final contract was satisfied.

### Chief candidate-proof producer boundary

For Chief pre-merge ProofMode authority, a required status-check name plus GitHub Actions integration `15368` is **not** sufficient evidence of the workflow file or event that produced the check. PR-controlled Chief Actions could otherwise manufacture the same context under the same GitHub Actions App.

Under the current founder decision, Chief ruleset `20818149` is the approved governance object **as-is**. FCR must therefore verify that the exact live topology remains unchanged: zero bypass actors, the approved source checks, `Cloudflare Production`, and `proofmode-access-admin` all remain present, while the reserved candidate runtime context remains unbound. External candidate-producer provenance and trusted runtime/browser proof are separate evidence gates; their absence blocks those claims but does not authorize FCR to rewrite the approved ruleset. Observation, a same-named check, deployment acceptance, or producer capability never grants GitHub ruleset mutation, merge, deploy, provider-policy, or self-certification authority.

## Documentation truth

A merge is a truth transition. Documentation that describes current architecture, authority, provider topology, publication policy, capability state, launch state, or blockers must not remain current by inertia after the underlying state changes.

For a truth-sensitive change:

```text
implementation / authority / provider truth changes
-> update README + applicable current-state docs in the same bounded PR
-> run Documentation Truth on the exact PR head
-> merge only with the normal repository gates satisfied
-> run Documentation Truth again on the merged main transition
-> re-observe provider/runtime truth before reusing present-tense claims
```

Default test discovery has a distinct proof boundary: an exclusion ledger only says a candidate test is absent from the default suite. It must be base-bound, cannot grow in a candidate PR, and must shrink when the excluded path is repaired or removed; it never proves universal CI non-execution.

Historical evidence stays useful. Mark older contradictory material `HISTORICAL`, `SUPERSEDED`, `REVALIDATION_REQUIRED`, or otherwise point it to the newer authority instead of deleting provenance or letting old present-tense guidance compete silently with current truth.

A docs-only truth-sync merge closes an earlier drift cycle. Its post-merge Documentation Truth receipt closes that transition and does not create an infinite requirement to rewrite the docs again merely because the merge commit SHA changed.

## Infrastructure outage rule

A GitHub Actions infrastructure outage can gate merge and release truth without proving a code regression.

When jobs have no executed steps or no logs, agents must not blame the diff. They must record the exact PR, head SHA, workflow, run, job evidence, classification, impact, Cloudflare/runtime evidence if available, and the next gate in Founder Control Room.

If remaining evidence is sufficient for a docs-only, policy-only, or otherwise low-risk focused change, a merge may still be appropriate only when every other applicable authority gate is satisfied, including fresh explicit founder approval for that exact candidate. If the change requires executed CI, deterministic review, Playwright, deployment proof, auth proof, migration proof, runtime proof, Documentation Truth proof, or explicit merge approval that is unavailable, leave the PR open and state the exact blocker.

## Canonical project routing

Only `jussray/Sekret-Bip` is the active Se’kret Bip working repository. Other Bip-named repositories are historical or investigate-only unless Founder Control Room explicitly names one for provenance capture.

## Separate gates remain separate

Merge authority and exact-candidate merge approval do not automatically authorize:

- production deployment or public release;
- database migration or destructive data writes;
- authentication, authorization, allowlist, RLS, credential, or secret changes;
- spending, billing, plan upgrades, paid infrastructure, or commercial commitments;
- DNS, domain, provider-ownership, or production-routing changes;
- account creation, deletion, distribution, publication, or external communication;
- deletion of branches, files, records, history, or user material.

Those actions still require their own exact approval unless a later founder directive explicitly grants standing authority for that category.

## GitHub native Auto-merge — founder-selected queue

When the founder explicitly selects **Enable auto-merge** on a specific pull request, that authenticated GitHub action is the founder's native merge instruction. GitHub may queue the PR for automatic integration after *all configured required* reviews, exact-head checks, tests, and branch protection or merge-queue conditions succeed. The founder should not have to perform a second manual merge click once every actual provider gate permits integration. Optional workflows are **not** implicitly required by GitHub: keep each load-bearing workflow/job wired to an authoritative required status check or required aggregate gate. Source declarations are not proof of live GitHub ruleset configuration.

The queue request is **not** proof that merge happened and does not mint the separate authenticated founder-final receipt required by the FCR in-app merge API. It grants no deployment or other mutation. A verified founder selection does not require a second manual founder approval for GitHub-native Auto-merge. PR Continuity may observe `auto_merge_intent: QUEUED` from provider readback, but its `merge_approved` and `authorizes_merge` fields remain false. A merge conflict, draft state, stale review, changed base/head, incomplete required check, or missing applicable approval must block integration; do not force-merge, auto-fabricate receipts, silently rebase, or downgrade rules. A new candidate requires fresh exact-head verification and approvals. GitHub's native Auto-merge machinery—not PR Continuity or an AI agent—performs any eventual merge.

## Operating rule

Do not merge merely because a PR exists, because a badge looks green, because `merge_authority` is true, or because the founder asked for review/implementation. **Before every merge, ask for and obtain explicit founder approval for the exact current repository, PR, base SHA, and head SHA unless that exact approval is already present and still current.**

Immediately before merge, re-read current `main`, the exact PR head, required checks, review state, founder-final receipt state, exact-candidate founder approval, and applicable provider state. If base or head moved after approval, stop and ask again. After merge, re-read the resulting `main`, Documentation Truth, and the next release/runtime gate. Old-head green and old approval remain historical evidence only.

## Load-bearing regression execution

A required test contributes to merge readiness only when the exact-head workflow that feeds the applicable gate actually executes it. A committed but uninvoked test is source evidence, not CI proof. For LinkedIn analytics continuity, `.github/workflows/ci.yml` must keep `scripts.test_linkedin_analytics_continuity` inside the load-bearing `python-tests` job, and `Required Gate` must continue to depend on that job. Missing LinkedIn activity rows must remain `UNKNOWN_NO_EVIDENCE` with null metrics, never synthetic zero impressions or engagements.

For public crawler and work-directory behavior, `.github/workflows/ci.yml` must keep `e2e/pages-api-recovery.spec.ts` and `e2e/public-work-directory.spec.ts` inside the load-bearing `Playwright e2e` job that feeds `Required Gate`; a green specialized Pages workflow alone cannot satisfy merge-required browser proof or authorize integration.

## Sauce Guard egress proof before merge

A contributor or agent changing public product communications must apply `.agents/skills/sauce-guard/SKILL.md` and preserve Current You's exact-copy publication approval, FCR revalidation, and provider readback. Proposed code changes cannot confer communication authority. For newly introduced logging calls, the existing PR/push CI lane must execute the fail-closed `scripts/verify-sauce-guard-egress.mjs` audit and contract suite; a failed, skipped, or stale-head log check is not permission to bypass, suppress, or merge. Scanner success is changed-line evidence only, not a complete privacy audit, proof of safe historical logs, or a substitute for founder-final merge approval.


## CI lockfile determinism — current exact-head source contract

Exact-head FCR governance must treat changes to `.github/workflows/ci.yml` as truth-sensitive: Type check, Lint, Unit Tests, and Playwright e2e must use `npm ci --no-audit --no-fund` against the checked-in npm lockfile; required tests and status contexts must remain load-bearing. Locked installs constrain dependency resolution; they cannot substitute for deterministic independent review, trusted witness, authenticated exact-PR/base/head Founder Final, provider readback, or actual production proof. The approved founder-only native source floor is zero additional human approving reviews, consistent with the observed live GitHub native review-count setting; deterministic verification and in-app founder authority remain distinct gates.

## Required CI owner after queue consolidation

For `main` pull requests, `.github/workflows/ci.yml` must still execute the guarded terminal, Juss Flow, production-authority and AI-skill contracts within its load-bearing `Test` job, alongside required exact-head checks before `Required Gate` can pass. `.github/workflows/quality-gate.yml` may run its extended duplicate tests on `staging` only; this must not waive CodeQL, the required test ledger, Playwright, exact-candidate founder-final approval, review, production deployment or live provider proof. Source-side queue consolidation alone grants no merge or release authority.

## Juss-authored skills export — evidence gate (review-only)

Changes under `skills/juss-authored/` must not silently replace `.agents/skills`, `.ai/skills`, `.claude/skills`, or FCR runtime routing. The repaired receipt validators establish structural and byte-integrity constraints only; a matching checksum does not prove provenance, runtime invocation, authenticated founder authority, or provider readback.

The existing `.github/workflows/ci.yml` must run exported receipt and inventory checks inside the load-bearing `Python tests` job, and `Required Gate` must require that job's success. Merge of the export still requires current Documentation Truth, all exact-head checks, independent review, and a new founder-final approval bound to the precise PR, base, and head; neither source publication nor passing tests grants deployment authorization.

Workflow YAML syntax belongs to the same exact-head source contract: `.github/workflows/ci.yml` must keep the `scripts/verify_workflow_yaml.py` step in the load-bearing `python-tests` job, which fails closed on any unparseable workflow file. A passing parse check is syntax evidence only; it cannot substitute for independent review, authenticated Founder Final, provider readback, or GitHub's own workflow acceptance.


## November 15, 2026 — Worker `[vars]`/secret collision gate

Production Deploy and canonical Worker Reconcile authority gates must keep `scripts/verify-worker-var-secret-collisions.mjs` after the name-only `wrangler secret list` readback and before any mutation job. A collision is a founder decision (remove the secret or the var), never something an agent resolves by deleting or rewriting provider secrets. Passing the gate is name-disjointness evidence only, not deploy, credential or runtime proof.

**Blocked documentation evidence:** a missing verifier report after a failed step is retained as a BLOCKED receipt, never as exact-head proof, a passed required check, or merge authorization. An existing verifier report remains untouched.

The CI synthetic scalability smoke uses 96 loopback requests at concurrency eight against a single mocked Express server, covering health, denied-origin and unauthorized MCP responses. It records completion, provisional timing budgets, recovery and outbound-call isolation in an artifact; this is not evidence of production capacity, live database performance or multi-instance behavior. Required Gate and exact-candidate review remain independent.


### Public Site bridge and protected founder authority (#1002)

The `Command Center` route is a separate server-to-server read-only capability, not delegated founder approval. Public signup and discovery must remain reachable, while owner/admin/privileged functions use separate identity and authorization gates. A passing test or matching bearer does not authorize a PR merge, production deployment, database migration or provider-policy change.
### Git client security is a pre-checkout gate

For covered FCR Ubuntu CI and Playwright jobs, the proposed Git security bootstrap must run before the first repository checkout. It builds upstream Git 2.56.1 from the official kernel.org tarball, verifies the pinned SHA-256, and checks the active executable version. A package refresh alone is not proof of the six November 2026 Git fixes; do not infer coverage for workflows or environments not explicitly inventoried. PR #1161 remains a candidate until its exact-head CI and browser proof are green.

### Exact-base preflight (#1006)

Before expensive CI, every implementation agent must verify the checked-out exact candidate SHA and that the current live target base is its ancestor. A stale base is BLOCKED_STALE_BASE: preserve the old head, reconcile without destructive writes, and obtain fresh exact-head proof. Do not rerun the unchanged stale candidate, weaken required checks, or reuse predecessor approvals or passing receipts. A base preflight pass is not merge, deployment, browser execution, or financial submission authority.
The Required Gate must fail when base preflight or any load-bearing downstream job is not successful. The later Documentation Truth live-base check still runs to catch base movement during CI.

## Codex repair pilot boundary

An exact-head Codex finding may reserve a proposal-only mission. Its patch and regression receipt remain advisory until independently reviewed. The pilot branch's full CI compares against live main; that run does not constitute Founder Final or authorize integration. The archive-proof job validates downloaded archive integrity without independently executing its regression. A prepared Council input is not a completed deliberation or approval. Legacy pre-merge required_deployments remain intentionally removed from the FCR-owned review ruleset; production deployment authority remains post-integration and separately gated.

The Codex default-branch dispatch is intake-only until independently verified candidate isolation exists. It must not check out or execute candidate code or invoke a model. The archive and regression contracts remain validation primitives, not live execution evidence. Both Codex founder endpoints enforce a shared process-local pre-authentication request budget.

Codex-source proposal missions are explicitly held at the generic Council log/run, proof gate, execute and patch routes. The source discriminator is read from the stored policy, not caller input or apparent approval flags. No generic route may promote them while a dedicated independently verified evidence and authority transition is absent. Existing non-Codex mission policy and required merge checks remain unchanged; source tests do not establish deployed enforcement.

The separate Codex synthetic isolation proof exercises Linux user, mount, PID and network namespaces, a synthetic chroot, read-only policy bind mount, capability removal, no-new-privileges, and parent/child fixture readback. It runs with read-only repository permissions and no model secrets. The candidate-owned diagnostic is not a trusted execution receipt; it cannot release the default-branch intake hold, execute a repair candidate, authorize Council, merge, or prove production isolation. Unsupported runner capability fails the diagnostic without an insecure fallback.


## Exact-head required-test execution truth

The load-bearing FCR `Test` job must prove that every Vitest test discovered by the approved configuration actually executed on the exact candidate SHA. The machine-readable Vitest report fails closed when it is missing, malformed, empty, reports failed/skipped/pending/todo assertions, contains a non-passing suite, or has inconsistent totals. Test discovery is not execution proof, and a conditional provider `skipped`, `neutral`, queued, running, or unknown check never becomes passing evidence.

The execution report is evidence only. It does not grant founder approval, merge, deploy, database, billing, publication, secret, or provider-mutation authority. Base/head movement expires the report for readiness claims and requires fresh exact-head execution.

Launch72 is an optional, read-only production preflight after native exact-head and approval-reference checks. It cannot authorize any merge, deployment, provider write or scheduled action. Keep enforcement disabled until active branch policy permits a verified exact-main result.

## Launch72 evidence cannot grant merge or release authority

A `launch72-evidence-v1` envelope is admissible only as non-authorizing review evidence. Signature validity proves that the trusted Launch72 signing key signed the exact canonical payload after repository, candidate SHA, kind, freshness, result, and `release_authorized:false` checks. The importer must continue to emit `providerEvidenceIndependentlyVerified:false` and `promotionAuthorized:false` even for a valid signature.

Do not substitute a Launch72 receipt for required GitHub status checks, effective branch/ruleset policy, independent review, provider deployment/runtime identity, or founder approval. Those evidence classes remain separate and must be observed on the intended exact candidate.

Repository-verification repair missions bind the authenticated, proof-gated sandbox creation action to their recorded source branch and exact source commit. A stale or substituted branch requires fresh verification rather than a speculative write. GitHub creates the sandbox from the immutable commit, and neither branch creation nor its receipt confers merge or deployment authority.

### Canon history test versus current authority

The required `Test` job executes `node --experimental-strip-types --test tests/canonKnowledge.node.test.mjs` against the exact candidate. Required Gate must retain the Test dependency and cannot use a historical or separately run reducer pass to replace the exact-head result. Canon receipts preserve last-known evidence only; current live provider evidence and founder-final authorization remain separate gates.


## External StoryEngine peer freshness at the merge sink

For FCR merges, `src/http/routes/approvals.ts` must read the exact candidate's `.github/workflows/playwright.yml` and accept only one valid nonzero `STORYENGINE_PEER_SHA` paired with canonical `refs/heads/main`. It must resolve the registered `jussray/StoryEngine` project through the configured provider and require the live full SHA to equal the candidate pin. Missing registration, provider errors, malformed/duplicate declarations, alternate refs, or peer movement fail closed before `provider.integrate(...)`. Because the peer lookup is remote, the route must re-read the reviewed FCR base and head after that lookup and refuse integration if either moved. Deterministic exact-head review and authenticated founder-final confirmation remain separate prerequisites. This source contract does not prove live provider policy, current peer runtime compatibility, or production deployment.

## Asset Continuity — candidate structural gate

For identity-bearing visuals, use `skills/asset-continuity/SKILL.md` and `docs/ASSET_CONTINUITY_GLOBAL_V1.md`. Record approved source authority, manifest, graphic continuity result, rollback and next gate. The exact-head Quality Gate Guarded Terminal and AI Skill Contracts job includes `npm run verify:asset-continuity` alongside existing checks. This verifies classification and manifest/contract structure, not artistic fidelity, rendered assets, deployment or merge readiness. Founder-approved source assets must not be replaced with generic substitutes; missing evidence remains blocked. Existing review and founder-final boundaries remain unchanged.

### Gate 0 exact-base provider authority

Gate 0 in `.github/workflows/ci.yml` is an additional exact-base evidence requirement for pull-request and merge-group Required Gate results. It requires the latest successful manual Cloudflare Worker Git Authority Audit against current `main`, a non-expired matching attempt artifact, and a valid provider-readback receipt. The final gate rechecks live-main identity; the receipt cannot replace native founder authorization, independently required checks, or production proof.

The verifier reports missing or superseded audits, GitHub read errors, expiry, wrong identities, and rejected provider evidence separately. Ordinary application checks still run independently; a required proof hold remains fail-closed. Dispatch the read-only audit once for the current main SHA, wait for its trusted artifact, and rerun only current candidate checks against that same base. A past merged PR's historical result stays bound to its original base and attempt; preserve it and record later main and deployment evidence separately.

## FCR ↔ Chief standalone-peer exact-source verification (PR #781)

FCR source policy requires `verify-pair-contract` alongside `Required Gate` and `Verify test-ledger contract`. Exact-head verification uses observed live FCR main and Chief main for pair-sensitive changes, preserves independent peer identities and receipts, and does not transfer authority or prove deployed runtime behavior. Provider ruleset enforcement and exact-candidate authorization require separate evidence.
The founder-only native approval count and independent deterministic review remain unchanged. Historical Chief PR #142/#151 evidence is not current authority. A no-op is valid only when the exact candidate versus live-main dependency surface is unchanged; head movement expires predecessor proof.

## Recurrence-guard verification boundary

The canonical CI workflow runs the exported lane-guard regressions. Empty, incomplete and duplicate-ID check censuses must fail closed; cancelled checks cannot establish conditional skip proof. The actual merge path still requires a fresh, complete exact-head provider census, applicable required checks, independent review and founder authority. A regression pass is not a merge authorization.
