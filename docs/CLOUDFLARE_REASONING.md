# Cloudflare Reasoning Contract

## December 13, 2026 — optional-secret registry schema (PR #858 candidate)

The candidate `wrangler.worker.toml` retains the active `[secrets].required` configuration and moves optional feature names into a comment-only `# optional = [` metadata block. Wrangler must not receive an unsupported active optional key. Repository validators restore that block with `scripts/worker-optional-secret-metadata.mjs` for name-only registry and collision checks; malformed, duplicate or overlapping entries remain fail-closed. Earlier references below to `[secrets].optional` describe the logical repository metadata, not an active Wrangler key in this candidate. Optional feature names remain server-held, never public variables or boot requirements. This source change does not prove credential provisioning, provider authentication, a successful release, or runtime activation; existing founder approval and independent provider/runtime gates remain required.

## December 4, 2026 — dedicated project-read secrets are source desired state

The production Worker registry now names `FCR_TRUTH_COMPASS_READ_TOKEN` and `FCR_SOLCONTINUITY_READ_TOKEN` as optional secrets for dedicated read-only MCP bridges. This separation prevents a project bridge from inheriting the broader `FCR_REMOTE_MCP_READ_TOKEN` authority. A name in `wrangler.worker.toml` proves only reviewed source desired state; it does not establish Cloudflare secret presence, provider acceptance, live bridge reachability, or production runtime use.

The Access policy diagnostic remains outside the Worker binding set. `FCR_CLOUDFLARE_ACCESS_READ_TOKEN` is held as a GitHub Actions secret and may be used only for bounded read-only Cloudflare Access provider inspection on the protected main workflow. Never expose its value, and never convert a successful read into deployment or mutation authority.


## External discovery verification

The GitHub external discovery reader consumes `MCP_GITHUB_TOKEN` as an optional provider-held Worker secret declared in `wrangler.worker.toml`; no credential value belongs in source, logs, or public variables. Missing or rejected credentials degrade the affected discovery coverage without making this optional feature a Worker boot requirement. Validate the deployed binding by authorized name/type readback and establish actual provider success with a fresh scheduled receipt.

The external discovery candidate adds a read-only GitHub endpoint. Keep the credential in the Worker secret store. A successful Worker build does not establish credential presence, tool availability, or a completed scheduled scan.

## November 20, 2026 — Pages public root does not become the post-login founder destination

`public/_worker.js` must route safe public `/` navigations to Pages assets, continue serving `/welcome` as the separate login page, and pass API-owned callback HTML/scripts through the verified `FCR_API` service identity boundary. The callback client (`src/http/routes/onboardingAssets/callbackJs.ts`) must clear one-time URL credentials and complete same-origin session verification before navigating to `/control-room/`; the pending OAuth consent redirect remains separate and takes precedence. Neither a local Pages fixture, a public landing page, nor successful browser redirects prove founder authorization, current Cloudflare bindings or a deployed Worker SHA. Exact-head and real provider/browser checks remain release gates.

## November 18, 2026 — founder-only ULTRATHINK distribution read consumer (source-only)

`src/http/routes/founderOsSkills.ts` now mounts `GET /founder-os/distribution/skills` behind the existing `requireFounder` authorization. It requests only the fixed `juss-distribution` skill inventory using `FCR_DISTRIBUTION_READ_TOKEN`, a server-held secret declared **optional** in `wrangler.worker.toml`. The route rejects missing credentials, upstream non-200 responses, stale cache, malformed payloads, and repository or skill SHA mismatches against the deployment-owned `FCR_DISTRIBUTION_EXPECTED_SHA` (candidate release pin `751236e5b2ab4449af50fd4b91cc2b85867be091`, pending coordinated rollout). Missing or malformed pins block the feature before the upstream request. Neither request input nor the upstream response may select the expected revision. Its success response contains only skill names, repository provenance, and the kernel status, never raw skill bodies or the token; it grants neither execution authority nor founder canonicalization.

The credential has **not** been provisioned to the FCR Worker, so authenticated HTTP 200 and production UI/runtime behaviour are **not verified**. No FCR Worker deployment, secret rotation, Council Bus transport, or founder approval policy was changed by this source implementation. The source pin must be reviewed explicitly before adopting future ULTRATHINK commits.


## November 15, 2026 — exact-commit Worker version tag readback (candidate)

Reasoning about which commit the production Worker runs must not rely on the `/version` `gitSha` runtime marker alone. Candidate `.github/workflows/deploy.yml` tags each production Worker version with the exact approved SHA (`--tag`) and fails the deploy job unless provider readback shows the newest deployment routing 100% to one version whose `workers/tag` equals it (`scripts/worker-deployment-version-tag.mjs`). A matching tag shows only the commit recorded on the provider version. It does not show runtime behaviour, the Pages binding, or secret state. No deploy was run for this change. A read-only audit on November 15, 2026 observed that no existing version carries a tag, message or commit SHA.

The www public entry is not a browser session origin. `public/_worker.js` must normalize safe `GET`/`HEAD` navigation for `/welcome` and `/member/` from `https://www.foundercontrolroom.org` to `https://foundercontrolroom.org`, retaining queries with no-store, no-referrer, and noindex headers. The existing apex-only cookies, form-origin validation, API-owned callback assets, OAuth consent forwarding and denied cross-origin POST behavior must remain unchanged. Source routing cannot establish live DNS, Pages, Worker binding, or OTP delivery.


## November 3, 2026 — FCR member callback and same-origin Pages boundary (PR #1060; unmerged)

Member email sign-in is distinct from the founder allowlist. `public/_worker.js` must route API-generated `/auth/member/callback.js` and all `/auth/member/*` requests through the same-origin Pages `FCR_API` service binding, while serving the static `/welcome` and `/member/` interfaces from Pages assets. The FCR API validates the Supabase identity, rejects founder accounts in member sessions, revokes cross-role browser sessions, and issues a separate opaque, HttpOnly, Secure, SameSite=Strict cookie backed by `fcr_member_browser_sessions`. The new member route returns only the member's empty workspace, not founder projects or agent state. A source route, pending SQL migration, or mock Playwright result cannot establish an applied migration, a correctly provisioned service binding, a live OTP, or real network/browser isolation. Release must fail closed until independent provider and runtime evidence is observed.

## November 7, 2026 — candidate Gmail AI Inbox read boundary

