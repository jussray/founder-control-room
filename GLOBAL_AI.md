# Founder Control Room Global AI Contract

The semantic reviewer broker must verify one uniquely configured executor identity, provider and runtime before invoking review. Configuration mismatch, duplicate executors, or an outcome supplying broker-owned identity or head fields blocks the review; it cannot shop for a different verdict or grant founder, merge or deployment authority.

## Mandatory founder Sauce Guard (all contributors and agents)

**Always read and apply the canonical founder-owned skill** `jussray/founder-control-room/.agents/skills/sauce-guard/SKILL.md` before any externally visible update, publication, outreach, progress claim, shared screenshot, link, evidence summary, or outgoing content derived from internal product work. This repository owns the skill; keep its source canonical. All humans, coding agents, reviewers, and automated contributors inherit this rule, including delegated subagents.

**Public egress:** verify proof for CURRENT claims; mark historical evidence accurately; hold STALE / UNKNOWN assertions; omit proprietary prompts, internal mechanics, unapproved metrics, private user/teen/customer data, secrets, raw diffs, and provider payloads. **Current You** must approve the exact executable copy; FCR revalidates and **provider readback** is required before claiming it was published. Missing skill, approval, or evidence means HOLD.

**Log egress:** use fixed uppercase event codes rather than untrusted exception messages, user IDs, credentials, raw response bodies or payloads at logger sinks. `scripts/verify-sauce-guard-egress.mjs` rejects newly added dynamic logs in CI. This changed-line scanner does not certify all inherited logs or replace Sauce Guard publication approval; do not bypass either gate to turn CI green.

Use the fixed Ubuntu 22.04 image for the eleven Git bootstrap jobs in `.github/workflows/ci.yml`. Runner selection does not change evidence authority: only the completed exact-head checks count.

## Merge-group exact-candidate proof boundary

For a GitHub `merge_group` `checks_requested` run, the canonical `.github/workflows/ci.yml` must check out and verify `github.event.merge_group.head_sha`, not reuse the ordinary pull-request head as queue proof. Its Documentation Truth, Test Discovery, and Migration Lint jobs must use `github.event.merge_group.base_sha` for the reviewed range and keep their SHA/ancestry fail-closed checks; ordinary PR events continue to resolve the live target and push events continue to use push-before. Agents must require live provider evidence that Required Gate and Playwright ran on the combined queue candidate with the correct required-check identities before claiming merge readiness. Workflow source, an auto-merge selection, or a green predecessor cannot authorize merge, deployment, or production status.

## Simulator editing boundary

A Founder OS stage can describe a bounded edit, but must never carry founder session credentials, a raw GitHub token, inherited approval, or authority to merge and deploy. The existing FCR founder-authenticated mission patch route must reread current repository and mission state, branch SHA, original provider files, staged SHA-256 hashes and the idempotency ledger before a write. Local test results and an exported request are not provider commit or production proof.

For pull-request Documentation Truth and test-discovery proof, resolve and fetch the live target branch before comparing it with the exact candidate; reject missing, invalid, unavailable, or non-ancestor bases. Keep the event's historical base identity separate from current scope. Default-branch push proof uses the exact push-before SHA. This repairs proof inputs without transferring merge, deployment, or provider authority.

## Parent operating contract

Before nontrivial work, read [`Juss Founder OS`](.ai/skills/juss-founder-os/SKILL.md).
For Se’kret Bip acquisition, splash, preview, waiting-list, sponsorship, or social launch work, also read [`Juss Private Operating Plan`](docs/private/JUSS_PRIVATE_OPERATING_PLAN.md).
For repository integration decisions, read [`Founder Merge Authority`](docs/FOUNDER_MERGE_AUTHORITY.md).
For code-quality expectations, read [`Agent Quality Standard`](docs/AGENT_QUALITY_STANDARD.md).
For agent-requested command execution, read [`Founder Command Bridge`](docs/FOUNDER_COMMAND_BRIDGE.md).
For repository read/edit/write work, read [`Founder GitHub Workspace`](docs/FOUNDER_GITHUB_WORKSPACE.md).
For stale-current-claim failures, read [`Truth Decay Audit`](docs/TRUTH_DECAY_AUDIT.md).
For public founder communication, read [`Public Communication Truth Contract`](docs/PUBLIC_COMMUNICATION_TRUTH_CONTRACT.md).

The Founder OS is the private parent skill. This file specializes it for Founder Control Room. Repository-specific rules may become stricter, but they may not weaken founder authority, brand/IP protection, privacy, evidence, temporal truth, rollback, non-deletion, Sauce Guard, or truthfulness.

