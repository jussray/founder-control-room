# Guarded Local Workspace Runbook

Version: `1.1.0`

Founder Control Room can continue storefront verification without private GitHub-hosted runners only when a reviewed local workspace exists. This workspace is not stored in the public Control Room repository. It is a local sibling directory tree containing exact private checkouts.

## Authority boundary

This runbook authorizes verification setup only. It does not authorize merge, deployment, pricing, outreach, spending, checkout, refunds, customer communication, vendor access, customer data access, credential access, or making private repositories public.

No approval carries forward. Dependency setup, Playwright package setup, Playwright browser setup, verification commands, merge, deploy, and rollback remain separate founder-gated actions.

## Required layout

Set `CONTROL_ROOM_WORKSPACE_ROOT` to an absolute path containing these sibling checkouts:

```text
<workspace-root>/founder-control-room
<workspace-root>/jbh-private
<workspace-root>/jussbeautifulhair-site
<workspace-root>/untold-stories-storefront
```

Private repositories must never be copied or nested into `<workspace-root>/founder-control-room`. The public Control Room repository may reference private checkout paths through `CONTROL_ROOM_WORKSPACE_ROOT`, but it must not contain private source, credentials, customer data, vendor records, Shopify data, or unpublished story material.

## Exact mission targets

The current storefront missions are bound to these immutable targets:

| Project | Mission | PR | Branch | Expected SHA | Evidence state |
|---|---|---:|---|---|---|
| `juss-beautiful-hair-private` | `ae933e98-ec1d-4a94-b9de-804c4fa78ab8` | `38` | `fix/private-security-exact-head` | `a8a4c4fd892f78ba8d6f239598fbe93cef80b7ca` | `runner_startup_failure`; no mission evidence imported |
| `juss-beautiful-hair` | `887083a2-e347-4b5f-9f11-758117752c46` | `32` | `fix/paid-order-reconciliation` | `3a9f67c810fab470f4158b5f847b19a25a5b021f` | exact-head required checks passed and evidence imported |
| `untold-stories` | `07e07483-cb88-4ac5-9952-32fbb051f8d5` | `29` | `fix/hydrogen-build-baseline-current-main` | `ce86a74d7d6e3bc8238d1131d79d5b57c3911518` | exact-head required checks passed and evidence imported |

Private PR #38 remains draft and must stay `sandboxed` until a genuine exact-head job executes with real steps and logs. The current failed run created no jobs and is infrastructure evidence, not a code regression.

Public PR #32 and Untold PR #29 are the reviewed successor proof carriers. Untold PR #17 is retired and must not be reopened, targeted, or used as evidence.

If a target head moves, do not reuse this workspace as proof. Update the Control Room mission through a reviewed exact-head reconciliation first. Never copy evidence from a previous head.

## Preflight

Run this from the Control Room checkout:

```bash
CONTROL_ROOM_WORKSPACE_ROOT=/absolute/path/to/workspace \
  npm run verify:local-workspace
```

The verifier checks:

- `CONTROL_ROOM_WORKSPACE_ROOT` is absolute and readable;
- all four required checkout directories exist;
- each checkout resolves inside the workspace root;
- private checkout directories are not nested inside the public Control Room repository;
- each checkout is a Git repository at its own top-level root;
- each remote matches the expected `jussray/*` repository;
- each mission checkout HEAD equals the exact mission SHA;
- every checkout is clean before terminal evidence begins.

A passing preflight is not mission evidence by itself. It only proves the local workspace is safe enough to start guarded terminal commands.

## Terminal settings

Use loopback only:

```env
CONTROL_ROOM_TERMINAL_ENABLED=true
CONTROL_ROOM_TERMINAL_ALLOW_REMOTE=false
CONTROL_ROOM_WORKSPACE_ROOT=/absolute/path/to/workspace
```

The terminal remains disabled by default and must not be exposed remotely.

## Command order per mission

Run only fixed allowlisted command IDs through the authenticated terminal API:

1. `git.head`
2. `git.status`
3. `deps.install` only after a fresh L99 ApprovalReceipt authorizes that exact setup action
4. `deps.playwright-package` only after its own fresh L99 ApprovalReceipt
5. `deps.playwright-browser` only after its own fresh L99 ApprovalReceipt
6. `verify.ai-skills` under its applicable verify-risk approval
7. project-specific security, type, lint, unit, build, and browser commands under exact-action authorization

Every terminal run must bind `expectedCommitSha` to the mission SHA. `output_truncated=true` cannot satisfy the proof gate. The obsolete `confirmWrite` checkbox never grants execution authority; privileged operations require a verified action-specific L99 ApprovalReceipt through the authorized executor.

## SignalLoop control-room onboarding (read-only observation only)

SignalLoop is a standalone Juss & Co. product whose canonical GitHub repository
is `JussAndCo/signal-loop`. Keep its worktree at
`<workspace-root>/signal-loop`, separate from the FCR repository and other
projects. Verify its Git remote is exactly the intended organization repository
and its HEAD is the approved 40-character commit SHA before collecting evidence.

