---
name: urlfix
version: 0.2.0
status: candidate
scope: portfolio
owner: Juss
aliases:
  - /urlfix
category: engineering
requires:
  - playwright
  - goalfix
  - fcr-portfolio-registry
  - review-verify-merge
---

# URLFix

## Mission

Turn a live URL into a truthful repair loop:

`URL -> resolve -> browser baseline -> issue ledger -> failure plane -> causal hypothesis -> goalfix -> same witness -> runtime identity -> live recheck -> merge-review handoff when applicable`

URLFix observes, diagnoses, and verifies. Goalfix owns source-repair discipline. FCR owns project identity, authority, runtime truth, expectation truth, and evidence trust. Playwright supplies browser evidence. `review-verify-merge` owns merge readiness and merge execution authority after a separately valid handoff.

The mandatory merge-review annex is `skills/urlfix/MERGE_REVIEW.md`.

## Governing axiom

URLFix may advance a defect only to the highest proof state actually observed.

`LIVE_BROWSER_PROVEN` requires the same meaningful behavioral witness that exposed the defect to fail on the real live baseline and pass on the identified repaired live runtime, using real dependencies and independently verified semantic and artifact evidence.

A stable URL is a locator, not runtime identity. Source green, local green, preview green, provider acceptance, a page merely loading, or browser proof itself are not merge approval.

## Authority model

Resolve project authority from the existing FCR active portfolio registry. Do not create a parallel project registry and do not infer repository ownership from a hostname.

Keep these truths separate:

- source ownership;
- URL/origin ownership;
- bounded repair authority;
- expected product behavior;
- observed browser behavior;
- runtime identity;
- merge-review readiness;
- merge authority;
- deploy authority;
- consequential external-effect authority.

A URLFix payload cannot grant itself authority or truth. FCR trust facts must be tuple-bound, not loose booleans or reusable strings:

- origin + project slug + canonical repository + ownership evidence ref;
- repair receipt + project slug + canonical repository;
- artifact id + exact SHA-256;
- runtime evidence ref + runtime identity + origin;
- witness-run receipt + run id + fingerprint + target URL + evidence mode + observed result + artifacts;
- expectation evidence ref + full route + browser family + expected observable result.

Do not combine individually true facts from different projects, origins, runs, expectations, candidates, or runtimes into authority or proof.

External, ambiguous, continuity-only, quarantined, unverified-origin, or otherwise non-authority targets remain observation-only.

## Invocation repair scope

For a confirmed-owned active project, a trusted founder/operator URLFix invocation may authorize the bounded repair loop only when FCR produces or recognizes the matching project-bound repair-authority receipt.

That bounded scope may cover:

- inspect the public/live path;
- create an evidence-backed issue ledger;
- inspect the canonical owned repository;
- modify a compatible current authorized repair carrier;
- make the smallest reversible P0/P1/P2 source fix;
- add focused regression proof;
- run local/preview browser verification;
- prepare a review-only merge-review handoff when a compatible PR already exists.

It does not itself authorize merge, production deployment, database/provider mutation, payment, publication, messaging, deletion, credential changes, or authority widening.

## Strategic cognition, compiled

Apply five gates rather than reciting a prompt stack:

1. **Blind spot:** What could make the current failure model wrong?
2. **Value:** Which broken path matters most to the product/user?
3. **Cause:** What falsifiable root cause best explains the evidence?
4. **Simplicity:** What is the smallest reversible correction?
5. **Proof:** What exact observation must change before state advances?

Execution shorthand: `SEE -> PRIORITIZE -> ATTACK -> PIVOT -> SIMPLIFY -> PROVE`.

## URL and ownership resolution

Record original URL, final URL, redirect chain, host/origin, path, query/fragment presence, and capture timestamp.

Both original and final origins must have FCR evidence binding that exact origin to the same project slug and canonical repository before source mutation is considered. A redirect that lacks that exact tuple downgrades the run to observation-only until separately resolved.

Hostname text alone is never authority.

Ownership states:

