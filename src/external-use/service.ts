import { createHash, randomUUID } from "node:crypto";
import type { ProjectEmailBinding } from "../worker/projectEmail.js";
import {
  EXTERNAL_USE_DIGEST_RECIPIENT,
  EXTERNAL_USE_EMAIL_OUTCOME_UNKNOWN,
  retryExternalUseDigest,
  sendExternalUseDigest,
} from "./digestDelivery.js";
export { EXTERNAL_USE_DIGEST_RECIPIENT } from "./digestDelivery.js";
import { shouldSuppressEmptyDigest } from "./digestHeartbeat.js";
import { affirmativeSearchEnvelope, inspectSearchCoverage, runCoverageOperation } from "./providerCoverage.js";
import { inspectPublicRepository, publicDiscoveryExclusion, restrictedPublicDiscoveryTarget } from "./publicRepository.js";
import { scanPublicForks } from "./publicForks.js";
import { registeredDiscoveryId, buildDiscoveryScopeReceipt, type DiscoveryScopeReceipt } from "./discoveryScope.js";
import { BUILD_GIT_SHA } from "../worker/buildIdentity.js";
import { planEvidenceRefresh } from "./evidenceRefresh.js";
import { countNewListedFindings } from "./digestWindow.js";
import { PORTFOLIO_PROJECTS } from "../config/portfolio.js";
import { supabase } from "../lib/supabaseClient.js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { McpHub } from "../mcp/hub.js";
import type { McpToolDefinition } from "../mcp/types.js";
import {
  extractExternalUseCandidates,
  normalizeExternalUse,
} from "./normalize.js";
import { renderSubject, renderText, renderHtml, toUseFinding, isCoverageWarning, type DigestInput } from "./digestRender.js";
import type {
  ExternalUseCandidate,
  ExternalUseClassification,
  ExternalUseDigestItem,
  ExternalUseDiscoverySummary,
  ExternalUseProject,
  ExternalUseProjectCoverage,
  ExternalUseSource,
} from "./types.js";

const MAX_DIGEST_ITEMS = 200;
const RESEND_TIMEOUT_MS = 15_000;

interface PersistResult {
  inserted: number;
  refreshed: number;
}

interface ScanResult {
  candidates: ExternalUseCandidate[];
  sourceCounts: Record<string, number>;
  warnings: string[];
}

interface DigestReservation {
  id: string;
  digestHour: string;
  attemptCount: number;
}

interface ExistingDiscoveryRow {
  id: unknown;
  evidence_hash: unknown;
  classification: unknown;
  confidence: unknown;
  source: unknown;
  last_seen_at: unknown;
}

interface DigestDiscoveryRow {
  source_tool: unknown;
  id: unknown;
  project_id: unknown;
  title: unknown;
  evidence_url: unknown;
  evidence_summary: unknown;
  external_owner: unknown;
  classification: unknown;
  confidence: unknown;
  who_text: unknown;
  what_text: unknown;
  where_text: unknown;
  when_text: unknown;
  why_text: unknown;
  how_text: unknown;
  first_seen_at: unknown;
  last_seen_at: unknown;
}

interface DigestProjectRow {
  id: unknown;
  name: unknown;
  repo_identifier: unknown;
}

interface ExistingDigestRow {
  id: unknown;
  digest_hour: unknown;
  status: unknown;
  started_at: unknown;
  updated_at: unknown;
  attempt_count: unknown;
  error_code: unknown;
}

function errorCode(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return createHash("sha256").update(message).digest("hex").slice(0, 16);
}

function asProperties(tool: McpToolDefinition): Record<string, unknown> {
  const schema = tool.inputSchema;
  if (!schema || typeof schema !== "object") return {};
  const properties = schema.properties;
  return properties && typeof properties === "object" && !Array.isArray(properties)
    ? properties as Record<string, unknown>
    : {};
}

function setFirstSupported(
  args: Record<string, unknown>,
  properties: Record<string, unknown>,
  names: readonly string[],
  value: unknown,
): boolean {
  const key = names.find((name) => Object.hasOwn(properties, name));
  if (!key) return false;
  args[key] = value;
  return true;
}

function searchArguments(tool: McpToolDefinition, query: string): Record<string, unknown> {
  const properties = asProperties(tool);
  const args: Record<string, unknown> = {};
  const queryAssigned = setFirstSupported(
    args,
    properties,
    ["query", "q", "search_query", "searchQuery"],
    query,
  );
  if (!queryAssigned) args.query = query;

  setFirstSupported(
    args,
    properties,
    ["num_results", "numResults", "limit", "per_page", "perPage"],
    10,
  );
  setFirstSupported(args, properties, ["include_text", "includeText"], true);
  return args;
}

