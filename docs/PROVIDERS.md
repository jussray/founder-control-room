# Founder Control Room Provider Guide

## Juss & Co read-only ruleset and native review preflight

The registered Juss & Co ruleset observations are fingerprint-bound and advisory only. `src/providers/jusscoRulesetPreflight.ts` reports inactive enforcement, native approval-count drift, review-thread resolution, required systematic check bindings and bypass concerns without writing a ruleset. The native founder policy requires zero additional approving reviews; founder-selected GitHub auto-merge remains separate from the authenticated FCR in-app merge path. `scripts/audit-jussco-rulesets.mjs` requires an explicit PR number, exact current base/head, current queue state and qualifying timeline evidence; it refuses incomplete or moved candidate readback. No advisory supplies a provider mutation, merge, deployment or runtime receipt. Existing protections must not be weakened to resolve drift.

## GitHub provider: staged branch patches only through FCR

The Founder OS simulator cannot hold a GitHub credential or become an alternate repository writer. An explicitly classified `repository-source` edit emits an in-memory artifact and sanitized hash receipt; the established founder-authenticated mission patch route must independently validate live GitHub branch identity, policy-pinned expected head, original file and edited content hashes, safe paths, bounded size and idempotency. The GitHub provider must reject stale expected heads and preserve non-forced ref updates; a commit receipt does not authorize protected-main integration, human review, payment or production deployment.

The Control Room uses providers as replaceable capabilities. Product authority, approvals, event history, and recovery remain owned by the Control Room.

Provider-specific instructions may become stricter, but they do not replace the canonical product contract in `docs/FOUNDER_CONTROL_ROOM_AND_CHIEF_AI_MASTER_BUILD_SPEC.md` or the repository entry contract in `AGENTS.md`.

## Claude / Claude Code

Best for long-context repository analysis, provider-interface work, structured implementation, and documentation. Must read `CLAUDE.md` and `GLOBAL_AI.md`. For Founder Control Room + Chief AI master-build, full-app, architecture, production-readiness, or multi-surface work, also read the canonical master build spec plus `docs/CLAUDE_FOUNDER_CONTROL_ROOM_MASTER_BUILD_SPEC.md`. Product/UX work also follows the existing Product Design gate and parallel-build contract. It may not infer unseen dashboard state or deployment success.

## Codex / ChatGPT

Best for debugging, code review, tests, repository operations, data analysis, and founder-readable decisions. Must read `AGENTS.md`, `CHATGPT.md`, and `GLOBAL_AI.md`. For master-build work, the canonical master build spec remains the product/architecture source of truth. Tool proof is required for claimed writes.

## OpenAI Platform / Developers

OpenAI Platform is the server-side key and model layer behind replaceable adapters. OpenAI Developers, Agents SDK, and ChatGPT Apps are build surfaces that may create or adapt developer artifacts, but they do not become a second provider authority and model output is never approval or authorization.

Keep keys off clients, repositories, CRM records, logs, screenshots, and chat-visible documentation. Version model, prompt, tool schemas, safety behavior, and provenance. Creating or rotating a key remains a separate founder gate and must use a secure setup flow.

## Anthropic Platform

Server-side model capability behind replaceable adapters. Keep keys off clients. Conversation context is not durable Control Room memory. Validate outputs before writes or provider actions.

## Perplexity / Perplexity MCP

Best for current public research, source validation, adversarial verification, and implementation-ready evidence handoff. Must read `PERPLEXITY.md`. For Founder Control Room + Chief AI master-build, architecture, production-readiness, provider, research, or multi-surface work, also read the canonical master build spec plus `docs/PERPLEXITY_MCP_FOUNDER_CONTROL_ROOM_MASTER_BUILD_SPEC.md`.

Perplexity does not know private repository, Supabase, provider, or production state unless those sources were explicitly connected and inspected. Connected MCP capability may support bounded repository/provider actions only when the exact action is exposed and separately authorized. Before externally using factual claims, numbers, quotations, dates, or action guidance, apply `skills/fact-check-every-claim/SKILL.md`. Product Design research cannot substitute for inspected screenshots or exact-head browser evidence.

## GitHub

### Draft PR diagnosis is separate from review and merge authority

`src/providers/RepositoryProvider.ts` declares optional `observePullRequest(...)` for read-only PR identity and status, including drafts and closed PRs. `src/providers/GitHubProvider.ts` must return provider-observed base/head SHAs and draft/closed state through that method without populating its internal review context. The strict `getPullRequestReviewContext(...)` method continues to reject draft or closed PRs before any independent-review or merge authority can be evaluated.

