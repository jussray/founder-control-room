# LIVE-SERVICE RECOVERY — SCOPING + DISPOSABLE MECHANICS PROOF

**Expansion ring 2 · Executed 2026-12-02 13:25–13:27 UTC (08:25–08:27 EST) · Design + disposable mechanics only — production never touched**

## Verdict up front

- **File-state recovery** was already demonstrated today for 2 of 59 apps (Domain Registry, drill #1; FCR, drill #2). Neither drill says anything about a live service.
- **The code leg of live-service recovery is now PROVEN, generically**: a Worker deployed from a pinned snapshot, witnessed live, corrupted, and **redeployed from the snapshot to byte-identical live behavior** — all on a throwaway script that was deleted afterward, with the account's production inventory verified unchanged (69 scripts before and after, scratch absent). Five EvidenceReceipts, all VERIFIED, all valid under the vendored evidence-contract validator.
- **Live-service recovery for any real app remains NOT DEMONSTRATED.** What blocks it is never the code leg anymore — it is, per app: a broken or unverified deploy path, a data layer with no read restore path (Durable Objects, Supabase PITR, an unverified origin), and secrets that are **write-only in Cloudflare and therefore unrecoverable from it** (founder re-provisioning is a mandatory step in every real recovery plan).
- **The "D1 restore" leg applies to zero of the seven scoped apps today**: 18 D1 databases exist on the account, but none of the seven binds D1 in its production Worker (verified from today's settings reads). The portfolio's real data layers are Durable Objects, Supabase, an external origin, and a receiver-side Postgres.

---

## PART 1 — MECHANICS PROOF (disposable, executed)

**Probe:** Worker `recovery-probe-scratch` (new name; pre-check GET returned 404 / error 10007 — it did not exist). **Pinned snapshot:** source committed in the lane's local repo as git `579a4d06ed4861588212837cd922a2e5124be2bb`; source file SHA-256 `df566a3c7b24fd5ac79f37b1ef092fba67f0a45afdd0336bf5aa40324c5fb032`. Deterministic JSON response so live behavior is hash-witnessable. Deploys via the Workers Scripts API (multipart module upload) using the stored `custom.cloudflare` credential; live witness via HTTPS GET on the workers.dev route.

| Leg | Action | Result | Receipt evidenceHash |
|---|---|---|---|
| 1. Deploy from snapshot | PUT script from pinned source; enable workers.dev subdomain | **VERIFIED** — deployment `c7624e8ef51f4ca0bc27ce84857cc634`, `last_deployed_from: api` | `ce10ed4f21569b33a3f3edb04674903a4f9e18da6a4ebee29ea0d540f9ee4a7e` |
| 2. Witness live | GET `https://recovery-probe-scratch.mcgill-raylene.workers.dev/` | **VERIFIED** — 200, body `{"probe":"recovery-probe-scratch/v1","ok":true}`, body SHA-256 `28cf1fec8f20ac6dbfcddbcb0aaea30cc3ecad881c9aa8c900bf3d3450c7464b` | `017fc2ab7e06b807930317c23a544f64331a448bcd843d6be975d70ff73db37b` |
| 3. Corrupt / replace | Upload trivial variant (source SHA-256 `e4c95087…`), re-witness | **VERIFIED** — deployment `0d91583ce30d4e6c8eeeb6c9da65ff4b`; live body became the CORRUPTED variant, body SHA-256 `2f99be6e0567e378f1298bf6748dca13544e43416e3b4132a2312b62447259ab` ≠ snapshot witness | `8b1f43ca5443d57f94c83c795a2e1a17b5c67f6416b7d2d09dd64a2902d301b6` |
| 4. Redeploy from snapshot | Re-hash snapshot source (unchanged, `df566a3c…`), re-PUT, re-witness | **VERIFIED** — deployment `2c38e4626c4149888f4014cf738bd8c2`; live body SHA-256 `28cf1fec…` — **byte-equal (`cmp`) to the leg-2 snapshot witness** | `bb8a19201660d6279b7b325f93a6c5f836045bf7ce443acb5728338b3e291b6d` |
| 5. Delete + cleanup proof | DELETE script; readback; account inventory | **VERIFIED** — DELETE 200; GET → 404 / error 10007; script list = **69 with scratch absent** (matches the Domain Registry census — no production script created, modified, or deleted) | `7a3fca373a98ae9d0f990b5114c9ae76af2df182230d308a544795156fa5c33f` |

Receipts: `~/workspace/ecosystem-build-20261202/live-recovery/receipts/` (one JSON per leg + `all-legs.json`); criterion `recovery`, `authorizationGranted: false`, minted and re-validated with the vendored validator (`evidence-contract/repo/packages/evidence-contract/src/receipt.mjs`). Full logs: `live-recovery/logs/`.

**What this proves:** for any Worker whose *source and settings are captured*, exact-source redeploy + live restoration is a solved, receiptable procedure from this seat — no dashboard, no Builds token, no founder tap needed for the mechanics themselves (authorization for a *production* redeploy is a separate, still-required gate).

**What it does NOT prove:** the probe carried no bindings, no settings, no routes beyond workers.dev, and no data layer. Settings restore rides the full-settings PATCH round-trip (proven 2026-11-27, standing record — not re-proven today); route/custom-domain re-binding mechanics were proven today by the SleepWealth re-home lane (API DELETE/PUT of a custom domain, ~53 s cert window, witness green); the **data leg is unproven for every app** (Part 2).

**The standing live-recovery procedure** (the template any future stage-11 live drill must follow):
1. **Capture** — source tree at the exact commit (hash manifest, per drills #1/#2) + Worker settings readback (names/types/plain_text) + route & custom-domain census (Domain Registry data) + a data-layer export where one exists.
2. **Deploy** the captured source to the target (or a scratch name for rehearsals).
3. **Witness** live behavior by response hash, not by deploy-success message.
4. **Corrupt** (rehearsals only), re-witness the divergence.
5. **Redeploy from the capture alone** and require **witness-hash equality** with step 3 — equality is the only VERIFIED; anything less is INFERRED at best.
6. **Receipt each leg** (`criterion: recovery`, `authorizationGranted: false`).

**GUARD (never-fail-twice):** a live-service recovery claim now has a mechanical bar — no app may be called live-recoverable without a step-5 witness-hash equality receipt set. A deploy API returning success is not recovery evidence (the same discipline as drills #1/#2, extended to live surfaces).

---

## PART 2 — PER-APP REQUIREMENTS MATRIX

Labels: **VERIFIED** = read/observed today (this lane's live reads, or today's lane reports read this session) · **INFERRED** = reasoned from that evidence · **UNKNOWN** = not read today · **BLOCKED** = named blocker. Worker binding facts are from this lane's live settings reads (names + types only — values are never printed by the helper, and secret values are not readable at all). Route/domain facts are from the Domain Registry's live-seeded census (`domain-registry/repo/data/registry.json`: 5 zones, 69 workers, 83 routes, 67 custom-domain bindings, 347 DNS records).

### Cross-cutting law (applies to every row below)

**`secret_text` bindings are write-only in Cloudflare** — settings reads return names and types, never values (VERIFIED from today's reads across all seven apps). Therefore **no app's secrets can be recovered from Cloudflare**; every live-recovery plan must include re-provisioning each secret from its founder-held original or provider re-issue. This is the single most under-appreciated recovery requirement in the portfolio.

### FCR — founder-control-room (repo main `99bd2e1b1205`; live build `9f69c02975fa`, 2026-11-24)

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** | GitHub repo; drill #2 hash-verified the whole tree at main and proved the file state restorable. |
| Exact-commit redeploy path | **BLOCKED** | The Deploy workflow has **287 runs, 0 successes ever**; it dies at job "Supabase DB Push," step 6 — the production environment's `SUPABASE_DB_URL` holds a non-URL string (all six structural errors). Recovery via the sanctioned path requires: founder replaces it with the Session-pooler URI, deletes the environment-level CF token pair, and grants a **fresh** Deploy authorization (prior spent; HARD STOP on re-fire). The generic API-upload mechanics (Part 1) could carry the exact tree — **INFERRED** as a path, neither authorized nor demonstrated for FCR. |
| Data-layer restore | **UNKNOWN** (file state **VERIFIED**) | Supabase project `oojzfmmywbvficgybaxd`; migrations live in the repo, so schema restore = migration replay (**INFERRED**); backup/PITR posture was not readable today (Supabase connector unregistered — founder OAuth item). A `fcr-governed-journal-v1` D1 database exists on the account (VERIFIED existence); its role/binding was not established today. Repo receipt state: drill #2, VERIFIED. |
| Secrets re-provisioning | **BLOCKED** (founder-held) | ≥10 `secret_text` bindings on the Worker (GitHub App private key, session encryption key, webhook secret, mail + access secrets — names read today). Write-only → founder re-entry; the `APP_PRIVATE_KEY` re-paste is already an open founder item for the sync mint. |
| DNS / route re-binding | **VERIFIED** data | `api.foundercontrolroom.org` custom domain → `founder-control-room` Worker; Pages serves `foundercontrolroom.org`. Census is in the registry; re-apply mechanics proven today (SleepWealth re-home pattern). |

### JussPay — Workers `jusspay` (core) + `jusspay-public` (repo main `51e7cb925c78` per re-audit)

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** | GitHub repo; its Deployment contract assigns hosts — core gets 11 named API routes on `jusspay.jussco.company`, `jusspay-public` serves the public frontend (registry routes confirm the split live). |
| Exact-commit redeploy path | **UNKNOWN** | No deploy-mechanism evidence was read today for this repo (Actions vs wrangler vs Builds unread). The commit-binding mechanism exists — `RELEASE_SHA` is a plain_text binding on the core Worker (VERIFIED name/type today) — but its current value was not read, and today's records conflict on currency (commercial-readiness lane read live RELEASE_SHA `51e7cb92…` as *behind* a main of `f055b1f1…`; the re-audit then established main itself as `51e7cb92…`). Current live-vs-main binding: **UNKNOWN**. Generic API-upload mechanics: INFERRED viable. |
| Data-layer restore | **UNKNOWN** | Billing/order state lives in **Durable Objects** (`BILLING`, `JBH_ORDERS` — VERIFIED bindings today). DO data survives a code redeploy (platform semantics, INFERRED), but no snapshot/export/restore path for DO storage was read today — recovery from namespace loss is unproven. Stripe is the external payment system of record (INFERRED); the JBH authority Postgres sits behind the receiver Worker (its `DATABASE_URL` is a founder item). |
| Secrets re-provisioning | **BLOCKED** (founder-held) | ≥8 `secret_text` bindings (Stripe secret + webhook secret, catalog, owner keys, vendor sales authority — names read today). Write-only → founder re-entry + Stripe-dashboard re-issue where originals are lost. |
| DNS / route re-binding | **VERIFIED** data | `checkout.jussco.company` custom domain → core; `jusspay.jussco.company` split core/public per the route table. Known defect riding along: the stray `jusspay.jussco.company` custom domain on the core script (staged founder fix) — a recovery that blindly re-applies bindings would resurrect it; the census + contract, not the live bindings, are the restore source. |

### Se'kret Bip — Sekret-Bip (main `b3e9db2e4e38`) — three deployables: Pages web app, `sekret-backend` Worker, Expo mobile app

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** | GitHub repo at the head above; the web app's client-safe `.env.production` is committed deliberately for Pages (3 `EXPO_PUBLIC_` values, classified client-safe). |
| Exact-commit redeploy path | **BLOCKED / UNKNOWN** | Pages: the "Audit Cloudflare Worker and Pages Branch Authority" check has failed on main across **577 runs, never green** — INFERRED credential cause (Production env's Builds token missing/account-scoped; the 12006 user-token class is VERIFIED today for Builds reads). Worker: no redeploy path read today — UNKNOWN. Mobile: EAS dispatch is founder-authorized and has never been demonstrated — UNKNOWN. |
| Data-layer restore | **UNKNOWN** | Supabase (`SUPABASE_URL` binding on `sekret-backend` — VERIFIED name today; project ref not read this lane). Schema restore = repo migrations replay (INFERRED); PITR/backup posture UNKNOWN; this app's RLS probe is still outstanding (probe lane 3), so even the data layer's current exposure is unclosed. |
| Secrets re-provisioning | **BLOCKED** (founder-held) | `sekret-backend` carries ≥5 `secret_text` bindings (AI provider keys, client tokens — names read today). Write-only → founder re-entry. Client-side values are the exception: they are in the committed `.env.production` by design. |
| DNS / route re-binding | **VERIFIED** data | `sekret-backend` serves `sekretbip.net/*`, `app.`, `www.`; `api.sekretbip.net` custom domain → same Worker (registry census). |

### StoryEngine — StoryEngine (main `0da47b918dae`; production verified healthy at that exact head today, 12/12 curls 200)

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** (repo) | GitHub repo; unusually, live == head today — the one app whose deployed build is proven current. |
| Exact-commit redeploy path | **UNKNOWN** | A `storyengine` Worker is routed on Cloudflare (VERIFIED registry), but what deploys it was not read today. The Production Proof workflow's greens are verdict-unproven (historical no-op skips) and its `STORYENGINE_PRODUCTION_ORIGIN` environment variable is stale (founder fix owed) — so even the repo's own proof of *what is deployed where* is unreliable. |
| Data-layer restore | **UNKNOWN** | The Worker binds only a rate limiter and `STORYENGINE_RUNTIME_ORIGIN` (VERIFIED today) — the real runtime and its data sit **behind that origin**, whose host identity is INFERRED (Railway, standing record) and unverified today. No restore path can even be scoped until the origin is identified. |
| Secrets re-provisioning | **VERIFIED** (Worker) / **UNKNOWN** (origin) | Zero `secret_text` bindings on the Cloudflare Worker — nothing to re-provision on this side. Origin-side secrets: UNKNOWN. |
| DNS / route re-binding | **VERIFIED** data | `*storyengine.jussco.company/*` → `storyengine`; `www.storyengine.jussco.company` custom domain (registry census). |

### Truth Weaver — truth-weaver (main `552330ec82dd`)

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **BLOCKED** | **Split truth**: the GitHub repo holds the code, but the canonical host is **Lovable-served** (apex A record unproxied; VERIFIED) — merges do not move the live service, and the deployed build predates PR #65. The repo is not the live source of truth today. |
| Exact-commit redeploy path | **BLOCKED** | Live redeploy = a Lovable publish, outside GitHub/Cloudflare control. The Cloudflare `truth-weaver` Worker exists (VERIFIED settings: `ASSETS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TW_VERSION_METADATA`) but has **zero routes** (VERIFIED registry) — it serves nothing; its `/version` defect is fixed only on unmerged PR #73, and main's standing `verify` red blocks the merge bar for the whole stack. Making the CF path the recovery path requires the founder-gated DNS cutover in the repo's `cloudflare/README.md`. |
| Data-layer restore | **UNKNOWN** | Supabase: 19 private tables probed RLS-EFFECTIVE today (VERIFIED); 3 public legal-reference tables anon-readable. Restore = repo migrations replay (INFERRED) + the private report bucket, whose production existence is UNVERIFIED (provisioning checklist open) + PITR UNKNOWN. Orders live in Shopify (external system of record). |
| Secrets re-provisioning | **UNKNOWN** | Zero `secret_text` on the CF Worker (VERIFIED) — but the operative secrets (Shopify Admin token, Supabase service config) live in the Lovable/provider environment, whose location and posture were not readable today; production provisioning is UNVERIFIED on five named facts. |
| DNS / route re-binding | **VERIFIED** data | Zero of the zone's routes point at the `truth-weaver` script (VERIFIED); canonical DNS points at Lovable. Re-binding is the founder-gated cutover, not a repair. |

### Sync Party — sync-party-game (main `745b3d309f1c`)

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** | GitHub repo; Deploy green on main and scripted live proof 26/26 on this lineage today. |
| Exact-commit redeploy path | **VERIFIED** (head) / **INFERRED** (older commits) | GitHub Actions Deploy lands current head; the Worker carries `DEPLOY_SHA`/`DEPLOY_BUILD` plain_text bindings as its commit witness (VERIFIED names today). Redeploying an *older* commit is the same mechanics, not yet demonstrated. **Cheapest full live drill in the portfolio** — the recommended first real target (still needs founder deploy authorization). |
| Data-layer restore | **INFERRED** (low-stakes by design) | State lives in **Durable Objects** (`ROOMS`, `CONTROL`, `LEADERBOARD`, `GROWTH` — VERIFIED bindings today); no external DB. The room-code model makes state ephemeral by design; DO data survives code redeploys (platform semantics). Namespace-loss restore: UNKNOWN — and the least consequential in the portfolio. |
| Secrets re-provisioning | **VERIFIED** — none | Zero `secret_text` bindings (read today). Nothing to re-provision; the cleanest recovery profile of the seven. |
| DNS / route re-binding | **VERIFIED** data | `*sync.jussco.company/*` route → `sync-party-game`; `sync.` + `www.sync.` custom domains (registry census). (Zone HSTS max-age is 0 — a posture defect, fixed code-side on a held branch; not a recovery blocker.) |

### JBH — jussbeautifulhair-site (main `0c58c5c9df4d`) + receiver `jbh-private-payment-control`

| Requirement | Status | Evidence / what recovery takes |
|---|---|---|
| Deployment source of truth | **VERIFIED** | GitHub repo; the live `/version` endpoint self-reports the exact deployed SHA = main head (asset-build-proof) — the portfolio's best deployment-identity witness. |
| Exact-commit redeploy path | **VERIFIED** (with a named caveat) | Actions deploys demonstrably land (the Dec 1 deploy replaced the live build). **Caveat, VERIFIED:** a code redeploy does *not* restore settings — deploys reset plain_text settings to repo pins (the Dec 1 deploy wiped the Nov 28 `JBH_JUSSPAY_LIVE_ENABLED` flip). A real recovery runbook is therefore two-legged: redeploy code, **then** re-apply settings via full-settings PATCH + readback — the daily armed-state sentinel is the standing witness that this second leg happened. |
| Data-layer restore | **UNKNOWN** | The storefront binds no database (VERIFIED settings: `ASSETS`, analytics engine, service binding `JBH_JUSSPAY` → JussPay). Commerce state lives in JussPay's DOs (above) + the receiver-side Postgres (`DATABASE_URL`, `JBH_LIVE_AUTHORITY_DATABASE_URL` — founder items; values never read). DB backup posture UNKNOWN. The Shopify store is frozen and is not the commerce authority in code. |
| Secrets re-provisioning | **BLOCKED** (founder-held) | Storefront `secret_text` ×4 (storefront key, variant SKUs, Stripe offers/mode — names read today); the receiver's live-receipt secret is currently **unconfigured on both sides** (part of the six-item arming stack). Write-only → founder re-entry. |
| DNS / route re-binding | **VERIFIED** data | 4 routes + 3 custom domains on the `jussbeautifulhair.com` zone → `jussbeautifulhair-site`; `api.jussbeautifulhair.com/*` → `jbh-private-payment-control` (registry census). |

---

## PART 3 — WHAT DEMONSTRATING LIVE RECOVERY TAKES, PER APP (sequenced)

1. **Sync Party — first real drill (one founder deploy authorization).** Rehearse on a scratch-named copy first (Part 1 procedure, settings included), then, if Ray authorizes, a rollback-and-return on the real Worker: deploy previous commit → witness → redeploy head → witness-hash equality. Closes the portfolio's first live-service recovery VERIFIED.
2. **JBH storefront — settings-restore leg.** The code leg is already proven by its deploy history; the unproven leg is settings. Drill it against the existing sandbox Workers (`jusspay-jbh-sandbox`) before touching production: deploy → flip → redeploy → prove the flip is gone → re-apply via PATCH → readback.
3. **JussPay — read the deploy mechanism first** (one read-only lane: repo workflows + Builds settings once the user token lands), resolve the RELEASE_SHA currency conflict, then scope a DO-state export story — without one, JussPay recovery can only ever be code-deep.
4. **FCR — gated on the founder batch.** SUPABASE_DB_URL correction + fresh Deploy authorization turns the sanctioned path on for the first time in 287 runs; the first successful Deploy *is* the redeploy-path proof. Supabase backup posture needs the connector (founder OAuth).
5. **Se'kret Bip — gated on the user-scoped Builds token** (same founder item as FCR's) for the Pages leg; EAS recovery needs its own founder-authorized dispatch proof.
6. **StoryEngine — identify the origin first.** One read-only lane to establish what `STORYENGINE_RUNTIME_ORIGIN` points at and what deploys the Worker; nothing else about its recovery can be scoped honestly until then.
7. **Truth Weaver — gated on the DNS cutover decision.** Until the canonical host's serving path is founder-settled, "recovery" for TW means recovery *into Lovable*, which no lane here can scope.

**Portfolio count after this lane:** file-state recovery VERIFIED **2/59** (unchanged); live-service recovery VERIFIED **0/59** (unchanged — the probe was a scratch Worker, not an app) — but the code leg is now proven mechanics with receipts, and every app's remaining blockers are named above with their owners.

## Files

- This report: `~/workspace/ecosystem-build-20261202/LIVE-RECOVERY-SCOPING.md`
- Probe lane: `~/workspace/ecosystem-build-20261202/live-recovery/` — `snapshot/worker.js` (pinned source), `variant/worker.js`, `cf_probe.py`, `mint-receipts.mjs`, `logs/` (per-leg API + witness logs, settings inspect, post-delete inventory), `receipts/` (5 leg receipts + index)
- Evidence read today: `RECOVERY-DRILL-REPORT.md`, `RECOVERY-DRILL-2-REPORT.md`, `COMMERCIAL-READINESS-REPORT.md`, `CF-BUILDS-REPORT.md`, `FCR-PROTOTYPE-STATUS.md`, `domain-registry/repo/data/registry.json`, live Cloudflare settings/route/D1/KV reads via the legacy connector helpers.
