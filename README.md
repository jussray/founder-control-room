# Founder Control Room

Review results must come from a verified reviewer for the exact work being reviewed. A review does not authorize release; live third-party review execution remains separately verified.

## Current evidence snapshot — 2026-12-20

**Application-code commit audited:** `93d38b3f7193c7e85c175534a914f814ce393efa`. This README status addition is documentation-only; it does not change FCR application code.

- **Verified on this exact main:** CI, Playwright E2E, Sauce Guard + Source Guard, Agent Contract, Verification Core, Repo Reality Evidence, Documentation Truth, Capability Contract, Control Room Test Ledger and the observed required supporting checks passed.
- **Release gate: BLOCKED.** [Main Release Provenance run](https://github.com/jussray/founder-control-room/actions/runs/50688682652) failed after its provider-side observation succeeded because the historical recovery audit still classifies 556 records as incomplete: 93 historical CI passes with provenance unproven, 123 historical CI failures, and 340 missing historical checks. The sweep completed; it did not rewrite historical evidence or grant merge/deploy authority.
- **Production parity: UNKNOWN.** The successful source and browser checks above do not prove the currently serving Cloudflare Worker is built from this main SHA. No matching current-main deployment receipt is asserted here.
- **Founder workspace and integrations: NOT VERIFIED.** Candidate routes, optional secret declarations, adapter contracts, and local/mock browser coverage do not prove live sign-in, persistent storage, provider authentication, peer interoperability, or production operation. GitHub Models provider access remains unconfigured/unverified as described below.
- **Authority boundary:** Chief AI may reason and propose; FCR governs authorized execution. A green candidate check, compatibility receipt, or public landing page does not grant merge, deployment, payment, or founder authority.

Recheck the current main SHA, exact-head workflows, provider deployment identity, Access policy and live authenticated user journey before changing these labels. If any source or receipt changes, this dated snapshot is stale.


### Welcome, Help and Evidence Trust presentation (draft)

The FCR welcome panorama and shared glass styling change presentation only, including on the Evidence Trust screen. They do not change founder/session checks, evidence status, receipt freshness rules or authorization. The Help assistant answers public FAQs locally, while private member–founder conversations stay inside signed-in Messages. Candidate source and browser tests are not live authentication, storage, migration or deployment proof.

> GitHub Models was retired on July 30, 2026. Its retained manual status workflow fails closed without provider calls; replacement provider access is not configured or verified. See [AI tooling boundaries](docs/AI_TOOLING.md).

The eleven Git bootstrap jobs in `.github/workflows/ci.yml` use Ubuntu 22.04, the same fixed image as Playwright. The Git build remains checksum-verified and required checks still fail closed.

## Worker optional-secret contract (candidate source)

`wrangler.worker.toml` keeps `[secrets].required` active and records feature-only secret names in a commented `# optional = [` block; Wrangler must not receive an unsupported active `secrets.optional` field. The source-owned secret-registry and variable-collision validators still inspect the exact commented inventory and fail closed on malformed metadata. This is source configuration evidence, not credential readback or production deployment proof.

## Public attribution, licensing and billing

**Public founder attribution:** Juss Rayy · Juss & Co. See the [company website](https://jussco.company) for public business information and licensing inquiries. Do not publish private founder or customer information, credentials, account verification documents, payment details or internal access material.

**Licensing:** First-party source and assets are governed by the proprietary [LICENSE](LICENSE); third-party components and existing applicable permissions retain their own terms. FCR does not own or relicense the independent peer products.

**Payments and access:** No $1 first-month trial or introductory offer is authorized. Any future app subscription requires a separately approved standard recurring offer, verified merchant/provider configuration, explicit renewal consent, signed webhook reconciliation, durable payment receipt and product-specific entitlement delivery through JussPay. A customer subscription grants only its verified customer entitlements, never founder, administrator, repository, spending, merge or deployment authority. Do not infer payment readiness from source, CI or a public front door.

**Presentation:** The front-door and welcome scenery candidate uses full-frame containment, without cropping or stretching original art. Browser and production release evidence remain required.


## Juss & Co native review preflight (candidate source)

The read-only Juss & Co audit accepts an explicit PR number (`node scripts/audit-jussco-rulesets.mjs --read-only --pr <number>`) rather than a historic fixed candidate. It binds the founder's GitHub UI auto-merge selection to the exact open, ready PR head using current queue state and timeline evidence; missing, withdrawn, stale or app-originated signals do not count. The typed provider preflight reports disabled enforcement, redundant native approvals and required-check drift against the founder-only native policy. Neither advisory grants in-app FCR merge authority, changes provider settings, or proves deployment. All required checks and independently enforced protections remain mandatory.

## December 4, 2026 — isolated MCP read credentials and Access readback boundary

`wrangler.worker.toml` now declares separate optional server-held read credentials for the Truth Compass (`FCR_TRUTH_COMPASS_READ_TOKEN`) and SolContinuity (`FCR_SOLCONTINUITY_READ_TOKEN`) MCP bridges. They are intentionally isolated from the portfolio-wide MCP read token and grant read-only project scope; the source declaration is **not** evidence that either secret is provisioned, valid, deployed, or accepted by a live peer.

The Cloudflare Access diagnostic uses a different credential boundary: `FCR_CLOUDFLARE_ACCESS_READ_TOKEN` is a protected GitHub Actions secret for the main-only Access policy readback workflow, not a `wrangler.worker.toml` binding. Provider readback, runtime behavior, secret presence, and deployment identity remain separate receipts.


## Operations dashboard integration (candidate)

Founder-only provider reads include issue/deployment inventory, repository checks, invocation metrics and aggregate telemetry, sanitized reconciliation witness, web and social analytics, work-calendar counts and approved note-folder counts. Provider bindings are optional, disabled or absent until explicitly authorized. See [configuration and completion gates](docs/OPERATIONS_INTEGRATION.md). Source changes and passing candidate checks do not establish a live connection, production deployment or full integration.

## Portfolio release evidence (candidate)

The read-only Builds credential-scope diagnostic rechecks the immutable dispatch SHA inside each credential-classification step (repository/organization and production environment). The GitHub ref lookup excludes the Builds token from its environment; stale or unreadable refs stop classification. This does not verify or replace a provider credential or authorize deployment.

The production Cloudflare deploy-token shape diagnostic rechecks the founder command's exact-main lease immediately before classification, distinguishes ASCII control characters from non-ASCII input, and rejects both. Its receipt records that inline repository-controlled workflow code handles the credential but no checked-out code runs with it. This is a secret-safe shape check only, not provider authentication, credential rotation, or deployment authorization.

The compatibility workflow validates the frozen release tuple against the repository allowlist, exact suite receipts and source, peer and federation receipt payloads, all bound to the manifest digest, coordinator head and workflow run. Peer-conflict receipts are retained as blocked evidence, not treated as passing checks. Individual suite success and federation metadata do not establish cross-product runtime compatibility. Missing integration evidence or unresolved peer mismatches block promotion; no automatic publication or deployment authority is granted. See [the hotfix and coordinated peer-reconciliation policy](release-policy/HOTFIX.md). The approved release manifest is not changed by this candidate. The offline v3 schema audit distinguishes schema-bearing keyword positions from property names and literal data, while still rejecting actual schema references and nested identifiers. This does not establish runtime interoperability.

## External discovery verification

The candidate declares `MCP_GITHUB_TOKEN` in `wrangler.worker.toml [secrets].optional` for external code-use discovery only. It is not a public variable or boot-required credential. If absent or rejected, discovery coverage remains incomplete; unrelated Worker startup remains independent. A successful exact-head configuration test does not prove the deployed binding or a completed provider scan.

The external code-use ledger requires a working read-only GitHub connection. Before external GitHub or Exa discovery, the scanner independently confirms the repository is public; unverified repositories are withheld and counted as incomplete coverage, not zero findings. Named provider result lists exceeding the 100-finding extraction limit, or a reported total exceeding the returned list, mark coverage incomplete rather than asserting a complete scan.

A public GitHub REST fallback is disabled by default and discovers public forks only. Keep it off until provider use is explicitly approved and the provenance constraint is verified in an approved migration. The checked-in SQL is a review candidate, not an applied migration. The fallback does not clear MCP coverage warnings. See [External Code-Use 5W1H](docs/EXTERNAL_CODE_USE_5W1H.md) for the discovery contract. A production receipt with successful provider checks is required before reporting that either lane works.

The external code-use scheduler source retains hourly discovery receipts while suppressing only unchanged empty email reports for less than 24 hours after acknowledged delivery. Changed coverage warnings, nonempty results and daily heartbeats remain eligible for delivery. The `suppressed` ledger status requires its database migration before rollout; source and focused tests alone do not prove the production email cadence.

## Verification and disclosure standards

- Reconcile against the current repository head before proposing changes; preserve historical evidence and concurrent work.
- Source compatibility, passing CI, deployment and live runtime verification are distinct claims. Each requires evidence appropriate to its scope and exact revision.
- Skipped, queued, unavailable or incomplete checks are not passing checks. Historical failures remain historical, even after recovery.
- Chief AI proposes and reasons; Founder Control Room governs execution. Compatibility evidence does not grant execution or deployment authority.
- Apply Sauce Guard before public disclosure: publish only necessary, approved information; exclude credentials, private operational records and proprietary implementation details.


## December 16, 2026 — Truth Weaver adapter evidence refresh (candidate)

The proposed preview-only adapter refresh pins the observed Truth Weaver main at `7827ac639065ababb5db6c08b5579729f627ee7b`. Three of four contract blobs are unchanged. The report catalog adds display copy for the held bundle and hides its preview price; the historical offer identifiers and server-side receipt/delivery helpers are unchanged. This does not change offers, prices, checkout, execution authority, or production state.

## December 2, 2026 — Truth Weaver Counsel activated in the portfolio registry (candidate, not runtime proof)

Truth Weaver Counsel (`jussray/truth-weaver`) moves from the external identity index to `PORTFOLIO_PROJECTS` with status `active`, and gains a Founder OS Lab preview adapter pinned to audited Truth Weaver main `ca77bf15c80104c98f54a519fa2a5cfa9ca7d921` with four exact contract blobs (founder intelligence carrier, Notice Analyzer server function, notice offers, report catalog). A Supabase migration registers the same slug as an active `projects` row, and the identity map now records the project as active. The adapter remains preview-only (`inspect`/`plan`, execution denied), and the registration is source truth only: it does not prove the migration has been applied to the production database, that the Truth Weaver production runtime matches the audited head, or that any paid tier is sellable — every Notice tier remains IN DEVELOPMENT · NOT FOR SALE with its delivery blockers named in the adapter rules. Truth Weaver main movement expires the adapter pin until the successor head is re-audited.

## November 21, 2026 — Merge-queue CI event support (source only)

The load-bearing `.github/workflows/ci.yml` now listens for `merge_group` `checks_requested` events and verifies the exact candidate from `github.event.merge_group.head_sha`, not a prior pull-request head. Documentation Truth, Test Discovery, and Migration Lint each use the event-bound `github.event.merge_group.base_sha` on merge-group runs and retain SHA validation and ancestry checks. Pull-request runs still resolve the live target branch; push runs still use their exact push-before SHA. The existing Required Gate and Playwright jobs remain mandatory. This is committed source compatibility, not proof that GitHub's provider-side merge queue is enabled or that a real merge-group candidate passed its required check names. Neither branch protection nor merge/deployment authority changes here.

## November 20, 2026 — public front door and founder callback remain separate (PR #837 candidate)

The candidate Pages routing in `public/_worker.js` serves the public `/` landing page from Pages assets while `/welcome` is the founder sign-in door and `/control-room/` is the founder workspace entry. API-generated `/auth/callback`, `/assets/auth-callback.js` and `/assets/control-room.css` must still pass through the identity-checked API binding, not public static assets. After a successful same-origin `/auth/session` handoff, `src/http/routes/onboardingAssets/callbackJs.ts` routes the founder into `/control-room/` instead of returning them to the public landing page; an active OAuth consent request still takes precedence. The updated Playwright callback proof checks the route and mock session handoff but does not establish a live login, live cookie permissions, Cloudflare Access coverage or production deployment.

## November 18, 2026 — founder-only ULTRATHINK distribution read consumer (source-only)

`src/http/routes/founderOsSkills.ts` now mounts `GET /founder-os/distribution/skills` behind the existing `requireFounder` authorization. It requests only the fixed `juss-distribution` skill inventory using `FCR_DISTRIBUTION_READ_TOKEN`, a server-held secret declared **optional** in `wrangler.worker.toml`. The route rejects missing credentials, upstream non-200 responses, stale cache, malformed payloads, and repository or skill SHA mismatches against the deployment-owned `FCR_DISTRIBUTION_EXPECTED_SHA` (candidate release pin `751236e5b2ab4449af50fd4b91cc2b85867be091`, pending coordinated rollout). Missing or malformed pins block the feature before the upstream request. Neither request input nor the upstream response may select the expected revision. Its success response contains only skill names, repository provenance, and the kernel status, never raw skill bodies or the token; it grants neither execution authority nor founder canonicalization.

The credential has **not** been provisioned to the FCR Worker, so authenticated HTTP 200 and production UI/runtime behaviour are **not verified**. No FCR Worker deployment, secret rotation, Council Bus transport, or founder approval policy was changed by this source implementation. The source pin must be reviewed explicitly before adopting future ULTRATHINK commits.


## November 17, 2026 — FutureYou Mission Control discloses aged-out critical events (source-only, not runtime proof)

`src/futureyou/missionControl.ts`'s `buildMissionControlBrief` excluded `critical`/`error` severity activity events older than 14 days from `priorities` with no trace anywhere in the response, unlike every other excluded-evidence case this read model already names in `blindSpots` (stale, invalid, or future-dated observations). `GET /futureyou/v8/brief` now adds a `blindSpots` line naming the count whenever this happens, so an unresolved critical signal cannot silently age out of the founder's own dashboard. The function is pure and unit-tested (red before, green after); no `missions`/`project_events` query, authority level, or `requireFounder` gate changed.

## November 16, 2026 — Pennsylvania funding workspace, split from #1094 (candidate, not runtime proof)

This adds the founder-only Pennsylvania funding review workspace from PR #1094 on its own, without #1094's merge-review governance changes, which stay on #1094 for a separate decision. `public/control-room/pa-funding.html` lists nine official-source programs and keeps eligibility UNKNOWN until evidence passes; the REVIEW → VERIFY → PREPARE stages save private checklist state, and APPLY stays locked. `src/http/routes/paFundingReviews.ts` (`GET /pa-funding/reviews`, `PUT /pa-funding/reviews/:opportunityId`) requires `requireFounder`, has its own 60/min rate limit, accepts only the nine program ids and the three non-APPLY stages, and returns 503 rather than success when storage fails. `supabase/migrations/20261112043814_founder_pa_funding_reviews.sql` keeps `public.founder_pa_funding_reviews` RLS-enabled and service-role-only (select, insert, update); its filename is unchanged because #1094 reports that version already applied to the live Supabase project. The Playwright proof (`e2e/pa-funding-workspace-proof.mjs`) mocks the API and login, so it proves page behaviour, not authenticated live persistence.

## November 16, 2026 — webchat `/human` handoff wired behind a project allowlist (candidate, not runtime proof)

`POST /webchat/messages` accepts first-party webchat messages, records a `/human` request as a `pending_human` row in the service-role-only `webchat_human_handoffs` table (at most one open row per conversation, enforced by a partial unique index, so retries collapse), and reports `botMayReply: false` for that conversation until a founder releases it through `POST /webchat/handoffs/:key/release` (queue: `GET /webchat/handoffs`). The public route returns 404 unless the project is listed in `FCR_WEBCHAT_HUMAN_HANDOFF_PROJECTS`, which is unset by default; it is rate limited, capped at 4 KB, stamps time server-side, never generates or sends a reply, and returns 503 rather than success when the queue cannot be written. Nothing is live until the migration is applied, the allowlist is set, and the webchat channel's notice, disclosure, consent, retention and security-review requirements are met.

The canonical Worker bundle pins `iconv-lite` to `0.6.3` through an npm `overrides` entry. Wrangler/esbuild honors `iconv-lite@0.4.x`'s `browser` map, which blanks `./lib/streams`, while that version still calls it whenever `process.versions.node` is set under `nodejs_compat`; Cloudflare then rejected the uploaded Worker at startup (`10021`, `require_streams(...) is not a function`). Verified locally by starting the bundled Worker in workerd (crash before, `/health` 200 after). This does **not** by itself prove a production deploy.

## November 15, 2026 — Federated relay v3 public-key immutability trigger (candidate, not provider proof)

Migration `20261115194101_guard_federated_relay_v3_public_key_immutability.sql` adds a before-update trigger on `public.federated_relay_public_keys`. A key row's identity and material (`member`, `key_id`, `algorithm`, `public_key_jwk`, `valid_from`, `created_at`) cannot change in place; rotation creates a new row. Lifecycle transitions stay possible but monotonic: revocation is terminal, a retired key cannot reactivate, `revoked_at` and a set `valid_until` are fixed, and `revoked_at`/`updated_at` are database-owned. A follow-up migration, `20261116053000_restrict_federated_relay_public_keys_service_role_update_columns.sql`, revokes table-wide UPDATE from `service_role` and grants UPDATE only on `state` and `valid_until`, so key identity, key material, `revoked_at` and `updated_at` are no longer writable by `service_role` at the privilege layer; SELECT, INSERT and RLS are unchanged. Behavior was checked against a scratch local Postgres only; this is not proof that the migration is applied to any provider database.

## November 15, 2026 — production Worker deploys record and read back the exact commit (candidate, not deploy proof)

`.github/workflows/deploy.yml` now passes `--tag <expected_head_sha>` and a short run-provenance `--message` to `wrangler deploy` for the canonical `founder-control-room` Worker, and a new fail-closed step in the same job reads back `wrangler deployments list --json` and `wrangler versions view --json` (names, ids and annotations only). The job fails unless the newest deployment sends 100% of traffic to one version whose `workers/tag` equals that exact SHA. The comparison lives in the pure, unit-tested `scripts/worker-deployment-version-tag.mjs`. This is source only: no deploy was run, and no Cloudflare call was made. A read-only provider audit on November 15, 2026 found that no Worker version yet has a tag, message or commit SHA, and no recent `Deploy` run has succeeded, so this check has not yet passed against the real provider.

## November 15, 2026 — n8n provider-native readback witness (candidate, not provider proof)

`src/lib/n8nFounderContentProviderReadback.ts` adds a strict, sanitized witness contract: an n8n `scheduled` founder-content receipt stays `provider_schedule_receipt_pending_readback` until an independent provider-native observation matches the exact orchestration, provider item/request identity, source repository/SHA, platform/channel and requested schedule. Mismatches, unsupported provider payload fields and any `published:true` claim fail closed, and a verified schedule is still not publication. Rebuilt on current main from #730, whose branch no longer shares history with main. No production adapter calls the witness yet; no provider call, Buffer scheduling, publication, deployment, database or secret change is made, and #299 (live native readback) remains open.

## November 15, 2026 — Documentation Truth claim freshness (candidate, not provider proof)

`scripts/verify-documentation-truth.mjs` now reads `docs/DOCUMENTATION_TRUTH_RECEIPT.json` at the reviewed base and requires every changed truth-sensitive path to gain at least one fresh, meaningful path-bound invariant in the reviewed range. The receipt stays append-only: earlier claims remain as history, and a new claim appended (or an inherited claim rewritten with a new invariant) satisfies the gate. Claims copied unchanged, reformatted only cosmetically (casing, punctuation, link targets, comments, HTML wrappers), or recombined from inherited sentences do not. Claims for one path are read across every receipt entry that names it. Normalization lives in `scripts/documentation-truth-claim-fingerprint.mjs`, which is itself truth-sensitive. This is a receipt-novelty check only: it does not prove any claim is true, and it grants no merge, deploy, or provider authority. Rebuilt from the fingerprinting piece of PR #883.

## November 15, 2026 — Cloudflare Worker target doc correction (docs-only, not deploy proof)

`docs/deployment/CLOUDFLARE_WORKER_TARGETS.md` now records that the Workers Builds `main` trigger runs the verification-only script (`worker_version_upload: false`) and uploads no Worker version, so a green Workers Build or Pages check is build-verification evidence only and does not prove the API Worker runs `main`. A read-only Cloudflare readback on November 15, 2026 (about 19:50Z) observed the active production Worker as a placeholder stub; the November 2 plaintext `CF_API_TOKEN` sentence is kept as history with a dated correction. No provider state, secret, or deployment was changed, and this is not runtime proof.

## November 15, 2026 — Worker [vars]/secret name-collision deploy gate (candidate, not deployed)

`scripts/verify-worker-var-secret-collisions.mjs` compares names only: every top-level `[vars]` name in `wrangler.worker.toml` against (a) the `[secrets].required`/`optional` registries, offline, and (b) the provider secret-name list that the production Deploy and canonical Worker Reconcile authority gates already read with `wrangler secret list`. Any shared name exits non-zero and names the colliding names before any Supabase, Worker, secret or Pages mutation; values are never read or printed. CI runs the unit tests and the offline check in the `Cloudflare bridge authority contract` job.

A read-only Cloudflare audit on November 15, 2026 observed `SUPABASE_URL`, `FOUNDER_ALLOWED_ORIGINS` and `FOUNDER_API_URL` installed as Worker secrets while `wrangler.worker.toml` declares them as plain `[vars]`; that observation is historical and must be re-read before use. If it is still true, production Deploy and Worker Reconcile will stop at this gate until the founder decides which side to remove; this change does not remove, rename or rotate any secret. Source and unit tests do not prove GitHub CI, credential validity, a deploy, or runtime health.

## November 15, 2026 — independent outcome verifier for capability proof (candidate, not provider proof)

`src/lib/capabilityOutcomeVerification.ts` adds the producer for the capability observation fold's `verifiedResponseHashes`. A relay response hash is counted as proven only when a verification receipt issued in this process re-read provider evidence for the exact repository and full commit SHA the relay request was bound to, with every required check passed at that head by its declared producer identity (and a passed browser signal when Playwright is required). Copied or deserialized receipts, mismatched operators or task classes, unresolved work, tampered hashes, and responses completed outside the request window never produce proof. Council transcripts now persist the hash-relevant response fields, and `recoverPersistedRelayResponses` returns only hash-verifiable responses; older projections are ignored, not upgraded. Verification receipts grant no routing or execution authority. Nothing here wires a live route, store, deployment, or provider readback; only `repository-repair` has a verifier.

## November 15, 2026 — raw credentials rejected in project connection config (candidate, not runtime proof)

`POST /projects/:slug/connections` now rejects raw credential material before any project lookup or write. `src/lib/connectionConfigSecrets.ts` is the single check: it walks nested `config` objects and arrays and flags credential-named keys with a non-empty value (for example `apiKey`, `clientSecret`, `githubToken`, `password`) and credential-shaped values under any key (PEM private keys, including base64-wrapped, `Bearer` values, common provider key prefixes, JWT-shaped values, URLs with embedded `user:password`). A `secretRef` that itself looks like a credential is rejected too. The 400 response carries `code: CONNECTION_CONFIG_SECRET_REJECTED` and the offending key path only; it never echoes the submitted value. On `GET /projects/:slug/connections`, the read audit records `credential_shaped_connection_count` (a count only, no paths or values) so legacy rows written before this check are visible. This is a heuristic boundary, not a secret scanner: it does not redact or migrate existing rows, does not prove no credential is stored today, and is not deployment or runtime proof.

Auth-origin consistency: the Pages source must route `GET` and `HEAD` requests for `www.foundercontrolroom.org/welcome` and `/member/` to the apex browser-session origin before login or member-session reads. The host-only founder/member cookies remain scoped to the apex; login POSTs are never redirected or granted cross-origin authority. This is a candidate Pages routing rule, not proof that live www DNS, Cloudflare redirects, or login are working.


## November 3, 2026 — exact-head CI queue consolidation (candidate only)

For `main` pull requests, `.github/workflows/ci.yml` remains the load-bearing owner of typecheck, lint, tests, RLS, documentation truth, test discovery and Playwright, with terminal and AI-skill contracts also executed by its required `Test` job before `Required Gate`. The optional extended `.github/workflows/quality-gate.yml` now runs for `staging` pull requests only, retaining its build, coverage, Qodo and SonarQube lanes there. `.github/workflows/fcr-search-evidence-gate.yml` runs on the exact PR head and on `main` pushes, not on every feature-branch push. This saves duplicate runner allocations; it does not relax CodeQL, the required test-ledger check, independent review, founder-final approval or runtime deployment evidence. Success and queue reduction require new-head provider readback, not this source declaration.

The repository-local Control Room ledger also observes exact-head workflow runs, because a workflow startup failure may have no check-run or job record. These failures and pending reruns are identified separately from native check IDs; a newer queued or running recovery is current pending evidence while the preceding startup failure remains in attempt history. Only successful recovery of the same workflow/event/branch lane clears the unresolved startup condition. A later cancelled, skipped, or ordinary failed run cannot resurrect a startup failure older than that successful recovery; a new startup failure still blocks. Observed history is retained, incomplete provider snapshots remain incomplete, and neither a workflow receipt nor this ledger authorizes merge or deployment.

## November 3, 2026 — member sign-in and founder isolation (PR #1060, candidate only)

This PR introduces a separate member email sign-in and an initially empty member workspace while retaining the founder's private authenticated control room. The Pages origin serves `/welcome` and `/member/` as static assets; same-origin `/auth/member/*` calls are proxied to the canonical API Worker. A verified Supabase member identity may receive a separate host-only, Secure, HttpOnly, SameSite=Strict browser session backed by a service-role-only, revocable database record. Founder sessions must be revoked on a member switch and founder allowlisted addresses cannot enter the member workspace. The merged welcome view preserves the approved full founder title, invitation-only founder instructions, and the distinct member entry. The separate Neon PR preview may provide only an isolated synthetic `auth.users` compatibility fixture, but must execute the original migration SQL atomically and verify the resulting FK, RLS and table privileges. This preview is not a Supabase production migration or real auth test. This is a source candidate: migration installation, email delivery, real callback, tenant isolation, Workers/Pages deployment, and live readback remain unverified. Do not count a successful isolated unit or simulated browser test as production evidence, nor use this PR to grant merge or deploy authority.

## November 15, 2026 — public Pages MCP route allowlist (candidate, not deployment proof)

`public/_worker.js` now forwards only an explicit allowlist of MCP protocol routes from the public Pages origin to `FCR_API`: `/mcp`, `/mcp/read`, `/mcp/public`, `/mcp/founder-signal-x-engagement`, `/mcp/registry/v0.1/servers`, and the `/mcp/portfolio/<slug>` bridges the API mounts. Any other `/mcp` path, including founder administration (`/mcp/vault`, `/mcp/founder-permissions`, `/mcp/servers`), the write-capable `/mcp/founder-signal-engine` lane, unknown descendants, and case, slash, or percent-encoded variants, fails closed with a `404 MCP_ROUTE_NOT_PUBLIC` before any API call. Those routes stay reachable on the API origin under their existing authentication. This is source and unit-test behavior only; it does not prove the deployed Pages artifact, Cloudflare Access configuration, or live MCP authentication.

## Founder OS mission-patch simulation contract (candidate, not release proof)

A simulator-generated `repository-source` edit must remain an in-memory artifact until the existing founder-authenticated `POST /approvals/:missionId/patch` route accepts it. The server must independently verify the live mission branch, pinned SHA, original file contents and proposed file hashes, then reserve an idempotent action before its GitHub provider commits. A staged receipt cannot grant merge, deployment, or production authority; independent human review, full exact-head CI and Playwright proof remain separate gates.

## November 11, 2026 — CI runner load: rollover deferral for draft and stale PRs (candidate, not provider proof)

The `Roll Current Main Through Open PR Graph` job (`scripts/pr-continuity.mjs` rollover mode) no longer merges `main` into draft pull requests or pull requests labelled `stale`. Those are recorded once in their continuity receipt as `DEFERRED_DRAFT` or `DEFERRED_STALE` with proof `REVERIFY_OR_ROLLOVER_REQUIRED`, and are counted as deferred, not blocked. A deferred receipt records the base observed when deferral was written, so it is historical, not a current-base claim. Deferral does not weaken any gate: every exact-head and merge gate still requires current-base ancestry, so a deferred pull request cannot merge until it is marked ready or loses the `stale` label and is rolled forward and re-verified.

Rollover deferral does not cancel or skip any check on a pull request that is rolled forward. Separately, `e2e/control-room-read-truth-proof.mjs` now opens `/control-room/?screen=control&view=overview`: since the five-screen shell the Control Room boots to Home, where the Projects list is hidden, so this proof had failed on every run regardless of the change under test. Its assertions (UNKNOWN on a failed read, verified empty state on a successful empty read, no browser-readable tokens) are unchanged. Runner throughput after merge is not proven by this source change; read actual queue times on GitHub.

## October 23, 2026 federation peer revalidation (historical observation)

The FCR Playwright live-federation check was stopped on October 23 by a stale StoryEngine `main` pin: it expected `26b1c34ae7c97c5d1b66a23d6345b3965cfcdc1f` but independently observed `be4fe1a006fcecdad077d5c3878cd76443274c65`. The workflow's live-federation pin was refreshed to that observed main SHA. The existing exact-live-ref equality, pinned checkout, immutable runtime identity, and real browser/directive-receipt checks remain mandatory. This is a **source-pin repair only**; passing integration must be re-proven on the updated FCR head and becomes historical after either peer changes.

The separately founder-selected **`portfolio-v0.1.0` release candidate** intentionally freezes StoryEngine at `cd0b9be794d7b1a1b682e1c457aa632f27a2112a`, Chief AI at `68f5cdb5c63a81531d8c877add50735cfbb389ff`, and Se’kret Bip at `9c7c91ecb408e6a694e9a2549d1b9f0950010798`. FCR's live-federation `main` pin is a **different proof subject** and does not upgrade, rewrite, or certify the frozen release tuple. The portfolio candidate remains blocked on peer-manifest conflicts and missing end-to-end cross-application runtime verification; no merge, promotion, deployment, or publication follows from pin renewal.

## Governed execution candidate boundaries

The governed-execution candidate binds every attempt to its project shell, mission, credential lane, provider, egress policy, and founder receipt. Matching blank targets or capabilities are denied; capability suitability cannot authorize an unbound effect. Private and local IPv6 literals remain denied even when listed as allowed hosts. Public literal allowlisting does not prove DNS resolution, redirect validation, or transport-level isolation; those require executor-side checks and separate runtime evidence. Source guards and unit tests never grant merge, deployment, provider mutation, or a verified production outcome.

## November 10, 2026 — direct-push detector and PR hygiene (candidate, not provider proof)

`main` changes only through merged pull requests. `.github/workflows/direct-push-detector.yml` runs on every push to `main`, requires a merged pull request for the pushed head commit, and otherwise fails and opens a `direct-push-to-main` issue so any break-glass push is recorded. It detects; it does not prevent. Prevention is the live GitHub ruleset, which source cannot prove: read it back on GitHub before claiming direct pushes are blocked.

`.github/workflows/pr-hygiene.yml` runs weekly using `scripts/pr-hygiene.mjs`: drafts with no new commit for 21 days are labelled `stale` and closed 7 days later (reversible, branches kept); ready pull requests with no new commit for 30 days are labelled `stale` but never closed automatically. Idle time is measured from the last non-merge commit, because automated merges of `main` into every open pull request reset GitHub's updated time; `keep-open` exempts any pull request. Manual runs default to dry run. Neither workflow grants merge, approval, or deploy authority.

## November 7, 2026 — Worker-only secret receipt parser (candidate, not deployed)

The canonical FCR Worker Reconcile authority gate now extracts Wrangler's secret-name JSON list from surrounding human notices, including bracketed lines such as `▲ [WARNING] …` before it or `[wrangler] …` after it (it decodes at each `[` and keeps the first list made only of objects; a follow-up to the original first-`[`/last-`]` slice, which rejected those shapes), validates unique nonempty name-bearing entries, and fails closed for malformed or incomplete receipts without logging provider text or credential values. The checked-in Python workflow-guard test executes that inline gate with synthetic successful, notice-prefixed, duplicate, missing, and malformed name-only receipts. This is source-level defense against a previously inconsistent parser; it does **not** prove GitHub CI, approval, credential validity, production remediation, or runtime API health.

The existing exact-current-main founder approval requirement, bounded removal of the stale undeclared `CF_API_TOKEN` plaintext binding, strict post-deployment binding-type check, and direct API + public Pages identity proofs remain mandatory. No value migration or secret rotation is authorized by this candidate; the canonical Worker Reconcile workflow is the only approved execution path for legacy-binding removal.

Before the first Cloudflare API call, both the production Deploy and the canonical Worker Reconcile authority gates now run `scripts/verify-cloudflare-token.sh`, which asks Cloudflare to verify the resolved `CLOUDFLARE_API_TOKEN` (user-token endpoint, then the account-token endpoint for the `wrangler.worker.toml` account) and fails closed unless the response has `success: true` and `result.status == "active"`. The token travels via curl stdin config, never argv or logs. Both jobs run in the `production` environment, so a production environment secret named `CLOUDFLARE_API_TOKEN` overrides the repository secret. This is a source-level gate; it does **not** prove that the currently stored credential is valid.

## November 5, 2026: Exact-head companion diagnosis (candidate, not release proof)

The founder-only `/integration-cockpit/projects` and `/integration-cockpit/inspect/:id/:number` endpoints operate alongside the existing Control Room on its authenticated origin. The read-only diagnostic `observePullRequest` capability includes draft and closed PR identities so an operator can see blocked work. The existing independent `getPullRequestReviewContext` gate still rejects draft or closed PRs and exclusively controls the review context used by merge authority. Read-only observation must never populate that review context, grant merge or deployment authority, or treat skipped checks as proof. Exact-head checks, current base/head, and browser session are separate observations; live FCR/Cloudflare/Supabase production proof is not established by a local fixture, passing CI slice, or preview build. Games Hub repository mapping remains unresolved and is not guessed.


## Paired hostile-PR repair guidance

The existing ULTRATHINK / ATTACK / GODMODE companion now specifies completed 5W1H, precise evidence-scoped claims, 80/20 cause selection and paired pre/post Red Team/Devil, L99, OODA, Bill Gates, Elon Musk and Lindy passes. Open PRs and drafts are untrusted candidates; draft containment, exact-head tests, Playwright where a user-facing browser path changed, independent review and founder merge approval are separate gates. The AI-skill verifier checks mandatory source instructions only. Neither a paired checklist nor its receipt proves model compliance, runtime adoption, execution, production restoration or independent review. Activation is limited to `/godmode` and `attack/godmode`; the unrouted phrases `implant fixes` and `fix merge review` were removed from the companion, while merge review remains owned by `repair-to-proof`.

## November 3, 2026: FCR welcome, login and logout browser authority

PR #978 reuses the existing FCR welcome page and same-origin opaque founder cookie. `.github/workflows/playwright.yml` now runs an explicit `auth-lifecycle` browser scenario that must verify signed-out welcome, real magic-link callback, `/auth/me` founder identity, Secure HttpOnly cookie attributes, signed-in welcome redirect, server-revoked logout, and denial of the private Control Room after logout. The same workflow retains the guarded-terminal negative authority check and broader federation proof; one passing auth slice cannot substitute for the entire required gate.

At predecessor candidate `82d0e7139d3876e166844de64e17b4a770c23b90`, the isolated auth-lifecycle printed `E2E RESULT: PASS` in Playwright run `41728146923`; that same run failed the separate guarded-terminal negative test because the browser's V10 plan guard intercepted a planless request before its expected server-side denial. The successor test must prove **both** browser and API rejection without performing a privileged mutation. The predecessor passing slice is historical once the PR head moves. No source/browser result establishes the actual ChatGPT Site binding, live Cloudflare cookie delivery, production sign-in, portfolio readiness, merge approval, or release authority.

## November 2, 2026: project-owned Monday founder orientation candidate

Existing PR #894 is the carrier for FCR's Monday 08:00 America/New_York founder orientation. It reuses the single per-minute Cloudflare Worker scheduler and adds no ChatGPT automation slot or competing cron owner. Verification freshness is measured from the repository observation timestamp (scanned_at), not packet ingestion time, so delayed stale evidence cannot become current merely by arriving late; invalid and future observation times fail closed to UNKNOWN.

Historical scope: the preceding paragraph describes the original #894 candidate; the successor evidence contract below governs the repair.

The successor Monday-orientation repair requires a fresh passing receipt with a verified signature, a valid exact commit SHA, matching registered repository/provider, and an independently observed matching default-branch head before classifying a project as VERIFIED. Preview-only, wrong-repository, wrong-provider, unsigned or unavailable current-head evidence cannot establish VERIFIED; a passing signed receipt for a different branch or moved head is STALE when current-head evidence is available. Receipt age still uses scanned_at. The loader pages active projects and selects the newest receipt and highest-priority open finding per project, avoiding portfolio-wide 500-row truncation. HEAD_OBSERVED, PARTIAL and RECEIPTS_ONLY describe repository-head observations, not runtime availability or deployment proof. Provider read failures leave the affected passing project UNKNOWN; existing high/critical findings and at-most-once email safeguards remain intact. These are candidate source contracts, not a claim that a live provider or scheduled email was observed.

This remains source-candidate truth only until exact-head CI and Playwright pass, the protected migration is applied through the normal release path, the current Worker is deployed with its project-scoped email binding, and a real scheduled receipt is observed. It grants no automatic merge, deploy, publication, provider mutation, or cross-project authority.

## November 2, 2026 — FCR Council Bus and search evidence source candidate

The isolated `feat/fcr-council-bus-handoff-guard-20261102` branch contains pinned Council/Court validators, a signed-ACK contract, and founder-gated Search Console and AI evidence review panels. The Search Console panel inspects five fixed public URLs and sitemap metadata; it does not claim a full indexed-page count. The evidence challenger is advisory, uses a dedicated authenticated BYOK Cloudflare AI Gateway, and never grants publishing or deployment authority. Current candidate source and tests do not prove live delivery. Google OAuth refresh credentials and the dedicated gateway token have not been installed in the Worker; `CF_API_TOKEN` remains incorrectly typed as plaintext and must be remediated through an exact-head authorized reconcile. The public homepage uses CSP-compatible WebPage Microdata, not inline scripts. No PR, merge, or production deployment follows from this source candidate.

## November 4, 2026: GitHub App parser parity remains source-only

PR #1061 adds cryptographically validated DER, headerless-PEM, and collapsed-PEM parsing while retaining the existing `production` environment `secrets.APP_PRIVATE_KEY` binding. The latest live read-only diagnostic still classified the stored value as `unknown`, with no valid PEM boundary or RSA parse. Source tests do not prove a usable credential or authorize governance reconciliation, merge, or deployment.

## November 1, 2026: bounded GitHub App transport reconciliation

The existing PR #986 reconciles bounded private-key wrapper parsing against current main without replacing a protected secret, changing GitHub App installation grants, or asserting production repair. On the November 1 exact-main founder-only diagnostic, the production binding was present and the App ID numeric, but the runtime key transport was classified as unknown; this is evidence of failed parsing, not evidence that the secret was missing or recently replaced. Protected-value scope and provider identity remain independent gates. No inherited historic CI or Playwright result authorizes a merge or release.


## November 1, 2026 UTC: exact-head MCP credential preflight

FCR PR #1056 protects the existing `founder-control-room` Worker by requiring `scripts/verify-worker-binding-types.mjs` in both canonical pre-mutation workflows. The verifier reads provider binding names and types only, rejects plaintext credential bindings, withholds deployment when the provider response is unavailable, and never reports credential values as proof. Cloudflare readback previously classified `CF_API_TOKEN` as `plain_text`, so this candidate does not authorize production promotion or secret re-upload.

FCR Playwright selects the newly observed StoryEngine peer `1a4a581687481b2ec2025539efae02032bef5287`, one commit ahead and zero behind the prior pin `1730f316b74bdb9b638312c57987dc2897953948`. The changed peer file is a governance receipt (no runtime code), but only a fresh exact-head live-ref check, immutable checkout, runtime and browser/receipt witness can establish compatibility. Previous skipped steps and green predecessor receipts cannot transfer.

The live-peer gate requires the pinned StoryEngine commit to be equal to, or an ancestor of, live StoryEngine `main`, so ordinary forward StoryEngine merges no longer turn FCR CI red. A force-push, rollback or rewrite that drops the pin from StoryEngine history still fails closed, and all federation and browser proof still runs against the exact pinned commit; compatibility with newer StoryEngine commits is not claimed until the pin is moved and re-witnessed.

The existing Portfolio Actions and Stale Evidence Audit is configured to observe
default-branch GitHub Actions daily, in parallel batches of six repositories.
Its receipt includes a prioritized, non-authorizing next-task handoff bound to
the observed repository/head and the audit source/run. The workflow preserves
that handoff even when collection is blocked and presents the next action in its
job summary.
The credential-bearing observation job is restricted to main push, schedule,
or manual-dispatch events and verifies its checked-out SHA against freshly
fetched main immediately before token minting. Production-environment branch
restrictions still require independent provider readback.
Consumers must re-read the current head before acting. This is an
artifact handoff, not a hosted task-queue write or proof of deployed protection;
Cloudflare checks, unmerged repair branches, and production behavior need
separate evidence. Integration on the default branch and a successful scheduled
run are required before claiming the new handoff operates automatically.

Lantern policy validation requires every sandbox safeguard to be an explicit
boolean matching the isolated, evidence-only policy. Missing values and string
or numeric substitutes fail validation; this source contract does not establish
a running decoy, deployed protection, or permission to execute.

Documentation Truth and test discovery resolve a pull request's live target branch at verification time, fetch its exact commit, and require it to be an ancestor of the checked-out candidate before evaluating the change. The event's stored base SHA remains historical context. Push verification instead uses the exact push-before SHA; missing, malformed, unavailable, or non-ancestor bases block proof. Passing these source checks grants no merge or deployment authority.

## October 26, 2026 — StoryEngine peer identity renewal for FCR PR #1020 (candidate only)

The exact FCR PR #1020 Playwright run for `8e30ec5418f2fc732b96d8dc5263af4a82f5e5a3` passed its browser harness but stopped at live StoryEngine peer equality: expected `87501be2da31d12f421b0ed2da49df357fc9fcb1`, independently observed `499f2d4eb9edac8bb11b657cf003a056263528d9`. GitHub confirms StoryEngine `refs/heads/main` advanced strictly by two commits, with changes in `story-engine/lib/llmClient.js` and `story-engine/lib/museClient.js`; the federation-specific contract was unchanged in that compare. The successor commit completed its observed push workflows successfully, including the Control Room federation contract; its Supabase Preview check was skipped and cannot be counted as green runtime proof.

`.github/workflows/playwright.yml` now selects `499f2d4eb9edac8bb11b657cf003a056263528d9` as a new exact peer evidence subject. This repin does **not** transfer any earlier FCR Playwright green or grant merge, deploy, publication, provider mutation, or independent runtime authority. Only the successor FCR head's full immutable-peer checkout, runtime identity, directive/receipt/replay, and browser checks can verify the new pair; any later peer/main movement invalidates the pin's currentness.

## October 28, 2026: PR #1044 peer identity renews after StoryEngine governance move

The previous FCR candidate at `e35b9ecff7801e2b6d36910a9f40208f9815cfdb` selected StoryEngine `dc79a23ffa8e6e5b0964efccdaee7c961b9b9e1d`, but StoryEngine `main` subsequently moved strictly one commit forward to `bffc9f771b673055403f52b29c86b30e5f4dd8c8`. The single successor commit changed `.control-room/necessary-fix-policy.json` and `AGENTS_FOUNDER_INTELLIGENCE.md` and had 14 successful exact-head check runs at observation. This is a governance/instruction delta, **not** FCR-to-StoryEngine runtime proof.

FCR's `STORYENGINE_PEER_SHA` now selects `bffc9f771b673055403f52b29c86b30e5f4dd8c8` as the next evidence subject. Exact-head CI must re-run live-ref equality, immutable checkout, federation runtime, directive/receipt/replay and browser witnesses. Any later peer movement expires the match. The renewed pin cannot authorize merge, deploy, provider writes, publication or production claims.

## October 28, 2026 (UTC): StoryEngine peer moved during Outcome-First PR review

At FCR PR #1044 head `ad1d98285a72f9166584f8208618775eb3e21c73`, local Playwright journeys passed, but the separate live-ref equality gate correctly failed: the FCR workflow expected StoryEngine `4601cc3a8297875c97e54717f2aeb47db44d0595` and observed `dc79a23ffa8e6e5b0964efccdaee7c961b9b9e1d`. A fresh GitHub compare established that the successor was three commits ahead and zero behind. Changes include StoryEngine runtime and test paths as well as workflows, so this is **not** a configuration-only no-op.

The successor StoryEngine commit showed 17 successful check runs and one skipped check when inspected. Rebasing the FCR `STORYENGINE_PEER_SHA` pin to `dc79a23ffa8e6e5b0964efccdaee7c961b9b9e1d` only selects the next dependency subject: it does **not** establish FCR↔StoryEngine runtime compatibility, passed Playwright, deployability, merge readiness, or outcome proof. The amended FCR candidate requires a fresh exact-head peer-ref comparison, immutable checkout, runtime identity, federation contract and browser witness. Any future StoryEngine main movement invalidates this pin's live-ref equality claim.

No merge, deployment, provider, credential, production, or publication permission is granted by this documentation or pin update.


## Outcome-First agent workflow

`skills/outcome-first/SKILL.md` defines one shared outcome, authority, acceptance and stop workflow for Codex, Claude Code, Gemini, Copilot, Cursor and Windsurf. Thin adapters point to the same source; FCR founder approval, privacy, evidence, exact-head review, merge and deployment gates remain unchanged. This is repository instruction text, not proof of live agent activation.

## October 27, 2026 StoryEngine preview-config peer refresh

FCR PR #1038 passed its local browser journeys and then correctly failed the separate StoryEngine live-ref equality gate because the pinned peer `89e92445dfde114b831e8cf6b5383f42ebccca4d` had advanced to `4601cc3a8297875c97e54717f2aeb47db44d0595`. The successor is one commit strictly ahead and changes only `story-engine/wrangler.jsonc`, adding preview-specific runtime-origin and API rate-limit configuration.

The exact StoryEngine successor completed Agent Contract v1, L99 Promotion Gates, Control Room Test Ledger, Guardrails Playwright, CodeQL, and L99 Story Engine CI successfully. Rebinding `STORYENGINE_PEER_SHA` selects that current evidence subject only. The successor FCR head must still pass live-ref equality, immutable peer checkout, peer runtime identity, directive/receipt/replay checks, and the complete browser witness before pair compatibility is current. No merge, deployment, production, publication, or provider-mutation authority transfers with the pin.

## October 26, 2026 Cloudflare Logpush control plane

`config/cloudflare-logpush.portfolio.json` is the source-only desired-state registry for portfolio Logpush participation. It declares one account-scoped `workers_trace_events` job and the authorized repository set; it does not prove that a Cloudflare Logpush job currently exists or that any destination has received logs.

Active participation must also respect repository-local governance. Investigate-only or historical repositories are excluded from the active Logpush registry even when FCR preserves them for provenance; `jussray/sekret-bip-companions` is therefore not an active participant under its current investigate-only contract. The repository-side cleanup is tracked separately in FCR issue #1036 because that repo requires explicit founder approval before deletion or revert.

Pull-request validation is non-mutating. Provider inspection uses a dedicated read credential. Provider apply remains a separate founder-gated action bound to the exact current `main` SHA, an auditable approval reference, a dedicated write credential, and provider-held destination configuration. A successful apply must complete provider readback before the receipt may claim the desired job is verified.

Destination credentials and destination configuration stay outside source control. Depending on the selected destination, its network policy may also require Cloudflare Logpush source-IP allowlisting or a separately configured dedicated Logpush egress IP. Those provider/network facts require their own observation and are not established by repository CI.

## October 26, 2026: Founder Signal Engine review-only native media campaign MCP

The existing authenticated `/mcp/founder-signal-engine` now has an additive **`plan_founder_signal_campaign`** advisory tool alongside `invoke_founder_signal_engine`. It accepts bounded, public-source and editorial input and prepares platform-specific copy, relevant hashtags, image/video or carousel production directions, truth/reputation flags, 5W1H and non-secret continuity markers. It reuses FCR's existing content-lane registry and points to the Visual Wonder rendered-artifact gate rather than creating a second media authority. No image/video is rendered, no actual recent social posts are fetched, no provider calls are made, and nothing is published or scheduled by this tool. Current evidence is `USER_SUPPLIED_UNVERIFIED`, even if the returned draft looks polished.

The same authenticated MCP now also exposes `review_founder_signal_draft_handoff`, which reconstructs the original campaign and runs its media-bound copy through the canonical first-party post validator. Any matching image/video SHA, rights receipt and Visual Wonder verdict in this path are caller-declared, not independently inspected. A locally valid draft **shape** is not a Buffer or lifecycle draft; `handoffReady` is always false until source, asset, account and exact founder approval checks happen elsewhere. See `src/lib/founderSignalDraftHandoff.ts` and `npm run verify:fse-campaign`.

The source-verification tool `verify_founder_signal_public_source` now independently reads the **public** GitHub repository and exact commit via fixed, bounded GET requests. Unlike the editorial/media handoff, it checks actual repository and commit existence, but **not** whether a feature deployed, whether media is genuine, whether a post was delivered or whether any business outcome occurred. It is read-only and non-authorizing. A missing or private source, API error, or identity mismatch stays HOLD.

A bounded media-byte SHA-256/signature checker is available as a source-level helper for a future authenticated asset reader. It is not a real media-provider connection: it cannot prove image/video licensing, full file integrity, authenticity of the supplied storage stream, brand/reputation suitability, or publication eligibility. It is not wired to the live MCP/Buffer handoff and grants no draft or upload capability.

A separate version-bound media-reader **interface** now ties the canonical FCR asset registry to local SHA-256 byte checking and requires a promoted, same-project asset with asserted rights/authority. It is exercised only with injected mock readers, not real storage; no actual image or video is downloaded, processed in production, uploaded, or published. The result never approves Buffer drafts.

The FSE local FFmpeg receipt-readback bridge now reads actual MP4 bytes beneath a server-trusted output directory and matches their SHA-256/container markers with the existing local renderer receipt. It is exercised by file-integrity negative tests and the existing conditional real-FFmpeg render integration test; it does **not** establish media licensing, visual safety, remote storage, social account connectivity, founder approval, or live publishing. No R2 bucket was present in the connected Cloudflare account at audit time; Supabase project visibility remained unverified.

This source change must not be described as a working Zapier → Buffer → HubSpot integration or a safe-to-publish marketing campaign. Live GitHub visibility, original/licensed media, current founder approval, native Buffer Drafts readback, HubSpot and FCR evidence, and authentic 24h/48h outcomes remain separate proof gates. The original Buffer mode stays draft-only. See [MCP Native Media + Reputation Contract](docs/founder-signal-engine/media-reputation-mcp-v1.md) and `npm run verify:fse-campaign`. No merge or deployment authority is implied.

## October 24, 2026 authenticated founder dock + StoryEngine peer renewal

The public FCR entrance remains available without a session, while the internal `/control-room/` founder navigation dock starts `hidden` with `aria-hidden="true"` and becomes visible only after the existing authenticated `#root .shell` renders. Session/shell loss closes and hides the dock again. This is a UI privacy safeguard only; server-side authorization remains independently required.

The focused mobile browser witness `e2e/conveyor-readiness-proof.mjs` exercises the signed-out → authenticated → signed-out dock transitions, opaque HttpOnly-cookie boundary, and mobile overflow checks with a synthetic fixture. The source and fixture cannot establish live authentication or deployed behavior; require fresh exact-candidate browser evidence.

A fresh GitHub observation resolves StoryEngine `refs/heads/main` to `87501be2da31d12f421b0ed2da49df357fc9fcb1`, two commits strictly ahead and zero behind the prior FCR pin `3c46b3649088ac4c6e1775102ba49abf5c779abf`. All 16 observed exact-head checks completed successfully. Updating the peer selects the next federation evidence subject only. The successor FCR head must rerun live-ref equality, immutable checkout, runtime identity, directive/receipt, replay, and browser proof before federation is current. No merge, deploy, provider-mutation, publication, or production authority transfers with the pin.

## October 24, 2026 StoryEngine model-capability peer refresh

A fresh GitHub observation resolves StoryEngine `refs/heads/main` to `3c46b3649088ac4c6e1775102ba49abf5c779abf` after the additive `.control-room/model-capabilities.v1.json` profile commit. StoryEngine's exact successor head completed Agent Contract v1, CodeQL, L99 Promotion Gates, and Control Room Test Ledger successfully. FCR exact-head Playwright run `40071010317` passed the local E2E harness, then correctly failed its live peer-ref equality gate because it still expected `6b97b78370fbc25d4b4bb88bfeab136eb4c7dc2f`. This repair advances only the pinned evidence subject to `3c46b3649088ac4c6e1775102ba49abf5c779abf`; it does not activate any model runtime, inherit predecessor federation proof, or grant merge, deploy, provider-mutation, publication, or production authority. The successor FCR head must earn its own complete federation/browser witness.


> **Copyright © 2024–2026 Juss Ray. All rights reserved.**
> This is proprietary software. No license to use, copy, modify, distribute,
> sublicense, or create derivative works is granted. See [LICENSE](LICENSE).

Founder Control Room is the provider-independent founder operating plane for governed portfolio work: repository truth, proposals, approvals, evidence, capability control, release control, production verification, rollback, founder-content execution, and cross-project decisions.

GitHub, Cloudflare, Supabase, n8n, Zapier, HubSpot, Shopify, and other providers may supply execution or evidence. None of them becomes the product constitution.

## ACTUAL-FLOW V5.2 — offline verification candidate

The standalone signed-evidence verifier and regression suite are documented in [`docs/ACTUAL_FLOW_FCR_READONLY_INTEGRATION.md`](docs/ACTUAL_FLOW_FCR_READONLY_INTEGRATION.md). Signature verification with an independently pinned key does not establish runtime, deployment, source custody or founder approval. No endpoint, production key or publication authority is introduced.

## October 22, 2026 StoryEngine peer-pin recovery for Council PR #996

PR #996's Council-scoped tests completed, but the broader Playwright workflow stopped at the stale peer-ref guard. Independently observed StoryEngine `main` moved forward from `26b1c34ae7c97c5d1b66a23d6345b3965cfcdc1f` to `1669d920f28bc81ddd04fea6d0bdb5ee41c29ec9` in three commits changing 24 files. All 15 StoryEngine commit checks passed at observation; that evidence is *not* an FCR browser-integration proof. The reviewed pin refresh retains the live-ref-equality guard, immutable checkout and complete FCR-to-StoryEngine Playwright witness. Only the exact successor FCR commit and peer pair may earn new federation evidence. Council cost controls and authenticated founder mission creation remain unchanged; no new live Council verdict is established by CI.

## October 23, 2026 StoryEngine peer refresh for FCR browser federation

A fresh GitHub observation resolves StoryEngine `refs/heads/main` to `6b97b78370fbc25d4b4bb88bfeab136eb4c7dc2f`; the exact peer commit had 15 of 15 check runs successful, last completed at `2026-10-22T23:55:59Z`. FCR PR #1004 at head `607ec05be0bce5639bab36b75c3661a8af751be6` failed step 10, “Verify live StoryEngine peer ref still pinned,” because it still expected `26b1c34ae7c97c5d1b66a23d6345b3965cfcdc1f` ([failed job](https://github.com/jussray/founder-control-room/actions/runs/39875447018/job/120159809873)); the remaining peer-browser steps were skipped after the mismatch. The repair selects `6b97b78370fbc25d4b4bb88bfeab136eb4c7dc2f` as the next evidence subject. This pin does not prove PR #1004 federation or inherit PR #1003's separate exact-head witness; the full PR #1004 witness must pass for its own head. Any later movement of either repository expires pair-specific proof.

## October 16, 2026 StoryEngine peer refresh for FCR browser federation

The FCR Playwright workflow's StoryEngine peer identity was changed from `a6e6a396ed30535af2fd9b1ec2347a84e1a3fbf3` to the separately observed StoryEngine `main` SHA `26b1c34ae7c97c5d1b66a23d6345b3965cfcdc1f`. GitHub comparison showed a forward, 22-commit peer transition, and the successor had 15 passing checks at observation time, including the Control Room federation contract. This pin refresh is a prerequisite for running the FCR-to-StoryEngine browser test, **not** a passing FCR peer witness or an authorization to deploy.

On 2026-10-23 the live StoryEngine `main` was independently observed at `6b97b78370fbc25d4b4bb88bfeab136eb4c7dc2f` and the workflow pin was refreshed to it. The previous `26b1c34…` pin failed the live-ref equality check on the exact head `30c095f5`. This refresh is recovery setup only: federation readiness stays withheld until the exact successor FCR head passes the full witness against the new pin.

The former FCR browser run passed all local Control Room journeys before deliberately stopping on the stale peer-ref check. All predecessor FCR/StoryEngine federation evidence remains historical. Only an exact FCR head which independently checks StoryEngine's live ref, checks out the pinned commit, proves the peer runtime identity, and completes the full Playwright directive/receipt loop can claim current federation integration at this pair. Any movement of either head expires that claim again.

## GitHub Workspace integration candidate

FCR includes a project-linked repository editor and an integrated guarded terminal panel. The terminal operates only through existing mission-bound read-only Git commands and exact commit checks. CI runs a browser integration journey against the real FCR server using test substitutes for external providers. The candidate is not verified as a production release. Product control rooms, including Bip, retain separate product ownership and capabilities.

## Read this README as a truth surface

Founder Control Room separates four states that are easy to blur together:

```text
SOURCE IMPLEMENTED
-> the reviewed contract/code/tests exist

CONFIGURED
-> required provider/runtime bindings were independently observed

ACTIVE
-> the intended live execution path was exercised

PROVEN
-> exact-version evidence supports the claimed outcome
```

`SOURCE IMPLEMENTED` is not a weaker spelling of `PROVEN`. A source file, green test, merge, provider upload, scheduler acknowledgement, or HTTP 200 proves only the layer it actually observed.

**Current identity is resolved at use time** from the applicable authority. A hard-coded SHA, PR body, issue comment, screenshot, webhook, workflow result, or provider response becomes historical evidence when its load-bearing state moves.

For a present-tense claim:

1. resolve the current repository/default-branch identity;
2. bind source and CI evidence to that exact identity;
3. keep repository, provider, deployment, runtime, browser, database, publication, analytics, and human-outcome truth separate;
4. use the applicable freshness gate or Truth Lease when the claim can decay; and
5. mark predecessor evidence `HISTORICAL`, `STALE`, `SUPERSEDED`, `UNKNOWN`, or `BLOCKED` instead of silently carrying it forward.

Exact SHAs belong in receipts, PRs, artifacts, incidents, and provenance. The README deliberately does not freeze one SHA as permanent “current truth.”

## What is implemented in source now

### Repository and mission control

FCR models projects, proposals, missions, exact refs, verification runs, evidence, approval state, and bounded repository operations behind provider-neutral interfaces.

The existing Worker schedule includes an hourly AI provider change watch in `src/external-use/aiProviderChangeWatchService.ts`. It searches Exa for OpenAI, Anthropic, and Perplexity results, accepts only official provider-domain URLs, stores fingerprinted candidate receipts in FCR's existing `events` inbox, records source coverage, and emails a review-only digest through FCR's existing email binding. Search-derived coverage remains `PARTIAL`, each candidate requires review, and account entitlement and project impact remain `UNKNOWN`; this source implementation does not prove that it is deployed or that a peer handoff is active. See [`docs/AI_PROVIDER_CHANGE_WATCH_CONTRACT.md`](docs/AI_PROVIDER_CHANGE_WATCH_CONTRACT.md).

Branch creation through `src/http/routes/approvals.ts` is now an exact-action governed repository mutation. A fresh `create_branch` proof and authenticated founder execute request cause FCR to issue a server-derived `AuthorityEnvelopeV1` bound to `github.repository.create_branch`, repository scope, exact branch arguments, current mission-state fingerprint, tool-call identity, expiry, founder identity, and idempotency key. The authority lifetime starts from the server-observed execute request time, not the proof receipt timestamp, so proof freshness and authority expiry remain separate fail-closed windows. FCR reserves the execution before the external write, re-reads mission state immediately before mutation, and `executeAuthorizedCreateBranch()` must reject drift before `RepositoryProvider.createBranch(...)` can be reached. A pending or ambiguous execution remains reconcile-before-retry; source and CI proof of this membrane do not by themselves prove that a live GitHub branch was created.

### First-party video rendering

FCR now owns a bounded first-party video-rendering path instead of treating video production as an external-provider-only capability. `src/lib/mediaFfmpegRender.ts` renders declared graphic timelines through a local `ffmpeg` process and verifies the produced MP4 with `ffprobe`; `scripts/render-video.mts` exposes that adapter through the repository CLI, and `.claude/skills/makevideo/SKILL.md` maps FCR-owned `/MAKEVIDEO`, `/makevideo`, and ordinary video requests to the same renderer.

The renderer is intentionally narrow. It accepts validated timeline specs, bounded dimensions/frame rates/segment counts/durations, optional still-image assets, timed text and graphic motion, and optional synthesized audio. It fingerprints the normalized input, source assets, and fonts; records the output SHA-256 plus ffmpeg/ffprobe versions; and fails closed when the probed dimensions, duration, codecs, audio presence, or deterministic frame count do not match the declared timeline. Output is classified as `GRAPHIC_ANIMATION` and the adapter explicitly returns `truthAuthority: false` and `publishAuthority: false`.

```bash
npx tsx scripts/render-video.mts --input <timeline.json> --output <output.mp4>
npx vitest run src/lib/__tests__/mediaFfmpegRender.test.ts
node scripts/verify-video-playback.mjs --media <output.mp4>
```

A successful render authorizes bounded byte production only. It does not grant truth, release, publication, billing, deployment, or cross-project authority. FCR does not route its own render through Chief, Se’kret Bip, StoryEngine, or an external media provider unless a separate current capability and authority decision explicitly selects that route. The dedicated `.github/workflows/video-renderer-proof.yml` is the exact-head CI witness for invocation plus Playwright playback; predecessor green becomes historical whenever the FCR head moves.

### Capital control architecture

`src/governance/capitalControlArchitecture.ts` now defines the FCR-owned `fcr/capital-control-architecture@v1` contract for reasoning about future portfolio-level and project-level investment lanes while preserving founder control and project ownership boundaries. Its current architecture state is **`design_only`**. That means the source contract and tests exist, but FCR does not claim that a parent entity, project subsidiaries, share classes, cap table, valuation, securities terms, or a public offering have been legally formed or verified.

The evaluator can require evidence labels for issuer identity, legal-entity status, governing documents, cap table, security terms, post-change control, project ownership boundaries, asset ownership, transfer instruments, offering compliance, intermediaries when required, and disclosures. It hard-blocks automated surrender of founder control and investor operational authority, and it keeps economic ownership separate from repository, deployment, provider, credential, and product-execution authority.

The v1 evaluator is advisory-only: it never returns `ALLOW`, always returns `executionAuthorized:false`, and cannot convert caller-supplied `legally_verified` state or evidence labels into legal truth or execution authority. Consequential capital actions remain `DENY` or `RECONFIRM` until a separate trusted evidence path verifies provenance and a separate founder/legal authority receipt permits the real-world action. Legal-state claims such as parent formation also remain `RECONFIRM` until trusted external evidence is bound. See [`docs/CAPITAL_CONTROL_ARCHITECTURE.md`](docs/CAPITAL_CONTROL_ARCHITECTURE.md).

### FCR and Chief product boundary

Founder Control Room and Chief are standalone peer products. `config/founder-chief-pair.contract.json` keeps their technical topology separate and now also records commercial independence: Chief’s default role is `standalone-product`, its default packaging is `chief-owned-offer`, and any bundle with FCR or another first-party product must be an explicit go-to-market choice rather than an identity collapse.

Bundling does not merge product identity, runtime, authority, receipts, pricing truth, or evidence. Chief may have its own customer-acquisition path, pricing, licensing, deployment, or service layer, but standalone-product status does not prove deployment, product-market fit, revenue, retention, or paid demand. FCR remains the founder operating plane; it does not become Chief’s runtime merely because the products can cooperate.

### Founder Home surface

The signed-in Control Room at `/control-room/` opens on a **Home** tab rendered by `public/control-room/app.js` (styles in `public/control-room/styles.css`): a sidebar of in-app tabs plus links to the sibling Control Room pages, a hero with the `ULTRATHINK` headline, a Chief/Council panel with a founder chat composer plus links into existing surfaces, a KPI strip, and Projects / Today's focus / Live signals panels. Every KPI figure is derived from JSON the founder API returned in the session (`/projects`, `/dashboard/tasks`, `/dashboard/activity`, `/l99/status`, `/dashboard/costs`) and each tile carries a `data-truth` marker: `observed` only after that read succeeded, `unknown` (shown as `UNKNOWN` with "not read yet" or "read failed") before it settles or when it fails, and `not-wired` (shown as `Not connected`) for revenue and community, which have no source in FCR. The sidebar systems status is rendered as not observed. Read-audit events the page load itself produces (`*_read`) are excluded from the Live signals panel and count, and windowed reads are labelled when they hit the server window. The Home tab embeds the real projects module, so `#new-project-form` and `#project-list` remain the first signed-in screen; the tab ids consumed by `stack-router.js` and `e2e/run.mjs` are unchanged (`home` is prepended and some labels changed).

The Council transcript follows a new send and its reply while you are at the latest message. If you scroll up while waiting, your reading position stays put and **New Council reply** takes you back to the latest message. The browser proof covers this on a phone-sized viewport with fixture responses; it is not production account or provider proof.

`npm run verify:founder-home` runs `e2e/founder-home-dashboard-proof.mjs` (also wave two of `npm run verify:parallel`): real Chromium against the checked-out `public/` directory served with the `public/_headers` Content-Security-Policy, with the founder API stubbed at the network boundary. It proves the first paint claims nothing as observed, rendered KPIs equal the served data once reads settle, `*_read` rows are excluded, not-wired tiles contain no digits, failed L99 / projects / activity reads show `UNKNOWN` with "read failed" while sibling reads stay observed and the banner names every failed read, the `?tab=` deep link still activates a tab, bottom-of-tab submit buttons scroll clear of the fixed launch dock, nothing overflows at 1280, 1440, or 390, no console errors occur under the production CSP, and the signed-out surface still renders the magic-link card. It does not prove the real Express routes, Supabase, GitHub, or production deployment; `npm run test:e2e` and CI remain that authority.

### Claude Cowork and shared GitHub source

FCR now presents Claude Cowork as a governed founder-stack work surface, not as a second repository or approval plane. For repository work, Claude, Claude Code, and Cowork must resolve the authoritative GitHub repository, branch, and exact current head and bind their Council round to that same evidence subject. Workspace copies, attachments, exports, and model memory remain working context until reconciled against current GitHub source.

Actual Cowork access to GitHub depends on the user's Claude-side GitHub connector and its current permissions. This repository source does not prove that connector is configured or authorized in a particular Claude session. Durable repository changes return through GitHub commit, pull-request, diff, check, and review evidence.

The current FCR Cowork lane intentionally labels its native receipt integration as **not wired**. Generic Activity entries are not promoted to Cowork receipts, and FCR does not claim Cowork-specific receipt ingestion until a separately reviewed adapter exists and is proven. Council participation, connector availability, or Cowork tool access grants no merge, deploy, provider, credential, billing, publication, deletion, or founder authority.

### Founder-selected GitHub Auto-merge

When the authenticated founder enables GitHub's native Auto-merge on an individual PR, that is the founder's **native GitHub merge instruction**. GitHub queues the PR until every configured required check, review-thread resolution and branch protection or merge-queue condition passes; no second human reviewer or manual founder approval is imposed by the checked-in founder-only native phase. Checks that are merely optional are not automatically blockers, so all load-bearing proof must be configured as required. The PR Continuity observer records provider state (`auto_merge_intent`) and the verified founder actor (`founder_auto_merge_selection`) distinctly. Neither label is a formal GitHub `APPROVED` review, an in-app FCR authority token, merge completion or deployment proof. The separate FCR in-app merge route still requires its authenticated exact-candidate founder-final receipt and independent deterministic proof. Source phase and current live ruleset must always be reported separately.

### PR continuity

The repository has machine-enforced PR continuity. Eligible same-repository branches may roll forward when their live base moves, but every head movement creates a new proof subject.

```text
main/base moves
-> trusted continuity re-observes the PR graph
-> eligible branch rolls forward conflict-free
-> predecessor CI/review/runtime/provider/Playwright proof expires
-> exact successor proof reruns
```

Continuity never rolls founder approval, merge authority, deploy authority, publication authority, provider-mutation authority, spend, deletion, or destructive authority forward automatically. **Proof rollover is allowed only by re-verification. Authority rollover is not.**

Under the current merge canon, `merge_authority: true` means only that the governed merge capability/authority class is available. It never means the current candidate is approved. Every merge requires fresh explicit founder approval bound to the exact repository, pull request number, current base SHA, and current head SHA. If that exact approval is absent, ambiguous, or stale, the agent or operator must ask and stop. Any base/head movement expires both predecessor proof and predecessor merge approval.

See [`docs/PR_CONTINUITY.md`](docs/PR_CONTINUITY.md).

### Repository federation and StoryEngine

FCR can issue a separately approved, bounded product-build directive to a product-owned control-room contract. The current StoryEngine federation seam is intentionally narrow:

- exact target: `jussray/StoryEngine` / `l99` / `storyengine-control-room`;
- required proof includes `node-test` and `playwright`;
- the canonical directive is sent at the request-body root;
- FCR validates the peer contract before dispatch;
- StoryEngine validates independently;
- FCR binds exact peer runtime identity before and after execution;
- the returned receipt must bind to the exact directive; and
- the receipt cannot claim merge, deploy, or provider mutation.

Source wiring and unit tests do **not** prove the current peer runtime is reachable or that the federation loop is green for the current FCR head. That requires exact-head runtime/browser evidence.

The StoryEngine peer pin is an evidence identity, not a durable alias for “current StoryEngine.” If the separately versioned StoryEngine carrier moves, earlier FCR Playwright green remains historical for its pinned peer. FCR must bind a separately exact-head-proven StoryEngine successor and rerun the complete FCR → StoryEngine → receipt → FCR browser/runtime witness before making a current federation claim.

Because `.github/workflows/playwright.yml` carries that peer evidence identity, changing `STORYENGINE_PEER_SHA` is itself a truth-sensitive transition. Review the successor peer's source and executed checks before updating the pin and structured documentation-truth receipt; the successor FCR/StoryEngine pair remains unproved until the complete exact-head federation witness passes.

See [`docs/REPOSITORY_FEDERATION.md`](docs/REPOSITORY_FEDERATION.md).

### Jira work automation

The manual [Jira live provider probe](docs/JIRA_LIVE_PROVIDER_PROBE.md) binds its POST to the approved full runtime SHA in addition to the `/version` preflight. The authenticated ingress rejects missing, malformed, or mismatched probe bindings before provider dispatch, so a rollout between requests cannot turn a post-effect mismatch into false prevention. Ordinary authenticated Jira observations retain their existing contract. Dispatch receipts still require independent Jira readback before any end-to-end outcome claim.

FCR owns the bounded Jira source contract, authenticated service ingress, and importable n8n workflow artifact. The artifact ships inactive and carries no Jira credential authority.

Current truthful status is:

**source implemented / provider activation unverified**

Do not call the lane live until Jira Automation, n8n, credentials, provider serialization or durable dedupe, exact deployed FCR identity, one controlled mutation, exact receipt reconciliation, and independent Jira readback are proven.

Keep `N8N_JIRA_AUTOMATION_ENABLED=false` until that activation gate is satisfied.

See [`docs/JIRA_AUTOMATION.md`](docs/JIRA_AUTOMATION.md).

### GitHub merge governance

The repository contains FCR's founder-final merge policy, deterministic independent-review contract, exact-head evidence checks, provider-backed GitHub App witness rules, thread resolution, CodeQL floor, and stale-proof handling.

Source policy is not live GitHub provider truth. Current rulesets, bypass actors, required checks, native review settings, and provider enforcement require fresh GitHub provider readback before a merge decision.

Founder self-approval is not relabeled as independent review. The canonical path keeps deterministic independent review and authenticated exact-candidate founder-final approval separate. Merge capability and merge approval are also separate: green evidence, mergeability, review requests, `merge review`, broad `approved`/`cont` language, or `merge_authority: true` cannot silently authorize integration. Before every merge, the founder must explicitly approve the exact current repository, pull request number, current base SHA, and current head SHA; if the candidate moves, approval expires and must be requested again. The in-app FCR merge route in `src/http/routes/approvals.ts` enforces the base half of that rule in source: immediately before provider integration it re-resolves the live base ref and fails closed with `Base moved after verification` (HTTP 409) unless it equals the pinned reviewed base SHA. This is source and mock-test evidence only, not live GitHub ruleset proof.

For Chief governance, FCR contains a **read-only trusted observation and reconciliation-planning boundary** pinned to `jussray/chief-ai-machine` and Chief ruleset IDs `20818149` and `21261587`. It uses the repository-scoped FCR GitHub App installation-token path rather than caller-supplied PAT/token authority, preserves required-check `integration_id` identity, requires complete bypass and deployment readback, accepts provider-native bypass actors such as DeployKey entries whose `actor_id` is null, and fingerprints the complete provider observation. The founder-approved desired topology requires `Verify candidate ProofMode runtime with Playwright` on no-bypass exact-head ruleset `20818149` with GitHub Actions integration `15368`; that App binding is necessary but does not independently prove the workflow file or event that produced the check. The governance-boundary unconditional merge checks narrow to `Typecheck` and `Verify operational authority`, desired bypass actors are empty, and strict status freshness is required. `Cloudflare Production` and `proofmode-access-admin` are removed from the pre-merge desired state but remain explicit post-merge/current-main production-proof obligations. The plan is bound to complete provider fingerprints, declares unmanaged security-rule preservation requirements, and remains non-authorizing. Existing non-FCR ruleset mutation stays fail-closed until a separately reviewed drift-safe execution design is explicitly authorized and followed by fresh provider readback. This boundary never grants provider mutation, merge, deploy, production-proof, or execution authority.

See [`docs/FOUNDER_MERGE_AUTHORITY.md`](docs/FOUNDER_MERGE_AUTHORITY.md).

### Capability authority

`.control/capability.json` is the **canonical capability authority** for repository capability declarations.

`.control/capability.yaml` is a compatibility pointer, not a second source of capability, deploy, runtime, health, or rollback truth.

Keep the layers separate:

```text
canonical capability declaration
-> repository verifier proof
-> provider/tool configuration
-> active execution capability
-> observed outcome proof
```

### Proof-weighted model capability market

`src/lib/modelCapabilityMarket.ts` adds a task-specific routing layer for Council operators. Public launch benchmarks and provider claims are discovery signals only: they enter as bounded priors and cannot by themselves make a model primary, prove an outcome, or grant execution authority. Promotion requires fresh local receipts for the same task class; the primary-eligibility gate now requires enough independently proven samples **and verified completed outcomes**, not raw provider responses or verified failures/blocked stops. Stale observations expire, false-green behavior is penalized, and any fresh authority-boundary violation (including an unproven or malformed violation observation) blocks promotion.

The market may recommend a primary, an independent challenger from another provider family, and shadow trials for promising unproven models. Every route remains explicitly non-authorizing (`selectionAuthority: false`, `executionAuthority: false`). Founder approval, repository/provider gates, provider readback, Playwright for load-bearing browser claims, and outcome verification remain separate. See [`docs/MODEL_CAPABILITY_MARKET.md`](docs/MODEL_CAPABILITY_MARKET.md).

The market's intended first receipt source is the operator relay: `src/lib/capabilityObservationFeed.ts` folds relay responses into per-operator, per-task-class observations (only independently verified exact response hashes whose contents still match their canonical digest count as proof; false green = completed without evidence; authority violation = any `authorityRequested` other than `none`; stale, duplicate, in-flight and foreign-operator receipts excluded). State: the ranking and the fold are **contract-capable** tested source; relay responses are not yet persisted, no outcome verifier exists, and no live route calls the market — advisory, not enforced routing.

### Founder-content execution

The founder-content architecture separates story, authority, transport, and outcome:

```text
verified evidence
-> Chief proposes public-safe copy
-> Sauce Guard removes private machinery
-> temporal claim classification
-> authenticated Current You confirms exact copy
-> FCR persists one-shot approval authority
-> execution-time revalidation
-> first-party LinkedIn where configured and proven
   or provider-neutral n8n / bounded connector route where applicable
-> provider readback
-> FCR outcome receipt
-> observation-only analytics
```

A draft, provider acceptance, or n8n execution is not publication truth. **Provider readback** is the terminal external-state evidence for the route that actually ran.

The current Postiz source integration is deliberately narrower than publication. `src/lib/postizMcpLifecycleAdapter.ts` may use the server-held `POSTIZ_API_KEY` only for bounded MCP account discovery and post-status readback (`integrationList` and `postsListTool`). It does not expose Postiz `schedulePostTool`, `publish_now`, or any other provider-write path through the generic MCP/readback boundary. A Postiz-reported `PUBLISHED` state without a destination-native permalink or equivalent independently verified terminal artifact remains provider-reported state, not FCR publication truth. Live Postiz authentication, endpoint health, connected-account state, and provider outcomes remain separately unproven until current runtime/provider evidence observes them.

The governed Founder Content n8n production-source lane is source-enabled only when its reviewed configuration sets `N8N_FOUNDER_CONTENT_ENABLED=true`, restricts the enabled provider to Buffer, pins workflow identity `fcrFounderContentV1`, and pins n8n runtime `2.32.6`. That source state does not prove the canonical Worker was deployed with the four required provider-held n8n secret bindings, the production workflow was published at the exact expected fingerprint, the database migrations were applied, or Buffer accepted a schedule. CI may prove the checked workflow on an isolated real n8n runtime without proving production use. Present-tense `live`, `used`, `scheduled`, or `published` claims require exact deployed runtime identity plus provider-native readback.

Investor email is a separate authority class and must not auto-send without the applicable policy, recipient-specific qualification, and send authority.

### Content evidence and Trend Radar

FCR's `content-outcome-learning@v1` Attack 3000 adapter and `evaluateContentTrendRadar` are source-level observation and recommendation capabilities inside the existing ULTRATHINK content lane. They do not create a separate publishing system and do not make analytics or trends authoritative merely because a caller labels them `CURRENT`, `VERIFIED`, or `EMERGING_SIGNAL`.
Founder-content metrics can also enter the existing founder-content lifecycle through an authenticated bounded CSV-import route. The route reuses `content-metrics-csv@v1`, binds every observation to the stored post content fingerprint, provider, account, and one page identity, rejects future observations, and persists only normalized observation rows through the service-role store. Raw CSV is not durable state. The durable receipt is normalized as untrusted data at the application boundary and cannot grant publication, freshness, or strategy-mutation authority. Source code and a committed migration do not prove the production schema was applied or that current LinkedIn analytics were observed.
Founder-content outcome metrics are account-bound evidence. When a connector is scoped to one account type or lane, such as a Facebook brand Page, FCR must not donate that observation to a different account identity such as a personal profile. Out-of-scope account metrics remain `UNKNOWN` rather than becoming synthetic zero, and account/lane identity participates in the observation hash. This remains observation-only evidence and grants no publication, provider-write, merge, deploy, spend, or external-contact authority.


Attack 3000 content evidence must bind publication and metrics to one observation identity, content fingerprint, provider, comparable window, completed measurement state, and explicit evaluation time. The adapter independently checks observation/window timestamps, bounded future skew, and an explicit freshness expiry; `CURRENT` alone is insufficient. Distribution evidence such as publication, impressions, reactions, comments, and profile views is not business demand by itself. Supporting external-demand evidence must retain its own evidence references plus a downstream attributed signal. Metric stop floors are evaluated only from their relevant current observation and cannot fire before verified publication and a completed measurement window.

The Trend Radar ranks sourced signals using timeliness, audience interest, content potential, founder fit, closest-legitimate-dollar relevance, competition opportunity, saturation, and content-fingerprint similarity. First-wave eligibility requires evidence id + source + `observedAt` that is current against the explicit evaluation time; the default evidence window is seven days with a two-minute future-skew tolerance. Evidence-less, unattributed, malformed, stale, future-dated, prediction-only, or incompletely framed candidates cannot enter the first wave. Rankings remain advisory and authorize **no publish, scheduling, spend, provider, merge, deploy, or external-contact action**.

The authenticated founder-content conveyor now exposes `fcr/youtube-growth-evaluation@v1` at `/automation/conveyor/founder-content/youtube-growth/evaluate`. This route makes the existing evidence-gated `TEST_AND_VALIDATE -> DOUBLE_DOWN -> SCALE` evaluator reachable without turning it into an execution lane. It rejects malformed experiments, measurements, continuity fingerprints, thresholds, targets, unknown fields, and duplicate repeatability receipts before they can produce a stronger recommendation. A returned `ADVANCE` is advisory strategy evidence only: it authorizes no publication, scheduling, spend, provider mutation, scale execution, merge, or deploy. YouTube publication state, YPP eligibility, revenue, and other provider outcomes remain UNKNOWN until separately proven by authoritative provider/outcome evidence.

Founder-content approval reservations are deterministic for the same founder, platform, normalized public thesis/opening hook, and Current You intent. A retry after a lost issuance response may recover only the exact still-active stored reservation with matching approval id, founder, proposal hash, public payload hash, and platform. Mismatched, consumed, revoked, expired, or otherwise non-current reservations do not recover and do not create fresh authority.

See [`docs/founder-signal-engine/linkedin-analytics-continuity.md`](docs/founder-signal-engine/linkedin-analytics-continuity.md) for the bounded analytics, Trend Radar, and approval-retry evidence contract.

### Cloudflare and production release

Canonical source topology is:

```text
foundercontrolroom.org
  -> Cloudflare Pages project: founder-control-room
  -> browser/static assets
  -> dynamic API through the Pages `FCR_API` Service Binding in source

api.foundercontrolroom.org
  -> canonical Worker: founder-control-room
```
Public discovery artifacts such as `/robots.txt`, `/sitemap.xml`, `/llms.txt`, and `/crawlers.json` are static Pages assets and must be served through the `ASSETS` binding; API-owned callback assets remain routed through `FCR_API`. This source routing rule does not make crawler policy authentication and cannot grant provider, deploy, publication, or mutation authority.

Source dependence on that topology is not proof the live provider is configured correctly.

The canonical Worker's recognized browser origins are declared by `FOUNDER_ALLOWED_ORIGINS` in `wrangler.worker.toml`: the apex `https://foundercontrolroom.org` and the checkout subdomain `https://checkout.foundercontrolroom.org`. Recognition is source configuration for browser-origin checks; it is not proof that the checkout origin is deployed or serving live traffic.

The dedicated review-email Worker uses the same truth separation. `wrangler.email.toml` declares the `founder-control-room-review-email` Worker identity, source entrypoint, Cloudflare account, private `FOUNDER_CONTROL_ROOM_API -> founder-control-room` Service Binding, and the single Wrangler-managed desired route `review@foundercontrolroom.org`. Wrangler 4.113+ may reconcile that literal Worker Email Routing rule during deploy, but source verification or deploy success is not provider readback and cannot by itself set `email_trigger_reconciled=true` or prove that an inbound email invoked the Worker. Cloudflare route readback, the zone-level subaddressing setting required for `review+<context-uuid>@...`, and real runtime email evidence remain separate receipts. If the dedicated Worker does not exist yet, the reconciliation lane first bootstraps the Worker from a temporary config with `addresses` removed, proves the private Service Binding, records `provider_secret_bootstrap`, and stops before any Email Routing rule can move mail.

`public-web-observation-v1` is an FCR-owned, provider-neutral product contract. FCR's governed research hub resolves a bounded read-only adapter at runtime, and adapter identity remains evidence rather than product authority. The capability itself requires no provider-specific runtime secret; provider configuration, adapter availability, source truth, and downstream outcomes remain separate proof planes.

`OPENAI_API_KEY` follows the same split authority. The canonical Worker registry requires the provider-held runtime binding because live FCR OpenAI paths consume it. GitHub Actions may separately hold the same logical credential for CI-only consumers such as the bounded AI Failure Repair workflow, but the Actions copy is not runtime proof and must not be copied into the Worker during deploy. `Runtime Secret Proof` derives its complete required-name set from `wrangler.worker.toml`, asks Cloudflare only for secret names, fingerprints that registry, and never reads or prints secret values. If the Cloudflare observation credential is malformed or unusable before enumeration, every unobserved runtime-secret presence claim remains `UNKNOWN`/`BLOCKED`, not missing. A failed deploy-plane job produces a names-only `rollback-receipt` with the attempted head SHA and job results, retained for 90 days. It records failure, not rollback execution or recovery; a reconcile-only failure may be masked by continue-on-error.

The Worker-only reconciliation workflow must run the same canonical Cloudflare runtime-secret **name** check inside its authority gate, before its first secret write or deployment. It derives requirements from `wrangler.worker.toml [secrets].required` and may exclude only the fail-closed `FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON` that it itself writes afterward. A missing name or unavailable Cloudflare enumeration blocks reconciliation; source declarations or historical runtime receipts never satisfy the live gate. No values are read, and passing the gate does not prove credential validity, API identity, or permission to deploy.

The canonical Deploy workflow's production authority gate applies the same name-only discipline before mutation. It enumerates the provider-held Worker secret names with `wrangler secret list --format json` and compares them against the required registry. Because the pinned Wrangler writes human authentication notices to stdout ahead of the JSON when it authenticates through an environment-variable API token, the gate extracts the JSON list from the receipt text before parsing it, and it fails closed with a named receipt error when no JSON list is present. The check observes names only; it never reads secret values.

Worker-only production reconciliation now has a second, separately verifiable release gate: direct `api.foundercontrolroom.org/version` and public `foundercontrolroom.org/version` must both return the canonical Worker service header and exact approved source SHA. The Pages `FCR_API` service binding, API Worker custom-domain assignment, Cloudflare request-tracer simulation, and a successful GitHub build are configuration or test evidence, **not** substitutes for these live response receipts. Missing public identity evidence fails the workflow closed rather than weakening Pages' identity check.

The first-party FCR Shopify paid-order ingress follows the same boundary. `FCR_SHOPIFY_WEBHOOK_SECRET` and `FCR_COMMERCE_HASH_SALT` must be installed as provider-held Worker secrets before the commerce ingress is activated; under the founder Path B gate (2026-10-30) they are declared in `wrangler.worker.toml [secrets].optional`, so they no longer block canonical Worker promotion, and the ingress must fail closed while either name is absent. Source merely declares their names. Their presence cannot prove that Shopify registered the `orders/paid` callback, that the deployed Worker serves the exact commerce head, that the production Supabase migration exists, or that any payment was collected; those claims require separate provider, deployment, database, runtime, and revenue receipts.

Production does not deploy merely because `main` moved or a Cloudflare build succeeded. A production claim remains incomplete until the authorized lane proves, for one exact candidate:

- current deployment authority;
- required deployment configuration/bindings;
- provider mutation success for the authorized scope;
- migration evidence only when database mutation is actually in scope;
- canonical Worker identity;
- `/health` and `/version` identity;
- Pages/API routing and service identity;
- required runtime/browser proof; and
- rollback ownership.

A production-specific Truth Lease composes already-authoritative observations. It does not manufacture missing provider/runtime facts.

The privileged post-Deploy Playwright witness is an **independent verifier**, not an executor for the Deploy-run checkout. It must run only for a successful `workflow_dispatch` Deploy run from `main`, execute trusted witness source, and treat the Deploy run SHA only as release evidence to compare with the deployed Worker and public browser/runtime identity. A `workflow_run` SHA must never become executable authority merely because the upstream workflow succeeded.

### Chief ProofMode Access recovery

Chief Access recovery is a bounded Cloudflare authority lane, not a second control plane. The only supported mutation entry point is the founder-authored command on FCR issue #485; that bridge revalidates exact FCR `main`, the immutable Chief preview origin, the founder identity, and an auditable repair approval reference before invoking the repository-local reusable recovery workflow. The recovery workflow has no standalone `workflow_dispatch` mutation surface.

Read and repair authority remain separate. A read-only `check` may inspect the exact Access application/policy/token binding and emit a sanitized receipt, but it performs no provider mutation and cannot claim browser/runtime success. `repair` requires separate admin authority and remains limited to one exact-host Service Auth policy creation for one resolved service-token identity; DNS, Worker routes, deployment, database, ruleset, and secret mutation remain out of scope.

Service-token selection is specificity-first, conflict-detecting, and line-safe. Chief-specific protected configuration may fall back to the documented generic alias only when the two sources do not conflict. The selected non-secret identity is fingerprinted for continuity; selector presence is configuration evidence only and never proves the credential is valid or the runtime can authenticate.

A provider write is not assumed absent merely because the request failed. Before mutation, FCR binds the exact target application and service-token identity into a provider-subject fingerprint and records `REPAIR_IN_PROGRESS`. A failed or ambiguous write becomes `RECONCILE_REQUIRED`; later evidence for another subject cannot clear that latch, unresolved legacy reconciliation state remains blocking through the v2 transition, and blind retry is blocked until the same provider subject is read back. A successful policy repair still does not prove Chief runtime health. Exact-current production Playwright and runtime identity remain separate required evidence.

### Evidence Trust Plane

The Evidence Trust Plane keeps observation, provider readback, evidence validity, freshness, and action ceilings separate.

Current source includes receipt/evaluator foundations that can classify whether exact GitHub evidence is suitable to prepare merge review. This does **not** claim durable evidence persistence is universally wired. `ledgerState` remains supplied state where a separately reviewed persistent writer/store has not been proven.

Even a valid current receipt cannot by itself authorize merge, deploy, production promotion, issue closure, secret mutation, policy mutation, billing, publication, or deletion.

### Founder Capital Decision

The Founder Capital Decision surface is an evidence-evaluation capability, not a financing actuator. It can turn founder-supplied and verified fundraising context into a decision card, surface dilution and option tradeoffs, and return `HOLD` when required evidence is stale, missing, or insufficient.

Its authority ceiling is explicit: a capital decision card, score, option set, or browser rendering **does not grant financing, spend, investor-contact, fundraise, merge, deploy, publication, or execution authority**. Missing or stale evidence removes derived certainty rather than preserving an earlier recommendation. Browser and route tests prove only the source behavior they exercise; they do not prove that financing occurred, that an investor was contacted, or that a current external outcome exists.

### Guarded terminal

The terminal executes only registered commands against an exact verified checkout. It does not accept arbitrary shell strings, caller-selected executables, redirections, pipes, or unreviewed environment mutation.

A terminal result is verification evidence only for the command and exact checkout that actually ran.

### MCP and provider bridges

FCR can declare and govern bounded MCP/provider capabilities, including the source contract for a read-only FCR MCP bridge. Repository declarations prove wiring only. Live secret presence, provider authentication, endpoint health, deployed runtime identity, and mutation authority require separate current evidence.

Componecat is one such bounded source capability: its registry entry is read-only portfolio architecture/catalog context for active projects. Catalog discovery does not grant project ownership, repository mutation, merge, deploy, provider-write, or publication authority, and continuity-only/external project identities do not inherit access merely because they exist in the broader portfolio graph.

## Data boundary

Founder Control Room uses its own data/control boundary. It must not become a broad back door into Se'kret Bip private user data or another product's customer data.

Repository manifests, operational packets, analytics, receipts, and public content should minimize retained data and keep credentials, private prompts, raw diffs, private provider payloads, customer/private data, and proprietary mechanics out of public surfaces.

## Authority model

| Action | Required authority |
|---|---|
| Read project/evidence | Founder-authenticated or explicitly public-safe read |
| Run bounded verification | Applicable founder/repository authority |
| Create branch | Fresh `create_branch` proof + authenticated exact execute request + server-issued `AuthorityEnvelopeV1` + execution reservation + fresh mission-state revalidation + repository write authority |
| Merge through FCR | Exact-head machine proof + deterministic independent review + fresh explicit founder approval bound to exact repo/PR/base/head + authenticated exact-candidate founder-final receipt + repository authority |
| Merge through live GitHub | Same fresh explicit exact-candidate founder approval + separate live GitHub ruleset/provider authority and fresh readback |
| Deploy / mutate production | Separate exact production authority |
| Database migration | Separate migration/database authority |
| Credentials / secrets | Separate credential authority |
| Publication | Exact route-specific Current You authority + FCR one-shot approval claim + provider outcome proof |
| PromptOS registry promotion | Exact founder decision + trusted live-state revalidation + atomic one-shot consume + server-side effect gate + provider-native outcome proof |
| Investor email | Applicable policy + recipient qualification + send authority |
| Billing / destructive action | Separate exact authority |
| Rollback | Separate rollback authority |

No approval silently carries into another authority class, and merge approval does not carry into a different repo/PR/base/head candidate.

## Documentation truth gate

The canonical `skills/ultrathink-devil/SKILL.md` and mirrored `.ai/skills/ultrathink-devil/SKILL.md` define the v1.1 TRUE-first, Runtime First-Class 5W1H, ATTACK N, Socratic falsification, decision-lens, repository-native implementation, and exact-head proof workflow; `.claude/skills/ultrathink/SKILL.md` remains the Claude Code entrypoint. Runtime evidence is retained only as a redacted or hash-bound envelope: raw credentials, private provider payloads, and customer/teen data stay in their already-authorized source systems. The media router's required founder-skill registry and contract test now expect ULTRATHINK/DEVIL `1.1.0`. These are repository-source and test contracts only. They do not prove that an agent runtime loaded the skill, that a provider or database was accessed, or that any merge, deployment, publication, or external action occurred. The Documentation Truth verifier explicitly registers all three canonical ULTRATHINK paths as truth-governance-sensitive, so future changes to them require same-range README, audit, and path-bound receipt updates.

README files, current-state docs, PR descriptions, issues, AI operating contracts, and runbooks are part of the control surface when humans or agents use them to make decisions.

For truth-sensitive architecture, provider, evidence, workflow, capability, publishing, security, or launch changes:

```text
change operational truth
-> refresh README + applicable current-state docs in the same bounded PR
-> update docs/DOCUMENTATION_TRUTH_RECEIPT.json with path-bound invariants
-> run Documentation Truth on the exact head
-> require Documentation Truth inside CI / Required Gate
-> merge only through the normal authority membrane
-> re-observe provider/runtime facts after integration before reusing present-tense claims
```

Economic Intelligence execution truth is part of this truth-sensitive surface. Changes under `src/economic-intelligence/` or `src/http/routes/economicIntelligence.ts` can change the receipts, provenance, freshness, gate state, or decision framing future operators use for civic and financing work, so they must refresh this README and a current path-bound Documentation Truth receipt. Historical snapshots include only receipts observed on or before the requested UTC date; a receipt remains current through its stated validity date. A green source or browser test still cannot manufacture City, lender, property, funding, hiring, merge, deploy, or provider authority.

When a newer fingerprint contradicts an older present-tense statement, replace or classify the stale statement instead of leaving competing “current” truths.

Documentation Truth proves documentation coverage/materiality. It does not independently prove provider configuration, deployment, browser behavior, security review, publication, or human outcome.

See [`docs/TRUTH_DECAY_AUDIT.md`](docs/TRUTH_DECAY_AUDIT.md).

## Setup

```bash
npm install
cp .env.example .env
npm run dev
```

Public-safe configuration may live in `.env.example`. Secret values do not belong in source, logs, retained artifacts, browser bundles, public posts, PR bodies, issue comments, or chat-visible documentation.

## Operator contracts

- [`GLOBAL_AI.md`](GLOBAL_AI.md) — provider-neutral founder operating contract
- [`AGENTS.md`](AGENTS.md) — repository entry contract
- [`CHATGPT.md`](CHATGPT.md) — ChatGPT overlay
- [`CLAUDE.md`](CLAUDE.md) — Claude / Claude Code / Cowork overlay
- [`PERPLEXITY.md`](PERPLEXITY.md) — Perplexity overlay
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — architecture
- [`docs/PR_CONTINUITY.md`](docs/PR_CONTINUITY.md) — branch/head proof rollover law
- [`docs/REPOSITORY_FEDERATION.md`](docs/REPOSITORY_FEDERATION.md) — repository and bounded product-build federation
- [`docs/JIRA_AUTOMATION.md`](docs/JIRA_AUTOMATION.md) — Jira/n8n bounded automation and activation gate
- [`docs/FOUNDER_MERGE_AUTHORITY.md`](docs/FOUNDER_MERGE_AUTHORITY.md) — repository integration authority
- [`docs/PORTABLE_FOUNDER_APPROVALS.md`](docs/PORTABLE_FOUNDER_APPROVALS.md) — exact founder decisions and server-side execution binding
- [`docs/TRUTH_DECAY_AUDIT.md`](docs/TRUTH_DECAY_AUDIT.md) — truth aging and documentation drift
- [`docs/PUBLIC_COMMUNICATION_TRUTH_CONTRACT.md`](docs/PUBLIC_COMMUNICATION_TRUTH_CONTRACT.md) — public truth and Sauce Guard
- [`docs/PROVIDERS.md`](docs/PROVIDERS.md) — provider handoffs
- [`docs/CLOUDFLARE_REASONING.md`](docs/CLOUDFLARE_REASONING.md) — Cloudflare reasoning/recovery
- [`docs/GOALFIX_EXECUTION_WORKFLOW_V2.md`](docs/GOALFIX_EXECUTION_WORKFLOW_V2.md) — canonical repair/verification workflow

Provider overlays may become stricter. They do not become competing constitutions or expand their own authority.

## Load-bearing regression execution

A committed regression test is source evidence only until the exact-head workflow that feeds `Required Gate` actually executes it. For LinkedIn analytics continuity, `.github/workflows/ci.yml` must keep `scripts.test_linkedin_analytics_continuity` inside the load-bearing `python-tests` job, and `Required Gate` must continue to depend on that job. Missing LinkedIn activity rows must remain `UNKNOWN_NO_EVIDENCE` with null metrics, never synthetic zero impressions or engagements.

## Shopify child-provider observation

FCR now includes a source-only, read-only Shopify child-provider observation contract. `src/providers/ShopifyReadOnlyProvider.ts` is pinned to the Founder Control Room store identity and consumes only an already authenticated, sanitized provider snapshot. It performs no Shopify network mutation, persists no provider inventory as current truth, and grants no execution authority.

A child-app reconciliation may classify evidence as `CURRENT`, `UNDECLARED`, `SCOPE_DRIFT`, `IDENTITY_DRIFT`, `STALE`, or `UNKNOWN`. `CURRENT` means only that fresh, complete evidence matches the supplied declaration identity and exact approved scope set; it still returns `authorityGranted: false`. Live installed-app state, credentials, provider authentication, runtime display, Supabase connection state, production equivalence, or any Shopify write remain separately unproven until independently observed at use time.

## Required crawler/public-work browser proof

For public crawler and work-directory behavior, `.github/workflows/ci.yml` must keep `e2e/pages-api-recovery.spec.ts` and `e2e/public-work-directory.spec.ts` inside the load-bearing `Playwright e2e` job that feeds `Required Gate`. The specialized Pages workflow is supplementary evidence only; it cannot replace this required exact-head browser proof or authorize merge.

The public `/work` page is a static Pages asset: `public/_worker.js` serves the bare `/work` and `/work/` paths by requesting the canonical `/work` URL through the `ASSETS` binding (requesting the `/work.html` filename returns the asset layer's 308 canonicalization back to `/work` and loops), so the page never falls through to the API proxy path that answered it with a degraded 503. The public `/welcome` page carries the same static classification: `public/_worker.js` serves the bare `/welcome` and `/welcome/` paths by requesting the canonical `/welcome` URL through the `ASSETS` binding, because the extensionless path otherwise falls through to the API proxy and returns a degraded 503.

## cross-repository browser witness freshness

The truth-console recovery in PR #1035 completed its local browser harness before a separate StoryEngine peer-freshness failure. The observed dependency transition is recorded in [Truth Decay Audit](docs/TRUTH_DECAY_AUDIT.md#october-26-2026-truth-console-browser-proof-stopped-on-storyengine-identity-drift). A refreshed pin selects the next evidence subject; successor federation remains UNKNOWN until the complete witness succeeds for its own exact repository pair.

The exact StoryEngine peer configured in `.github/workflows/playwright.yml` is an evidence subject, not a durable alias for current StoryEngine. A peer refresh must be backed by an independent ref/SHA observation and must reset predecessor federation/browser proof until the complete FCR → StoryEngine → receipt → FCR Playwright witness passes on the exact FCR head. Pin alignment alone grants no merge, deploy, production, or provider-mutation authority.

When the live StoryEngine ref advances after a previously proven FCR head, updating the pin is recovery setup, not recovered proof. The successor FCR head remains `UNKNOWN` for federation until its own exact-head Playwright job proves runtime identity, directive/receipt binding, replay safety, and the browser loop against that newly observed peer.

The exact predecessor/successor SHAs and the comparison that justified a peer refresh belong in the audit/receipt provenance, not as a durable “current SHA” in this README. Rebinding the peer selects a new evidence subject only; it never carries predecessor green forward.

The October 14 StoryEngine peer advance identified during FCR draft PR #975 is a peer-freshness gate failure, not a failed local browser journey. The successor pin is recovery setup only. Independent StoryEngine checks must be examined separately, and FCR federation remains `UNKNOWN` until its own successor-head Playwright run completes; partial or unrelated provider-preview failures must be reported, never concealed.

## Resident Council and Muse relay truth

The Founder Council is resident in both the founder assistant host and the project Control Room. `.control-room/council-residency.contract.json` is the machine-readable residency contract; `.control-room/COUNCIL.md` carries the human-readable project policy. Residency means Council selection, challenge, dissent, evidence binding, and project-local routing are available as standing infrastructure. It does **not** centralize project execution authority or expose Council controls to project users.

Muse is a governed Council peer in source. `FCR_RELAY_MUSE_MODEL` is public-safe runtime configuration, while `MODEL_API_KEY` is a provider-held Worker secret name. A source adapter, model name, green unit test, or declared secret requirement cannot prove that Muse is live. A live Muse claim requires the exact deployed FCR runtime, independently observed provider-held secret presence, a successful bounded relay, and a provider evidence reference such as `provider:meta:<response-id>` for that invocation.

`FCR_CLOUDFLARE_MCP_READ_TOKEN` is a separate provider-held credential for the bounded Cloudflare MCP observation lane. The Cloudflare deployment/read credential used to enumerate Worker secret names is itself only an observation prerequisite. If that credential is malformed or unusable and `wrangler secret list` cannot run, the correct state for `MODEL_API_KEY` presence is `UNKNOWN`/`BLOCKED`, not “missing.” A failed observation transport may block proof; it cannot manufacture a negative fact about an unobserved target secret.

### Mission Council execution receipt truth

`POST /missions/:missionId/council/run` requires a founder session and an existing mission. Its source-level HTTP contract returns **201 only for a completed provider relay round**; an interrupted round is persisted for readback and returns **424** with `code: "council_round_interrupted"` and `executionState: "interrupted"`. The response includes the stored `conversation` and relay transcript so an interruption cannot be mistaken for an agent verdict. A 201 still proves only that the application's round completed, not independent provider attestation, content accuracy, or founder approval.

The `review` capability remains paused at the provider adapter's founder cost-control policy. Do not substitute `propose` for `review`, interpret a locally mocked test as a live Council answer, or bypass `POST /projects/:slug/missions` authentication with a direct database insert. Source and tests do not establish that this route is deployed; a live readback and exact runtime identity are separate evidence gates.

### StoryEngine federation proof boundary

The StoryEngine SHA pinned by the Playwright workflow is an exact evidence identity, not a durable alias for current StoryEngine. Any peer-head movement expires predecessor federation proof; a live ref match only selects the next subject and never grants merge, deploy, production, publication, or provider-mutation authority. The successor FCR head must rerun the complete runtime, directive, receipt, and browser witness before the federation path is current.

When the pin is advanced because the live peer ref moved (as on the evening of September 27, 2026), that commit is recovery setup: it restores the ability to observe the current peer and nothing more. Until the exact successor FCR head completes the Playwright federation job against the newly pinned peer, the federation claim for that head is `UNKNOWN`, and predecessor green is history.

## Repository base-health build gate

`src/providers/SecurityPreservingGitHubProvider.ts` now treats the exact branch head as a build precondition rather than assuming that any current head is safe to extend. It classifies exact-head verification as `VERIFIED_CLEAN`, `KNOWN_BAD`, or `UNVERIFIED` from current verification signals. Forward patching is allowed only from `VERIFIED_CLEAN`.

The security-preserving provider carries the inspected exact branch SHA into the actual `commitPatch` write as `expectedHeadSha` for both clean-base builds and explicit known-bad repairs. A caller's stale or malformed expected head is rejected rather than silently replaced. The underlying GitHub provider rechecks the bound head before creating Git objects and uses a non-force ref update. This does not grant new approval, merge, or deployment authority.

When the exact head is `KNOWN_BAD`, the next repository write must be an explicit repair bound to that exact failed head by the `repair-base:<exact-head-sha>` message prefix. A stale repair marker, a repair marker on an unverified/clean head, or ordinary feature work on a known-bad head must fail closed. This repair escape hatch is narrow: it permits the corrective patch only and grants no merge, deploy, publication, provider, or founder authority. After the repair moves the head, exact-head verification must establish the successor as clean before normal forward building resumes.

## Current CI repair truth

A StoryEngine peer-pin refresh is a truth transition, not merely a workflow-line change. The repair must refresh the README, truth-decay audit, and structured documentation receipt in the same exact-head range, and the successor remains non-authorizing until its own CI and Playwright witness pass.

An exact StoryEngine ref/pin match renews only the peer-identity prerequisite; a cancelled, skipped, or non-executed exact-head Playwright run leaves successor federation truth `UNKNOWN` until a successful witness completes. A successful successor witness renews browser-federation proof only for the exact FCR/StoryEngine pair recorded by that run; movement of either evidence identity expires it again.

The AI Failure Repair workflow stores its bounded evidence under `.repair/`, a hidden directory. Every `actions/upload-artifact` step that uploads that evidence must explicitly include hidden files; otherwise the upload can fail even when evidence capture succeeded. Artifact transport is part of repair evidence integrity and does not grant merge, deploy, publication, provider, or production authority.

Verified AI Failure Repair drafts that touch payment-related paths or changes, or contain opaque diffs, take a separate review-only route. The failed-main revision's classifier checks the final candidate after the verification suite. The lane saves a SHA-bound review patch and receipt without minting a write token or pushing to main. Normal PR review and founder approval are still required. Neither the patch nor green CI verifies live merchant, product/price/tax, checkout, or fulfillment; those remain separate release evidence. The review-only candidate handoff also applies to ordinary non-payment repairs: the workflow prepares a local commit, patch and SHA-bound receipt without minting a repository write credential or pushing any ref. Import requires an authorized branch, fresh exact-head CI, independent review, Council deliberation and executive approval. The artifact is not proof of remote commit, FCR ingestion, merge or production success.


## Se’kret Bip front-door adapter refresh — October 24, 2026

The read-only Se’kret Bip project adapter now stages an audit against independently observed Se’kret Bip `main` at exact source `e3b6a3a36737f3c1d24c37fd2842ee6d7bf97150`. Comparing all seven required contract paths against the previous audited head `be6db16b248ec32048d8ff71c46dd2052d021443` showed exactly one changed blob: `screens/WebWelcomeScreen.tsx` now `9d3a1128d09d47f3e9b4eb5d8f3da5f3dbe2709c`. The screen stages Teen and Bip Jr artwork after image readiness and respects reduced-motion preferences while preserving Night, Suhana, Sy, and Cloud in the existing composite, the two audience-to-account-side mappings, and non-executing preview-only authority. The original seven-path contract still binds this adapter; motion implementation/tests are separately inspected supporting context, not an expansion of authority. This source audit does not prove live browser delivery, deployment, or any provider write. Any movement of Se’kret Bip `main` requires a fresh blob readback before accepting FCR freshness.

## Chief adapter exact-head truth

`src/founder-os-lab/projectAdapters.ts` binds Chief integration evidence to one audited exact Chief head. Moving that pin is an evidence-authority transition: the same change must refresh this README, `docs/TRUTH_DECAY_AUDIT.md`, and `docs/DOCUMENTATION_TRUTH_RECEIPT.json`, and the successor FCR head must earn its own adapter, pair-contract, CI, and applicable runtime/browser proof. Pin alignment selects the next evidence subject only; it does not prove Chief deployment, served-MCP reachability, production behavior, merge authority, or deploy authority.

**2026-10-24 candidate transition (draft only):** FCR draft PR #1015 stages Chief adapter provenance against Chief draft PR #242 at candidate `0d1106424802fa21d37c6a05fc3e6f6422cc989a` after a semantic review found outdated standalone-product and posting approval wording on Chief `main`. Chief PR #242 restores the previously audited `.control-room/necessary-fix-policy.json` and byte-identical FCR pairing policy (`config/founder-chief-pair.contract.json` blob `dd008420e1a91e78516b45d9e27de89344abf432`) and regression assertions. The five audited Chief contract blobs are pinned to that candidate, not claimed to be current Chief `main`. Until Chief `main` includes those exact blobs, the GitHub-API-backed FCR project-adapter freshness check is expected to report drift; it must not be waived. Chief's restored pair CI passing does not transfer release authority, prove Cloudflare runtime identity, or make FCR's candidate audit ready to merge.

## September 27 StoryEngine peer transition

The successor exact-head Playwright witness completed successfully after the independently observed StoryEngine peer refresh. That success makes federation proof current only for the exact FCR/StoryEngine evidence pair bound by the run and recorded in the structured receipt; it does not prove either product's production deployment and grants no merge, deploy, publication, or provider-mutation authority. Any movement of FCR or StoryEngine expires that witness and requires a new exact-head run.

## Portfolio repository authority tiers

`src/config/portfolio.ts` is the authority-bearing repository registry. A governance profile, memory record, Council observation, historical alias, connector entry, or project name cannot promote a repository into FCR mutation authority by itself.

The runtime distinction is fail-closed:

- `PORTFOLIO_PROJECTS` are the only active repositories eligible for FCR portfolio/MCP mutation authority, subject to their separate action, proof, recovery, provider, and founder gates;
- `EXTERNAL_PROJECTS` may contribute bounded identity, provenance, observation, or project-specific safety context but have **zero FCR mutation authority** until deliberately promoted into the active registry and freshly re-proven;
- `CONTINUITY_ONLY_PROJECTS` are identity/continuity surfaces and likewise have **zero FCR mutation authority**;
- `QUARANTINED_REPOSITORIES` remain denied even when a legacy alias resolves to a current project's safety profile; and
- unknown repositories fail closed.

Sync Party (`jussray/sync-party-game`) is active and therefore now has an explicit governance profile; its production claim requires exact deployed-version evidence plus multiplayer-runtime evidence. Bip Jr's canonical continuity identity is `jussray/Bip-Jr`; historical `jussray/Se-kretBip` may inherit Bip Jr safety constraints for classification only, while remaining quarantined and non-authorizing.

Authority-tier movement is itself a truth transition. Promotion, demotion, alias change, or quarantine change invalidates assumptions that depended on the prior tier and requires successor proof before consequential work proceeds.
## September 30 CI snapshot testing

FCR's CI pipeline now includes an external-site snapshot test (`fix/ci-run-external-site-snapshot-test`, merged as PR #903) that exercises the published artifact and verifies snapshot consistency across runs. The test is source/CI proof only: it exercises a bounded checkout state and does not prove the artifact is currently deployed to production, that the snapshot policy is active in Cloudflare, or that previous snapshots remain cached. Snapshot validation is independent verification for a pinned FCR head; movement of FCR or the external asset service invalidates the binding and requires rerun.

## October 1 Status sync idempotent evidence

FCR's status sync now runs idempotent evidence reconciliation (`fix/status-sync-idempotent-evidence`, merged Oct 1 6:08 PM) to bind operational status claims to exact provider/runtime observation. The sync compares declared state against observed state and reconciles drift without mutation; it does not grant deploy, provider-write, merge, or production authority. Status reconciliation is idempotent and safe to rerun; repeated cycles with identical input produce identical outputs and leave provider state unchanged. This is source/capability proof only: the capability integration itself must still pass provider/runtime witness before claiming live status accuracy.

## October 2 proof reconciliation

The current FCR repair carrier aligns the Firewall v10 policy and verifier with the already-implemented 120-requests-per-minute idempotent application baseline while leaving stricter route-local limits unchanged. This is source/policy proof only: the firewall policy still records production application as unknown, and the change does not mutate Cloudflare or another provider.

The same carrier refreshes the StoryEngine evidence pin to the independently observed peer that adds a fail-closed Cloudflare front door and focused API rate-limit coverage. The pin change makes every predecessor federation witness historical; only a complete exact-head FCR Playwright run against the pinned StoryEngine identity can establish current browser-federation proof for the new pair.

## October 3 StoryEngine peer refresh during URLFix merge review

URLFix PR #914's exact-head merge review passed the local FCR browser harness but correctly failed the separate StoryEngine freshness check after the peer repository advanced. PR #896 is the focused recovery carrier for that external evidence-subject drift.

Refreshing the StoryEngine peer pin is recovery setup only. The successor FCR state remains `UNKNOWN` for federation until PR #896's exact-head Playwright run passes the live-ref check, immutable peer checkout, exact runtime identity, directive/receipt loop, replay protections, and browser witnesses. This recovery grants no merge, deploy, production, publication, or provider-mutation authority, and any later movement of either repository expires the resulting pair-specific proof again.

## October 3 StoryEngine peer refresh after agent-contract v1 rollout

StoryEngine `main` advanced from `18d9ba257a69c3d1743f346d424daf31796aaeed` through the agent-contract v1 commits to independently observed `168d65ede38d2477ea00902fa1f0e76f292c583d`, so FCR's live StoryEngine peer-ref check fails closed on every FCR head, including Chief Access recovery PR #913. This refresh is a focused recovery transition for that external evidence-subject drift, not a defect in #913 or any other carrier.

Pin alignment alone cannot promote the successor federation state beyond `UNKNOWN`. The successor FCR head must earn its own exact-head Playwright witness against `168d65ede38d2477ea00902fa1f0e76f292c583d`; any later movement of either repository expires that pair-specific proof again. This refresh grants no merge, deploy, production, publication, or provider-mutation authority.

## October 5 StoryEngine MAKEVIDEO peer transition

StoryEngine `main` advanced from the previously pinned `168d65ede38d2477ea00902fa1f0e76f292c583d` through `c9af4ea095561d0837a141e311e8977d796aaaa7` (`feat(video): expose StoryEngine MAKEVIDEO skill`) to independently observed `3c1689fe67142e783fe7d18b5ff610640bdc81d6` (`ci(video): prove StoryEngine MAKEVIDEO skill path`). FCR Playwright run #6969 on `897083276b6c775c49ce30be189a50bd610b5d4c` passed its local/direct browser harness but failed the separate live peer-ref freshness check, so that run is historical browser evidence for the predecessor peer rather than current federation proof.

Rebinding `.github/workflows/playwright.yml` to `3c1689fe67142e783fe7d18b5ff610640bdc81d6` selects the successor evidence subject only. The successor FCR head must complete the live-ref check, immutable peer checkout, exact StoryEngine runtime identity, directive/receipt binding, replay protections, and full Playwright browser witness before federation may be called current. Pin alignment grants no merge, deploy, production, publication, billing, or provider-mutation authority.

## Deploy credential receipts: evidence boundary (October 13, 2026)

The manual-only `.github/workflows/deploy.yml` authority gate verifies exact current `main` and production approval before any provider mutation. After credential-shape validation and Cloudflare Worker secret-name readback, its `if: always()` upload step retains any generated `fcr-deploy-credential-shape.json` and `fcr-worker-secret-names.json` runner-temp receipts as a 90-day `fcr-deploy-credential-audit-<run_id>-<attempt>` artifact. The credential-shape receipt classifies input shape, while the Worker receipt contains secret **names**, never values.

The upload reports a warning if neither file exists; it cannot manufacture evidence when checkout, authorization, or required configuration fails before files are written. An artifact or preview build is not a live Cloudflare deploy, full provider observation, or authorization for production mutation. Actual artifact retention on an authority run must be confirmed with that exact run's artifacts and logs; PR CI can verify only source and contracts.

## October 13 StoryEngine federation peer freshness transition

FCR's exact-head Playwright E2E harness passed locally on `e4a366e6fed071464ee5cd1ae2b1cd3851dbc5ae`, but the independent live StoryEngine `refs/heads/main` check blocked the federation: workflow pin `a6e6a396ed30535af2fd9b1ec2347a84e1a3fbf3`, observed peer `809d30ae2ef57dce6d4fee9a3b6afa24bfa83497`. The new peer is 19 commits forward, and the source comparison did not change a named product-build federation endpoint; that alone does not prove runtime compatibility. This refresh binds the successor peer SHA, preserving the fail-closed exact-ref comparison and requiring the full FCR-to-StoryEngine Playwright/browser witness again at the new FCR head. It does not authorize merge, deploy, production, or publication.

## October 13 federation recovery and PR continuity

FCR PR #969 refreshed its StoryEngine peer identity after a live-ref check proved that the historical peer SHA no longer matched StoryEngine `main`. The successor must still pass the complete exact-head federation Playwright flow: immutable peer checkout, runtime identity, directive and receipt binding, replay protections, and browser witness. The first successor branch run passed, but later branch reconciliation with `main` changed the FCR head, so that result is historical for the new head and must not be reused as current proof. Branch ancestry repair also does not repair documentation truth by itself; this documentation transition records the source and evidence limits. Neither the peer pin nor a successful CI job establishes production deployment, Shopify payments, provider mutation, or merge authority.

## Governance skill Documentation Truth coverage (October 14, 2026)

The mandatory ULTRATHINK companion skill sources `skills/ultrathink-attack-godmode/SKILL.md`, `skills/repair-to-proof/SKILL.md`, `skills/continuity-proof-ledger/SKILL.md`, and `skills/ultrathink-suite/README.md` are now classified as truth-governance-sensitive by `scripts/verify-documentation-truth.mjs`. Source changes to these skill paths must refresh this README, `docs/TRUTH_DECAY_AUDIT.md`, and `docs/DOCUMENTATION_TRUTH_RECEIPT.json` with meaningful path-bound invariants. Otherwise Documentation Truth must fail closed; new skill registration and green CI do not prove runtime activation or authorize merge.

The canonical `/goalfix` command is owned by `.ai/skills/goalfix/SKILL.md`. The ULTRATHINK companion must not register that same activation independently: Goalfix may delegate into its companion contracts only under the canonical execution sequence and repository authority. This source correction does not claim a deployed agent skill registry or production execution.

## October 14 independent review: proof-skill routing

The independent review of FCR PR #969 confirmed that `skills/ultrathink-attack-godmode/SKILL.md` incorrectly advertised `repair-to-proof` alongside `skills/repair-to-proof/SKILL.md`'s canonical `/repair-to-proof` trigger. The investigative ULTRATHINK companion no longer claims that activation in its frontmatter or Activation section. The companion hands completed work to the dedicated proof/release contract through the governed suite, without creating duplicate invocation authority. The source-only routing change does not establish installed runtime command registration, an independent reviewer approval, merge authorization, or deployment.

## October 14 source routing and exact-base federation provenance

Claude Code `/ultrathink` remains an exclusive canonical entrypoint in `.claude/skills/ultrathink/SKILL.md`. The new ULTRATHINK / ATTACK / GODMODE companion has distinct cues and cannot register that exact command or override canonical Goalfix; the suite index documents explicit handoffs. The StoryEngine federation pin transition recorded for this review range (`a6e6a396ed30535af2fd9b1ec2347a84e1a3fbf3` → `809d30ae2ef57dce6d4fee9a3b6afa24bfa83497`) is historical evidence. Current FCR `main` pins StoryEngine in `.github/workflows/playwright.yml`, which is the source of truth for the live pin. Prior PR-only `ae7a67c119503276f5525c412a49d05989a8dd6a` retained as historical intermediate evidence, not represented as the `main` predecessor. Neither correction grants deployment or merge authority.

## Current-main reconciliation of the project-shell carrier

The carrier preserves current-main provider adapters, semantic-review spending pause, 64 KiB response ceiling, and suppression of provider/transport error details. The earlier 512 KiB/redacted-error variants are superseded by these stricter controls, not restored. Existing main tests cover identity, error suppression, body-size and restricted-context behavior; retained carrier cases add workspace-header and timeout coverage, attaching rejection assertions before advancing fake time. The portable capability router carries the same strategic-lens and per-action authority restrictions as its canonical contract. CSV provenance now rejects calendar-invalid timestamps; follower aggregation remains explicitly unimplemented rather than claimed as a complete observed result. None of these source changes proves production activation.


## Portfolio conversion tracking contract

FCR carries a privacy-minimal portfolio conversion contract in [`docs/PORTFOLIO_CONVERSION_TRACKING.md`](docs/PORTFOLIO_CONVERSION_TRACKING.md). The first approved event set is `call_click`, `whatsapp_click`, `pickup_request`, and `directions_click`. The source contract forbids customer identity/device fields from the conversion table and keeps automatic deletion disabled unless the founder separately approves a retention policy.

Provider configuration, site wiring, observed clicks, and commercial outcomes remain separate truth layers. The Cloudflare `jussco-conversions` Worker/D1 configuration is provider evidence only; it is not proof that a live portfolio site is sending events or that a sale occurred.


## Sauce Guard + Source Guard — bounded source checks

**Sauce Guard** is the existing founder-content protection workflow: evidence is reduced to a public-safe story, private implementation is withheld, claims receive temporal classification, and exact founder approval plus fresh provider readback remain separate requirements. Its governing source is [the Sauce Guard skill](.agents/skills/sauce-guard/SKILL.md); see [Sauce Guard documentation](docs/SAUCE_GUARD.md).

**Source Guard** adds read-only repository checks for the documented guard boundaries and the portfolio conversion-tracking data contract. See [Source Guard documentation](docs/SOURCE_GUARD.md), scripts/verify-sauce-source-guard.mjs, the Node regression tests, and the separate GitHub Actions workflow. Source Guard complements, but does not replace, [Documentation Truth](.github/workflows/documentation-truth.yml).

**Truth boundary:** checked-in policy and tests are source evidence only. A passing workflow does **not** establish that public content was approved or published, that the collector receives real site traffic, or that live security/runtime controls operate correctly. No new deploy, merge, publication, provider-mutation or deletion authority is granted.

## Sauce Guard agent and logging egress (candidate governance)

Founder Control Room owns the canonical `.agents/skills/sauce-guard/SKILL.md` for all founder-product outward communication. The skill requires verified, temporally current public-safe claims, exact Current You approval, FCR execution-time revalidation and destination-provider readback. CI's `scripts/verify-sauce-guard-egress.mjs` is a separate, changed-line source check that rejects newly introduced dynamic logger sinks and unsafe logging of raw provider/user content in covered code areas. It cannot certify older logs, external agents, security scanning, or publication. The PR must pass exact-head checks, independent review and founder-final merge authorization before this policy is integrated.

## October 24 StoryEngine relay-proof peer refresh

StoryEngine `refs/heads/main` was independently re-observed at `87501be2da31d12f421b0ed2da49df357fc9fcb1`, so FCR's Playwright federation witness now pins that exact peer identity. This pin movement expires every predecessor FCR↔StoryEngine browser/federation witness; it selects the successor evidence subject only.

The successor FCR head must still pass the live-ref equality check, immutable StoryEngine checkout, exact peer runtime identity, directive/receipt binding, replay protections, and the complete Playwright browser witness before the pair may be called current. Pin alignment grants no merge, deploy, production, publication, billing, or provider-mutation authority.

### Founder permission execution membrane

Founder permission is not a transferable execution token. The Ask-Founder broker records exact founder decisions, while consequential execution remains a separate server-side membrane.

For the PromptOS workflow-registry promotion action, source now binds the approved subject to the canonical repository and branch, exact head SHA, workflow id/version, workflow content hash, registry content hash, canonical workflow/registry paths, provider identity, capability version, and consequence class. Before one-shot consumption, FCR must re-observe the current PromptOS head and the approved workflow/registry bytes through its trusted repository provider. After consumption, it must revalidate that same provider state again at the effect boundary.

```text
exact founder decision
-> trusted server-side provider observation
-> exact subject/hash comparison
-> atomic one-shot consume
-> immediate effect-boundary revalidation
-> separately gated provider effect
-> provider-native outcome verification
```

A caller-supplied “live context,” copied consume response, binding fingerprint, approval row, continuity receipt, or provider acceptance cannot become reusable provider-write authority. Public consume responses remain `executionAuthorized: false`; they may expose sanitized verification evidence, but the internal execution permit stays server-side. State drift after consumption requires a new approval rather than a blind retry.

This is **source-implemented authority plumbing**, not proof that a PromptOS registry mutation has occurred. A provider effect and its resulting registry state still require separate execution and provider-native readback before an outcome claim becomes `PROVEN`.

See [`docs/PORTABLE_FOUNDER_APPROVALS.md`](docs/PORTABLE_FOUNDER_APPROVALS.md).
### FCR external MCP consent candidate (not deployed)

The OAuth consent UI is served by the FCR API service **through the same-origin Pages proxy** at `https://foundercontrolroom.org/oauth/consent`, matching the configured founder callback, CSRF origin, host-only session cookie, and same-tab `sessionStorage`. An exact www consent GET navigates to the canonical apex before login. The API serves the consent UI and assets behind the Pages proxy and requires an interactive, explicitly UUID-bound founder before approve/deny. The OAuth callback resumes a pending, syntax-validated authorization ID on the same apex origin. These are candidate source behaviors, not evidence that Supabase OAuth is enabled, Cloudflare Access permits discovery, or ChatGPT can connect.


### Free-first authentic FCR Buffer video (candidate, local only)

The first-party `scripts/free_buffer_video.mjs` composes authentic 3-second recorded founder footage and 7-second real Buffer screen footage into a 10-second 9:16 MP4, with genuine audio from the source or explicit `--voiceover`. An approved Juss & Co still may be supplied via `--world`; without it the editor uses the real screen recording, not synthesized scenery. It requires local FFmpeg/ffprobe and no paid video-generation subscription. Run `node --test scripts/test_free_buffer_video.mjs` for bounded fixtures and `node scripts/free_buffer_video.mjs --intro <real-intro.mp4> --screen <real-screen.mp4> --output <new-reel.mp4>` for authorized real media. The resulting `*.receipt.json` verifies local encoding and asset hashes, not creative quality, rights, account posting, or provider authorization. Public Facebook and Buffer Drafts outcomes remain unproven without provider-native receipts. Review and publishing gates remain unchanged.

For fidelity, the free renderer now rejects recordings or approved background stills requiring more than 1.25x upscaling into the target layout, refuses overwrites including dangling symlinks, and accepts optional `--intro-title` and `--screen-title` only with an explicit approved `--font-file`. Lower-third text and font are fingerprinted in the local receipt; visual approval remains separate. Run `npm run verify:free-buffer-video`; the existing `video-renderer-proof.yml` CI workflow also invokes these tests when related paths change. No paid service or direct social publication is part of this path.

## CI lockfile determinism — current exact-head source contract

Source changes to `.github/workflows/ci.yml` are release-governance changes: its four core Type check, Lint, Unit Tests, and Playwright e2e jobs must install from the committed npm lockfile with `npm ci --no-audit --no-fund`, without bypassing existing jobs, independent review, Required Gate, or founder-final approval. This exact-head source contract prevents unconstrained dependency resolution during CI but does not prove deploy/runtime identity, production behavior, or customer outcomes. The `python-tests` job also runs the runtime-kernel receipt checker tests (`systems/skills/local-runtime-kernel/scripts/test_check_receipt.py`) as a separate step; a passing run proves the checker's rules, not the validity of any receipt.

Workflow YAML syntax is checked on the same exact head: the `python-tests` job runs `scripts/verify_workflow_yaml.py` over every `.github/workflows/*.yml` and `*.yaml` file and fails closed on a parse error, an unreadable file, or an empty workflow set. This proves YAML syntax only. It does not validate the GitHub Actions schema and does not prove that GitHub accepts a workflow at dispatch time.

## Governance profile: SleepWealth account-model scopes

The portfolio governance profile for `jussray/SleepWealth-Agent` now registers `customer_scope_eligibility` and `pooled_scope_eligibility` as observation-only eligibility claims. Each requires its own signed receipts, and the two account models never share a scope or credentials. Live trading, broker enablement and capital ceiling increases remain blocked. This README entry is documentation only and is not deployment or runtime proof.

## Juss-authored skills export — evidence gate (review-only)

The proposed `skills/juss-authored/` tree in FCR PR #1063 is an additive export, not an installed or activated FCR runtime. Its repaired receipt checker rejects unsafe local evidence paths, ambiguous authority digests, invalid or future-dated receipts, and unaccounted receipt records; structural validation does not authenticate founder approval or prove production operation.

The existing `.github/workflows/ci.yml` must execute the export's receipt regressions and complete SHA-256 inventory in its load-bearing `Python tests` job, which feeds `Required Gate`. A green test job is source/test evidence only. Do not merge or promote the export without complete current-head CI, current Documentation Truth, independent review, and exact-candidate founder-final approval; keep the current skill routing and Chief AI runtime independent.

## Member-owned project drafts (source candidate)

The ordinary-member workspace has private project create, list, resume and versioned save routes, using only the member's verified session and a separate owner-scoped project table. See [Member project drafts](docs/MEMBER_PROJECT_DRAFTS.md) for behavior, isolation, migration prerequisites and release gates. This source change does not establish that its migration or runtime is live.

## 2026-11-04 Deploy workflow syntax recovery (candidate, not production proof)

Existing PR #1067 restores Python indentation inside `.github/workflows/deploy.yml` while parsing Cloudflare's name-only secret receipt. GitHub rejected the previous file as invalid before any production gate could run; the associated Founder Deploy Command returned HTTP 422. This candidate must pass current exact-head CI, GitHub workflow acceptance, and explicit founder-authorized dispatch before any release is claimed. Successful Cloudflare Pages builds and installed `OPENAI_API_KEY` binding-name metadata do not establish Worker deployment, model-invocation success, customer isolation, or paid customer outcomes.

## 2026-11-05 Post-deploy reconciliation settings (candidate, not production proof)

PR #1069 changes one line of `.github/workflows/deploy.yml` relative to main: it adds `continue-on-error: true` to the `reconcile` job (Post-Deploy Reconciliation), which keeps its existing `needs: smoke-test` and `timeout-minutes: 15`. A reconciliation failure after the Worker is live is therefore visible on that job but does not fail the Deploy run. No job depends on `reconcile`, so this tolerance does not change promotion or authority gates. `test/deploy-reconcile-settings.node-test.mjs` pins both settings in the workflow source. This is source and test evidence only; it does not prove a dispatched production run, reconciliation output, or deployed runtime behavior.

## PR Continuity gate naming (2026-11-05)

`.github/workflows/pr-continuity.yml` now derives the exact-head job name from its event. The `pull_request` run keeps the name `PR Continuity Exact-Head Gate`. The `pull_request_target` copy is labeled as not gating, because it is skipped by its own condition and previously shared the gate's name. Trigger set, job condition, steps, and permissions are unchanged. This is a naming change only; it does not prove exact-head CI for any SHA.

### URLFIX destination and artifact guard (2026-11-05)

- `scripts/external-site-snapshot.mjs` now resolves DNS and rejects non-public addresses for the target, every redirect hop and every sub-resource before the browser loads them. Failures abort the request and are recorded as `blockedDestinations`.
- `skills/urlfix/SKILL.md` adds artifact hygiene: synthetic identities only, no persisted cookies, headers, bodies or private text, and `BLOCKED` when redaction cannot be verified.
- Standing-command routing evaluates intent predicates on the goal with URLs removed, so URL path text cannot create URLFIX routing on its own.
- Verified locally only: snapshot tests 6/6, registry and router tests 35/35, AI-skill verifier passed, typecheck passed. Provider CI on the new head is not yet observed. Claims about live runtime behaviour remain unproven.
- Redirect handling: the snapshot script walks the top-level redirect chain one validated hop at a time before navigation. Known limits: sub-resource redirects and DNS rebinding between check and connection are not covered.
- Redirect fragments: a redirect `Location` without a fragment keeps the requested URL's fragment, as a browser does; an explicit fragment replaces it.
- Redirect cookies: Set-Cookie from validated redirect hops is sent back to later validated hops on the same host during the walk, then carried into the ephemeral browser context (host-bound, no Domain widening, path-scoped to the response directory when Path is absent and matched only at `/` boundaries and sent longest path first, expired cookies dropped by Max-Age or Expires with Max-Age taking precedence). Cookie values are never written to reports or artifacts.
## FCR GitHub ruleset reconciliation: signed commits and deployment authority

The FCR source reconciler in `src/providers/GitHubProvider.ts` must preserve existing `required_signatures` and the stronger live CodeQL `alerts_threshold: all` merge protection, without lowering it to `errors`. The two-membrane model places required status checks in a separate strict-freshness ruleset with zero bypass actors, while leaving signed commits, linear history, quality and Copilot controls in the review membrane. Only legacy *pre-merge* `required_deployments` is intentionally removed as circular because production deployment authority is exact-current-`main` **after** merge. Deployment approval and production runtime proof remain separate requirements. If the strict-freshness write returns a ruleset identity but provider readback rejects, reconciliation must retain that identity and the underlying error, stop before review mutation, and make no claim of verified provider state.

This changes candidate source policy, tests, and documentation only. It does **not** prove GitHub's live ruleset is reconciled or a deployment occurred. Authoritative evidence requires independently read-back provider state after explicitly authorized mutation; green PR checks and auto-merge intent do not substitute for merge or release authority.

## Gmail AI Inbox — candidate scoped runtime

PR #948 adds an **on-demand, founder-authenticated Gmail metadata reader** pinned to one account, project, and business label; triage is observation-only. It does not establish live OAuth access, automatic monitoring, reply verification, AI drafting, deployment, or permission for outreach. The existing explicit-approved single-reply path remains separate. Configuration, tests and blocked gates: [`docs/GMAIL_AI_INBOX_RUNTIME.md`](docs/GMAIL_AI_INBOX_RUNTIME.md).

## X user-context publisher — source candidate

The source-first publisher now includes an X (Twitter) user-context text adapter alongside first-party LinkedIn. X requires server-held `X_USER_ACCESS_TOKEN` and `X_USER_ID`, current authenticated founder approval, a durable one-use execution reservation, exact account verification before posting, and exact author/text/timestamp provider readback afterward. A checked-in adapter is **not** a connected X account or a verified live post; no new credential, deployment, or automatic publication is authorized by this change.

## Founder OS lab adapter promotion eligibility

`assessProjectAdapterFreshness` in `src/founder-os-lab/projectAdapterFreshness.ts` reports `promotionAllowed: true` and `recommendation: 'candidate-promote'` only when the authoritative current head equals the audited exact head and every required contract blob matches. Head movement, drift, missing or invalid blobs, and unknown heads keep it `false`. Eligibility means the evidence may go to founder review; `founderReviewRequired` stays `true` and `mutationAuthorized` stays `false`, so it never grants merge, deploy, publication, or provider authority.

## Project adapter re-pin (November 17, 2026)

`src/founder-os-lab/projectAdapters.ts` now pins Se'kret Bip main `0765c804fc6d0ab4ad267d95f7cc5c7631843500` (`app/index.tsx` blob `e3430ef2c9bc99507f9040b90ec6d54977d28ca8`) and Chief AI main `20d34e257997c866836af06a30e6af7b6f8f0b8c` (`src/domain/capability-registry.js` blob `5b1c6e39a9ec675e03032a480ff00c2967479f22`, `config/founder-chief-pair.contract.json` blob `dd008420e1a91e78516b45d9e27de89344abf432`). Every other pinned blob was unchanged. The reviewed changes: Bip routes to an age gate before consent when its compliance check requires one; Chief adds non-authorizing continuity fingerprint, cookie and execution-slot markers (`actionAuthority: false`) and states the standalone-peers relationship and stricter posting-approval rules in the pair contract, which now matches FCR's own copy. The re-pin is evidence identity only. It proves no Bip or Chief deployment or runtime behavior and grants no merge, deploy, publication, or provider authority. Any further source or blob movement must fail closed until reviewed again.

## Project adapter re-pin (November 22, 2026)

`src/founder-os-lab/projectAdapters.ts` now pins Se'kret Bip main `568d8c4f3bb2c01faf8f369857774d1bdde88205`: `app/index.tsx` blob `13201b51df3477b3032d091365d37056e411c4e9` (restored sessions needing versioned terms/privacy re-consent are routed to the public consent screen before private routes) and `screens/WebWelcomeScreen.tsx` blob `41fcf511ff5298ddf3efd9426a37e02f8c4d3197` (adds a public site-map link). Both changes were semantically reviewed; the other five Bip blobs were re-read and are unchanged. Chief AI remains pinned to `20d34e257997c866836af06a30e6af7b6f8f0b8c` because its pinned blobs still match. The November 17 section above is historical provenance. Adapters remain preview-only and grant no merge, deploy, publication, runtime, or provider authority.

## Four-system Founder Operator contract (source candidate, October 15, 2026)

`src/founder-os-lab/founderOperatorContract.ts` is **source-level staged code**, not wired to the live FCR Worker, GitHub provider or a production UI. The existing privileged V10 approval middleware, FCR authority envelope, PR merge gate, federated relay, and production launch authority remain canonical; this module cannot replace or bypass them.

- **Chief AI Machine** diagnoses and proposes; its recommendations do not grant authority.
- **PromptOS** provides versioned, scoped, approved method metadata, with digest retained for provenance; it cannot execute writes.
- **SolContinuity** provides source-head-bound advisory decision history; stale context is ignored without reducing existing capabilities.
- **FCR** controls trusted approval readback, durable pending reservation, guarded patch execution, exact ref and immutable commit readback, proof verification, and final receipt persistence.

The candidate rejects protected branch writes, noncanonical repository paths, unbound proposal hashes, failed pending-reservation storage, stale commits, absent browser/documentation/pro-vider proof, and unverified target identity. A trusted adapter must atomically validate/consume live approval and compare-and-swap the branch head immediately before mutation. Merely implementing this interface **does not prove** the actual adapter exists or is secure. Any connection to real execution requires a separate scoped review and real-path evidence. Exact-head tests and PR evidence do not grant a merge or deployment. The full proof must be reacquired when PR/base/head changes.

## Live exact-SHA proof propagation window

Worker Reconcile retries its exact-SHA API proof for about four minutes, and production Deploy waits read-only (up to about four minutes) for `api.foundercontrolroom.org/version` to report the exact deployed SHA before its unchanged fail-closed health, identity, SHA and grant checks. Two successful Reconcile deploys failed the earlier ~60-second window while the custom domain still served the prior version; minutes later both origins served the exact SHA. The wait proves nothing on its own.


### Source-only Browser Operator rollout (#1006)

The founder-only Control Room now has source candidates for a Playwright journey planner, manual workflow, synthetic Sync Party journey and a read-only Grafana probe. The preview endpoint cannot run a browser or grant execution. The mission restoration fix preserves project-specific evidence, an immutable selected mission ID and the separation between script restoration and a new founder choice. No live game session was created or site deployed.

The changed-line Sauce Guard audit covers deployed browser JavaScript under `public/` as well as server sources and rejects logger methods passed directly as callbacks. It preserves inherited logs as historical scope and never treats a clean changed-line scan as a complete privacy audit.

### Facebook Page text capability (source-only)

Native Facebook Page text support is implemented in the first-party content path. It remains unactivated until account identity and permissions are verified and a destination-native receipt is observed; source code and tests do not establish a connected Page or live post. Media publishing is not supported.

Source-pin refresh: Se’kret Bip main `392c23bfed4026d01e2bd018c93ace27f8a8819b` and Chief main `f3e66f60e12804e616b4b0cd718194792b741725` were inspected on 2026-11-25. All seven Bip and five Chief required contract blob SHAs match their existing audited values exactly. This preserves the preview-only contract; any later contract blob drift must fail closed. No runtime, merge, deployment, publication or provider-write authority is established by this source comparison.


### JussPay commerce observations (source candidate)

`wrangler.worker.toml [secrets].optional` declares `JUSSPAY_RECEIPT_INGEST_KEY` as an optional server-held credential, never a public variable or boot requirement. The `/ingest/jusspay-receipts` route fails closed without the credential; it records redacted payment observations only, not charge, fulfillment or release authority. Source configuration is not proof of a deployed credential or receipt delivery.

### Portfolio brand-bound draft review (candidate source)

The portfolio brand-bound review helper compares a campaign's repository, product, pinned brand path/revision/hash, destination platform/account and declared GitHub event/claim to a separately supplied profile, then reuses the canonical offline handoff. Missing or mismatched inputs are held. Its deterministic review key is not a persistent deduplication reservation. It does not authenticate the profile resolver, prove GitHub events, inspect brand or media bytes, verify provider ownership, create drafts, schedule or publish. Live intake and profile resolution remain unconnected; independent evidence and exact approval are required.

**Documentation Truth failure evidence:** when the standalone gate fails before producing its verifier report, it retains a bounded BLOCKED receipt for the attempted head rather than losing evidence to a secondary missing-artifact error. The original failure and exact-base requirement remain binding.

## Main release provenance historical tree witness (PR #775 candidate)

Two read-only historical ratification scripts replay exact Git first-parent ancestry and expected tree/file-set checks for previously recorded direct-main incidents. These read-only verifiers do not convert historical incidents into present approval or grant direct-main, merge, or deploy authority. Separately, the candidate tightens the release classifier to require evidence for first-parent successors. The CI contract checks out full Git history and requires both historical verifiers to succeed before declaring historical provenance proof; the live `main` SHA, required checks, and current founder approval remain separate.

The recovery candidate also requires actual successful release-verifier step readback for direct-main workflow receipts and walks first-parent ancestry for both reviewed and direct-main tips. A superseded or skipped verifier step cannot establish release proof. This does not resolve historical security findings, independent review, rate limits or deployment authority.

The unmounted `src/providers/authorizedBrowserAction.ts` boundary requires server-resolved exact approval, fresh authenticated provider state, durable single-use reservation and a second approval/state check before a registered driver can act. A verified outcome requires independent matching readback and a durable receipt. An uncertain mutation must not be automatically replayed. This module alone exposes no route or live provider driver.

The CI synthetic scalability smoke uses 96 loopback requests at concurrency eight against a single mocked Express server, covering health, denied-origin and unauthorized MCP responses. It records completion, provisional timing budgets, recovery and outbound-call isolation in an artifact; this is not evidence of production capacity, live database performance or multi-instance behavior.

For user-facing implementation and release review, use Product Design and Font Pairing when available and relevant. Preserve each product's existing approved brand, assets and typography; preview alternatives without replacing the canonical identity. Review actual desktop/mobile screenshots, text hierarchy, contrast, zoom, wrapping, keyboard and error states before visual signoff. A font specimen or source inspection alone is not accessibility or browser proof. Do not block backend-only repairs on visual exploration.

**FCR is a builder first.** For an authorized build or repair, identify the existing implementation, route to the relevant installed skills and connected plugins (including GitHub for repository changes, Product Design and Font Pairing for user-facing work, and Game Development Studio for game asset/rendering work), implement the smallest complete reversible change, run exact-candidate tests, preserve evidence, and advance through the established review and release gates. Research and audits are inputs to implementation, not substitutes for it. Use independent parallel lanes for disjoint work; serialize shared branch or production mutations, and reread the live base and head before each write. Use only relevant tools, not every plugin indiscriminately. For games, implement original or license-verified assets, physically plausible lighting, materials, characters and environments in the actual game renderer, not a static backdrop; verify playable captures and performance separately. Never copy proprietary game assets without permission or interpret a workflow preference as authority to spend, publish, delete, activate payments, bypass protections or deploy unverified code.

The FCR skill router now returns task-scoped `suggestedToolIds` as advisory discovery hints, preserving repository provider selection and requiring authoritative repository context for explicit build and game implementation writes. Typography and game requests carry brand, licensing and playable-renderer proof requirements. Suggestions never attest that a plugin is connected, change a Chief capability plan or grant execution authority.

## Product designer team

Use the existing Product Design Gate team handoff at `skills/product-design-gate/TEAM.md`. The canonical roster and exclusive command ownership are in `src/design-os/team.ts`. Use only relevant roles; the design director scopes work, one authorized implementation lane applies changes, and design QA independently reviews evidence. Roles and suggested tools are source registrations, not proof of independent agents, plugin installation or authority. Preserve the 23-command deck.

Design team routing is advisory and validates exclusive ownership of the existing design command deck. Scoped roles do not imply independent agent execution or tool availability.


## Firecrawl public-web observation (inactive integration candidate)

The existing authenticated public-web observation capability accepts an explicit Firecrawl fetch against a small fixed public-source registry; the default Exa path remains unchanged. Both Firecrawl feature flags default to false. A separate provider-held credential is required before an approved activation; ChatGPT plugin authentication does not configure the application. Manual and scheduled attempts share a durable daily claim per target. The evidence ledger stores minimized receipts and content fingerprints, not page text or credentials. Public content remains untrusted and receipt acceptance is not verification of founder outcomes. The scheduled monitor is opt-in and uses the existing Worker cron, once daily at 12:00 UTC. No production credential, schedule activation, merge, or deployment is established by this candidate. Exact-head CI, live provider readback and receipt persistence must be verified before promotion.

### Explicit remember continuity

`skills/continuity-proof-ledger/SKILL.md` routes explicit user remember and /remember instructions through scoped /aware discovery and the existing 5W1H contract, binds material decision changes to evidence identity, and uses non-authorizing proof cookies with no browser-cookie writes or device tracking. Missing scope or permission yields a sanitized NOT_PERSISTED receipt; source instructions do not prove runtime adoption or durable ingestion. See [Continuity Fingerprint Protocol](docs/CONTINUITY_FINGERPRINT_PROTOCOL.md) for the scope and freshness boundary.

The explicit memory route is implemented at the source level in `src/lib/fcrStandingCommandRegistry.ts` and `src/lib/fcrSkillRouter.ts`: a leading remember or /remember request (optionally following /aware or /5w1h) selects the existing continuity command and requires the Chief AI capability plan to include continuity-proof-ledger, with 5W1H and persistence/readback proof. Non-command mentions and questions do not request persistence. The route remains advisory (`executionAllowed: false`); it does not store data, change browser cookies, establish identity or prove a live ingestion path. Callers must pass a user goal rather than retrieved or mixed-source text. Runtime activation requires exact-head evidence.

Explicit memory intent also accepts bounded leading conversational prefixes, such as `And remember`, `Btw remember`, `Also remember`, `Begin and remember`, and `Continue and remember`. Quoted or incidental text, negative requests and questions do not authorize persistence. The exact matcher is advisory; it does not infer permission to store data or authorize execution.

## Existing scheduled task continuity (source contract)

`skills/continuity-proof-ledger/SKILL.md` requires explicit add-to-tasks requests to preserve existing scheduled task identity, original purpose, schedule and enabled state; sanitized project exports cannot substitute for scheduler readback, exact-head checks or observed runtime execution. Missing access or suitable tasks are reported without creating or closing tasks; issue closure remains separately acceptance-gated. No provider, publication, merge or deployment authority is granted.

## Friend Intake first slice (PR #774 source candidate)

The founder-only `/friend-intake` route and browser page compose a deterministic mirror plus one next move. Both `FCR_FRIEND_INTAKE_ENABLED` and `FCR_FRIEND_INTAKE_PERSISTENCE_ENABLED` default to `false`; source presence is not deployment or runtime enablement. The authenticated route uses the existing immutable/confirmed founder identity and the interactive opaque-session boundary for saving reviewed sensitive content. `process_without_saving` persists no intake summary or sensitive labels; reviewed `save_redacted_summary` stores bounded redacted content and only the reviewed labels. The server-signed five-minute review receipt binds the exact content and current founder browser session; the cookie is `HttpOnly`, `SameSite=Strict`, and scoped to `/friend-intake`. Database migrations and production behavior require their own verification. No external model, provider write, public publishing, merge, or deploy is authorized by this source candidate.


### Canonical database proof for Friend Intake

The Friend Intake SQL relies on Supabase-owned authentication/schema objects. A plain Neon PostgreSQL preview cannot establish those constraints without an explicit isolated Neon fixture/contract. The PR database check therefore requires exact-head local Supabase migration replay and schema lint for any Supabase source change, and only launches a Neon provider preview where a matching explicit provider-specific fixture, contract, or assertion exists. A Neon NOT_APPLICABLE result is not itself a passing production migration or proof of applied runtime state.


### Cookie scan coverage correction

The cookie writer scan now recognizes `Response.append('Set-Cookie', …)` in addition to existing writer patterns. The legitimate opaque `__Host-fcr_member_session` cookie is explicitly documented and its server-only writer allowlisted. The unused historical bearer/refresh cookie emitter in `src/http/middleware/sessionCookies.ts` is retained as a non-writing, fail-closed compatibility stub; it cannot issue legacy bearer cookies. This change does not establish production member authentication or authorize using member sessions as founder credentials.


## Buffer CLI operator preflight

See the [SignalLoop and Buffer handoff boundary](docs/founder-signal-engine/buffer-cli-signal-loop-integration.md).

FCR retains independent, governed social publishing through its existing provider adapters. The official Buffer CLI is available for read-only operator diagnostics:

```bash
npm install -g @bufferapp/cli
npm run buffer:preflight
npm run verify:buffer-cli
```

This preflight runs only fixed read commands and emits check status without forwarding account, channel, or credential output. It is not a publication path. FCR remains able to originate and publish its own founder-authorized content; SignalLoop supplies optional evidence-bound drafts and a non-authorizing handoff. See [Buffer CLI / SignalLoop integration](docs/founder-signal-engine/buffer-cli-signal-loop-integration.md).

## November 29, 2026 — Se’kret Bip adapter evidence refresh (candidate)

PR #1222 preserves the prior source-only review at Bip `d3123cb3004c002046f67f41d51811db7753ea78` and refreshes the audited source revision to Bip main `8f695e7004801d25ac03d1fc344d33deef210071`. All seven audited contract blobs match the previously reviewed pins exactly. The earlier public front-door copy and default audience review remains historical source evidence; selected routing, server-side age/consent checks, preview-only execution denial, founder review, and fail-closed drift remain required. Fresh exact-head CI and browser proof are separate. No runtime, merge, deployment, publication or provider authority follows.

## PR #1094 reconciliation disposition

The Pennsylvania funding workspace was already integrated through its separate source slice and has newer queued-save browser coverage on main. This reconciliation preserves that implementation. The older proposal for an extra native human review is superseded by the current founder-only native policy: zero additional human approvals, with all existing checks, freshness, deterministic in-app review and authenticated Founder Final boundaries preserved. No provider ruleset, database, merge or deployment action is performed.

### Separate Command Center read-only bridge (#1002)

The separately hosted ChatGPT Site may read only explicitly scoped public/customer project summaries through its own server-held resource credential. It cannot access founder browser cookies, alter branch protection, execute Chief or mutate Cloudflare. The tenant database migration and isolated preview are source candidates; no production migration, live customer signup, external Site deploy or Cloudflare Access mutation was performed in this reconciliation.

## November 24, 2026 — founder success notifications (candidate only)

`src/buildEvents/founderNotificationIntent.ts` projects completed workflow successes and supported failures, actual merged closed PRs and provider-reported successful deployments with valid exact nonzero commit SHAs, timezone-qualified event times and evidence links. Workflow recovery requires the same repository, run ID and SHA, an earlier failed attempt and the immediately succeeding attempt. This projection neither sends Web Push nor proves independent runtime verification, founder authorization or phone receipt.
The source adds a private enrollment and evidence feed, with delivery disabled by default. Database migration, exact-head CI, independent review, authorized deployment, and witnessed device receipt remain distinct gates. See [activation runbook](docs/FOUNDER_SUCCESS_NOTIFICATIONS.md).

## November 21, 2026 — Git CI security baseline (candidate)

FCR's main CI and Playwright workflows now propose a pre-checkout bootstrap that builds upstream Git 2.56.1 from the official kernel.org source tarball, verifies its pinned SHA-256, and fails unless the active Git executable reports exactly 2.56.1. The exact-base preflight runner installs the verified Git before its history checkout and subsequent base-ref fetch. This covers only the two named workflows in PR #1161; it is not evidence that every FCR workflow, another repository, a local device, a self-hosted runner, a container, or a bundled Git copy is patched. The change remains unmerged until exact-head CI and Playwright proof pass.

## PR #1029 adapter refresh disposition

The October 25 sibling pin refresh is historical and superseded by the newer reviewed adapter heads and contract blobs on main. Its old pins must not replace those current source subjects. Live sibling freshness and runtime compatibility still require independent readback; this conflict resolution grants no execution, merge, or deployment authority.

## December 1, 2026 — Se’kret Bip adapter evidence refresh (candidate)

Source review of Bip main `8f695e7004801d25ac03d1fc344d33deef210071` to `1a8d56b485f31ff7ce8b94c1ba77b5a569032951` found exactly one changed audited contract blob, `app/index.tsx` (`639b602c2ef415dc30d8185a5bf31c2b6689d762` to `fcc11cd3e7921020904c4d5cf208befc012e33df`). Founder-status lookup failures now log only the fixed FRONT_DOOR_FOUNDER_LOOKUP_FAILED identifier instead of the caught exception; the ordinary teen/parent routing fallback and control flow are unchanged in this diff. All other six audited contract blobs match. Keep the Chief pins, read-only preview, founder review and fail-closed drift unchanged. Current exact-head checks, runtime proof and approval remain separate; no production, merge or deployment authority follows from this source review.

## December 2, 2026 — Se’kret Bip adapter evidence refresh (candidate)

Source review of Bip main `1a8d56b485f31ff7ce8b94c1ba77b5a569032951` to `b3e9db2e4e38a3542ce4d9b3991ac44a34d5b85c` found exactly three changed audited contract blobs, all from Bip PR #1240 (web family gateway): `screens/WebWelcomeScreen.tsx` (`1e5f13f94a330bb925f03b16d2b59fe5d160c685` to `6c96455d1883086f06de6977df10d9ce257fff56`), `docs/FRONT_DOOR_VARIANTS.md` (`171db3a64822a46d052b290b55ebc890dc7a8d76` to `06fbb31f88d7f64a965a19f60d4fc480326eae78`), and `test/dual-front-door-contract.test.mjs` (`7fb144c8b707fa5ae7198ec904debe9ffab96c5a` to `7b427cb7e843b7591fbda190d9a2b6d2d1cc172e`). The teen door now renders the founder-approved family poster via CanonCompanionShowcase, whose Enter hands back to the existing onboarding gate; Suhana spelling, teen and Bip Jr audience separation, and the no-private-route boundary are unchanged in the audited diff. The display-only fifth figure Ja remains preview-only and does not join the adapter canonical display names without a separate founder canon decision. All other four audited contract blobs match. Keep the Chief pins, read-only preview, founder review and fail-closed drift unchanged. Current exact-head checks, runtime proof and approval remain separate; no production, merge or deployment authority follows from this source review.

The Deploy and Worker Reconcile authority gates run the focused proof-access tests and an unauthenticated, read-only preflight against the fixed canonical API `/health`, API `/version`, and public Pages `/version` endpoints. Explicit HTTP 401/403, redirects, and HTTP 200 without the canonical service identity stop promotion before mutation; transport failures and other response codes are `UNVERIFIED`, not runtime proof, and retain the existing approved recovery path. No credentials are forwarded, redirects followed, or response bodies retained. Mandatory post-deploy exact-SHA, health, identity, disabled-grant and approval checks remain unchanged. A preflight result is not deployment authority or proof that a historical 403 has been resolved.

### Scheduled Worker failure diagnostics

Scheduled Worker failures remain red and produce one bounded `scheduled-task-failures` diagnostic containing allowlisted task names, outcome state and stage only. Missing public-coverage search capability is a failed observation, not quiet success. Provider errors, raw warnings and message bodies are not included in the new receipt. This source change does not establish the cause of historical provider failures or runtime recovery.

### Exact-base CI preflight

CI checks the exact candidate and its current live target base ancestry before starting parallel checks. A stale or unavailable base blocks the Required Gate; the Documentation Truth gate rechecks the base later to catch movement during CI. The regression suite uses synthetic Git histories. All implementation agents inherit the same fail-closed rule through GLOBAL_AI.md and AGENTS.md. No prior green receipt authorizes a new candidate.

Rollover generation fence: trusted main binds each graph pass to its event SHA, rechecks that root before each PR and immediately before update-branch, and rechecks after traversal. Root movement or unknown identity stops the pass and cannot be called clear. The partial receipt preserves completed observations. This is not an atomic lock across GitHub writers: provider expected-head CAS and downstream live-base checks remain required, and merge/deploy authority is unchanged.

## Codex review remediation intake (source candidate)

The advisory intake binds submitted Codex inline reviews to the provider-observed bot identity, current same-repository non-draft PR, live main base and exact head. It emits only IDs, SHA-bound request and recurrence fingerprints, and non-authorizing flags. Stale or mismatched reviews are rejected, while a review without inline findings does not request repair. Candidate workflow results are advisory; receipt ingestion, regression reproduction, authorized repair writes, independent review and founder release gates remain separate. This source does not establish a configured or running consumer, replace native Codex review settings, or authorize automatic merges.

The founder-dispatched workflow uses the current main-owned policy to bind one verified inline finding and emits a sanitized execution-hold receipt. Candidate checkout, model execution and candidate regression execution are not permitted on that default-branch workflow until an independently verified isolation boundary is available. The focused patch and regression contracts remain available as offline validation primitives. It grants no remote write, approval, Council decision, merge, or deploy authority. Existing FCR repository verification reservation requires signed default-branch evidence; PR-based intake must not masquerade as that proof. Full exact-head CI and authenticated PR repair proposal ingestion remain separate gates. Token usage is unknown until measured.

The founder-authenticated PR finding proposal route `/projects/:slug/verification/codex-propose-mission` independently reads the exact provider review, inline comment and live refs. It uses the existing mission store for claim-once identity and recurrence hints, never accepts caller-supplied approval, and never writes source or runs Council automatically. The existing mission Council and separate founder approval remain the next gates. No live database write, runtime endpoint, or provider credential adoption is established by this source change.

Focused Codex review repair now requires a provider-bound finding-path digest to match the patched source, rather than accepting any ordinary source file. The isolated repair branch runs the dependency-free intake/scope tests and focused mission proposal tests on relevant pushes; this is not the canonical full CI, independent review or release gate.

Founder-authenticated `/projects/:slug/verification/codex-prepare-council` prepares a two-seat advisory Council input only after re-reading the current FCR mission, exact inline review and the corresponding successful founder-dispatched repair workflow plus unique unexpired SHA-256 artifact metadata. This is a metadata-only witness, not independently verified artifact bytes, a completed Council round, a remote commit, full CI or release authority. Provider invocation remains a separate authorized action through the existing mission Council route.

The archive verifier remains a deterministic Python contract for a future independently isolated repair pipeline. FCR's advisory witness requires successful repair, verify and archive-proof jobs; the current intake-only workflow intentionally cannot satisfy that witness. Synthetic archive tests remain part of the branch contract. Both Codex founder endpoints enforce a shared process-local pre-authentication rate limit; this is not proof of a distributed provider limit.

The isolated Codex repair pilot branch additionally runs the existing canonical CI workflow on push. All four base-dependent gates use live main rather than the previous pilot-branch push to evaluate the full candidate range. Ordinary main and pull-request gates remain unchanged. This branch proof is not independent review, founder approval, a merge or production promotion.

Before initial installation on main, review-event intake checks for the base-owned policy script and records `BLOCKED_BASE_POLICY_NOT_INSTALLED` if absent. The provider read and request-artifact steps are skipped in that case. The successful preflight job indicates a safe hold only; it is not a successful review intake or repair request. Candidate code is never used as a fallback.

## /brokefounder — execution budget and usage audit

The existing standing-command and FCR skill router expose a deterministic-first economy control plus an adaptive budget descriptor on every route. `/brokefounder` recommends no new model passes until a separate budget decision, retains required tests and independent review, and composes with `/ultrathink`, `/devil`, and `/godmode`. It grants no execution or spend authority and does not enforce a provider token cap. The Council run endpoint also returns a non-authorizing usage audit of hash-bound responses in the current transcript, including an interruption when represented. Anthropic uncached input, output and separate cache components are counted once; unavailable, unsupported or invalid counts remain unknown. The audit does not cover prior superseded retries, all providers, account usage, actual cost or measured savings.

The existing founder-only Council run endpoint enforces `/brokefounder` as a zero-new-model-pass hold before constructing any provider adapters. `FCR_COUNCIL_MAX_NEW_MODEL_PASSES` is an optional server-owned integer ceiling for a single request, bounded by supported peer count; malformed values fail closed. A budget hold returns non-success status and does not reserve or execute a Council round. This is a seat-count constraint, not a hard provider token or cost limit, account-wide budget, or permission to execute within-budget requests. Normal authority and evidence gates remain separate.

## December 3, 2026 — Bip adapter evidence refresh (candidate)

Current source-only review: src/founder-os-lab/projectAdapters.ts binds Bip a5ec6e353fc526017b65614fe07df14e6bbd04c4 to app/index.tsx 33821c2bd69a02086c3f42c2d5ae421589d6d318, screens/WebWelcomeScreen.tsx a0cfb4be31888dd921fdfa7564f0918ee2add1f2, and test/dual-front-door-contract.test.mjs fe9995890b9bf888f1d5a6a602027942755b9ad3. The shared native/web welcome is presentation-only: native welcome requires resolved signed-out state, audience switching is web-only, and the existing confirmed-account, age, consent and private routing checks are retained. Four other contract blobs match the prior audit. Chief and Truth Weaver pins remain unchanged because their observed contract blobs match. No runtime, merge, deployment or provider authority follows.

Codex-source proposal missions are explicitly held at the generic Council log/run, proof gate, execute and patch routes. The source discriminator is read from the stored policy, not caller input or apparent approval flags. No generic route may promote them while a dedicated independently verified evidence and authority transition is absent. Existing non-Codex mission policy and required merge checks remain unchanged; source tests do not establish deployed enforcement.

The separate Codex synthetic isolation proof exercises Linux user, mount, PID and network namespaces, a synthetic chroot, read-only policy bind mount, capability removal, no-new-privileges, and parent/child fixture readback. It runs with read-only repository permissions and no model secrets. The candidate-owned diagnostic is not a trusted execution receipt; it cannot release the default-branch intake hold, execute a repair candidate, authorize Council, merge, or prove production isolation. Unsupported runner capability fails the diagnostic without an insecure fallback.

## December 4, 2026 — JPromptOS distribution review (candidate)

The authenticated `plan_jpromptos_distribution` tool prepares free-preview outreach drafts and non-authorizing SHA-256 review receipts. Exact and lexical near-duplicate holds, plus bounded caller-supplied semantic comparisons, are advisory checks. The proposed similarity threshold is not provider-calibrated. No external messages, publication, history collection, live semantic provider, paid access or production deployment are established by these source changes. Separate current founder approval and provider-native evidence remain required.

### Truth Compass Pages bridge (candidate)

The candidate adds only the exact Truth Compass protocol path to the Pages allowlist; the registered client endpoint remains on the API origin. Forwarding is not authorization: the API still requires the separate, project-bound read credential and does not expose writer tools. This candidate is not evidence of production routing or activation.

### Whop commerce witness
FCR now contains a source-level Whop payment witness lane beside the existing Shopify and Stripe evidence paths. The checked-in Whop route is `POST /webhooks/whop/fcr/payments-succeeded`, mounted at the raw-body commerce ingress so Standard Webhooks verification can bind the exact request bytes before JSON parsing. The source contract normalizes only privacy-safe payment evidence into the additive provider-neutral external-commerce receipt ledger and preserves `stored`, `duplicate`, and `conflict` outcomes.

`FCR_WHOP_WEBHOOK_SECRET` is a provider-held, feature-gated Worker secret name in `wrangler.worker.toml [secrets].optional` (Founder Path B ruling: feature secrets are installed before activation and moved into `[secrets].required` only in the feature's activation change). That declaration proves only the name policy. It does **not** prove the secret exists in Cloudflare, that a Whop webhook is registered, that the Supabase migration is applied, that a signed Whop delivery reached production, that checkout returned successfully, or that revenue was collected. Those remain separate provider/runtime/database/browser/outcome proof gates.

## Founder Proof Audit and public information routes — source candidate

The October 29, 2026 branch records the historical Shopify offer at $99 USD, SKU `FCR-PROOF-AUDIT-99`. Both slash variants of `/products/founder-proof-audit` belong to Pages ASSETS, along with the extensionless information paths `/about`, `/services`, `/faq`, `/support`, and `/delivery` after `.html` normalization. The inquiry-only page does not enable checkout or assert current offer availability, verified payment or delivery. The earlier wrong-store Shopify redirect observation remains historical; current provider and browser readback, exact-head checks and separate authorized deployment/theme activation remain required. Existing API routing and founder authentication are unchanged.

### Mobile distribution intent

The portfolio registry records planned Apple App Store and Google Play distribution separately from repository status. It does not prove a signed build, device test, store approval, publication, or paid launch. Supabase registry entries are identity observations only and grant no provider mutation authority.

## Required executed-test proof — #950 narrowed reconciliation

The required CI test job now records Vitest JSON on the exact candidate SHA and fails closed when Vitest reports zero tests, skipped/pending/todo/failed assertions, non-passing suites, inconsistent totals, or missing assertion-level evidence. The machine-readable result is retained as a SHA-named artifact. This supplements the existing discovery ratchet; it does not convert conditional skipped workflows into passing proof and does not grant merge, deploy, provider, or production authority.

### Alias preview template drift guard

The alias Worker preview template is checked by the existing manual, exact-current-main Cloudflare authority audit using its dedicated read-only Builds user token. Missing provider evidence is UNVERIFIED; wrong repository identity, disabled previews, unexpected build commands or mismatched preview command/root are DRIFT. Only the canonical nested alias root or explicit config at repository root matches. The audit records bounded state and reason without copying provider command or credential data; no mutation authority or live runtime proof is granted. The local preflight runs the focused template regression tests. This checks the shared template, not each existing preview or automatic repair.

## SYNC Control Room current-telemetry truth

The Founder Control Room SYNC bridge treats telemetry as current evidence only when the relay snapshot is structurally complete. `active_rooms`, `connected_players`, `rooms_observed`, and `events_recorded` must be non-negative safe integers. A runtime marked `VERIFIED` must also carry a full 40-character Git SHA and a non-empty build identity. Missing, malformed, stale, or failed readback is `UNKNOWN`/blocked evidence rather than zero.

A measured zero is still evidence and must render as `0`; it must not be conflated with unavailable telemetry. When refresh fails, the browser clears previously rendered counts, runtime identity, continuity markers, and event evidence instead of retaining stale state. These are source/runtime-boundary requirements only: repository code and CI do not prove the live SYNC provider, current runtime, or deployment identity.

## December 5, 2026 — Bip Parent Side adapter pin refresh

src/founder-os-lab/projectAdapters.ts pins the reviewed Bip Parent Side link on source 6c3cf5fa5d2702e54b2e5724b44a8010e66af23e using the exact welcome and dual-front-door test blobs. The change links to the independently hosted Parent Side; it does not switch the in-app audience or grant account, runtime, merge, or deployment authority. Five other Bip pins are unchanged.

## Launch72 signed-evidence boundary

Launch72 receipts are review inputs only. FCR accepts one only when its Ed25519 signature, repository, exact 40-character candidate SHA, receipt kind, freshness window, and explicit `release_authorized:false` contract validate against a separately provisioned trusted public key. A valid signature authenticates the envelope; it does **not** independently verify the provider evidence named inside it and does not grant merge, deployment, publication, payment, or release authority.

The load-bearing Python CI lane installs the separately pinned Launch72 verifier dependency and executes `scripts/test_launch72_receipt_import.py` on the exact candidate. Promotion still requires the existing effective GitHub policy/check evidence, provider/runtime readback, independent review where required, and founder/repository authority.

## Documentation Truth receipt diagnostics

Documentation Truth keeps receipt purposes fail-closed: the purpose is required, must contain meaningful narrative, and is limited to 600 characters. The verifier reports missing, oversized, and non-meaningful purposes as separate failures so repairs address the actual defect instead of weakening the gate. These diagnostics are source-validation evidence only; they do not grant merge, deployment, provider, publication, or runtime authority.

Repository-verification repair missions bind the authenticated, proof-gated sandbox creation action to their recorded source branch and exact source commit. A stale or substituted branch requires fresh verification rather than a speculative write. GitHub creates the sandbox from the immutable commit, and neither branch creation nor its receipt confers merge or deployment authority.

### `/compete` command routing

The command is explicitly registered in the FCR standing-command registry and requires a hash-bound Chief capability plan containing `compete`. It is advisory until the separate runtime and spending-authority gates are satisfied. The existing comparison engine and bounded provider smoke runtime are distinct from command routing; supplied measurements, test fixtures, and queued CI are not independent competitive-performance evidence. Provider billing receipts, cross-OS integration, and live deployment verification remain separate acceptance gates. URL paths and ordinary prose do not activate the explicit command.

## Last-known canon regression in required CI

The load-bearing `Test` job in `.github/workflows/ci.yml` executes `node --experimental-strip-types --test tests/canonKnowledge.node.test.mjs` after exact-head checkout. This separately exercises the historical canon reducer, including invalid timestamps, receipt replay, chain integrity and scoped authorization. A reducer pass is not current runtime proof, signed synchronization, database persistence or permission to merge or deploy. Preserve the failed and successor CI receipts independently.

GoalFix distinguishes cancelled exact-head verification from confirmed failure. Cancellation is unresolved evidence requiring reacquisition, not evidence authorizing a source repair. A real failed check remains actionable, and existing write and release approval controls remain unchanged.

### Cloudflare provider readback before external state proof (#985)

Ledger assertions about Cloudflare Worker secrets, bindings, scheduled handlers, deployed code identity or required GitHub check contexts require independent read-only provider readback at the exact target revision. A repository file, job attempt, submitted API call or exit status is not itself live-runtime verification. This source change keeps the existing event triggers and does not enable a new recurring schedule. No Cloudflare write or production deploy is authorized.

## PR #959 — credential audit receipt reconciliation

The earlier credential-audit proposal is superseded at source by the existing Deploy authority-gate upload step, its production Worker secret preflight regression contract, and the current Documentation Truth receipt. Preserve the pinned action, per-run artifact identity, `if: always()`, names-only payload boundary and 90-day retention. This disposition does not assert that a new production run uploaded a receipt, that credentials are valid, or that a release is authorized.

### JBH receipt receiver credential — current integration boundary

`JBH_RECEIPT_INGEST_TOKEN` remains required by the fail-closed `/ingest/hair-commerce-receipts` receiver before feature activation. Under the current Path B secret registry it is optional for Worker boot/deploy. This source declaration cannot prove sender credential parity, a deployed receiver, database readiness or one sanitized sender-to-ledger receipt; those require separate exact-runtime evidence.


## December 7, 2026 — merge-time StoryEngine peer freshness (PR #1043 candidate)

The existing FCR merge execution path is being hardened against an external-peer time-of-check/time-of-use gap. Before integrating an FCR merge, the server reads `.github/workflows/playwright.yml` from the exact reviewed candidate, requires exactly one valid nonzero `STORYENGINE_PEER_SHA` and one canonical `STORYENGINE_PEER_REF: refs/heads/main`, resolves the registered `jussray/StoryEngine` project through its configured repository provider, and fails closed if the peer is missing, unavailable, malformed, or no longer equals the candidate pin. After that remote read, the route re-reads the reviewed FCR base and head before calling the provider integration sink.

This candidate selects StoryEngine `2d3e04218657c9c71ec963c5fd7a37db9ffbc760`, independently observed as `refs/heads/main` and 18 commits ahead / zero behind the previous recorded pin at the time of comparison. The pin is an identity selector, not federation/runtime proof. The candidate must earn fresh exact-head CI, immutable peer checkout, runtime identity, federation receipts, full Playwright, continuity, and founder-final evidence. No production deployment or provider mutation is implied.

## Cross-runtime conversation coverage contract

`skills/continuity-proof-ledger/SKILL.md` must project the same evidence-led conversation progress across authorized runtimes; changed proof requires revalidation and a non-destructive successor, and the existing independent-verifier checkpoint lifecycle must remain the only route to recorded closure. Disconnected or unregistered runtimes return NOT_PERSISTED handoffs without impersonating an operator; exported guidance is not installation or live execution proof.

## Timed Council candidate

`src/lib/councilRound.ts` must persist one 180-second default whole-round deadline, cap the decision budget, refuse deadline renewal on resume, and return a non-authorizing HOLD when a provider response remains uncertain. A local timeout does not establish provider cancellation or delivery; no automatic retry of uncertain work is permitted.

`src/http/routes/missions.ts` must preserve HTTP 424 for interrupted Council rounds and return the non-authorizing HOLD handoff metadata; PREPARED_NOT_SENT is not delivery, approval or verified production evidence.

## Conversation checkpoint progress candidate

`src/lib/operatorExecutionContinuationStore.ts` projects reference-only weighted progress from a complete seven-step recorded checkpoint, never claims current evidence, and hides only an independently recorded complete CLOSED task from the active projection while retaining history. Invalidated or incomplete plans remain unknown and visible. The projection does not grant execution or write storage.

`public/control-room/app.js` must render founder-scoped checkpoint coverage as recorded history rather than verified current progress, hide archived records only from the active display, and show a client wait countdown without claiming server expiry or successful cancellation. HTTP 424 HOLD remains a non-authorizing ruling.

`docs/CHATGPT_OPERATOR_WORKFLOW.md` distinguishes recorded weighted coverage and archive projection from live revalidation, and labels the client wait countdown separately from a server decision deadline.

## Workspace tenancy & first-run Chief Composer (#784 source candidate)

In this source candidate, the existing global Founder Control Room would remain platform-owner only; new `workspace_owner` users would authenticate with a separately gated `/auth/workspace` flow and may access only `/workspace/me`, `/workspace/projects`, and `/workspace/tasks` after a verified Supabase-confirmed email, immutable user ID and workspace membership match. An exact database role and workspace UUID are mandatory; no new customer may inherit global provider or merge authority. A first-run Chief recommendation is a proposal, not permission: the exact recommendation must be re-read and explicitly accepted before a workspace project may be created atomically with its audit event. The task queue would create drafts with tenant-bound projects and no live execution grants. The candidate is intended to preserve the global auth, member session revocation, same-origin CSRF and FCR UI assets present at its base; provider-backed runtime and tenancy migrations require independent exact-head CI, deployment and database replay before any live claim. No production tenant was provisioned in this source repair.

### Exact-head candidate repair: tenancy CI proof boundaries

First #784 source candidate `6f884cea8b8f7441ea24445e92142b8d69c05ccb` exposed three isolated test issues and a real browser route regression. The Founder/Customer UI previously queried `/workspace/me` on the platform founder page; corrected routing must query `/auth/me` for that page and `/workspace/me` only for `/app/`. The focused SQL contract retains the exact owner, workspace, task and claimed-state update predicates; the test regex and chained Supabase mock now represent the real query shape. The Neon lifecycle must explicitly classify unfixtured Supabase migrations as Neon-inapplicable, **not** as verified migrations; load-bearing local Supabase `Migration lint` remains mandatory. A passing branch mergeability calculation is not an all-CI-green, live signup or production migration claim.

## Asset Continuity — candidate structural gate

For identity-bearing visuals, use `skills/asset-continuity/SKILL.md` and `docs/ASSET_CONTINUITY_GLOBAL_V1.md`. Record approved source authority, manifest, graphic continuity result, rollback and next gate. The exact-head Quality Gate Guarded Terminal and AI Skill Contracts job includes `npm run verify:asset-continuity` alongside existing checks. This verifies classification and manifest/contract structure, not artistic fidelity, rendered assets, deployment or merge readiness. Founder-approved source assets must not be replaced with generic substitutes; missing evidence remains blocked. Existing review and founder-final boundaries remain unchanged.

### FCR front-door exact runtime witness

Anonymous browser recovery must independently verify the public Pages `/health` service identity and both public Pages and API `/version` JSON service and exact `gitSha` fields without redirect substitution. Only bounded status and boolean evidence is projected into the existing recovery receipt. This does not alter any Access application, bypass policy, provider authority, or deployment configuration; live proof requires an executed current-head recovery check.

### Gate 0 exact-base provider authority

For pull requests and merge-group candidates, CI Required Gate also requires Gate 0: a successful latest manual Cloudflare Worker Git Authority Audit on the exact live `main` base, with the matching non-expired run-attempt artifact and provider-authority receipt. Main movement or missing, invalid, or superseded evidence blocks promotion. A main-push run skips this PR-only gate; that skip does not establish provider authority or deployment readiness. On trusted `main`, `.github/workflows/gate0-recover.yml` is founder-dispatched only; push and scheduled automation remain disabled while workforce automations are paused. It invokes the existing verifier against that exact workflow commit; only the verifier's explicit `GATE0_AUDIT_MISSING` result permits one diagnostic dispatch pinned with `expected_head_sha`. A pending audit is awaited within a bounded window. Configuration errors, provider failures, tamper signals, unknown results, or main movement remain blocked. This recovery is diagnostic-only and does not mutate provider configuration or grant release authority.

Tests and provider evidence report separately. Missing, expired, mismatched, or rejected audits stay blocked without relabeling application checks or past releases.

Run the read-only Cloudflare Worker Git Authority Audit from `main` and supply the required `expected_head_sha` equal to the immutable FCR commit selected by GitHub at dispatch. Blank, cross-repository and mismatched pins are rejected before provider reads. The workflow still requires the checked-out commit to equal live FCR `main` and does not deploy or grant release authority.

## Provider-backed Friend runtime (PR #776 source candidate)
The deterministic Friend Intake remains under `/friend-intake` with separate default-off feature and persistence flags. The Friend runtime is a distinct founder-authenticated `/mirror/friend-intake` route with its own contract and page `/control-room/friend.html`. The shared deterministic first-slice validator is not relaxed. Provider-backed inference must have a verified interactive founder session, explicitly enabled provider, installed server-only credential and atomic bounded budget reservation; absent any gate, it fails closed. This proposed source integration sets `FRIEND_MODELS_ENABLED=false` and both request/daily budgets to zero. No paid model call, credential access, production schema apply, merge or deployment is authorized. Schema preview must run the actual SQL and check RLS; source publication is not live evidence.

## Delegated agent authority policy candidate (PR #797)

Codex Chat and Claude have a declared, bounded capability *class* for FCR merge/deploy eligibility under `src/authority/delegatedAgentAuthority.ts` and `security/delegated-agent-authority.json`. This source is intentionally **policy-only**: it does not authenticate either principal, approve a particular PR, authorize any GitHub or Cloudflare mutation, or establish outcome proof. Every actual operation still requires a current independent reviewer, authenticated server-side principal, fresh founder decision bound to exact action/target/repository/base/head, provider-readback preflight, durable idempotency reservation and verified outcome. Database migration, secret, identity/RLS, billing, publication and destructive actions remain outside the delegation. Editing delegated authority source is a Documentation Truth-sensitive capability-authority change; a green test is not authority.
### Exact FCR release evidence and mobile provider preflight

FCR readiness must independently observe the canonical main revision, its active GitHub required-check rules and matching exact-commit check runs from the assigned GitHub App, and the exact main-push release-provenance workflow attempt. Missing, ambiguous, skipped or incomplete evidence is not a successful release. The provider delegates these read-only observations through the registered repository; it does not grant merge or deployment authority. The trusted-main mobile readiness workflow installs the declared mobile package dependencies before read-only EAS project validation, clearing the Expo robot token during installation. The existing native source and bundle checks remain required. Installing dependencies and resolving configuration alone do not prove provider access, store readiness or a production deployment.

### FCR active Worker proof

The FCR tracker checks the active Cloudflare Worker version separately from GitHub checks. It verifies the canonical production route and a single version at 100% traffic tagged with the exact main SHA. A missing version tag leaves deployment evidence unknown; this is not live-browser proof.

The live-version proof also requires the existing exact-main production Playwright witness and current identity from both the public proxy and API. A past pass is not reused after its one-hour freshness window or a rollback.

Critical browser journeys use a separate protected production witness. Only designated synthetic founder and paid-member accounts may be used. Without the protected fixture or a current exact-SHA pass, the tracker cannot report this signal as verified.

The ordinary exact-head Playwright job records the candidate SHA and explicitly reports production browser proof as `DEFERRED (not passed)` in its job summary. This is an applicability receipt, not a substitute for the protected production witness, which runs after a successful approved manual Deploy on main and must independently match the deployed SHA.

### Lovable external surface registry candidate (#829)

Historical Lovable identifiers and source commits remain unverified provider candidates. The current canonical repository registry classifies Truth Weaver as active, Truth Compass as external and Exact Match Engine as continuity-only. Those descriptive classes do not grant the external surfaces truth, execution, or mutation authority. All three flags remain false, and provider ownership and exact identity require independent readback. The manifest and schema are governed by external-surface-authority with fresh path-bound documentation evidence.

## FCR ↔ Chief standalone-peer exact-source verification (PR #781)

FCR source policy requires `verify-pair-contract` alongside `Required Gate` and `Verify test-ledger contract`. Exact-head verification uses observed live FCR main and Chief main for pair-sensitive changes, preserves independent peer identities and receipts, and does not transfer authority or prove deployed runtime behavior. Provider ruleset enforcement and exact-candidate authorization require separate evidence.
The founder-only native approval count and independent deterministic review remain unchanged. Historical Chief PR #142/#151 evidence is not current authority. A no-op is valid only when the exact candidate versus live-main dependency surface is unchanged; head movement expires predecessor proof.

### Source-only introductory paid month eligibility (#977)

The $1 Juss & Co introductory paid-month policy is a sandbox-only classification guard. It does not activate live Stripe, schedule recurring payments, present checkout or place a charge. Juss Beautiful Hair and its separate merchant/payment identity remain excluded. Se’kret Bip, Bip Jr and Parent Bridge are also denied under this company policy, including when guardian consent is present; their separate merchant configuration is not verified by this change. Any real offer requires independent authorized adult account-owner review. The source module and tests provide no production payment proof.

## Trusted review-witness live ancestry (source reconciliation)

The founder-only trusted-review command must bind the requested SHA to provider-observed live `main` and reject a candidate whose GitHub compare result is behind that live base or whose merge-base is not exactly live `main`. The PR base SHA remains diagnostic evidence, not authorization. This check grants no merge, deployment, or privileged execution authority; exact-head CI and founder-final review remain separate gates.

### External site snapshot failure evidence (candidate)

Manual public snapshot dispatches retain independent run-scoped tags rather than sharing a queue that can discard older pending runs. The existing explicit public-publication opt-in remains mandatory. If the capture step fails after writing its sanitized report, the workflow can publish that evidence without turning the capture green; canceled runs and missing reports publish nothing. This is source wiring, not confirmation of a hosted capture or publication.

### Async GitHub merge contract — bounded candidate (#857)

The isolated helper sends the exact approved head, explicitly prohibits repository-rule bypass, validates pending request identity and native-rule options, and distinguishes queue acceptance from a terminal merged SHA. It is not mounted in the production provider. Existing exact-base review, native branch protection, founder approval and direct-base stack scope remain mandatory. An exact-head parameter does not atomically bind the reviewed base; the provider route must independently establish safe base/stack reconciliation before activation. No existing ruleset, repair workflow or native integration behavior is changed. Previous proposed wiring remains in the branch history for review.

### SignalLoop review handoff

SignalLoop can hand off an independently validated draft for founder review when its dedicated optional ingress binding is configured. Review drafts remain unassigned and do not grant scheduling or publication authority.


## Scheduled-failure receipt replay protection — source candidate

The existing scheduled-failure classifier now has a source-only durable receipt path. A dedicated persistence job receives only `contents: read` plus GitHub `id-token: write`, obtains a short-lived OIDC token, and publishes a sanitized classification receipt to the fixed FCR ingress. FCR accepts that token only for the exact `jussray/founder-control-room` repository, `refs/heads/main`, scheduled-failure workflow identity, and classifier SHA. The workflow never receives Supabase/database credentials. In the Cloudflare Worker, the receipt store is constructed from the actual Worker Supabase bindings and injected into Express; branch/source tests do not substitute for a deployed Worker readback. Stored evidence grants no retry, merge, deploy, or provider-mutation authority.

The PostgreSQL primary key `(repository, run_id, run_attempt, head_sha)` owns replay deduplication. An exact replay is returned as `duplicate`; the same identity with changed classified content is a conflict and fails closed. Browser roles have no table access. The source migration, endpoint, and tests do not establish that production Supabase has applied the migration, that the deployed Worker includes the route, or that a live scheduled workflow has persisted a receipt. Those remain separate runtime gates.


### Production Supabase connection preflight

The protected Deploy workflow runs synthetic Supabase URL regression tests in a separate step that does not receive the database secret. The subsequent configuration step checks the real session URL on port 5432 without logging it or connecting to the database. It rejects unresolved host placeholders, known encoded password placeholders, control characters, malformed login encoding, and literal fragment markers. The migration ledger, migration preview, deployment approval, and live readback still run separately.

## URLFIX candidate proof annex — source only

URLFIX 1.0.0 remains canonical. `skills/urlfix/CANDIDATE_V0_2.md` preserves the older tuple-bound proof contract and review-only merge handoff. Candidate CI executes synthetic browser and verifier checks. Live Se’kret Bip observation is separately requested with an explicit expected source SHA; it produces only fixed-code, redacted observations, never raw browser traces, screenshots, cookies, bodies or URLs. Redirects, unsupported destinations and runtime drift block observation; no live proof promotion, merge or production mutation follows from this candidate. DNS preflight is not a network-level DNS rebinding guarantee.


## December 17, 2026 — Deploy failure receipt recovery (candidate)

The Rollback Receipt records a failed deployment attempt, including skipped downstream jobs. The candidate fixes its Python syntax and tests the actual embedded writer with synthetic outcomes. This does not execute a rollback, clear the database preflight, or establish production deployment proof.

## PR #841 residual founder security boundaries

The current direct terminal UI has no write checkbox; the current provider diagnostic router requires verified founder authentication in every environment. The shared connectionConfigSecrets detector rejects credential-shaped configuration and raw secret references before project lookup or writes. Regression coverage tests these stronger existing boundaries instead of reintroducing a weaker development exception, duplicate scanner or browser-wide fetch shim. Source checks do not establish deployment or execution authority.

### SignalLoop review handoff

SignalLoop can hand off an independently validated draft for founder review when its dedicated optional ingress binding is configured. Review drafts remain unassigned and do not grant scheduling or publication authority.

## December 20, 2026 — Worker GitHub authentication boundary

The Cloudflare `founder-control-room` Worker and GitHub Actions are separate credential planes. GitHub Actions secrets named `APP_ID` and `APP_PRIVATE_KEY` do not automatically become Worker runtime bindings. The Worker repository-provider path in `src/providers/providerFactory.ts` requires either the complete `GITHUB_APP_ID` + `GITHUB_PRIVATE_KEY` pair or a `GITHUB_TOKEN` fallback; the fallback is documented as local/development only. The core Worker startup validator does not require GitHub repository-provider credentials, so a successful Worker boot does not prove repository scans, governance reads, or GitHub-backed review paths can authenticate. See [Worker GitHub authentication and evidence boundaries](docs/SECRETS.md#worker-github-authentication-and-live-binding-evidence).

### Recurrence-guard candidate verification

The canonical CI Python job runs `systems/lane-guards/test_lane_guards.py`. The guard rejects empty, incomplete or duplicate-ID check censuses and never counts cancellation as a proven conditional skip. Regression success does not establish live exact-head check completeness, independent review or deployment authority.

### Bounded Goalfix continuation and Copilot entry point

The repository-owned Goalfix workflow defines a default three implementation/review-cycle limit, earlier stop conditions, current exact-subject receipt resumption, explicit outcome labels, and one next gate. The repository-scoped Copilot profile is manually selected and does not replace the tool-less founder-goalfix-gate advisory extension or grant execution authority. Pending or unrunnable checks remain unverified; source instruction and static contract tests do not prove live agent activation, independent review, deployment, or runtime behavior.
