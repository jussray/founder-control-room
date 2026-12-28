# FCR retrospective provenance observation — source-only R2

This standalone diagnostic is **read-only evidence preparation**, not a change to release or migration authorization. It is intentionally not imported by `verify-main-release-provenance.mjs`, `verify-production-migration-ledger.mjs`, the historical ratification extension, or a deployment workflow.

## Historical evidence

Native [run 52042484579](https://github.com/jussray/founder-control-room/actions/runs/52042484579) and [artifact 17948682341](https://github.com/jussray/founder-control-room/actions/runs/52042484579/artifacts/17948682341) reported nine unresolved first-parent successor identities. The original CI and trusted push provenance lists are empty. Their original missing-evidence classification remains `historical_ci_missing`. The previously ratified baseline 772e674f41371bc803fc17c42a2cbe6e25128fb3 is unchanged.

Supply actual native ZIP bytes to the read-only CLI; do not construct a substitute archive. Choose an existing owner-only directory (0700) outside the Git checkout and a new output filename for each invocation. Never commit the input archive or the receipt:

```sh
set -o pipefail
PRIVATE_DIR="$HOME/.juss-private"
gh api repos/jussray/founder-control-room/actions/artifacts/17948682341/zip \
  | node scripts/retrospective-main-recovery-observation.mjs --stdin --output "$PRIVATE_DIR/retrospective-observation.json"
```

The CLI emits only a fixed status code to stdout/stderr. Structured observations are written privately (0600) to the exclusive, bounded output descriptor. Existing or nonprivate output destinations block the diagnostic; an incomplete output is not evidence and is preserved for review. A blocked observation exits nonzero even if its private receipt was written. The script recomputes SHA-256 on the provided bytes, compares the known native artifact digest, decodes only three size-bounded JSON entries in memory using Python 3, and validates the exact nine ordered artifact commit/tree/parent/path identities. No bytes, digest mismatch, malformed content, or unavailable decoder is a blocked observation, not a pass. The parent tree pins came from separately observed native GitHub commit metadata; the artifact does not independently prove them. Provider freshness, reviewed ancestry, current-head CI, separate authorization, and live runtime remain unverified by this diagnostic.

## Separate recovery decision

The current legitimate policy accepts a reviewed PR merge or an original trusted owner-push provenance workflow run bound to that exact main SHA. A new manual workflow dispatch cannot be substituted for the missing original push receipt. The existing reviewed, exact single-commit historical exception is a narrow precedent; it is not generalized by this diagnostic.

If the founder later chooses to propose a **gate-admitting** historical recovery exception, the required decision is materially different from an observation-only request. It must explicitly acknowledge that allowing those exact identities into the successor chain changes a load-bearing production preflight and may permit a later migration/deploy pipeline to move forward. It requires independent human code/security review of the four Bip adapter and five operator-relay authority changes, exact immutable identity readback, a separately approved narrow reviewed PR, fresh exact-head CI, and separate founder release approval before any production action. Never rewrite missing historical CI as passed, admit extra commits, synthesize author/reviewer approval, reset the whole baseline, or bypass the existing gate. The present diagnostic grants no such approval.

More recent reviewed work must continue through existing protected lanes. The currently missing records remain a release blocker. No Cloudflare or Supabase action is authorized here.
