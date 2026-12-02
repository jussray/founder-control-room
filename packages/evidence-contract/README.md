# @jussco/evidence-contract

The shared EvidenceReceipt contract for the Juss & Co ecosystem, implemented
as code in the governance hub (Founder Control Room). Source spec:
the ecosystem target architecture, "Shared evidence contract" — every
application produces compatible, **non-authorizing** receipts.

## The contract

```ts
interface EvidenceReceipt {
  application: string;
  repository: string;
  commitSHA: string;
  criterion: string;
  observedAt: string;          // ISO-8601
  evidenceHash: string;        // canonical SHA-256, see below
  evidenceSource: string;
  status: "VERIFIED" | "INFERRED" | "UNKNOWN" | "BLOCKED" | "SUPERSEDED";
  authorizationGranted: false; // literal false — see "Non-authorizing"
  supersededBy?: string;       // extension: required iff status is SUPERSEDED
}
```

The TypeScript type lives in `src/evidence-receipt.d.ts`; the runtime
implementation (zero dependencies, Node ≥ 20) in `src/receipt.mjs`.

### Non-authorizing by construction

`authorizationGranted` is the literal type `false`, so a receipt granting
authorization is unrepresentable in typed code. The runtime validator
enforces the same invariant for untyped producers: the field must be
present and exactly `false`; `true`, `"false"`, `0`, or a missing field all
fail with `NON_AUTHORIZING_VIOLATION`, and `createReceipt` refuses to issue
such a receipt rather than silently correcting it. A receipt is evidence.
It is never an approval, a gate pass, or a deployment authorization.

### Canonical hash

`evidenceHash` is the SHA-256 (lowercase hex) of the UTF-8 string

```
"evidence-receipt/v1:" + JSON.stringify(orderedContent)
```

where `orderedContent` contains exactly the receipt's content fields —
every field except `evidenceHash` itself, with `supersededBy` included only
when present — keys inserted in lexicographic order, no whitespace.
Adding, removing, or altering any content field after issuance changes the
hash and fails validation with `HASH_MISMATCH`. The hash proves the receipt
has not changed since issuance; it does **not** prove the observed fact is
still true. Use `assessFreshness` for Truth Lease freshness reporting
(CURRENT / STALE / FUTURE / INVALID) — freshness is reported, never folded
into validity.

### Status sanity

- `SUPERSEDED` requires `supersededBy` naming the successor receipt
  (its evidenceHash or another unambiguous reference).
- Any other status carrying `supersededBy` is rejected.
- Unknown fields are rejected: the field set is closed.

## Conformance checker

```
node src/check.mjs <repo-path> [--application <name>] [--out <file>]
  [--deployment-receipt <json>] [--probe <json>] [--test-results <json>]
npm run check -- <repo-path>
```

Emits one receipt per criterion — `inventory`, `structure`, `auth`,
`evidence`, `tests`, `deployment`, `recovery` — after scanning the target
tree for the specced per-application structure. A component counts as
present only when it holds real implementation: empty directories,
zero-byte files, and placeholder stubs report ABSENT. Every emitted
receipt is validated before it leaves the process.

The checker is a static scan. It never runs the target's tests, calls its
providers, or observes a live deployment, and its receipts say so wherever
that limits the claim: `structure` is INFERRED because which components
apply to an application is a founder judgment.

### Hardened criteria: test results, deployment receipts, production verification

Since 2026-12-02 (execution-audit action: "Require commit SHAs, test
results, deployment receipts and production verification"), two criteria
bind to machine records instead of presence:

- **`tests`** — VERIFIED requires a **test-result record**
  (`{suite, commitSHA, passed, failed, skipped?, observedAt}`) binding a
  green run to the exact commit under check. A bound red run is BLOCKED;
  presence without a record, a stale record, or an empty run caps at
  INFERRED. Records are discovered at `evidence/test-results.json`,
  `docs/test-results.json`, `test-results.json` (or any
  `*test-results*.json`) or supplied via `--test-results <file>`.
- **`deployment`** — VERIFIED requires BOTH a **deployment receipt
  record** (`{repository, commitSHA, deployedAt, deployTarget,
  deployReceiptHash}` — the hash is canonical, `deployment-receipt/v1`,
  so an edited record counts as no receipt) binding the exact commit AND
  a **production probe** witness record (`{deployTarget,
  observedCommitSHA, observedAt, witness}`) whose observed live commit
  equals it, supplied via `--probe <file>`. One side alone caps at
  INFERRED; neither is UNKNOWN; a probe contradicting the receipt or the
  commit is BLOCKED with the mismatch named. A deployment receipt record
  is likewise discovered at `evidence/deployment-receipt.json`,
  `docs/deployment-receipt.json`, `releases/deployment-receipt.json`
  (or any `*deployment-receipt*.json`) or supplied via
  `--deployment-receipt <file>`.

Invalid records are named in the receipt's `evidenceSource` and treated
as absent — never silently trusted, never silently dropped.

## Lifecycle gates

`docs/LIFECYCLE-GATES.md` defines the 12-stage operational lifecycle as
gate definitions over these receipts: each stage names its input receipts,
its output receipts, and its blocking conditions. It is documentation and
the checker's stage mapping — not automation.

## Tests

```
npm test   # node --test test/
```

The suites prove: a valid receipt passes; `authorizationGranted: true` is
rejected at issuance and at validation; a tampered field fails the hash;
SUPERSEDED without a reference fails; the checker's placeholder rules hold
against fixture trees; the hardened ceilings hold (receipt without probe
cannot exceed INFERRED, a mismatched probe is BLOCKED with the mismatch
named, a bound red test run is BLOCKED, presence alone earns no VERIFIED);
and the checker run against Founder Control Room itself emits receipts
matching a hand-verified sample of the real tree.
