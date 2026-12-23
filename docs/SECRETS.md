# GitHub Actions Secrets and Cloudflare Bindings Registry

## Builds credential scope diagnostic (candidate)

The read-only Builds credential-scope diagnostic rechecks the immutable dispatch SHA inside each credential-classification step (repository/organization and production environment). The GitHub ref lookup excludes the Builds token from its environment; stale or unreadable refs stop classification. This does not verify or replace a provider credential or authorize deployment.

## December 13, 2026 — Wrangler-safe optional feature inventory (candidate)

Cloudflare Wrangler validates `[secrets].required` in `wrangler.worker.toml`, but rejects an active `[secrets].optional` key. This candidate keeps optional, name-only feature metadata as **commented TOML lines** (starting `# optional = [`). Repository-owned registry and var/secret collision checkers explicitly restore those comments for validation. They continue to treat every feature credential as optional and never read its value. Nothing here proves provider provisioning, a passing production deployment, or feature activation.

## FCR tracker proof credentials

`FCR_PRODUCTION_QA_ACCOUNTS_JSON` is a GitHub Actions **production environment secret** used only by the protected manual exact-main critical-journeys test. It holds credentials for already-approved synthetic founder and paid-member fixtures, the member's seeded project ID, and an already-authorized QA-only Cloudflare Access credential for the private dashboard. It is not a personal founder or customer credential, general Access bypass, deploy credential, Worker binding, or PR secret. Never put its value in source, logs, browser captures, artifacts, or chat. See [Proof Engine V1](PROOF_ENGINE_V1.md) for the fixture fields and scope. Listing the name does not verify that the secret is present or that production journeys passed.

`FCR_WORKER_DEPLOYMENT_READ_TOKEN` is a separate optional Cloudflare **Worker runtime secret** for the tracker’s read-only production deployment observation. It reads only the canonical domain, active deployment and version metadata. Do not reuse a Git Builds or deploy credential. Missing access or a missing exact version tag leaves deployment proof unverified.

## December 4, 2026 — isolated MCP reads and Cloudflare Access diagnostic

`FCR_TRUTH_COMPASS_READ_TOKEN` and `FCR_SOLCONTINUITY_READ_TOKEN` are **optional, server-held Worker secrets** for the dedicated read-only Truth Compass and SolContinuity bridges declared in `wrangler.worker.toml`. Each token is project-scoped and must not reuse the portfolio-wide `FCR_REMOTE_MCP_READ_TOKEN`. Declaring either secret name in source is desired state only; it does not prove the secret is provisioned, valid, accepted by the upstream service, or exercised by production.

`FCR_CLOUDFLARE_ACCESS_READ_TOKEN` is a **GitHub Actions secret name**, not a Worker variable or browser credential. The main-only Cloudflare Access policy-readback workflow uses it with the configured Cloudflare account id for bounded read-only provider inspection. Keep the value out of source, logs, receipts, artifacts, client bundles, and chat. Secret presence alone does not prove provider validity or a successful Access readback.


## November 2, 2026: prior verification is not revoked by a new input-shape failure

**Founder-reported history:** The GitHub App credential was verified approximately 2–3 months before November 2, 2026. This is preserved as a historical report, not independently reproduced App authentication on the present workflow. An exact dated provider issuer receipt for that prior verification has **not** been recovered in this scoped audit; do not fabricate one.

