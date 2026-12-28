import { isCoverageWarning } from "./digestRender.js";
import type { ExternalUseProject } from "./types.js";

/** Registration is persistence scope, not a license or permission grant. */
export function registeredDiscoveryId(project: ExternalUseProject, row: unknown): string | null {
  if (!row || typeof row !== "object" || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  return typeof r.id === "string" && r.id.length > 0 &&
    r.slug === project.slug && r.status === "active" && r.repo_provider === "github" &&
    typeof r.repo_identifier === "string" &&
    r.repo_identifier.toLowerCase() === project.repository.toLowerCase() ? r.id : null;
}

export interface DiscoveryScopeReceipt {
  version: 1;
  sourceSha: string | null;
  observedAt: string;
  configured: number;
  eligible: number;
  excluded: number;
  restricted: number;
  nonPublic: number;
  unresolved: number;
  visibilityUnverified: number;
  registrationUnverified: number;
  completed: number;
  registryPersistenceAtomic: false;
}
const exactSha = /^[a-f0-9]{40}$/;
const count = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

export function buildDiscoveryScopeReceipt(input: Omit<DiscoveryScopeReceipt, "version">): DiscoveryScopeReceipt {
  const r = { version: 1 as const, ...input };
  if (!validDiscoveryScope(r)) throw new Error("external_use_scope_inconsistent");
  return r;
}
function validDiscoveryScope(v: unknown): v is DiscoveryScopeReceipt {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  const allowed = ["version","sourceSha","observedAt","configured","eligible","excluded","restricted","nonPublic","unresolved","visibilityUnverified","registrationUnverified","completed","registryPersistenceAtomic"];
  if (Object.keys(r).length !== allowed.length || Object.keys(r).some(k => !allowed.includes(k))) return false;
  return r.version === 1 && r.registryPersistenceAtomic === false && (r.sourceSha === null || (typeof r.sourceSha === "string" && exactSha.test(r.sourceSha))) &&
    typeof r.observedAt === "string" && Number.isFinite(Date.parse(r.observedAt)) &&
    count(r.configured) && count(r.eligible) && count(r.excluded) && count(r.unresolved) && count(r.completed) &&
    count(r.restricted) && count(r.nonPublic) && count(r.visibilityUnverified) && count(r.registrationUnverified) &&
    r.excluded === r.restricted + r.nonPublic && r.unresolved === r.visibilityUnverified + r.registrationUnverified &&
    r.configured === r.eligible + r.excluded + r.unresolved && r.completed <= r.eligible;
}
export interface DiscoveryReceiptProjection {
  state: "unavailable" | "unverified" | "running" | "stale" | "incomplete" | "configured_public_scope_complete";
  deliveryState: string | null;
  scanCompletedAt: string | null;
  scope: DiscoveryScopeReceipt | null;
  sourceMatchesRuntime: boolean;
  portfolioComplete: false;
  licensesVerified: false;
}
export function classifyDiscoveryReceipt(row: unknown, runtimeSha: string | null, now = Date.now()): DiscoveryReceiptProjection {
  const unavailable = { state: "unavailable", deliveryState: null, scanCompletedAt: null, scope: null, sourceMatchesRuntime: false, portfolioComplete: false, licensesVerified: false } as const;
  if (!row || typeof row !== "object" || Array.isArray(row)) return unavailable;
  const r = row as Record<string, unknown>;
  const deliveryState = typeof r.status === "string" && ["sent", "suppressed", "failed", "running"].includes(r.status) ? r.status : null;
  if (!deliveryState) return unavailable;
  const completed = typeof r.completed_at === "string" ? Date.parse(r.completed_at) : NaN;
  const scope = validDiscoveryScope(r.scan_coverage) ? r.scan_coverage : null;
  const observed = scope ? Date.parse(scope.observedAt) : NaN;
  const scanCompletedAt = Number.isFinite(observed) ? new Date(observed).toISOString() : null;
  const sourceMatchesRuntime = Boolean(scope?.sourceSha && runtimeSha && exactSha.test(runtimeSha) && scope.sourceSha === runtimeSha);
  const base = { deliveryState, scanCompletedAt, scope, sourceMatchesRuntime, portfolioComplete:false as const, licensesVerified:false as const };
  if (deliveryState === "running") return { ...base, state: "running" };
  if (!scope || !scanCompletedAt || !sourceMatchesRuntime || !Number.isFinite(now) || !Number.isFinite(completed) || observed > completed || completed > now) return { ...base, state: "unverified" };
  if (now - observed > 2 * 60 * 60 * 1000) return { ...base, state: "stale" };
  // Email outcome is separate from scan coverage. Even a completed scoped scan
  // cannot prove absence across the whole portfolio or prove any license.
  const warnings = r.warnings;
  const sourceCounts = r.source_counts;
  const toolGroups = [/(?:^|[_.])(?:list_forks|get_forks)$/, /(?:^|[_.])search_code$/,
    /(?:^|[_.])(?:search_repositories|search_repos)$/, /(?:^|[_.])(?:deep_search_exa|web_search_advanced_exa|web_search_exa)$/];
  const countedProviders = Boolean(sourceCounts && typeof sourceCounts === "object" && !Array.isArray(sourceCounts) &&
    Object.values(sourceCounts).every(count) && toolGroups.every(re=>Object.keys(sourceCounts).some(key=>re.test(key))));
  const warningsValid = Array.isArray(warnings) && warnings.every(w => typeof w === "string");
  const providerEvidence = countedProviders && warningsValid &&
    warnings.every(w => w.startsWith("project_discovery_excluded:") || !isCoverageWarning(w));
  const complete = scope.configured > 0 && scope.eligible > 0 && scope.unresolved === 0 &&
    scope.completed === scope.eligible && providerEvidence;
  return { ...base, state: complete ? "configured_public_scope_complete" : "incomplete" };
}
