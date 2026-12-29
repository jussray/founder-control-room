# Cloudflare Deployment Targets

## December 13, 2026 — optional-secret registry schema (PR #858 candidate)

The candidate `wrangler.worker.toml` retains the active `[secrets].required` configuration and moves optional feature names into a comment-only `# optional = [` metadata block. Wrangler must not receive an unsupported active optional key. Repository validators restore that block with `scripts/worker-optional-secret-metadata.mjs` for name-only registry and collision checks; malformed, duplicate or overlapping entries remain fail-closed. Earlier references below to `[secrets].optional` describe the logical repository metadata, not an active Wrangler key in this candidate. Optional feature names remain server-held, never public variables or boot requirements. This source change does not prove credential provisioning, provider authentication, a successful release, or runtime activation; existing founder approval and independent provider/runtime gates remain required.

## December 4, 2026 — Worker secret isolation for project MCP reads

For the `founder-control-room` Worker, `wrangler.worker.toml` now declares optional dedicated secret names `FCR_TRUTH_COMPASS_READ_TOKEN` and `FCR_SOLCONTINUITY_READ_TOKEN`. They are read-only project bridge credentials and must remain isolated from the portfolio-wide MCP token. This source target declaration does not prove either binding exists in Cloudflare, that a deployment carried it, or that a live peer accepted it; release proof still requires provider secret-name readback plus exact-runtime evidence.

`FCR_CLOUDFLARE_ACCESS_READ_TOKEN` is not a Worker target binding. It belongs to the protected main-only GitHub Actions Access-policy diagnostic and must remain outside Wrangler vars/secrets and public artifacts.


## External discovery verification

The `founder-control-room` Worker target declares `MCP_GITHUB_TOKEN` under `wrangler.worker.toml [secrets].optional`, not `[secrets].required` or `[vars]`. Keep the reader credential restricted to its approved scope. Declaration is not provisioning, and production recovery requires authorized binding-name/type readback, exact deployed source identity and successful scheduled discovery evidence.

Treat the read-only GitHub endpoint as non-secret Worker configuration. Provision its scoped credential separately, keep the normal production approval gate, and verify a new scheduled receipt after rollout. Zero matches with provider warnings is degraded coverage, not successful discovery.

## November 20, 2026 — public Pages front door and founder callback release boundary (candidate)

In the PR #837 source candidate, `public/_worker.js` serves `/` from Pages as a public landing page and `/welcome` as the separate login door. `/auth/callback` and API-owned `/assets/auth-callback.js` and `/assets/control-room.css` must be proxied to the canonical identity-checked `FCR_API` binding; they cannot be swallowed by static assets. The founder callback must redirect to `/control-room/` only after the same-origin session handoff succeeds, except for an existing pending OAuth consent flow. CI browser fixtures and source modifications are not evidence of a live Pages/Worker deployment, correct custom-domain routing, authentic Supabase sessions or independent Cloudflare Access enforcement. No deploy or credential change is authorized by this documentation update.

## November 18, 2026 — founder-only ULTRATHINK distribution read consumer (source-only)

`src/http/routes/founderOsSkills.ts` now mounts `GET /founder-os/distribution/skills` behind the existing `requireFounder` authorization. It requests only the fixed `juss-distribution` skill inventory using `FCR_DISTRIBUTION_READ_TOKEN`, a server-held secret declared **optional** in `wrangler.worker.toml`. The route rejects missing credentials, upstream non-200 responses, stale cache, malformed payloads, and repository or skill SHA mismatches against the deployment-owned `FCR_DISTRIBUTION_EXPECTED_SHA` (candidate release pin `751236e5b2ab4449af50fd4b91cc2b85867be091`, pending coordinated rollout). Missing or malformed pins block the feature before the upstream request. Neither request input nor the upstream response may select the expected revision. Its success response contains only skill names, repository provenance, and the kernel status, never raw skill bodies or the token; it grants neither execution authority nor founder canonicalization.

The credential has **not** been provisioned to the FCR Worker, so authenticated HTTP 200 and production UI/runtime behaviour are **not verified**. No FCR Worker deployment, secret rotation, Council Bus transport, or founder approval policy was changed by this source implementation. The source pin must be reviewed explicitly before adopting future ULTRATHINK commits.


## November 15, 2026 — exact-commit version tag on production Worker deploys (candidate)

Candidate `.github/workflows/deploy.yml` passes `--tag ${{ inputs.expected_head_sha }}` and a short space-free `--message` (`fcr-deploy-run-<run_id>.<attempt>`) to `wrangler deploy --config wrangler.worker.toml`, keeping the existing `--var GIT_SHA` marker. The next step in the same job reads back `wrangler deployments list --json` and `wrangler versions view <active-version> --json` and runs `scripts/worker-deployment-version-tag.mjs verify`. It fails closed unless the newest deployment routes 100% to exactly one version whose `workers/tag` equals the exact SHA. This step reads names, ids and annotations only.

Provider observation (read-only audit, November 15, 2026; historical once read, re-observe before relying on it): none of the 19 versions of `founder-control-room` carries a tag, message or commit SHA. The active version is a dashboard-uploaded stub, not a wrangler upload from `wrangler.worker.toml`, and none of the last 100 `Deploy` runs succeeded. The Workers Builds and plaintext `CF_API_TOKEN` corrections are recorded once, in the dated readback section below and on the build-lane and November 2 lines. This change runs no deploy, so the readback has not yet passed against the real provider.

## November 15, 2026 — Workers Builds and active Worker observation (dated read-only readback, not deploy proof)

Observed November 15, 2026 at about 19:50Z through read-only Cloudflare API reads; no provider state was changed. This is a dated observation, not current truth at any later read.

- The Workers Builds `main` trigger runs `npm run deploy:api:production`, which in repository source runs `cloudflare:build:verify` → `scripts/cloudflare-build-verification-only.mjs`. That script emits a receipt with `worker_version_upload: false` and `production_mutation: false` and uploads nothing. A green Workers Build is therefore build-verification evidence only, never deploy or Worker version evidence.
- The active production `founder-control-room` Worker version observed was a placeholder stub (a fetch handler that returns a fixed placeholder response), not the API Worker built from `main`. No observed version carried a commit SHA, tag, or message.
- Green Cloudflare Pages or Workers Builds checks on a commit do not prove that the API Worker runs that commit. Production promotion remains the manual GitHub `Deploy` / `FCR Worker Reconcile` lane, and runtime proof still requires exact-SHA `/health`, `/version`, Pages binding, and browser evidence.

