# Founder Control Room — MCP and GitHub Models

This repository uses a narrow AI-tooling stack. Connections provide evidence and experimentation; they do not bypass founder approval gates.

## MCP servers

- **GitHub:** repositories, issues, pull requests, Actions, code security, and secret protection only. Lockdown mode is enabled.
- **Bright Data:** VS Code/Codespaces only, prompted at runtime for `API_TOKEN`, and restricted to `GROUPS=code` for current npm and PyPI package metadata. It is not an evidence source for approval, repository state, or production truth.
- **Microsoft Learn:** current official Microsoft technical documentation and code samples; no authentication required.
- **Supabase:** scoped to the Founder Control Room project `oojzfmmywbvficgybaxd`, read-only, database and documentation features only.
- **Cloudflare Docs, Builds, and Observability:** documentation and release evidence for the Control Room Worker.
- **Playwright:** pinned, isolated Chromium for public status and browser verification.

The Control Room MCP connection must never point at Se'kret Bip's Supabase project. The repository's own data boundary remains separate.

The committed root `.mcp.json` remains credential-free. MCP hosts other than VS Code/Codespaces must configure Bright Data locally and keep the API token outside the repository. Bright Data Pro Mode and broad browser or web-data groups are intentionally disabled.

The current-main Context7, Figma, general Cloudflare, and Cloudflare Bindings connections remain present. Their availability is not permission to mutate any resource; existing repository and provider authorization still applies.

## GitHub Models

GitHub Models is not an MCP server. It is used for synthetic reasoning and proof-gate evaluation.

- The manual workflow uses the automatic `GITHUB_TOKEN` with only `contents: read` and `models: read`. Its fixed synthetic request has a 30-second transport timeout. Failure logs use fixed categories and omit model response content; a pass is connectivity evidence only, not provider or release authority.
- Local or Codespaces use may set `GITHUB_MODELS_TOKEN` to a fine-grained PAT with only `models:read`.
- Never commit a token or copy a service-role key into a Models prompt.

Allowed inputs are invented portfolio states, sanitized public manifests, and synthetic proof records. Do not send repository credentials, service-role keys, webhook payloads, private project events, customer/user data, or unsanitized evidence from managed products.

A model response may recommend or evaluate an action. It may not create approval, carry approval forward, merge, deploy, roll back, rotate credentials, or mutate production state.