PR #948 adds an on-demand founder-authenticated Gmail metadata read adapter under the existing FCR API Worker, with fixed account/project/custom-label checks, observation-only triage, and no message bodies or inbox mutations. `wrangler.worker.toml [secrets].optional` now declares Gmail configuration names **only as optional feature intent**, not boot-required bindings; no secret value, Google OAuth grant, Gmail label, or live provider read has been observed through this code change. Read permissions and send permissions are separate authorization boundaries, and connected ChatGPT Gmail does not automatically authorize an FCR Worker.

Only an exact-head authorized release, Cloudflare Worker binding/source readback, Google consent/scope and account verification, and founder-only runtime request can substantiate operational Gmail metadata reads. AI reply drafts, multi-account connection, scheduled synchronization, automated outreach, dispatch and revenue results are not established by this PR; the existing one-reply approval gate remains independent. See [Gmail AI Inbox runtime](GMAIL_AI_INBOX_RUNTIME.md).

## November 2, 2026 — FCR Council Bus and search evidence source candidate

The isolated `feat/fcr-council-bus-handoff-guard-20261102` branch contains pinned Council/Court validators, a signed-ACK contract, and founder-gated Search Console and AI evidence review panels. The Search Console panel inspects five fixed public URLs and sitemap metadata; it does not claim a full indexed-page count. The evidence challenger is advisory, uses a dedicated authenticated BYOK Cloudflare AI Gateway, and never grants publishing or deployment authority. Current candidate source and tests do not prove live delivery. Google OAuth refresh credentials and the dedicated gateway token have not been installed in the Worker; `CF_API_TOKEN` remains incorrectly typed as plaintext and must be remediated through an exact-head authorized reconcile. The public homepage uses CSP-compatible WebPage Microdata, not inline scripts. No PR, merge, or production deployment follows from this source candidate.

## November 1, 2026 UTC: exact-head MCP credential preflight

The canonical `.github/workflows/deploy.yml` and `.github/workflows/worker-reconcile.yml` must run the reviewed `scripts/verify-worker-binding-types.mjs` before any Cloudflare Worker mutation. This preflight inspects only Worker binding names and type classifications; a credential binding classified `plain_text`, a malformed provider response, or unavailable provider metadata must block the release without revealing values, provider response bodies, or arbitrary binding names in logs. A source-green preflight is not evidence that the observed `CF_API_TOKEN` binding has been remediated, that OAuth works, or that production is deployed.

The Deploy authority gate's secret-name verification follows the same reasoning. Wrangler's stdout is a human interface as well as a machine one: when Wrangler authenticates through an environment-variable API token, it prints authentication notices ahead of the JSON it was asked to emit. Treating that whole stream as pure JSON makes a healthy enumeration look corrupt. The gate therefore separates the channels by extracting the JSON name list from the receipt text, and it still fails closed, with the receipt's opening characters named for diagnosis, when no JSON list can be found. Parsing tolerance applies to the envelope only; the required-name comparison itself stays exact.


## Logpush portfolio authority

Founder Control Room owns the source contract for the portfolio Logpush desired state in `config/cloudflare-logpush.portfolio.json`. The first bounded dataset is account-scoped `workers_trace_events`; product repositories participate without receiving FCR Cloudflare write credentials.

Participation is subordinate to repository-local governance. Historical or investigate-only repositories must stay outside the active participant registry. Under their current `AGENTS.md` contracts, `jussray/sekret-bip-companions`, `jussray/Bip-Jr`, and `jussray/Sekret-Bip-Bridge` are provenance/investigation-only and are not active Logpush participants. `jussray/jussray-bip-and-seek` is separately excluded because current `main` is a Roblox/Rojo runtime with no Cloudflare Worker; its Cloudflare model profile is trial-only with runtime activation disabled. `jussray/Sekret-Bip-Parents` is a static Cloudflare Pages entry site with no Worker execution surface, and `jussray/Sekret-Bip-Gov` is a governance/control repository with no Worker runtime. Cloudflare product references, Pages hosting, or governance metadata alone do not make `workers_trace_events` applicable.

The Logpush workflow must keep pull-request execution read-only. Manual inspection may observe matching provider jobs with a dedicated read token, but inspection without access to the destination secret cannot claim full destination verification. Manual apply requires exact-current-main binding, a founder approval reference, a separate write token, destination configuration, and post-write provider readback.

Repository source, workflow success, or a configured secret name cannot establish that Logpush is enabled in Cloudflare or that logs reached storage/SIEM. Provider job readback and destination-side receipt are separate evidence scopes. Destination networking may require Cloudflare Logpush IP allowlisting or dedicated egress; that remains destination-specific provider configuration.

The Control Room treats Cloudflare as a replaceable execution and evidence provider, not as the owner of project truth or founder authority.

The command-shaped contract is:

```text
:cloudflare reason <project>
```

It runs the implementation sequence:

```text
Goal → Reality → Redteam I → Lindy → L99 → Redteam II → OODA → Bill Gates → Elon Musk → Proof → Rollback → Next gate
```

The engine is deterministic. It does not call a model, execute Wrangler, deploy a Worker, change DNS, rotate secrets, or roll back production.

The Control Room treats Cloudflare as a replaceable execution and evidence provider, not as the owner of project truth or founder authority.

The command-shaped contract is:

```text
:cloudflare reason <project>
```

It runs the implementation sequence:

```text
Goal → Reality → Redteam I → Lindy → L99 → Redteam II → OODA → Bill Gates → Elon Musk → Proof → Rollback → Next gate
```

The engine is deterministic. It does not call a model, execute Wrangler, deploy a Worker, change DNS, rotate secrets, or roll back production.

### External MCP deployment and identity proof

The canonical FCR Worker is intended to serve `POST /mcp` as the Supabase OAuth-protected connector and `POST /mcp/read` as its exact-static-token compatibility alias. The repository's `wrangler.worker.toml` declares public-safe resource, issuer, audience, and scope configuration; `FCR_REMOTE_MCP_READ_TOKEN` remains a provider-held secret, never a source literal. The `founder_users` allowlist, server-owned project scope, consent, and redacted evidence persistence must remain independent of connector or browser identity.

Treat a passing OAuth bootstrap or Playwright harness as candidate-source proof only. Before any production-ready claim, observe the current Cloudflare deployment and Worker bindings, confirm the OAuth provider consent and issued-token behavior, then exercise tools/list and an authorized read through the actual ChatGPT client with a durable redacted receipt. Missing or stale provider proof is `UNKNOWN/BLOCKED`, not success; publication, provider mutation, and deployment each require their separate approval gate.


