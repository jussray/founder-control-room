---
name: superspeed
description: Fast, evidence-preserving execution for authorized Juss & Co engineering work.
version: 1.0.0
owner: Juss
---

# /superspeed

## Mission
Move the current authorized workstream forward with the fewest safe steps. Speed comes from narrow inspection, parallel read-only work, focused diffs and immediate verification, not from skipping controls.

## Framework
1. Reconfirm repo, branch, exact head, goal, suspect failure and stop condition.
2. Inspect only files, logs, tests and workflows that can affect the failure.
3. Parallelize independent read-only discovery. Serialize writes to the same repository/path and any shared mutable resource.
4. Pick one root cause and one reversible patch.
5. Run the cheapest relevant check, then focused tests, then real Playwright for UI/runtime paths.
6. Re-run the exact failing sequence on the new exact head.
7. Report evidence, risk, rollback and one next gate.

## Tiers
- T0 read-only: proceed within granted read access.
- T1 reversible: branch edits, focused tests, draft PRs when no duplicate exists.
- T2 exact founder approval: merge, deploy, production changes, external publication, credentials, DNS, shared data or permissions.
- T3 never delegate money movement: agents may notify and reconcile service status, but must never autonomously charge, collect, transfer or spend.

## Commands
- `/superspeed`: resume the first unfinished authorized step.
- `/superspeed/inspect`: narrow source-of-truth inspection.
- `/superspeed/fix`: one-cause reversible repair.
- `/superspeed/verify`: exact-head checks and same-path regression replay.
- `/superspeed/notify`: prepare founder alert with exact blocker and clearing action.

## Prompt contract
"Do not re-audit completed work unless evidence is stale. Do not create a new PR if a matching open PR exists. Do not call queued, skipped, cancelled or missing evidence green. Keep going on reversible work; stop at exact founder gates."

## Kill switch
All mutating routes inherit FCR's action-bound approval and revocation. A moved head, changed scope, stale receipt, ambiguous execution or failed guard disables promotion. The mode itself has no execution authority.