**Directly observed:** Scheduled FCR portfolio sync run [41399356574](https://github.com/jussray/founder-control-room/actions/runs/41399356574) failed November 2 while normalizing the *effective* `APP_PRIVATE_KEY` with `APP_PRIVATE_KEY_SHAPE_INVALID:unknown`. The key was **present but not recognized as a supported RSA private-key transport**. The job stopped before GitHub App provider authentication; it did not establish that the previously verified App/key was revoked, expired, or rotated incorrectly. The November 1 founder-only shape diagnostic already reported unknown transport, independently of this later run.

**Binding provenance:** The scheduled job specifies `environment: production`, and GitHub Actions uses an environment-scoped secret over a same-named repository secret. Consequently, an old production environment binding could override a more recently updated repository secret; *existence of duplicate secret names and their update dates remain unverified*. The workflow cannot know the originating scope from the injected value, and must not invent one. A syntactically base64-like input alone does not prove valid PEM, DER, issuer identity, or whether it was the key previously verified.

**Action gate:** An authorized GitHub administrator reviews metadata (not secret values) for `APP_ID` and `APP_PRIVATE_KEY` under **Settings → Environments → production → Environment secrets** and **Settings → Secrets and variables → Actions**, including name, update timestamp, and which scope should be authoritative. Do not copy values into code, logs, chat, public issues, or receipts. Do not rotate solely for an input-format failure. Where a fresh secret-safe shape witness is necessary, the existing `.github/workflows/github-app-secret-shape-diagnostic.yml` accepts **only** an actual `jussray` account comment on issue #418, bound to the exact current main SHA and an auditable approval reference; do not simulate that founder identity or trigger it from an untrusted PR.

**Evidence taxonomy:** `historical_user_report` and `observed_current_workflow_shape_failure` are distinct. An unverified secret binding or failed mint leaves provider credential validity **unknown**, not invalid. Candidate PR #988 records `mintStepOutcome`, `bindingOrigin:UNKNOWN_FROM_WORKFLOW`, and `providerCredentialValidity:NOT_EVALUATED_BY_THIS_RECEIPT` when pre-receipt workflow failure occurs.

---


## November 1, 2026: bounded GitHub App transport reconciliation

The existing PR #986 reconciles bounded private-key wrapper parsing against current main without replacing a protected secret, changing GitHub App installation grants, or asserting production repair. On the November 1 exact-main founder-only diagnostic, the production binding was present and the App ID numeric, but the runtime key transport was classified as unknown; this is evidence of failed parsing, not evidence that the secret was missing or recently replaced. Protected-value scope and provider identity remain independent gates. No inherited historic CI or Playwright result authorizes a merge or release.


## Cloudflare Logpush workflow secrets

These names are used only by the founder-gated Logpush workflow. Values must remain in GitHub/Cloudflare secret planes and must never be committed, printed, or copied into documentation.

| Secret | Purpose |
| --- | --- |
| `CLOUDFLARE_LOGPUSH_READ_TOKEN` | Dedicated Cloudflare credential for non-mutating Logpush job inspection. |
| `CLOUDFLARE_LOGPUSH_WRITE_TOKEN` | Separate Cloudflare credential allowed to create/update the bounded Logpush job during an approved manual apply. |
| `CLOUDFLARE_LOGPUSH_DESTINATION_CONF` | Provider-held destination configuration for the Logpush job; treat the entire value as secret because it may contain endpoint credentials. |

`CLOUDFLARE_ACCOUNT_ID` remains the account selector. Secret-name documentation proves only the expected binding names; it does not prove a value is configured, valid, authorized, or currently present in GitHub or Cloudflare.

This repository has four separate configuration planes:

1. **Cloudflare Pages build settings** for the static frontend.
2. **GitHub Actions secrets** used by repository workflows.
3. **Cloudflare Worker runtime bindings** used by the surviving `founder-control-room` API Worker.
4. **GitHub Copilot Agents secrets** available to the Copilot cloud agent development environment, not automatically to ordinary Actions jobs or Cloudflare Workers.

A value configured in one plane does not automatically exist in another. Never copy secret values into repository files, PRs, logs, screenshots, or chat.

### Slack secret scope (candidate integration, not live)

The founder-reported GitHub Agents secret name `slack` becomes environment variable `SLACK` (GitHub secret names are case-insensitive). Its **value, credential type, and repository access have not been independently verified**. Copilot's Agents secret is not a Cloudflare Worker binding and does not provide runtime notification delivery. No production Slack secret has been provisioned by this source change.

`src/security/incidentEscalation.ts` accepts an explicitly provided `SLACK_WEBHOOK_URL`, or a runtime-provided `SLACK` whose content is a Slack incoming-webhook URL or `xoxb-` bot token. Bot delivery additionally requires `FCR_SLACK_CHANNEL_ID` pointing to the authorized FCR channel and checks Slack's JSON `ok` result. Unsupported credential formats, absent channels, and low-severity verdicts fail closed. Webhook destinations are restricted to HTTPS Slack incoming-webhook URLs under `hooks.slack.com/services/` with three path segments; redirects are rejected. This applies to legacy `SLACK_WEBHOOK_URL` as well as the `SLACK` alias, preventing an accidental non-Slack destination from receiving incident details. An HTTP delivery response or a local test does not prove a Slack message appeared in the channel; channel readback is a separate gate. The existing production caller and the actual Cloudflare binding remain unverified. Do not add these as required deployment secrets until the existing runtime path and approved credential are independently proven.

The existing `sauce-source-guard.yml` now includes **Slack agent secret readiness (no message sent)** on trusted `main` manual dispatch only (not on routine pushes while the Actions secret is absent). This job reads the GitHub **Actions** secret `SLACK`, not Copilot Agents credentials. If it is an `xoxb-` bot token, it calls Slack's read-only `auth.test` endpoint and reports only the authorization verdict. If it is a Slack incoming webhook URL, the job checks the exact approved URL structure without contacting the webhook; provider acceptance and channel delivery remain **UNVERIFIED**. A missing/unsupported secret or failed bot authentication is an explicit failing gate. No message is sent, and this diagnostic does not install credentials into the FCR production Worker or authorize security escalations.

### PagerDuty routing key (candidate integration, not live)

The incident adapter in `src/security/incidentEscalation.ts` reads the Events API v2 credential from `PAGERDUTY_ROUTING_KEY`. The legacy `PAGERDUTY_INTEGRATION_KEY` remains a fallback for existing private runtimes; the routing-key name takes precedence when both exist. This is a **PagerDuty Events API integration/routing key**, not a PagerDuty REST API token. Only high/critical meaningful security verdicts qualify for a trigger. Code changes never copy the secret value to source, logs, or test fixtures.

The `founder-control-room` API Worker is the canonical FCR runtime defined in `wrangler.worker.toml`, not the `chief-ai` Worker or the browser Pages frontend. No `wrangler.worker.toml` secret-registry change is needed to read a provider-held Worker secret at runtime. The provider-held binding, authenticated security-event caller, and bounded real delivery must still be independently verified before activation. GitHub Actions secrets are scoped to workflows and do not automatically appear in Workers. The connected Cloudflare account readback on 2026-11-17 found no PagerDuty-named secret binding on either the `founder-control-room` or `chief-ai` Worker. It **did** find a `secret_text` variable on the `founder-control-room` **Pages** project in production, with a name ending in a space: `PAGERDUTY_ROUTING_KEY ` (note the trailing space inside the code span). This Pages secret is not available to the API Worker, and the name also does not exactly match `PAGERDUTY_ROUTING_KEY`. Its value was not retrieved or copied. Keep the Pages secret untouched; install the intended key using the exact name on the `founder-control-room` API Worker through an approved secure channel, then verify name-only binding readback and authenticated event delivery. The saved GitHub Actions secret is not proof of runtime binding or PagerDuty delivery. Do not claim live incident delivery from code tests, secret-name registration, or a successful source build alone.

Cloudflare dashboard token **display names are operator labels, not execution bindings**. A label such as `founder-control-room build token` does not prove which GitHub secret or workflow consumes that credential. For operational truth, use the exact GitHub secret name referenced by the current workflow plus a successful provider verification/readback receipt. If either is missing, the binding is unknown.

## Cloudflare Pages

Pages serves the browser frontend at `foundercontrolroom.org` and requires no application secrets.

```text
Build command: npm run build:pages
Build output directory: dist-pages
Production branch: main
```

The output includes `public/_worker.js`, which forwards missing routes and browser mutations to `https://api.foundercontrolroom.org`. Do not place provider credentials in Pages variables or static assets.

## GitHub Actions secrets

Set these in **GitHub → Settings → Secrets and variables → Actions**, using the `production` environment where required by the workflow.

Secrets marked required cause the named workflow job to fail if absent.

GitHub Actions secret names must not use the reserved `GITHUB_` prefix. The trusted GitHub App workflows therefore store the App credentials as `APP_ID` and `APP_PRIVATE_KEY`, then map them into the server/runtime environment names `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` inside the job. Those internal environment names remain the provider contract and are intentionally unchanged.

The GitHub App **Client ID is not used** by the current installation-token witness or governance-reconciliation path. Keeping a separately stored Client ID is harmless, but it is not a substitute for the numeric App ID or the App private-key PEM and should not be treated as proof that the trusted App path is configured.

### Expo mobile robot (`fcr`)

| Secret | Required by | Description |
|---|---|---|
| `EXPO_TOKEN` | `mobile-store-readiness.yml` / `expo-robot-readiness` on trusted `main` push or manual dispatch | Expo robot access token for the existing FCR mobile app. The job uses `environment: expo-mobile` and passes this secret only to Expo authentication. Store under GitHub Actions repository secrets or the `expo-mobile` environment as appropriate, not only Copilot Agents; a same-name environment secret takes precedence. Never put the value in source, logs, screenshots, or chat. |

The token check runs `eas whoami` without initiating a native build. An optional manual Android preview additionally requires an existing linked EAS `projectId` and the three public runtime variables (`EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_FCR_ORIGIN`). A configured secret name or successful JavaScript export is not proof of EAS provider authentication, a signed build, or device readiness.

### GitHub App authority

| Secret | Required by | Description |
|---|---|---|
| `APP_ID` | `portfolio-evidence-sync.yml`, `portfolio-actions-audit.yml`, `deterministic-review-core-advisory.yml` trusted witness publication, `github-app-secret-shape-diagnostic.yml` read-only production shape diagnostic, and FCR governance reconciliation | Numeric GitHub App ID for the installed Founder Control Room App. The portfolio workflows read `secrets.APP_ID` directly; the trusted witness paths map it to `GITHUB_APP_ID`. |
| `APP_PRIVATE_KEY` | `portfolio-evidence-sync.yml`, `portfolio-actions-audit.yml`, `deterministic-review-core-advisory.yml` trusted witness publication, `github-app-secret-shape-diagnostic.yml` read-only production shape diagnostic, and FCR governance reconciliation | RSA private key for the same GitHub App, in one of the transport shapes accepted below. The portfolio workflows read `secrets.APP_PRIVATE_KEY` directly; the trusted witness paths map it to `GITHUB_PRIVATE_KEY`. Never log or expose the value. |

`APP_ID` and `APP_PRIVATE_KEY` must identify the same installed App. The read-only `github-app-secret-shape-diagnostic.yml` proves only local credential transport/PEM/RSA shape and explicitly performs no provider authentication or issuer readback. For workflows that claim provider proof, success must separately establish that both mapped runtime values were usable and that provider readback reports the expected App issuer; secret-name presence or a green shape diagnostic alone is not provider proof.


#### November 4, 2026: parser parity is not credential proof

Trusted GitHub App workflows refer to `secrets.APP_PRIVATE_KEY` in jobs declaring `environment: production`. That source reference does not independently prove whether an environment-level or repository-level value was supplied at execution time; GitHub environment secrets take precedence over same-named repository secrets. PR #1061 adds bounded DER, headerless-PEM and collapsed-PEM parsing without changing the secret's name, value or scope. The read-only diagnostic reported `transport_class=unknown`, `pem_boundary=false`, and `rsa_parse=false` for one effective runtime value. This proves local parsing failed for that invocation, **not** that the originally configured GitHub App key was never installed, became defective, or needs rotation. Verify source/scope provenance and App issuer separately before proposing any credential mutation. Never expose key material in logs, source, issues, artifacts or chat.

#### Secret scope precedence

Set these secrets in the scope the consuming job actually reads. `portfolio-evidence-sync.yml`
and `portfolio-actions-audit.yml` both declare `environment: production` and reference
`secrets.APP_ID` / `secrets.APP_PRIVATE_KEY`. When a name exists both in the `production`
environment and at repository or organization scope, GitHub supplies the **environment-level**
value. Replacing a same-named repository secret therefore does not change what those jobs see.

Before attributing a repeated failure to an unchanged value, read back secret **name and
`updated_at` metadata** — never contents — for both scopes and compare against the failing job's
start time. Only a replacement in the scope the job reads, made before that job started, can have
reached it.

#### Portfolio evidence sync: App key not yet recognized

Recorded 2026-10-31; **last re-observed 2026-11-11**. This is a dated observation, not current
status: re-read the latest scheduled run before relying on it.

`Juss & Co portfolio evidence sync` fails at its `Normalize key and mint portfolio GitHub App
token` step, so evidence publication and the deployed Playwright proof are skipped and the
uploaded `BLOCKED` receipt is not live proof. Scheduled runs 131 through 138 all failed, the
latest at 2026-11-11T06:40Z on `777aa12b`.

The reported shape facts are `begin=false`, `end=false`, `b64charset=true`,
`escapedNewlines=false`, `multiline=false`.

What that does and does not establish:

- The minting classifier already accepts raw PEM, CRLF PEM, escaped-newline PEM, quoted PEM,
  base64/base64url PEM, base64 DER (PKCS#1 and PKCS#8), and space-collapsed PEM. The failure is
  therefore **not** evidence that support for those shapes is missing.
- `b64charset=true` describes a character set only. It is not proof the stored value is a
  complete key, or valid DER. `derEnvelope` answers that second question directly: see below.
- The founder reports prior replacements of `APP_PRIVATE_KEY`. A failing run does not prove a
  replacement never happened. Stored secret values are deliberately unreadable, and neither this
  repository nor the workflow log establishes the provider-held `updated_at` or which scope was
  changed.
- The specific reason remains **UNKNOWN** pending secret-safe provider-side validation. Do not
  print the value, add a PAT or `GITHUB_TOKEN` fallback, weaken the App-only policy, or treat the
  skipped downstream stages as passing.

Next diagnostic, before requesting another replacement: compare `updated_at` metadata for the
`production` environment secret against any repository-scoped secret of the same name, applying
the precedence rule above. That distinguishes a replacement made after the failing job from a
lower-scope replacement that never reached it.

A corrected secret shape is only the first gate. An installation-token mint, the cross-repository
evidence sync, and the deployed browser proof each still require their own successful receipt.

#### The `derEnvelope` shape fact

A rejected secret used to report only that its characters looked like base64. That cannot
separate a key that is merely misencoded from a value that is not a key at all, which is what
left this incident classified UNKNOWN.

`derEnvelope` supplies that one structural bit. The value is base64-decoded and the decoded bytes
are checked for a well-formed ASN.1 SEQUENCE header whose declared length equals the payload's
own size. Every DER-encoded private key satisfies this; a token, a client secret, random bytes,
and a truncated payload do not.

Read it with `b64charset`:

| `b64charset` | `derEnvelope` | Reading |
|---|---|---|
| `true` | `true` | Decodes to a DER structure. The value is key-shaped; a remaining failure is about the key itself, not the paste. |
| `true` | `false` | Base64-looking but not DER. Consistent with a token, a client secret, or a truncated paste — **not** a private key. |
| `false` | `false` | Not base64 at all. Check for a PEM that lost its header lines, or a wrong value entirely. |

The check is derived and discarded. It emits one boolean and never the decoded bytes, their size,
or any hash, so it stays inside the `reconstructableSecretMetadataLogged: false` contract.

`scripts/mint-portfolio-github-app-token.mjs` and the inline classifier in
`github-app-secret-shape-diagnostic.yml` each implement it. They are deliberately separate copies,
because that workflow holds the production App key and must never execute repository-checked-out
code; `src/lib/__tests__/appPrivateKeyTransport.test.ts` executes the workflow's copy in a sandbox
and asserts both agree on every vector, including this fact.

#### Accepted `APP_PRIVATE_KEY` transport shapes

Secret input fields damage PEM text in predictable ways, so the private key is
normalized before use. `scripts/mint-portfolio-github-app-token.mjs` owns the
minting classifier. `github-app-secret-shape-diagnostic.yml` intentionally embeds
an isolated duplicate rather than importing repository code into its secret-bearing
step. Both implementations must be kept in sync; marker-string contract tests do
not prove behavioral equivalence, so disagreement remains possible.

Accepted shapes, with the `transport_class` each reports:

| Stored value | `transport_class` |
|---|---|
| PKCS#8 or PKCS#1 PEM as issued by GitHub | `raw-pem` |
| PEM with CRLF line endings or surrounding whitespace | `raw-pem` |
| PEM with literal `\n` escapes instead of newlines | `escaped-newline-pem` |
| PEM wrapped in double quotes | `json-quoted-pem` |
| PEM wrapped in single quotes | `single-quoted-pem` |
| Base64 or base64url of the whole PEM | `base64-pem` |
| Base64 of the DER bytes, or a PEM body with its header lines stripped | `base64-der` |
| PEM whose newlines a single-line field collapsed to spaces | `collapsed-pem` |

An empty, non-key, truncated, or non-RSA value still fails closed. A rejected
value raises `APP_PRIVATE_KEY_SHAPE_INVALID:<transport_class>` followed by
boolean shape facts only — whether `-----BEGIN`/`-----END` markers were
seen, whether the character set looked base64, whether literal `\n` escapes
were present, and whether the value was multiline. Length and line counts are not emitted. No substring, hash, or other derivation of
the key material is ever emitted.

A recognized transport proves local parsing only. It is not provider proof: the
App must still be installed for the owner and the installation token must still
be issued.

---

## Supabase

| Secret | Required by | Description |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | Supabase administration workflows | Supabase CLI personal access token where a workflow explicitly requires it. |
| `SUPABASE_DB_URL` | `deploy.yml / supabase-migrate` | Full Postgres connection string used by `supabase db push`. |
| `SUPABASE_SERVICE_ROLE_KEY` | `deploy.yml / worker-deploy`, `reconcile` | Service-role JWT. Never expose client-side. |
| `SUPABASE_PUBLISHABLE_KEY` | `deploy.yml / worker-deploy` | Publishable Supabase key used by server-side auth runtime. |
| `NEXT_PUBLIC_SUPABASE_URL` | deploy and reconciliation workflows | Public Supabase project URL. This does not replace the Worker binding named `SUPABASE_URL`. |

---

## Cloudflare deployment and read credentials

`FCR_CLOUDFLARE_ACCESS_READ_TOKEN` is a **GitHub Actions secret name**, not a Worker variable or browser credential. The main-only Cloudflare Access policy-readback workflow uses it with the configured Cloudflare account id for bounded read-only provider inspection. Keep the value out of source, logs, receipts, artifacts, client bundles, and chat. Secret presence alone does not prove provider validity or a successful Access readback.


| Secret | Required by | Description |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | canonical `founder-control-room` deploy and reconcile workflows | Canonical Worker mutation credential with only the permissions required for the `founder-control-room` Worker. Do not reuse it for the review-email Worker, MCP read proof, or read-only Builds inspection. Both workflows read it from the `production` environment, where a same-name environment secret overrides the repository secret; store it at the level that wins. Both verify it with Cloudflare (`scripts/verify-cloudflare-token.sh`) and fail closed before any Wrangler call. To see which value each scope resolves, run the read-only `Cloudflare Credential Resolution Diagnostic` workflow: it prints presence, length, a 12-hex SHA-256 fingerprint (compare with `printf %s "$TOKEN" \| sha256sum \| cut -c1-12`) and Cloudflare's verify verdicts for the repository scope and the production environment, never the token. Every Deploy/Reconcile run and diagnostic records the resolved value's `sha256_12` fingerprint; observations are appended to `docs/CLOUDFLARE_CREDENTIAL_FINGERPRINT_LEDGER.md`. |
| `CLOUDFLARE_REVIEW_EMAIL_DEPLOY_TOKEN` | `review-email-worker-reconcile.yml` | Dedicated mutation credential for `founder-control-room-review-email`. Keep separate from the canonical Worker deploy token. |
| `FCR_CLOUDFLARE_BUILDS_USER_TOKEN` | `cloudflare-build-diagnostic.yml` | Dedicated user-scoped read credential for FCR Workers Builds/provider-authority diagnostics. Keep separate from deploy tokens. The current workflow maps this exact GitHub secret to `CF_API_TOKEN` in the `production` environment. An environment secret of the same name takes precedence over repository or organization secrets. Check secret-name metadata and update timestamps at both scopes before replacing the effective value. For a non-ASCII or whitespace preflight failure, store only the original provider-issued token, without a Bearer prefix, quotes, assignment, or extra whitespace; do not transform or log the credential. Rerun the authorized exact-main audit after correction. A local shape check is not provider authorization. The credential-resolution workflow includes founder-bound, exact-main shape-only probes at repository and production scope. Compare their classifications before proposing rotation; neither reports the originating secret scope, value, length or fingerprint or authenticates to Cloudflare. A shape-pass does not establish provider validity or Gate 0 authority. |
| `FCR_PRODUCTION_QA_ACCOUNTS_JSON` | `exact-sha-production-journeys.yml` | Protected `production` environment secret for the manually dispatched exact-main browser witness. Use dedicated, distinct synthetic founder and member QA identities and the authorized synthetic member project only. The harness requires the synthetic-only marker and configured project identity. Do not use customer accounts or expose credential values, session material, or account data in source, logs, artifacts, browser assets, or chat. Missing or invalid configuration must block the witness; the name alone proves neither provisioning nor successful production verification. |
| `FCR_CLOUDFLARE_MCP_READ_TOKEN` | `cloudflare-mcp-read-diagnostic.yml` | Dedicated least-privilege API token for the official Cloudflare API MCP bearer-auth proof. The standing probe performs only a fixed `GET /accounts/{account_id}` request. Do not grant Edit/Write permissions and do not reuse the deploy token. |
| `FCR_CLOUDFLARE_ACCESS_READ_TOKEN` | Cloudflare Access read-only verification workflows | Dedicated least-privilege workflow credential for non-mutating Cloudflare Access policy/application readback. This is an Actions-side verification credential, not a Worker runtime binding or deploy token; documenting the name does not prove the secret is configured, valid, or authorized. |
| `LAUNCH72_POLICY_READ_TOKEN` | FCR production GitHub Actions environment only | Optional GitHub credential scoped to this repository. Allow only the reads for current main, check runs, active rulesets and classic branch protection (including repository Administration read where required). Never give it write access or reuse a provider deploy token. Keep `LAUNCH72_PREFLIGHT_ENABLED` off until an authorized live exact-main read succeeds. A documented name proves neither provisioning nor activation. |
| `FCR_REMOTE_MCP_READ_TOKEN` | temporary `/mcp/read` compatibility lane | Dedicated static bearer used only while existing clients migrate to the canonical Supabase OAuth `/mcp` lane. It grants only the server-held project allowlist and the bounded compatibility catalog. Do not reuse a deploy token, provider credential, Supabase service-role key, or founder browser session. Remove this secret after all clients use OAuth. |
| `FCR_TRUTH_COMPASS_READ_TOKEN` | `/mcp/portfolio/truth-compass` | Separate optional static bearer shared only between the FCR Worker and Truth Compass server runtime. It is fixed to the `truth-compass` project and four read-only tools; it never falls back to the portfolio-wide compatibility token. Do not reuse the general remote-read token or any write credential. |
| `FCR_SOLCONTINUITY_READ_TOKEN` | `/mcp/portfolio/solcontinuity` | Separate optional static bearer shared only between the FCR Worker and SolContinuity server runtime. It is fixed to the `solcontinuity` project and the single `fcr_get_current_truth` read tool. It never falls back to the portfolio-wide compatibility token. |
| `CLOUDFLARE_ACCOUNT_ID` | deploy and diagnostic workflows | Cloudflare account ID. |
| `CF_SESSIONS_KV_NAMESPACE_ID` | Worker deployment where enabled | KV namespace identifier for sessions. |
| `CF_FEATURE_FLAGS_KV_NAMESPACE_ID` | Worker deployment where enabled | KV namespace identifier for feature flags. |

The authority boundary is **provider + environment + operation class**, not one token per script. Canonical Worker deploy and canonical Worker reconciliation may share the same production mutation credential because they operate on the same authority surface. The review-email Worker, Workers Builds observer, and MCP read witness remain separate because they have different privilege and evidence boundaries.

For the current MCP read witness, create a token scoped to the Founder Control Room account with the minimum account-read permission required for account details. Do not add Access Edit, Workers Scripts Edit/Write, DNS Edit/Write, or other mutation permissions merely to make the probe green. Installing this token into the running Worker is a separate founder-approved runtime activation; the GitHub diagnostic secret does not automatically become a Worker binding.

A documentation name is never allowed to override current executable workflow truth. When a workflow secret name changes, update this registry in the same repair lane or classify the old entry as historical rather than leaving a once-true name presented as current.

---

## Surviving Cloudflare Worker runtime bindings

Configure these only for the existing **`founder-control-room` Worker**, which serves `api.foundercontrolroom.org` through `wrangler.worker.toml`.

The former `founder-control-room2` Worker was deleted and must not be recreated merely to match historical repository configuration.

| Binding | Type | Requirement |
|---|---|---|
| `SUPABASE_URL` | non-secret variable | Required absolute URL for the Founder Control Room Supabase project. |
| `SUPABASE_SERVICE_ROLE_KEY` | secret | Required server-only service-role credential. |
| `SUPABASE_PUBLISHABLE_KEY` | secret or protected variable | Required publishable Supabase key used by server auth. |
| `FOUNDER_SESSION_ENCRYPTION_KEY` | secret | Required 32-byte base64url key used only by the API Worker to encrypt Supabase credentials stored behind the opaque HttpOnly founder session. Generate it once with a cryptographically secure RNG; do not expose it to Pages or browser code. |
| `GITHUB_WEBHOOK_SECRET` | secret | Required webhook verification secret. |
| `GITHUB_APP_ID` | protected variable | Preferred GitHub authentication path; paired with `GITHUB_PRIVATE_KEY`. This is a Worker/runtime binding name, not the GitHub Actions secret name. |
| `GITHUB_PRIVATE_KEY` | secret | Preferred GitHub authentication path; paired with `GITHUB_APP_ID`. This is a Worker/runtime binding name, not the GitHub Actions secret name. |
| `GITHUB_TOKEN` | secret | Local/development fallback only when the GitHub App pair is absent. |
| `FOUNDER_ALLOWED_ORIGINS` | non-secret variable | `https://foundercontrolroom.org`. |
| `FOUNDER_API_URL` | non-secret variable | `https://foundercontrolroom.org` so auth callbacks return through Pages and are proxied to the API Worker. |
| `FCR_REMOTE_MCP_OAUTH_CLIENT_IDS` | non-secret variable | Comma-separated exact Supabase Auth OAuth client IDs approved to call canonical FCR `/mcp`. Populate only from verified OAuth Apps; an empty value fails closed. |
| `FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP` | non-secret variable | JSON object mapping each exact allowlisted OAuth client ID to the canonical **calling source identity** (`fcr`, `chatgpt`, `work`, `gemini`, `codex`, `claude-code`, `perplexity`, `deepseek`, or `muse`). This identifies who is calling, not the destination peer; a client must be both allowlisted and mapped before it can invoke `fcr_relay_operator`, and the requested target must remain a distinct approved peer. This grants no mutation, merge, deploy, or publication authority. |
| `FCR_SHOPIFY_WEBHOOK_SECRET` | secret | Required Shopify `orders/paid` HMAC signing secret for the FCR first-party commerce ingress. Provider-held; never log or copy its value into proof. |
| `FCR_WHOP_WEBHOOK_SECRET` | secret | Feature-gated (`[secrets].optional`) Whop Standard Webhooks signing secret for `POST /webhooks/whop/fcr/payments-succeeded`. Provider-held in the canonical Worker secret store; checked-in name presence does not prove provider registration, runtime installation, or signed delivery. |
| `FCR_COMMERCE_HASH_SALT` | secret | Required independent server-only salt for privacy-safe FCR Shopify order-reference HMACs. This marker creates no Shopify authority. |
| `FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON` | secret | Scoped, revocable, fail-closed automation grant. |
| `FOUNDER_SIGNAL_ENGINE_MCP_TOKEN` | secret | Dedicated MCP bearer token. This is not an OpenAI API key. |
| `ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL` | secret | Private approved Zapier Catch Hook URL. |
| `FOUNDER_SIGNAL_ENGINE_HOOK_TIMEOUT_MS` | protected variable | Optional bounded provider timeout. |
| `FOUNDER_REVIEW_EMAIL_INGRESS_SECRET` | secret | Shared only with the review-email Worker when that route is activated. |
| `N8N_FOUNDER_CONTENT_WEBHOOK_URL` | secret | Required private production webhook URL for the governed Founder Content n8n workflow. Source presence does not prove a live n8n deployment. |
| `N8N_FOUNDER_CONTENT_BEARER_TOKEN` | secret | Bearer credential paired only with the governed Founder Content production webhook. |
| `N8N_FOUNDER_CONTENT_EXPECTED_WORKFLOW_FINGERPRINT` | secret | Exact SHA-256 workflow fingerprint that binds FCR to the published n8n workflow identity. |
| `N8N_FOUNDER_CONTENT_IDENTITY_HMAC_SECRET` | secret | HMAC secret used to verify challenge-bound n8n runtime identity receipts. |
| `REPOSITORY_INGEST_SECRET` | secret | Optional repository-verification ingest credential. |

The Founder Content n8n source lane is Buffer-only and schedule-only. `N8N_FOUNDER_CONTENT_ENABLED=true` is source intent, not runtime proof. A production claim requires exact-main deployment, provider-held secret-name readback, exact `fcrFounderContentV1` workflow fingerprint and n8n `2.32.6` identity, plus provider-native Buffer readback. n8n acceptance never establishes final publication truth.


Generate `FOUNDER_SESSION_ENCRYPTION_KEY` as exactly 32 random bytes encoded as unpadded base64url, for example:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Store the generated value in the GitHub `production` environment as `FOUNDER_SESSION_ENCRYPTION_KEY`. The authorized deploy workflow requires that secret name and passes it to Wrangler as the surviving API Worker's secret binding. The value still belongs only in server-side secret planes, never Pages/browser configuration. Source wiring proves the required name and transport, not that the live provider currently has a valid value. After installation, verify only binding-name presence and an opaque-session login flow; never print or copy the secret value into evidence.

The existing provider-held OpenAI key reference remains:

```text
zapier-founder-signal-engine
```

Do not reuse it as `FOUNDER_SIGNAL_ENGINE_MCP_TOKEN`, and do not rotate or recreate it to repair a Cloudflare binding problem.

After configuration, capture:

1. exact source SHA;
2. successful Worker deployment ID and conclusion;
3. binding-name read-back without values;
4. direct API `/health` response;
5. Pages-proxied `/health` response;
6. MCP probe receipt and explicit Zapier run ID when the bridge is tested.

---

## Deploy

| Secret | Required by | Description |
|---|---|---|
| `DEPLOY_URL` | `deploy.yml / smoke-test` | Set to `https://api.foundercontrolroom.org` with no trailing slash. |
| `FOUNDER_SESSION_ENCRYPTION_KEY` | `deploy.yml / authority-gate`, `deploy.yml / worker-deploy` | Required GitHub `production` secret. The gate requires its presence and the Worker runtime enforces the 43-character unpadded base64url / 32-byte key contract. Wrangler installs it as a Worker secret; never log or expose the value. |
| `FOUNDER_SIGNAL_ENGINE_MCP_TOKEN` | authority gate and Worker deploy | Must match the encrypted value installed in the surviving Worker. |
| `ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL` | authority gate and Worker deploy | Must match the approved private provider hook installed in the Worker. |
| `ZAPIER_CATCH_HOOK_URL` | `deploy.yml / proof-of-ship` | Dedicated Catch Hook for verified allowlisted release payloads; do not reuse the Worker bridge hook. |
| `PROOF_OF_SHIP_STEERING_GRANT_ID` | `deploy.yml / proof-of-ship` | Revocable standing-policy identifier that explicitly activates scheduled publication; suggested value: `proof-of-ship-publish-v1`. |

The proof-of-ship Catch Hook is intentionally separate from `ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL`. The deployment workflow fails closed when the dedicated hook or `PROOF_OF_SHIP_STEERING_GRANT_ID` is absent, and it sends a payload only after exact-SHA and Supabase proof pass. Configure the downstream Zap according to `docs/founder-signal-engine/proof-of-ship-publish-contract.md`; do not put the hook URL or grant value in repository code or Cloudflare bindings.

---

## Reconciliation

| Secret | Required by | Description |
|---|---|---|
| `RECONCILE_SHARED_SECRET` | reconciliation endpoints and peer services | Strong random token of at least 32 characters shared only with approved peers. |

### Generating `RECONCILE_SHARED_SECRET`

```bash
openssl rand -hex 32

node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Never commit, log, or expose this value through a `NEXT_PUBLIC_*` variable.

---

## Full configuration checklist

### Cloudflare Pages

```text
[ ] Build command = npm run build:pages
[ ] Build output directory = dist-pages
[ ] Production branch = main
[ ] foundercontrolroom.org custom domain points to the Pages project
```

### GitHub production environment

```text
[ ] SUPABASE_DB_URL
[ ] SUPABASE_SERVICE_ROLE_KEY
[ ] SUPABASE_PUBLISHABLE_KEY
[ ] FOUNDER_SESSION_ENCRYPTION_KEY (32 random bytes, unpadded base64url; supplied to Worker deploy)
[ ] NEXT_PUBLIC_SUPABASE_URL
[ ] GITHUB_WEBHOOK_SECRET
[ ] APP_ID (numeric Founder Control Room GitHub App ID)
[ ] APP_PRIVATE_KEY (matching GitHub App private-key PEM)
[ ] CLOUDFLARE_API_TOKEN for canonical founder-control-room mutation only
[ ] CLOUDFLARE_REVIEW_EMAIL_DEPLOY_TOKEN for founder-control-room-review-email only
[ ] FCR_CLOUDFLARE_BUILDS_USER_TOKEN for read-only FCR Workers Builds inspection
[ ] FCR_CLOUDFLARE_MCP_READ_TOKEN for official Cloudflare API MCP GET-only provider proof
[ ] CLOUDFLARE_ACCOUNT_ID
[ ] CHIEF_CLOUDFLARE_ACCESS_CLIENT_ID when Chief Access recovery or the trusted Chief runtime witness is activated; name presence here does not prove configuration
[ ] CHIEF_CLOUDFLARE_ACCESS_CLIENT_SECRET when the trusted Chief runtime witness is activated; never expose the value
[ ] CLOUDFLARE_ACCESS_CLIENT_ID only as the documented backward-compatible client-ID alias for Chief Access recovery or runtime witness when the Chief-specific name is absent
[ ] CLOUDFLARE_ACCESS_CLIENT_SECRET only as the documented backward-compatible runtime-witness alias when the Chief-specific name is absent
[ ] DEPLOY_URL=https://api.foundercontrolroom.org
[ ] FOUNDER_SIGNAL_ENGINE_MCP_TOKEN
[ ] ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL
[ ] ZAPIER_CATCH_HOOK_URL for scheduled proof-of-ship publication
[ ] PROOF_OF_SHIP_STEERING_GRANT_ID for scheduled proof-of-ship publication
[ ] RECONCILE_SHARED_SECRET where enabled
```

The client-ID names above are shared recovery/runtime-witness selectors; the client-secret names are runtime-witness-only authentication material. This source registry does not assert that any corresponding secret exists in the protected `production` environment. Recovery and trusted witness paths must fail closed when their required selector or credential material cannot be resolved.

### `founder-control-room` Worker

```text
[ ] SUPABASE_URL
[ ] SUPABASE_SERVICE_ROLE_KEY
[ ] SUPABASE_PUBLISHABLE_KEY
[ ] FOUNDER_SESSION_ENCRYPTION_KEY (32 random bytes, unpadded base64url)
[ ] GITHUB_WEBHOOK_SECRET
[ ] GITHUB_APP_ID + GITHUB_PRIVATE_KEY
[ ] FOUNDER_ALLOWED_ORIGINS=https://foundercontrolroom.org
[ ] FOUNDER_API_URL=https://foundercontrolroom.org
[ ] FCR_SHOPIFY_WEBHOOK_SECRET (provider-held Shopify HMAC secret)
[ ] FCR_WHOP_WEBHOOK_SECRET (provider-held Whop Standard Webhooks signing secret)
[ ] FCR_COMMERCE_HASH_SALT (independent server-only order-reference HMAC salt)
[ ] FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON
[ ] FOUNDER_SIGNAL_ENGINE_MCP_TOKEN
[ ] ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL
[ ] FOUNDER_REVIEW_EMAIL_INGRESS_SECRET when email intake is active
[ ] N8N_FOUNDER_CONTENT_WEBHOOK_URL
[ ] N8N_FOUNDER_CONTENT_BEARER_TOKEN
[ ] N8N_FOUNDER_CONTENT_EXPECTED_WORKFLOW_FINGERPRINT
[ ] N8N_FOUNDER_CONTENT_IDENTITY_HMAC_SECRET
[ ] REPOSITORY_INGEST_SECRET when repository ingest is active
```

---

## FCR Actions Mail Audit (read-only, inactive until enabled)

The existing PR #965 includes `.github/workflows/actions-mail-audit-monitor.yml` as a **repository-owned** hourly schedule. Its job executes only on trusted `main` when the repository **variable** `FCR_GMAIL_AUDIT_ENABLED` is explicitly `true`. This is a future activation requirement, not proof that a Gmail grant, secret value, schedule, mailbox read, or production monitoring exists. The associated PR contract tests run separately without production credentials.

The following five **dedicated** Actions secrets are referenced by the monitor. Names may be present in source even if no secret exists at GitHub. Each mailbox grant must be separately authorized with the Gmail `gmail.readonly` scope. Never substitute an existing Gmail send/reply token, copy ChatGPT connector credentials, or print protected values.

| Secret | Referenced by | Requirement / boundary |
|---|---|---|
| `FCR_GMAIL_AUDIT_CLIENT_ID` | `actions-mail-audit-monitor.yml` | Dedicated Google OAuth client identity for read-only mail audit; source wiring does not establish an active OAuth grant. |
| `FCR_GMAIL_AUDIT_CLIENT_SECRET` | `actions-mail-audit-monitor.yml` | Protected OAuth client credential; never log, expose in artifacts, or reuse broader Gmail reply authority. |
| `FCR_GMAIL_AUDIT_MAIN_REFRESH_TOKEN` | `actions-mail-audit-monitor.yml` | Protected grant for the named primary notification mailbox, subject to exact Gmail profile verification. |
| `FCR_GMAIL_AUDIT_BIP_REFRESH_TOKEN` | `actions-mail-audit-monitor.yml` | Protected grant for the Se'kret Bip mailbox, with no teen/guardian content export or message mutation. |
| `FCR_GMAIL_AUDIT_RAY_REFRESH_TOKEN` | `actions-mail-audit-monitor.yml` | Protected grant for the named secondary notification mailbox; independently validated profile and read-only scope required. |

A Gmail API query, Google refresh-token exchange, and GitHub Actions branch-head read are distinct proof planes. The adapter scans Gmail metadata and temporarily parses notification content in memory to extract run URLs. It emits only canonical GitHub run links, counts, and state classifications to the GitHub job summary, never raw message bodies or tokens. GitHub API permissions remain `contents: read` and `actions: read`; the monitor cannot repair code, acknowledge incidents, or certify live deployments.

## Complete workflow secret-name coverage

This table covers GitHub Actions secret names that are referenced outside the canonical deploy registry above. A name appearing here documents wiring only; it does not prove that a value exists, is valid, or has sufficient provider permissions.

| Secret | Referenced by | Requirement / boundary |
|---|---|---|
| `RULESET_ADMIN_TOKEN` | `handshake-ruleset-reconciliation.yml` | Protected `founder-signal-engine-review` environment credential for explicitly approved ruleset reconciliation apply only; mapped to the internal `GITHUB_RULESET_ADMIN_TOKEN` environment variable. No value is provisioned by this change. Missing credentials or approval must block apply. Never log or expose its value. |
| `QODO_API_KEY` | `quality-gate.yml` | Optional Qodo workflow-contract integration; the job records missing configuration and keeps required repository gates separate. |
| `SONAR_TOKEN` | `quality-gate.yml` | Optional SonarQube scan credential; scan runs only when both Sonar names are configured. |
| `SONAR_HOST_URL` | `quality-gate.yml` | SonarQube server URL stored in the Actions secret plane because the workflow reads it through `secrets.*`. |
| `NEON_API_KEY` | `neon-pr-branches.yml` | Required for create/delete of PR preview branches when that workflow runs. |
| `SPRITES_TOKEN` | `bip-sprite-founder-dispatch.yml` | Required only for an explicitly founder-approved `execute=true` read-only proof mission on the fixed existing Se’kret Bip Sprite. Not needed for dry-run contract validation. Keep the bearer server-side; never log or expose it. This credential grants no FCR merge, deployment, or user-data access authority. |
| `OPENAI_API_KEY` | `playwright.yml` | Injected only into the E2E harness when configured; do not expose it to browser/static assets. |
| `ANTHROPIC_API_KEY` | `ai-failure-repair.yml` | Provider credential used only by the bounded Claude second-pass repair job in the protected `production` environment. Its presence authorizes no merge, deployment, provider mutation, or publication, and its value must never appear in logs, artifacts, source, or chat. |
| `PERPLEXITY_API_KEY` | `playwright.yml` | Injected only into the E2E harness when configured; do not expose it to browser/static assets. |
| `FCR_PLAYWRIGHT_FOUNDER_BEARER` | `prompt-workflow-router-runtime-proof.yml` | Founder bearer credential used only for authorized deployed-runtime Playwright proof of the prompt workflow router. Keep it workflow-side, never log or expose the value in browser/static assets or receipts. |
| `FCR_OPERATOR_RELAY_OAUTH_TOKEN` | `prompt-workflow-router-runtime-proof.yml` | Dedicated short-lived Supabase OAuth access token for the canonical `POST /mcp` operator-relay witness. It must carry the configured issuer, audience `authenticated`, required scope `email`, an allowed exact `client_id`, an unexpired token subject matching the current Supabase user, and a founder-allowlisted identity. The server-owned portfolio registry defines the maximum project grant; an optional `mcp_projects` claim may narrow that grant but is not required and can never widen it. Do not reuse the founder browser bearer, static `/mcp/read` token, provider API key, deploy token, or service-role credential. Never log or expose the token value in artifacts. |
| `N8N_CONVEYOR_WEBHOOK_URL` | `n8n-conveyor-live-probe.yml` | Required private webhook URL for the founder-approved live conveyor probe. |
| `N8N_CONVEYOR_BEARER_TOKEN` | `n8n-conveyor-live-probe.yml` | Required bearer credential paired with the live conveyor webhook probe. |
| `FCR_JIRA_AUTOMATION_INGRESS_TOKEN` | `jira-work-automation-live-probe.yml` | Required bearer credential for the bounded FCR Jira automation ingress. Never log or expose the value. |
| `FCR_JIRA_AUTOMATION_INGRESS_URL` | `jira-work-automation-live-probe.yml` | Required HTTPS URL for the exact `/ingest/jira-work-automation` production route; name presence does not prove reachability. |
| `JIRA_AUTOMATION_PROBE_ISSUE_KEY` | `jira-work-automation-live-probe.yml` | Protected identifier for the dedicated Jira control issue. It constrains the probe target and is not authority to select arbitrary issues. |
| `CLOUDFLARE_DEPLOY_HOOK_URL` | `pages-production-release.yml` | Required reusable-workflow secret used to trigger the exact-SHA Pages release. |
| `FCR_CLOUDFLARE_REQUEST_TRACER_TOKEN` | `cloudflare-build-diagnostic.yml` | Optional read credential for request-trace enrichment; does not authorize Worker mutation. |
| `FCR_CLOUDFLARE_DNS_INVENTORY_TOKEN` | `cloudflare-build-diagnostic.yml` | Optional read credential for DNS inventory enrichment; does not authorize DNS mutation. |
| `CLOUDFLARE_ACCESS_API_TOKEN` | `fcr-access-front-door-recovery.yml`, `chief-proofmode-access-recovery.yml`, `chief-proofmode-runtime-witness.yml` | Dedicated read credential for Access inspection. It must not inherit admin mutation authority. |
| `CLOUDFLARE_ACCESS_ADMIN_API_TOKEN` | `fcr-access-front-door-recovery.yml`, `chief-proofmode-access-recovery.yml` | Dedicated Access mutation credential used only when the founder-approved repair/apply path is invoked. The runtime-witness workflow must not reference it. |
| `CHIEF_CLOUDFLARE_ACCESS_CLIENT_ID` | `chief-proofmode-access-recovery.yml`, `chief-proofmode-runtime-witness.yml` | Preferred protected Chief Access client identifier shared by bounded recovery selection and the trusted runtime witness. Its documented name is not proof that a value exists. |
| `CHIEF_CLOUDFLARE_ACCESS_CLIENT_SECRET` | `chief-proofmode-runtime-witness.yml` | Preferred protected Chief Access client secret for the trusted runtime witness. Never log, echo, or copy the value into source or receipts. |
| `CLOUDFLARE_ACCESS_CLIENT_ID` | `chief-proofmode-access-recovery.yml`, `chief-proofmode-runtime-witness.yml` | Backward-compatible protected client-ID alias used only if the Chief-specific client-ID name is absent. It is not Access provider-administration authority. |
| `CLOUDFLARE_ACCESS_CLIENT_SECRET` | `chief-proofmode-runtime-witness.yml` | Backward-compatible protected alias used only if the Chief-specific client-secret name is absent. Never expose the value; alias presence alone is not runtime proof. |
| `ANTHROPIC_API_KEY` | `ai-failure-repair.yml` | Required for the workflow's serialized Claude repair pass (`anthropics/claude-code-action`), which runs after Codex's candidate patch and is scoped by the workflow's own STRICT AUTHORITY block to source/product code only — it cannot touch `.github/`, docs, tests, migrations, env files, dependency manifests, provider/deploy authority, secrets, billing, DNS, or auth credentials. |

| `JUSS_AND_CO_SYNC_TOKEN` | `juss-and-co-status-sync.yml` | Optional delivery credential for the bounded Juss & Co status-sync lane. When absent, the workflow is receipt-only and must perform no target-repository write. When configured, scope it only to the intended status target repository with the minimum contents + pull-request write permissions; never log or expose the value. Documentation proves the name/boundary only, not credential presence or delivery authority. |

### `MODEL_API_KEY`

- Required by the canonical Founder Control Room Cloudflare Worker for the bounded Muse provider adapter.
- Store the value only as a provider-held Cloudflare Worker secret; never commit, print, echo, attach, or include it in proof artifacts.
- Source declaration or documentation proves the required secret name only. Live presence requires a successful provider-side secret-name readback, and successful Council/Muse operation requires a separate authenticated runtime receipt.

## Founder-only operations dashboard (candidate)

All names below are optional provider-held Worker bindings, not evidence of installed credentials. Configure only after explicit scope approval; no values in Git or browser assets. Use separate read-only identities; do not reuse publishing, deploy, or ChatGPT connection credentials. See [Operations integration acceptance](OPERATIONS_INTEGRATION.md) for scopes, bounds and required runtime evidence.

- `FCR_OPERATIONS_CALENDAR_ID`
- `FCR_OPERATIONS_CALENDAR_OAUTH_JSON`
- `FCR_OPERATIONS_CF_LOGS_DATASET`
- `FCR_OPERATIONS_CF_LOGS_TOKEN`
- `FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID`
- `FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN`
- `FCR_OPERATIONS_CLOUDFLARE_TOKEN`
- `FCR_OPERATIONS_CLOUDFLARE_WORKERS`
- `FCR_OPERATIONS_FACEBOOK_GRAPH_VERSION`
- `FCR_OPERATIONS_FACEBOOK_PAGE_ID`
- `FCR_OPERATIONS_FACEBOOK_PAGE_TOKEN`
- `FCR_OPERATIONS_GA4_OAUTH_JSON`
- `FCR_OPERATIONS_GA4_PROPERTY_ID`
- `FCR_OPERATIONS_GITHUB_READ_TOKEN`
- `FCR_OPERATIONS_GRANOLA_ENABLED`
- `FCR_OPERATIONS_LINEAR_KEY`
- `FCR_OPERATIONS_LINEAR_PROJECT_ID`
- `FCR_OPERATIONS_LINEAR_USER_ID`
- `FCR_OPERATIONS_MEETINGS_CALENDAR_ID`
- `FCR_OPERATIONS_MEETINGS_ENABLED`
- `FCR_OPERATIONS_MEETINGS_OAUTH_JSON`
- `FCR_OPERATIONS_STRIPE_WITNESS_ENABLED`
- `FCR_OPERATIONS_VERCEL_PROJECT_ID`
- `FCR_OPERATIONS_VERCEL_TEAM_ID`
- `FCR_OPERATIONS_VERCEL_TOKEN`
- `FCR_OPERATIONS_YOUTUBE_CHANNEL_ID`
- `FCR_OPERATIONS_YOUTUBE_OAUTH_JSON`
- `GRANOLA_ALLOWED_FOLDER_ID`
- `GRANOLA_API_KEY`
- `GRANOLA_READ_ENABLED`

For the Whop commerce lane, source route wiring and the `FCR_WHOP_WEBHOOK_SECRET` declaration prove configuration intent only. Production truth additionally requires provider-side webhook registration, Worker binding-name readback without exposing the value, the provider-neutral commerce migration, and a valid signed delivery/readback. Checkout completion and collected revenue require separate runtime/outcome evidence.

### JBH receipt receiver credential — current integration boundary

`JBH_RECEIPT_INGEST_TOKEN` remains required by the fail-closed `/ingest/hair-commerce-receipts` receiver before feature activation. Under the current Path B secret registry it is optional for Worker boot/deploy. This source declaration cannot prove sender credential parity, a deployed receiver, database readiness or one sanitized sender-to-ledger receipt; those require separate exact-runtime evidence.


### Cloudflare Browser Rendering provider proof

`CLOUDFLARE_BROWSER_RENDERING_API_TOKEN` is an optional GitHub Actions secret scoped to the account Browser Rendering API. It is used only by the founder-dispatched synthetic fixture proof on main, not by production Workers. Never log or publish its value. `CLOUDFLARE_ACCOUNT_ID` identifies the authorized account. A successful fixture does not establish live-site verification.


## Worker GitHub authentication and live binding evidence

The canonical API Worker (`founder-control-room`, configured by `wrangler.worker.toml`) has a separate runtime credential plane from GitHub Actions. The Actions secrets `APP_ID` and `APP_PRIVATE_KEY` are mapped to `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` only inside the workflows that explicitly perform that mapping. Their existence in GitHub Actions does not provision either name on the Cloudflare Worker.

The production repository-provider implementation in `src/providers/providerFactory.ts` requires one of these complete configurations:

- Preferred: both `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY`, used to mint a repository-scoped GitHub App installation token.
- Development fallback: `GITHUB_TOKEN`. This fallback is explicitly documented as local/development only and must not be introduced as a production workaround.

A partial App pair is rejected. In particular, `GITHUB_APP_ID` without `GITHUB_PRIVATE_KEY` is not a usable App configuration. `validateWorkerEnv` intentionally does not include these credentials in the core startup-required list; this keeps the Worker boot contract separate from the optional, demand-driven repository-provider capability. Consequently, successful startup or deployment does not prove GitHub repository-provider readiness.

### Live binding observation — 2026-12-20

A read-only Cloudflare Worker binding-name/type inspection reported `GITHUB_APP_ID` present, while `GITHUB_PRIVATE_KEY` and `GITHUB_TOKEN` were not present on the inspected Worker. This is sufficient to classify the observed Worker App credential pair as incomplete. It does not establish whether a particular request invoked the repository-provider path or caused an authentication error. The secret values were not read or exposed.

The same inspection did not establish that the active deployed Worker version corresponds to GitHub commit `93d38b3f7193c7e85c175534a914f814ce393efa`. The source commit and deployment version must be reconciled before attributing current production behavior to that source revision. Treat this observation as a dated binding snapshot, not a permanent status claim.

### Required verification sequence

1. An authorized Cloudflare administrator verifies the exact Worker secret name `GITHUB_PRIVATE_KEY` is provisioned on `founder-control-room`; do not copy or display its value.
2. Confirm `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` belong to the same installed GitHub App using a secret-safe provider authentication witness. Do not substitute a production PAT or add `GITHUB_TOKEN` as a workaround.
3. Reconcile the active Cloudflare deployment version with the exact GitHub source SHA.
4. Exercise a bounded, read-only repository-provider operation and retain its status/error receipt without logging credentials.

Until these gates pass, GitHub-backed Worker repository-provider capability is **unverified / potentially unavailable**, even if core Worker startup and unrelated bindings are healthy. Do not describe the optional feature-secret inventory as proof that the App pair is provisioned.