- `OWNED_CONFIRMED`
- `OWNED_AMBIGUOUS`
- `EXTERNAL`
- `UNKNOWN`
- `BLOCKED`

## Browser and network safety

Use Playwright Chromium against the requested public URL only after target validation.

The browser runner must fail closed against private/local/link-local/metadata destinations on the initial URL, redirects, frames, and subrequests. Do not rely only on the hostname string. Resolve addresses and reject private/reserved targets before allowing requests where the runner can observe DNS.

Do not bypass authentication, network controls, robots/policy gates, or provider security boundaries merely to obtain a screenshot.

Minimum viewports:

- desktop `1440x900`
- mobile `390x844`

Prefer declared critical flows, then existing Playwright flows, then documented journeys, then the smallest safe public path visible from the UI.

Inspect reachability, redirects, console/page errors, failed requests, broken assets, overflow/clipping, primary controls, forms, loading/error/empty states, obvious accessibility defects, layout shift, slow/failing API calls, and user-visible JavaScript failure.

Never improvise into a consequential action.

## Expected-behavior provenance

Do not let the tester invent success after seeing the page.

Every witness must carry an `expectationEvidenceRef` that independently supports the expected observable result for the exact route/browser contract. Acceptable sources include an explicit founder/product requirement, established behavior test, API/UI contract, or other authoritative product evidence.

A caller-supplied `expectedObservableResult` is not proof by itself. If expectation provenance is missing or contradicts current product truth, do not advance the issue to a browser-proven state.

## Failure-plane contract

Classify each reproduced defect before editing:

- `BROWSER`
- `APPLICATION`
- `API`
- `DATABASE`
- `AUTH`
- `CONFIG_SECRET`
- `DEPLOYMENT`
- `DNS`
- `CDN_EDGE`
- `THIRD_PARTY_PROVIDER`
- `UNKNOWN`

Fix the earliest causal plane supported by evidence, not merely the nearest visible symptom.

## Issue state model

Primary evidence progression:

`OBSERVED -> REPRODUCED -> CAUSE_BOUNDED -> PATCHED -> SOURCE_PROVEN`

Browser proof states are conditional evidence levels, not mandatory hops:

- `LOCAL_BROWSER_PROVEN`
- `PREVIEW_BROWSER_PROVEN` when a meaningful preview exists
- `LIVE_BROWSER_PROVEN`

Do not claim a higher state without its required evidence. Preview may be inapplicable; its absence does not authorize skipping live requirements.

Side/terminal states:

- `NOT_REPRODUCED`
- `DUPLICATE`
- `P3_LOGGED`
- `OBSERVATION_ONLY`
- `BLOCKED_AUTHORITY`
- `BLOCKED_PROVIDER`
- `BLOCKED_MAPPING`
- `BLOCKED_CARRIER_SCOPE`
- `BLOCKED_CONSEQUENTIAL_ACTION`
- `PATCHED_NOT_LIVE`
- `ROLLBACK_REQUIRED`

Merge-review status is tracked separately from the issue proof state. Legal URLFix merge-review statuses are defined by `skills/urlfix/MERGE_REVIEW.md`; merge approval is never a URLFix issue state.

## Same behavioral witness law

The stable witness fingerprint covers behavior only:

- full browser route: pathname + query + fragment;
- Playwright browser family: `chromium`;
- viewport;
- preconditions;
- ordered browser actions;
- expected observable result.

A query string or hash route can change product behavior and may not be silently dropped from the witness. A different browser family is not the same witness.

Environment and evidence mode are execution metadata, not part of the behavioral fingerprint. This allows the same behavior to be replayed from local to preview to live without pretending those environments are equivalent.

Before and after executions must have different run IDs, distinct trace artifacts, and the same witness fingerprint.

## Observed-result provenance

The semantic observation must come from the verified browser-run receipt, not from a caller rewriting `observedResult` after the trace exists.

A trusted witness-run receipt binds the exact run id, witness fingerprint, target, target URL, runtime identity/ref, evidence mode, observed result, trace, and screenshot metadata. If the supplied run disagrees with that trusted receipt, it cannot satisfy browser proof.

