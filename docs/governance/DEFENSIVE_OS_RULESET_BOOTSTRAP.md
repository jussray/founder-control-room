# Defensive OS protection bootstrap plan

Read-only planning lane for FCR launch gate #1228. Separate from the Handshake reconciler, which updates pinned existing rulesets.

Run `node --test scripts/plan-defensive-os-ruleset.test.mjs`.

From a trusted checkout with an owner-approved read credential supplied through the existing local secret mechanism, run `node scripts/plan-defensive-os-ruleset.mjs` with arguments in order: repository, open same-repository PR number, exact main SHA, exact PR head SHA, `--independent-reviewer-confirmed`, and exact successful PR check names. Reviewer confirmation is an operator assertion, not independently verified. Confirm reviewer availability and PR trigger coverage; never select scheduled-only or manual-only checks as merge gates.

The planner fails closed on stale subjects, existing rulesets, incomplete checks and ambiguous producers. It reads provider data twice and emits a proposed payload only. No provider writes are implemented. Review it with an authorized administrator, refresh provider state immediately before applying, and verify provider readback plus controlled positive/negative PR acceptance. Do not publish sensitive administrative evidence. No launch readiness or runtime protection claim is implied.
