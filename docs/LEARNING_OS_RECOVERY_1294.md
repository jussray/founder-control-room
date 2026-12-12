# Learning OS recovery candidate — issue #1294

Historical source: d3dd73f99b831dc5d79f58b81dcaa9756fa4ea41. Current base: 5a047563568c4a0fa773f680b704e4cafe590ca2.

This draft restores only the non-authorizing pure study reducer for review. Replayed application receipts are rejected on read and advance, and independent phase verifiers receive the last revision boundary and consumed receipts. The standalone unknown-field regression now expects the actual fail-closed diagnostic. No controller, database migration, RPC, route, approval broker, production binding or deployment is restored. The remaining database and controller obligations in #1294 are not repaired by this candidate. Do not enable runtime integration until those are reproduced and verified.

## Isolated database guard recovery

The SQL candidate lives outside the migration directory and is not connected to hosted Supabase. It adds insert-time lifecycle, application chronology, review scope/time, and metric-direction guards; a replacement RPC requires the caller's exact target mission. The old RPC grant is revoked only inside the staged SQL. The disposable PostgreSQL workflow tests the new predicates and role grants against a schema subset, not the historical v1-v6 chain or actual provider state. A future controller must call the new RPC with p_expected_target_mission_id and prove the exact returned lesson/state. Full migration replay, historical authorization guard composition, broker retirement support and live verification remain mandatory; no activation or merge authority is inferred.

## Controller binding recovery

The isolated PostgreSQL proof on predecessor 462589881628b8173fb2caeb2475ee677a147435 passed job 145880397122. The detached applicationBinding adapter now binds the requested target mission, execution and outcome to the replacement RPC and rejects unrelated approval inputs and mismatched receipts. The four local Node fixture tests passed; hosted successor checks remain required. No controller route, live database or retirement approval broker is activated. Full historical migration replay and server-owned transport integration remain open.

## Post-merge regression continuity

Recovery PR #1296 is merged. The isolated proof now runs for changes to the reducer, outcome-observation dependency, controller adapter, SQL candidate, fixtures or workflow on PRs and main pushes. The standalone historical reducer suite runs before the controller fixture and disposable PostgreSQL proof. Exact checkout is checked before all proof execution. These results remain local/synthetic source evidence and do not certify the historical migration chain, production permissions, a live controller or retirement broker. Do not close issue #1294 on merge alone.