FCR member sign-in and workspace navigation are apex-cookie-bound: safe `GET`/`HEAD` visits from `www.foundercontrolroom.org` to `/welcome` or `/member/` must redirect to the apex Pages origin before browser authentication state is consumed. This change is separate from public SEO canonical URLs, cannot redirect mutating sign-in requests, cannot expose host-only cookies to `www`, and requires live browser/provider readback before a production-ready claim.


## November 3, 2026 — separate member browser session candidate (PR #1060)

The canonical public Pages site continues to serve `/welcome` and the new `/member/` empty-state interface via `ASSETS`. Dynamic `/auth/member/*` requests and the API-generated callback script require the existing same-origin `FCR_API` binding to `founder-control-room`; they must not be served as static assets or bypass service-identity verification. The server-side `fcr_member_browser_sessions` migration is source-only and must not be treated as applied. A real release requires reviewed SQL migration and RLS checks, existing founder-cookie isolation, live account-switch revocation, deployed API and Pages SHA readback, founder authorization, and a zero-leak cross-account browser test. Do not publish or deploy from PR source or use a passing CI check as provider/runtime proof.

## November 15, 2026 — `[vars]`/secret name-collision preflight (candidate, not deployed)

`scripts/verify-worker-var-secret-collisions.mjs` compares names only: every top-level `[vars]` name in `wrangler.worker.toml` against (a) the `[secrets].required`/`optional` registries, offline, and (b) the provider secret-name list that the production Deploy and canonical Worker Reconcile authority gates already read with `wrangler secret list`. Any shared name exits non-zero and names the colliding names before any Supabase, Worker, secret or Pages mutation; values are never read or printed. A name must live in exactly one place: a plain `[vars]` binding or a provider-held secret. The November 15, 2026 read-only audit (historical; re-observe before use) saw `SUPABASE_URL`, `FOUNDER_ALLOWED_ORIGINS` and `FOUNDER_API_URL` on both sides, so the next gated deploy fails closed until a founder-authorized cleanup removes one side. No secret, var, deployment or provider resource is changed by this source change.

## November 7, 2026 — proposed Gmail AI Inbox feature bindings

The existing `founder-control-room` HTTP Worker is the intended home of FCR's source-only, founder-triggered Gmail AI Inbox metadata reader. PR #948 lists `FCR_GMAIL_EXPECTED_EMAIL`, `FCR_GMAIL_INBOX_PROJECT_SLUG`, `FCR_GMAIL_INBOX_LABEL_ID`, the existing pinned sender field, and Gmail OAuth credential names in `wrangler.worker.toml [secrets].optional`. Optional declarations are **not** evidence that Cloudflare has these values, that Google OAuth grants the required read scope, or that the API route is deployed. No production Worker, DNS, Gmail account or secret is changed by the candidate.

Before enabling: obtain founder-authorized scoped provider configuration; verify canonical Worker/account deployment SHA and provider-held binding names/types without exposing values; prove Google-profile equality to the pinned mailbox; require both `INBOX` and the pinned custom business label; exercise only the founder-authenticated metadata read against a permitted project; record minimized provider/browser receipts. Do not infer that customer, investor, government or sponsor correspondence is substantively answered from subject/headers alone. Existing single-reply send authority stays a separate, explicitly approved and audited route. See [Gmail AI Inbox runtime](../GMAIL_AI_INBOX_RUNTIME.md).

## November 2, 2026 — FCR Council Bus and search evidence source candidate

The isolated `feat/fcr-council-bus-handoff-guard-20261102` branch contains pinned Council/Court validators, a signed-ACK contract, and founder-gated Search Console and AI evidence review panels. The Search Console panel inspects five fixed public URLs and sitemap metadata; it does not claim a full indexed-page count. The evidence challenger is advisory, uses a dedicated authenticated BYOK Cloudflare AI Gateway, and never grants publishing or deployment authority. Current candidate source and tests do not prove live delivery. Google OAuth refresh credentials and the dedicated gateway token have not been installed in the Worker; `CF_API_TOKEN` remains incorrectly typed as plaintext and must be remediated through an exact-head authorized reconcile. *(Historical as of November 2, 2026. Correction observed November 15, 2026 by read-only Cloudflare API readback: Worker version 19, uploaded November 12, 2026, no longer carries a plaintext `CF_API_TOKEN` binding. That readback names no repository source or reconcile run as the cause and does not prove the remaining bindings are correct.)* The public homepage uses CSP-compatible WebPage Microdata, not inline scripts. No PR, merge, or production deployment follows from this source candidate.

## November 1, 2026 UTC: exact-head MCP credential preflight

The existing canonical `founder-control-room` Worker remains the sole API/MCP deployment target. `.github/workflows/deploy.yml` and `.github/workflows/worker-reconcile.yml` must fail closed at `scripts/verify-worker-binding-types.mjs` whenever Cloudflare reports a credential as `plain_text` or cannot provide trustworthy binding name/type metadata. This release gate does not rotate or copy secrets, grant public MCP access, alter Pages routing, or prove live `/mcp` authentication; production promotion still requires safe provider-held secret classification and independent exact-SHA runtime proof.


## Portfolio Logpush target

The repository declares a single account-level Cloudflare Logpush desired job named `fcr-portfolio-workers-trace` for the `workers_trace_events` dataset. This is a source target, not a claim about current provider state or successful log delivery.

Only the Founder Control Room manual provider workflow may reconcile that desired job, and only after exact-main SHA binding plus founder approval. Product repositories may declare participation, but they must not inherit the Cloudflare Logpush write credential or destination secret.

The active repository set must exclude repositories whose own governance marks them historical or investigate-only. `jussray/sekret-bip-companions`, `jussray/Bip-Jr`, and `jussray/Sekret-Bip-Bridge` remain available for provenance/investigation but are not active Logpush targets while those governance contracts remain in force. `jussray/jussray-bip-and-seek` is also not an active Logpush target while audited current `main` remains Roblox-only with no Cloudflare Worker runtime. `jussray/Sekret-Bip-Parents` remains a static Pages target without Worker execution, and `jussray/Sekret-Bip-Gov` has no runtime target at all; neither belongs in the active `workers_trace_events` registry until that current-main reality changes.