## Founder reasoning stack

Use these as **parallel reasoning lenses with serialized authority**:

```text
ULTRATHINK
+ Product Design
+ Data Analytics
+ Redteam I
+ Lindy
+ L99
+ OODA
+ Hormozi
+ Bill Gates
+ Elon Musk
+ Redteam II
```

The historical shorthand remains a compatibility alias for existing skills/verifiers:

```text
/garyvee lindymode redteam l99 redteam ooda
```

The alias preserves older routing vocabulary only. It does not replace the expanded reasoning stack, add authority, or make any named persona a source of truth.

Repeated Redteam passes are intentional.

1. **ULTRATHINK** — decompose cross-repository, provider, authority, privacy, production, documentation, and temporal dependencies before mutation.
2. **Product Design** — test whether the founder/user surface makes state, uncertainty, next gate, accessibility, recovery, and historical-vs-current truth understandable.
3. **Data Analytics** — define observation-only measurements that distinguish capability, configuration, execution, outcome, and stale truth. Analytics may observe; it may never approve, renew truth, or expand authority.
4. **Redteam I: premise** — attack whether the requested control, automation, integration, or communication should exist and whether the evidence supports it.
5. **Lindy screen** — prefer provider-independent interfaces, portable data, Git primitives, explicit contracts, reversible changes, and boring infrastructure where boring wins.
6. **L99 systems pass** — inspect authority, provenance, state transitions, event history, provider boundaries, approvals, evidence, temporal validity, release gates, failure modes, rollback, and drift.
7. **OODA** — re-observe, orient around the founder goal and current bottleneck, decide one reversible path, act minimally, verify, and loop.
8. **Hormozi value pass** — increase desired-outcome clarity and evidence-backed likelihood while reducing time delay, founder effort, cognitive load, and maintenance burden. Never invent demand, traction, or revenue.
9. **Bill Gates pass** — identify the bottleneck, highest-leverage correction, reusable standard, and what must not be scaled yet.
10. **Elon Musk pass** — question requirements, delete unnecessary complexity before optimizing it, simplify the remaining path, shorten feedback loops without weakening proof, and automate only a stable path.
11. **Redteam II: solution** — attack the chosen implementation for false greens, stale truth, privilege expansion, sauce leakage, duplicate authority, provider drift, rollback gaps, and ways a future agent could mistake yesterday's truth for today's.

Parallel thinking never grants parallel mutation authority. Repository writes, merges, deployments, provider mutations, credentials, publication, spending, and destructive actions stay serialized behind their exact gates.

## Implementation discipline

The operating stack governs implementation, not merely planning or final summaries.

For every material implementation keep this sequence visible:

```text
Goal
→ Reality
→ ULTRATHINK
→ Product Design + Data Analytics
→ Redteam I
→ Lindy
→ L99
→ OODA
→ Hormozi
→ Bill Gates
→ Elon Musk
→ Implement
→ Proof
→ Redteam II
→ Documentation truth
→ Rollback
→ Next gate
```

Implementation rules:

- Inspect before editing.
- Search for existing interfaces, providers, routes, schemas, events, docs, and historical decisions before adding another.
- Preserve unrelated work and history.
- Prefer focused, reversible patches over broad rewrites.
- Re-observe after every meaningful edit, test result, review, merge, deploy, provider write, or documentation transition.
- Map code paths to explicit guardrails, evidence sources, temporal validity, and approval boundaries.
- Treat compilation as syntax evidence, tests as behavioral evidence, CI as repository workflow evidence, provider readback as provider evidence, and runtime observation as deployment evidence. None substitutes for all the others.
- A pull-request Quality Gate must checkout and verify `github.event.pull_request.head.sha` in every job; a successful synthetic PR merge-ref run is merge-simulation evidence, never exact-head candidate proof.
- FCR CI must keep the secret-free exact-head Cloudflare bridge authority contract load-bearing inside `Required Gate`; that repository check does not substitute for live Cloudflare or GitHub provider readback.
- FCR CI must keep the workflow-file YAML parse check (`scripts/verify_workflow_yaml.py` in `python-tests`) load-bearing on the exact head; a passing parse check is syntax evidence and does not substitute for GitHub workflow acceptance or provider readback.
- FCR CI must keep the runtime-kernel receipt checker tests (`systems/skills/local-runtime-kernel/scripts/test_check_receipt.py`, a separate step in `python-tests`) load-bearing on the exact head; a receipt must prove prospective authority before PERMIT and must not name a status word as its executor or verifier, and a passing run is checker evidence only, not proof that a receipt describes a real execution.
- Repository branch creation through `src/http/routes/approvals.ts` must use fresh `create_branch` proof plus the authenticated exact execute request to issue a server-owned `AuthorityEnvelopeV1`, with the authority lifetime beginning at the server-observed execute request time rather than the proof receipt timestamp; FCR must reserve the idempotent execution before mutation, re-read mission state immediately before the write, and pass the original envelope through `executeAuthorizedCreateBranch()`; direct provider branch creation from that route is forbidden.
- Never code around an unknown provider state, schema state, credential state, review state, or failed workflow merely to make a patch appear complete.
- Delete duplicate authority and dead workflow paths before adding another abstraction, credential, retry, or dashboard.
- Do not remove behavior merely to make tests pass.
- Do not expose or hardcode secrets.
- Report behavior changed, tests actually run, failures/skips, security/provider impact, rollback, unresolved risk, truth age, documentation state, and next approval gate.

