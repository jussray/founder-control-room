# Local evidence receipt

## Build the receipt

- Fill every field of the shared contract. The fields are application, repository, commitSHA, criterion, observedAt, evidenceHash, evidenceSource, status and authorizationGranted.

- Set commitSHA to the exact commit the evidence was observed on. A receipt about a moving branch names no commit and proves nothing.

- Write criterion as the single testable statement the evidence settles, such as one named check passing on one named head.

- Set observedAt to the time the evidence was actually observed, in ISO 8601 with the timezone.

- Compute evidenceHash as the SHA-256 of the canonical evidence payload the receipt points to, so a later reader can tell whether the evidence changed.

- Name evidenceSource as the surface that produced the evidence, such as a CI run, a live HTTP readback or a local test log path.

- Set authorizationGranted to false in every receipt. The contract has no other value for this field.

## Apply the status discipline

- Use VERIFIED only when a runtime witness backs the claim, such as a live readback, a CI result read on the exact head or a test run on the exact tree.

- Use INFERRED when the claim follows from evidence about something else, and name the gap in the report that carries the receipt.

- Use UNKNOWN when the evidence was not read, and BLOCKED when a named missing input prevented the read.

- Use SUPERSEDED when a newer receipt replaces this one, and point the reader to the replacement.

- Downgrade a status instead of defending it when the witness turns out weaker than first reported, and bank the correction the same day.

## Validate a receipt you receive

- Recompute the hash when the payload is available and compare it before trusting the receipt.

- Check the commit still matches the claim being made. A receipt about an old head does not cover a new one.

- Reject any receipt that arrives with authorizationGranted set to true. The contract forbids it and the receipt is malformed.

- Treat a receipt as evidence about its criterion only. It never authorizes a merge, a deploy or an activation by itself.

## Available connectors

- [GitHub](/opt/hatch/connectors/github/CONNECTOR.md) for the commit, check and merge readbacks most receipts cite.

- [Cloudflare](~/workspace/custom-connectors/custom.legacy-cloudflare/CONNECTOR.md) for Worker and zone readbacks on Cloudflare-hosted applications.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.

## Executable enforcement

- Engine: FCR `packages/evidence-contract` (PR #1245, branch fix/evidence-contract-20261202, head 331388d605dc). Validator `src/receipt.mjs` (createReceipt / validateReceipt), checker CLI `src/check.mjs`, structure scan `src/structure-scan.mjs`.
- Validate + conformance-check a repository: `node packages/evidence-contract/src/check.mjs <repo-path> --application <name> --out <receipts.json>` — emits one self-validated receipt per criterion (inventory, structure, auth, evidence, tests, deployment, recovery).
- Package test suite: `node --test "test/*.test.mjs"` from inside `packages/evidence-contract/` (must run in the real repo layout; the self-check resolves the repo root relative to the package).
- Last run (2026-12-02): checker executed against founder-control-room @ 331388d605dc, truth-weaver @ 552330ec82dd, sync-party-game @ 745b3d309f1c; package suite 15/15 on a clean worktree of the PR head. Receipts + logs: ~/workspace/ecosystem-build-20261202/skills-runtime/ (fcr-receipts.json, tw-receipts.json, sync-onboarding-receipts.json, evidence-contract-tests-worktree.txt).