A provider job readback can establish the configured Cloudflare job within that account; it still cannot prove destination-side ingestion unless the destination itself supplies corresponding receipt evidence.

## Canonical topology

Founder Control Room uses Cloudflare Pages for the browser frontend and one canonical HTTP Worker for backend execution.

| Cloudflare surface | Domain / role | Repository source | Build / deploy command | Cron |
|---|---|---|---|---|
| Pages project | `foundercontrolroom.org` static frontend + same-origin edge proxy | `public/` via `scripts/build-pages.mjs` | Build: `npm run build:pages`; output: `dist-pages` | none |
| `founder-control-room` Worker | `api.foundercontrolroom.org` API, auth, MCP, reconciliation | `wrangler.worker.toml` | Build authority hook: `node scripts/verify-worker-build-authority.mjs`; production deploy: guarded GitHub workflow | every minute |
| `founder-control-room-review-email` Worker | private email command intake | `wrangler.email.toml` | dedicated reviewed workflow | none |
| `founder-control-room-deletion-queue` Worker | account-deletion processing | `wrangler.deletion-queue.toml` | dedicated reviewed workflow | every 6 hours |

The former `founder-control-room2` Worker was retired. Its identity and `wrangler.api.toml` must not be recreated or targeted without a new explicit authority decision.

### Review-email Worker and Email Routing

`wrangler.email.toml` defines the `founder-control-room-review-email` Worker source identity, entrypoint, account, public-route posture, private `FOUNDER_CONTROL_ROOM_API -> founder-control-room` Service Binding, and exactly one Wrangler-managed Email Routing desired state: `addresses = ["review@foundercontrolroom.org"]`. If the Worker is missing, the bounded reconciliation workflow bootstraps it with a temporary no-`addresses` config and stops for secret provisioning; that bootstrap must not create or take over an Email Routing rule.

With the pinned Wrangler 4.129.0, deploy may reconcile that literal address-to-Worker rule. Required-secret-name readback, Worker deploy success, managed-route intent, provider route readback, the zone-level subaddressing setting required for `review+<context-uuid>@...`, and a real inbound invocation are still distinct proof layers. `email_trigger_reconciled:true` requires provider readback of the live rule; runtime invocation requires a separate inbound-email execution receipt.

## Pages behavior

The Pages project publishes `dist-pages`, a deterministic copy of `public/` containing the landing page, authenticated Control Room application, security headers, and `public/_worker.js`.

Current merged source uses this contract:

1. serve existing static `GET` / `HEAD` assets from `env.ASSETS`;
2. route dynamic/mutation requests through the Pages Service Binding `env.FCR_API`;
3. preserve path, query, authorization, cookies, and manual redirect handling;
4. stamp the original Pages host in forwarded headers;
5. block proxy loops;
6. require the upstream response to identify the canonical API service as `founder-control-room`; and
7. fail closed with a bounded 503 recovery response when the service binding is absent, unreachable, returns Cloudflare upstream failure status, or fails service identity verification.

Public discovery artifacts including `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/crawlers.json` are static Pages assets and must remain on `env.ASSETS`; API-owned callback assets remain on `env.FCR_API`. This path classification is not authentication and cannot create crawler write authority, provider mutation authority, deployment authority, or publication authority.

The bare `/work` and `/work/` paths carry the same static classification: `public/_worker.js` serves them by requesting the canonical `/work` URL through `env.ASSETS`, because the asset layer canonicalizes `/work.html` to `/work` with a 308 (requesting the filename loops) while the `FCR_API` proxy path answers that public page with a degraded 503. The bare `/welcome` and `/welcome/` paths carry the same static classification: `public/_worker.js` serves them by requesting the canonical `/welcome` URL through `env.ASSETS`, because the extensionless welcome path otherwise falls through to the `FCR_API` proxy and answers with a degraded 503.

Public MCP routing is an explicit allowlist. `public/_worker.js` forwards only `/mcp`, `/mcp/read`, `/mcp/public`, `/mcp/founder-signal-x-engagement`, `/mcp/registry/v0.1/servers`, and the registered portfolio bridge paths `/mcp/portfolio/founder-control-room`, `/mcp/portfolio/truth-compass`, `/mcp/portfolio/solcontinuity`, and `/mcp/portfolio/promptos` through `env.FCR_API`. The bridge list must stay aligned with `PORTFOLIO_MCP_BRIDGE_PROJECTS`; a new bridge requires an explicit Pages-edge allowlist entry plus the registry-derived proxy regression test. Wildcard `/mcp/portfolio/*` forwarding is forbidden. Every other `/mcp` path (founder administration such as `/mcp/vault`, `/mcp/founder-permissions`, `/mcp/servers`, the write-capable `/mcp/founder-signal-engine`, and unknown or encoded variants) returns a fail-closed `404 MCP_ROUTE_NOT_PUBLIC` at the Pages edge without calling the API. Those routes remain on the API origin under their own authentication. The allowlist is not authentication and does not prove deployed Pages or Access state.

`API_ORIGIN = https://api.foundercontrolroom.org` remains part of request construction/loop protection in source. Dynamic network execution is performed through `FCR_API.fetch(...)`, not a direct public-origin `fetch()` call.

### Required Pages provider configuration

Repository source now **depends on** a Pages Service Binding named:

```text
FCR_API
```

Its intended target is the canonical Worker:

```text
founder-control-room
```

That intended binding is a deployment/provider requirement, not a claim that the current Cloudflare Pages project is configured correctly. Before calling the Pages/API path live, require authoritative Cloudflare readback or deployed-path evidence proving the binding exists and resolves to the intended service.

Required Pages build settings remain:

```text
Build command: npm run build:pages
Build output directory: dist-pages
Root directory: repository root / blank
Production branch: main
```

The literal build command `0` is invalid. This repository intentionally uses `npm run build:pages` so required assets and edge-proxy contracts are verified before upload.

## Canonical Worker behavior

`wrangler.worker.toml` is the canonical HTTP Worker configuration. It must retain the intended identity/routing relationship for:

```text
name: founder-control-room
route: api.foundercontrolroom.org
FOUNDER_API_URL: https://foundercontrolroom.org
FOUNDER_ALLOWED_ORIGINS: https://foundercontrolroom.org,https://checkout.foundercontrolroom.org
```