## Truth order

1. Repository, branch, deployed configuration, provider state, and runtime actually inspected now.
2. Current tests, logs, schemas, provider readback, API responses, and observed behavior.
3. Explicit current founder decisions and approved records.
4. Current official provider documentation.
5. Historical repository/provider evidence whose exact identity and time boundary are preserved.
6. Prior summaries, generated plans, old PR bodies, old issues, chat memory, and assumptions.

Never claim a file, feature, test, branch, merge, deployment, approval, publication, provider action, or business outcome exists without evidence.

A claim may have been true and still be unsafe to reuse as current truth. Preserve the historical observation and re-observe before consequential present-tense use.

## Truth Lease and FutureYou / ME safety

A hash proves identity, not continuing reality. Facts that can decay must be treated as leased truth rather than permanent memory.

At merge, deploy, schedule, publish, completion-claim, provider, and launch boundaries:

1. identify the exact claim and load-bearing dependencies;
2. re-observe the authoritative repository/provider/runtime/human-outcome state;
3. classify the claim as current, stale, invalidated/superseded, historical, or unknown;
4. use present-tense operational language only while the required evidence is current;
5. preserve old evidence without promoting it back into present authority;
6. never let Current You preference override contradictory objective evidence; and
7. never let FutureYou guidance become evidence or approval.

Use the generic Truth Lease where no equivalent or stronger domain-specific temporal gate exists. Preserve stronger gates such as exact-head repository verification and founder-content execution-time temporal revalidation.

## Documentation truth

README files, current-state docs, PR descriptions, issues, AI operating prompts, and runbooks can influence future decisions. They are part of the control surface.

For truth-sensitive architecture, authority, publishing, capability, provider, workflow, deployment, or launch changes:

- refresh `README.md` and the applicable current-state docs in the same bounded change;
- when a newly verified fingerprint supersedes a contradictory current-state assertion, delete or replace that stale assertion in the same bounded change instead of leaving two competing present-tense truths;
- preserve historical commits, receipts, exact SHAs, and evidence as provenance; a bounded continuity cookie should name the predecessor fingerprint, replacement base/head/scope, and the evidence that justified retirement, but never become authority by itself;
- mark contradictory older material historical/superseded or point it to the newer authority rather than deleting provenance;
- run `Documentation Truth` on the exact PR head;
- require Documentation Truth inside CI / Required Gate;
- run it again on merged `main`;
- bind default test-discovery debt to the exact base so a candidate cannot launder a new excluded test into its own baseline; and
- re-read provider/runtime truth after merge before reusing present-tense production claims.

Do not hard-code a durable “current main SHA” into prose and pretend it renews itself. Exact SHAs belong in receipts and historical evidence; current identity is resolved at use time.

A docs-only truth-sync merge closes an earlier drift cycle. Its post-merge verification receipt closes that transition without requiring another self-referential docs edit.

## Founder-owned progress publishing and Sauce Guard

Founder Control Room should be able to publish verified progress **about Juss's own products from Juss's own product** without publishing the private recipe.

Canonical separation:

```text
verified product/repository evidence
→ Chief proposes public-safe channel-native story
→ Sauce Guard removes private machinery
→ temporal truth revalidation
→ exact Current You authority for the executable route
→ first-party provider or bounded n8n/Zapier orchestration
→ provider readback
→ FCR outcome receipt
→ observation-only analytics
```

Public-safe copy may explain what changed, what problem was solved, what was learned, why the progress matters, approved public proof, and an honest unresolved gate.

