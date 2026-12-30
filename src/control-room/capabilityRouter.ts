// FCR capability router v1 — one intent entry, honest states, founder tap gates.
// Routes to existing products/lanes; never fakes success. Not-built is named.
export const CAPABILITY_ROUTER_VERSION = 'fcr/capability-router@v1' as const;

export type CapabilityId =
  | 'make_image' | 'make_video' | 'make_game' | 'make_site' | 'make_app'
  | 'outsource' | 'outreach' | 'reason' | 'plan' | 'explain' | 'teach'
  | 'govern' | 'customer_signal';

export type CapabilityState = 'live' | 'wired' | 'exists' | 'missing';

export interface CapabilityLane {
  id: CapabilityId;
  state: CapabilityState;
  /** Existing product/repo that owns execution, if any. */
  owner: string;
  /** Live door, only when witnessed 200. */
  door?: string;
  /** Founder tap required before this lane acts outward. */
  founderTap: boolean;
  note: string;
}

// States audited 2026-12-30 against FCR main 09fa7c0 + live doors (see docs).
export const CAPABILITY_LANES: readonly CapabilityLane[] = Object.freeze([
  { id: 'make_image', state: 'wired', owner: 'make-image', door: 'https://makeimage.jussco.company/', founderTap: false, note: 'FCR mediaRouter policy exists (src/lib/mediaRouter.ts); generation owned by make-image, door live 200; FCR does not generate inline yet.' },
  { id: 'make_video', state: 'wired', owner: 'make-video-', door: 'https://makevideo.jussco.company/', founderTap: false, note: 'Door live 200; FCR routes, make-video- renders. No inline render claim.' },
  { id: 'make_game', state: 'wired', owner: 'sync-party-game', door: 'https://games.jussco.company/', founderTap: false, note: 'Games hub live 200; new-game build lane is repo work, not one-click FCR generation.' },
  { id: 'make_site', state: 'wired', owner: 'jussray', door: 'https://www.jussco.company/', founderTap: false, note: 'Company site live; FCR governs carriers, site repo owns pages.' },
  { id: 'make_app', state: 'exists', owner: 'founder-control-room', founderTap: true, note: 'Missions route + approvals/evidence exist in code; stranger idea-to-deployed-app is NOT live. Named, not faked.' },
  { id: 'outsource', state: 'exists', owner: 'founder-control-room', founderTap: true, note: 'Delegate-lane contracts exist; external outsourcing dispatch requires founder tap per engagement.' },
  { id: 'outreach', state: 'exists', owner: 'founder-control-room', founderTap: true, note: 'Draft-only by law: FCR prepares, founder tap sends. Never auto-sends.' },
  { id: 'reason', state: 'exists', owner: 'founder-control-room', founderTap: false, note: 'ultrathinkSharedReasoning + governed attempt loop in code.' },
  { id: 'plan', state: 'exists', owner: 'founder-control-room', founderTap: false, note: 'Missions + capability plan contract (juss-v10/capability-plan@v1 on /version).' },
  { id: 'explain', state: 'exists', owner: 'founder-control-room', founderTap: false, note: 'Evidence/receipt surfaces explain claims with proof state.' },
  { id: 'teach', state: 'missing', owner: 'founder-control-room', founderTap: false, note: 'No dedicated teach lane in code yet; explain lane covers interim. Missing named plainly.' },
  { id: 'govern', state: 'live', owner: 'founder-control-room', door: 'https://foundercontrolroom.org/', founderTap: false, note: 'Agents/approvals/evidence/gates live; /version gitSha witnessed = main.' },
  { id: 'customer_signal', state: 'exists', owner: 'founder-control-room', founderTap: true, note: 'Customer-signal contract + suggester in PR #1458; ingestion endpoint staged. Founder tap always.' },
]);

export interface CapabilityIntent { capability: CapabilityId; summary: string; }
export interface CapabilityRoute {
  version: typeof CAPABILITY_ROUTER_VERSION;
  capability: CapabilityId;
  state: CapabilityState;
  owner: string;
  door?: string;
  action: 'open_door' | 'delegate_lane' | 'founder_tap' | 'not_built';
  honest: string;
}

export function routeCapability(intent: CapabilityIntent): CapabilityRoute {
  const lane = CAPABILITY_LANES.find((l) => l.id === intent.capability);
  if (!lane) throw new Error(`unknown capability: ${intent.capability}`);
  if (!intent.summary.trim()) throw new Error('summary required');
  const action = lane.state === 'missing' ? 'not_built'
    : lane.founderTap ? 'founder_tap'
    : lane.door ? 'open_door' : 'delegate_lane';
  return {
    version: CAPABILITY_ROUTER_VERSION, capability: lane.id, state: lane.state,
    owner: lane.owner, door: lane.door, action,
    honest: lane.state === 'missing'
      ? `${lane.id} is not built yet. ${lane.note}`
      : `${lane.id} routes to ${lane.owner} (${lane.state}). ${lane.note}`,
  };
}
