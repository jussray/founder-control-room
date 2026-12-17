# Portfolio compatibility candidate — v3 with root-identifier repair (offline)

V3 adds exact-commit schema-artifact binding and required recovery ancestry to V2's source and peer-interface validation. All three peer edges remain required. No live release gate, approved release tuple, or deployed application is modified by this package.

## Run

Requires Python 3 and `jsonschema` (tested with 4.26.0). Install the declared dependency in an approved environment, then run `python -m unittest discover -v` from this directory.

Call `schema_binding.audit_with_schemas(manifest_bytes, sources, approved_anchors, required_recovery_ancestors)`. Each project's exact commit contains `interface.json`, `requirements.json`, and self-contained Draft 2020-12 JSON Schema artifacts under `schemas/<sha256>.json`. The interface's request and response digests are verified against immutable Git blob bytes, and each schema is checked against the supported meta-schema. Actual schema references, nested identifiers and custom vocabularies are intentionally rejected. After meta-schema validation, traversal follows Draft 2020-12 subschema positions; property names and literal data in const, enum and examples are not interpreted as schema keywords. A restricted absolute HTTPS root `$id` is accepted as an inert identifier; no resource is retrieved from its URL. Recovery ancestors must be full commits in the selected commit's ancestry. All repository identities, origin configuration, required peer edges, exact commits, and approved-anchor ancestry remain checked by V2.

## Evidence

33 local tests passed: seven digest tests, twelve source-binding tests, fourteen schema/recovery tests. The new root-identifier regression reproduces V3 rejection using the root identifier observed in StoryEngine’s checked-in event schema, with a synthetic schema body. No actual product interoperability is proven. The initial-red log records a scaffold import failure, not a reproduced production defect. Tests use synthetic temporary Git repositories; no actual product interface schemas or runtime operations have been installed or tested. The caller must obtain approved anchors and recovery policy from a trusted source. Local configured origin and artifact checks do not establish independent provider authenticity. Schema validity is not behavioral compatibility. No release authorization follows from this prototype.

## Remaining integration

Define real operations and producer/consumer contracts using actual product code; independently review policy and required recovery ancestors; retain the frozen release tuple; wire advisory tests into a reviewed branch; validate actual exact-commit schema artifacts and cross-application runtime behavior; obtain exact-head CI and founder approval before any production promotion. Do not replace the existing mandatory gate prematurely.

## Portfolio checkout integration (candidate only)

Pass `checkout_layout='portfolio'` to `audit_with_schemas` for the existing FCR checkout names (`StoryEngine`, `chief-ai-machine`, `Sekret-Bip`). The default `keys` layout remains available for isolated fixtures. The canonical release manifest's optional bounded description is accepted as informational text only; extra fields remain rejected. 37 local regression tests passed, including four additional format/layout cases. Real product manifests, hosted successor checks and behavioral interoperability remain unverified; promotion policy is unchanged.

## Exact-checkout advisory readiness

The existing portfolio compatibility workflow also runs `checkout_audit.py` against its exact selected checkouts. It records missing committed interface/requirements artifacts across all three repositories, checks the local source snapshots and recovery ancestry, and invokes V3 when the required files exist. A completed advisory step does not mean compatibility passed. Its separate artifact reports blocked or offline-only verification, never promotion or runtime authorization. The mandatory peer and release gates, frozen tuple and provider verification remain unchanged. Nine new synthetic Git regression tests cover missing, uncommitted, stale, mismatched and invalid source/contract inputs plus the complete offline path.