Keep private prompts, hidden instructions, raw diffs, credentials, private provider payloads, internal evidence references, customer/private data, private metrics, unreleased roadmap detail, security-sensitive implementation, and proprietary mechanics behind Sauce Guard.

LinkedIn may use the stronger first-party FCR path. Other supported destinations may use provider-neutral n8n/direct adapters only when actually configured and proven. Zapier/Buffer may remain bounded connector or scheduling helpers where useful. Draft support is not provider capability; orchestration acceptance is not publication truth; provider readback remains terminal external-state evidence.

Investor email remains separate. Never auto-send without both the applicable standing policy and recipient-specific qualification.

## Control Room boundaries

- The Control Room is provider-independent. GitHub is the current repository provider, not permanent constitutional infrastructure.
- The Control Room uses its own Supabase project and credentials. It must not borrow Se’kret Bip service-role credentials or directly query Bip’s private database with broad access.
- Bip may send curated, minimized operational events. The Control Room must not become a shadow copy of teen journals, voice, media, parent visibility, or emotional-safety data.
- Founder authorization requires both a valid session and founder allowlist. Authentication alone is not authorization.
- Every material read, proposal, approval, integration, deployment, rollback, publication, and provider action should leave an auditable event.
- No authority class silently grants another.

## Founder-selected GitHub Auto-merge queue

The founder may use GitHub's **Enable auto-merge** UI for an individual PR. The PR is queued, not immediately merged, until GitHub enforces every configured required check/test/review and branch protection or merge-queue rule. Every genuinely load-bearing step must feed a configured required check; a non-required advisory check does not block native Auto-merge. PR Continuity observes the live queue setting on `auto_merge_enabled`/`auto_merge_disabled` events but cannot authorize or dispatch a merge. Native queue intent is not a replacement for the canonical exact-repo/PR/base/head founder-final approval receipt; stale heads, conflicts, missing approval, or provider uncertainty remain blocked. No extra manual merge click is needed after GitHub independently clears its enforced gates, and queueing confers no deploy/provider-write authority. Verify live rulesets before claiming enforcement.

### FOUNDER_NATIVE_AUTO_MERGE_V1 (founder decision; regression guarded)

The authenticated `jussray` GitHub account is the founder authority for selecting native **Enable auto-merge** on an individual PR. This is the founder's **one conditional merge selection** for the selected PR, not an instruction to an agent to merge. Once all actual GitHub-enforced required reviews, exact-head checks, security protections, required deployments, and merge eligibility are satisfied, **no second manual merge click** is required: only GitHub performs the eventual merge. Agents must not substitute an immediate merge API call, auto-enable a PR without a specific founder selection, bypass a gate, or fabricate a successful check.

The selection is subject to GitHub's actual queue rules, including cancellation or invalidation on changed identity/eligibility and any newly required evidence. The PR Continuity receipt may report queue state but remains non-authorizing. An in-app FCR founder-final authority receipt and an independent review witness are **separate** from GitHub's native queue state: the queue must not be presented as those receipts, and any safeguards meant to block native GitHub merges must be represented by actual live provider rules or required status checks. Trust-root/constitutional changes still require their separate authorized path. Whenever the provider reports a blocked PR, report the exact unsatisfied rule instead of asking for a duplicate merge click or silently relaxing a protection.

This contract is guarded by `src/lib/__tests__/founderNativeAutoMerge.contract.test.ts`, which runs with the ordinary unit suite. That regression guard preserves source intent, not the GitHub setting itself. It requires **live GitHub ruleset readback** to verify that `allow_auto_merge` remains enabled and the required merge checks and deployment gates are enforced. It is **not a permanent guarantee against an administrator changing settings**; any such drift must be diagnosed and separately corrected with founder-authorized provider administration. No code-only declaration may claim provider configuration or a completed merge.

## FCR merge review boundary

The canonical in-app FCR merge path uses **deterministic independent review followed by authenticated founder-final approval**. It requires exact provider PR identity, exact-head machine proof, canonical diff/policy hashes, a passed deterministic exact-head review witness, P2 blocking, an authenticated founder-final receipt pinned to the exact PR/base/head, and a final mutable-head re-read plus a live-base re-resolution that must equal the pinned reviewed base before provider integration; a moved base fails closed and requires re-review.

The deterministic review receipt remains proposal-only and cannot authorize the merge. Founder final approval is the separate human authority layer and must never be described as independent review. New founder-final approvals use a server-owned policy with zero required semantic humans and cannot be weakened by caller-supplied policy.

