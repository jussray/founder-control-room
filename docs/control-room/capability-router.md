# FCR capability router v1 (2026-12-30 audit)

One intent entry (`src/control-room/capabilityRouter.ts`) routing to existing
products/lanes with honest states. Audited vs main 09fa7c0 + live doors.

| Lane | State | Owner |
|---|---|---|
| make_image / make_video / make_game / make_site | wired (doors live 200) | make-image / make-video- / sync-party-game / jussray |
| make_app / outsource / outreach / reason / plan / explain / customer_signal | exists in code | founder-control-room |
| govern | live (/version gitSha = main witnessed) | founder-control-room |
| teach | missing, named | — |

Rules: outreach/publish/payment/outsource = founder tap; missing = not_built,
never fake success; generation stays with owning products until inline lanes
are built and witnessed.
