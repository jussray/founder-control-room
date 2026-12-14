# Recovery drill framework — exported framework

Durable repo copy under EXPORT-TO-PROJECTS. Contents:

- `drill.mjs` — the reusable file-state recovery drill core (lifecycle stage 11, SolContinuity form). Proven transferable across three targets on 2026-12-02: Domain Registry (36/36 files), founder-control-room (3,044/3,044), JussPay (106/106, checker 16/16). Usage: `node drill.mjs <sourceDir> <workDir> <application> <repository> <commitSHA>`. Zero dependencies, Node >= 20. Production data is never touched: source is read-only, all writes under the drill workdir.
- `ADAPTER-CHECKLIST.md` — the six-point adapter checklist (A1–A6) each new target must satisfy.
- `LIVE-RECOVERY-SCOPING.md` — the live-service scoping record: code leg proven on disposable infrastructure; data leg unproven for every app; the witness-hash-equality guard.

Standing guard: no app may be called live-recoverable without a witness-hash-equality receipt set. A deploy-success message is not recovery evidence.

Authorship: Raylene (Juss & Co). Exported 2026-12-02, export wave 4.