The recognized browser origins are the apex and the checkout subdomain. `scripts/verify-production-deploy-authority.mjs` pins the same `FOUNDER_ALLOWED_ORIGINS` value, so production deploy-authority proof fails closed if the recognized origins drift from this canonical configuration.

`FOUNDER_API_URL` points to the Pages origin intentionally. Supabase magic links return through Pages, Pages routes dynamic requests to the API Worker, and the Worker's relative `/control-room/` redirect lands back on the browser frontend.

The canonical Worker owns the reconciliation cron because no duplicate HTTP Worker should exist.

### Durable release-proof Workflow binding

The canonical Worker also exports `ReleaseProofWorkflowV0` and declares the same-Worker Cloudflare Workflows binding:

```text
binding: RELEASE_PROOF_WORKFLOW
name: fcr-release-proof-v0
class_name: ReleaseProofWorkflowV0
```

This binding is intentionally inert from application code in this slice: no public HTTP route, cron schedule, or other runtime path creates Workflow instances. It exists so later FCR-controlled orchestration can use Cloudflare's durable step/event state without creating a parallel release authority.

`ReleaseProofWorkflowV0` binds exact repository, target branch, base SHA, head SHA, optional PR identity, and a deterministic candidate fingerprint. It may correlate separately supplied evidence and founder-approval observations, but even a fully correlated run stops at `READY_FOR_FINAL_REREAD` with merge, deployment, and provider-mutation authority explicitly false. The final mutable provider/PR reread and any consequential action remain owned by the existing FCR authority membrane.

Repository configuration proves only the desired Workflow class/binding contract. It does not prove that Cloudflare has accepted the binding, that an instance exists or completed, or that any release/provider action occurred. Those are separate provider/runtime evidence gates.

### External MCP OAuth and legacy read boundary

The canonical `founder-control-room` Worker has two distinct **source-defined** MCP paths:

```text
POST https://api.foundercontrolroom.org/mcp
POST https://api.foundercontrolroom.org/mcp/read
```

`/mcp` is the canonical connector resource for eligible ChatGPT, Claude, and other admitted MCP clients. It requires a Supabase OAuth 2.1 bearer token with a valid current user, founder allowlist membership, client identity, and the supported `authenticated` audience / `email` scope. The FCR server derives project grants from its own portfolio registry; an optional `mcp_projects` token claim can **narrow**, never widen, this authority.

`/mcp/read` is the compatibility path. Only an exact timing-safe match to the dedicated `FCR_REMOTE_MCP_READ_TOKEN` selects the legacy bounded static-token handler; every other credential redirects with 307 to the canonical HTTPS `/mcp` OAuth resource. The canonical `/mcp` handler verifies OAuth tokens after redirect, never downgrading failed OAuth to static authority. Both routes retain the named-tool, project-policy, secret-rejection, and redacted-evidence-persistence boundaries defined in `src/http/routes/mcp.ts` and `src/http/routes/remoteReadMcp.ts`.

`wrangler.worker.toml` declares public-safe MCP resource, issuer, audience, scope, and bounded project configuration. Actual runtime credentials belong exclusively in the canonical Worker secret store. Do not put them in Wrangler source, public pages, sample environment files, CI logs, PR bodies, or MCP arguments. The Wrangler variable `FCR_REMOTE_MCP_READ_PROJECTS` does not grant broader runtime authority than the application-owned `PORTFOLIO_PROJECTS` registry.

**Evidence gate:** source configuration, passing tests, and a deployment record are separate claims. Verify the current Cloudflare Worker version/bindings, Supabase consent and issuer, current-user/allowlist authentication, client tools/list, one authorized read, and the persisted redacted tool-call receipt before reporting that ChatGPT can actually operate FCR. A stale production Worker or missing secret binding is not a working connector. See `docs/MCP_STACK.md`.

### Worker build authority invariant

The canonical Worker configuration owns a custom Wrangler `[build]` hook:

```text
node scripts/verify-worker-build-authority.mjs
```

That hook makes the repository's production-authority boundary executable before Wrangler can promote a Worker build:

- native Cloudflare Workers Builds must report an exact `WORKERS_CI_COMMIT_SHA` that equals the checked-out Git HEAD;
- native builds must retain branch and build UUID evidence;
- native Workers Builds may run only the non-promoting `wrangler versions upload` lane; this is the ceiling the hook permits, not what the configured build does — see the November 15, 2026 note: the observed main build trigger runs the verification-only script and uploads no Worker version;
- native `wrangler deploy` fails closed before production promotion;
- GitHub production promotion is recognized only in the manual `Deploy` or `FCR Worker Reconcile` workflow-dispatch contexts when GitHub's exact workflow SHA equals the checked-out source SHA; and
- ordinary CI/local verification does not become production authority.

The hook emits a redacted `fcr/worker-build-authority-receipt@v1`. That receipt proves only the source/build authority decision it records. It cannot mutate Cloudflare, prove provider dashboard configuration, prove the active deployment, or replace `/health`, `/version`, Pages binding, and Playwright runtime evidence.

### Outbound email boundary

The canonical Worker owns the FCR outbound Cloudflare Email Service capability through the project-scoped binding `FCR_EMAIL`. Repository source pins the only allowed FCR sender identity to `welcome@api.foundercontrolroom.org` in both `src/worker/projectEmail.ts` and `wrangler.worker.toml`; application callers may provide recipients/content but not a different `from` identity. A generic `EMAIL` binding or another project's sender must not be substituted into this Worker without a separate reviewed authority change.

This checked-in binding and sender allowlist prove repository intent only. They do not prove the sender domain is onboarded at Cloudflare, the live Worker currently has the binding, or any message was accepted or delivered. Those remain provider/runtime evidence gates.

## Cloudflare Access recovery boundary

Repository source contains a founder-gated Cloudflare Access inspection/recovery lane. Its existence does **not** prove current Access application state, token permissions, browser reachability, or production front-door availability.

The desired product state is explicit: `foundercontrolroom.org` and `www.foundercontrolroom.org` must reach the FCR Pages/browser experience without a Cloudflare Access product-login screen. Founder authentication begins inside FCR at `/control-room/`. Access may remain on separately scoped private/internal Worker destinations.

