# Access policy readback

The Control Room Test Ledger runs `node --test test/access-policy-readback.test.mjs` using synthetic data; no Cloudflare credential is provided to PR jobs.

Use the main-only **Cloudflare Access policy readback** diagnostic in the protected production environment. It runs against the exact default-branch SHA with the account ID variable and dedicated `FCR_CLOUDFLARE_ACCESS_READ_TOKEN`, and confirms main is unchanged before reporting. The transient receipt is removed; the workflow reports only a fixed status. Exit 0 means no listed conditions were found; exit 1 requires review; exit 2 means the observation was blocked. No exit code authorizes closing a finding or changing access.

Review Everyone selectors against effective Require/Exclude rules, public-route intent, backend authentication, webhook signature and replay protection, and actual runtime tests. A provider inventory is not runtime authorization proof. Retain dated observations in restricted evidence storage; re-observe after deployment and compare the current source and configuration. Never embed service credentials in client applications. No automatic changes or deletion.

Rollback: revert the adapter, tests, documentation, diagnostic workflow and single CI step together. Existing production policies and incident state remain untouched.