## Why this exists

A Cloudflare incident can present several facts that look contradictory:

- a Worker build succeeds;
- a Pages check remains stale or pending;
- the public site is serving a different commit;
- a token-based deployment fails with an authentication error;
- native Git integration is already deploying correctly;
- runtime health still fails after a successful build.

The engine separates those states rather than compressing them into “Cloudflare is broken.” That sentence is emotionally satisfying and operationally useless.

## Temporal truth and intent drift

A statement can be accurate when recorded and wrong when reused later. The Control Room must therefore distinguish five lanes instead of flattening them into one memory value:

1. **Observed** — what repository, provider, runtime, or human-outcome evidence says now. Provider/runtime facts require fresh at-use evidence under the Truth Lease contract.
2. **Safety invariant** — what must remain true regardless of current preference. For the FCR Worker, native Worker Git may not promote production outside the governed deploy authority.
3. **Allowed safe states** — states that satisfy the invariant. `disconnected` and `non-promoting` are both safe with respect to duplicate production promotion.
4. **Current desired state** — the founder's current product/architecture preference. The current Worker Git preference is connected but non-promoting, with `npx wrangler versions upload --config wrangler.worker.toml` as the deploy command.
5. **Historical decision** — what was once recommended or preferred. A historical disconnect recommendation remains useful provenance and may still describe a safe fallback, but it is not current intent and cannot authorize a provider change.

This separation fixes the failure mode where “disconnect Worker Git Builds” was once a defensible safe recommendation and later got repeated as though it were the current architecture plan. The problem was not that the old statement had never been true. The problem was that **allowed safe state**, **current preference**, and **execution authority** had been collapsed.

The machine-readable source for this specific topology is `config/cloudflare-worker-git-authority-policy.json`. It is a desired-state policy only. It cannot authorize a Cloudflare mutation. Founder preference may persist until explicitly superseded so the product can remember what the founder wants, while any consequential provider mutation still requires a fresh Current You approval. Conversely, provider/runtime facts do not persist merely because the founder remembers them; they must be re-observed at the boundary where they are used.

The Worker Git authority receipt exposes the same Product Design hierarchy explicitly:

```text
OBSERVED → SAFETY → ALLOWED → DESIRED → AUTHORITY → DRIFT
```

Analytics may count the resulting state and drift classification, but analytics is observation-only. It cannot infer a new desired state, authorize a mutation, or turn historical frequency into founder intent.

## Input contract

The reasoner accepts sanitized, timestamped observations such as:

- Worker deployment status and commit SHA;
- Pages deployment or release-marker status and commit SHA;
- runtime health status;
- deployment authority (`native_git`, `token_upload`, or `manual`);
- route and DNS state;
- credential error codes without secret values;
- a rollback-receipt recording failed deploy-plane jobs and the expected head SHA without secret values; it neither performs nor proves a rollback;
- desired commit and project identifiers.

Raw provider payloads, tokens, private keys, service-role values, user content, and founder identity are outside the reasoning contract.

## Output contract

Every version `1.1.0` report contains:

1. **Reality** — observed desired, built, deployed, and healthy states.
2. **Redteam I** — challenges to the premise, including whether the failing path should exist.
3. **Lindy** — durable primitives: exact commits, one authority, immutable evidence, rollback, secret isolation.
4. **L99** — authority, provenance, state continuity, secret boundary, rollback, and drift.
5. **Redteam II** — attacks on the selected recovery plan.
6. **OODA** — observe, orient, decide, typed actions, and verification requirements.
7. **Bill Gates** — bottleneck, highest-leverage system change, standardization, and what not to scale yet.
8. **Elon Musk** — questioned requirement, deletion target, simplified system, accelerated feedback loop, and automation boundary.

The Elon pass is not permission to delete guardrails. It may delete duplicated deployment paths, stale assumptions, and unnecessary workflow layers. It may not delete founder approval, privacy boundaries, auditability, rollback, or evidence requirements.

Possible outcomes:

- `verified` — Worker, Pages, and runtime evidence are fresh and agree with the desired commit;
- `observing` — a current deployment is still pending;
- `degraded` — evidence is missing or stale;
- `blocked` — a fresh failure, commit mismatch, or conflicting deployment authority exists.

## Authority model

The reasoner may automatically:

- read sanitized evidence;
- classify drift;
- identify missing evidence;
- record a sanitized reasoning event;
- recommend read-only diagnostics.

The reasoner may not automatically:

- create an operational branch;
- merge;
- deploy;
- roll back;
- rotate or replace secrets;
- change DNS or routes.

Those remain separate founder approval gates. Approval never carries forward.

## Pages public discovery routing

`public/_worker.js` must treat public discovery files such as `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/crawlers.json` as static Pages assets and serve them through `env.ASSETS`. API-owned callback assets stay on `env.FCR_API`; the presence of crawler policy metadata never becomes authentication, write authority, provider-mutation authority, deployment authority, or publication authority.

The same classification covers the public work page: the Pages asset layer canonicalizes `/work.html` to `/work` with a 308, and `public/_worker.js` must serve the bare `/work` and `/work/` paths by requesting the canonical `/work` URL through `env.ASSETS` — requesting the `/work.html` filename returns that 308 to the browser and loops `/work` onto itself. Falling through to the `FCR_API` proxy answers that public page without the service identity header and yields a degraded 503, so the canonical static request is the only correct route for it. The public welcome page has the same shape with a different symptom: no rule classified the extensionless `/welcome` path at all, so it fell through to the `FCR_API` proxy and returned a degraded 503 (`API_SERVICE_IDENTITY_MISMATCH`) while the asset layer canonicalized `/welcome.html` to `/welcome` with a 308; `public/_worker.js` now serves the bare `/welcome` and `/welcome/` paths by requesting the canonical `/welcome` URL through `env.ASSETS`.

Public MCP routing is an explicit allowlist. `public/_worker.js` forwards only `/mcp`, `/mcp/read`, `/mcp/public`, `/mcp/founder-signal-x-engagement`, `/mcp/registry/v0.1/servers`, and the mounted `/mcp/portfolio/<slug>` bridges through `env.FCR_API`; every other `/mcp` path (founder administration such as `/mcp/vault`, `/mcp/founder-permissions`, `/mcp/servers`, the write-capable `/mcp/founder-signal-engine`, and unknown or encoded variants) returns a fail-closed `404 MCP_ROUTE_NOT_PUBLIC` at the Pages edge without calling the API. Those routes remain on the API origin under their own authentication. The allowlist is not authentication and does not prove deployed Pages or Access state.

