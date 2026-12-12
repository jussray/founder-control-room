# Founder Control Room: MCP and retired GitHub Models boundary

## Active checked-in MCP configuration

The current ten-server MCP set, tool policy, Playwright invocation, and repository-scoped read-only Supabase connection remain unchanged. Run `node scripts/verify-mcp-config.mjs` against the exact candidate before treating the checked-in configuration as valid. A passing repository check does not verify provider connection or runtime operation.

## Optional research connectors (not configured)

Microsoft Learn documentation and Bright Data package metadata were part of the original PR proposal. Neither connector is enabled by this change. A future integration must be reviewed separately, update the exact server/routing contract deliberately, and verify least-privilege scope. Any Bright Data credential belongs in an approved provider-held or local runtime reference, never in committed source. Do not use research results as evidence of repository state, approval, deployment, or production truth.

## GitHub Models retirement (provider blocked)

GitHub Models and its inference API were retired on July 30, 2026 ([official lifecycle notice](https://docs.github.com/en/github-models)). The existing manual workflow path is retained to report `GITHUB_MODELS_RETIRED` and fail closed without credentials, network calls, or model inference. The proof-review prompt is retained as a historical synthetic fixture, not an active provider configuration or release gate.

A supported replacement requires a separate reviewed provider selection, least-privilege credential binding, synthetic-only inputs and independent runtime verification. No model output can authorize merge, deployment, rollback or credential changes. The retirement contract tests are local source evidence, not live model proof.
