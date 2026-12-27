/** Founder-only recorded verification evidence. Provider observations and authenticated inbound packets are distinct. */
const repo = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i;
const sha = /^[0-9a-f]{40}$/i;
const digest = /^[0-9a-f]{64}$/i;
const MAX_ROWS = 1000;
const MAX_SKEW_MS = 5 * 60_000;
type Row = Record<string, unknown>;
function record(value: unknown): Row | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
}
function int(value: unknown): value is number { return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0; }
function text(value: unknown): value is string { return typeof value === 'string' && value.trim().length > 0; }
function millis(value: unknown): number { return typeof value === 'string' ? Date.parse(value) : NaN; }
export function readProgressScope(rows: unknown, exactCount: unknown) {
  if (!Array.isArray(rows) || !int(exactCount) || rows.length !== exactCount || rows.length > MAX_ROWS) throw new Error('scope_incomplete');
  const projects = new Map<string, { identifier: string; cadence: number | null }>();
  const identities = new Set<string>();
  for (const raw of rows) {
    const r = record(raw);
    if (!r || !text(r.id) || r.repo_provider !== 'github' || !text(r.repo_identifier) || !repo.test(r.repo_identifier)) throw new Error('scope_invalid');
    const identifier = r.repo_identifier.toLowerCase();
    // Deliberately restricted private ops is never included in the receipt read.
    if (identifier === 'jussray/jbh-private') continue;
    if (projects.has(r.id) || identities.has(identifier)) throw new Error('scope_ambiguous');
    identities.add(identifier);
    const cadence = r.verification_cadence_minutes;
    projects.set(r.id, {identifier, cadence: int(cadence) && cadence > 0 && cadence <= 1440 ? cadence : null});
  }
  return projects;
}
export function summarizePortfolioProgress(scope: ReturnType<typeof readProgressScope>, rows: unknown, count: unknown, now = Date.now()) {
  if (!Array.isArray(rows) || !int(count) || count < rows.length || rows.length > MAX_ROWS || !Number.isFinite(now)) throw new Error('receipts_incomplete');
  const complete = count === rows.length;
  const newest = new Map<string, Row>();
  const ambiguous = new Set<string>();
  let prior = Infinity;
  for (const raw of rows) {
    const r = record(raw);
    if (!r || !text(r.project_id) || !scope.has(r.project_id)) throw new Error('receipt_scope_mismatch');
    const received = millis(r.received_at);
    if (!Number.isFinite(received) || received > prior) throw new Error('receipt_order_invalid');
    prior = received;
    const existing = newest.get(r.project_id);
    if (!existing) newest.set(r.project_id, r);
    else if (millis(existing.received_at) === received) ambiguous.add(r.project_id);
  }
  let activeScanPassed = 0, activeScanAttention = 0, activeScanPendingFinalization = 0, packetWarning = 0, packetFailed = 0;
  for (const [id, project] of scope) {
    const r = newest.get(id);
    if (!r || ambiguous.has(id) || (!complete && millis(r.received_at) === prior) || project.cadence === null) continue;
    const received = millis(r.received_at), scanned = millis(r.scanned_at);
    const ageLimit = Math.max(15, project.cadence * 2) * 60_000;
    const runner = record(r.runner);
    if (r.repository_provider !== 'github' || !text(r.repository_identifier) || r.repository_identifier.toLowerCase() !== project.identifier ||
        r.signature_verified !== true || !text(r.branch) || !text(r.commit_sha) || !sha.test(r.commit_sha) ||
        !text(r.manifest_hash) || !digest.test(r.manifest_hash) || !text(r.source) || !['active_scan','repo_ping'].includes(r.source) ||
        !runner || (Object.hasOwn(runner,'mode') && typeof runner.mode !== 'string') ||
        (typeof runner.mode === 'string' && runner.mode.startsWith('preview_branch_')) ||
        !Number.isFinite(scanned) || scanned > received + MAX_SKEW_MS || received > now || scanned > now ||
        now - scanned > ageLimit || now - received > ageLimit) continue;
    if (r.source === 'active_scan') {
      // The storage service marks its provider inspection signature_verified=true;
      // that is NOT an HMAC packet. Its effective recorded outcome is finalization-bound.
      if (runner.provider !== 'github' || runner.mode !== 'control-room-active-scan' ||
          !text(runner.source_scan_status) || !['passed','warning','failed'].includes(runner.source_scan_status)) continue;
      const source = runner.source_scan_status;
      if (runner.resolution_complete === false) {
        if (r.overall_status !== (source === 'failed' ? 'failed' : 'warning')) continue;
        activeScanAttention++; activeScanPendingFinalization++;
      } else if (runner.resolution_complete === true && int(runner.unresolved_finding_count)) {
        const effective = source === 'failed' ? 'failed' : source === 'warning' || runner.unresolved_finding_count > 0 ? 'warning' : 'passed';
        if (runner.effective_status !== effective || r.overall_status !== effective) continue;
        if (effective === 'passed') activeScanPassed++; else activeScanAttention++;
      }
    } else if (r.source === 'repo_ping') {
      // The raw-body HMAC ingest persists a sanitized runner (no mode), a delivery
      // identity, and never a passed outcome on self-reported packet coverage.
      if (!text(r.delivery_id) || !text(runner.provider) || Object.hasOwn(runner,'mode')) continue;
      if (r.overall_status === 'warning') packetWarning++;
      else if (r.overall_status === 'failed') packetFailed++;
    }
  }
  const activeScanObserved = activeScanPassed + activeScanAttention;
  const authenticatedPackets = packetWarning + packetFailed;
  const observed = activeScanObserved + authenticatedPackets;
  return {
    schema:'fcr/portfolio-progress@2', observedAt:new Date(now).toISOString(),
    scope:'verification_enabled_registered_github_repositories', registered:scope.size, completePortfolioInventory:false,
    audit:{state:complete ? 'observed' : 'partial', freshRecorded:observed, activeScanObserved, activeScanPassed, activeScanAttention, activeScanPendingFinalization, authenticatedPackets, packetWarning, packetFailed, unknown:scope.size-observed, skipped:null, receiptReadComplete:complete},
    exactMainCi:{state:'unknown', passed:null, failed:null, skipped:null, pending:null},
    deployment:{state:'unknown', verified:null}, runtime:{state:'unknown', verified:null},
    releaseAuthority:false,
  } as const;
}