`src/providers/providerFactory.ts` must delegate read-only observation to the repository-scoped provider and fail closed if that capability is not available; it cannot grant a broader installation scope or bypass the existing founder authentication. `src/http/routes/exactHeadCockpit.ts` must require the existing founder session, restrict project choices to its server-owned allowlist, re-read PR identity, report stale or missing evidence explicitly, and always return merge/deploy authority as false. A diagnostic observation, passing or skipped checks, or a local browser fixture cannot authorize a merge, production release, secret change, or provider mutation.


Current repository provider and evidence layer. Branches, commits, PRs, checks, merges, deployments, and runtime health are separate states. Preserve the `RepositoryProvider` boundary so GitHub can be replaced.

Repository supersession is governed by **obligations, not branch age or container similarity**. Provider compare plus PR readback supplies the inventory evidence for candidate work, but a matching file, cherry-picked commit, or stale branch is not closure proof. Before a superseded lane can be called safe to close, every provider-discovered unique commit/file and every required residue class must receive one explicit disposition, the replacement relation must be provider-read and acyclic, unresolved required residue/review findings must be zero, historical evidence must remain recoverable, and runtime-sensitive outcomes require proof bound to the current authoritative head. If a replacement chain later loses the obligation, the obligation becomes orphaned and must surface back into the active control plane.

The canonical `RepositoryProvider` deliberately exposes **no ambient branch-deletion capability**. This repository currently defines and verifies the supersession/retirement contract and deletion membrane; it does **not** claim that an automatic receipt-aware retirement reconciler is live. Branch deletion may be reintroduced only through a future reconciler that validates the full obligation receipt before provider mutation.

Production GitHub authentication should prefer short-lived installation credentials from an FCR-owned GitHub App configured at runtime with `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY`; `GITHUB_TOKEN` remains a bounded local/development fallback. The release-coverage witness uses the same App-aware, repository-scoped construction path. If either App variable is set without the other, construction fails closed instead of silently degrading to a fallback token. Install the App only on `jussray/founder-control-room` unless a broader repository scope is separately reviewed and proven.

In the GitHub Actions `production` environment, the credential source names are `APP_ID` and `APP_PRIVATE_KEY`. Trusted workflows map those legal Actions secret names to the stable runtime variables `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` before provider construction. The GitHub App Client ID is not used by this installation-token path. Do not confuse a configured Client ID, a secret label, or the presence of a secret with provider proof; exact App-issuer and installation-token readback remain required.

`src/providers/githubAppAuth.ts` may normalize only transport-equivalent forms of the same complete GitHub App private key: raw PEM (LF, CRLF, CR-only), escaped-newline PEM, optional BOM, JSON-quoted PEM, single-quoted PEM, base64/base64url-encoded PEM, Markdown-fenced PEM, one APP_PRIVATE_KEY assignment, or unambiguous JSON objects with exactly one candidate. Wrapper decoding also accepts cryptographically valid base64 DER, a headerless PEM body, or space-collapsed PEM when reconstruction produces the same RSA private key; malformed bytes and non-RSA values still fail closed. Decoding must preserve the same key identity, normalize CR-only lines before wrapper detection and again after decoding, and continue to require a private RSA key for RS256 with bounded secret-safe failures. Source and synthetic tests do not establish current production credential validity, App installation identity, token minting, or provider mutation authority.

### PromptOS workflow-registry writer

`src/providers/PromptOSRegistryWriter.ts` is a deliberately narrow consequential GitHub write surface for one registered action only: promoting an already-approved PromptOS workflow into `jussray/promptos` `main` by changing `workflows/registry.json`. It is not a general replacement for `RepositoryProvider.commitPatch()` and it does not create ambient repository-write authority.

The writer must receive the exact founder-approved PromptOS pre-head from the server-side execution membrane. Before preparing the write it reads live `main` and fails if the branch no longer equals that approved SHA. The new Git commit must use that exact approved SHA as its single parent, and the ref update must use `force:false`. This makes concurrent movement a provider-enforced non-fast-forward failure instead of silently rebasing the approved decision onto newer state.

Production credentials use the same repository-scoped GitHub App installation-token mechanism as other App-aware provider access; a bounded `GITHUB_TOKEN` fallback exists only for local/development compatibility. The writer is pinned to `jussray/promptos`, `main`, and `workflows/registry.json`; callers cannot supply a broader repository, branch, or path.

