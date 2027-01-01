/**
 * Lane D standards (2026-12-31): deploy-stranding sentinel, verified-receipt
 * social/news/gossip sync, entitlement take-back, exclusive-graphics pilot.
 * Pure functions only: no network, no switches, no publishing. A mismatch is
 * reported, never smoothed over; publishing stays founder-tap bound.
 */
export const LANE_D_STANDARDS_VERSION = 'fcr/lane-d-standards@v1' as const;

export type DeployState = 'LIVE_CURRENT' | 'STRANDED' | 'UNKNOWN';

export interface DeployWitness {
  liveSha?: string | null;
  mainSha?: string | null;
  /** Minutes main has been ahead of live, when known. */
  strandedMinutes?: number;
}

export interface DeployVerdict {
  state: DeployState;
  /** True only when live bytes are witnessed at main. Merged is not deployed. */
  mayClaimDeployed: boolean;
  alert: boolean;
  reason: string;
}

const SHA_RE = /^[0-9a-f]{40}$/i;

export function evaluateDeployStranding(w: DeployWitness): DeployVerdict {
  const live = (w.liveSha ?? '').trim().toLowerCase();
  const main = (w.mainSha ?? '').trim().toLowerCase();
  if (!SHA_RE.test(live) || !SHA_RE.test(main)) {
    return { state: 'UNKNOWN', mayClaimDeployed: false, alert: true, reason: 'live or main SHA missing/invalid; deployment unproven' };
  }
  if (live === main) {
    return { state: 'LIVE_CURRENT', mayClaimDeployed: true, alert: false, reason: 'live SHA matches main' };
  }
  const mins = typeof w.strandedMinutes === 'number' ? ` for ${Math.round(w.strandedMinutes)}m` : '';
  return { state: 'STRANDED', mayClaimDeployed: false, alert: true, reason: `live ${live.slice(0, 8)} != main ${main.slice(0, 8)}${mins}; merged is not deployed` };
}

/** Validate the existing company Worker's source-only evidence contract.
 * A structurally valid source observation never establishes deployment or launch. */
export function validatePublicEvidence(status: number, body: unknown): { ok: boolean; reason: string } {
  if (status !== 200) return { ok: false, reason: `evidence endpoint status ${status}, expected 200` };
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return { ok: false, reason: 'evidence body is not an object' };
  const b = body as Record<string, unknown>;
  const date = (v: unknown): boolean => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
  if (b.schema !== 'jussco/public-evidence@v1' || !date(b.observedAt)) return { ok: false, reason: 'source evidence schema or observation timestamp invalid' };
  if (b.limitation !== 'Public source commits only. Not deployment, availability, purchase, or launch verification.') return { ok: false, reason: 'source-only limitation missing or changed' };
  if (!Array.isArray(b.sources) || b.sources.length === 0) return { ok: false, reason: 'no observed source commits' };
  const seen = new Set<string>();
  for (const item of b.sources) {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return { ok: false, reason: 'invalid source observation' };
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string' || !row.name.trim() || typeof row.repo !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(row.repo) ||
        typeof row.sha !== 'string' || !SHA_RE.test(row.sha) || !date(row.committedAt) || row.kind !== 'public_source_commit_only') {
      return { ok: false, reason: 'source identity, full SHA, timestamp or evidence kind invalid' };
    }
    const key = row.repo.toLowerCase();
    if (seen.has(key)) return { ok: false, reason: 'duplicate source repository' };
    seen.add(key);
  }
  return { ok: true, reason: 'source-only contract satisfied; deployment, coverage and launch unproven' };
}

export type ReceiptStatus = 'VERIFIED' | 'INFERRED' | 'UNKNOWN' | 'BLOCKED';

export interface ReceiptPost {
  channel: 'social' | 'news' | 'gossip';
  status: ReceiptStatus;
  /** Exact content hash the founder tap binds to. */
  contentHash?: string;
  /** Hash on the founder approval, when given. */
  approvedHash?: string;
  liveWitnessUrl?: string;
  /** Single money door every post routes to. */
  moneyDoorUrl?: string;
  mediaViewed?: boolean;
}

export interface ReceiptVerdict {
  mayDraft: boolean;
  mayPublish: boolean;
  blockers: string[];
}

/** Same post standards for her, the projects, and the works. Draft freely;
 *  publish only from a VERIFIED receipt with exact-hash founder tap. */
export function evaluateReceiptPost(p: ReceiptPost): ReceiptVerdict {
  const blockers: string[] = [];
  if (p.status !== 'VERIFIED') blockers.push(`receipt status ${p.status} is not VERIFIED`);
  if (!p.contentHash) blockers.push('missing exact content hash');
  if (!p.liveWitnessUrl) blockers.push('missing live witness URL');
  if (!p.moneyDoorUrl) blockers.push('missing single money door');
  if (p.mediaViewed !== true) blockers.push('media not viewed (Media View Gate)');
  if (!p.approvedHash) blockers.push('no founder tap on this exact hash');
  else if (p.contentHash && p.approvedHash !== p.contentHash) blockers.push('approved hash != content hash; changed content needs a new tap');
  return { mayDraft: true, mayPublish: blockers.length === 0, blockers };
}

export type ActorKind = 'founder' | 'publisher' | 'paid' | 'intro_1' | 'none';

export interface AccessVerdict {
  allowed: boolean;
  reason: string;
}

/** Take-back / kill switch is external-only: it stops unpaid external use,
 *  never the founder, her publishers, or a crisis path. Fail closed. */
export function evaluateEntitlementAccess(
  actor: ActorKind,
  opts: { killSwitchOn?: boolean; crisisPath?: boolean; expired?: boolean } = {},
): AccessVerdict {
  if (opts.crisisPath) return { allowed: true, reason: 'crisis path is never gated' };
  if (actor === 'founder' || actor === 'publisher') return { allowed: true, reason: 'founder/publisher exempt from external take-back' };
  if (opts.killSwitchOn) return { allowed: false, reason: 'kill switch on: external use off' };
  if (actor === 'paid' || actor === 'intro_1') {
    return opts.expired
      ? { allowed: false, reason: 'entitlement expired; route through the proper door' }
      : { allowed: true, reason: 'entitled through the proper channel' };
  }
  return { allowed: false, reason: 'no unpaid use of any piece; route through the $1 intro / paid door' };
}

/** Exclusive-graphics pilot: one pilot per genre, Ray's eye, then batch.
 *  Original worlds only; each product keeps its own face. */
export const GRAPHICS_PILOT = Object.freeze({
  version: 'fcr/graphics-pilot@v1',
  genres: Object.freeze(['cinema-people', 'editorial-news', 'gossip-readable', 'product-hero', 'game-world', 'luxury-hair']),
  rules: Object.freeze([
    'pilot-first: one pilot per genre, founder eye before any batch',
    'media viewed at exact final file before publish (Media View Gate)',
    'original/exclusive visuals; never copy a competitor asset or pose a reference person as the founder',
    'per-product face: mermaid-lake is jussco pages only, other products keep their own face',
    'readable over glass: text never blocked by background or motion',
    'truly animated video: subject moves; static image plus zoom/pan fails',
    'exact-hash founder tap before posting; changed media needs a new tap',
  ]),
});
