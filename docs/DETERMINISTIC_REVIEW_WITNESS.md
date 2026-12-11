# Deterministic Review Witness V1

Status: **CORE + TRUSTED-MAIN INVOCATION SURFACES PRESENT IN SOURCE / CURRENT LIVE WITNESS NOT PROVEN / NOT MERGE AUTHORITY** (reconciled 2026-10-29)

Milestones A and B are integrated on `main`: the deterministic producer, narrow GitHub-App witness provider, publication/readback logic, and founder-final consumer exist in the trusted source tree. The trusted-main invocation surfaces also exist in source: the issue #418 `/review-witness` command in `.github/workflows/deterministic-review-core-advisory.yml`, and the protected `POST /review/deterministic-witness/:pullRequestNumber` in `src/http/server.ts`. **Their presence in current source does not prove current production deployment, provider credential validity, or successful trusted-App witness publication for any current PR head.**

## Authority chain

```text
provider-backed PR truth
-> deterministic producer
-> proposal-only independent-review receipt
-> narrow repository-provider witness capability
-> repository-scoped server-owned GitHub App
-> exact-head GitHub Check Run
-> provider readback with exact App issuer + full receipt fingerprint
-> independent-review gate
-> authenticated founder-final authority
-> final mutable readback
-> merge
```

The witness path does not accept a caller-supplied receipt, reviewer identity, verdict, check name, conclusion, publisher object, or trusted App identity. An optional founder-bound expected head SHA is an equality constraint on the provider-derived receipt, not a caller-selected publication target; a mismatch must fail before any witness write. It calls the deterministic producer internally, requires a clear/publishable result, re-reads PR identity before publication, publishes only the derived `Independent Review / <reviewer> / <hash-prefix>` signal, then re-reads provider evidence and PR identity after publication.

The repository-provider write is deliberately narrow. `publishDeterministicReviewWitness(...)` is not a generic Check Run API. The GitHub implementation is restricted to `jussray/founder-control-room`, requires a full commit SHA, full SHA-256 review hash, exact name/hash binding, bounded non-empty summary, success-only Check Run shape, and records the full review hash as the provider `external_id`.

The full review hash is load-bearing on readback, not audit decoration. `DeterministicReviewGitHubProvider.listVerificationSignals(...)` preserves Check Run `external_id` as `VerificationSignal.evidenceFingerprint`. Both witness publication orchestration and the canonical founder-final independent-review gate require that full fingerprint to equal the exact receipt `reviewHash`, in addition to exact head, receipt-derived signal name, passed status, and trusted numeric GitHub App issuer. A missing fingerprint or a different 64-hex fingerprint that merely shares the displayed hash prefix fails closed.

Provider construction exposes witness publication only when runtime `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` produce a repository-scoped GitHub App installation token. The local/development `GITHUB_TOKEN` fallback retains ordinary repository capability but cannot mint deterministic review evidence.

### GitHub Actions credential-name boundary

The GitHub Actions `production` environment stores the trusted App credentials under the legal secret names `APP_ID` and `APP_PRIVATE_KEY`. The trusted witness and governance jobs map those secrets into runtime `GITHUB_APP_ID` and `GITHUB_PRIVATE_KEY` before invoking provider code. The mapping is intentional: the provider contract keeps its stable runtime names while the Actions secret plane avoids the reserved `GITHUB_` secret-name prefix.

`APP_ID` must be the numeric App ID and `APP_PRIVATE_KEY` must be the matching private-key PEM for the same repository-scoped Founder Control Room GitHub App. The GitHub App Client ID is not consumed by this installation-token path. Secret presence is configuration evidence only; successful installation-token use, exact-head publication, App-issuer readback, and full receipt-fingerprint readback are required before the witness is considered provider-backed.

Witness publication is retry-safe by **reconcile-before-create**. After rederiving the exact receipt and revalidating PR identity, the publisher reads exact-head verification signals before any provider write. If the trusted App already emitted the exact passed signal with the same full receipt fingerprint, that signal is re-used and no new Check Run is created. If the reconciliation read fails, no provider mutation occurs. This allows a retry after a previous post-write/readback interruption to converge on the already-created witness instead of blindly duplicating it.

## Trusted ignition

Trusted ignition must execute from code that is already integrated and running as exact current FCR `main`. Candidate-controlled PR workflows, candidate preview deployments, stale production releases, and PAT-only environments are not trusted witness issuers.

The implemented founder-runtime source includes `POST /review/deterministic-witness/:pullRequestNumber` inside the protected FCR server trust root. Its live availability requires separately verified deployment identity and provider readiness. It is intentionally narrow:

1. the browser mutation must first pass the existing same-origin membrane;
2. repository-wide rate limiting applies before the route;
3. the route requires authenticated founder plus `fcr-privileged-execution-master`;
4. the caller supplies only a positive pull-request number;
5. repository and provider identity are fixed in server-owned source;
6. the running release must expose a full `GIT_SHA` and provider-resolved GitHub `main` must equal that exact SHA before publication;
7. the existing producer/publisher derives PR/base/head/diff/verdict/hash/check/App identity, reconciles an already-existing exact trusted witness before any create, and otherwise performs exact-head witness publication/readback;
8. GitHub `main` is re-read after publication or reconciliation and must still equal the running `GIT_SHA`;
9. the authenticated response returns the complete deterministic `IndependentReviewReceipt` needed by the canonical Founder Final consumer, plus bounded provider signal metadata; and
10. the response and receipt remain proposal-only with `mergeAuthorized: false` and `executionAuthorized: false`.

Returning the complete receipt is a handoff, not an authority upgrade. Founder Final must still validate the receipt contents, exact policy/diff/base/head/author binding, the trusted App witness and full fingerprint, current provider state, and the founder's exact-candidate approval. A receipt or route response alone cannot authorize merge.

The exact-current-main check is load-bearing. It prevents a pull-request preview from using its candidate SHA to bootstrap its own trust-root change, and prevents an older deployed FCR release from minting current witness evidence with stale reviewer logic.

A default-branch workflow could provide another trusted ignition surface only if it preserves the same invariants: exact current-main checkout, server-owned App credentials, PR-number-only selection, provider-derived identity, before/after mutable-main revalidation, retry-safe witness reconciliation, complete receipt retention, and no merge authority.

A successful advisory test workflow or successful route source test proves source execution only. It does not itself emit the constitutional independent-review witness, satisfy founder-final authority, authorize merge, or prove that the exact merged release and GitHub App credentials are live in production.

## Historical bootstrap boundary and current provider proof

The original candidate that first installed trusted ignition changed the deterministic-review trust root, so normal deterministic review was expected to report trust-root self-modification and withhold its own constitutional witness. That was a fail-closed bootstrap requirement, **not proof that current `main` still lacks the code**.

Its integration therefore requires the separately explicit, exact-candidate, durable founder manual-merge override class defined by issue #418 after fresh exact-head machine proof and applicable provider/readback evidence are captured. Ordinary `approved`, `cont`, mergeability, machine green, model review, or bypass capability do not invoke that exception.

For every currently trusted release, the exact merged release must be deployed and `/version` must re-observe that release identity before the founder-runtime trigger may be treated as live witness-production authority. Later non-trust-root candidates use the normal deterministic receipt + trusted witness + founder-final path. A historical credential-preflight failure must be classified as an **execution receipt**, not an unconditional recommendation to replace a GitHub App private key; use the existing read-only diagnostic and current provider evidence first.