A provider error after the ref-update request is treated as ambiguous, never automatically retried. The writer reconciles by rereading `main`: only if provider state already equals the exact newly created commit may the result be classified `RECONCILED_AFTER_AMBIGUOUS_RESPONSE`; otherwise it fails as not applied. A final branch readback is mandatory. The surrounding founder-permission executor then independently reads the resulting registry content and exact branch head before it may emit `outcomeVerified:true`.

The source implementation proves that this bounded provider sink exists. It does **not** prove a live PromptOS promotion has occurred. A live claim requires an actual exact approved request, one-shot consumption, the provider mutation, and authoritative post-write readback. A consume/effect receipt remains evidence and never becomes reusable execution authority.

Deterministic independent-review witness publication is stricter than ordinary repository access. `src/providers/providerFactory.ts` may expose `publishDeterministicReviewWitness(...)` for Founder Control Room only when runtime `GITHUB_APP_ID` plus `GITHUB_PRIVATE_KEY` minted the repository-scoped installation token; a PAT-only or local `GITHUB_TOKEN` construction must fail closed for this capability. `src/providers/DeterministicReviewGitHubProvider.ts` may create only the exact success Check Run derived from the full review hash and exact reviewed head, and its normal runtime witness writer must remain pinned to `https://api.github.com`; a custom `GITHUB_API_BASE_URL` may exercise witness publication only through an explicitly injected test transport. `src/review/deterministicReviewWitnessPublisher.ts` must accept success only after provider readback reports the same exact-head check from the server-owned App id. The concrete witness writer, GitHub App credential minting, security-preserving provider inheritance, provider readback, provider factory/interface, deterministic producer/publisher, independent-review gate, and merge consumer form one trust chain; changes to that chain must not self-certify through the same deterministic producer. Receipt creation and Check Run publication remain proposal/evidence operations and never mint founder-final, merge, deployment, secret, provider-policy, database, billing, publication, or destructive-action authority.

For an **existing non-FCR named GitHub ruleset**, `src/providers/SecurityPreservingGitHubProvider.ts` fails closed instead of reconstructing and PUT-updating provider state from an earlier read until a separately reviewed concurrency-safe reconciliation contract exists. It may diagnose only locally provable requested-ref exclusions: exact normalized ref equality and the `~ALL` sentinel. It must not invent wildcard, character-class, or `~DEFAULT_BRANCH` semantics locally. A non-empty bypass replacement remains fail-closed. When the named non-FCR ruleset does not exist, the direct create-only provider path may create it from the requested configuration; Founder Control Room's constitutional ruleset remains delegated to the canonical provider path. This is source-side safety logic, not proof that any live provider ruleset currently has the intended topology.

For Chief governance specifically, `src/providers/trustedGithubGovernanceObserver.ts` and `src/providers/githubGovernanceReconciliation.ts` form a narrower read-only observation and reconciliation-planning boundary. Observation is pinned to `jussray/chief-ai-machine` and ruleset IDs `20818149` and `21261587`, uses FCR's repository-scoped GitHub App installation-token path rather than accepting a caller PAT/token, preserves required-check `integration_id` producer identity, requires complete bypass-actor and required-deployment readback, accepts provider-native bypass actors whose `actor_id` is null, and fingerprints the complete provider observation. The desired topology places `Verify candidate ProofMode runtime with Playwright` on no-bypass exact-head ruleset `20818149`, binds that required context to GitHub Actions integration `15368`, and treats workflow/event provenance as separate evidence rather than inferring it from App identity. The governance-boundary unconditional checks narrow to `Typecheck` plus `Verify operational authority`; desired bypass actors are empty on both rulesets; strict status freshness is required; and `Cloudflare Production` plus `proofmode-access-admin` are removed from pre-merge desired deployments while remaining explicit post-merge/current-main production-proof obligations. The plan is bound to the trusted provider fingerprints, declares unmanaged security-rule preservation requirements, and always remains non-authorizing. Existing non-FCR ruleset mutation stays fail-closed until a separately reviewed drift-safe execution design is explicitly authorized, applies only to the observed subject, and performs fresh post-write provider readback. Neither observation nor planning grants ruleset mutation, Chief merge, FCR merge, deployment, production-proof, or execution authority, and source proof is not live Chief provider proof.