function forkArguments(tool: McpToolDefinition, repository: string): Record<string, unknown> {
  const [owner, repo] = repository.split("/");
  const properties = asProperties(tool);
  const args: Record<string, unknown> = {};
  if (!setFirstSupported(args, properties, ["owner"], owner)) args.owner = owner;
  if (!setFirstSupported(args, properties, ["repo", "repository"], repo)) args.repo = repo;
  setFirstSupported(args, properties, ["limit", "per_page", "perPage"], 100);
  return args;
}

function findTool(
  tools: McpToolDefinition[],
  preferredNames: readonly string[],
): McpToolDefinition | undefined {
  for (const preferred of preferredNames) {
    const exact = tools.find((tool) => tool.name === preferred);
    if (exact) return exact;
    const namespaced = tools.find(
      (tool) => tool.name.endsWith(`_${preferred}`) || tool.name.endsWith(`.${preferred}`),
    );
    if (namespaced) return namespaced;
  }
  return undefined;
}

async function invokeSearch(options: {
  hub: McpHub;
  serverId: string;
  project: ExternalUseProject;
  source: ExternalUseSource;
  tool: McpToolDefinition;
  query: string;
  args?: Record<string, unknown>;
  warnings: string[];
}): Promise<ExternalUseCandidate[]> {
  const args = options.args ?? searchArguments(options.tool, options.query);
  const invocation = await options.hub.invoke({
    serverId: options.serverId,
    projectId: options.project.slug,
    toolName: options.tool.name,
    arguments: args,
  });

  const coverage = inspectSearchCoverage(invocation.result);
  if (coverage.error) throw new Error("MCP tool reported error");
  const limit = [args.limit,args.per_page,args.perPage,args.num_results,args.numResults].find(value=>typeof value === "number");
  const provider = options.serverId === "github" ? "github" : "exa";
  const envelope = affirmativeSearchEnvelope(provider, options.tool.name, invocation.result, typeof limit === "number" ? limit : undefined);
  if (!envelope.recognized || !envelope.complete) {
    options.warnings.push(`${options.serverId}_mcp_result_unverified:${options.tool.name}`);
  }
  if (coverage.partial) options.warnings.push(`${options.serverId}_mcp_incomplete_results:${options.tool.name}`);
  if (!envelope.recognized) throw new Error("MCP tool result envelope unverified");
  return extractExternalUseCandidates({
    result: invocation.result,
    project: options.project,
    source: options.source,
    sourceTool: options.tool.name,
    discoveryQuery: options.query,
  });
}

async function scanGitHubMcp(
  hub: McpHub,
  project: ExternalUseProject,
  retryBudget: Set<"github" | "exa">,
): Promise<ScanResult> {
  const candidates: ExternalUseCandidate[] = [];
  const warnings: string[] = [];
  const sourceCounts: Record<string, number> = {};

  const capabilities = await runCoverageOperation("github", "discover", warnings,
    () => hub.discoverCapabilities("github", project.slug), retryBudget);
  if (!capabilities) return { candidates, sourceCounts, warnings };
  const forksTool = findTool(capabilities.tools, ["list_forks", "get_forks"]);
  const codeTool = findTool(capabilities.tools, ["search_code"]);
  const repoTool = findTool(capabilities.tools, ["search_repositories", "search_repos"]);
  if (!forksTool && !codeTool && !repoTool) {
    warnings.push("github_mcp_no_supported_search_tool");
  } else {
    if (!forksTool) warnings.push("github_mcp_missing_capability:forks");
    if (!codeTool) warnings.push("github_mcp_missing_capability:code");
    if (!repoTool) warnings.push("github_mcp_missing_capability:repositories");
  }
  const search = async (operation: string, tool: McpToolDefinition | undefined, query: string, args?: Record<string, unknown>) => {
    if (!tool) return;
    const found = await runCoverageOperation("github", operation, warnings, () => invokeSearch({
      hub, serverId: "github", project, source: "github_mcp", tool, query, args, warnings,
    }));
    if (found === undefined) return;
    candidates.push(...found);
    sourceCounts[tool.name] = (sourceCounts[tool.name] ?? 0) + found.length;
  };
  if (forksTool) await search("forks", forksTool, `forks of ${project.repository}`, forkArguments(forksTool, project.repository));
  await search("code", codeTool, `"github.com/${project.repository}" -user:jussray`);
  const repoName = project.repository.split("/")[1] ?? project.repository;
  await search("repositories", repoTool, `"${repoName}" -user:jussray`);

  return { candidates, sourceCounts, warnings };
}

