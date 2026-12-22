# Optional operator relay active-version binding observation

This source-only diagnostic is separate from Gate 0 and global required-secret
semantics. It does not change production deploy, CI, required secrets, the
existing Gemini-oriented relay binding check, provider configuration, or
runtime authority.

From the exact source checkout, when a read-only Cloudflare credential is
already authorized, use the existing server-held diagnostic environment:
`CF_ACCOUNT_ID`, `CF_WORKER_NAME` (defaults to founder-control-room),
`CF_API_TOKEN` and the full exact `EXPECTED_HEAD_SHA`. Do not paste credentials
into a command or commit them. Then run:

```sh
mkdir -p artifacts
node scripts/inspect-operator-relay-active-version-bindings.mjs --receipt-file=artifacts/operator-relay-active-version-bindings.json
node --test scripts/inspect-operator-relay-active-version-bindings.test.mjs
```

The first command makes only read-only deployment/version metadata GETs. It
selects the newest single-version 100%-traffic deployment with the existing
version-tag selector, verifies the exact version identity and re-reads the
active deployment before returning an observation. Only the intended Claude
and Muse credential/model names and the shared OAuth operator map are compared.
No binding values, unrelated names, credentials, raw provider errors, or user
data are returned in the receipt. The CLI accepts only the explicit bounded artifact
path above, rejects symlink directories and existing files, and logs fixed event
codes only. The sanitized receipt is written to a new private file; inspect it
locally. An empty or failed artifact is never a completed observation. No model call is made.

`OBSERVED` means the metadata witness completed; it does not mean every binding
is present or valid. A verified name may represent only configuration;
`allNamesPresent` is never provider readiness or live proof. The separate
`exactSourceTagMatched` boolean reports the deployment tag comparison and does
not establish runtime correctness. A missing name on successfully observed
binding metadata is false; metadata absence, split traffic, changed deployment,
read denial, invalid version identity or malformed responses are BLOCKED with
null observations, not negative claims about an unobserved binding.

Claude and Muse activation still require legitimate credentials, configured
OAuth scope, allowed cost, exact deployed head, a successful hash-bound
provider witness and founder-visible Playwright readback. This optional
diagnostic grants no authority. It is intentionally not attached to any
required workflow; a separate review is needed before enabling automation.
