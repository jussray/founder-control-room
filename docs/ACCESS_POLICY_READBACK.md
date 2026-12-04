# Access policy readback

The Control Room Test Ledger runs `node --test test/access-policy-readback.test.mjs` using synthetic data; no Cloudflare credential is provided to PR jobs.

In a trusted operator environment, configure `CF_ACCOUNT_ID` and an account-scoped read-only `CF_ACCESS_READ_TOKEN` in the secret store, then run `node scripts/access-policy-readback.mjs`. Do not publish live receipts or identifiers in public logs or artifacts. Exit 0 means no listed conditions were found; exit 1 requires review; exit 2 means the observation was blocked. No exit code authorizes closing a finding or changing access.

Review Everyone selectors against effective Require/Exclude rules, public-route intent, backend authentication, webhook signature and replay protection, and actual runtime tests. A provider inventory is not runtime authorization proof. Retain dated observations in restricted evidence storage; re-observe after deployment and compare the current source and configuration. Never embed service credentials in client applications. No automatic changes or deletion.

Rollback: revert the adapter, tests, documentation and single CI step together. Existing production policies and incident state remain untouched.