async function scanExaMcp(
  hub: McpHub,
  project: ExternalUseProject,
  retryBudget: Set<"github" | "exa">,
): Promise<ScanResult> {
  const warnings: string[] = [];
  const sourceCounts: Record<string, number> = {};
  const capabilities = await runCoverageOperation("exa", "discover", warnings,
    () => hub.discoverCapabilities("exa", project.slug), retryBudget);
  if (!capabilities) return { candidates: [], sourceCounts, warnings };
  const tool = findTool(capabilities.tools, [
    "deep_search_exa",
    "web_search_advanced_exa",
    "web_search_exa",
  ]);
  if (!tool) {
    warnings.push("exa_mcp_no_supported_search_tool");
    return { candidates: [], sourceCounts, warnings };
  }
  const query = [
    "Find public repositories, packages, websites, deployments, documentation, or products",
    `that explicitly reference, fork, copy, adapt, remix, depend on, or derive from https://github.com/${project.repository}.`,
    "Look for attributable uses in README files, package manifests, skill listings, product documentation and public source links. Report specific source paths or license statements only if the evidence provides them.",
    "Exclude the canonical repository and every jussray-owned result.",
    "Return evidence URLs and concise relationship summaries. Do not infer private use without public evidence.",
  ].join(" ");
  const candidates = await runCoverageOperation("exa", "search", warnings, () => invokeSearch({
    hub, serverId: "exa", project, source: "exa_mcp", tool, query, warnings,
  }));
  if (candidates !== undefined) sourceCounts[tool.name] = candidates.length;
  return { candidates: candidates ?? [], sourceCounts, warnings };
}

function mergeCandidates(project: ExternalUseProject, candidates: ExternalUseCandidate[]): ExternalUseCandidate[] {
  const merged = new Map<string, ExternalUseCandidate>();
  for (const candidate of candidates) {
    const key = `${candidate.evidenceUrl.toLowerCase()}|${candidate.externalRepository?.toLowerCase() ?? ""}`;
    const previous = merged.get(key);
    if (!previous || normalizeExternalUse(project, candidate).confidence > normalizeExternalUse(project, previous).confidence || (normalizeExternalUse(project, candidate).confidence === normalizeExternalUse(project, previous).confidence && candidate.evidenceSummary.length > previous.evidenceSummary.length)) {
      merged.set(key, candidate);
    }
  }
  return [...merged.values()].slice(0, 150);
}

async function projectUuid(project: ExternalUseProject, client: SupabaseClient = supabase): Promise<string> {
  const { data, error } = await client
    .from("projects")
    .select("id,slug,repo_identifier,status,repo_provider")
    .eq("slug", project.slug)
    .maybeSingle();
  const projectId = error ? null : registeredDiscoveryId(project, data);
  if (!projectId) throw new Error("external_use_exact_registration_unverified");
  return projectId;
}

