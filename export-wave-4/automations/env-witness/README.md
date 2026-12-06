# Tracked-.env portfolio witness — exported automation

Durable repo copy under EXPORT-TO-PROJECTS (Ray, 2026-10-30). The live cron
stays registered in the Muse runtime; this export is the durable copy in the
repo so the automation survives outside the runtime.

- **Script:** `witness.py` (this directory)
- **Schedule:** Weekly, Mondays ~09:41 ET window (cron `tracked-env-witness`)
- **Owner:** ecosystem program
- **Delivery:** main chat (changes-only; silence when clean unless the script's contract says otherwise)
- **Mode:** READ-ONLY witness/sentinel. Never writes production state, never prints secret values (presence only).


Authorship: Raylene (Juss & Co). Exported 2026-12-02, export wave 4.
