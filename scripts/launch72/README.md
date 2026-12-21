# Launch72 FCR production preflight
The temporary preflight checks the current main SHA and required-check App identities from GitHub immediately after the native exact-head and approval-reference guard. The full deployment and Worker-only reconcile each run it once, in the existing production environment, before provider mutations. The full deployment's Pages job inherits its caller's gate; it does not re-run the same check.

It runs only when the existing production environment sets `LAUNCH72_PREFLIGHT_ENABLED=true`. Give the protected `LAUNCH72_POLICY_READ_TOKEN` the narrow ability to read commits, checks, rulesets and classic branch protection. Do not use a deployment token or provide it to PR workflows. If enabled, missing or unreadable evidence, wrong-check identity, duplicate checks, moving refs or policy, and expiry all stop the native route. The preflight expires at 00:00 ET on December 9, 2026. It does not auto-bypass itself at expiry.

GitHub keeps the read-only verdict in the workflow summary. A successful preflight permits the still-governed workflow to continue to its existing authorization, provider, runtime and rollback checks; it is never an approval, deployment, or runtime receipt. Inventory classifications are historical. Required contexts in enforcement come from GitHub, not the proposed inventory mappings. Do not claim all repositories are protected by this FCR integration.

Regression: `cd scripts/launch72 && python3 -m unittest -v`.

Keep the switch off until a read-only run on a live exact FCR main commit succeeds. As checked December 5, 2026, current main rules include PR-close and release-workflow contexts that cannot be presumed present before a production deployment. Reconcile those rules through a separately reviewed policy change; do not drop or synthesize their evidence in this gate.