async function persistCandidates(
  project: ExternalUseProject,
  candidates: ExternalUseCandidate[],
  expectedProjectId: string,
  client: SupabaseClient = supabase,
): Promise<PersistResult> {
  const projectId = await projectUuid(project, client);
  if (projectId !== expectedProjectId) throw new Error("external_use_registration_changed");
  if (!candidates.length) return { inserted: 0, refreshed: 0 };
  const normalized = candidates.map((candidate) => normalizeExternalUse(project, candidate));
  const hashes = normalized.map((candidate) => candidate.evidenceHash);
  const { data: existingRows, error: existingError } = await client
    .from("external_code_use_discoveries")
    .select("id,evidence_hash,classification,confidence,source,last_seen_at")
    .eq("project_id", projectId)
    .in("evidence_hash", hashes);
  if (existingError) {
    throw new Error(`external_use_existing_read_failed:${existingError.message}`);
  }

  const existingByHash = new Map(
    ((existingRows ?? []) as ExistingDiscoveryRow[]).map((row) => [
      String(row.evidence_hash),
      row,
    ] as const),
  );
  const newRows = normalized
    .filter((candidate) => !existingByHash.has(candidate.evidenceHash))
    .map((candidate) => ({
      id: randomUUID(),
      project_id: projectId,
      source: candidate.source,
      source_tool: candidate.sourceTool,
      evidence_url: candidate.evidenceUrl,
      external_owner: candidate.externalOwner ?? null,
      external_repository: candidate.externalRepository ?? null,
      title: candidate.title,
      evidence_summary: candidate.evidenceSummary,
      discovery_query: candidate.discoveryQuery,
      evidence_hash: candidate.evidenceHash,
      classification: candidate.classification,
      confidence: candidate.confidence,
      who_text: candidate.fiveWOneH.who,
      what_text: candidate.fiveWOneH.what,
      where_text: candidate.fiveWOneH.where,
      when_text: candidate.fiveWOneH.when,
      why_text: candidate.fiveWOneH.why,
      how_text: candidate.fiveWOneH.how,
      first_seen_at: candidate.observedAt,
      last_seen_at: candidate.observedAt,
    }));

  if (newRows.length) {
    const { error } = await client.from("external_code_use_discoveries").insert(newRows);
    if (error) throw new Error(`external_use_insert_failed:${error.message}`);
  }

  const refreshes = normalized.filter((candidate) => existingByHash.has(candidate.evidenceHash));
  const refreshResults = await Promise.all(refreshes.map(async (candidate) => {
    const row = existingByHash.get(candidate.evidenceHash);
    if (!row) return false;
    const existing = {
      classification: String(row.classification),
      confidence: typeof row.confidence === "number" || typeof row.confidence === "string" && row.confidence.trim() !== "" ? Number(row.confidence) : NaN,
      source: String(row.source),
      lastSeenAt: String(row.last_seen_at),
    };
    const decision = planEvidenceRefresh(existing, candidate);
    if (decision === "skip") return false;
    const changes = decision === "touch" ? { last_seen_at: candidate.observedAt } : {
        source: candidate.source,
        source_tool: candidate.sourceTool,
        evidence_url: candidate.evidenceUrl,
        external_owner: candidate.externalOwner ?? null,
        external_repository: candidate.externalRepository ?? null,
        title: candidate.title,
        evidence_summary: candidate.evidenceSummary,
        discovery_query: candidate.discoveryQuery,
        classification: candidate.classification,
        confidence: candidate.confidence,
        who_text: candidate.fiveWOneH.who,
        what_text: candidate.fiveWOneH.what,
        where_text: candidate.fiveWOneH.where,
        when_text: candidate.fiveWOneH.when,
        why_text: candidate.fiveWOneH.why,
        how_text: candidate.fiveWOneH.how,
        last_seen_at: candidate.observedAt,
    };
    // Compare the observed row version before replacing evidence. Concurrent
    // founder decisions or stronger observations must not be overwritten.
    const { data, error } = await client
      .from("external_code_use_discoveries")
      .update(changes)
      .eq("id", String(row.id))
      .eq("classification", existing.classification)
      .eq("source", existing.source)
      .eq("confidence", existing.confidence)
      .eq("last_seen_at", existing.lastSeenAt)
      .select("id");
    if (error) throw new Error(`external_use_refresh_failed:${error.message}`);
    if (!data || data.length !== 1) throw new Error("external_use_refresh_conflict");
    return true;
  }));

  return { inserted: newRows.length, refreshed: refreshResults.filter(Boolean).length };
}