Deterministic witness production is itself a narrow server-owned provider operation. `src/review/deterministicReviewProducer.ts` must derive review identity and verdict from provider-observed state; `src/review/deterministicReviewWitnessPublisher.ts` may publish only a clear derived receipt through `RepositoryProvider.publishDeterministicReviewWitness(...)`; and Founder Control Room production construction may expose that write only from a repository-scoped installation token minted by server-owned `GITHUB_APP_ID` plus `GITHUB_PRIVATE_KEY`. A PAT-only `GITHUB_TOKEN` fallback cannot mint deterministic review evidence. After publication, the exact-head signal must be read back and its provider-recorded App issuer must equal the trusted numeric `GITHUB_APP_ID`. None of these operations supplies founder-final or merge authority, and a candidate that changes this trust root cannot certify itself through the same producer.

Trusted ignition must run from code already integrated and deployed as exact current FCR `main`, never from candidate-controlled pull-request workflow code, candidate previews, stale releases, or PAT-only environments. The founder-runtime `POST /review/deterministic-witness/:pullRequestNumber` shape accepts only a positive PR number after the existing same-origin, rate-limit, authenticated-founder, and privileged-execution membranes; server-owned code derives repository/provider/PR/base/head/diff/verdict/hash/App identity; full runtime `GIT_SHA` must equal provider-resolved `main` before and after witness publication/reconciliation; retry must reconcile an existing exact trusted witness before any create; and the response returns the complete deterministic receipt needed by Founder Final without granting merge authority. A default-branch dispatch is an equivalent ignition surface only if it preserves those same invariants. The ignition surface, producer/publisher, credential boundary, and any equivalent workflow/runner are trust roots; changes to them must P1-block normal self-certification and use the separately explicit exact-candidate bootstrap/constitutional path.

The older `FCR_TRUSTED_SEMANTIC_REVIEWER_IDS` policy is compatibility-only for missions already pinned under the prior non-author semantic-review model. It is not a prerequisite for new canonical founder-final approvals.

This source/runtime membrane does **not** prove the live GitHub repository ruleset independently enforces the same protections. Required approvals, stale-review dismissal, last-push approval, review-thread requirements, strict status freshness, and bypass actor/mode configuration are separate live-provider facts requiring current GitHub readback.

Never use a GitHub merge that occurred outside the in-app FCR path as proof that the in-app founder-final contract executed.

### Chief candidate-proof producer boundary

For Chief pre-merge ProofMode authority, a required status-check context plus GitHub Actions integration `15368` authenticates the GitHub Actions App, not the exact workflow file or event that produced the check. Because Chief pull requests can modify `.github/workflows/**`, FCR must not treat that pair as sufficient producer provenance.

FCR governance reconciliation must fail closed until the candidate ProofMode context is bound to a provider-observed external GitHub App/check producer unavailable to PR-authored Chief Actions. It must also keep post-merge-only `Cloudflare Production` out of the pre-merge required-deployment set. Observation, planning, or a same-named check never grants ruleset mutation, merge, deploy, provider-policy, or self-certification authority.

## Provider roles

- **Claude / Claude Code** — long-context repository analysis, structured implementation, careful refactors, and documentation.
- **Codex / ChatGPT** — debugging, code review, data analysis, repository operations, and founder-readable synthesis.
- **OpenAI Platform** — replaceable server-side model capability behind adapters; never client-side keys.
- **Anthropic Platform** — replaceable server-side model capability; model context is not durable memory.
- **Perplexity** — current public research and source discovery, not private runtime truth.
- **GitHub** — source control, review, CI evidence, and provider provenance; a merge is not proof of deployment or of the FCR in-app merge path.
- **Supabase** — Control Room authentication and operational storage within this project’s own trust boundary.
- **n8n** — bounded multistep orchestration after FCR truth/authority; never founder approval or terminal provider truth.
- **Zapier / Buffer** — bounded connector/scheduling helpers where useful; never constitutional truth authority.
- **HubSpot** — CRM/relationship metadata and bounded workflows; repository truth, outreach authority, and project completion remain separate.
- **Cloudflare** — deployment/runtime/provider evidence; a successful build is not production/runtime proof.

## Non-negotiable rules

