# Operations integration acceptance

This candidate adds a founder-only, on-demand operations read at GET /dashboard/operations and a Home panel. It does not declare production readiness.

## Configuration

Configure dedicated read-only, least-privilege server-side credentials in the approved deployment environment, not Git, client assets, receipts or chat. No values are supplied by this change.

- Linear: FCR_OPERATIONS_LINEAR_KEY, FCR_OPERATIONS_LINEAR_USER_ID, FCR_OPERATIONS_LINEAR_PROJECT_ID. Limit credentials to the intended workspace/project. The first 50 open assigned issues are reported; a truncated window is partial.
- Vercel: FCR_OPERATIONS_VERCEL_TOKEN, FCR_OPERATIONS_VERCEL_PROJECT_ID, FCR_OPERATIONS_VERCEL_TEAM_ID. Latest 13 for the selected project, not proof of Cloudflare production status.
- Cloudflare: FCR_OPERATIONS_CLOUDFLARE_TOKEN, FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID, FCR_OPERATIONS_CLOUDFLARE_WORKERS. Dedicated account read token and comma-separated Worker allowlist. Only allowlisted names are returned. Inventory is not runtime error evidence.
- GitHub: FCR_OPERATIONS_GITHUB_READ_TOKEN, a dedicated read-only repository-scoped token (PRs and Actions read). Latest main run window is not release proof.
- Granola: FCR_OPERATIONS_GRANOLA_ENABLED=true plus the existing GRANOLA_READ_ENABLED, GRANOLA_API_KEY and GRANOLA_ALLOWED_FOLDER_ID. Counts only from the approved folder's first page; no note content or calendar claims.
- Runtime metrics: FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN with account analytics read permission; reuses the explicit Worker allowlist, first ten per read. Missing metrics are partial or unavailable. Production invocation metrics are not exhaustive error logs.
- Stripe: FCR_OPERATIONS_STRIPE_WITNESS_ENABLED=true enables the existing service-role sanitized sync-witness RPC. No direct payment or financial data access; no revenue/payout/settlement proof.
- GA4: FCR_OPERATIONS_GA4_OAUTH_JSON (dedicated server-side refresh credentials with analytics.readonly) and FCR_OPERATIONS_GA4_PROPERTY_ID. Aggregate active users and sessions only; Facebook and YouTube use separate provider readers. Broader Facebook growth metrics remain outstanding.
- YouTube: FCR_OPERATIONS_YOUTUBE_OAUTH_JSON (dedicated yt-analytics.readonly authorization) and FCR_OPERATIONS_YOUTUBE_CHANNEL_ID (exact approved channel). Daily metrics for the seven completed Pacific days; missing days are partial and totals are null. No monetary or individual viewer data. See https://developers.google.com/youtube/analytics/reference/reports/query and https://developers.google.com/youtube/analytics/channel_reports .
- Facebook: FCR_OPERATIONS_FACEBOOK_PAGE_TOKEN (authorized Page access token with approved insight-read permissions), FCR_OPERATIONS_FACEBOOK_PAGE_ID (exact numeric Page identity), and FCR_OPERATIONS_FACEBOOK_GRAPH_VERSION (approved supported version). Reads daily page_media_view from the scoped Page Insights endpoint and preserves returned end timestamps. Never follows pagination URLs or exposes token data; no period total, reach, or follower growth is inferred. Meta may require App Review, ANALYZE access and Page eligibility. See https://developers.facebook.com/docs/graph-api/reference/insights and https://developers.facebook.com/docs/insights/overview .
- Calendar: FCR_OPERATIONS_CALENDAR_OAUTH_JSON (dedicated calendar.freebusy scope) and FCR_OPERATIONS_CALENDAR_ID. Only aggregate free/busy interval count, no event details; not a meeting count.
- No provider mutations, automatic refresh, or public data endpoint.

Provider API references: https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/ ; https://developers.google.com/analytics/devguides/reporting/data/v1/rest/v1beta/properties/runReport ; https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query . These define source contracts, not live verification.

## Required completion gate

A passing test or CI status is necessary, not sufficient. For each requested integration retain independently observed evidence of the exact deployed revision, authorized provider identity and scope, successful fresh provider response, application API readback, and authenticated browser rendering from that response. Validate failure/disconnection and no-data behavior without leaking credentials; verify release identity, required checks and approvals, and rollback. Do not label an unconfigured, partial, unavailable or stale provider fully integrated. A local fixture, report, preview, branch commit, or successful test run does not establish production integration. Never bypass existing release or approval controls.

Rollback: revert this candidate's changes through the normal approved review and release process. Do not delete provider data or change credentials as part of a source rollback.

## Standing execution rule

Run independent, authorized outstanding integration work in parallel where possible; serialize changes to the same file/ref and use exact-head leases. Parallel work never substitutes for complete source-to-provider-to-authenticated-UI-to-production evidence. A blocked lane does not excuse false completion or prevent unrelated authorized remediation. Preserve existing release controls.

## Candidate verification

The candidate-only push workflow runs the repository typecheck, lint, full test command, focused operations/authorization tests and the existing founder Home browser proof on the exact branch commit with read-only repository permissions. It does not replace required PR/merge queue checks, use production secrets, publish, or deploy. The operations API distinguishes bounded provider-read completeness from full integration and explicitly lists unimplemented coverage. Current known gaps: complete runtime logs, Stripe revenue/payout/settlement, Facebook growth, incomplete YouTube observations when applicable, and calendar meeting counts.

The earlier alias Worker preview build failed because Wrangler could not resolve the required Worker name. This is a separate preview-target configuration defect; production settings and routes are not changed by this candidate.

## Additional bounded provider coverage

- Error telemetry: FCR_OPERATIONS_CF_LOGS_TOKEN and FCR_OPERATIONS_CF_LOGS_DATASET (an explicitly approved dataset with verified metadata keys). Uses the existing account and Worker allowlist, at most ten Workers per dry aggregate query. No raw log content or persisted provider query. Samples, missing groups, and incomplete retention cannot prove exhaustive runtime logs. See https://developers.cloudflare.com/api/resources/workers/subresources/observability/subresources/telemetry/methods/query/ .
- Work meetings: FCR_OPERATIONS_MEETINGS_ENABLED=true, FCR_OPERATIONS_MEETINGS_OAUTH_JSON (calendar.events.readonly), and FCR_OPERATIONS_MEETINGS_CALENDAR_ID (a dedicated explicitly approved work-meeting calendar, not the primary alias). Counts scheduled non-cancelled instances overlapping the next seven days, first 250 records only; a next-page token makes the total unknown. Requests only event IDs/status and returns aggregate counts; no private event content. See https://developers.google.com/workspace/calendar/api/v3/reference/events/list .

## Deployment binding contract

The Worker optional secret registry, blank environment template and secret-name documentation declare the operations binding names. The contract regression checks that names do not become boot-required. These are declarations only: provider-held binding presence, scope, successful response and authenticated browser rendering still require live verification. Do not install credential values through source changes.
