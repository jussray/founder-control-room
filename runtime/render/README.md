# Render runtime — isolated staging candidate

This directory contains the secondary execution runtime; Cloudflare remains the primary public gateway. This branch does not configure live routes or credentials. Provider AI and media lanes must stay disabled during staging proof.

## Verification

- Local: Node 22, FFmpeg, and `npm run build` in this directory.
- Container: the branch-only Render staging container proof workflow checks out the exact push SHA, builds the Docker image (including its tests), runs the FCR staging verifier tests, and probes the running container over loopback.
- Container probe uses an ephemeral synthetic credential and disables networking; no AI provider calls or external runtime requests occur during that probe.
- A successful container proof establishes only the tested image and local HTTP contract. It does not establish Render deployment, Cloudflare bindings, provider authorization, or production readiness.
- Live staging requires separate authority, a configured Render service and a fresh authenticated revision-bound probe using provider-observed deployment evidence.

Do not commit secrets or weaken existing FCR required checks. No merge, deployment or paid-provider activation is performed by this workflow.

## Blueprint setup

Select the staging branch `feat/render-staging-proof-20261130` and custom Blueprint path `runtime/render/render.yaml`. The service root is `runtime/render`; Dockerfile and build context are relative to that root. Automatic deployments are off until an exact candidate is approved. The first provisioning operation can initiate a build, so do not create or sync the Blueprint before the container gate and separate deployment authority are satisfied. Keep AI/media flags off, and set the runtime secret through the provider's secure configuration surface only.

## Guard connectivity prerequisite

The guard configuration generator now requires an explicit `guardHostname` in its approved input. Use a dedicated, authorized hostname in a zone controlled by the operator; the generator does not verify domain ownership or authorize deployment. It generates a Cloudflare custom domain route and keeps provider preview endpoints disabled. Before applying any configuration, obtain separate approval for the hostname, D1 bindings and route exposure; provision the runtime and guard credentials securely, and verify authentication rejection, TLS and cross-provider connectivity. Until these checks pass, keep AI execution disabled.

## Read-only guard readiness

After separate authorization and provisioning, use `createGuard({url, secret}).ready()` from `runtime-guard.mjs` against the approved HTTPS guard origin. It calls authenticated `GET /ready` and accepts only the expected readiness response. The Worker verifies the configured allowance and required ledger columns using a query that returns no rows. This does not reserve an attempt, expose customer records or call a model. It does not establish that remote writes, concurrency, actual Render connectivity or billing work; verify those separately before activation. Missing or invalid configuration fails closed.

## Cross-provider staging proof

Once the guard and Render staging service are separately approved and provisioned, configure `RENDER_GUARD_URL` and `RENDER_GUARD_SECRET` through Render's secure configuration surface while retaining both execution flags as false. The runtime can then check the guard through authenticated `GET /guard-ready` without a model provider. Run `npm run smoke:staging` with the authorized runtime origin, runtime secret, expected Git SHA and `REQUIRE_GUARD_READY=true`. A successful receipt verifies the runtime revision, authentication, fingerprint and read-only guard response from inside the runtime; it does not prove remote writes, concurrency or model execution. Missing guard configuration or failed readiness blocks this probe. Without the explicit requirement the smoke test remains container/runtime-only. No guard credentials are returned in the receipt.

## Canonical timeline compatibility candidate

The isolated compatibility runner admits only hash-bound, canonical, assetless timelines within a smaller staging resource envelope (up to 640 × 640, 30 fps, 10 seconds, eight segments and 4 MiB output). It invokes the existing FCR renderer by dependency injection, independently checks artifact bytes against the renderer receipt, and retains no output beyond the synthetic proof. The hosted branch workflow imports the exact checked-out FCR renderer with Node type stripping and runs a synthetic text/frame/fade/audio fixture in a network-isolated container. This is an isolated compatibility candidate, not a registered FCR provider, durable artifact store, browser playback receipt, deployed endpoint or production authorization. The existing GitHub Actions provider remains unchanged.