## Evidence modes

Every browser execution records one mode:

- `REAL`
- `INTERCEPTED`
- `MOCKED`
- `FIXTURE`

Fixture/mocked/intercepted evidence may establish local interaction or branching behavior. It may not establish preview or live provider/API/data outcomes.

`PREVIEW_BROWSER_PROVEN` requires real preview dependencies plus a preview runtime identity independently bound to its runtime evidence receipt and origin.

`LIVE_BROWSER_PROVEN` requires all of:

- trusted expected-behavior evidence;
- independently trusted before and after witness-run receipts;
- real live before execution;
- real live after execution;
- same behavioral witness fingerprint;
- same live origin and full browser route;
- failing before observable result;
- expected after observable result;
- distinct before and after trace artifacts bound to their exact SHA-256 in trusted evidence;
- known baseline runtime identity with a trusted runtime receipt bound to that identity and origin;
- known repaired runtime identity with a trusted runtime receipt bound to that identity and origin.

A caller-supplied expected/observed result, artifact ID, hash, authority receipt, or runtime string is not proof by itself.

## Reproduction count

Default to two consistent reproductions when useful.

One strong reproduction is sufficient when the failure is deterministic with high-quality browser/network evidence, repeating it risks an external effect, or a P0 outage makes repetition diagnostically pointless.

Use more runs for suspected race, timing, or flaky behavior.

## Source mapping

After reproduction:

1. identify route and action boundary;
2. correlate browser evidence with router/component/API/backend/config/provider evidence;
3. review relevant recent diffs or deployment movement;
4. form one falsifiable root-cause hypothesis;
5. attack that hypothesis before editing;
6. pivot failure planes when evidence rejects it;
7. delegate one bounded cause to Goalfix.

Mapping disagreement must return evidence. Do not patch on vibes.

## Goalfix handoff

Provide Goalfix with issue ID, severity, exact behavioral witness, expectation evidence, verified before-run evidence, failure plane, root-cause hypothesis, canonical repository/branch/SHA facts, compatible carrier, project-bound authority receipt reference, external-effect boundary, and required same-witness retest.

Expect root cause, smallest reversible patch, files changed, source checks, focused regression test, local/preview result, candidate runtime identity when available, residual risk, and rollback.

## Carrier policy

Do not create or contaminate a PR merely because URLFix found a problem.

Reuse an existing carrier only when all are true:

- same canonical repository;
- same root cause or repair objective;
- carrier is current enough to remain valid;
- added work keeps scope coherent;
- repository/founder authority permits the edit.

Otherwise stop at `BLOCKED_CARRIER_SCOPE`. A separately authorized branch may preserve source work without implying a new PR or merge authority.

## Merge review handoff

URLFix never treats source proof, browser proof, runtime proof, or a repair commit as merge authority.

When a compatible existing PR carries the repair and merge review is requested by the founder/operator or checked-in policy:

1. re-read the current repository, PR number, base ref + exact base SHA, and head ref + exact head SHA;
2. ensure URLFix proof references are bound to that exact head SHA;
3. emit `juss/urlfix-merge-review@v1` using `config/urlfix-merge-review.schema.json`;
4. validate the packet with `scripts/urlfix-merge-review-contract.mjs`;
5. keep handoff intent `REVIEW_ONLY` and `mergeAuthorized: false`;
6. hand the packet to the existing `review-verify-merge` skill;
7. require `review-verify-merge` to independently reacquire current PR/base/head/diff/checks/reviews/mergeability/browser proof and exact-candidate approval before any merge decision;
8. expire the packet on any base/head movement and rebuild it from fresh truth.

If there is no compatible existing PR, report `MERGE_REVIEW_BLOCKED_NO_PR`. Do not create a PR merely to satisfy URLFix.

URLFix may report `READY_FOR_MERGE_REVIEW`; it must not report `MERGE_APPROVED`, `MERGED`, or equivalent from its own evidence. Merge execution and post-merge source verification belong to `review-verify-merge`. Deployment/runtime verification remains separate after merge.