For active governance protecting `jussray/founder-control-room` `main`, repository identity is constitutional and mutable project slugs are not. One founder policy request is translated into **two aggregated GitHub rulesets**. In the founder-approved `founder-only` native source phase, the review membrane owns pull-request enforcement with zero additional native approving reviews, no second-person Code Owner or last-push approval, stale-review dismissal semantics, review-thread resolution, the exact CodeQL code-scanning floor (`security_alerts_threshold: high_or_higher`, `alerts_threshold: all`), force-push protection, and deletion protection. It contains exactly one App actor whose numeric ID equals trusted runtime `GITHUB_APP_ID`, and that bypass is constrained to GitHub `pull_request` mode. The review membrane contains no required-status rule. The strict-freshness companion owns exactly `Required Gate` and `Verify test-ledger contract` with `strict_required_status_checks_policy: true`, targets the same protected refs, contains zero bypass actors, and contains no pull-request, code-scanning, or other rule types. The provider applies and reads back the no-bypass freshness membrane before changing the review membrane, so a partial active reconciliation cannot weaken the old membrane. Before updating an existing FCR review membrane, the provider must snapshot and preserve unrelated live rule classes it does not own: required linear history, code-quality thresholds, Copilot code-review settings, and signed commits. Legacy pre-merge `required_deployments` is FCR-owned migration debt and is intentionally removed: production release authority is exact-current-main/post-merge, so requiring a production deployment before the PR can become main creates a circular gate. The read-only governance preflight therefore treats required deployments on the canonical review membrane as NOT_READY. Any other unowned rule type, any duplicate preserved type, or any required-status rule leaking back into the review membrane also keeps governance NOT_READY. Unknown unowned rule types must stop reconciliation before any provider mutation. The post-write readback must prove every preserved rule type and parameter round-tripped unchanged; narrowing bypasses is never permission to silently discard stronger provider controls.

The founder-only native phase retains deterministic independent review and authenticated Founder Final in FCR's separate in-app authority path. The authenticated founder's GitHub Auto-merge selection is their instruction to the native GitHub merge queue, not an in-app authority envelope or a formal `APPROVED` review event. The preflight still reports potential outside reviewers, but their absence is not a founder-only native blocker. Required checks, review-thread resolution, CodeQL, freshness, trusted-App identity, force-push/deletion protection, and provider readback remain enforced; actual live provider rules are observed separately.

Review readback must fail closed if the native approving-review count or Code Owner/last-push flags do not match the requested phase, if the exact CodeQL floor is absent/duplicated/weakened, if required security rule types are missing, if unmodeled rule types appear, or if the trusted bypass posture differs. A successful provider result receipts **both** ruleset component identities. If the strict-freshness write returns an identity but its readback rejects, the error retains the mutated freshness ruleset name and ID, preserves the underlying error as its cause, and stops before any review mutation. This is unverified partial mutation evidence, not successful reconciliation. If the later review write fails before GitHub returns a provider identity, the error retains the already-verified freshness ruleset name and ID. If the review write succeeds but its hardened readback then fails, the error retains **both** mutated ruleset identities for reconciliation. Missing, widened, additional, stale, non-strict, or mismatched provider readback fails closed.

The canonical FCR ruleset cannot be disabled, demoted to evaluate mode, or retargeted away from `main` through the generic repository-administration route. A live provider rollback therefore means a separately authorized restoration to a previously proven **active** safe topology, with readback of both component identities; it does not mean turning governance off.

Canonical founder-final integration must use the provider-backed reviewed PR number plus the exact reviewed head SHA through the pull-request merge endpoint; the App is not granted an `always` bypass for direct protected-branch writes. FCR still re-resolves reviewed base and head immediately before the provider sink. If the base moves after that last local read, the no-bypass strict-freshness ruleset is the provider-side invariant that must invalidate mergeability until the candidate is current and its checks rerun. A provider merge rejection is terminal for that attempt and must never fall back to generic direct protected-branch integration. Source validation and unit mocks are not live GitHub authority; the final claim still requires an authorized provider mutation plus authoritative readback and a controlled stale-base proof.

This preserves separate membranes: the founder-only source phase requires zero additional native human approving reviews, while deterministic independent review and authenticated Founder Final remain load-bearing for the FCR in-app merge path. Exact status freshness, CodeQL, provider readback and protected-branch controls remain separate. Source configuration does **not** prove a live ruleset reconciliation or a successful merge; report the observed provider state, and do not mutate any ruleset without an exact-current-main authorized reconciliation and post-write readback.