The `FCR Access Front Door Recovery` workflow requires an exact requested SHA that still equals current `main`. Read-only inspection uses only `CLOUDFLARE_ACCESS_API_TOKEN`. Any apply or receipt-bound rollback uses only `CLOUDFLARE_ACCESS_ADMIN_API_TOKEN`, and `apply=true` additionally requires a fresh auditable founder approval reference whose raw value is never published.

The only automatic provider write allowed by this lane is to update one uniquely identified mixed self-hosted Access application by detaching only browser-facing public destinations for the FCR apex or `www` host. All non-browser/private destinations and all existing policies must remain unchanged. Multiple matching applications, a missing stable provider identity, or a public-only application fail closed rather than guessing ownership or deleting provider state.

A successful provider write is execution evidence, not browser outcome proof. Anonymous Playwright must independently verify no Cloudflare Access interception, that a random stranger reaches the FCR-owned founder sign-in surface without reaching the authenticated shell, and that `api.foundercontrolroom.org/version` matches the exact approved SHA.

Rollback is limited to an incomplete or ambiguous provider apply and must restore only the exact receipt-bound original destination set after reacquiring unchanged application and policy identity. A later browser, runtime, deployment, or `/version` failure alone must not automatically reintroduce a Cloudflare Access product-login screen.

Only a bounded sanitized recovery receipt may be returned to the fixed founder-control issue or retained as an artifact. Raw provider/browser receipts, raw approval references, provider identifiers, raw errors, and blockers remain outside public proof.

Keep these truths separate:

```text
source capability
-> credential/configuration availability
-> provider inspection/readback
-> separately authorized bounded mutation when needed
-> deployed browser/runtime proof
```

Do not infer live provider configuration from a workflow file, secret name, token display label, or successful unrelated Cloudflare build.

## Read-only hostname inventory boundary

The manual `Cloudflare Worker Git Authority Audit` separates its core provider-authority receipt from optional hostname enrichment. The primary Worker Git inspection requires the dedicated read-only Workers Builds user token and may proceed without DNS inventory or Request Trace credentials. Missing enrichment credentials leave that evidence lane `UNKNOWN` without suppressing the core readback. If enrichment is attempted but its credentials or provider reads fail, the bounded inventory/trace evidence may record that failure, but it cannot downgrade or upgrade the snapshotted core Worker Git authority `ok`/`error` verdict. If the core receipt is absent or failed, enrichment can never manufacture successful core authority.

For the read-only audit, choose the FCR `main` branch and supply the required `expected_head_sha` equal to that immutable dispatch commit. A blank or mismatched pin blocks the audit. The `production` environment, dedicated read-only Builds credential and exact live-main check still apply. This audit neither promotes a Worker version nor replaces separately approved deploy inputs.

When enrichment credentials are available, the audit may observe the live FCR zone without becoming deployment or DNS authority. On an exact SHA that is still current `main`, it may use dedicated read-only authorities to:

1. resolve the reviewed `foundercontrolroom.org` zone;
2. enumerate paginated A, AAAA, and CNAME records;
3. derive only in-zone HTTP-relevant hostname metadata without retaining DNS targets or origin IPs;
4. compare discovered hosts with `config/cloudflare-request-trace-host-policy.json`;
5. classify new hosts, missing required hosts, proxy-state drift, wildcards, DNS-only hosts, and trace-eligible proxied hosts; and
6. simulate Cloudflare Request Trace independently for each eligible proxied hostname.

The sanitized receipt may prove what that provider read observed at that time. Checked workflow/script source alone does not prove the current zone inventory, proxy state, Access behavior, origin identity, or runtime SHA. The audit explicitly remains `requestSimulation: true`, `runtimeShaVerified: false`, and `canAuthorizeProviderMutation: false`.

A failing or unavailable enrichment read is `UNKNOWN`/blocked evidence in that enrichment lane, not permission to infer the missing provider state, not a reason to rewrite the core Worker Git authority verdict, and not permission to mutate DNS, routes, Access, Workers, credentials, or deployment configuration.

## Required Worker secrets and deployment-plane credentials

The canonical Worker runtime secret values belong in the Cloudflare Worker secret store. Canonical `.github/workflows/deploy.yml` preserves those provider-held values instead of copying them through GitHub Actions. The required runtime secret names are declared by `wrangler.worker.toml [secrets].required`, including `FOUNDER_SESSION_ENCRYPTION_KEY`; Wrangler must fail closed when a required binding name is absent before the Worker promotion can be treated as successful. Under the founder Path B ruling (2026-10-30), `[secrets].required` declares only the boot/deploy-essential names already installed on the production Worker; feature binding names are declared in `wrangler.worker.toml [secrets].optional` and gate activation of their named feature rather than Worker promotion, so a feature stays dark until its optional names are installed and promoted to the required registry by that feature's own change. A failed deploy-plane job produces a names-only `rollback-receipt` with the attempted head SHA and job results, retained for 90 days. It records failure, not rollback execution or recovery; a reconcile-only failure may be masked by continue-on-error.

The Worker-only `.github/workflows/worker-reconcile.yml` authority gate must also enumerate the canonical Worker's provider-held secret **names** through Wrangler, compare them with the same `wrangler.worker.toml [secrets].required` registry, and fail before its first `secret put` or deploy if required names are missing or provider enumeration is unavailable. The fail-closed `FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON` is the single exception because the reconcile workflow explicitly replaces that one value with `enabled:false` after preflight. This verification proves name presence only, not secret validity, exact deployed source, live API response, or authorization to promote; all remain separate gates.

The canonical Deploy workflow's authority gate performs the same Wrangler enumeration of provider-held secret names before its first mutation. Its receipt handling accounts for Wrangler writing human authentication notices to stdout ahead of the requested JSON: the gate extracts the JSON name list from the receipt text before parsing, and fails closed with a named receipt error when no JSON list is present. Only the parsing envelope is tolerant; the required-name comparison and the fail-closed posture are unchanged.

The Deploy workflow's Post-Deploy Reconciliation job runs after `smoke-test`, is bounded by a 15-minute timeout, and sets `continue-on-error: true`. It inspects database state after promotion and does not gate the Worker target above. A reconciliation failure appears on that job but does not change the Deploy run's conclusion, so the Worker target is not evidence that reconciliation passed.