The candidate Truth Compass addition is a single literal Pages path, not a wildcard or a new client endpoint. The API still enforces the dedicated Truth Compass credential and one-project read-only tool catalog; SolContinuity keeps its distinct credential. A forwarded wrong-project token must fail at the API, and unknown project paths still fail at the edge. Both exact-head hosted verification and post-release provider proof remain separate.

That routing distinction is source truth only. A repository diff or green unit test cannot prove the deployed Pages artifact currently serves the exact file, so the applicable Pages deployment and browser/runtime witness remain separate evidence gates.

## HTTP surfaces

### Public-safe contract

```http
GET /cloudflare/contract
```

Returns identifiers and policy metadata only. It contains no credentials, project secrets, founder identity, or private product content.

### Founder-protected reasoning

```http
POST /cloudflare/:slug/reason
Authorization: Bearer <founder-session>
Content-Type: application/json

{
  "desiredCommit": "optional exact commit SHA",
  "maxEvidenceAgeMinutes": 20
}
```

The endpoint reads the Control Room’s own normalized operational tables:

- `project_connections`;
- `provider_observations`;
- `releases`;
- `project_events`;
- `project_manifests`.

It writes one sanitized `cloudflare_reasoning_completed` event. If that audit write fails, the endpoint fails closed rather than presenting an unaudited result as trustworthy.

## Recovery example

When native Git deployment succeeds while an old token-upload workflow reports Cloudflare code `9109`, the reasoner should not immediately demand another token. It should first detect two deployment authorities and propose reducing the system to one production authority through a separately approved repository or provider change.

For Founder Control Room specifically, a native Worker Git trigger may remain connected when it is non-promoting. A provider read-back showing `wrangler versions upload --config wrangler.worker.toml` satisfies the current desired topology; a disconnected trigger satisfies the safety invariant but is reported as `safe-but-not-current`; a production-capable `wrangler deploy` trigger is an authority conflict.

The complete reasoning path becomes:

```text
Observe the contradiction
→ separate provider fact from remembered architecture preference
→ attack the assumption that every safe fallback is current intent
→ inspect authority and provenance
→ identify the bottleneck and leverage point
→ preserve one production promotion authority
→ keep useful non-promoting evidence paths when they match current intent
→ verify the exact deployed commit and runtime health
→ retain rollback and approval boundaries
→ automate only repeated read-only evidence refresh
```

## Read-only hostname inventory and Request Trace

The manual `Cloudflare Worker Git Authority Audit` has a bounded provider-observation lane for FCR hostnames. The dispatch requires an explicit `expected_head_sha` equal to the immutable FCR `main` dispatch SHA; blank or mismatched pins block provider reads. The current live-main check and read-only authority boundary remain unchanged. Its primary Worker Git authority readback depends only on the dedicated read-only Workers Builds user token. DNS inventory and Request Trace credentials are optional enrichment: when either is unavailable, hostname/trace enrichment is skipped and remains `UNKNOWN`, but that absence must not suppress the core Worker Git authority receipt. If optional enrichment is attempted and then fails because credentials are malformed, provider reads are rejected, the request method is unsafe, or the returned provider evidence is invalid, that failure remains visible inside the bounded `requestTrace` evidence lane but cannot downgrade or upgrade the snapshotted core Worker Git authority verdict.

The manual audit requires an explicit `expected_head_sha` equal to the immutable FCR `main` dispatch SHA; there is no default target. Blank, wrong-ref, wrong-event and mismatched pins stop before provider reads; if live `main` advances, the existing post-checkout comparison stops provider reads. A new dispatch must resolve and supply the new head. The separate Cloudflare API MCP Read Diagnostic applies the same targeting rule with its own dedicated MCP read credential. Its fixed GET-only probe is not a substitute for the Workers Builds authority receipt.

Its source contract:

- resolves the reviewed `foundercontrolroom.org` zone through a dedicated read-only DNS inventory authority when that enrichment credential is available;
- paginates the zone's A, AAAA, and CNAME records and derives in-zone HTTP-relevant hostnames without retaining DNS `content`, origin IPs, or target values;
- compares the discovered inventory with `config/cloudflare-request-trace-host-policy.json`;
- classifies new hosts, missing required hosts, proxy-state drift, wildcard hosts, DNS-only hosts, and directly traceable proxied hosts;
- runs Cloudflare Request Trace independently for each eligible proxied hostname through a separate read-only Request Tracer authority when both enrichment credentials are available; and
- writes only the sanitized inventory/trace receipt, including an inventory hash and bounded trace summaries.

The workflow intentionally requires its requested SHA to equal current `main` before provider observation. A PR source check can prove the audit code and contract, but it cannot prove current Cloudflare hostname inventory. Until the manual workflow runs successfully against an exact still-current main SHA, live hostname/proxy/trace state remains `UNKNOWN` rather than inferred from repository configuration.

The receipt preserves `requestSimulation: true`, `runtimeShaVerified: false`, and `canAuthorizeProviderMutation: false`. It therefore cannot authorize or prove a DNS mutation, Access change, route change, Worker deployment, credential change, or production release. The workflow may restore the top-level core `ok`/`error` verdict after optional enrichment, but it may not create a successful core verdict when the core receipt is absent or failed.

## Served remote read MCP boundary

The canonical `founder-control-room` Worker serves a bounded remote read-only MCP endpoint at `POST https://api.foundercontrolroom.org/mcp/read`. Repository configuration binds its project scope to exactly `chief-ai-machine,founder-control-room` through `FCR_REMOTE_MCP_READ_PROJECTS` and names `FCR_REMOTE_MCP_READ_TOKEN` as the dedicated bearer-secret interface.

This source configuration is deliberately non-authorizing: it cannot prove that the secret has been installed, that the deployed Worker is running this exact source, or that the endpoint is reachable. The route must fail closed when its required token or server-held project scope is unavailable, and its two exported tools remain read-only (`list_read_servers` and `invoke_read_tool`) behind the existing MCP registry/policy boundary. A secret value must never be committed to Wrangler, documentation, logs, screenshots, issues, or retained proof.

Expanding this remote grant beyond Chief AI + Founder Control Room is a separate authority change; it must not be inferred from the broader portfolio registry or from another MCP credential.

## Project-scoped outbound email

