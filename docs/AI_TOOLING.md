# Founder Control Room: MCP and synthetic GitHub Models checks

## Active checked-in MCP configuration

The current ten-server MCP set, tool policy, Playwright invocation, and repository-scoped read-only Supabase connection remain unchanged. Run `node scripts/verify-mcp-config.mjs` against the exact candidate before treating the checked-in configuration as valid. A passing repository check does not verify provider connection or runtime operation.

## Optional research connectors (not configured)

Microsoft Learn documentation and Bright Data package metadata were part of the original PR proposal. Neither connector is enabled by this change. A future integration must be reviewed separately, update the exact server/routing contract deliberately, and verify least-privilege scope. Any Bright Data credential belongs in an approved provider-held or local runtime reference, never in committed source. Do not use research results as evidence of repository state, approval, deployment, or production truth.

## Manual GitHub Models smoke check

The manual workflow sends a fixed synthetic connectivity request using the Actions token with contents and models read permissions. It bounds the transport and reports fixed failure categories without relaying response content. The adjacent proof-review prompt is a synthetic fixture, not a release gate. No real project evidence, private data, credentials, or provider payloads may be passed in. A model response does not create or carry authorization and cannot merge, deploy, rotate credentials, or change production state.

Local stub tests establish failure handling, not provider availability. Do not dispatch this workflow without the appropriate separate approval.
