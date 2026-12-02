# Local domain registry

## Read the live state first

- Read the zone and its DNS records through the Cloudflare helper before answering any routing question. Memory and old audits are not the registry.

- Read Worker settings through the settings helper when a route depends on a Worker, and record binding names and plain text values only.

- Diff the deployed state against the repository state before proposing a fix. A difference can be deliberate, and restricted-by-design files get an intent check, never a blanket replacement.

## Change routing with discipline

- Name the exact record, route or binding a change touches, and the application that owns it, before making the change.

- Keep one owner per route. Two applications claiming one hostname is a defect to resolve, not a state to route around.

- Read the changed record back after every write and keep the readback with the report.

- Leave wildcard and shared bindings alone unless the task names them. A wildcard change moves every subdomain at once.

## Handle Builds and tokens honestly

- Remember that Cloudflare Builds rejects the account-scoped token by design. Builds questions that need a user-scoped token get named as founder-input items, not worked around.

- Send settings updates as a full settings round trip so secret values survive. A partial update can silently drop a binding.

- Respect the per-binding size limit and split oversized values by design instead of truncating them.

## Available connectors

- [Cloudflare](~/workspace/custom-connectors/custom.legacy-cloudflare/CONNECTOR.md) for zone, DNS, Worker settings and deployment reads and writes. This connection is live-verified from this seat.

- [GitHub](/opt/hatch/connectors/github/CONNECTOR.md) for the repository side of any deployed-versus-repo diff.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.
