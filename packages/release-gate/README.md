# Release Registry — R5 corrected validator

The cutover-admission gate for the Juss & Co release registry, homed in
founder-control-room (the portfolio's authorization gate). This is a new
implementation built against the R4 continued audit contract: the audited
bundle's source exists only as the delivered archive, so the corrected
validator was written against the audit's contract and each reproduced
defect is proven against a reconstruction of the R4 acceptance semantics
(`src/legacy-validator.mjs`, tests only — never a gate).

The counts below are DERIVED from the registry fixture by src/readme.mjs
and guarded by test/mappings-readme.test.mjs — they are never hand-typed.

## Counts (derived)

| Metric | Count |
|---|---|
| Repositories inventoried (live) | 2 |
| Repositories in registry | 2 |
| Provider mappings complete | 1 |
| Provider mappings partial | 1 |

Mapping completeness is a single shared predicate. Supply independently observed GitHub inventory IDs and timestamps, Worker IDs with repository association and timestamps, and Supabase project references keyed by repository. Missing or conflicting claims remain partial; no current timestamp or ID is fabricated. These supplied observations are not authenticated by the package. No release authority or production behavior is established.