The Worker-only reconciliation runtime proof must check the `X-Founder-Control-Room-Service` header and exact approved `gitSha` in the **direct API `/version`** response, and then independently check that the **public Pages `/version`** proxy returns the same required header and exact SHA. Successful `/health` alone, a JSON `/version` body without its header, a Pages preview deployment, or the existence of `FCR_API` service binding is not sufficient. The redacted Pages-proxy proof receipt is produced only after live readback; a green source contract test never substitutes for that receipt.

FCR's `public-web-observation-v1` contract does not require a dedicated provider-held Worker secret. Public-web adapter selection occurs behind FCR's governed read-only research hub, so changing or losing an adapter cannot silently change product authority or become proof of an observed outcome.

`FCR_SHOPIFY_WEBHOOK_SECRET` and `FCR_COMMERCE_HASH_SALT` are also required canonical Worker binding names for FCR's first-party Shopify paid-order ingress. The first authenticates Shopify's exact webhook body and the second creates a privacy-safe order reference; neither is authority by itself. Source and binding-name verification cannot prove the provider subscription, deployed callback, production database ledger, or a paid outcome, so those layers must remain separately evidenced before the money path is called active or proven.

For the governed Founder Content n8n production-source lane, the same canonical Worker additionally requires the provider-held binding names `N8N_FOUNDER_CONTENT_WEBHOOK_URL`, `N8N_FOUNDER_CONTENT_BEARER_TOKEN`, `N8N_FOUNDER_CONTENT_EXPECTED_WORKFLOW_FINGERPRINT`, and `N8N_FOUNDER_CONTENT_IDENTITY_HMAC_SECRET` before that lane is activated; under the Path B registry split they are declared in `wrangler.worker.toml [secrets].optional`, not in the deploy-gating `[secrets].required` list. Public-safe source may declare `N8N_FOUNDER_CONTENT_ENABLED=true`, Buffer-only provider selection, workflow ID `fcrFounderContentV1`, and runtime `2.32.6`, but those declarations do not prove any of the four secret values exist or that production n8n is active. Canonical exact-main Deploy must verify `[secrets].required` binding-name presence before Worker mutation, and production truth for the n8n lane still requires the four optional names installed and read back, exact deployed Worker identity, production n8n workflow/fingerprint/runtime readback, and provider-native Buffer outcome evidence.

The canonical Deploy authority gate has a smaller GitHub production credential surface. It requires only the credentials needed to perform the release itself:

```text
SUPABASE_DB_URL
CLOUDFLARE_API_TOKEN
CLOUDFLARE_ACCOUNT_ID
```

Those deployment-plane values do not become Worker runtime bindings. Conversely, Worker runtime values such as `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `FOUNDER_SESSION_ENCRYPTION_KEY`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, MCP tokens, provider hook URLs, and review-email ingress secrets are not duplicated into the canonical Deploy authority gate.

The only runtime secret canonical Deploy deliberately writes is `FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON`, and the checked-in value is fail-closed with `enabled:false`. This lets the release actively preserve the broad automation kill switch while leaving unrelated provider-held runtime secrets untouched.

`https://api.foundercontrolroom.org` is the canonical public API origin and therefore is source configuration, not a GitHub secret. Smoke proof, proof-of-ship runtime readback, and the post-Deploy production Playwright witness use that explicit origin. The witness still requires a successful canonical Deploy and binds direct Worker plus public Pages/proxy `/version` reads to the exact Deploy run SHA before and after the browser journey.

Trusted deterministic-review or other bounded workflows that actually need GitHub App execution credentials may continue to use their separately scoped Actions-facing `APP_ID` / `APP_PRIVATE_KEY` inputs. That does not make canonical Deploy responsible for re-uploading the Worker's provider-held `GITHUB_APP_ID` / `GITHUB_PRIVATE_KEY` pair.

Never copy secret values into repository files, logs, screenshots, issue comments, PR bodies, documentation, or public content. A source declaration or required-name check proves only the intended boundary. Live provider secret presence, validity, permissions, deployment success, and runtime identity still require provider/runtime evidence.

## Verification gate

A merge or provider build does not prove activation. Production is verified only after the applicable authorized lane captures evidence against one exact current-main SHA.

At minimum verify:

1. `npm run build:pages` succeeds and contains required browser assets, `_headers`, and `_worker.js`;
2. the exact Pages artifact/deployment intended for production succeeds;
3. the canonical Worker deployment/version intended for production succeeds;
4. deployment-plane credentials pass the pre-mutation authority gate and provider-held Worker required-secret names pass the Wrangler binding membrane;
5. the Pages `FCR_API` Service Binding is provider-proven to target the canonical `founder-control-room` Worker;
6. `https://api.foundercontrolroom.org/health` returns the expected service identity/health payload;
7. `https://foundercontrolroom.org/health` reaches the same canonical API service through the Pages binding;
8. `/version` or equivalent runtime identity matches the approved exact SHA where that contract applies;
9. authentication returns to `/control-room/` on the Pages origin;
10. required Playwright/browser proof runs against the deployed path; and
11. founder-content/provider claims use their own exact authorization and provider-readback gates.

For the FCR Shopify money path specifically, production proof additionally requires the exact production database migration, a deployed Worker whose runtime identity matches the authorized release, provider readback that Shopify's `orders/paid` subscription targets the deployed callback, and a genuine provider-confirmed paid-order receipt before `payment_collected` can be presented as a live outcome. No test charge is implied by source or CI proof.

Provider build/deploy comments, preview URLs, and successful uploads are useful evidence for the artifact they name. They do not substitute for runtime binding identity, auth, browser, publication, or fleet-wide proof.

## Documentation truth

When Pages proxy behavior, Worker identity, deployment authority, Cloudflare Access behavior, service bindings, secret interfaces, remote MCP scope, hostname-inventory/Request Trace behavior, Worker build-authority behavior, Cloudflare Workflow bindings/orchestration authority, or runtime proof requirements change, update this document in the same bounded repository change.

Current executable source and authoritative provider readback outrank an older version of this runbook. Preserve older deployment evidence as historical provenance rather than deleting it.

## Rollback