See `skills/urlfix/MERGE_REVIEW.md` for the complete handoff contract.

## Consequential-action boundary

Stop before account creation, payments, subscriptions, publication, deletion, messaging, invitations, role changes, production configuration, credential changes, or other real external effects unless separately authorized.

Use sandbox/test identities or boundary proof where available. Simulated behavior stays non-live evidence.

## Evidence hygiene

Artifacts default outside the product repository and outside public git history.

Never persist passwords, cookies, Authorization headers, API keys, access/refresh tokens, secret form values, raw sensitive request bodies, or unnecessary teen/family/private content.

Do not publish arbitrary screenshots, traces, DOM/body text, or network logs into a public repository or public tag. Redact, omit, or use an approved access-controlled evidence store when capture could expose sensitive or identifying material.

## Verification ladder

1. expectation provenance + trusted failing run receipt;
2. source checks from Goalfix;
3. same-witness local browser proof;
4. same-witness preview browser proof when meaningful, bound to the preview runtime;
5. real live baseline + repaired runtime identity;
6. real live repaired same-witness recheck;
7. before/after comparison and regression scan;
8. when merge review is applicable, exact repo/PR/base/head handoff to `review-verify-merge` without carrying merge approval forward.

The exact defect witness must pass. A generic page-load check is not a substitute. Merge review must bind to the exact candidate head; a branch name alone is not enough.

## Stop conditions

Stop when material P0/P1 issues and selected bounded P2 issues are proven at the highest reachable state or explicitly blocked, and the remainder is P3, duplicate, speculative, or not reproducible.

Also stop when the next move requires missing authority, expectation provenance, credentials, provider repair, incompatible carrier scope, deployment access, merge-review carrier/PR truth, exact-candidate approval, or consequential-action authorization.

## Final receipt

Return:

- tested/final URL and ownership class;
- project slug, canonical repo, branch/SHA, runtime identity when observed;
- critical paths/viewports tested;
- issue ledger with failure plane and proof state;
- expectation evidence ref;
- before/after behavioral fingerprint plus distinct run IDs;
- trusted witness-run refs and tuple-bound artifact/runtime refs;
- Goalfix patch/carrier refs when applicable;
- highest proof state actually observed;
- merge-review status: `MERGE_REVIEW_NOT_REQUESTED`, `READY_FOR_MERGE_REVIEW`, or the exact blocking status from the annex;
- exact PR/base/head identifiers when a merge-review handoff exists;
- blockers, residual risk, and untested consequential flows.

No fake green. No authority inflation. No live claim from mock evidence. No merge claim from URLFix evidence alone.

## Independent public rendering observations

For authorized anonymous public homepage checks, an independent browser provider may return a limited rendering observation even when repository CI cannot authenticate to that provider. Record the requested public origin, actual method, UTC capture time when available, sanitized result code, and final origin/status and exact deployed identity only when independently observed. Missing fields stay UNKNOWN. Historical observations without durable artifact provenance are context only, never trusted witness receipts.

Keep public rendering, provider credential authority, exact deployed identity, authenticated customer journey, checkout readiness, payment/fulfillment and commercial release readiness separate. A provider authentication or challenge failure is not a site outage. An expected title or headline observed by the browser does not establish login, enrollment, privacy, checkout, payment, fulfillment, deployment equivalence or release authority. Do not convert a homepage sweep into LIVE_BROWSER_PROVEN. No production mutation or external effect is permitted by an observation.

When a customer-facing commerce endpoint independently reports unavailable mode or no approved inventory, retain that negative observation even if the homepage renders and CI passes. Route the bounded root cause to Goalfix and keep payment and fulfillment unverified until independently evidenced. Do not enable payments, widen access, submit a transaction or treat a test fixture as a live receipt.

FCR owns the evidence policy; Chief, UltraThink and Juss & Co consumers must preserve each dimension and its freshness rather than derive launch readiness from public rendering. This annex is a source-only candidate; runtime ingestion, cross-repository adoption and exact-head verification remain separate.