Cloudflare outbound email is a capability boundary, not a global portfolio transport. Founder Control Room's canonical Worker uses the `FCR_EMAIL` send binding and pins the sender identity to `welcome@api.foundercontrolroom.org`; the application wrapper does not accept caller-controlled `from`. Other projects do not inherit that binding merely because they share the same founder or Cloudflare account.

Repository configuration can prove the desired binding name and sender restriction. It cannot prove Cloudflare has onboarded the sender domain, the deployed Worker currently exposes that binding, or a message was accepted/delivered. Those claims require fresh provider/runtime evidence and must remain separate from source truth.

## Review-email inbound routing boundary

`wrangler.email.toml` is source truth for the `founder-control-room-review-email` Worker identity, source entrypoint, Cloudflare account, public-route posture, private `FOUNDER_CONTROL_ROOM_API -> founder-control-room` Service Binding, and one bounded Email Routing desired-state declaration: `addresses = ["review@foundercontrolroom.org"]`. Cloudflare documents top-level `addresses` for Worker Email Routing on Wrangler 4.113+; the pinned review-email deploy uses Wrangler 4.129.0.

A successful `wrangler deploy --config wrangler.email.toml` may reconcile that literal address-to-Worker rule, but deploy output is still not independent provider readback. The live Cloudflare rule, zone-level `support_subaddress` setting required for `review+<context-uuid>@...`, and an actual inbound-email invocation remain separate evidence planes. The lane also consumes Wrangler structured deploy telemetry: if Wrangler records a completed Worker deployment and then exits nonzero during a later reconciliation phase, the receipt must preserve `provider_deploy_succeeded=true` and a post-deploy blocked stage instead of falsely recording no production mutation. First deployment is two-phase: when the Worker is absent, the trusted reconciliation lane creates it from a temporary config with `addresses` removed and stops at `provider_secret_bootstrap`; only a later authorized canonical deploy may reconcile `review@` after required secrets exist.

The reconciliation receipt therefore keeps `provider_deploy_succeeded`, `email_trigger_reconciled`, and `runtime_email_invocation_proven` independent. Worker/managed-route deployment must never promote provider readback or runtime invocation to green without their own evidence.

## Worker build authority membrane

`wrangler.worker.toml` runs `scripts/verify-worker-build-authority.mjs` as its custom Worker build hook. The hook is a repository-side fail-closed membrane, not a provider mutation authority.

For native Cloudflare Workers Builds, the membrane requires the provider-reported commit SHA to equal the checked-out Git source, requires branch/build UUID evidence, and permits only the non-promoting `wrangler versions upload --config wrangler.worker.toml` lane. A native `wrangler deploy` is rejected before promotion with `NATIVE_WORKER_GIT_PROMOTION_BLOCKED`.

For GitHub Actions, production promotion is recognized only for the manual `Deploy` or `FCR Worker Reconcile` workflow-dispatch lanes when the checked-out SHA equals the exact GitHub workflow SHA. Ordinary CI remains verification-only. The emitted `fcr/worker-build-authority-receipt@v1` is redacted build evidence and explicitly cannot authorize provider mutation.

Canonical Deploy now separates **deployment-plane credentials** from **Worker runtime secrets**. The GitHub `production` authority gate needs only `SUPABASE_DB_URL`, `CLOUDFLARE_API_TOKEN`, and `CLOUDFLARE_ACCOUNT_ID` to prove the release can perform its database and Cloudflare operations. Runtime secret values remain provider-held in the canonical Cloudflare Worker and are not copied through the Deploy workflow. `wrangler.worker.toml [secrets].required` names the required runtime bindings, including `FOUNDER_SESSION_ENCRYPTION_KEY`, so Wrangler is the fail-closed binding-name membrane at deployment time.

FCR public-web observation no longer has a dedicated provider secret in the Worker membrane. The product contract is `public-web-observation-v1`; current read-only discovery/fetch adapters are resolved through FCR's governed research hub and remain replaceable implementation details. Source, adapter availability, returned evidence, and downstream truth remain separate proof planes.

The FCR Shopify money path uses the same provider-held runtime-secret membrane: `FCR_SHOPIFY_WEBHOOK_SECRET` is required to authenticate the exact Shopify webhook bytes, and `FCR_COMMERCE_HASH_SALT` is required to derive privacy-safe order references. Since the founder Path B ruling (2026-10-30), both names are declared in `wrangler.worker.toml [secrets].optional`: they remain required before the Shopify money path is activated and the commerce ingress must fail closed while either name is absent, but their absence no longer blocks canonical Deploy, because `[secrets].required` now declares only the boot-essential binding names. Binding-name presence still cannot prove Shopify webhook registration, callback delivery, production database migration, or collected revenue. Those remain independent provider/runtime/database/outcome receipts.

The only runtime secret canonical Deploy actively writes is the checked-in fail-closed `FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON` with `enabled:false`. This preserves the automation kill switch while leaving unrelated runtime secret values untouched. Other trusted workflows that actually need GitHub App execution credentials may still use their separately scoped `APP_ID` / `APP_PRIVATE_KEY` Actions inputs, but canonical Deploy does not re-upload the Worker's `GITHUB_APP_ID` / `GITHUB_PRIVATE_KEY` pair.

`https://api.foundercontrolroom.org` is public release configuration, not secret material. The canonical smoke checks, proof-of-ship runtime readback, and post-Deploy Playwright witness use that explicit API origin. The Playwright witness derives `EXPECTED_RELEASE_SHA` from the successful Deploy run, proves direct Worker and public Pages/proxy identity before the browser journey, reruns both identity reads afterward, and fails if any observation differs from that same SHA.

This source membrane does not prove the current Cloudflare required-secret set, values, Workers Builds dashboard configuration, custom-domain routing, active deployment, or runtime SHA. Those remain separate provider/runtime readback gates.

### Founder Content n8n Worker activation boundary

`wrangler.worker.toml` may express the reviewed Founder Content source intent with `N8N_FOUNDER_CONTENT_ENABLED=true`, Buffer as the only enabled provider for this slice, expected workflow ID `fcrFounderContentV1`, and n8n runtime `2.32.6`. The canonical Worker also declares four provider-held required binding names: `N8N_FOUNDER_CONTENT_WEBHOOK_URL`, `N8N_FOUNDER_CONTENT_BEARER_TOKEN`, `N8N_FOUNDER_CONTENT_EXPECTED_WORKFLOW_FINGERPRINT`, and `N8N_FOUNDER_CONTENT_IDENTITY_HMAC_SECRET`.