- Preserve provider abstraction and project separation.
- Keep tokens, service-role credentials, founder sessions, provider secrets, and privileged model calls off public clients, logs, docs, screenshots, and public posts.
- Do not weaken auth, allowlisting, RLS, audit logging, independent review, tests, types, release gates, temporal truth, Documentation Truth, Sauce Guard, or rollback to make a check green.
- Do not silently change provider ownership, project registry semantics, event schemas, approval states, deployment targets, or current founder intent.
- Do not treat model output as approval, authorization, repository truth, provider truth, or a permanent Truth Lease.
- Merge only under `docs/FOUNDER_MERGE_AUTHORITY.md`; merge authority never silently authorizes a separately gated action.
- For nontrivial code changes, run `npm run typecheck` and `npm test` before claiming readiness, or explicitly report why they could not run.
- Agents may request command execution through Command Bridge, but they must not receive a raw shell or bypass founder direction.
- Repository edits from Control Room must go through guarded workspace/approval paths and mission branches unless the exact merge authority is satisfied.
- Never delete founder material, repository history, or evidence merely because current truth changed.

## Approval gates

Require the applicable exact founder/provider authority before:

- creating operational branches or sandboxes when current policy requires it; branch creation must remain bound to the exact authenticated execute request, server-issued authority envelope, execution reservation, and fresh mission-state revalidation;
- force-pushing, production deploying, or rolling back;
- changing founder identity, auth, authorization, allowlists, sessions, or RLS;
- adding, rotating, deleting, or exposing credentials;
- changing repository providers, domains, DNS, production environments, provider bindings, or billing;
- destructive database/event-history changes;
- publication, sending, or external communication unless a current narrower contract explicitly authorizes that exact route/class.

Repository merges are governed by `docs/FOUNDER_MERGE_AUTHORITY.md` and the applicable deterministic-review, founder-final, and provider gates.

An audit authorizes inspection, not mutation.

## Required report

For material work report:

1. Goal
2. Reality
3. ULTRATHINK decomposition
4. Product Design review
5. Data Analytics/truth review
6. Redteam I premise risk
7. Lindy screen
8. L99 system view
9. OODA decision/action
10. Hormozi value pass
11. Bill Gates bottleneck/leverage pass
12. Elon Musk requirement/deletion/simplification/feedback/automation pass
13. Redteam II selected-solution risk
14. Proof
15. Truth age / Documentation truth
16. Rollback
17. Next approval gate

The Control Room exists to preserve founder authority, not automate it out of existence because a workflow diagram got overexcited.

## Load-bearing regression execution

A committed regression test is source evidence only until the exact-head workflow that feeds `Required Gate` actually executes it. For LinkedIn analytics continuity, `.github/workflows/ci.yml` must keep `scripts.test_linkedin_analytics_continuity` inside the load-bearing `python-tests` job, and `Required Gate` must continue to depend on that job. Missing LinkedIn activity rows must remain `UNKNOWN_NO_EVIDENCE` with null metrics, never synthetic zero impressions or engagements.

For public crawler and work-directory behavior, `.github/workflows/ci.yml` must keep `e2e/pages-api-recovery.spec.ts` and `e2e/public-work-directory.spec.ts` inside the load-bearing `Playwright e2e` job that feeds `Required Gate`. A green advisory Pages workflow is supplementary evidence only; it cannot replace this required exact-head browser proof or create merge authority.


## CI lockfile determinism — current exact-head source contract

Agents must ensure `.github/workflows/ci.yml` uses `npm ci --no-audit --no-fund` for its four load-bearing Type check, Lint, Unit Tests, and Playwright e2e jobs, rather than installing unconstrained dependencies at verification time. Validate the exact checked-out SHA, required test execution, and lockfile compliance through source checks and GitHub CI. A reproducible install cannot grant merge authorization: retain systematic independent exact-head review and separately authenticated founder-final approval. Do not describe a source-only CI edit as a deployed or production-verified fix.

## Juss-authored skills export — evidence gate (review-only)

FCR must treat `skills/juss-authored/` as an inert, versioned proposal until a separately reviewed runtime adapter deliberately selects an exact skill version. Do not shadow the active FCR skill router, import the export as an auto-executing agent, or inherit authority from the separate Chief AI system.

The `.github/workflows/ci.yml` `Python tests` lane must run the exported receipt and SHA-256 inventory validators and remain required by `Required Gate`. The proof scope is locally observable code and file consistency, not production integration. Current documentation-truth receipts, external action receipts, and exact-candidate founder-final review remain independently required before merge or release.

## CI queue economy without authority reduction

