# Recovery adapter checklist (A1–A6)

Distilled from drills #1–#3 (2026-12-02); the drill core transferred unchanged all three times.

- **A1 Evidence surfacing** — the target ships (or borrows) an evidence module that can mint + validate EvidenceReceipts (criterion `recovery`, `authorizationGranted: false`).
- **A2 Git-coupled re-anchoring** — where the target is a git tree, independently re-anchor: restored tree must show zero tracked differences vs the source commit.
- **A3 Corruption paths** — the drill damages a third copy, proves detection by name, restores, and re-verifies; detection must be specific, not a generic failure.
- **A4 Receipt minter + second validator** — receipts minted by one implementation are cross-validated by a second, independent validator before they count.
- **A5 Symlink census** — enumerate symlinks in the source tree before snapshot; blob-store semantics for links must be stated, never assumed.
- **A6 Secret-shaped exclusion census** — census secret-shaped literals by name/class/size ONLY; contents are excluded from snapshot blobs by construction, and the byte-for-byte claim is restated as N of M files when exclusions exist (JussPay drill #3: 106 of 114).

Live-service extension (from LIVE-RECOVERY-SCOPING.md): capture source+settings+routes, deploy from capture, witness by response hash, corrupt (rehearsal only), redeploy from capture alone, require witness-hash equality. `secret_text` bindings are write-only in Cloudflare — founder re-provisioning is a mandatory line in every real recovery plan.