export async function runExternalUseDiscoveryCycle(
  hub = new McpHub(),
  client: SupabaseClient = supabase,
): Promise<ExternalUseDiscoverySummary> {
  const retryBudget = new Set<"github" | "exa">();
  const projectCoverage: ExternalUseProjectCoverage[] = [];
  let eligible = 0;
  let restricted = 0, nonPublic = 0, registryUnverified = 0, visibilityUnverified = 0;
  const summary: ExternalUseDiscoverySummary = {
    projectCoverage,
    scannedProjects: 0,
    completedProjects: 0,
    failedProjects: [],
    excludedProjects: 0,
    discoveredCandidates: 0,
    inserted: 0,
    refreshed: 0,
    sourceCounts: {},
    warnings: [],
  };

  for (const project of PORTFOLIO_PROJECTS) {
    if (project.status !== "active") continue;
    const target: ExternalUseProject = {
      slug: project.slug,
      name: project.name,
      repository: project.repository,
    };
    summary.scannedProjects += 1;

    // Explicitly restricted identifiers never leave this process.
    if (restrictedPublicDiscoveryTarget(target.repository)) {
      restricted += 1;
      summary.excludedProjects = (summary.excludedProjects ?? 0) + 1;
      const warning = "project_discovery_excluded:" + project.slug + ":restricted";
      summary.warnings.push(warning);
      projectCoverage.push({ repository: target.repository, completed: false, exclusion: "restricted", sourceCounts: {}, warnings: [warning] });
      continue;
    }
    // An exact active registry match is required before external providers see
    // the public repository identifier; registry drift is incomplete, not zero.
    let expectedProjectId: string;
    try {
      expectedProjectId = await projectUuid(target, client);
    } catch {
      registryUnverified += 1;
      const warning = "project_registration_unverified:" + project.slug;
      summary.failedProjects.push(project.slug);
      summary.warnings.push(warning, "project_incomplete:" + project.slug);
      projectCoverage.push({repository: target.repository, completed: false, sourceCounts: {}, warnings: [warning]});
      continue;
    }
    // Public visibility must be independently established before either provider
    // receives a repository identifier. A 404 is not evidence of no usage.
    const visibility = await inspectPublicRepository(target.repository);
    if (visibility.status !== "public") {
      const warning = "project_public_visibility_unverified:" + project.slug + ":" + visibility.reason;
      const exclusion = publicDiscoveryExclusion(visibility);
      if (exclusion) {
        if (exclusion === "restricted") restricted += 1;
        else nonPublic += 1;
        summary.excludedProjects = (summary.excludedProjects ?? 0) + 1;
        // The digest retains exclusion evidence, but does not count a
        // deliberately withheld scan as a provider failure or completed scan.
        const excludedWarning = "project_discovery_excluded:" + project.slug + ":" + exclusion;
        summary.warnings.push(excludedWarning);
        projectCoverage.push({ repository: target.repository, completed: false, exclusion, sourceCounts: {}, warnings: [excludedWarning] });
      } else {
        visibilityUnverified += 1;
        summary.failedProjects.push(project.slug);
        summary.warnings.push(warning, "project_incomplete:" + project.slug);
        projectCoverage.push({ repository: target.repository, completed: false, sourceCounts: {}, warnings: [warning] });
      }
      continue;
    }

    // Recheck after the asynchronous visibility read, immediately before
    // invoking external discovery. The cross-provider observations cannot be atomic.
    try {
      if (await projectUuid(target, client) !== expectedProjectId) throw new Error("external_use_registration_changed");
    } catch {
      registryUnverified += 1;
      const warning = "project_registration_unverified:" + project.slug;
      summary.failedProjects.push(project.slug);
      summary.warnings.push(warning, "project_incomplete:" + project.slug);
      projectCoverage.push({repository: target.repository, completed: false, sourceCounts: {}, warnings: [warning]});
      continue;
    }
    eligible += 1;
    const [github, exa] = await Promise.all([
      scanGitHubMcp(hub, target, retryBudget),
      scanExaMcp(hub, target, retryBudget),
    ]);
    // The separate public REST route is opt-in only after its provenance schema
    // migration and provider authorization are verified. It never clears MCP warnings.
    const forkMcpAvailable = Object.keys(github.sourceCounts).some(tool => /(?:^|[_.])(?:list_forks|get_forks)$/.test(tool));
    if (!forkMcpAvailable) {
      if (process.env.EXTERNAL_USE_GITHUB_REST_FALLBACK === "true") {
        const fallback = await scanPublicForks(target, true);
        if (fallback.status === "complete" || fallback.status === "partial") {
          github.candidates.push(...fallback.candidates);
          github.sourceCounts.github_rest_list_forks = fallback.candidates.length;
        }
        if (fallback.status !== "complete") github.warnings.push(fallback.status === "partial" ? "github_rest_forks_partial" : "github_rest_forks_unavailable");
      } else {
        github.warnings.push("github_rest_forks_disabled");
      }
    }
    const rawCandidates = [...github.candidates, ...exa.candidates];
    const candidates = mergeCandidates(target, rawCandidates);
    const warnings = [...github.warnings, ...exa.warnings];
    if (rawCandidates.length > 150 && candidates.length === 150) warnings.push("project_candidate_cap:" + project.slug);
    try {
      const persisted = await persistCandidates(target, candidates, expectedProjectId, client);
      summary.inserted += persisted.inserted;
      summary.refreshed += persisted.refreshed;
      // These checks bracket persistence; they are not a transaction.
      if (await projectUuid(target, client) !== expectedProjectId) throw new Error("external_use_registration_changed");
    } catch {
      // A partial write may have occurred. Keep other repositories observable.
      warnings.push("project_persist_failed:" + project.slug);
    }

    summary.discoveredCandidates += candidates.length;
    summary.warnings.push(...warnings);
    const completed = !warnings.some(isCoverageWarning);
    projectCoverage.push({
      repository: target.repository,
      completed,
      sourceCounts: { ...github.sourceCounts, ...exa.sourceCounts },
      warnings,
    });
    if (!completed) {
      summary.failedProjects.push(project.slug);
      summary.warnings.push(`project_incomplete:${project.slug}`);
    } else {
      summary.completedProjects += 1;
    }
    for (const [source, count] of Object.entries({
      ...github.sourceCounts,
      ...exa.sourceCounts,
    })) {
      summary.sourceCounts[source] = (summary.sourceCounts[source] ?? 0) + count;
    }
  }

  if (summary.scannedProjects === 0) summary.warnings.push("no_active_projects");
  summary.warnings = [...new Set(summary.warnings)].sort();
  const excluded = summary.excludedProjects ?? 0;
  summary.scanCoverage = buildDiscoveryScopeReceipt({
    sourceSha: BUILD_GIT_SHA, observedAt: new Date().toISOString(), configured: summary.scannedProjects, eligible, excluded,
    restricted, nonPublic, visibilityUnverified, registrationUnverified: registryUnverified,
    unresolved: visibilityUnverified + registryUnverified, completed: summary.completedProjects,
    registryPersistenceAtomic: false,
  });
  return summary;
}