- Pages: roll back to the prior verified Pages deployment.
- API Worker: redeploy the prior exact Worker SHA through the authorized Worker release path.
- Proxy: revert the focused `public/_worker.js` change and matching deployment contract together; do not silently point the browser at an unverified origin.
- Service binding: revert only the affected Pages binding through separately authorized provider mutation; preserve unrelated bindings/configuration.
- Access: roll back only an incomplete or ambiguous browser-destination detachment using the receipt-bound original destination set and unchanged application/policy identity; a later runtime/browser failure alone must not automatically reintroduce a Cloudflare Access product-login screen.
- Credentials: remove/revoke only the affected credential; do not rotate unrelated keys to repair binding drift.
- Preserve build logs, deployment IDs, provider readback, browser traces, and runtime receipts.

## Manual Deploy authority audit artifacts

The production `.github/workflows/deploy.yml` remains manual-dispatch and exact-current-main-gated. After the provider credential-shape validator, the Worker secret-name preflight saves `fcr-deploy-credential-shape.json` and `fcr-worker-secret-names.json` under `RUNNER_TEMP`. The `authority-gate` then invokes pinned `actions/upload-artifact` with `if: always()`, a per-run/per-attempt artifact name, 90-day retention, and a warning if neither file was generated. This preserves available name/shape evidence on failed preflight runs while never including raw tokens, keys, or Worker secret values.

Failing before a receipt is written must remain BLOCKED/UNKNOWN, not “verified absent” or “artifact uploaded.” A PR preview or YAML check cannot prove production dispatch, provider-held secret state, or retained artifact availability; verify the specific manual run and provider readback before strengthening any claim. The upload does not grant merge, production mutation, or rotation authority.

## Governed execution carrier candidate

The staged `src/workflows/governedExecutionWorkflowV1.ts` remains the sole Workflow implementation. This change adds per-action authorization checks only and does not register or activate a Worker Workflow binding.

### External OAuth consent routing candidate

`public/_worker.js` must normalize only a www `GET /oauth/consent` to canonical `https://foundercontrolroom.org/oauth/consent`, retaining query state with no-store/no-referrer protection. The apex Pages origin forwards consent GET, `/assets/oauth-consent.js`, `/assets/oauth-consent.css`, and interactive consent POST through `FCR_API`; the assets are never public Pages `ASSETS` content. Browser cookies, same-tab authorization state and mutation Origin remain on the configured Pages apex, while the API service checks the interactive founder session and decision. Streaming consent POST bodies must be forwarded intact through the Pages `FCR_API` service binding using a compatible half-duplex Request body; a 503 on that request is not a successful approval. This is source-defined until both the Pages and API deployments, Supabase authorization flow, and protected runtime are independently observed. Never weaken Cloudflare Access or founder session boundaries to make the flow pass.

The Deploy workflow file must remain parseable on main at all times. A workflow that GitHub rejects as invalid blocks the entire production dispatch path before any authority-gate step can run, so file-level validity on the target branch is itself one of the deployment targets this document tracks.


## Production credential diagnostic boundary

The diagnostic workflow may inspect the production deployment credential only after a founder dispatch supplies an exact current main SHA. It checks out and re-observes that SHA before invoking the checked-in read-only diagnostic. Pull-request code is excluded from the credential path. Its fingerprint/verdict receipt distinguishes the value GitHub resolves from remembered rotation history without revealing a secret or authorizing deploy, secret mutation, Pages publication, Worker promotion, or production acceptance.

## Live exact-SHA proof propagation window

Worker Reconcile retries its exact-SHA API proof for about four minutes, and production Deploy waits read-only (up to about four minutes) for `api.foundercontrolroom.org/version` to report the exact deployed SHA before its unchanged fail-closed health, identity, SHA and grant checks. Two successful Reconcile deploys failed the earlier ~60-second window while the custom domain still served the prior version; minutes later both origins served the exact SHA. The wait proves nothing on its own.


### JussPay commerce observations (source candidate)

`wrangler.worker.toml [secrets].optional` declares `JUSSPAY_RECEIPT_INGEST_KEY` as an optional server-held credential, never a public variable or boot requirement. The `/ingest/jusspay-receipts` route fails closed without the credential; it records redacted payment observations only, not charge, fulfillment or release authority. Source configuration is not proof of a deployed credential or receipt delivery.


### Firecrawl public-source observation (inactive candidate)

`wrangler.worker.toml` must declare FCR_FIRECRAWL_API_KEY only in the optional server-held secret registry, keep FCR_FIRECRAWL_ENABLED and FCR_FIRECRAWL_MONITOR_ENABLED false until approved activation, and never treat configuration as proof of deployed credentials, receipt persistence, provider acceptance, or publication authority. The existing Worker cron can invoke the bounded daily monitor only when both enablement flags are true; it shares the manual path's durable per-target daily claim. No new production schedule, credential or deployment is established by this source change. Runtime evidence and an approved activation are required before promotion.

## Operations dashboard optional runtime bindings (source candidate)

The founder-only operations dashboard reads explicitly scoped provider data on demand. `wrangler.worker.toml` declares 30 optional operations bindings; none becomes a boot-required credential or plaintext assignment. Runtime authorization and exact-revision live evidence are separate gates. The alias Worker has a dedicated preview configuration; no production routing or deployment is authorized by its passing build. See [operations integration acceptance](../OPERATIONS_INTEGRATION.md) for provider scope and completion requirements.

### Whop commerce ingress

The canonical `founder-control-room` API Worker is the only intended runtime target for the Whop commerce witness route `POST /webhooks/whop/fcr/payments-succeeded`. The provider signing value is held as the Worker secret `FCR_WHOP_WEBHOOK_SECRET`; it is not a Pages variable, browser secret, GitHub Actions substitute, or product-wide credential.

Repository declaration, route mounting, and exact-head CI are source/configuration evidence only. Production activation additionally requires provider-side Whop webhook registration, observed Worker secret-name presence, the additive external-commerce migration, at least one valid signed delivery/readback, and separate browser/runtime evidence for any checkout-return claim. No Whop provider state may be inferred from source configuration alone.

The Deploy and Worker Reconcile authority gates run the focused proof-access tests and an unauthenticated, read-only preflight against the fixed canonical API `/health`, API `/version`, and public Pages `/version` endpoints. Explicit HTTP 401/403, redirects, and HTTP 200 without the canonical service identity stop promotion before mutation; transport failures and other response codes are `UNVERIFIED`, not runtime proof, and retain the existing approved recovery path. No credentials are forwarded, redirects followed, or response bodies retained. Mandatory post-deploy exact-SHA, health, identity, disabled-grant and approval checks remain unchanged. A preflight result is not deployment authority or proof that a historical 403 has been resolved.