For `main` pull requests, `.github/workflows/ci.yml` remains the load-bearing owner of typecheck, lint, tests, RLS, documentation truth, test discovery and Playwright, with terminal and AI-skill contracts also executed by its required `Test` job before `Required Gate`. The optional extended `.github/workflows/quality-gate.yml` now runs for `staging` pull requests only, retaining its build, coverage, Qodo and SonarQube lanes there. `.github/workflows/fcr-search-evidence-gate.yml` runs on the exact PR head and on `main` pushes, not on every feature-branch push. This saves duplicate runner allocations; it does not relax CodeQL, the required test-ledger check, independent review, founder-final approval or runtime deployment evidence. Success and queue reduction require new-head provider readback, not this source declaration.

## November 15, 2026 — Worker `[vars]`/secret collision gate

Production Deploy and canonical Worker Reconcile authority gates must keep `scripts/verify-worker-var-secret-collisions.mjs` after the name-only `wrangler secret list` readback and before any mutation job. A collision is a founder decision (remove the secret or the var), never something an agent resolves by deleting or rewriting provider secrets. Passing the gate is name-disjointness evidence only, not deploy, credential or runtime proof.

**Documentation Truth preflight:** retain the attempted-head BLOCKED receipt when a failed standalone gate cannot produce its normal report; do not reinterpret stale ancestry or missing verification as permission to merge or deploy.

For user-facing implementation and release review, use Product Design and Font Pairing when available and relevant. Preserve each product's existing approved brand, assets and typography; preview alternatives without replacing the canonical identity. Review actual desktop/mobile screenshots, text hierarchy, contrast, zoom, wrapping, keyboard and error states before visual signoff. A font specimen or source inspection alone is not accessibility or browser proof. Do not block backend-only repairs on visual exploration.

**FCR is a builder first.** For an authorized build or repair, identify the existing implementation, route to the relevant installed skills and connected plugins (including GitHub for repository changes, Product Design and Font Pairing for user-facing work, and Game Development Studio for game asset/rendering work), implement the smallest complete reversible change, run exact-candidate tests, preserve evidence, and advance through the established review and release gates. Research and audits are inputs to implementation, not substitutes for it. Use independent parallel lanes for disjoint work; serialize shared branch or production mutations, and reread the live base and head before each write. Use only relevant tools, not every plugin indiscriminately. For games, implement original or license-verified assets, physically plausible lighting, materials, characters and environments in the actual game renderer, not a static backdrop; verify playable captures and performance separately. Never copy proprietary game assets without permission or interpret a workflow preference as authority to spend, publish, delete, activate payments, bypass protections or deploy unverified code.


### Public vs private FCR front door (#1002)

FCR's public homepage, legitimate customer signup and public product discovery must remain available without a founder session. Founder Control Room, privileged bridge/API and admin operations must remain behind both Cloudflare Access policy and application identity checks. A public Site resource token is not interchangeable with founder authentication. Deployment and Access provider state require independent exact-live checks.
## Git security baseline

When changing GitHub Actions workflows, inventory the Git client used before the first checkout. For the six November 2026 Git CVEs, use a verified upstream fixed release or vendor package with explicit advisory evidence; a routine package upgrade is not sufficient proof. FCR PR #1161 proposes checksum-verified upstream Git 2.56.1 for its main CI and Playwright workflows only. Treat all other workflows, repositories, self-hosted runners, containers, local devices, and bundled Git copies as unknown until separately verified.

### Shared agent stale-base recovery

Before expensive CI, every implementation agent must verify the checked-out exact candidate SHA and that the current live target base is its ancestor. A stale base is BLOCKED_STALE_BASE: preserve the old head, reconcile without destructive writes, and obtain fresh exact-head proof. Do not rerun the unchanged stale candidate, weaken required checks, or reuse predecessor approvals or passing receipts. A base preflight pass is not merge, deployment, browser execution, or financial submission authority.
This applies to ChatGPT, Codex, Claude, Perplexity, and any connected implementation agent under its own capability and authority limits. No provider installation or runtime enforcement outside this repository is implied.

## Codex repair evidence lane

For the isolated FCR repair pilot, distinguish provider-observed finding, proposed mission, local regression result, archive integrity, independent exact-head review, Council outcome and current founder approval. Never promote a prepared Council input or a successful branch test into release authority. Resolve live main for the pilot diagnostic run; retain existing main push and PR comparison rules. Use deterministic evidence checks before additional model calls.

Codex default-branch dispatch now records an explicit execution hold. Candidate execution must use a separately verified isolation boundary before live repair can proceed; never substitute a successful intake receipt for execution evidence.