Those source declarations and required names are not provider/runtime observations. A Wrangler dry-run, ordinary CI, or an isolated real-n8n proof cannot establish that the production Worker has those bindings, that the exact production workflow is published, that its HMAC identity matches, that the database migrations are applied, or that Buffer accepted a schedule. Canonical exact-main Deploy must fail closed on missing required binding names before Worker mutation, and any later `live`, `used`, `scheduled`, or `published` claim requires exact deployed Worker identity plus production n8n workflow/runtime identity and provider-native Buffer readback.

## Durable release-proof Workflow boundary

`wrangler.worker.toml` declares one Cloudflare Workflows binding for the exported `ReleaseProofWorkflowV0` class:

```text
binding: RELEASE_PROOF_WORKFLOW
name: fcr-release-proof-v0
class: ReleaseProofWorkflowV0
```

This is durable orchestration, not release authority. No HTTP route, cron schedule, or other application trigger creates Workflow instances in this slice. The Workflow binds repository, target branch, exact base/head SHAs, optional PR identity, and a deterministic candidate fingerprint; waits for separately supplied exact evidence and founder-approval observations; rejects mismatched or blocked observations; and stops at `READY_FOR_FINAL_REREAD`.

Its final receipt deliberately keeps `mergeAuthorized`, `deploymentAuthorized`, and `providerMutationAuthorized` false. A Workflow event or completed instance cannot replace authenticated Founder Final, the final mutable provider/PR reread, expected-head protection, or the existing guarded deployment path. Repository source proves only the intended class/binding contract. Cloudflare provider configuration, instance state, and runtime behavior require their own readback evidence.

## Bounded FCR Access front-door recovery

The manual `FCR Access Front Door Recovery` workflow remains the one trusted provider-recovery carrier, but its desired product state is now explicit: **Cloudflare Access must not own the Founder Control Room browser doorway.** The public Pages experience may reach FCR without a Cloudflare Access login or challenge screen, and founder authentication begins inside the FCR `/control-room/` sign-in surface.

Read and mutation authority remain split. `apply=false` uses only `CLOUDFLARE_ACCESS_API_TOKEN` for Access application inspection and rejects an unnecessary approval reference. `apply=true` requires a fresh auditable `approval_reference`, records only its SHA-256 receipt, and uses only `CLOUDFLARE_ACCESS_ADMIN_API_TOKEN` for the provider write path. Neither credential is a fallback for the other.

The mutation surface is narrower than general Access administration: exactly one uniquely identified mixed Access application may have only its browser-facing public `foundercontrolroom.org` or `www.foundercontrolroom.org` destinations detached. Every non-browser/private destination and every existing policy must remain unchanged. Multiple matching applications, a missing stable provider identity, or a public-only application fail closed instead of guessing ownership or deleting provider state.

Anonymous Playwright is a separate outcome witness. It must show that the apex/public FCR pages are not intercepted by Cloudflare Access, that a random stranger reaches the FCR-owned founder sign-in surface rather than the authenticated shell, and that the API runtime identity matches the exact approved SHA. A later `/version`, deployment, or browser-runtime failure does **not** automatically reintroduce a Cloudflare Access product-login screen after provider readback already proved successful detachment.

Rollback is reserved for an incomplete or ambiguous provider apply and is bound to the exact pre/post destination receipt plus unchanged application and policy fingerprints. It is not a generic response to an unrelated runtime failure. Only the bounded sanitized public receipt is returned to the fixed founder control issue and retained artifact; raw Access/browser receipts, raw approval references, provider IDs, raw errors, and blockers are not promoted into public proof.

Source code proves only this bounded recovery contract. Current Access state, credential validity, provider mutation success, routed runtime identity, and the absence of a Cloudflare Access screen require fresh provider/browser evidence.

## Verification

```bash
npm test
npm run typecheck
npm run lint
npx playwright test e2e/cloudflare-reasoning.spec.ts
```

The browser/API suite verifies the public-safe contract, founder protection, absence of credential leakage, presence of the implementation stack, and absence of an accidental deployment endpoint. Unit tests verify exact-commit reasoning, stale evidence, duplicate authority, authentication failures, runtime failure, rollback preparation, first-principles deletion/simplification output, and approval boundaries.

## Deploy authority credential-shape and secret-name receipts

The canonical manual `Deploy` workflow has one `authority-gate`. Its bounded preflight writes a credential-shape classification to `$RUNNER_TEMP/fcr-deploy-credential-shape.json` before attempting a provider-held Worker secret-name readback at `$RUNNER_TEMP/fcr-worker-secret-names.json`. The latter is a Cloudflare-provided list of names only; neither artifact should include credential values. The gate's unconditional artifact-upload step retains files that exist for 90 days, including when preflight exits unsuccessfully. If there are no files because execution stopped earlier, GitHub emits a missing-file warning rather than claiming successful evidence capture.

A credential-transport failure is not proof that a provider secret is absent. Names-only readback, workflow YAML validity, preview deployment, and exact-head CI each establish different evidence. Only a separately authorized manual production dispatch and observed artifact readback can prove this upload occurred in a real authority run. This observability change does not add a second deploy path, mutate Cloudflare configuration, or authorize secret rotation.

## Governed execution carrier candidate

The staged `src/workflows/governedExecutionWorkflowV1.ts` remains the sole Workflow implementation. This change adds per-action authorization checks only and does not register or activate a Worker Workflow binding.

## OAuth consent browser-origin boundary

For an external connector's authorization request, the Pages edge redirects only www consent GET navigation to canonical `https://foundercontrolroom.org/oauth/consent`, preserving the query string. On the apex, Pages forwards the consent GET, API-owned assets, and protected consent POST through its existing `FCR_API` service binding without changing the browser origin. The browser's host-only founder cookie and same-tab authorization ID therefore remain on the configured Pages origin; the API service still performs authentication, CSRF enforcement, and the server-to-Supabase consent request. Pages must never serve the consent assets from public `ASSETS` or mint its own founder authority. Full acceptance requires current Supabase OAuth settings, Access routing readback, a real authenticated consent decision, and a subsequent scoped MCP tool receipt; source testing is not deployment proof.

## Production Deploy parser recovery and authority boundary (2026-11-04 candidate)

