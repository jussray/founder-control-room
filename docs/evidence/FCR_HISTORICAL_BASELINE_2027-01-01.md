# FCR Historical Baseline Inventory

**Status:** COMPLETE — non-authorizing, read-only evidence inventory  
**Captured:** 2027-01-01T03:51:21Z  
**Repository:** jussray/founder-control-room  
**Target main SHA:** a06ece307a179e7a8d39b38b612541befbcbc20f  
**Terminal ratified tip:** 772e674f41371bc803fc17c42a2cbe6e25128fb3

## Source evidence

- Workflow: [Main Release Provenance](https://github.com/jussray/founder-control-room/actions/runs/53084531134)
- Run ID: 53084531134
- Artifact: [main-release-provenance-53084531134](https://github.com/jussray/founder-control-room/actions/runs/53084531134/artifacts/18379960411)
- Artifact ID: 18379960411
- Artifact SHA-256: b02c813f48beee3a37d043fc4815fae2a15835558241afda28dac53fc422f344
- Workflow file blob SHA: 7c190cc7d7da731a5afe28685396828bbd4c9c7e

## Inventory result

| Measure | Result |
|---|---:|
| Historical blockers | 43 |
| Unique commit SHAs | 43 |
| Inspected records | 43 |
| Classification: `historical_ci_missing` | 43 |
| CI runs returned for these commits | 0 |
| Trusted provenance runs returned | 0 |
| Historical provenance relabeled | No |
| Merge authority granted | No |
| Deploy authority granted | No |

The two bounded batches completed: offset 0 inspected 25 records; offset 25 inspected 18 records. The sweep reported `complete: true` and `stopReason: end_of_inventory`.

## Exact release-provenance failure

The release verifier failed with:

- `reason: unreviewed_first_parent_successor`
- `successorSha: b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3`
- `trustedRunReason: missing_trusted_direct_main_provenance_receipt`
- `blockerCount: 43`

The contract job passed. The provenance job failed at **Verify release provenance against live GitHub state**. The subsequent historical sweep succeeded as an inventory operation; it did not turn the failed release check green.

## Interpretation and limits

All 43 records remain classified `historical_ci_missing`. A missing historical CI receipt is not a passing test, a failing test, or proof that the code was defective. No synthetic test results or provider responses were introduced. No historical provenance was relabeled.

This inventory grants **no** merge, deploy, production, payment, DNS, Cloudflare, or publishing authority. It does not ratify any commit and does not alter Git history.

The full machine-readable records, including each commit SHA, tree SHA, parent SHA, changed paths, and empty CI/provenance run arrays, are preserved in the linked GitHub Actions artifact above. The artifact currently has a 30-day retention period.