The signed GitHub webhook surface uses `GITHUB_WEBHOOK_SECRET` to verify `X-Hub-Signature-256` before accepting provider events. Private keys and webhook secrets never belong in source, PR bodies, issue comments, logs, screenshots, browser bundles, or chat-visible documentation.

### Repository base-health gate

`src/providers/SecurityPreservingGitHubProvider.ts` now makes exact-head health a prerequisite for repository patching. Current verification signals are reduced to one latest signal per name for the exact 40-character head SHA and classified as `VERIFIED_CLEAN`, `KNOWN_BAD`, or `UNVERIFIED`. An exact-head failed check is `KNOWN_BAD`; cancelled/queued/running/unknown evidence or no passing exact-head signal is `UNVERIFIED`. Cancellation alone requires reacquiring evidence and cannot authorize the repair-only write path.

The security-preserving provider carries the inspected exact branch SHA into the actual `commitPatch` write as `expectedHeadSha` for both clean-base builds and explicit known-bad repairs. A caller's stale or malformed expected head is rejected rather than silently replaced. The underlying GitHub provider rechecks the bound head before creating Git objects and uses a non-force ref update. This does not grant new approval, merge, or deployment authority.

Ordinary forward patches must be rejected unless the exact head is `VERIFIED_CLEAN`. A `KNOWN_BAD` head may accept only a repair whose message begins `repair-base:<exact-head-sha>`, binding the corrective write to the failed state being repaired. Stale repair markers and repair markers on clean/unverified heads must be rejected. The marker is repair intent only: it does not grant merge, deploy, publication, provider-policy, or founder authority, and normal work must remain blocked until the repair successor receives fresh exact-head clean verification.

## Supabase

Owns Control Room authentication and operational storage inside this project's separate trust boundary. Service-role credentials stay server-side. Founder access requires session validation plus allowlist authorization.

## HubSpot

CRM proof, deal-associated review tasks, notes, tickets, contacts, companies, and controlled revenue-operation records. Read authority does not imply write authority. Every CRM mutation requires the provider confirmation gate, and outreach, quote publication, payment actions, customer exports, or external communication remain separately authorized actions.

Founder Signal Engine tasks and notes must be associated with the `Founder Signal Engine` deal rather than created as floating records. HubSpot OAuth remains provider-held; never copy access tokens, customer data, vendor intelligence, mailbox contents, payment details, or order data into Control Room storage.

## Required handoff between providers

Every handoff should state:

- verified input and source;
- requested decision or action;
- project and data boundary;
- approval state;
- expected output format;
- proof requirement;
- rollback or fallback;
- sensitive information intentionally excluded.

Convenience is not ownership. Providers may help operate the Control Room; they do not inherit the founder's authority through proximity.

## Shopify child-provider observation


### GitHub App installation versus MCP consent — #852

The GitHub App installation Setup URL is an owned, post-installation handoff into FCR Plugin Center; it does not authorize a GitHub API write or MCP token exchange. The app installation is verified server-side against owner, repository and app identity, suspension state and effective permission scopes. The FCR MCP OAuth consent is separate. A read-only genealogy capability does not donate merge or deploy authority; these require current exact-candidate founder consent and provider proof.

Shopify commerce is a provider boundary, not inherited founder authority. `src/providers/ShopifyReadOnlyProvider.ts` is a source-only read-only preflight bound to the exact Founder Control Room store identity: permanent Shopify domain `vercel-store-93a908b0-wcrkkq76.myshopify.com` plus branded primary domain `foundercontrolroom.org`. Another portfolio store, matching display name, app title, or developer identity cannot satisfy that boundary.

Child apps are reconciled by provider-account identity, installation identity, app identity, complete scope inventory, observation freshness, and founder-approved declaration evidence. Installation alone is never approval. A reinstall under a different installation ID surfaces as `IDENTITY_DRIFT`; added or removed scopes surface as `SCOPE_DRIFT`; missing declaration surfaces as `UNDECLARED`; incomplete provider evidence is `UNKNOWN`; expired provider evidence is `STALE`. Even `CURRENT` is evidence-only and retains `authorityGranted: false`.

The current source module accepts an already authenticated, sanitized provider snapshot. It performs no Shopify network request, persists no provider inventory as current truth, creates no `project_connections` row, exposes no credential, and provides no order, checkout, product, price, refund, app-installation, scope-change, or customer mutation path. A future runtime observer must re-read Shopify at the use boundary, exhaust pagination, keep credentials server-side/provider-held, and fail closed when provider state is unavailable, partial, stale, or identity-mismatched.

