# JBH armed-state drift sentinel — exported automation

Durable repo copy under EXPORT-TO-PROJECTS (Ray, 2026-10-30). The live cron
stays registered in the Muse runtime; this export is the durable copy in the
repo so the automation survives outside the runtime.

- **Script:** `witness.py` (this directory)
- **Schedule:** Daily ~09:17 ET (cron `jbh-armed-state-sentinel`)
- **Owner:** goal shopify-inventory-picture-fix
- **Delivery:** main chat (changes-only; silence when clean unless the script's contract says otherwise)
- **Mode:** READ-ONLY witness/sentinel. Never writes production state, never prints secret values (presence only).

Born after the 2026-12-01 deploy silently wiped the settings-level armed flip; reports drift the day it happens.
Authorship: Raylene (Juss & Co). Exported 2026-12-02, export wave 4.