`deploy.yml` includes a Python gate that compares the provider-observed Cloudflare Worker secret names with `wrangler.worker.toml`'s required-name registry without reading credential values. The parser must stay correctly indented within the GitHub Actions script; otherwise GitHub rejects the workflow itself and production dispatch can fail with HTTP 422 before the authority gate executes. PR #1067 repairs that syntax error and documents the distinction between candidate source and observed release. Production readiness still requires the accepted exact-commit workflow, a separate founder authorization receipt, successful gated dispatch, and direct Worker plus Pages `/version` identity readback. A successful Pages deployment or a present secret binding name cannot substitute for those observations.

Browser-origin recognition follows the same separation. `FOUNDER_ALLOWED_ORIGINS` in `wrangler.worker.toml` recognizes exactly two browser origins, `https://foundercontrolroom.org` and `https://checkout.foundercontrolroom.org`, and the production deploy-authority verifier pins that exact value. Adding the checkout subdomain in source does not prove the origin is deployed, Access-routed, or serving live traffic; those remain provider-readback questions.

## Post-deploy reconciliation tolerance (2026-11-05 candidate)

The Post-Deploy Reconciliation job is an inspection step. It runs after `smoke-test`, after the production Worker has been promoted. It is neither an authority gate nor a mutation step, and no job depends on it. Its `timeout-minutes: 15` bound keeps a hung inspection from holding the run open. Its `continue-on-error: true` setting means a reconciliation failure does not turn a completed release into a failed Deploy run. The founder selected that tolerance deliberately for PR #1069. Its cost is that the failure is visible only on the reconcile job, so a green Deploy run does not prove reconciliation passed. The repository already records a case where a `continue-on-error` step hid a failing database check (the migration-lint entry in `docs/TRUTH_DECAY_AUDIT.md`), so this job must not be cited as validation evidence. A reconciliation result requires its job log or a separate readback.


## November 14, 2026 — production credential observation boundary

The production Cloudflare credential diagnostic is founder-dispatched only. It checks out the supplied full main SHA with persisted checkout credentials disabled, refetches live main, and stops unless both identities match. It prints only presence, non-reversible fingerprint, shape classification, and Cloudflare verification verdicts; it never prints a credential, deploys, rotates a secret, or changes a provider resource. Pull-request code must never receive the production deployment credential. A successful diagnostic proves only what the production environment resolved at that exact main identity, not release or runtime health.


## November 15, 2026 — Worker `[vars]`/secret collision boundary (candidate)

`scripts/verify-worker-var-secret-collisions.mjs` compares names only: every top-level `[vars]` name in `wrangler.worker.toml` against (a) the `[secrets].required`/`optional` registries, offline, and (b) the provider secret-name list that the production Deploy and canonical Worker Reconcile authority gates already read with `wrangler secret list`. Any shared name exits non-zero and names the colliding names before any Supabase, Worker, secret or Pages mutation; values are never read or printed. Why: a name bound both as plain text and as a secret makes the first canonical `wrangler deploy` fail or leaves the runtime binding ambiguous, and the current provider Worker has never been uploaded from `wrangler.worker.toml`, so the first real deploy is untested. The gate proves only that the checked-in names and the read-back names were disjoint at gate time; it does not prove which value the runtime would use, credential validity, release, or runtime health.

## Live exact-SHA proof propagation window

Worker Reconcile retries its exact-SHA API proof for about four minutes, and production Deploy waits read-only (up to about four minutes) for `api.foundercontrolroom.org/version` to report the exact deployed SHA before its unchanged fail-closed health, identity, SHA and grant checks. Two successful Reconcile deploys failed the earlier ~60-second window while the custom domain still served the prior version; minutes later both origins served the exact SHA. The wait proves nothing on its own.


### JussPay commerce observations (source candidate)

`wrangler.worker.toml [secrets].optional` declares `JUSSPAY_RECEIPT_INGEST_KEY` as an optional server-held credential, never a public variable or boot requirement. The `/ingest/jusspay-receipts` route fails closed without the credential; it records redacted payment observations only, not charge, fulfillment or release authority. Source configuration is not proof of a deployed credential or receipt delivery.


### Firecrawl public-source observation (inactive candidate)

`wrangler.worker.toml` must declare FCR_FIRECRAWL_API_KEY only in the optional server-held secret registry, keep FCR_FIRECRAWL_ENABLED and FCR_FIRECRAWL_MONITOR_ENABLED false until approved activation, and never treat configuration as proof of deployed credentials, receipt persistence, provider acceptance, or publication authority. The existing Worker cron can invoke the bounded daily monitor only when both enablement flags are true; it shares the manual path's durable per-target daily claim. No new production schedule, credential or deployment is established by this source change. Runtime evidence and an approved activation are required before promotion.

## Operations dashboard optional runtime bindings (source candidate)

The founder-only operations dashboard reads explicitly scoped provider data on demand. `wrangler.worker.toml` declares 30 optional operations bindings; none becomes a boot-required credential or plaintext assignment. Runtime authorization and exact-revision live evidence are separate gates. The alias Worker has a dedicated preview configuration; no production routing or deployment is authorized by its passing build. See [operations integration acceptance](OPERATIONS_INTEGRATION.md) for provider scope and completion requirements.

## Whop commerce webhook secret boundary

The FCR Whop money path follows the same Cloudflare authority rule as other provider-held runtime credentials: `FCR_WHOP_WEBHOOK_SECRET` is named as a feature-gated secret in `wrangler.worker.toml [secrets].optional`, but its value must remain only in the surviving Founder Control Room Worker secret store. It must be installed before Whop activation, and moving it into `[secrets].required` (so canonical deploy fails closed on its absence) belongs to the separate activation change; repository source, CI, PR text, and documentation must never contain the `ws_...` value.

The source-mounted endpoint is `POST /webhooks/whop/fcr/payments-succeeded`. Its presence in source proves only that the Worker candidate can accept and verify Whop Standard Webhooks when correctly configured. It does not prove provider webhook registration, secret installation, production migration, signed delivery, checkout completion, or collected revenue. A missing or unobserved provider binding leaves activation BLOCKED/UNKNOWN rather than authorizing a fallback or secret copy through GitHub Actions.

## Founder Proof Audit and public information routes — source candidate

The October 29, 2026 branch records the historical Shopify offer at $99 USD, SKU `FCR-PROOF-AUDIT-99`. Both slash variants of `/products/founder-proof-audit` belong to Pages ASSETS, along with the extensionless information paths `/about`, `/services`, `/faq`, `/support`, and `/delivery` after `.html` normalization. The inquiry-only page does not enable checkout or assert current offer availability, verified payment or delivery. The earlier wrong-store Shopify redirect observation remains historical; current provider and browser readback, exact-head checks and separate authorized deployment/theme activation remain required. Existing API routing and founder authentication are unchanged.

