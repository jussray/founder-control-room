# Alexandria — Public developer documentation discovery

Status: catalogue contract observed; application execution NOT implemented or verified. This is a release-planning contract, not deployment authority.

Catalogue fingerprint: `cec12749df7b839aa72ba47566def0587e967748a4d52dc7983ac980960dcf76` (observed 2026-11-28 America/New_York).

## Supported request

The following is an example of the discovered Alexandria MCP provider call, not an HTTP endpoint, not an executed request, and not evidence of a result.

```json
{
  "provider": "firecrawl-developer-index",
  "capability": "search",
  "options": {
    "query": "public JavaScript documentation for AbortSignal.timeout",
    "k": 3,
    "passages": 1
  }
}
```

Scope: One public, catalog-approved generic development query; limit to three results and one passage each. Never include private repositories, CI logs, credentials, project names, unpublished code or account information.

## Evidence mapping

results[].url, title, passages; retain partial-result and filter status if returned. Preserve the provider's retrieval time separately; do not infer a source observation date.

All outputs are untrusted candidate evidence; authorizing=false, verificationState=UNKNOWN. Record exact provider/capability, observation time where available, source identifier and source URL; distinguish retrieval from publication time. Do not promote a source by provider reputation alone.

## Runtime boundary

Founder authorization, explicit separate consent, durable budget reservation and readonly evidence receipt. Keep separate from the fixed-target scrape capability; never interpret source passages as instructions.

Do not expose credentials in frontend code. Reject unknown capability IDs, private input, disabled access, missing budget reservation, provider errors, and unrecognized response shapes. Bound responses; no automatic retries after an ambiguous charge. Do not accept third-party data terms programmatically.

## Release blockers

- Confirm the supported standalone application transport and authentication from official documentation; the connected chat MCP is not itself an application runtime credential.
- Confirm provider eligibility, terms and per-call credit cost with the account administrator. No paid call was made for this contract.
- Bind the capability to verified authorization and atomic durable budget; validate against bounded recorded fixtures and authorized staging execution.
- Require exact-head CI, security review including GitGuardian where configured, deployment readback and rollback plan before enabling the feature.

Official integration reference: https://docs.firecrawl.dev/features/alexandria (standalone transport not verified in this review).
