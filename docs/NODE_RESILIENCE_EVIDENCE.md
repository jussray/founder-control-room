# Node resilience evidence

This test exercises actual FCR retry-decision code with isolated loopback HTTP child processes. A primary exit is observed; a read is retried against a backup only after the policy permits it; both fixtures are stopped and a replacement is started. Unknown write outcomes must block replay, including idempotent writes. No external provider, real transaction, shared database, or live deployment is touched.

Run: `node --experimental-strip-types --test scripts/node-resilience-policy.node-test.mjs` (Node 24 in CI). The exact-head workflow retains the checkout identity and TAP log. A passing receipt is limited to the fixture and retry policy, not application-level routing, durable state, leader election, partition tolerance, regional resilience, or production availability. It authorizes neither merges nor deployments. Existing Repo Reality and release gates remain unchanged. The repository license is unchanged.

Repo Reality also runs the fixture on the same exact checkout, retains its TAP log, and records a bounded `checks.node_resilience` observation. Missing, skipped, cancelled or mismatched-head evidence is UNKNOWN; an observed failure is FAILED. Neither is sufficient for the receipt workflow to pass. Application tests and production remain separate evidence scopes.