function hourStart(date: Date): string {
  return new Date(Math.floor(date.getTime() / 3_600_000) * 3_600_000).toISOString();
}

async function reserveDigest(date: Date, client: SupabaseClient = supabase): Promise<DigestReservation | undefined> {
  const id = randomUUID();
  const digestHour = hourStart(date);
  const startedAt = date.toISOString();
  const { error } = await client.from("external_code_use_digest_runs").insert({
    id,
    digest_hour: digestHour,
    recipient: EXTERNAL_USE_DIGEST_RECIPIENT,
    status: "running",
    started_at: startedAt,
    attempt_count: 1,
  });
  if (!error) return { id, digestHour, attemptCount: 1 };
  if (error.code !== "23505") {
    throw new Error(`external_use_digest_reservation_failed:${error.message}`);
  }

  const { data: existingData, error: existingError } = await client
    .from("external_code_use_digest_runs")
    .select("id,digest_hour,status,started_at,updated_at,attempt_count,error_code")
    .eq("digest_hour", digestHour)
    .maybeSingle();
  if (existingError) {
    throw new Error(`external_use_digest_reservation_read_failed:${existingError.message}`);
  }
  if (!existingData) return undefined;

  const existing = existingData as ExistingDigestRow;
  const status = String(existing.status);
  const delay = retryExternalUseDigest(status, existing.error_code);
  if (delay === undefined) return undefined;
  const previousStart = Date.parse(String(existing.started_at));
  if (!Number.isFinite(previousStart) || date.getTime() - previousStart < delay) {
    return undefined;
  }

  const nextAttempt = Math.max(1, Number(existing.attempt_count) || 1) + 1;
  const { data: reclaimed, error: reclaimError } = await client
    .from("external_code_use_digest_runs")
    .update({
      status: "running",
      recipient: EXTERNAL_USE_DIGEST_RECIPIENT,
      started_at: startedAt,
      completed_at: null,
      attempt_count: nextAttempt,
      item_count: 0,
      new_item_count: 0,
      source_counts: {},
      warnings: [],
      scan_coverage: null,
      resend_email_id: null,
      error_code: null,
    })
    .eq("id", String(existing.id))
    .eq("updated_at", String(existing.updated_at))
    .select("id,digest_hour")
    .maybeSingle();
  if (reclaimError) {
    throw new Error(`external_use_digest_reclaim_failed:${reclaimError.message}`);
  }
  if (!reclaimed) return undefined;
  return {
    id: String(reclaimed.id),
    digestHour: String(reclaimed.digest_hour),
    attemptCount: nextAttempt,
  };
}

async function digestItems(client: SupabaseClient = supabase): Promise<{ items: ExternalUseDigestItem[]; totalLedgerCount: number }> {
  const { data: rows, error, count } = await client
    .from("external_code_use_discoveries")
    .select("id,project_id,source_tool,title,evidence_url,evidence_summary,external_owner,classification,confidence,who_text,what_text,where_text,when_text,why_text,how_text,first_seen_at,last_seen_at", { count: "exact" })
    .neq("classification", "dismissed")
    .order("first_seen_at", { ascending: false })
    .order("last_seen_at", { ascending: false })
    .limit(MAX_DIGEST_ITEMS);
  if (error) throw new Error(`external_use_digest_read_failed:${error.message}`);

  const digestRows = (rows ?? []) as DigestDiscoveryRow[];
  if (count === null || !Number.isSafeInteger(count) || count < digestRows.length) {
    throw new Error("external_use_digest_total_count_unavailable");
  }
  const projectIds = [...new Set(digestRows.map((row) => String(row.project_id)))];
  const projectById = new Map<string, { name: string; repository: string }>();
  if (projectIds.length) {
    const { data: projects, error: projectsError } = await client
      .from("projects")
      .select("id,name,repo_identifier")
      .in("id", projectIds);
    if (projectsError) {
      throw new Error(`external_use_digest_project_read_failed:${projectsError.message}`);
    }
    for (const project of (projects ?? []) as DigestProjectRow[]) {
      projectById.set(String(project.id), {
        name: String(project.name),
        repository: String(project.repo_identifier ?? ""),
      });
    }
  }

  const items = digestRows.map((row) => {
    const project = projectById.get(String(row.project_id)) ?? {
      name: "Unknown project",
      repository: "unknown",
    };
    return {
      id: String(row.id),
      sourceTool: typeof row.source_tool === "string" ? row.source_tool : undefined,
      externalOwner: typeof row.external_owner === "string" ? row.external_owner : undefined,
      projectName: project.name,
      projectRepository: project.repository,
      title: String(row.title),
      evidenceUrl: String(row.evidence_url),
      evidenceSummary: String(row.evidence_summary),
      classification: String(row.classification) as ExternalUseClassification,
      confidence: Number(row.confidence),
      firstSeenAt: String(row.first_seen_at),
      lastSeenAt: String(row.last_seen_at),
      fiveWOneH: {
        who: String(row.who_text),
        what: String(row.what_text),
        where: String(row.where_text),
        when: String(row.when_text),
        why: String(row.why_text),
        how: String(row.how_text),
      },
    };
  });
  return { items, totalLedgerCount: count };
}