## SYNC relay current-evidence boundary — 2026-12-05 candidate

The Pages Worker relay for SYNC must fail closed on incomplete aggregate telemetry. The four aggregate counters must be present as non-negative safe integers, and a `VERIFIED` runtime must include an exact 40-hex Git SHA plus a non-empty build identifier. Incomplete snapshots return a no-store upstream failure instead of being normalized into apparently healthy zeros.

The Control Room browser applies the same envelope checks independently. A failed or incomplete refresh clears stale runtime SHA/build, continuity fingerprint/cookie, counts, and event display; measured zero remains `0`, while unavailable data renders as unknown. This candidate contract does not establish live SYNC runtime truth, Cloudflare binding identity, or deployment success; those require separate provider/runtime readback.

### Provider-only exact state observability (#985)

Cloudflare binding names, secret presence, scheduled handler, version/Worker identity and provider readback are compared without leaking credential values. UNKNOWN, drift or omitted observations block a truthful clean-state claim. Explicit external-state events may invoke the read-only proof; a separate recurring cron remains held for explicit authorization and cost review. Neither source tests nor a readback receipt authorize a Worker deployment or protected Access policy mutation.

### JBH receipt receiver credential — current integration boundary

`JBH_RECEIPT_INGEST_TOKEN` remains required by the fail-closed `/ingest/hair-commerce-receipts` receiver before feature activation. Under the current Path B secret registry it is optional for Worker boot/deploy. This source declaration cannot prove sender credential parity, a deployed receiver, database readiness or one sanitized sender-to-ledger receipt; those require separate exact-runtime evidence.

## Account-bound Pages entry — PR #784 source candidate

In this source candidate, the public homepage and `/welcome` would remain public. Direct document requests under `/control-room`, `/founder-onboarding`, `/member` and `/app` would require a successful identity response from the appropriate FCR_API session endpoint (`/auth/me`, `/auth/member/me`, or `/workspace/me`) with verified role. Missing or rejected sessions would return to welcome; malformed or unavailable identity evidence would fail closed. Session rotation must reach the browser before the protected page is retried, and protected documents must carry private/no-store headers. Static code is not account data; backend routes still enforce their own ownership and role checks. No live Cloudflare, Chief Access, Supabase enrollment or deployment is established by source changes or synthetic tests.

### FCR front-door exact runtime witness

Anonymous browser recovery must independently verify the public Pages `/health` service identity and both public Pages and API `/version` JSON service and exact `gitSha` fields without redirect substitution. Only bounded status and boolean evidence is projected into the existing recovery receipt. This does not alter any Access application, bypass policy, provider authority, or deployment configuration; live proof requires an executed current-head recovery check.

## Friend provider-backed runtime — disabled by default (candidate)

The canonical `wrangler.worker.toml` declares `FRIEND_MODELS_ENABLED = "false"`, `FRIEND_LIVE_REQUEST_BUDGET_USD = "0"`, and `FRIEND_LIVE_DAILY_BUDGET_USD = "0"`. `FRIEND_RUNTIME_PROVIDERS` lists OpenAI, Anthropic and Perplexity; the optional Perplexity credential is a server-held secret name, not a public variable or a boot requirement. The source configuration does not authorize provider calls, spending or deployment. Separate founder approval and exact deployed runtime evidence are required before claiming activation.

### FCR active Worker proof

FCR deployment proof uses a dedicated optional read-only Worker credential; it never uses the Git Builds audit credential or a deployment write token. Read access must include the production custom domain, the Worker deployment list and the active version detail. A provider denial or an untagged version remains unverified and cannot clear Gate 0.

### SignalLoop review handoff

The SignalLoop review receiver uses a dedicated optional Worker secret, not a plaintext variable or a generic MCP credential. The checked-in registry is not evidence that either runtime has the binding or that the handoff is deployed.


### Production Supabase connection preflight

The protected Deploy workflow runs synthetic Supabase URL regression tests in a separate step that does not receive the database secret. The subsequent configuration step checks the real session URL on port 5432 without logging it or connecting to the database. It rejects unresolved host placeholders, known encoded password placeholders, control characters, malformed login encoding, and literal fragment markers. The migration ledger, migration preview, deployment approval, and live readback still run separately.


## Deploy failure receipt execution (December 17 candidate)

The rollback receipt parser is tested by running the embedded writer with a failed migration and skipped downstream jobs. The expected head and per-job results remain evidence only; a generated receipt is not a provider action or rollback proof.


## December 20, 2026 — Worker GitHub provider credential boundary

The Worker repository-provider adapter requires the complete `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` pair for GitHub App authentication. `GITHUB_TOKEN` is a local/development fallback only; it is not a production Worker substitute. The Worker startup contract intentionally does not make these demand-driven provider credentials boot requirements, so a successful Worker boot does not establish GitHub repository-provider readiness. GitHub Actions secrets and Cloudflare Worker runtime bindings are separate credential planes and must be reconciled independently.

A read-only Cloudflare binding-name/type observation on December 20, 2026 found `GITHUB_APP_ID` and did not find `GITHUB_PRIVATE_KEY` or `GITHUB_TOKEN`. No secret values were read. This establishes an incomplete observed binding set, not a request-level authentication failure or exact deployed-source identity. Do not rotate, copy, or infer credentials from GitHub Actions. Resolve the missing private-key binding only through the authorized Cloudflare secret-management path, then verify provider acceptance and exact Worker version identity independently.

### Protect Me boundary / Cloudflare runtime

Source-only event ingest must stay isolated from public signup, founder identity, owner-only commands and Cloudflare Access rules. A signed event is evidence requiring independent validation, not a command to mutate a Worker, Access policy or vendor account. Server secrets remain private and activation requires exact deployed Worker readback.

## December 28, 2026 — scoped public terms route candidate

PR #1448 adds a Pages-owned static information route for the proposed membership terms, including extensionless and HTML aliases. Source tests exercise the isolated document boundary and preserve the existing private API and authentication gates. This does not change Worker bindings, Access policies, DNS or production routes. Exact source CI and independent anonymous HTTPS readback on the intended deployed Pages version are required before a live-document claim; legal approval, consent and payment readiness are separate and remain unverified.
