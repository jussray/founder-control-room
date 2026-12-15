# Handshake merge-gate reconciliation — FCR and Se’kret Bip

Contract: `jussco/governance-premerge-release-split@v1`.

**Scope:** FCR PR #1194 and Bip PR #1283. Authored code is not proof that live GitHub rulesets changed.

## Defect and precise fix
FCR rulesets 20819094 and 28182360 and Bip rulesets 27168673 and 21250004 require checks that only run for certain paths, on a failed main build, or after production deployment. These cannot legitimately pass on every branding pull request. Bip also has review settings that conflict with the checked-in founder-only governance phase.

The allowlisted `scripts/reconcile-handshake-rulesets.mjs` reconciles exactly those existing rulesets, with an exact-current-main and exact-PR-head guard. It preserves CodeQL/security scanners, code quality, deletion and force-push protection, signatures, linear history, branch targets, existing bypass actors, stale-review invalidation and thread resolution. It moves production-only deployment requirements **out of the premerge branch-rule stage** only after inspecting current-main release workflow source and protected environment configuration; release workflows retain production-environment approvals, exact-current-main checks, Cloudflare runtime verification and smoke checks.

Bip's founder-only change to zero required approving reviews and disabled code-owner/latest-push approval is permitted only if the exact current-main governance contract still confirms those founder-only values. Missing trusted evidence fails closed.

## Execution
1. Merge the source workflow into trusted FCR main through its existing authorized GitHub merge path. Source PR and its CI alone cannot mutate provider rulesets.
2. In GitHub Actions, open **Handshake Ruleset Reconciliation** and run `workflow_dispatch` with target repository, PR number and exact main/head SHAs, with `apply=false`. This performs read-only GitHub provider queries and returns candidate payloads with a SHA-256 plan digest.
3. Review the candidate plan, obtain explicit founder approval bound to that digest and head, then rerun with `apply=true` and the same inputs. The trusted job requires the protected `founder-signal-engine-review` environment and a protected environment secret named `RULESET_ADMIN_TOKEN` (mapped to the internal `GITHUB_RULESET_ADMIN_TOKEN` environment variable) with repository rules administration. **Never place tokens in code, PRs, issue text or frontend.**
4. The executor refetches live provider state immediately before each mutation, checks exact snapshot hashes, writes only allowlisted ruleset IDs, checks provider readback, and attempts limited compensation for an unsuccessful multi-ruleset write. Confirm enforcement with a negative and positive PR test before declaring the merge gate operational.

## What this does not do
The source branch alone does not apply GitHub settings, merge PRs, publish Instagram content, submit Handshake profiles, deploy apps or charge a payment. Never forge green check statuses, bypass the user's rules or claim provider completion from authored code.

## Rollback
Preserve original provider payloads in the approved receipt. If current provider state differs from the approved candidate, do not overwrite it. Roll back only an exact still-owned update, then verify full provider readback. If any readback or rollback fails, mark the operation as HOLD.

## Required local test trigger repair — 2026-11-29

The AI Skills README paths, Media Visual Grammar exact-head proof, and Exact-head Design OS proof workflows now propose running their unchanged read-only test jobs for every pull request targeting main. Existing push filters stay intact. This corrects three missing-check causes without creating placeholder checks, weakening assertions, or invoking protected operations. Every successor candidate must earn its own check results. The other operation-specific check requirements and required deployment environments still need independent protected ruleset reconciliation using the existing digest-bound plan workflow; this candidate grants no ruleset mutation or deployment approval.

## Exact-head evidence hardening

The reconciliation planner must reject mixed or missing check-run head SHAs, duplicate record IDs, incomplete provider counts, unknown conclusions and ambiguous required check names. Required checks must each have one completed successful record for the exact candidate. Nonrequired skipped or neutral lanes are not release evidence. The planner remains non-authorizing; an exact-head and plan-digest approval is required before the protected provider apply job. These source changes do not establish current ruleset or production state.

## FCR-only check identity repair

For the verified check-name/source drift on FCR ruleset 20819094, select
`check_identities_only=true` and `apply=false` first. This narrower plan
modifies only the existing identities for Required Gate, Verify test-ledger
contract and PR Continuity Exact-Head Gate, after reading successful current-head
checks from GitHub Actions. It binds the plan digest to the check-run IDs.
It does not remove deployments, change review/bypass settings, or alter
other check entries or the second ruleset. A newer unsuccessful attempt,
unknown original binding, wrong app, or moved head blocks the plan. Prior
attempts remain in GitHub history. Other missing gates may still block merge.

Use the same protected approval and provider readback process for any apply;
do not use the broader reconciliation to work around these three bindings.


## GitHub-native operator handoff (proposed 2026-12-08)

For FCR check-identity repair, the founder can request the existing protected
preview from GitHub issue #418 after this command bridge is merged into main.
Use exactly one line:

```text
/ruleset-preview <PR-number> <current-main-SHA> <current-PR-head-SHA>
```

The default-branch command accepts only the repository's founder account
(immutable user ID and login), the dedicated governance issue, and the
allowlisted FCR repository. The job checks the command syntax, live main, open
non-draft same-repository PR, base, and head before dispatching the existing
Handshake Ruleset Reconciliation workflow with `check_identities_only=true`
and `apply=false`. The command cannot carry an approval digest or request an
apply. A changed base or head requires a new command.

GitHub Actions owns dispatch, check execution and the protected preview receipt;
operators do not have to relay a manual dispatch through chat. The existing
protected environment, reviewed exact plan digest, prewrite snapshot, provider
readback, and negative/positive enforcement verification remain required for
apply. This is not a new ruleset writer or a merge/deployment approval. Do not
treat the bridge as active until merged source and a real command run are
observed. Other missing contexts remain subject to the existing broader
applicability review; no missing check is automatically removed.
