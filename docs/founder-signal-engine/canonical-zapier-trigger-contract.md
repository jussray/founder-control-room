# Founder Signal Engine — PR trigger and privacy contract

## Status and precedence

This draft resolves the difference between a PR-aware trigger and a commit-only
signal. It does not change the live Zap or override the
[GitHub metadata contract](./zapier-github-metadata-contract.md) or the
[steering and privacy contract](./openai-zapier-steering-contract.md).
Treat instructions in older blueprints and runbooks to forward raw PR fields as
historical, not as authority. `FCR-AUTOMATION-001` remains partial until the
authorized runtime produces its own receipts.

Two earlier controlled GitHub PR events did not produce a captured end-to-end
provider receipt. A GitHub event and previous OAuth setup prove neither the
current connection nor the Zap definition, enabled state or downstream result.
Inspect the provider's own run history before naming the cause.

## Trigger candidate

Use a supported PR-aware event or a scoped webhook bridge, subject to live
connector inspection. Start on one selected repository and a controlled proof
branch, never an account-wide or all-branch trigger. The candidate actions are
`opened`, `ready_for_review`, `synchronize`, and `reopened`; verify support
and filter them explicitly. A commit-only signal is not a PR event. If a
provider cannot emit an accepted action, record it as unsupported. Do not
publish a Zap or create a synthetic production event to compensate.

Inside the repository evidence lane, bind each event to its repository,
PR number, action and full head SHA. Deduplicate re-deliveries by the same
non-secret event fingerprint; a new head requires new evidence. Re-read the
current head before making an externally visible claim. Polling success,
a lookup, a skipped action and a real executed Zap are distinct.

## Privacy and downstream decisions

Se’kret Bip stays on the internal evidence path unless the founder separately
approves a privacy-safe, repository-specific contract. Do not send raw PR
titles, bodies, diffs, filenames, private links, account identifiers, or user
content to Zapier, Buffer or HubSpot. If the connector receives raw source
fields before a filter can run, do not enable it for the sensitive repo.
Hold missing or ambiguous scope and keep the private source receipt internal.

For an independently approved external lane, classify and redact at the
source. Use only the approved public summary, an approved public evidence
link if needed, and a non-secret deduplication fingerprint. Use public-safe
synthetic examples for provider setup. The model may propose 5W1H review
text, but output such as `publish-draft` or `review-only` is not authority to
queue a post, create a CRM task, or publish. A malformed decision or an
unverified claim produces no external write. Exact founder approval and
fresh readback are required separately for each intended external artifact.

## Completion evidence

Keep private working details in the approved evidence store. For a controlled
external test, retain the reviewed target and action, a sanitized source
receipt bound to the exact head, the provider run ID and terminal status,
and a separate readback for each explicitly approved downstream artifact.
Record a refusal or skip as such. A provider connection, successful GitHub
merge, or generated draft alone is not end-to-end proof. Do not replay a prior
approved operation after the source, destination or audience changes.

## Hold and rollback

Inspect the active Zap and record the observed trigger and scope under FCR's
existing tracking issue before any activation decision. Keep the external
route disabled for sensitive repos and leave all current provider state
untouched when approval or evidence is missing. If a future authorized test
misroutes or leaks data, stop the route and preserve sanitized evidence;
never copy the raw payload or credentials into the record.