async function sendWithResend(options: {
  digestHour: string;
  subject: string;
  html: string;
  text: string;
}): Promise<string> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EXTERNAL_USE_EMAIL_FROM?.trim();
  if (!apiKey || !from) throw new Error("external_use_resend_not_configured");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
        "idempotency-key": `external-code-use-${options.digestHour}`,
      },
      body: JSON.stringify({
        from,
        to: [EXTERNAL_USE_DIGEST_RECIPIENT],
        subject: options.subject,
        html: options.html,
        text: options.text,
        tags: [
          { name: "system", value: "founder-control-room" },
          { name: "report", value: "external-code-use" },
        ],
      }),
      signal: controller.signal,
    });

    const payload = await response.json().catch(() => ({})) as { id?: unknown };
    if (!response.ok) {
      throw new Error(`external_use_resend_send_failed:${response.status}`);
    }
    if (typeof payload.id !== "string" || !payload.id) {
      throw new Error("external_use_resend_missing_email_id");
    }
    return payload.id;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error("external_use_resend_timeout");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function runExternalUseHourlyCycle(
  now = new Date(),
  emailBinding?: ProjectEmailBinding,
  mcpEnv?: NodeJS.ProcessEnv,
  client: SupabaseClient = supabase,
): Promise<{ status: "sent" | "skipped" | "failed"; itemCount?: number; newItemCount?: number }> {
  const reservation = await reserveDigest(now, client);
  if (!reservation) return { status: "skipped" };

  let sendAttempted = false;
  let scanCoverage: DiscoveryScopeReceipt | null = null;
  let currentWarnings: string[] = [];
  let currentSourceCounts: Record<string, number> = {};
  try {
    const discovery = await runExternalUseDiscoveryCycle(mcpEnv ? new McpHub(undefined, mcpEnv, client) : undefined, client);
    scanCoverage = discovery.scanCoverage ?? null;
    currentWarnings = [...discovery.warnings];
    currentSourceCounts = discovery.sourceCounts;
    const generatedAt = new Date().toISOString();
    const { items, totalLedgerCount } = await digestItems(client);
    const newItemCount = countNewListedFindings(items, reservation.digestHour, generatedAt);
    const warnings = currentWarnings;
    const { count: newCount, error: newCountError } = await client
      .from("external_code_use_discoveries")
      .select("id", { count: "exact", head: true })
      .neq("classification", "dismissed")
      .gte("first_seen_at", reservation.digestHour)
      .lte("first_seen_at", generatedAt);
    const newLedgerCount = !newCountError && newCount !== null && Number.isSafeInteger(newCount) && newCount >= newItemCount && newCount <= totalLedgerCount
      ? newCount : null;
    if (newLedgerCount === null) warnings.push("digest_new_count_unavailable");
    if (totalLedgerCount > items.length) {
      warnings.push(`digest_capped_at_${MAX_DIGEST_ITEMS}`);
    }
    // Keep hourly scans and durable receipts. Only repeated empty, unchanged
    // reports with recent acknowledged delivery may skip the email side effect.
    if (totalLedgerCount === 0 && newItemCount === 0 && newLedgerCount === 0) {
      const { data: previous, error: previousError } = await client
        .from("external_code_use_digest_runs")
        .select("item_count,new_item_count,warnings,completed_at,resend_email_id")
        .eq("status", "sent")
        .lt("digest_hour", reservation.digestHour)
        .order("digest_hour", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (previousError) {
        warnings.push("digest_previous_receipt_unavailable");
      } else if (shouldSuppressEmptyDigest(
        { itemCount: items.length, newItemCount, warnings },
        previous,
        now,
      )) {
        const { data: suppressed, error: suppressionError } = await client
          .from("external_code_use_digest_runs")
          .update({
            status: "suppressed",
            item_count: 0,
            new_item_count: 0,
            source_counts: discovery.sourceCounts,
            warnings,
            scan_coverage: scanCoverage,
            resend_email_id: null,
            error_code: null,
            completed_at: new Date().toISOString(),
          })
          .eq("id", reservation.id)
          .eq("attempt_count", reservation.attemptCount)
          .eq("status", "running")
          .select("id")
          .maybeSingle();
        if (suppressionError) {
          throw new Error(`external_use_digest_suppression_failed:${suppressionError.message}`);
        }
        if (!suppressed) throw new Error("external_use_digest_suppression_missing_reservation");
        return { status: "skipped", itemCount: 0, newItemCount: 0 };
      }
    }
    const report: DigestInput = {
      generatedAt,
      windowStart: reservation.digestHour,
      windowEnd: generatedAt,
      reservationId: reservation.id,
      activeProjectsAttempted: discovery.scannedProjects,
      activeProjectsCompleted: discovery.completedProjects,
      activeProjectsExcluded: discovery.excludedProjects,
      failedProjects: discovery.failedProjects,
      findings: items.map(toUseFinding),
      totalLedgerCount,
      listLimit: MAX_DIGEST_ITEMS,
      newItemCount,
      newLedgerCount,
      projectCoverage: discovery.projectCoverage,
      warnings,
      scanActivity: {
        candidates: discovery.discoveredCandidates,
        inserted: discovery.inserted,
        refreshed: discovery.refreshed,
        sourceCounts: discovery.sourceCounts,
      },
    };
    const rendered = {
      subject: renderSubject(report),
      html: renderHtml(report),
      text: renderText(report),
    };
    // Validate deterministic Resend configuration before claiming the send.
    if (!emailBinding && (!process.env.RESEND_API_KEY?.trim() || !process.env.EXTERNAL_USE_EMAIL_FROM?.trim())) {
      throw new Error("external_use_resend_not_configured");
    }
    // Both transports require a fenced no-resend marker before any send.
    // A provider acceptance may be unknowable after a timeout or crash.
    {
      const { data: sending, error: sendMarkError } = await client
        .from("external_code_use_digest_runs")
        .update({ error_code: EXTERNAL_USE_EMAIL_OUTCOME_UNKNOWN })
        .eq("id", reservation.id)
        .eq("attempt_count", reservation.attemptCount)
        .eq("status", "running")
        .select("id")
        .maybeSingle();
      if (sendMarkError) {
        throw new Error(`external_use_send_marker_failed:${sendMarkError.message}`);
      }
      if (!sending) throw new Error("external_use_send_marker_missing_reservation");
      sendAttempted = true;
    }
    const resendEmailId = emailBinding
      ? await sendExternalUseDigest(emailBinding, rendered)
      : await sendWithResend({ digestHour: reservation.digestHour, ...rendered });

    if (items.length) {
      const { error: digestMarkError } = await client
        .from("external_code_use_discoveries")
        .update({ last_digest_at: now.toISOString() })
        .in("id", items.map((item) => item.id));
      if (digestMarkError) {
        throw new Error(`external_use_digest_mark_failed:${digestMarkError.message}`);
      }
    }

    const { data: finalized, error } = await client
      .from("external_code_use_digest_runs")
      .update({
        status: "sent",
        item_count: items.length,
        new_item_count: newItemCount,
        source_counts: discovery.sourceCounts,
        warnings,
        scan_coverage: scanCoverage,
        resend_email_id: resendEmailId,
        error_code: null,
        completed_at: new Date().toISOString(),
      })
      .eq("id", reservation.id)
      .eq("attempt_count", reservation.attemptCount)
      .eq("status", "running")
      .select("id")
      .maybeSingle();
    if (error) throw new Error(`external_use_digest_finalize_failed:${error.message}`);
    if (!finalized) throw new Error("external_use_digest_finalize_missing_reservation");

    return { status: "sent", itemCount: items.length, newItemCount };
  } catch (error) {
    const { data: failedReceipt, error: failedReceiptError } = await client
      .from("external_code_use_digest_runs")
      .update({
        status: "failed",
        scan_coverage: scanCoverage,
        warnings: currentWarnings,
        source_counts: currentSourceCounts,
        error_code: sendAttempted
          ? EXTERNAL_USE_EMAIL_OUTCOME_UNKNOWN
          : errorCode(error),
        completed_at: new Date().toISOString(),
      })
      .eq("id", reservation.id)
      .eq("attempt_count", reservation.attemptCount)
      .eq("status", "running")
      .select("id")
      .maybeSingle();
    if (failedReceiptError) {
      throw new Error(`external_use_failure_receipt_failed:${failedReceiptError.message}`);
    }
    if (!failedReceipt) throw new Error("external_use_failure_receipt_missing_reservation");
    return { status: "failed" };
  }
}