The FCR legacy terminal registry recognizes the project slug `signal-loop`
for the fixed `git.head`, `git.status`, and `git.diff-stat` commands **only**.
Those reads are not build, unit, integration, browser, source-export, deployment,
or production verification. An approved FCR project/mission row, founder session,
loopback workspace, and exact-head checks are still prerequisites; the registry
entry does not create them.

SignalLoop application tests must be executed by its own product control-room
sandbox under a fresh L99 ApprovalReceipt and imported to FCR with a matching
exact-head result. The legacy FCR terminal refuses executable test commands;
do not change its risk classification or permit a raw shell as a workaround.

The original 24app/Vibe Coding React export has not been verified in the
`JussAndCo/signal-loop` main branch. Do not merge the divergent standalone
freemium PR as a substitute for that original product, and do not describe
a synthetic `page.setContent` browser fixture as provider acceptance.

## Completion rules

A mission stays `sandboxed` until every required evidence kind has a latest `pass` row at the exact SHA:

- `artifact_provenance` for `/sales` and `/devil` contract proof;
- `security_scan` for repository and deployment boundaries;
- `typecheck`;
- `lint` and `unit_test` where required;
- `integration_test` for build;
- `browser_test` for desktop/mobile Playwright and negative cross-catalog checks.

Let `MissionController` advance the mission to `in_review`. Do not update status manually to manufacture progress.

## Rollback

If the local workspace is wrong, dirty, stale, nested, or contains unexpected private material, stop before terminal execution. Fix the workspace outside the repository, rerun preflight, and preserve the failed preflight output as non-proof diagnostic context. Do not delete Control Room evidence rows.

To reverse this target reconciliation, restore the previous mission target fields through a guarded transaction, preserve all evidence and reconciliation history, and revert the repository contract commit. Do not delete evidence rows as rollback.

## Optional Sprites read-only runner (candidate; not activated)

The Node/Express legacy terminal may select `CONTROL_ROOM_READ_ONLY_RUNNER=sprites` **only in a separately governed server environment**. It retains founder authentication, enabled terminal flag, project verification, exact mission SHA, valid mission state, and durable `terminal_runs` audit before attempting a provider call. The default remains `local`; an unknown runner mode fails closed. This flag does not activate the Cloudflare Worker or install an HTTP Sprite service.

The opt-in adapter pins the private organization Sprite `fcr-governed-exec` and the documented authenticated Sprites management Exec API. Its single hard-coded executable runs the versioned `scripts/sprites/read-only-terminal-stdio.cjs` (installed in the Sprite at `/home/sprite/fcr/runner/`), accepting only the checked-in `fcr/sprite-read-only-terminal@v1` envelope for the exact `jussray/founder-control-room` checkout and `git.head`, `git.status`, or `git.diff-stat`. A response is diagnostic unless it matches request identity and evidence digests; fingerprints never grant authority.

`SPRITES_FCR_EXEC_TOKEN` is a **server-side provider-held credential** that must not be copied into the Sprite, browser, repository, CI artifact, or chat. The full provider token may allow broad Sprite management, so do not activate this flag until its least-privilege scope, production binding, secret residency, audited FCR-to-Sprite call, cancellation and ambiguity behavior, and canonical receipt ingestion are independently verified. The adapter does not obtain or create that token; without it, execution fails closed. The current Sprite workspace is an isolated local proof only, not a live deployed FCR integration.

No mutating command, build, dependency installation, browser command, merge, deployment, provider change, or project switch is supported by this runner. Its `cancel` reports false instead of claiming a remote process stopped. HTTP success alone never makes an FCR receipt green. The Sprite's outbound network policy remains deny-all except while explicitly authorized installation is underway.

To undo the candidate, revert the focused branch commit (which also removes the opt-in mode); leaving the flag unset preserves existing local behavior. The Sprite's preserved checkpoint `v4` predates this adapter's stdin entrypoint and may be restored separately with explicit authority.


### Separate FCR Sprite roles

The checked-in `src/terminal/fcrSpriteCatalog.ts` inventory names two private
FCR Sprites; it is a declarative roster, **not** a credential, permission grant,
or deployment configuration.

- `fcr-governed-exec`: optional, tightly bounded, read-only Git observations in
  the legacy Node terminal. Its adapter must not be exposed by the public MCP.
- `fcr-production-proof`: isolated browser/runtime evidence worker. It is
  registered for FCR ownership and review, but has no FCR production dispatch
  adapter or live verification service yet. It cannot authorize a merge or deploy.

Neither role is activated merely by appearing in the source. A release requires
separately verified provider identity, least-privilege access, exact-head browser
proof, redacted evidence ingestion, cancellation handling, and founder authority.
The public MCP customer route never inherits a Sprite connection.