## Founder Proof Audit and public information routes — source candidate

The October 29, 2026 branch records the historical Shopify offer at $99 USD, SKU `FCR-PROOF-AUDIT-99`. Both slash variants of `/products/founder-proof-audit` belong to Pages ASSETS, along with the extensionless information paths `/about`, `/services`, `/faq`, `/support`, and `/delivery` after `.html` normalization. The inquiry-only page does not enable checkout or assert current offer availability, verified payment or delivery. The earlier wrong-store Shopify redirect observation remains historical; current provider and browser readback, exact-head checks and separate authorized deployment/theme activation remain required. Existing API routing and founder authentication are unchanged.

## SYNC relay deployment truth boundary — 2026-12-05 candidate

`public/_worker.js` is the FCR Pages relay boundary for SYNC telemetry. It must reject snapshots whose aggregate counters are missing, negative, or non-integer, and it must reject `VERIFIED` runtime state without a full Git SHA and build identity. The browser must clear prior telemetry on relay failure rather than preserve stale evidence, while a real measured zero remains a valid zero.

Deploying this source does not prove the SYNC service is current or healthy. Production verification still requires the applicable exact FCR release identity plus a fresh provider/runtime readback of the SYNC relay; a source check, preview, or cached prior snapshot cannot upgrade unknown telemetry to verified.

### JBH receipt receiver credential — current integration boundary

`JBH_RECEIPT_INGEST_TOKEN` remains required by the fail-closed `/ingest/hair-commerce-receipts` receiver before feature activation. Under the current Path B secret registry it is optional for Worker boot/deploy. This source declaration cannot prove sender credential parity, a deployed receiver, database readiness or one sanitized sender-to-ledger receipt; those require separate exact-runtime evidence.

## Account-bound Pages entry — PR #784 source candidate

In this source candidate, the public homepage and `/welcome` would remain public. Direct document requests under `/control-room`, `/founder-onboarding`, `/member` and `/app` would require a successful identity response from the appropriate FCR_API session endpoint (`/auth/me`, `/auth/member/me`, or `/workspace/me`) with verified role. Missing or rejected sessions would return to welcome; malformed or unavailable identity evidence would fail closed. Session rotation must reach the browser before the protected page is retried, and protected documents must carry private/no-store headers. Static code is not account data; backend routes still enforce their own ownership and role checks. No live Cloudflare, Chief Access, Supabase enrollment or deployment is established by source changes or synthetic tests.

### FCR front-door exact runtime witness

Anonymous browser recovery must independently verify the public Pages `/health` service identity and both public Pages and API `/version` JSON service and exact `gitSha` fields without redirect substitution. Only bounded status and boolean evidence is projected into the existing recovery receipt. This does not alter any Access application, bypass policy, provider authority, or deployment configuration; live proof requires an executed current-head recovery check.

## Friend provider-backed runtime — disabled by default (candidate)

The canonical `wrangler.worker.toml` declares `FRIEND_MODELS_ENABLED = "false"`, `FRIEND_LIVE_REQUEST_BUDGET_USD = "0"`, and `FRIEND_LIVE_DAILY_BUDGET_USD = "0"`. `FRIEND_RUNTIME_PROVIDERS` lists OpenAI, Anthropic and Perplexity; the optional Perplexity credential is a server-held secret name, not a public variable or a boot requirement. The source configuration does not authorize provider calls, spending or deployment. Separate founder approval and exact deployed runtime evidence are required before claiming activation.

### FCR active Worker proof

The FCR launch tracker can read the active production Worker through the optional server-only `FCR_WORKER_DEPLOYMENT_READ_TOKEN`. Scope it to read the canonical account and Worker verification endpoints only; do not reuse the Builds or release-deploy token. Keep public API and browser verification separate. Missing access leaves this tracker signal unknown; it is not a deployment prerequisite or authority.

### SignalLoop review handoff

The SignalLoop review ingress binding belongs only to the FCR Worker’s optional feature-secret registry. After both exact releases and their scoped bindings are independently verified, a repeated permitted test handoff must yield one unassigned review draft, not a provider publication.


### Production Supabase connection preflight

The protected Deploy workflow runs synthetic Supabase URL regression tests in a separate step that does not receive the database secret. The subsequent configuration step checks the real session URL on port 5432 without logging it or connecting to the database. It rejects unresolved host placeholders, known encoded password placeholders, control characters, malformed login encoding, and literal fragment markers. The migration ledger, migration preview, deployment approval, and live readback still run separately.


## December 17, 2026 — failure receipt on the protected Deploy lane (candidate)

When the database preflight fails, Worker, Pages, and smoke checks may be skipped. The rollback receipt must distinguish those skips from the failing step and omit credential values. This source-only repair neither changes the targets nor deploys or rolls back any Worker or Pages project.


## December 20, 2026 — GitHub repository-provider runtime target

The `founder-control-room` Worker GitHub repository adapter requires `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` together. `GITHUB_TOKEN` remains a local/development fallback and is not a production runtime credential. These are demand-driven provider credentials, separate from the Worker boot-secret registry: a healthy Worker startup does not prove that GitHub repository operations can authenticate.

The December 20, 2026 read-only Cloudflare binding-name/type observation found `GITHUB_APP_ID` present and `GITHUB_PRIVATE_KEY` and `GITHUB_TOKEN` absent. This is a dated provider observation, not proof of request-level failure or current deployment/source identity. No credential values were read or changed. Production readiness remains blocked until the complete App credential pair is provisioned through the authorized Cloudflare secret path and provider authentication plus exact Worker version identity are independently verified.

### Protect Me source registration

A new signed security event ingress may be mounted by the authorized FCR Worker only after exact target deploy and independent Cloudflare readback. Adding a route, optional binding or attack-policy JSON is not a deployed endpoint, protection verification or founder approval.

## December 28, 2026 — membership terms Pages source target

The terms document in PR #1448 is a Pages asset candidate, not a new API Worker or a new deployment target. The existing target, routing and service-binding authority remain unchanged; source tests are not proof of current Cloudflare configuration or public access. Verify the exact approved Pages commit and route independently after the protected release. This review-only document does not authorize paid membership, customer consent, legal clearance, checkout activation or provider changes.