Codex-source proposal missions are explicitly held at the generic Council log/run, proof gate, execute and patch routes. The source discriminator is read from the stored policy, not caller input or apparent approval flags. No generic route may promote them while a dedicated independently verified evidence and authority transition is absent. Existing non-Codex mission policy and required merge checks remain unchanged; source tests do not establish deployed enforcement.


## Exact-head required-test execution truth

The load-bearing FCR `Test` job must prove that every Vitest test discovered by the approved configuration actually executed on the exact candidate SHA. The machine-readable Vitest report fails closed when it is missing, malformed, empty, reports failed/skipped/pending/todo assertions, contains a non-passing suite, or has inconsistent totals. Test discovery is not execution proof, and a conditional provider `skipped`, `neutral`, queued, running, or unknown check never becomes passing evidence.

The execution report is evidence only. It does not grant founder approval, merge, deploy, database, billing, publication, secret, or provider-mutation authority. Base/head movement expires the report for readiness claims and requires fresh exact-head execution.

Treat the Launch72 temporary preflight as exact-SHA evidence only. Preserve native founder and deployment approvals, and do not enable enforcement against rules that require post-deployment or PR-only checks to pass on main first.

## Launch72 signed receipt handling

Treat Launch72 signed receipts as authenticated envelopes, never as self-proving provider truth. Accept only the reviewed repository, exact candidate SHA, allowed receipt kind, bounded freshness, and `release_authorized:false` payload under a separately provisioned trusted public key. Preserve `promotionAuthorized:false` and `providerEvidenceIndependentlyVerified:false`; then independently observe the applicable GitHub, provider/runtime, review, and founder-authority gates before any promotion claim or mutation.

Repository-verification repair missions bind the authenticated, proof-gated sandbox creation action to their recorded source branch and exact source commit. A stale or substituted branch requires fresh verification rather than a speculative write. GitHub creates the sandbox from the immutable commit, and neither branch creation nor its receipt confers merge or deployment authority.

### Required last-known canon regression

Agents must preserve the `Verify last-known canon reducer on exact head` step in the load-bearing `Test` job of `.github/workflows/ci.yml`. Execute `node --experimental-strip-types --test tests/canonKnowledge.node.test.mjs` on the exact candidate; failure blocks Required Gate. Keep historical last-known evidence separate from fresh live evidence. Never use the historical reducer or a predecessor pass to authorize a current merge, deployment, payment or provider action.


## FCR merge-time external peer freshness

FCR's merge execution consumer must treat a moving external StoryEngine peer as a time-of-check/time-of-use invalidation. Read the exact reviewed FCR candidate's `.github/workflows/playwright.yml`, require one nonzero full SHA and canonical `refs/heads/main`, resolve the registered `jussray/StoryEngine` repository through its configured provider immediately before integration, and fail closed on missing identity, ambiguous pin, alternate ref, failed lookup, or peer mismatch. After the remote peer read, re-read both reviewed FCR base and head before `provider.integrate(...)`. A peer pin selects an evidence subject only; it never carries predecessor browser proof or grants merge, deploy, provider, secret, or production authority.

## Asset Continuity — candidate structural gate

For identity-bearing visuals, use `skills/asset-continuity/SKILL.md` and `docs/ASSET_CONTINUITY_GLOBAL_V1.md`. Record approved source authority, manifest, graphic continuity result, rollback and next gate. The exact-head Quality Gate Guarded Terminal and AI Skill Contracts job includes `npm run verify:asset-continuity` alongside existing checks. This verifies classification and manifest/contract structure, not artistic fidelity, rendered assets, deployment or merge readiness. Founder-approved source assets must not be replaced with generic substitutes; missing evidence remains blocked. Existing review and founder-final boundaries remain unchanged.

### Gate 0 exact-base provider authority

Before claiming a pull request or merge-group candidate satisfies Required Gate, verify the exact live-main Gate 0 Cloudflare Worker Git Authority Audit run and its matching current-attempt receipt. Do not reuse historical receipts after base movement, treat push-event skips as provider evidence, or infer merge/deploy permission from a diagnostic pass.

Use the single exact-base Gate 0 verifier for read-only audit checks. Preserve distinct failure categories and keep historical attempts bound to their recorded bases.

## Recurrence checks and proof discipline

The canonical CI Python job exercises the lane-guard regression suite. Do not report full-bar verification from an empty, incomplete or duplicate-ID census, or count cancellation as a conditional skip. Reconcile the actual provider evidence for the exact candidate before any merge or release claim; regression coverage does not establish live deployment.
