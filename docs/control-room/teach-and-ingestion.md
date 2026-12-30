# FCR teach lane + signal ingestion (2026-12-30)

Closes the two named gaps from the FCR full audit (13 lanes: live 1,
wired 4, exists 7, missing 1 teach; customer-signal ingestion staged).

- **Teach** (`src/control-room/teachLane.ts`): lesson plan -> explain ->
  practice -> check understanding. Routes to existing owners: FCR plan/
  explain lanes, Chief tutoring dialogue, StoryEngine narrative practice.
  State after landing: **exists** (code), not live-taught to strangers.
  Publishing a lesson outward = founder tap. Check scores honestly;
  below threshold re-explains, never fake-passes.
- **Ingestion** (`src/control-room/signalIngestion.ts` +
  `src/app/api/control-room/signals/route.ts`): aggregate customer-signal
  v1 only (contract PR #1458 — this carrier stacks on it). PII/content
  keys reject whole. **Fail-closed 503** until founder arms
  `CONTROL_ROOM_SIGNAL_INGESTION_ARMED=true`; arming is her switch.
  Returns aggregate cards + founder-tap suggestions; no persistence and
  no customer-account action claimed. Company emitter (#213) points at
  this door once armed + deployed; Space feed = `spaceFeed()` shape.

Updated counts once merged: live 1, wired 4, exists 8, missing 0.
Live teach/ingestion claims wait for deploy + witnessed signal.

Entitlement law (Ray 2026-12-30): no unpaid use of any piece; free tier
routes through active $1-intro entitlement only, proper channels;
`entitlementGate.ts` fail-closed, guard tests prove unpaid denied.
No sauce/internals in events or Space cards.
