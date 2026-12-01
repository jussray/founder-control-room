# Operations integration acceptance

This candidate adds a founder-only, on-demand operations read at GET /dashboard/operations and a Home panel. It does not declare production readiness.

## Configuration

Configure dedicated read-only, least-privilege server-side credentials in the approved deployment environment, not Git, client assets, receipts or chat. No values are supplied by this change.

- Linear: FCR_OPERATIONS_LINEAR_KEY, FCR_OPERATIONS_LINEAR_USER_ID, FCR_OPERATIONS_LINEAR_PROJECT_ID. Limit credentials to the intended workspace/project. The first 50 open assigned issues are reported; a truncated window is partial.
- Vercel: FCR_OPERATIONS_VERCEL_TOKEN, FCR_OPERATIONS_VERCEL_PROJECT_ID, FCR_OPERATIONS_VERCEL_TEAM_ID. Latest 13 for the selected project, not proof of Cloudflare production status.
- Cloudflare: FCR_OPERATIONS_CLOUDFLARE_TOKEN, FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID, FCR_OPERATIONS_CLOUDFLARE_WORKERS. Dedicated account read token and comma-separated Worker allowlist. Only allowlisted names are returned. Inventory is not runtime error evidence.
- GitHub: FCR_OPERATIONS_GITHUB_READ_TOKEN, a dedicated read-only repository-scoped token (PRs and Actions read). Latest main run window is not release proof.
- Granola: FCR_OPERATIONS_GRANOLA_ENABLED=true plus the existing GRANOLA_READ_ENABLED, GRANOLA_API_KEY and GRANOLA_ALLOWED_FOLDER_ID. Counts only from the approved folder's first page; no note content or calendar claims.
- Runtime errors, Stripe, growth and calendar remain not configured by this candidate. No provider mutations, automatic refresh, or public data endpoint.

## Required completion gate

A passing test or CI status is necessary, not sufficient. For each requested integration retain independently observed evidence of the exact deployed revision, authorized provider identity and scope, successful fresh provider response, application API readback, and authenticated browser rendering from that response. Validate failure/disconnection and no-data behavior without leaking credentials; verify release identity, required checks and approvals, and rollback. Do not label an unconfigured, partial, unavailable or stale provider fully integrated. A local fixture, report, preview, branch commit, or successful test run does not establish production integration. Never bypass existing release or approval controls.

Rollback: revert this candidate's changes through the normal approved review and release process. Do not delete provider data or change credentials as part of a source rollback.

## Standing execution rule

Run independent, authorized outstanding integration work in parallel where possible; serialize changes to the same file/ref and use exact-head leases. Parallel work never substitutes for complete source-to-provider-to-authenticated-UI-to-production evidence. A blocked lane does not excuse false completion or prevent unrelated authorized remediation. Preserve existing release controls.
