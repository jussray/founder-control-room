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

## Executable enforcement

- Read path: the legacy Cloudflare helper `python3 ~/workspace/custom-connectors/custom.legacy-cloudflare/bin/cf_api.py GET <path>` (credential attached by the helper; never printed). Zone: `GET /zones?name=jussco.company`. DNS: `GET /zones/<zone-id>/dns_records?per_page=100`. Worker settings: `cf_worker_settings.py` in the same bin/.
- Last run (2026-12-02): live readback executed — zone jussco.company id d6504270f29e5f650d0eb47413201e6a, status active; DNS total 116 records (page 1: 100 — A 1, AAAA 36, CNAME 22, MX 16, TXT 25). Summary: ~/workspace/ecosystem-build-20261202/skills-runtime/cf-readback-summary.json (raw responses cf-zone-raw.json / cf-dns-raw.json beside it).
- Builds reads remain the named exception: the account-scoped token is rejected by the Builds API by design; those questions stay founder-input items (user-scoped token), per this skill's own rule.
