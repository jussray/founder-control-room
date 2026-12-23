# External Code-Use 5W1H Ledger

## Goal

Founder Control Room discovers and lists public evidence that an outside repository,
package, website, deployment, document, or product may be using founder-owned GitHub
repository code. Every discovery is normalized into Who, What, Where, When, Why, and
How, stored in the Control Room's own Supabase project and evaluated for email delivery
on every hourly scan.

This system detects public evidence. It does not prove private copying, legal
infringement, ownership transfer, or damages.

## 5W1H contract

- **Who**: the public owner, organization, repository, site, or page associated with the evidence.
- **What**: the observed relationship, such as fork, reference, apparent copy, deployment, package, or derivative.
- **Where**: the public evidence URL.
- **When**: first seen, last seen, and the observation timestamp used in the 5W1H record.
- **Why**: the purpose stated by the public evidence, or an explicit `not verified` statement.
- **How**: the discovery provider and tool, with the privacy rule that only public repository names and URLs are searched.

## Discovery stack

### Public visibility boundary

Before either external discovery provider receives a repository identifier, the scanner requires matching public metadata from GitHub's repository endpoint using an unauthenticated, bounded GET without redirects. A private, internal, inaccessible, mismatched, malformed, rate-limited or otherwise unverified repository is withheld from external discovery and reported as incomplete. This is not a finding of zero external use. The check does not inspect private source or authorize broader project access.

### GitHub MCP

GitHub MCP is the repository-native source. The scanner capability-detects and uses
read-only fork, code-search, and repository-search tools when advertised. It excludes
the canonical repository and `jussray`-owned results.

### Public GitHub REST fork fallback (candidate, disabled by default)

`EXTERNAL_USE_GITHUB_REST_FALLBACK=true` opts in to a bounded, unauthenticated GitHub REST fork scan only after fresh public repository visibility verification. Leave it unset or false until provider use is separately approved and the database provenance constraint accepts `github_rest` through a reviewed, verified migration. The [SQL review candidate](schema-candidates/external_use_github_rest_provenance.sql) is not an applied migration. No private repositories, authenticated calls, redirects, arbitrary endpoints or private source are permitted. The first page is capped at 100 forks; pagination or invalid records mark coverage partial. Unavailable or disabled fallback is not proof of zero findings, and a successful fork scan does not clear MCP discovery warnings or prove complete code-use coverage. Runtime binding, migration, scan and delivery receipts remain required before claiming live operation.

### Exa Deep Search MCP

Exa is the public-web deep-search source. The committed endpoint is
`https://mcp.exa.ai/mcp`. The Control Room policy allows only search and fetch tools,
sets the paid budget to zero, and denies people/contact/email/phone enrichment. If the
free path is rate-limited or unavailable, the scan records a warning and preserves the
existing ledger rather than spending money or fabricating results.

Named provider result lists (`items`, `results`, `repositories`, `forks`, `matches`) exceeding the 100-finding extraction limit, or a reported total larger than a returned list, produce an incomplete-coverage warning. This is a conservative truncation signal, not a count of omitted valid findings; individual search-hit fields are not treated as protocol metadata.

### Resend

The hourly sender uses Resend's email API with the runtime secret `RESEND_API_KEY` and
a verified `EXTERNAL_USE_EMAIL_FROM` sender. The recipient is fixed in code and in the
database constraint to `sekretbip@gmail.com`.

Resend MCP remains read-only in Founder Control Room. It may inspect delivery, request,
domain, webhook, and bounce evidence, but general MCP send/create/update/delete tools
remain denied. The hourly sender is a purpose-bound code path, not a general email bot.

## Product surface

Founder-only API routes:

```text
GET /external-use/discoveries
GET /external-use/summary
GET /external-use/digests
```

Optional filters:

```text
/external-use/discoveries?project=sekret-bip
/external-use/discoveries?classification=confirmed&limit=50
```

The response shape is ready for a future Founder Control Room dashboard with:

- summary counts by confidence/classification and source;
- a searchable evidence list;
- a six-field 5W1H detail view;
- delivery history and warning state;
- explicit distinction between confirmed, probable, possible, and dismissed evidence.

No public dashboard or unauthenticated route is introduced by this change.

## Hourly execution

The existing Cloudflare cron still wakes every minute. The external-use scheduler
inserts a unique `digest_hour` reservation before searching or sending. Only one worker
can claim an hour, so overlapping isolates cannot produce duplicate hourly emails.

Each claimed cycle:

