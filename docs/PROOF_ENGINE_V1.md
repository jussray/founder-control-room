# Founder Proof Engine V1

## Purpose

The Proof Engine converts provider evidence into a founder-readable launch readiness snapshot. It does not perform deployments, legal approvals, database changes, or merges. It reads sanitized evidence already recorded in `project_events`.

## Endpoint

`GET /dashboard/proof-engine?projectSlug=<slug>`

The route is founder-gated and returns the newest `proof_signal` for each provider and label.

## Event contract

Provider adapters publish a `project_events` row with:

```json
{
  "event_type": "proof_signal",
  "metadata": {
    "id": "github:main-ci",
    "provider": "github",
    "label": "Main branch CI",
    "status": "verified",
    "evidence": ["commit:<40-char-sha>", "workflow:<run-id>"],
    "checkedAt": "2026-08-01T01:00:00.000Z"
  }
}
```

Allowed providers:

- `github`
- `supabase`
- `cloudflare`
- `playwright`
- `legal`

Allowed statuses:

- `verified`
- `warning`
- `blocked`
- `unknown`

## Scoring

- verified: 1.0
- warning: 0.5
- unknown: 0.25
- blocked: 0

The score is the rounded average across effective current signals. A claimed `verified` signal is downgraded to `blocked` when its evidence is blank, its `checkedAt` is missing/invalid/future-dated, or its verification is older than one hour. A missing signal set is blocked rather than reporting conditional readiness. The event ingestion time is never substituted for the verifier's `checkedAt`.

Launch status:

- `ready`: score is 100 and no blocker exists
- `conditional`: evidence exists but is incomplete or warning-bearing
- `blocked`: at least one signal is blocked, a claimed verification fails freshness/evidence checks, or no proof signals exist

A healthy provider connection is not proof that its product surface is launch-ready. For example, an active Supabase project with unresolved security advisor warnings must be represented as `warning` or `blocked`, not `verified`.

## Product design

The Control Room card should show:

1. readiness percentage
2. overall state
3. one row per provider
4. exact evidence references
5. blocker copy in plain language
6. evidence freshness
7. no decorative green state without evidence

Required UI states:

- loading
- no evidence yet
- conditional readiness
- blocked readiness
- ready
- provider fetch error

## Provider mapping

### GitHub

Evidence includes exact commit SHA, required workflow conclusions, review state, and merge state.

### Supabase

Evidence includes project health, migration presence, Edge Function deployment, advisor status, and controlled runtime checks. Project health alone is insufficient.

### Cloudflare

Evidence includes exact deployed commit, service name, environment, deployment conclusion, and public route check.

### Playwright

Evidence includes desktop/mobile route coverage, screenshot or trace artifact, tested commit, and conclusion.

### Legal

Evidence includes resolved legal entity/contact fields and retained executed agreements. Repository placeholders or dashboard checkboxes are not proof.

## Rollback

Revert the focused Proof Engine PR. No provider state or database schema is changed by V1.

## Bip launch proof: mandatory criteria

For `sekret-bip`, readiness requires eight distinct proof IDs:
`github:main-head`, `github:required-checks`, `cloudflare:deployed-version`,
`playwright:live-version`, `playwright:critical-journeys`,
`supabase:privacy-acceptance`, `atlassian:release-acceptance`, and
`atlassian:no-unresolved-blockers`. Each must be fresh, verified, match
its provider, include one canonical `commit:<sha>` matching the main-head
signal, and carry a separate evidence reference. Missing or ambiguous proof
blocks readiness; the score is mandatory coverage. Other projects retain
generic scoring.

ProjectController emits the GitHub main-head observation after a stable
provider read. Existing push/workflow-run paths and Bip check-run paths
trigger reconciliation. This first integration does not infer required-check
coverage from available runs, or certify deployments, user journeys, privacy
or Atlassian acceptance. Independent proof producers, source validation
and material-change notification delivery remain outstanding. No provider
writes or authorization are granted by these signals.


## Founder's Control Room launch evidence

For the `founder-control-room` project, a passing source check alone does not establish deployment or launch readiness. The Proof Engine requires six current, independently referenced observations for one GitHub main revision:

- GitHub main head, required checks, and release provenance;
- the active Cloudflare deployment;
- the live version and critical browser journeys, including founder sign-in and the dashboard.

Existing authorized producers must supply the evidence. A missing signal stays blocked. This policy does not create a receipt, start a release, or approve a deployment.

### FCR source observation

The existing repository refresh records `github:main-head` for the canonical
`jussray/founder-control-room` registry entry only after two matching GitHub
reads of `main`. Repeated delivery IDs are deduplicated by the existing project
event constraint. The founder endpoint reads that signal from the same event
stream. It is one of six required signals, not release or runtime approval.
The other five proofs must be observed independently.

FCR also observes the pinned release-provenance workflow for the exact canonical
main push. Its actual verifier step must pass for a positive signal. Failed
runs remain blocked; absent, inaccessible, cancelled or skipped proof remains
unverified. The workflow and attempt are independent of the source observation.
This signal does not ratify history or authorize production.

### FCR required checks

The canonical main refresh reads active GitHub branch rules and exact-commit
check runs. A repo check only satisfies a rule when it came from the rule's
assigned GitHub App and explicitly succeeded. Missing, duplicate, skipped,
issuer-less or unavailable evidence is not green. The tracker records check
coverage and a non-authorizing fingerprint over the rules and exact runs.
It does not infer review approval or readiness from check coverage.

### FCR active Worker proof

FCR reconciliation now persists `cloudflare:deployed-version` independently. It pins the production hostname to the canonical account and Worker, compares two provider reads around the version lookup, and accepts only one 100%-active Worker version with a matching exact Git tag. An untagged version or unavailable provider read is unknown; split traffic or a known different tag blocks proof. The evidence fingerprint is non-authorizing. It does not replace public runtime or critical browser-journey proof.

The browser version observation uses the existing read-only exact-SHA production witness on main. It independently rereads both first-party version endpoints, fails closed if either does not establish the same commit, and expires on the GitHub run start time rather than refreshing old proof. It does not certify authenticated user journeys.

The critical-journeys input consumes the separate protected exact-main workflow. The protected production fixture `FCR_PRODUCTION_QA_ACCOUNTS_JSON` must identify existing approved synthetic accounts only: `syntheticOnly: true`, separate `founder` and `member` email/password fields, and the member’s seeded `projectId`. The private dashboard already requires Cloudflare Access; the protected fixture must also supply an already-authorized QA-only `access.clientId` and `access.clientSecret` for that application. Never widen its policy. Those headers are sent only to the exact first-party dashboard, never to a redirected request. The member fixture must already have active test entitlement. Use the existing public Expo Supabase configuration; no service-role key, production customer account, new entitlement, or payment is part of the check. Browser sessions exist only for the run and are revoked after use; never retain screenshots, traces, cookies, raw account responses, or credentials. Before and after the journeys both public origins must report exact main. Mere authorization to run the workflow is not launch approval.
