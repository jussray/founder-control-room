# Owner-local private skill export intake

Set `PRIVATE_DIR="$HOME/.juss-private"` to an existing owner-only directory (0700) outside the Git checkout. Keep selected exports, baselines, archives, and result files there; use a new output filename for each invocation and never commit them.
 
## Offline (preferred)

Manually download only an owner-owned or otherwise authorized ZIP or SKILL.md through the official Claude UI.

```sh
python3 scripts/private-skill-export-intake.py --input "$PRIVATE_DIR/selected.zip" --output "$PRIVATE_DIR/private-manifest.json"
```

Archive bytes are read in memory, never extracted onto disk or executed. Traversal, aliases, symlinks, duplicate paths, regular-file ancestors of explicit directory or file entries (any order), unsupported compression, encrypted entries, file size and count bounds are checked. Output is a new mode-0600 JSON file, never overwritten. No account, network, provider API, hidden browser state, installation, disable, delete or revocation action.

## Optional Playwright manual listener

Local Playwright Chromium must already be installed and interactive.

```sh
node scripts/private-skill-manual-download.mjs --output "$PRIVATE_DIR/private-manifest.json"
```

A fresh, nonpersistent browser opens the official Claude skills UI. Sign in yourself. Select only a skill you are authorized to download, type READY, manually click official Download, then type INTAKE. Exactly one completed download from supported official Claude origin is considered. If origin or filename is unsupported, stop and use offline intake for your manually downloaded file. No automatic click, credential, cookie, saved session, hidden state, private API or bypass.

## Optional 95% similarity review

An authorized owner-side acquisition step separately provides a baseline JSON with sourceEntries (path, repository, exactCommitVerified true, 40-hex commit, fingerprint.sha256 and fingerprint.gitBlob) and exact local snapshots under the explicit root layout:

```text
OWNER_SOURCE_ROOT/<owner>/<repo>/<exact-commit>/<repository-relative-path>
```

Every local selected SKILL.md source is checked against both supplied digest values; no symlinks are accepted. The baseline is a supplied attestation, not independent provider provenance. The script never retrieves external source.

```sh
python3 scripts/private-skill-export-intake.py --input "$PRIVATE_DIR/selected.zip" --output "$PRIVATE_DIR/private-review.json" \
  --owner-baseline "$PRIVATE_DIR/owner-baseline.json" --owner-source-root "$PRIVATE_DIR/owner-snapshots" --threshold 0.95
```

Same optional flags for Playwright. A threshold may be raised to 1.00 but never lowered below 0.95. Nonexact text comparison calls the repository's separately reviewed shared strict TypeScript helper (`src/ip-protection/private-content-similarity.ts`) via fixed local Node stdin bridge with a private, bounded temporary result file (`scripts/private-skill-similarity-bridge.mjs`). Apply that helper source as well; use Node 24 or compatible TypeScript stripping support. The helper's distinctive-content gates exclude legal/compliance/disclaimer and generic material, and require at least 95% Jaccard and both containment ratios. A configured higher threshold additionally applies to all three integer basis-point ratios. The reported score is the minimum of those three ratios, not statistical confidence or Dice. If the bridge/helper is missing, fails, times out, rejects input or exceeds bounds, the result is explicitly unverified; there is no alternative scoring fallback. Raw inputs are transmitted only over local stdin and never included in process arguments, stdout, stderr or output manifests. Exact bytes are separate. Similarity is **only a review candidate**, not ownership, copying, license, compensation, authorization, external-use or revocation proof. No-match means only no candidate observed in the supplied bounded scope. The `exportFiles` fingerprint entries work with the private digest matcher. Raw source is never included in the output.

## Optional one-time signed custody receipt (manual listener only)

```sh
node scripts/private-skill-manual-download.mjs --output "$PRIVATE_DIR/private-manifest.json" --receipt "$PRIVATE_DIR/private-receipt.json"
```

After INTAKE, type RECEIPT to opt in to a one-time signed local receipt. Records the actual local archive and manifest SHA-256/byte counts, coarse official source class, random nonce and local UTC explicitly unverified clock. Rechecks archive digest after intake. Fresh ephemeral Ed25519 key signs the bytes; no private key is saved or returned. Self-signed integrity only, not a person, device or provider attestation. No location, hardware ID, IP, cookie, tracking identifier or stable key. By default no nonce or timestamp is collected. Receipt is a new mode-0600 file. Without explicit retention, the Playwright temporary archive is ephemeral and closes with the context; the receipt is hash-only. For preserved proof, prefer offline manual download, or opt into a NEW local private archive copy:

```sh
node scripts/private-skill-manual-download.mjs --output "$PRIVATE_DIR/private-manifest.json" \
  --receipt "$PRIVATE_DIR/private-receipt.json" --retain-archive "$PRIVATE_DIR/retained-private-skill.zip"
```

This requires the receipt opt-in and separate RETAIN confirmation. The chosen archive path, manifest and receipt must be distinct. The tool streams bounded regular bytes into a new mode-0600 file without following the final symlink or overwriting an existing file. It verifies the original download and retained bytes match, uses the retained copy as intake input, verifies the retained digest again after intake, and binds its digest and retention class into the signed receipt. Incomplete local copy errors leave no valid receipt; the tool never removes user files. Only the public key/signature are retained, with no stable identity, and no local file path is embedded in the receipt.

Signature verification helper:

```sh
node --input-type=module -e 'import {readFileSync} from "node:fs"; import {verifyDownloadReceipt} from "./scripts/private-skill-manual-download.mjs"; console.log(verifyDownloadReceipt(JSON.parse(readFileSync(process.argv[1],"utf8"))))' "$PRIVATE_DIR/private-receipt.json"
```

Also independently compare the retained archive and manifest hashes to actual bytes. Self-signature gives no independent identity or trusted clock.

## Offline tests

```sh
PYTHONDONTWRITEBYTECODE=1 python3 test/private-skill-export-intake.test.py
node --test test/private-skill-manual-download.test.mjs
```

Synthetic fixtures only. No actual Claude session, actual export, provider operation, account access, publication, or deployment proof. No package.json or existing application paths changed.

## Owner-local rights metadata review

Use only an explicitly selected, bounded metadata JSON (not raw source). The read-only review produces no grant, revocation, publication or ownership proof. Choose a new owner-only 0600 receipt file in the existing private 0700 directory:

```sh
node scripts/verify-founder-ip-protection.mjs --rights-evidence "$PRIVATE_DIR/rights-metadata.json" \
  --output "$PRIVATE_DIR/rights-review-receipt.json"
```

Only a fixed status is emitted to stdout or stderr. Inspect the private receipt separately; the CLI refuses an existing output path or nonprivate parent directory.
