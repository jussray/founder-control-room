# Portfolio Control Room authority and migration history

Founder Control Room indexes sanitized evidence across the portfolio. Each repository owns its
implementation, verification, deployment and rollback evidence. The hub does not inherit access to
product data, deployment credentials or another repository's write authority.

## Current repository contract

- The root [Control Room manifest](../control-room.manifest.json) is the current FCR source
  contract. It discovers repository-native verification from package scripts and keeps production
  mutations behind a separate founder gate. Do not replace it with the July 2026 snapshot.
- The [discovery registry](../discovery/portfolio-registry.json) is a source inventory, not proof
  that every service is live or that its current deployment matches main. The
  [MCP registry guide](FOUNDER_PORTFOLIO_MCP_REGISTRY.md) describes the separate read-only
  transport boundary.
- Keep repository-native checks, independent review and runtime receipts separate. A missing
  receipt is unresolved. A merge or source check alone does not prove a production deployment.

## Database authority carried forward from PR #10

Current main already contains the following migration versions. The proposal and current files
have identical executable SQL; only comments differ. Keep the current files and do not replay or
renumber the migrations as part of reconciling this proposal.

| Version | Intended boundary |
| --- | --- |
| [20260713034026](../supabase/migrations/20260713034026_harden_founder_helper_server_only.sql) | Keep the privileged founder helper behind the trusted backend. |
| [20260713034038](../supabase/migrations/20260713034038_scope_control_room_policy_roles.sql) | Keep retained policies scoped to explicit roles. |
| [20260713034048](../supabase/migrations/20260713034048_remove_control_room_client_table_grants.sql) | Keep operational table grants out of browser roles. |

[The existing migration-ledger contract](../src/lib/__tests__/productionMigrationLedger.contract.test.ts)
checks these versions in source. This reconciliation does not run a database probe, change grants,
or provide a current catalog or deployment receipt. Any real policy repair should use a separately
reviewed forward migration, not restore browser grants as a generic rollback.