1. discovers public evidence through configured GitHub and Exa MCP tools;
2. deduplicates by project plus evidence hash;
3. inserts new evidence or refreshes `last_seen_at`;
4. renders a capped evidence list, prioritizing newly observed findings, and reports the exact whole-ledger new count separately when available;
5. sends through the existing founder-scoped Cloudflare email binding or the configured Resend fallback, unless the ledger is empty and a prior acknowledged empty digest with identical warnings was completed less than 24 hours ago;
6. records the provider message ID, counts, warnings, and final status; an intentionally suppressed run records `suppressed` with no provider message ID and retains its hourly scan receipt;
7. marks listed discoveries with `last_digest_at` only when an email was sent.

New or changed warnings (including recovery), nonempty reports, first observations, and daily heartbeats remain eligible for delivery. Missing or malformed prior delivery evidence does not suppress a report. This is a conservative noise-reduction policy, not proof of complete discovery coverage. The database status migration must be verified before deploying the scheduler. An ambiguous provider-send outcome still requires manual reconciliation.

A missing search provider does not erase evidence. A missing Resend key or verified
sender fails the digest visibly and stores a hashed error code without exposing the
secret or raw provider response.

## Required runtime configuration

```dotenv
MCP_GITHUB_URL=
MCP_GITHUB_TOKEN=
MCP_EXA_URL=https://mcp.exa.ai/mcp
MCP_RESEND_URL=https://mcp.resend.com/mcp
RESEND_API_KEY=
EXTERNAL_USE_EMAIL_FROM=
```

`EXTERNAL_USE_EMAIL_FROM` must be a sender on a Resend-verified domain. No key, OAuth
token, sender secret, or raw MCP payload belongs in GitHub.

## Data boundary

Stored:

- public evidence URL and sanitized summary;
- external public owner/repository when available;
- classification and confidence;
- complete 5W1H fields;
- timestamps, evidence hash, source tool, and delivery evidence.

Never stored or sent to search providers:

- private source-code fragments;
- secrets, API keys, tokens, or private prompts;
- teen, journal, voice, media, family, parent, customer, payment, or vendor data;
- raw MCP request or response payloads.

## Report rendering and maintenance contract

The scheduled path uses `src/external-use/digestRender.ts`. It reports the actual reservation ID, Eastern time, reservation window, attempted/completed active-project counts, incomplete projects, human-readable warnings, and exact non-dismissed ledger count independently of the capped list. Completion means configured provider calls returned without recorded warnings; it is not exhaustive public or private code coverage. The whole-ledger new count is separate from the displayed new count. Findings precede detailed diagnostics. Explicit public attribution can be labeled a reported copy, remix, dependency or reference, while a provider-confirmed fork remains distinct. Negated or speculative attribution is not a confirmed relationship. Unattributed similarity comparison, independent dependency-graph discovery and original-file/license verification are outstanding unless separately evidenced; the renderer explicitly discloses these limits. Unknown paths and licenses remain unknown.

Apply the existing founder-authored [ULTRATHINK/DEVIL/GODMODE build loop](../skills/juss-authored/godmode-devil-ultrathink/SKILL.md), [GoalFix](../skills/juss-authored/goalfix/SKILL.md), and [token-efficient execution](../.agents/skills/control-room-token-efficient-execution/SKILL.md) to changes in this pipeline. Challenge false completion, false relationship attribution, unsafe links, capped counts and missing receipts before patching. Use focused regression tests, exact-head CI and independently observed delivery receipts. Reuse existing PRs, preserve historical failure evidence, and stop at unresolved external provider gates. These skills govern engineering and review; they do not invoke models during cron or grant new provider, mutation, publication, spending, or deployment authority.

Focused check: `npx vitest run src/external-use/digestRender.test.ts src/external-use/normalize.test.ts src/external-use/digestHeartbeat.test.ts src/external-use/digestDelivery.test.ts src/external-use/providerCoverage.test.ts src/external-use/publicRepository.test.ts`.

## Verification gates

Before merge:

```text
npm run typecheck
npm run lint
npm test
npm run build
npm run verify:mcp
npm run verify:rls-contract
```

After migration and deployment, runtime proof requires:

- the migration applied to the Founder Control Room Supabase project;
- configured MCP endpoints and Resend secret/sender bindings;
- one claimed digest hour;
- a stored discovery or an explicit zero-results digest;
- a real provider email ID and delivery evidence for a sent run;
- a subsequent identical empty scan recorded as `suppressed` without another send, with changed warnings or the daily heartbeat still producing a notification;
- the founder-only list endpoints returning the same stored ledger.

## Rollback

Revert the feature commit and remove the external-use scheduler import from the Worker.
Do not delete evidence rows merely to make the ledger look clean. Disabling
`RESEND_API_KEY` or `EXTERNAL_USE_EMAIL_FROM` stops email delivery while preserving the
search and audit history. Dropping tables or deleting evidence requires separate,
explicit founder approval.
