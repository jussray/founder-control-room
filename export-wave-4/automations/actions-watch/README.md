# Actions failure watch — exported automation (record)

Durable repo copy under EXPORT-TO-PROJECTS. The watch itself is runtime
machinery (cron `actions-failure-watch`, every 2h, owner goal
github-actions-failure-watch, delivery: main chat); its durable artifacts are
the watermark + per-cycle analysis scripts, which live with the goal
workspace, not in a single script file. This record states the contract so
the automation can be rebuilt from the repo alone:

- **Scope:** 8 repos — founder-control-room, Sekret-Bip, chief-ai-machine, THINK-TANK, sync-party-game, jussbeautifulhair-site, StoryEngine, promptos.
- **Watermark:** `seen-failures.json` (per workflow+branch+head); report ONLY new failures and clears, once each; a head-changed repeat IS re-reported.
- **Discipline:** worker claims are unreliable — every cycle is verified against snapshot/analysis/watermark files before delivery; unreadable repos get one short note, never an all-clear. A Merge Review failure that self-clears is a gate working as designed: classify, do not fix.
- **Schedule:** every 2 hours. **Owner:** goal github-actions-failure-watch.

Authorship: Raylene (Juss & Co). Exported 2026-12-02, export wave 4.
