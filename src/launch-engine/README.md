# Launch Engine

Automated portfolio-wide launch verification kernel inside Founder Control
Room. It extends existing infrastructure instead of duplicating it:

- `src/proof-engine/readiness.ts` scores proof signals (freshness, exact-head).
- `src/lib/portfolioReleaseReview.ts` runs bounded adapter review batches.
- `packages/release-gate` and `packages/evidence-contract` own registry and
  receipt contracts.
- Repo Guardian is its own repository (`jussray/repo-guardian`, dependency
  class); this engine consumes observations, it does not absorb it.

## Pipeline

Discover (paginate every authorized owner) -> Map dependencies -> Diagnose
failed/skipped/stale/missing checks -> Classify failures -> Repair queue in
batches of ten -> Regression guards -> Exact-head test -> Merge eligible only
-> Deploy via canonical paths -> Verify production/auth/JussPay sandbox ->
Synchronize ecosystem cards from verified state only -> Monitor.

## Laws

- `canLaunch` fails closed: every required gate must be `PASS` on the exact
  head with an evidence id. `FAIL`, `UNKNOWN`, and `SKIPPED` all block.
- Skipped is not proven. Only skipped-by-condition with the condition cited
  and the diff shown not to trigger it classifies as `SKIPPED`.
- Missing evidence is not a failed test. Historical provenance blockers are
  an evidence-recovery lane, never current defects and never auto-green.
- Merged is not deployed: production identity must equal the exact head;
  a null production SHA is `UNKNOWN`.
- Checkout disabled fail-closed is a correct state, not a payment `PASS`.
- The engine grants no authority (`authority: 'none'`). Founder approval,
  merge, deploy, and provider mutation remain separate gates.