The unmounted `src/providers/authorizedBrowserAction.ts` boundary requires server-resolved exact approval, fresh authenticated provider state, durable single-use reservation and a second approval/state check before a registered driver can act. A verified outcome requires independent matching readback and a durable receipt. An uncertain mutation must not be automatically replayed. This module alone exposes no route or live provider driver.

## Codex review evidence observation

The optional repository-provider methods `readCodexReviewFinding` and `readCodexRepairArtifact` are read-only and fail closed on unsupported implementations. GitHub verifies bot and inline finding identity against live branch references and binds repair artifact metadata to the successful founder-dispatched workflow. An archive-proof job verifies bytes in its own runner; FCR's provider metadata read is not server-side archive content verification or independent regression execution. The existing FCR-owned ruleset migration intentionally removes legacy pre-merge required_deployments; the new read methods do not alter provider mutation authority.

Codex proposal and Council preparation endpoints apply a shared pre-authentication request limit of 20 per minute per client in the process-local store. Current dispatch is intake-only; provider readback cannot be treated as proof of an executed repair or completed Council round.

Codex finding and artifact observations use the registered project slug as the provider-map key. Mission proposal identity, insert, readback and recurrence queries continue to use the registered database UUID. Both endpoints reject repository-identity mismatches before proceeding. This mapping correction does not install provider credentials or establish live persistence.

Repository-verification repair missions bind the authenticated, proof-gated sandbox creation action to their recorded source branch and exact source commit. A stale or substituted branch requires fresh verification rather than a speculative write. GitHub creates the sandbox from the immutable commit, and neither branch creation nor its receipt confers merge or deployment authority.

Codex review proposal intake reserves the mission and its founder-attributed creation event in a single service-role transaction. An identical retry reuses the receipt without changing the requester; a missing or inconsistent receipt fails closed. This transaction grants no repair, merge, or deployment authority.

### Exact FCR release evidence and mobile provider preflight

FCR readiness must independently observe the canonical main revision, its active GitHub required-check rules and matching exact-commit check runs from the assigned GitHub App, and the exact main-push release-provenance workflow attempt. Missing, ambiguous, skipped or incomplete evidence is not a successful release. The provider delegates these read-only observations through the registered repository; it does not grant merge or deployment authority. The trusted-main mobile readiness workflow installs the declared mobile package dependencies before read-only EAS project validation, clearing the Expo robot token during installation. The existing native source and bundle checks remain required. Installing dependencies and resolving configuration alone do not prove provider access, store readiness or a production deployment.

The production browser identity signal uses the existing manual exact-main production witness on GitHub and rereads the canonical public proxy and API. PR browser jobs, ordinary green workflow conclusions and Cloudflare traffic evidence cannot replace the exact production witness.

The critical-journeys check is separate from the public exact-version witness. Its protected manual workflow tests real synthetic founder/member sessions, reloads, a pre-seeded member project and logout on one exact production revision. The tracker reads only the run and job identity, not session or account data.

## FCR ↔ Chief standalone-peer exact-source verification (PR #781)

FCR source policy requires `verify-pair-contract` alongside `Required Gate` and `Verify test-ledger contract`. Exact-head verification uses observed live FCR main and Chief main for pair-sensitive changes, preserves independent peer identities and receipts, and does not transfer authority or prove deployed runtime behavior. Provider ruleset enforcement and exact-candidate authorization require separate evidence.
The founder-only native approval count and independent deterministic review remain unchanged. Historical Chief PR #142/#151 evidence is not current authority. A no-op is valid only when the exact candidate versus live-main dependency surface is unchanged; head movement expires predecessor proof.

### Async GitHub merge contract — bounded candidate (#857)

The isolated helper sends `merge_method` as the final JSON body key, uses only canonical same-repository branch-name URL encoding, rejects unmerged 200 responses, and preserves bounded status/retry evidence. It is not wired into a provider, route, deployment, or merge-authorization path.

## GitHub App explicit permission scope — reviewed source candidate

An opt-in installation-token request uses a nonempty canonical read/write permission map and cache identity separate from legacy repository-scope callers. A newly minted scoped token must have the exact granted permission set and an active installation; missing, malformed or broader grants fail closed. Existing three-argument callers and private-key transport parsing are unchanged. Before returning a cached explicitly scoped token, FCR rechecks that the installation is active and still grants the requested permissions. This readback is not independent proof of token revocation or authorization to change provider credentials.
