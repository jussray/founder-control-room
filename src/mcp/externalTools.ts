import { requestHash } from './safety.js';
import { hubForMcpProject } from './vaultHub.js';
import { auditGitHubChangeGenealogy } from './github-truth/changeGenealogy.js';
import type {
  GitHubChangeGenealogyEvidence,
  GitHubChangeGenealogyReaderLike,
} from '../providers/GitHubChangeGenealogyReader.js';
import { createAppAwareRepositoryProvider } from '../providers/RepositoryProviderFactory.js';
import { supabase } from '../lib/supabaseClient.js';
import {
  listRecentOperatorExecutionContinuations,
  readOperatorExecutionContinuation,
  storeOperatorExecutionContinuation,
} from '../lib/operatorExecutionContinuationStore.js';
import {
  createOperatorContinuityReceiptV2,
  createOperatorExecutionContinuation,
  type OperatorContinuityInputV2,
  type OperatorExecutionContinuation,
  type OperatorExecutionContinuationInput,
} from '../lib/operatorContinuity.js';
import {
  routeFcrSkills,
  type FcrSkillRouterAction,
} from '../lib/fcrSkillRouter.js';
import type { V10CapabilityPlan } from '../founder-os-lab/capabilityKernel.js';
import { relayBetweenOperators } from '../lib/operatorRelayBridge.js';
import { OperatorRelayDispatchError } from '../lib/operatorRelayDispatch.js';
import { createServerOperatorRelayAdapters } from '../lib/operatorRelayModelProviders.js';
import { OperatorRelayProviderBoundaryError } from '../lib/operatorRelayProvider.js';
import { OPERATOR_RELAY_PEERS, OPERATOR_RELAY_SOURCES } from '../lib/operatorRelayConstants.js';
import type {
  RelayCapability,
  RelayOperatorId,
  RelaySourceId,
  RelaySensitivity,
} from '../lib/operatorRelay.js';

export const EXTERNAL_MCP_TOOL_NAMES = [
  'chief_audit_repository',
  'chief_list_capabilities',
  'chief_preview_capability_plan',
  'fcr_list_projects',
  'fcr_get_current_truth',
  'fcr_list_task_checkpoints',
  'fcr_get_task_checkpoint',
  'fcr_save_task_checkpoint',
  'fcr_audit_change_genealogy',
  'fcr_preview_skill_route',
  'fcr_relay_operator',
] as const;

export type ExternalMcpToolName = (typeof EXTERNAL_MCP_TOOL_NAMES)[number];

export interface ExternalMcpIdentity {
  userId: string;
  email: string;
  clientId: string;
  authMode: 'oauth' | 'static';
}

export interface ExternalMcpReceipt {
  contract: 'founder-control-room/external-mcp-receipt@v1';
  id: string;
  projectSlug: string;
  toolName: ExternalMcpToolName;
  requestHash: string;
  resultHash: string;
  createdAt: string;
  privacy: {
    cookiesUsed: false;
    fingerprintsUsed: false;
    rawArgumentsStored: false;
    rawResultStored: false;
  };
}

export interface RecordExternalMcpEvidenceInput {
  identity: ExternalMcpIdentity;
  requestId: string;
  projectSlug: string;
  toolName: ExternalMcpToolName;
  arguments: Record<string, unknown>;
  result: unknown;
  durationMs: number;
  risk?: 'read' | 'external_side_effect';
  estimatedCostUsd?: number;
  outcomeStatus?: 'passed' | 'failed';
  failure?: {
    code: string;
    provider?: string;
    externalProviderCall: boolean;
  };
}

export interface ExternalMcpToolDependencies {
  env?: NodeJS.ProcessEnv;
  invokeReadTool?: (input: {
    serverId: string;
    projectId: string;
    toolName: string;
    arguments: Record<string, unknown>;
  }) => Promise<unknown>;
  listProjects?: (allowedProjects: ReadonlySet<string>) => Promise<unknown>;
  listCapabilities?: (projectSlug: string) => Promise<unknown>;
  getCurrentTruth?: (projectSlug: string) => Promise<unknown>;
  listTaskCheckpoints?: (input: { projectSlug: string; limit: number }) => Promise<unknown>;
  getTaskCheckpoint?: (input: { projectSlug: string; taskId: string }) => Promise<unknown>;
  saveTaskCheckpoint?: (input: { projectSlug: string; continuation: OperatorExecutionContinuation }) => Promise<unknown>;
  auditChangeGenealogy?: (input: {
    projectSlug: string;
    limit: number;
    includeComments: boolean;
    includeDiff: boolean;
  }) => Promise<unknown>;
  previewCapabilityPlan?: (proposal: Record<string, unknown>) => Promise<unknown>;
  previewSkillRoute?: (input: {
    goal: string;
    action: FcrSkillRouterAction;
    projectSlug: string;
    expectedHeadSha: string;
    expectedRegistryHash: string;
    capabilityPlan: V10CapabilityPlan;
    provider: string;
  }) => Promise<unknown> | unknown;
  relayOperator?: (input: {
    fromOperator: RelaySourceId;
    toOperator: RelayOperatorId;
    capability: RelayCapability;
    goal: string;
    contextSummary: string;
    sourceRef?: string | null;
    sensitivity: RelaySensitivity;
  }) => Promise<unknown>;
  recordEvidence?: (input: RecordExternalMcpEvidenceInput) => Promise<ExternalMcpReceipt>;
}

type JsonRecord = Record<string, unknown>;

const TOOL_SET = new Set<string>(EXTERNAL_MCP_TOOL_NAMES);
const PROJECT_READ_TOOL_ALLOWLISTS = new Map<string, ReadonlySet<string>>([
  ['truth-compass', new Set([
    'fcr_get_current_truth',
    'fcr_list_task_checkpoints',
    'fcr_get_task_checkpoint',
    'fcr_audit_change_genealogy',
  ])],
  ['solcontinuity', new Set(['fcr_get_current_truth'])],
]);
function toolAllowedForProjects(name: string, projects?: ReadonlySet<string>): boolean {
  const project = projects?.size === 1 ? [...projects][0] : undefined;
  const allowlist = project ? PROJECT_READ_TOOL_ALLOWLISTS.get(project) : undefined;
  return TOOL_SET.has(name) && (!allowlist || allowlist.has(name));
}
const READ_ONLY_ROUTE_ACTIONS = new Set<FcrSkillRouterAction>([
  'inspect',
  'plan',
  'review',
  'draft',
]);
const RELAY_OPERATORS = new Set<RelayOperatorId>(OPERATOR_RELAY_PEERS);
const RELAY_SOURCES = new Set<RelaySourceId>(OPERATOR_RELAY_SOURCES);
// External MCP must not advertise or dispatch paused semantic peer review.
const RELAY_CAPABILITIES = new Set<RelayCapability>(['research', 'propose', 'implement']);
const AUDIT_RECEIPT_ID_PATTERN = '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-4[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}
const RELAY_SENSITIVITIES = new Set<RelaySensitivity>(['public', 'internal']);
const FULL_SHA = /^[0-9a-f]{40}$/i;
const HASH = /^[0-9a-f]{64}$/i;
const PROJECT_SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function relayResultHasProviderEvidence(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const response = isRecord(value.response) ? value.response : null;
  const evidenceRefs = Array.isArray(response?.evidenceRefs) ? response.evidenceRefs : [];
  return evidenceRefs.some((entry) => typeof entry === 'string' && entry.startsWith('provider:'));
}

function relayFailureEvidence(error: unknown, targetOperator: RelayOperatorId): JsonRecord {
  const providerBoundary = error instanceof OperatorRelayProviderBoundaryError ? error : null;
  const dispatch = error instanceof OperatorRelayDispatchError ? error : null;
  const externalProviderCall = providerBoundary !== null || dispatch?.externalProviderCall === true;
  return {
    contract: 'fcr/operator-relay-failure@v1',
    status: 'failed',
    targetOperator,
    externalProviderCall,
    ...(providerBoundary ? {
      provider: providerBoundary.provider,
      code: 'provider_boundary_failure',
    } : dispatch ? {
      code: dispatch.code,
    } : {
      code: 'relay_failed_before_provider',
    }),
  };
}

function text(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`${field} must contain 1-${maxLength} characters`);
  }
  return normalized;
}

function optionalText(value: unknown, field: string, maxLength = 200): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return text(value, field, maxLength);
}

function noUnexpectedKeys(value: JsonRecord, allowed: readonly string[], label: string): void {
  const allowedSet = new Set(allowed);
  const unexpected = Object.keys(value).filter((key) => !allowedSet.has(key)).sort();
  if (unexpected.length > 0) {
    throw new Error(`${label} contains unexpected fields: ${unexpected.join(', ')}`);
  }
}

function projectSlug(value: unknown): string {
  const slug = text(value, 'projectId', 120);
  if (!PROJECT_SLUG.test(slug)) throw new Error('projectId is not a valid project slug');
  return slug;
}

function boundedInteger(value: unknown, field: string, min: number, max: number, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new Error(`${field} must be an integer between ${min} and ${max}`);
  }
  return value as number;
}

function optionalBoolean(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${field} must be a boolean`);
  return value;
}

function allowedProject(slug: string, allowedProjects: ReadonlySet<string>): string {
  if (!allowedProjects.has(slug)) {
    throw new Error('Requested project is outside this remote MCP grant');
  }
  return slug;
}

function relayOperator(value: unknown, field: string): RelayOperatorId {
  const operator = text(value, field, 40) as RelayOperatorId;
  if (!RELAY_OPERATORS.has(operator)) throw new Error(`${field} is not a peer relay operator`);
  return operator;
}

function relaySourceOperator(value: unknown, field: string): RelaySourceId {
  const operator = text(value, field, 40) as RelaySourceId;
  if (!RELAY_SOURCES.has(operator)) throw new Error(`${field} is not an allowed relay source identity`);
  return operator;
}

function relayCapability(value: unknown): RelayCapability {
  const capability = text(value, 'capability', 40) as RelayCapability;
  if (!RELAY_CAPABILITIES.has(capability)) {
    throw new Error('capability must be research, propose, or implement; semantic peer review is paused');
  }
  return capability;
}

function relaySensitivity(value: unknown): RelaySensitivity {
  const sensitivity = text(value ?? 'internal', 'sensitivity', 20) as RelaySensitivity;
  if (!RELAY_SENSITIVITIES.has(sensitivity)) {
    throw new Error('sensitivity must be public or internal');
  }
  return sensitivity;
}

function configuredOperatorClientMap(env: NodeJS.ProcessEnv): Map<string, RelaySourceId> {
  const raw = env.FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP?.trim();
  if (!raw) return new Map();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP must be valid JSON');
  }
  if (!isRecord(parsed)) throw new Error('FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP must be an object');
  const entries: Array<[string, RelaySourceId]> = [];
  for (const [clientId, value] of Object.entries(parsed)) {
    if (!clientId.trim()) throw new Error('operator client mapping contains an empty client id');
    entries.push([clientId.trim(), relaySourceOperator(value, 'mapped operator')]);
  }
  return new Map(entries);
}

function sourceOperatorForIdentity(identity: ExternalMcpIdentity, env: NodeJS.ProcessEnv): RelaySourceId {
  if (identity.authMode !== 'oauth') {
    throw new Error('operator relay requires OAuth-bound client identity');
  }
  const operator = configuredOperatorClientMap(env).get(identity.clientId);
  if (!operator) throw new Error('OAuth client is not mapped to a peer relay operator');
  return operator;
}

async function defaultInvokeReadTool(input: {
  serverId: string;
  projectId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}) {
  const hub = await hubForMcpProject(input.serverId, input.projectId);
  const result = await hub.invoke(input);
  if (result.policy.decision !== 'allow' || result.policy.risk !== 'read') {
    throw new Error('Remote read MCP refused a non-read policy result.');
  }
  return result;
}

async function projectRow(slug: string) {
  const { data, error } = await supabase
    .from('projects')
    .select('id,slug,name,repo_provider,repo_identifier,status,risk_level,updated_at')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(`project_lookup_failed:${error.message}`);
  if (!data) throw new Error(`Project is not registered: ${slug}`);
  return data as {
    id: string;
    slug: string;
    name: string;
    repo_provider: string;
    repo_identifier: string | null;
    status: string;
    risk_level: string;
    updated_at: string;
  };
}

async function defaultListTaskCheckpoints(input: { projectSlug: string; limit: number }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier) throw new Error('Project has no registered repository');
  return listRecentOperatorExecutionContinuations(project.slug, project.repo_identifier, input.limit);
}

async function defaultGetTaskCheckpoint(input: { projectSlug: string; taskId: string }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier) throw new Error('Project has no registered repository');
  const continuation = await readOperatorExecutionContinuation(
    project.slug, project.repo_identifier, input.taskId,
  );
  const invalidated = continuation?.invalidatedAt !== null && continuation !== null;
  return {
    found: continuation !== null,
    continuation,
    resumeState: continuation === null ? 'NOT_FOUND' : invalidated ? 'INVALID' : 'REVALIDATE',
    resumeAllowed: false,
    revalidationRequired: continuation !== null,
    currentEvidenceVerified: false,
    executionAuthorityFromHandoff: false,
  };
}

async function defaultSaveTaskCheckpoint(input: { projectSlug: string; continuation: OperatorExecutionContinuation }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier || project.repo_identifier.toLowerCase() !== input.continuation.observation.repositoryFullName.toLowerCase()) {
    throw new Error('Checkpoint repository does not match registered project');
  }
  const { disposition, stored } = await storeOperatorExecutionContinuation(input.continuation);
  return {
    disposition, recordId: stored.id, taskId: stored.record.taskId,
    observedAt: stored.record.observation.observedAt,
    status: 'PERSISTED_NOT_REVALIDATED' as const,
    taskState: stored.record.taskState ?? 'ACTIVE',
    sourceOperator: stored.record.sourceOperator ?? null,
    destinationOperator: stored.record.destinationOperator ?? null,
    currentEvidenceVerified: false as const,
    executionAuthorityFromHandoff: false as const,
  };
}

async function defaultAuditChangeGenealogy(
  input: {
    projectSlug: string;
    limit: number;
    includeComments: boolean;
    includeDiff: boolean;
  },
  env: NodeJS.ProcessEnv,
) {
  const project = await projectRow(input.projectSlug);
  if (project.repo_provider.trim().toLowerCase() !== 'github' || !project.repo_identifier?.trim()) {
    throw new Error('Project does not have a registered GitHub repository');
  }
  const repository = project.repo_identifier.trim();
  const provider = await createAppAwareRepositoryProvider({
    slug: project.slug,
    repoProvider: project.repo_provider,
    repoIdentifier: repository,
  }, env);
  if (!provider.readChangeGenealogyEvidence) {
    throw new Error('Configured repository provider does not expose change-genealogy evidence');
  }
  const reader: GitHubChangeGenealogyReaderLike = {
    readGenealogyEvidence: async (options) => {
      const evidence = await provider.readChangeGenealogyEvidence!(project.slug, options);
      return evidence as GitHubChangeGenealogyEvidence;
    },
  };
  return auditGitHubChangeGenealogy(reader, {
    repository,
    limit: input.limit,
    includeComments: input.includeComments,
    includeDiff: input.includeDiff,
  });
}

async function defaultListProjects(allowedProjects: ReadonlySet<string>) {
  const slugs = [...allowedProjects].sort();
  if (slugs.length === 0) return [];
  const { data, error } = await supabase
    .from('projects')
    .select('slug,name,repo_provider,repo_identifier,status,risk_level,updated_at')
    .in('slug', slugs)
    .order('slug', { ascending: true });
  if (error) throw new Error(`project_list_failed:${error.message}`);
  return (data ?? []).map((project) => ({
    slug: project.slug,
    name: project.name,
    repositoryProvider: project.repo_provider,
    repositoryIdentifier: project.repo_identifier,
    status: project.status,
    riskLevel: project.risk_level,
    updatedAt: project.updated_at,
  }));
}

async function capabilityEvidence(slug: string) {
  const project = await projectRow(slug);
  const { data, error } = await supabase
    .from('repository_capability_evidence')
    .select('capability_id,claimed_status,observed_status,evidence_paths,missing_evidence_paths,required_signal_ids,failed_signal_ids,reason,commit_sha,last_verified_at,updated_at,usage_assertion_ids,failed_usage_assertion_ids')
    .eq('project_id', project.id)
    .order('capability_id', { ascending: true });
  if (error) throw new Error(`capability_evidence_failed:${error.message}`);
  return {
    project,
    capabilities: (data ?? []).map((capability) => ({
      id: capability.capability_id,
      claimedStatus: capability.claimed_status,
      observedStatus: capability.observed_status,
      sourceCommitSha: capability.commit_sha,
      evidencePaths: capability.evidence_paths ?? [],
      missingEvidencePaths: capability.missing_evidence_paths ?? [],
      requiredSignalIds: capability.required_signal_ids ?? [],
      failedSignalIds: capability.failed_signal_ids ?? [],
      usageAssertionIds: capability.usage_assertion_ids ?? [],
      failedUsageAssertionIds: capability.failed_usage_assertion_ids ?? [],
      reason: capability.reason,
      lastVerifiedAt: capability.last_verified_at,
      updatedAt: capability.updated_at,
      authority: 'observation_only',
    })),
  };
}

async function defaultListCapabilities(slug: string) {
  const evidence = await capabilityEvidence(slug);
  return {
    project: evidence.project.slug,
    repository: evidence.project.repo_identifier,
    source: 'repository_capability_evidence',
    trustedRegistrySnapshot: false,
    executionAuthority: false,
    capabilities: evidence.capabilities,
  };
}

type TruthWeaverLegalReceipt = {
  schema: 'juss/legal-evidence-receipt@v1';
  project: string;
  source: 'truth-weaver';
  researchStatus: 'VERIFIED_SOURCES' | 'PARTIAL' | 'JURISDICTION UNKNOWN' | 'LIVE_RETRIEVAL_UNAVAILABLE';
  fingerprint: string;
  freshness: 'FRESH' | 'STALE' | 'UNBOUND';
  observedAt: string;
  authorizing: false;
  complianceVerified: false;
};

export function parseTruthWeaverEvidenceReference(value: unknown, project: string): { receipt: TruthWeaverLegalReceipt; claimRevision: number } | null {
  if (typeof value !== 'string' || !PROJECT_SLUG.test(project)) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'truthweaver:' || url.hostname !== 'sha256' ||
      url.username || url.password || url.port || url.hash) return null;
  const fingerprint = url.pathname.startsWith('/') ? url.pathname.slice(1) : '';
  const keys = [...url.searchParams.keys()].sort();
  if (!/^[a-f0-9]{64}$/.test(fingerprint) || /^0+$/.test(fingerprint) ||
      keys.join(',') !== 'claimRevision,freshness,observedAt,status' ||
      url.searchParams.getAll('freshness').length !== 1 ||
      url.searchParams.getAll('observedAt').length !== 1 ||
      url.searchParams.getAll('status').length !== 1 ||
      url.searchParams.getAll('claimRevision').length !== 1) return null;
  const researchStatus = url.searchParams.get('status');
  const freshness = url.searchParams.get('freshness');
  const observedAt = url.searchParams.get('observedAt');
  const claimRevision = Number(url.searchParams.get('claimRevision'));
  if (!Number.isSafeInteger(claimRevision) || claimRevision < 1 || !researchStatus || !['VERIFIED_SOURCES','PARTIAL','JURISDICTION UNKNOWN','LIVE_RETRIEVAL_UNAVAILABLE'].includes(researchStatus) ||
      !freshness || !['FRESH','STALE','UNBOUND'].includes(freshness) || !observedAt) return null;
  const observedTime = Date.parse(observedAt);
  if (!Number.isFinite(observedTime) || observedTime <= 0 ||
      new Date(observedTime).toISOString() !== observedAt || observedTime > Date.now()) return null;
  return {
    receipt: {
      schema: 'juss/legal-evidence-receipt@v1',
      project,
      source: 'truth-weaver',
      researchStatus: researchStatus as TruthWeaverLegalReceipt['researchStatus'],
      fingerprint,
      freshness: freshness as TruthWeaverLegalReceipt['freshness'],
      observedAt,
      authorizing: false,
      complianceVerified: false,
    },
    claimRevision,
  };
}

async function listTruthWeaverLegalEvidence(projectId: string, projectSlug: string) {
  const { data: claims, error: claimsError } = await supabase
    .from('truth_claims')
    .select('id,revision')
    .eq('project_id', projectId)
    .order('updated_at', { ascending: false })
    .limit(100);
  if (claimsError) throw new Error(`legal_evidence_claims_failed:${claimsError.message}`);
  const claimRows = claims ?? [];
  const claimIds = claimRows.map((claim) => claim.id).filter((id): id is string => typeof id === 'string');
  if (claimIds.length === 0) return { receipts: [], rejectedCount: 0 };

  const { data: links, error: linksError } = await supabase
    .from('truth_claim_evidence')
    .select('claim_id,evidence_id,relation')
    .in('claim_id', claimIds)
    .eq('relation', 'context')
    .order('created_at', { ascending: false })
    .limit(200);
  if (linksError) throw new Error(`legal_evidence_links_failed:${linksError.message}`);
  const linkRows = links ?? [];
  const evidenceIds = [...new Set(linkRows.map((link) => link.evidence_id).filter((id): id is string => typeof id === 'string'))];
  if (evidenceIds.length === 0) return { receipts: [], rejectedCount: 0 };

  const { data: evidenceRows, error: evidenceError } = await supabase
    .from('evidence')
    .select('id,project_id,kind,status,provider,details_ref,created_at')
    .in('id', evidenceIds)
    .eq('project_id', projectId)
    .eq('kind', 'legal_research_receipt')
    .eq('status', 'pending')
    .eq('provider', 'legal')
    .order('created_at', { ascending: false })
    .limit(20);
  if (evidenceError) throw new Error(`legal_evidence_read_failed:${evidenceError.message}`);
  const evidenceById = new Map((evidenceRows ?? []).map((evidence) => [evidence.id, evidence]));
  const claimById = new Map(claimRows.map((claim) => [claim.id, claim]));
  const receipts: JsonRecord[] = [];
  let rejectedCount = 0;
  for (const link of linkRows) {
    const evidence = evidenceById.get(link.evidence_id);
    const claim = claimById.get(link.claim_id);
    if (!evidence || !claim) continue;
    const parsedReference = parseTruthWeaverEvidenceReference(evidence.details_ref, projectSlug);
    if (!parsedReference) { rejectedCount += 1; continue; }
    receipts.push({
      claimId: link.claim_id,
      claimRevision: parsedReference.claimRevision,
      currentClaimRevision: claim.revision,
      evidenceId: evidence.id,
      evidenceStatus: evidence.status,
      relation: link.relation,
      createdAt: evidence.created_at,
      receipt: parsedReference.receipt,
    });
    if (receipts.length >= 20) break;
  }
  return { receipts, rejectedCount };
}

async function defaultGetCurrentTruth(slug: string) {
  const evidence = await capabilityEvidence(slug);
  const project = evidence.project;
  const [runs, findings, manifest, legalEvidence] = await Promise.all([
    supabase
      .from('repository_verification_runs')
      .select('id,source,repository_provider,repository_identifier,branch,commit_sha,manifest_hash,overall_status,signature_verified,scanned_at,received_at')
      .eq('project_id', project.id)
      .order('received_at', { ascending: false })
      .limit(1),
    supabase
      .from('repository_findings')
      .select('fingerprint,category,severity,status,title,suggested_action,first_seen_at,last_seen_at,resolved_at')
      .eq('project_id', project.id)
      .order('last_seen_at', { ascending: false }),
    supabase
      .from('project_manifests')
      .select('repository_provider,repository_identifier,path,commit_sha,content_hash,schema_version,validation_status,validation_errors,default_branch,observed_at')
      .eq('project_id', project.id)
      .is('superseded_at', null)
      .order('observed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    listTruthWeaverLegalEvidence(project.id, project.slug),
  ]);

  const firstError = runs.error ?? findings.error ?? manifest.error;
  if (firstError) throw new Error(`current_truth_failed:${firstError.message}`);
  const latestRun = runs.data?.[0] ?? null;
  const openFindings = (findings.data ?? []).filter((finding) => finding.status === 'open');

  return {
    project: {
      slug: project.slug,
      name: project.name,
      repositoryProvider: project.repo_provider,
      repositoryIdentifier: project.repo_identifier,
      status: project.status,
      riskLevel: project.risk_level,
      updatedAt: project.updated_at,
    },
    exactTarget: latestRun ? {
      branch: latestRun.branch,
      commitSha: latestRun.commit_sha,
      repository: latestRun.repository_identifier,
    } : null,
    latestVerification: latestRun ? {
      id: latestRun.id,
      source: latestRun.source,
      overallStatus: latestRun.overall_status,
      manifestHash: latestRun.manifest_hash,
      signatureVerified: latestRun.signature_verified,
      scannedAt: latestRun.scanned_at,
      receivedAt: latestRun.received_at,
    } : null,
    manifest: manifest.data ? {
      path: manifest.data.path,
      commitSha: manifest.data.commit_sha,
      contentHash: manifest.data.content_hash,
      schemaVersion: manifest.data.schema_version,
      validationStatus: manifest.data.validation_status,
      validationErrors: manifest.data.validation_errors ?? [],
      defaultBranch: manifest.data.default_branch,
      observedAt: manifest.data.observed_at,
    } : null,
    capabilities: evidence.capabilities,
    legalEvidence: legalEvidence.receipts,
    legalEvidenceRejectedCount: legalEvidence.rejectedCount,
    legalEvidenceBoundary: { domain: 'world', complianceVerified: false, actionAuthority: false },
    findings: openFindings.map((finding) => ({
      fingerprint: finding.fingerprint,
      category: finding.category,
      severity: finding.severity,
      title: finding.title,
      suggestedAction: finding.suggested_action,
      firstSeenAt: finding.first_seen_at,
      lastSeenAt: finding.last_seen_at,
    })),
    truthBoundary: {
      repositoryEvidenceOnly: true,
      liveRuntimeVerified: false,
      executionAuthority: false,
    },
  };
}

function chiefBaseUrl(env: NodeJS.ProcessEnv): URL {
  const configured = env.CHIEF_AI_BASE_URL?.trim();
  if (!configured) throw new Error('CHIEF_AI_BASE_URL is not configured');
  const url = new URL(configured);
  if (url.protocol !== 'https:') throw new Error('CHIEF_AI_BASE_URL must use https');
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  return url;
}

async function defaultPreviewCapabilityPlan(
  proposal: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
) {
  const baseUrl = chiefBaseUrl(env);
  const endpoint = new URL('/api/chief/capability-plan', baseUrl);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(proposal),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(body) && isRecord(body.error) && typeof body.error.message === 'string'
      ? body.error.message
      : `Chief capability-plan preview failed with HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

function defaultPreviewSkillRoute(input: {
  goal: string;
  action: FcrSkillRouterAction;
  projectSlug: string;
  expectedHeadSha: string;
  expectedRegistryHash: string;
  capabilityPlan: V10CapabilityPlan;
  provider: string;
}) {
  return routeFcrSkills({
    goal: input.goal,
    action: input.action,
    projectSlug: input.projectSlug,
    expectedHeadSha: input.expectedHeadSha,
    expectedRegistryHash: input.expectedRegistryHash,
    capabilityPlan: input.capabilityPlan,
    repository: { projectId: input.projectSlug, provider: input.provider },
  });
}

function boundedEvidenceLabel(value: string | undefined, fallback: string): string {
  const normalized = value?.trim();
  if (!normalized) return fallback;
  return normalized.slice(0, 120).replace(/[^a-zA-Z0-9._:-]/g, '_');
}

export function buildExternalMcpEvidenceRow(
  projectId: string,
  input: RecordExternalMcpEvidenceInput,
): Record<string, unknown> {
  const inputDigest = requestHash(input.arguments);
  const resultDigest = requestHash(input.result);
  const costEstimateAvailable = input.estimatedCostUsd !== undefined;
  const outcomeStatus = input.outcomeStatus ?? 'passed';
  const failure = outcomeStatus === 'failed'
    ? {
        code: boundedEvidenceLabel(input.failure?.code, 'external_mcp_failed'),
        provider: input.failure?.provider
          ? boundedEvidenceLabel(input.failure.provider, 'unknown')
          : null,
        externalProviderCall: input.failure?.externalProviderCall === true,
      }
    : undefined;

  return {
    project_id: projectId,
    server_id: 'founder-control-room-external',
    tool_name: input.toolName,
    risk: input.risk ?? 'read',
    policy_decision: 'allow',
    status: outcomeStatus,
    request_hash: inputDigest,
    request_summary: {
      contract: 'founder-control-room/external-mcp-receipt@v1',
      requestId: input.requestId,
      projectSlug: input.projectSlug,
      argumentKeys: Object.keys(input.arguments).sort(),
      actorHash: requestHash(input.identity.userId),
      clientHash: requestHash(input.identity.clientId),
      authMode: input.identity.authMode,
      cookiesUsed: false,
      fingerprintsUsed: false,
    },
    response_summary: {
      resultHash: resultDigest,
      rawResultStored: false,
      costEstimateAvailable,
      ...(failure ? { failure } : {}),
    },
    duration_ms: input.durationMs,
    estimated_cost_usd: input.estimatedCostUsd ?? 0,
  };
}

async function defaultRecordEvidence(
  input: RecordExternalMcpEvidenceInput,
): Promise<ExternalMcpReceipt> {
  const project = await projectRow(input.projectSlug);
  const inputDigest = requestHash(input.arguments);
  const resultDigest = requestHash(input.result);
  const { data, error } = await supabase
    .from('mcp_tool_calls')
    .insert(buildExternalMcpEvidenceRow(project.id, input))
    .select('id,created_at')
    .single();

  if (error || !data) {
    throw new Error(`evidence_persistence_unavailable:${error?.message ?? 'missing receipt row'}`);
  }

  return {
    contract: 'founder-control-room/external-mcp-receipt@v1',
    id: data.id,
    projectSlug: input.projectSlug,
    toolName: input.toolName,
    requestHash: inputDigest,
    resultHash: resultDigest,
    createdAt: data.created_at,
    privacy: {
      cookiesUsed: false,
      fingerprintsUsed: false,
      rawArgumentsStored: false,
      rawResultStored: false,
    },
  };
}

export function externalMcpToolDefinitions(allowedProjects?: ReadonlySet<string>): JsonRecord[] {
  const readAnnotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const checkpointAnnotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const relayAnnotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  };
  const definitions: JsonRecord[] = [
    {
      name: 'chief_audit_repository',
      title: 'Audit repository evidence with Chief',
      description:
        'Read public GitHub repository evidence through Chief ProofMode and return claim/implementation/test/deployment/verification layers plus redacted proof receipts. Never mutates a repository.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['owner', 'repo'],
        properties: {
          owner: { type: 'string', minLength: 1, maxLength: 120 },
          repo: { type: 'string', minLength: 1, maxLength: 120 },
          ref: { type: 'string', minLength: 1, maxLength: 200 },
          acknowledges: {
            type: 'array',
            maxItems: 50,
            uniqueItems: true,
            items: { type: 'string', pattern: AUDIT_RECEIPT_ID_PATTERN },
          },
        },
      },
      annotations: { ...readAnnotations, openWorldHint: true },
    },
    {
      name: 'chief_list_capabilities',
      title: 'List observed Chief capabilities',
      description:
        'List sanitized capability metadata observed for chief-ai-machine. This is repository evidence, not a trusted registry snapshot and not execution authority.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readAnnotations,
    },
    {
      name: 'chief_preview_capability_plan',
      title: 'Preview a Chief capability plan',
      description:
        'Ask Chief to compose a proposal-only capability plan from a supplied goal plan and registry snapshot. The result cannot execute, approve, merge, deploy, migrate, send, or delete anything.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['proposal'],
        properties: {
          proposal: { type: 'object', additionalProperties: true },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_list_projects',
      title: 'List granted Founder Control Room projects',
      description:
        'List only sanitized project registry rows included in the server-held OAuth/static grant. Secret refs, provider credentials, private content, and cross-project rows are excluded.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_get_current_truth',
      title: 'Get current project truth',
      description:
        'Read the latest exact-head repository verification, manifest status, capability evidence, and open findings for one granted project. Repository evidence is never promoted into live runtime proof.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_list_task_checkpoints',
      title: 'Find recent shared FCR work checkpoints',
      description: 'Discover only recent reference-only task checkpoints for a granted project, using the existing founder-only continuity ledger. A bounded historical scan is not proof of current progress or complete coverage.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_get_task_checkpoint',
      title: 'Resume an existing FCR task checkpoint',
      description: 'Read one reference-only saved task continuation from an authorized project. Historical context never grants execution, current evidence, or a founder approval.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId', 'taskId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          taskId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$' },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_save_task_checkpoint',
      title: 'Save reference-only FCR task progress',
      description: 'Persist a non-authorizing historical checkpoint in the existing founder-only continuity ledger. Requires founder-bound OAuth and a granted project. No merge, deploy, execution or approval authority.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId', 'destinationOperator', 'continuationInput'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          destinationOperator: { type: 'string', enum: [...OPERATOR_RELAY_SOURCES] },
          continuationInput: {
            type: 'object', additionalProperties: false,
            required: ['sourceMode', 'taskId', 'intentRef', 'contextRefs', 'completedSteps', 'remainingStepIds', 'nextActionRef', 'pendingDecisionRefs', 'observation'],
            properties: {
              sourceMode: { type: 'string', enum: ['chat', 'work'] },
              taskState: { type: 'string', enum: ['ACTIVE', 'RESULT_SUBMITTED', 'VERIFIED', 'CLOSED'] },
              resultRef: { type: ['string', 'null'], maxLength: 256 },
              verificationRefs: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 256 } },
              taskId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$' },
              intentRef: { type: 'string' },
              contextRefs: { type: 'array', maxItems: 40, items: { type: 'string' } },
              completedSteps: { type: 'array', maxItems: 40, items: { type: 'object' } },
              remainingStepIds: { type: 'array', maxItems: 40, items: { type: 'string' } },
              nextActionRef: { type: ['string', 'null'] },
              pendingDecisionRefs: { type: 'array', maxItems: 40, items: { type: 'string' } },
              observation: { type: 'object', description: 'OperatorContinuityInputV2; the server computes fingerprints and validates opaque source references.' },
            },
          },
        },
      },
      annotations: checkpointAnnotations,
    },
    {
      name: 'fcr_audit_change_genealogy',
      title: 'Audit recent GitHub change genealogy',
      description:
        'Read a granted project’s registered GitHub repository and reconstruct a bounded recent-change genealogy: ten PRs by default, every PR commit identity, bounded comments/reviews and file-level diff evidence, recent default-branch commits, and provider-proven commit-to-PR associations. Returns separate failure receipts and never returns raw patch bodies or grants mutation authority.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
          includeComments: { type: 'boolean', default: true },
          includeDiff: { type: 'boolean', default: true },
        },
      },
      annotations: { ...readAnnotations, openWorldHint: true },
    },
    {
      name: 'fcr_preview_skill_route',
      title: 'Preview a fail-closed skill route',
      description:
        'Validate a Chief capability plan against FCR project, exact-head, registry-hash, provider, parallel-lens, and proof requirements. Only inspect/plan/review/draft actions are accepted and executionAllowed is always false.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: [
          'projectId',
          'goal',
          'action',
          'expectedHeadSha',
          'expectedRegistryHash',
          'capabilityPlan',
        ],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          goal: { type: 'string', minLength: 1, maxLength: 2000 },
          action: { type: 'string', enum: [...READ_ONLY_ROUTE_ACTIONS] },
          expectedHeadSha: { type: 'string', pattern: '^[0-9a-fA-F]{40}$' },
          expectedRegistryHash: { type: 'string', pattern: '^[0-9a-fA-F]{64}$' },
          capabilityPlan: { type: 'object', additionalProperties: true },
          provider: { type: 'string', minLength: 1, maxLength: 120 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_relay_operator',
      title: 'Relay a bounded task to a peer AI operator',
      description:
        'Send a bounded research, proposal, or implementation-work task to exactly one named canonical peer operator and return its provider-bound response. Requires OAuth client identity, carries zero mutation authority, never targets DeepSeek Instructor, and never substitutes another provider when the requested operator is unavailable. Semantic peer review is paused by cost-control policy.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['targetOperator', 'capability', 'goal', 'contextSummary'],
        properties: {
          targetOperator: { type: 'string', enum: [...OPERATOR_RELAY_PEERS] },
          capability: { type: 'string', enum: [...RELAY_CAPABILITIES] },
          goal: { type: 'string', minLength: 1, maxLength: 4000 },
          contextSummary: { type: 'string', minLength: 1, maxLength: 12000 },
          sourceRef: { type: 'string', minLength: 1, maxLength: 500 },
          sensitivity: { type: 'string', enum: ['public', 'internal'], default: 'internal' },
        },
      },
      annotations: relayAnnotations,
    },
  ];
  return allowedProjects?.size === 1 && PROJECT_READ_TOOL_ALLOWLISTS.has([...allowedProjects][0])
    ? definitions.filter((tool) => typeof tool.name === 'string' && toolAllowedForProjects(tool.name, allowedProjects))
    : definitions;
}

export function isExternalMcpToolName(value: unknown, allowedProjects?: ReadonlySet<string>): value is ExternalMcpToolName {
  return typeof value === 'string' && toolAllowedForProjects(value, allowedProjects);
}

export function createExternalMcpToolExecutor(
  overrides: ExternalMcpToolDependencies = {},
): (input: {
  name: ExternalMcpToolName;
  arguments: JsonRecord;
  allowedProjects: ReadonlySet<string>;
  identity: ExternalMcpIdentity;
  requestId: string;
}) => Promise<JsonRecord> {
  const env = overrides.env ?? process.env;
  const invokeReadTool = overrides.invokeReadTool ?? defaultInvokeReadTool;
  const listProjects = overrides.listProjects ?? defaultListProjects;
  const listCapabilities = overrides.listCapabilities ?? defaultListCapabilities;
  const getCurrentTruth = overrides.getCurrentTruth ?? defaultGetCurrentTruth;
  const listTaskCheckpoints = overrides.listTaskCheckpoints ?? defaultListTaskCheckpoints;
  const getTaskCheckpoint = overrides.getTaskCheckpoint ?? defaultGetTaskCheckpoint;
  const saveTaskCheckpoint = overrides.saveTaskCheckpoint ?? defaultSaveTaskCheckpoint;
  const auditChangeGenealogy = overrides.auditChangeGenealogy
    ?? ((input) => defaultAuditChangeGenealogy(input, env));
  const previewCapabilityPlan = overrides.previewCapabilityPlan
    ?? ((proposal: Record<string, unknown>) => defaultPreviewCapabilityPlan(proposal, env));
  const previewSkillRoute = overrides.previewSkillRoute ?? defaultPreviewSkillRoute;
  const relayOperatorCall = overrides.relayOperator ?? (async (relayInput) => relayBetweenOperators(
    relayInput,
    createServerOperatorRelayAdapters(env),
  ));
  const recordEvidence = overrides.recordEvidence ?? defaultRecordEvidence;

  return async (input) => {
    const startedAt = Date.now();
    let result: unknown;
    let receiptProject = 'founder-control-room';
    let evidenceRisk: RecordExternalMcpEvidenceInput['risk'] = 'read';
    let relayExternalProviderCall = false;

    if (input.name === 'chief_audit_repository') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, ['owner', 'repo', 'ref', 'acknowledges'], input.name);
      const owner = text(input.arguments.owner, 'owner', 120);
      const repo = text(input.arguments.repo, 'repo', 120);
      const ref = optionalText(input.arguments.ref, 'ref', 200);
      const acknowledges = input.arguments.acknowledges;
      if (acknowledges !== undefined && (
        !Array.isArray(acknowledges)
        || acknowledges.length > 50
        || !acknowledges.every((value) => typeof value === 'string' && new RegExp(AUDIT_RECEIPT_ID_PATTERN).test(value))
        || new Set(acknowledges.map((value) => value.toLowerCase())).size !== acknowledges.length
      )) {
        throw new Error('acknowledges must be an array of at most 50 distinct UUIDv4 receipt IDs');
      }
      receiptProject = 'chief-ai-machine';
      result = await invokeReadTool({
        serverId: 'proofmode',
        projectId: 'chief-ai-machine',
        toolName: 'audit_repository',
        arguments: {
          owner,
          repo,
          ...(ref ? { ref } : {}),
          ...(acknowledges ? { acknowledges } : {}),
        },
      });
    } else if (input.name === 'chief_list_capabilities') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, [], input.name);
      receiptProject = 'chief-ai-machine';
      result = await listCapabilities('chief-ai-machine');
    } else if (input.name === 'chief_preview_capability_plan') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, ['proposal'], input.name);
      if (!isRecord(input.arguments.proposal)) throw new Error('proposal must be an object');
      const goalPlan = input.arguments.proposal.goalPlan;
      if (!isRecord(goalPlan) || goalPlan.project !== 'chief-ai-machine') {
        throw new Error('proposal.goalPlan.project must be chief-ai-machine');
      }
      receiptProject = 'chief-ai-machine';
      result = await previewCapabilityPlan(input.arguments.proposal);
    } else if (input.name === 'fcr_list_projects') {
      allowedProject('founder-control-room', input.allowedProjects);
      noUnexpectedKeys(input.arguments, [], input.name);
      result = await listProjects(input.allowedProjects);
    } else if (input.name === 'fcr_get_current_truth') {
      noUnexpectedKeys(input.arguments, ['projectId'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await getCurrentTruth(receiptProject);
    } else if (input.name === 'fcr_list_task_checkpoints') {
      noUnexpectedKeys(input.arguments, ['projectId', 'limit'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await listTaskCheckpoints({
        projectSlug: receiptProject,
        limit: boundedInteger(input.arguments.limit, 'limit', 1, 20, 10),
      });
    } else if (input.name === 'fcr_get_task_checkpoint') {
      noUnexpectedKeys(input.arguments, ['projectId', 'taskId'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      const taskId = text(input.arguments.taskId, 'taskId', 128);
      if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(taskId)) {
        throw new Error('taskId must be a bounded task identifier');
      }
      result = await getTaskCheckpoint({ projectSlug: receiptProject, taskId });
    } else if (input.name === 'fcr_save_task_checkpoint') {
      if (input.identity.authMode !== 'oauth') throw new Error('Saving a task checkpoint requires founder-bound OAuth');
      noUnexpectedKeys(input.arguments, ['projectId', 'destinationOperator', 'continuationInput'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      if (!isRecord(input.arguments.continuationInput)) throw new Error('continuationInput must be an object');
      const checkpoint = input.arguments.continuationInput as unknown as OperatorExecutionContinuationInput;
      if (!isRecord(checkpoint.observation)) throw new Error('checkpoint observation must be an object');
      const observation = createOperatorContinuityReceiptV2(checkpoint.observation as OperatorContinuityInputV2);
      const sourceOperator = sourceOperatorForIdentity(input.identity, env);
      const destinationOperator = relaySourceOperator(input.arguments.destinationOperator, 'destinationOperator');
      const taskState = checkpoint.taskState ?? 'ACTIVE';
      const prior = await getTaskCheckpoint({ projectSlug: receiptProject, taskId: text(checkpoint.taskId, 'taskId', 128) });
      const priorRecord = isRecord(prior) && isRecord(prior.continuation) && isRecord(prior.continuation.record)
        ? prior.continuation.record as unknown as OperatorExecutionContinuation
        : null;
      const closedAt = taskState === 'CLOSED'
        ? priorRecord?.taskState === 'CLOSED' && priorRecord.closedAt
          ? priorRecord.closedAt
          : new Date().toISOString()
        : null;
      const continuation = createOperatorExecutionContinuation({
        ...checkpoint,
        sourceOperator,
        destinationOperator,
        taskState,
        resultRef: taskState === 'ACTIVE' ? null : checkpoint.resultRef ?? priorRecord?.resultRef ?? null,
        resultSubmittedByOperator: taskState === 'ACTIVE' ? null
          : taskState === 'RESULT_SUBMITTED' ? sourceOperator
            : priorRecord?.resultSubmittedByOperator ?? null,
        verificationRefs: taskState === 'VERIFIED' ? checkpoint.verificationRefs ?? []
          : taskState === 'CLOSED' ? priorRecord?.verificationRefs ?? [] : [],
        verifiedByOperator: taskState === 'VERIFIED' ? sourceOperator
          : taskState === 'CLOSED' ? priorRecord?.verifiedByOperator ?? null : null,
        closedAt,
        observation,
      });
      if (continuation.observation.projectSlug !== receiptProject) throw new Error('Checkpoint project does not match caller grant');
      evidenceRisk = 'external_side_effect';
      result = await saveTaskCheckpoint({ projectSlug: receiptProject, continuation });
    } else if (input.name === 'fcr_audit_change_genealogy') {
      noUnexpectedKeys(input.arguments, ['projectId', 'limit', 'includeComments', 'includeDiff'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await auditChangeGenealogy({
        projectSlug: receiptProject,
        limit: boundedInteger(input.arguments.limit, 'limit', 1, 20, 10),
        includeComments: optionalBoolean(input.arguments.includeComments, 'includeComments', true),
        includeDiff: optionalBoolean(input.arguments.includeDiff, 'includeDiff', true),
      });
    } else if (input.name === 'fcr_relay_operator') {
      receiptProject = allowedProject('founder-control-room', input.allowedProjects);
      noUnexpectedKeys(
        input.arguments,
        ['targetOperator', 'capability', 'goal', 'contextSummary', 'sourceRef', 'sensitivity'],
        input.name,
      );
      const fromOperator = sourceOperatorForIdentity(input.identity, env);
      const toOperator = relayOperator(input.arguments.targetOperator, 'targetOperator');
      if (fromOperator === toOperator) throw new Error('operator relay requires a distinct target operator');
      const relayInput = {
        fromOperator,
        toOperator,
        capability: relayCapability(input.arguments.capability),
        goal: text(input.arguments.goal, 'goal', 4000),
        contextSummary: text(input.arguments.contextSummary, 'contextSummary', 12000),
        sourceRef: optionalText(input.arguments.sourceRef, 'sourceRef', 500) ?? null,
        sensitivity: relaySensitivity(input.arguments.sensitivity),
      };
      try {
        result = await relayOperatorCall(relayInput);
      } catch (error) {
        const failure = relayFailureEvidence(error, toOperator);
        const failedExternalProviderCall = failure.externalProviderCall === true;
        try {
          await recordEvidence({
            identity: input.identity,
            requestId: input.requestId,
            projectSlug: receiptProject,
            toolName: input.name,
            arguments: input.arguments,
            result: failure,
            durationMs: Math.max(0, Date.now() - startedAt),
            risk: failedExternalProviderCall ? 'external_side_effect' : 'read',
            outcomeStatus: 'failed',
            failure: {
              code: typeof failure.code === 'string' ? failure.code : 'external_mcp_failed',
              provider: typeof failure.provider === 'string' ? failure.provider : undefined,
              externalProviderCall: failedExternalProviderCall,
            },
          });
        } catch {
          throw new Error(
            failedExternalProviderCall
              ? 'operator relay evidence recording failed after external provider call'
              : 'operator relay evidence recording failed before external provider call',
          );
        }
        throw error;
      }
      relayExternalProviderCall = relayResultHasProviderEvidence(result);
      evidenceRisk = relayExternalProviderCall ? 'external_side_effect' : 'read';
    } else {
      noUnexpectedKeys(
        input.arguments,
        [
          'projectId',
          'goal',
          'action',
          'expectedHeadSha',
          'expectedRegistryHash',
          'capabilityPlan',
          'provider',
        ],
        input.name,
      );
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      const action = text(input.arguments.action, 'action', 40) as FcrSkillRouterAction;
      if (!READ_ONLY_ROUTE_ACTIONS.has(action)) {
        throw new Error('fcr_preview_skill_route accepts only inspect, plan, review, or draft');
      }
      const expectedHeadSha = text(input.arguments.expectedHeadSha, 'expectedHeadSha', 40);
      const expectedRegistryHash = text(
        input.arguments.expectedRegistryHash,
        'expectedRegistryHash',
        64,
      );
      if (!FULL_SHA.test(expectedHeadSha)) throw new Error('expectedHeadSha must be a full Git SHA');
      if (!HASH.test(expectedRegistryHash)) throw new Error('expectedRegistryHash must be sha256');
      if (!isRecord(input.arguments.capabilityPlan)) throw new Error('capabilityPlan must be an object');
      result = await previewSkillRoute({
        goal: text(input.arguments.goal, 'goal', 2000),
        action,
        projectSlug: receiptProject,
        expectedHeadSha,
        expectedRegistryHash,
        capabilityPlan: input.arguments.capabilityPlan as unknown as V10CapabilityPlan,
        provider: optionalText(input.arguments.provider, 'provider', 120) ?? 'github',
      });
    }

    const receipt = await recordEvidence({
      identity: input.identity,
      requestId: input.requestId,
      projectSlug: receiptProject,
      toolName: input.name,
      arguments: input.arguments,
      result,
      durationMs: Math.max(0, Date.now() - startedAt),
      risk: evidenceRisk,
    });

    const relay = input.name === 'fcr_relay_operator';
    const checkpointWrite = input.name === 'fcr_save_task_checkpoint';
    return {
      data: result,
      receipt,
      governanceBoundary: {
        readOrPreviewOnly: !relay && !checkpointWrite,
        internalCheckpointPersistenceOnly: checkpointWrite,
        externalProviderCall: relay ? relayExternalProviderCall : false,
        mutationAuthority: false,
        executionAllowed: false,
        founderApprovalGranted: false,
        cookiesUsed: false,
        fingerprintsUsed: false,
      },
    };
  };
};
const RELAY_SENSITIVITIES = new Set<RelaySensitivity>(['public', 'internal']);
const FULL_SHA = /^[0-9a-f]{40}$/i;
const HASH = /^[0-9a-f]{64}$/i;
const PROJECT_SLUG = /^[a-z0-9][a-z0-9-]{0,119}$/;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function relayResultHasProviderEvidence(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const response = isRecord(value.response) ? value.response : null;
  const evidenceRefs = Array.isArray(response?.evidenceRefs) ? response.evidenceRefs : [];
  return evidenceRefs.some((entry) => typeof entry === 'string' && entry.startsWith('provider:'));
}

function relayFailureEvidence(error: unknown, targetOperator: RelayOperatorId): JsonRecord {
  const providerBoundary = error instanceof OperatorRelayProviderBoundaryError ? error : null;
  const dispatch = error instanceof OperatorRelayDispatchError ? error : null;
  const externalProviderCall = providerBoundary !== null || dispatch?.externalProviderCall === true;
  return {
    contract: 'fcr/operator-relay-failure@v1',
    status: 'failed',
    targetOperator,
    externalProviderCall,
    ...(providerBoundary ? {
      provider: providerBoundary.provider,
      code: 'provider_boundary_failure',
    } : dispatch ? {
      code: dispatch.code,
    } : {
      code: 'relay_failed_before_provider',
    }),
  };
}

function text(value: unknown, field: string, maxLength = 200): string {
  if (typeof value !== 'string') throw new Error(`${field} must be a string`);
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`${field} must contain 1-${maxLength} characters`);
  }
  return normalized;
}

function optionalText(value: unknown, field: string, maxLength = 200): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  return text(value, field, maxLength);
}

function noUnexpectedKeys(value: JsonRecord, allowed: readonly string[], label: string): void {
  const allowedSet = new Set(allowed);
  const unexpected = Object.keys(value).filter((key) => !allowedSet.has(key)).sort();
  if (unexpected.length > 0) {
    throw new Error(`${label} contains unexpected fields: ${unexpected.join(', ')}`);
  }
}

function projectSlug(value: unknown): string {
  const slug = text(value, 'projectId', 120);
  if (!PROJECT_SLUG.test(slug)) throw new Error('projectId is not a valid project slug');
  return slug;
}

function boundedInteger(value: unknown, field: string, min: number, max: number, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new Error(`${field} must be an integer between ${min} and ${max}`);
  }
  return value as number;
}

function optionalBoolean(value: unknown, field: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Error(`${field} must be a boolean`);
  return value;
}

function allowedProject(slug: string, allowedProjects: ReadonlySet<string>): string {
  if (!allowedProjects.has(slug)) {
    throw new Error('Requested project is outside this remote MCP grant');
  }
  return slug;
}

function relayOperator(value: unknown, field: string): RelayOperatorId {
  const operator = text(value, field, 40) as RelayOperatorId;
  if (!RELAY_OPERATORS.has(operator)) throw new Error(`${field} is not a peer relay operator`);
  return operator;
}

function relaySourceOperator(value: unknown, field: string): RelaySourceId {
  const operator = text(value, field, 40) as RelaySourceId;
  if (!RELAY_SOURCES.has(operator)) throw new Error(`${field} is not an allowed relay source identity`);
  return operator;
}

function relayCapability(value: unknown): RelayCapability {
  const capability = text(value, 'capability', 40) as RelayCapability;
  if (!RELAY_CAPABILITIES.has(capability)) {
    throw new Error('capability must be research, propose, review, or implement');
  }
  return capability;
}

function relaySensitivity(value: unknown): RelaySensitivity {
  const sensitivity = text(value ?? 'internal', 'sensitivity', 20) as RelaySensitivity;
  if (!RELAY_SENSITIVITIES.has(sensitivity)) {
    throw new Error('sensitivity must be public or internal');
  }
  return sensitivity;
}

function configuredOperatorClientMap(env: NodeJS.ProcessEnv): Map<string, RelaySourceId> {
  const raw = env.FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP?.trim();
  if (!raw) return new Map();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP must be valid JSON');
  }
  if (!isRecord(parsed)) throw new Error('FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP must be an object');
  const entries: Array<[string, RelaySourceId]> = [];
  for (const [clientId, value] of Object.entries(parsed)) {
    if (!clientId.trim()) throw new Error('operator client mapping contains an empty client id');
    entries.push([clientId.trim(), relaySourceOperator(value, 'mapped operator')]);
  }
  return new Map(entries);
}

function sourceOperatorForIdentity(identity: ExternalMcpIdentity, env: NodeJS.ProcessEnv): RelaySourceId {
  if (identity.authMode !== 'oauth') {
    throw new Error('operator relay requires OAuth-bound client identity');
  }
  const operator = configuredOperatorClientMap(env).get(identity.clientId);
  if (!operator) throw new Error('OAuth client is not mapped to a peer relay operator');
  return operator;
}

async function defaultInvokeReadTool(input: {
  serverId: string;
  projectId: string;
  toolName: string;
  arguments: Record<string, unknown>;
}) {
  const hub = await hubForMcpProject(input.serverId, input.projectId);
  const result = await hub.invoke(input);
  if (result.policy.decision !== 'allow' || result.policy.risk !== 'read') {
    throw new Error('Remote read MCP refused a non-read policy result.');
  }
  return result;
}

async function projectRow(slug: string) {
  const { data, error } = await supabase
    .from('projects')
    .select('id,slug,name,repo_provider,repo_identifier,status,risk_level,updated_at')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(`project_lookup_failed:${error.message}`);
  if (!data) throw new Error(`Project is not registered: ${slug}`);
  return data as {
    id: string;
    slug: string;
    name: string;
    repo_provider: string;
    repo_identifier: string | null;
    status: string;
    risk_level: string;
    updated_at: string;
  };
}

async function defaultListTaskCheckpoints(input: { projectSlug: string; limit: number }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier) throw new Error('Project has no registered repository');
  return listRecentOperatorExecutionContinuations(project.slug, project.repo_identifier, input.limit);
}

async function defaultGetTaskCheckpoint(input: { projectSlug: string; taskId: string }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier) throw new Error('Project has no registered repository');
  const continuation = await readOperatorExecutionContinuation(
    project.slug, project.repo_identifier, input.taskId,
  );
  const invalidated = continuation?.invalidatedAt !== null && continuation !== null;
  return {
    found: continuation !== null,
    continuation,
    resumeState: continuation === null ? 'NOT_FOUND' : invalidated ? 'INVALID' : 'REVALIDATE',
    resumeAllowed: false,
    revalidationRequired: continuation !== null,
    currentEvidenceVerified: false,
    executionAuthorityFromHandoff: false,
  };
}

async function defaultSaveTaskCheckpoint(input: { projectSlug: string; continuation: OperatorExecutionContinuation }) {
  const project = await projectRow(input.projectSlug);
  if (!project.repo_identifier || project.repo_identifier.toLowerCase() !== input.continuation.observation.repositoryFullName.toLowerCase()) {
    throw new Error('Checkpoint repository does not match registered project');
  }
  const { disposition, stored } = await storeOperatorExecutionContinuation(input.continuation);
  return {
    disposition, recordId: stored.id, taskId: stored.record.taskId,
    observedAt: stored.record.observation.observedAt,
    status: 'PERSISTED_NOT_REVALIDATED' as const,
    taskState: stored.record.taskState ?? 'ACTIVE',
    sourceOperator: stored.record.sourceOperator ?? null,
    destinationOperator: stored.record.destinationOperator ?? null,
    currentEvidenceVerified: false as const,
    executionAuthorityFromHandoff: false as const,
  };
}

async function defaultAuditChangeGenealogy(
  input: {
    projectSlug: string;
    limit: number;
    includeComments: boolean;
    includeDiff: boolean;
  },
  env: NodeJS.ProcessEnv,
) {
  const project = await projectRow(input.projectSlug);
  if (project.repo_provider.trim().toLowerCase() !== 'github' || !project.repo_identifier?.trim()) {
    throw new Error('Project does not have a registered GitHub repository');
  }
  const repository = project.repo_identifier.trim();
  const provider = await createAppAwareRepositoryProvider({
    slug: project.slug,
    repoProvider: project.repo_provider,
    repoIdentifier: repository,
  }, env);
  if (!provider.readChangeGenealogyEvidence) {
    throw new Error('Configured repository provider does not expose change-genealogy evidence');
  }
  const reader: GitHubChangeGenealogyReaderLike = {
    readGenealogyEvidence: async (options) => {
      const evidence = await provider.readChangeGenealogyEvidence!(project.slug, options);
      return evidence as GitHubChangeGenealogyEvidence;
    },
  };
  return auditGitHubChangeGenealogy(reader, {
    repository,
    limit: input.limit,
    includeComments: input.includeComments,
    includeDiff: input.includeDiff,
  });
}

async function defaultListProjects(allowedProjects: ReadonlySet<string>) {
  const slugs = [...allowedProjects].sort();
  if (slugs.length === 0) return [];
  const { data, error } = await supabase
    .from('projects')
    .select('slug,name,repo_provider,repo_identifier,status,risk_level,updated_at')
    .in('slug', slugs)
    .order('slug', { ascending: true });
  if (error) throw new Error(`project_list_failed:${error.message}`);
  return (data ?? []).map((project) => ({
    slug: project.slug,
    name: project.name,
    repositoryProvider: project.repo_provider,
    repositoryIdentifier: project.repo_identifier,
    status: project.status,
    riskLevel: project.risk_level,
    updatedAt: project.updated_at,
  }));
}

async function capabilityEvidence(slug: string) {
  const project = await projectRow(slug);
  const { data, error } = await supabase
    .from('repository_capability_evidence')
    .select('capability_id,claimed_status,observed_status,evidence_paths,missing_evidence_paths,required_signal_ids,failed_signal_ids,reason,commit_sha,last_verified_at,updated_at,usage_assertion_ids,failed_usage_assertion_ids')
    .eq('project_id', project.id)
    .order('capability_id', { ascending: true });
  if (error) throw new Error(`capability_evidence_failed:${error.message}`);
  return {
    project,
    capabilities: (data ?? []).map((capability) => ({
      id: capability.capability_id,
      claimedStatus: capability.claimed_status,
      observedStatus: capability.observed_status,
      sourceCommitSha: capability.commit_sha,
      evidencePaths: capability.evidence_paths ?? [],
      missingEvidencePaths: capability.missing_evidence_paths ?? [],
      requiredSignalIds: capability.required_signal_ids ?? [],
      failedSignalIds: capability.failed_signal_ids ?? [],
      usageAssertionIds: capability.usage_assertion_ids ?? [],
      failedUsageAssertionIds: capability.failed_usage_assertion_ids ?? [],
      reason: capability.reason,
      lastVerifiedAt: capability.last_verified_at,
      updatedAt: capability.updated_at,
      authority: 'observation_only',
    })),
  };
}

async function defaultListCapabilities(slug: string) {
  const evidence = await capabilityEvidence(slug);
  return {
    project: evidence.project.slug,
    repository: evidence.project.repo_identifier,
    source: 'repository_capability_evidence',
    trustedRegistrySnapshot: false,
    executionAuthority: false,
    capabilities: evidence.capabilities,
  };
}

type TruthWeaverLegalReceipt = {
  schema: 'juss/legal-evidence-receipt@v1';
  project: string;
  source: 'truth-weaver';
  researchStatus: 'VERIFIED_SOURCES' | 'PARTIAL' | 'JURISDICTION UNKNOWN' | 'LIVE_RETRIEVAL_UNAVAILABLE';
  fingerprint: string;
  freshness: 'FRESH' | 'STALE' | 'UNBOUND';
  observedAt: string;
  authorizing: false;
  complianceVerified: false;
};

export function parseTruthWeaverEvidenceReference(value: unknown, project: string): { receipt: TruthWeaverLegalReceipt; claimRevision: number } | null {
  if (typeof value !== 'string' || !PROJECT_SLUG.test(project)) return null;
  let url: URL;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'truthweaver:' || url.hostname !== 'sha256' ||
      url.username || url.password || url.port || url.hash) return null;
  const fingerprint = url.pathname.startsWith('/') ? url.pathname.slice(1) : '';
  const keys = [...url.searchParams.keys()].sort();
  if (!/^[a-f0-9]{64}$/.test(fingerprint) || /^0+$/.test(fingerprint) ||
      keys.join(',') !== 'claimRevision,freshness,observedAt,status' ||
      url.searchParams.getAll('freshness').length !== 1 ||
      url.searchParams.getAll('observedAt').length !== 1 ||
      url.searchParams.getAll('status').length !== 1 ||
      url.searchParams.getAll('claimRevision').length !== 1) return null;
  const researchStatus = url.searchParams.get('status');
  const freshness = url.searchParams.get('freshness');
  const observedAt = url.searchParams.get('observedAt');
  const claimRevision = Number(url.searchParams.get('claimRevision'));
  if (!Number.isSafeInteger(claimRevision) || claimRevision < 1 || !researchStatus || !['VERIFIED_SOURCES','PARTIAL','JURISDICTION UNKNOWN','LIVE_RETRIEVAL_UNAVAILABLE'].includes(researchStatus) ||
      !freshness || !['FRESH','STALE','UNBOUND'].includes(freshness) || !observedAt) return null;
  const observedTime = Date.parse(observedAt);
  if (!Number.isFinite(observedTime) || observedTime <= 0 ||
      new Date(observedTime).toISOString() !== observedAt || observedTime > Date.now()) return null;
  return {
    receipt: {
      schema: 'juss/legal-evidence-receipt@v1',
      project,
      source: 'truth-weaver',
      researchStatus: researchStatus as TruthWeaverLegalReceipt['researchStatus'],
      fingerprint,
      freshness: freshness as TruthWeaverLegalReceipt['freshness'],
      observedAt,
      authorizing: false,
      complianceVerified: false,
    },
    claimRevision,
  };
}

async function listTruthWeaverLegalEvidence(projectId: string, projectSlug: string) {
  const { data: claims, error: claimsError } = await supabase
    .from('truth_claims')
    .select('id,revision')
    .eq('project_id', projectId)
    .order('updated_at', { ascending: false })
    .limit(100);
  if (claimsError) throw new Error(`legal_evidence_claims_failed:${claimsError.message}`);
  const claimRows = claims ?? [];
  const claimIds = claimRows.map((claim) => claim.id).filter((id): id is string => typeof id === 'string');
  if (claimIds.length === 0) return { receipts: [], rejectedCount: 0 };

  const { data: links, error: linksError } = await supabase
    .from('truth_claim_evidence')
    .select('claim_id,evidence_id,relation')
    .in('claim_id', claimIds)
    .eq('relation', 'context')
    .order('created_at', { ascending: false })
    .limit(200);
  if (linksError) throw new Error(`legal_evidence_links_failed:${linksError.message}`);
  const linkRows = links ?? [];
  const evidenceIds = [...new Set(linkRows.map((link) => link.evidence_id).filter((id): id is string => typeof id === 'string'))];
  if (evidenceIds.length === 0) return { receipts: [], rejectedCount: 0 };

  const { data: evidenceRows, error: evidenceError } = await supabase
    .from('evidence')
    .select('id,project_id,kind,status,provider,details_ref,created_at')
    .in('id', evidenceIds)
    .eq('project_id', projectId)
    .eq('kind', 'legal_research_receipt')
    .eq('status', 'pending')
    .eq('provider', 'legal')
    .order('created_at', { ascending: false })
    .limit(20);
  if (evidenceError) throw new Error(`legal_evidence_read_failed:${evidenceError.message}`);
  const evidenceById = new Map((evidenceRows ?? []).map((evidence) => [evidence.id, evidence]));
  const claimById = new Map(claimRows.map((claim) => [claim.id, claim]));
  const receipts: JsonRecord[] = [];
  let rejectedCount = 0;
  for (const link of linkRows) {
    const evidence = evidenceById.get(link.evidence_id);
    const claim = claimById.get(link.claim_id);
    if (!evidence || !claim) continue;
    const parsedReference = parseTruthWeaverEvidenceReference(evidence.details_ref, projectSlug);
    if (!parsedReference) { rejectedCount += 1; continue; }
    receipts.push({
      claimId: link.claim_id,
      claimRevision: parsedReference.claimRevision,
      currentClaimRevision: claim.revision,
      evidenceId: evidence.id,
      evidenceStatus: evidence.status,
      relation: link.relation,
      createdAt: evidence.created_at,
      receipt: parsedReference.receipt,
    });
    if (receipts.length >= 20) break;
  }
  return { receipts, rejectedCount };
}

async function defaultGetCurrentTruth(slug: string) {
  const evidence = await capabilityEvidence(slug);
  const project = evidence.project;
  const [runs, findings, manifest, legalEvidence] = await Promise.all([
    supabase
      .from('repository_verification_runs')
      .select('id,source,repository_provider,repository_identifier,branch,commit_sha,manifest_hash,overall_status,signature_verified,scanned_at,received_at')
      .eq('project_id', project.id)
      .order('received_at', { ascending: false })
      .limit(1),
    supabase
      .from('repository_findings')
      .select('fingerprint,category,severity,status,title,suggested_action,first_seen_at,last_seen_at,resolved_at')
      .eq('project_id', project.id)
      .order('last_seen_at', { ascending: false }),
    supabase
      .from('project_manifests')
      .select('repository_provider,repository_identifier,path,commit_sha,content_hash,schema_version,validation_status,validation_errors,default_branch,observed_at')
      .eq('project_id', project.id)
      .is('superseded_at', null)
      .order('observed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    listTruthWeaverLegalEvidence(project.id, project.slug),
  ]);

  const firstError = runs.error ?? findings.error ?? manifest.error;
  if (firstError) throw new Error(`current_truth_failed:${firstError.message}`);
  const latestRun = runs.data?.[0] ?? null;
  const openFindings = (findings.data ?? []).filter((finding) => finding.status === 'open');

  return {
    project: {
      slug: project.slug,
      name: project.name,
      repositoryProvider: project.repo_provider,
      repositoryIdentifier: project.repo_identifier,
      status: project.status,
      riskLevel: project.risk_level,
      updatedAt: project.updated_at,
    },
    exactTarget: latestRun ? {
      branch: latestRun.branch,
      commitSha: latestRun.commit_sha,
      repository: latestRun.repository_identifier,
    } : null,
    latestVerification: latestRun ? {
      id: latestRun.id,
      source: latestRun.source,
      overallStatus: latestRun.overall_status,
      manifestHash: latestRun.manifest_hash,
      signatureVerified: latestRun.signature_verified,
      scannedAt: latestRun.scanned_at,
      receivedAt: latestRun.received_at,
    } : null,
    manifest: manifest.data ? {
      path: manifest.data.path,
      commitSha: manifest.data.commit_sha,
      contentHash: manifest.data.content_hash,
      schemaVersion: manifest.data.schema_version,
      validationStatus: manifest.data.validation_status,
      validationErrors: manifest.data.validation_errors ?? [],
      defaultBranch: manifest.data.default_branch,
      observedAt: manifest.data.observed_at,
    } : null,
    capabilities: evidence.capabilities,
    legalEvidence: legalEvidence.receipts,
    legalEvidenceRejectedCount: legalEvidence.rejectedCount,
    legalEvidenceBoundary: { domain: 'world', complianceVerified: false, actionAuthority: false },
    findings: openFindings.map((finding) => ({
      fingerprint: finding.fingerprint,
      category: finding.category,
      severity: finding.severity,
      title: finding.title,
      suggestedAction: finding.suggested_action,
      firstSeenAt: finding.first_seen_at,
      lastSeenAt: finding.last_seen_at,
    })),
    truthBoundary: {
      repositoryEvidenceOnly: true,
      liveRuntimeVerified: false,
      executionAuthority: false,
    },
  };
}

function chiefBaseUrl(env: NodeJS.ProcessEnv): URL {
  const configured = env.CHIEF_AI_BASE_URL?.trim();
  if (!configured) throw new Error('CHIEF_AI_BASE_URL is not configured');
  const url = new URL(configured);
  if (url.protocol !== 'https:') throw new Error('CHIEF_AI_BASE_URL must use https');
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  return url;
}

async function defaultPreviewCapabilityPlan(
  proposal: Record<string, unknown>,
  env: NodeJS.ProcessEnv,
) {
  const baseUrl = chiefBaseUrl(env);
  const endpoint = new URL('/api/chief/capability-plan', baseUrl);
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(proposal),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    const message = isRecord(body) && isRecord(body.error) && typeof body.error.message === 'string'
      ? body.error.message
      : `Chief capability-plan preview failed with HTTP ${response.status}`;
    throw new Error(message);
  }
  return body;
}

function defaultPreviewSkillRoute(input: {
  goal: string;
  action: FcrSkillRouterAction;
  projectSlug: string;
  expectedHeadSha: string;
  expectedRegistryHash: string;
  capabilityPlan: V10CapabilityPlan;
  provider: string;
}) {
  return routeFcrSkills({
    goal: input.goal,
    action: input.action,
    projectSlug: input.projectSlug,
    expectedHeadSha: input.expectedHeadSha,
    expectedRegistryHash: input.expectedRegistryHash,
    capabilityPlan: input.capabilityPlan,
    repository: { projectId: input.projectSlug, provider: input.provider },
  });
}

function boundedEvidenceLabel(value: string | undefined, fallback: string): string {
  const normalized = value?.trim();
  if (!normalized) return fallback;
  return normalized.slice(0, 120).replace(/[^a-zA-Z0-9._:-]/g, '_');
}

export function buildExternalMcpEvidenceRow(
  projectId: string,
  input: RecordExternalMcpEvidenceInput,
): Record<string, unknown> {
  const inputDigest = requestHash(input.arguments);
  const resultDigest = requestHash(input.result);
  const costEstimateAvailable = input.estimatedCostUsd !== undefined;
  const outcomeStatus = input.outcomeStatus ?? 'passed';
  const failure = outcomeStatus === 'failed'
    ? {
        code: boundedEvidenceLabel(input.failure?.code, 'external_mcp_failed'),
        provider: input.failure?.provider
          ? boundedEvidenceLabel(input.failure.provider, 'unknown')
          : null,
        externalProviderCall: input.failure?.externalProviderCall === true,
      }
    : undefined;

  return {
    project_id: projectId,
    server_id: 'founder-control-room-external',
    tool_name: input.toolName,
    risk: input.risk ?? 'read',
    policy_decision: 'allow',
    status: outcomeStatus,
    request_hash: inputDigest,
    request_summary: {
      contract: 'founder-control-room/external-mcp-receipt@v1',
      requestId: input.requestId,
      projectSlug: input.projectSlug,
      argumentKeys: Object.keys(input.arguments).sort(),
      actorHash: requestHash(input.identity.userId),
      clientHash: requestHash(input.identity.clientId),
      authMode: input.identity.authMode,
      cookiesUsed: false,
      fingerprintsUsed: false,
    },
    response_summary: {
      resultHash: resultDigest,
      rawResultStored: false,
      costEstimateAvailable,
      ...(failure ? { failure } : {}),
    },
    duration_ms: input.durationMs,
    estimated_cost_usd: input.estimatedCostUsd ?? 0,
  };
}

async function defaultRecordEvidence(
  input: RecordExternalMcpEvidenceInput,
): Promise<ExternalMcpReceipt> {
  const project = await projectRow(input.projectSlug);
  const inputDigest = requestHash(input.arguments);
  const resultDigest = requestHash(input.result);
  const { data, error } = await supabase
    .from('mcp_tool_calls')
    .insert(buildExternalMcpEvidenceRow(project.id, input))
    .select('id,created_at')
    .single();

  if (error || !data) {
    throw new Error(`evidence_persistence_unavailable:${error?.message ?? 'missing receipt row'}`);
  }

  return {
    contract: 'founder-control-room/external-mcp-receipt@v1',
    id: data.id,
    projectSlug: input.projectSlug,
    toolName: input.toolName,
    requestHash: inputDigest,
    resultHash: resultDigest,
    createdAt: data.created_at,
    privacy: {
      cookiesUsed: false,
      fingerprintsUsed: false,
      rawArgumentsStored: false,
      rawResultStored: false,
    },
  };
}

export function externalMcpToolDefinitions(allowedProjects?: ReadonlySet<string>): JsonRecord[] {
  const readAnnotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const checkpointAnnotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  const relayAnnotations = {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: true,
  };
  const definitions: JsonRecord[] = [
    {
      name: 'chief_audit_repository',
      title: 'Audit repository evidence with Chief',
      description:
        'Read public GitHub repository evidence through Chief ProofMode and return claim/implementation/test/deployment/verification layers plus redacted proof receipts. Never mutates a repository.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['owner', 'repo'],
        properties: {
          owner: { type: 'string', minLength: 1, maxLength: 120 },
          repo: { type: 'string', minLength: 1, maxLength: 120 },
          ref: { type: 'string', minLength: 1, maxLength: 200 },
          acknowledges: {
            type: 'array',
            maxItems: 50,
            uniqueItems: true,
            items: { type: 'string', format: 'uuid' },
          },
        },
      },
      annotations: { ...readAnnotations, openWorldHint: true },
    },
    {
      name: 'chief_list_capabilities',
      title: 'List observed Chief capabilities',
      description:
        'List sanitized capability metadata observed for chief-ai-machine. This is repository evidence, not a trusted registry snapshot and not execution authority.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readAnnotations,
    },
    {
      name: 'chief_preview_capability_plan',
      title: 'Preview a Chief capability plan',
      description:
        'Ask Chief to compose a proposal-only capability plan from a supplied goal plan and registry snapshot. The result cannot execute, approve, merge, deploy, migrate, send, or delete anything.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['proposal'],
        properties: {
          proposal: { type: 'object', additionalProperties: true },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_list_projects',
      title: 'List granted Founder Control Room projects',
      description:
        'List only sanitized project registry rows included in the server-held OAuth/static grant. Secret refs, provider credentials, private content, and cross-project rows are excluded.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_get_current_truth',
      title: 'Get current project truth',
      description:
        'Read the latest exact-head repository verification, manifest status, capability evidence, and open findings for one granted project. Repository evidence is never promoted into live runtime proof.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_list_task_checkpoints',
      title: 'Find recent shared FCR work checkpoints',
      description: 'Discover only recent reference-only task checkpoints for a granted project, using the existing founder-only continuity ledger. A bounded historical scan is not proof of current progress or complete coverage.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_get_task_checkpoint',
      title: 'Resume an existing FCR task checkpoint',
      description: 'Read one reference-only saved task continuation from an authorized project. Historical context never grants execution, current evidence, or a founder approval.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId', 'taskId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          taskId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$' },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_save_task_checkpoint',
      title: 'Save reference-only FCR task progress',
      description: 'Persist a non-authorizing historical checkpoint in the existing founder-only continuity ledger. Requires founder-bound OAuth and a granted project. No merge, deploy, execution or approval authority.',
      inputSchema: {
        type: 'object', additionalProperties: false, required: ['projectId', 'destinationOperator', 'continuationInput'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          destinationOperator: { type: 'string', enum: [...OPERATOR_RELAY_SOURCES] },
          continuationInput: {
            type: 'object', additionalProperties: false,
            required: ['sourceMode', 'taskId', 'intentRef', 'contextRefs', 'completedSteps', 'remainingStepIds', 'nextActionRef', 'pendingDecisionRefs', 'observation'],
            properties: {
              sourceMode: { type: 'string', enum: ['chat', 'work'] },
              taskState: { type: 'string', enum: ['ACTIVE', 'RESULT_SUBMITTED', 'VERIFIED', 'CLOSED'] },
              resultRef: { type: ['string', 'null'], maxLength: 256 },
              verificationRefs: { type: 'array', maxItems: 40, items: { type: 'string', maxLength: 256 } },
              taskId: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$' },
              intentRef: { type: 'string' },
              contextRefs: { type: 'array', maxItems: 40, items: { type: 'string' } },
              completedSteps: { type: 'array', maxItems: 40, items: { type: 'object' } },
              remainingStepIds: { type: 'array', maxItems: 40, items: { type: 'string' } },
              nextActionRef: { type: ['string', 'null'] },
              pendingDecisionRefs: { type: 'array', maxItems: 40, items: { type: 'string' } },
              observation: { type: 'object', description: 'OperatorContinuityInputV2; the server computes fingerprints and validates opaque source references.' },
            },
          },
        },
      },
      annotations: checkpointAnnotations,
    },
    {
      name: 'fcr_audit_change_genealogy',
      title: 'Audit recent GitHub change genealogy',
      description:
        'Read a granted project’s registered GitHub repository and reconstruct a bounded recent-change genealogy: ten PRs by default, every PR commit identity, bounded comments/reviews and file-level diff evidence, recent default-branch commits, and provider-proven commit-to-PR associations. Returns separate failure receipts and never returns raw patch bodies or grants mutation authority.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['projectId'],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          limit: { type: 'integer', minimum: 1, maximum: 20, default: 10 },
          includeComments: { type: 'boolean', default: true },
          includeDiff: { type: 'boolean', default: true },
        },
      },
      annotations: { ...readAnnotations, openWorldHint: true },
    },
    {
      name: 'fcr_preview_skill_route',
      title: 'Preview a fail-closed skill route',
      description:
        'Validate a Chief capability plan against FCR project, exact-head, registry-hash, provider, parallel-lens, and proof requirements. Only inspect/plan/review/draft actions are accepted and executionAllowed is always false.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: [
          'projectId',
          'goal',
          'action',
          'expectedHeadSha',
          'expectedRegistryHash',
          'capabilityPlan',
        ],
        properties: {
          projectId: { type: 'string', minLength: 1, maxLength: 120 },
          goal: { type: 'string', minLength: 1, maxLength: 2000 },
          action: { type: 'string', enum: [...READ_ONLY_ROUTE_ACTIONS] },
          expectedHeadSha: { type: 'string', pattern: '^[0-9a-fA-F]{40}$' },
          expectedRegistryHash: { type: 'string', pattern: '^[0-9a-fA-F]{64}$' },
          capabilityPlan: { type: 'object', additionalProperties: true },
          provider: { type: 'string', minLength: 1, maxLength: 120 },
        },
      },
      annotations: readAnnotations,
    },
    {
      name: 'fcr_relay_operator',
      title: 'Relay a bounded task to a peer AI operator',
      description:
        'Send a bounded research, proposal, review, or implementation-work task to exactly one named canonical peer operator and return its provider-bound response. Requires OAuth client identity, carries zero mutation authority, never targets DeepSeek Instructor, and never substitutes another provider when the requested operator is unavailable.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['targetOperator', 'capability', 'goal', 'contextSummary'],
        properties: {
          targetOperator: { type: 'string', enum: [...OPERATOR_RELAY_PEERS] },
          capability: { type: 'string', enum: ['research', 'propose', 'review', 'implement'] },
          goal: { type: 'string', minLength: 1, maxLength: 4000 },
          contextSummary: { type: 'string', minLength: 1, maxLength: 12000 },
          sourceRef: { type: 'string', minLength: 1, maxLength: 500 },
          sensitivity: { type: 'string', enum: ['public', 'internal'], default: 'internal' },
        },
      },
      annotations: relayAnnotations,
    },
  ];
  return allowedProjects?.size === 1 && PROJECT_READ_TOOL_ALLOWLISTS.has([...allowedProjects][0])
    ? definitions.filter((tool) => typeof tool.name === 'string' && toolAllowedForProjects(tool.name, allowedProjects))
    : definitions;
}

export function isExternalMcpToolName(value: unknown, allowedProjects?: ReadonlySet<string>): value is ExternalMcpToolName {
  return typeof value === 'string' && toolAllowedForProjects(value, allowedProjects);
}

export function createExternalMcpToolExecutor(
  overrides: ExternalMcpToolDependencies = {},
): (input: {
  name: ExternalMcpToolName;
  arguments: JsonRecord;
  allowedProjects: ReadonlySet<string>;
  identity: ExternalMcpIdentity;
  requestId: string;
}) => Promise<JsonRecord> {
  const env = overrides.env ?? process.env;
  const invokeReadTool = overrides.invokeReadTool ?? defaultInvokeReadTool;
  const listProjects = overrides.listProjects ?? defaultListProjects;
  const listCapabilities = overrides.listCapabilities ?? defaultListCapabilities;
  const getCurrentTruth = overrides.getCurrentTruth ?? defaultGetCurrentTruth;
  const listTaskCheckpoints = overrides.listTaskCheckpoints ?? defaultListTaskCheckpoints;
  const getTaskCheckpoint = overrides.getTaskCheckpoint ?? defaultGetTaskCheckpoint;
  const saveTaskCheckpoint = overrides.saveTaskCheckpoint ?? defaultSaveTaskCheckpoint;
  const auditChangeGenealogy = overrides.auditChangeGenealogy
    ?? ((input) => defaultAuditChangeGenealogy(input, env));
  const previewCapabilityPlan = overrides.previewCapabilityPlan
    ?? ((proposal: Record<string, unknown>) => defaultPreviewCapabilityPlan(proposal, env));
  const previewSkillRoute = overrides.previewSkillRoute ?? defaultPreviewSkillRoute;
  const relayOperatorCall = overrides.relayOperator ?? (async (relayInput) => relayBetweenOperators(
    relayInput,
    createServerOperatorRelayAdapters(env),
  ));
  const recordEvidence = overrides.recordEvidence ?? defaultRecordEvidence;

  return async (input) => {
    const startedAt = Date.now();
    let result: unknown;
    let receiptProject = 'founder-control-room';
    let evidenceRisk: RecordExternalMcpEvidenceInput['risk'] = 'read';
    let relayExternalProviderCall = false;

    if (input.name === 'chief_audit_repository') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, ['owner', 'repo', 'ref', 'acknowledges'], input.name);
      const owner = text(input.arguments.owner, 'owner', 120);
      const repo = text(input.arguments.repo, 'repo', 120);
      const ref = optionalText(input.arguments.ref, 'ref', 200);
      const acknowledges = input.arguments.acknowledges;
      if (acknowledges !== undefined && (
        !Array.isArray(acknowledges)
        || acknowledges.length > 50
        || !acknowledges.every((value) => typeof value === 'string')
      )) {
        throw new Error('acknowledges must be an array of at most 50 receipt IDs');
      }
      receiptProject = 'chief-ai-machine';
      result = await invokeReadTool({
        serverId: 'proofmode',
        projectId: 'chief-ai-machine',
        toolName: 'audit_repository',
        arguments: {
          owner,
          repo,
          ...(ref ? { ref } : {}),
          ...(acknowledges ? { acknowledges } : {}),
        },
      });
    } else if (input.name === 'chief_list_capabilities') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, [], input.name);
      receiptProject = 'chief-ai-machine';
      result = await listCapabilities('chief-ai-machine');
    } else if (input.name === 'chief_preview_capability_plan') {
      allowedProject('chief-ai-machine', input.allowedProjects);
      noUnexpectedKeys(input.arguments, ['proposal'], input.name);
      if (!isRecord(input.arguments.proposal)) throw new Error('proposal must be an object');
      const goalPlan = input.arguments.proposal.goalPlan;
      if (!isRecord(goalPlan) || goalPlan.project !== 'chief-ai-machine') {
        throw new Error('proposal.goalPlan.project must be chief-ai-machine');
      }
      receiptProject = 'chief-ai-machine';
      result = await previewCapabilityPlan(input.arguments.proposal);
    } else if (input.name === 'fcr_list_projects') {
      allowedProject('founder-control-room', input.allowedProjects);
      noUnexpectedKeys(input.arguments, [], input.name);
      result = await listProjects(input.allowedProjects);
    } else if (input.name === 'fcr_get_current_truth') {
      noUnexpectedKeys(input.arguments, ['projectId'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await getCurrentTruth(receiptProject);
    } else if (input.name === 'fcr_list_task_checkpoints') {
      noUnexpectedKeys(input.arguments, ['projectId', 'limit'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await listTaskCheckpoints({
        projectSlug: receiptProject,
        limit: boundedInteger(input.arguments.limit, 'limit', 1, 20, 10),
      });
    } else if (input.name === 'fcr_get_task_checkpoint') {
      noUnexpectedKeys(input.arguments, ['projectId', 'taskId'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      const taskId = text(input.arguments.taskId, 'taskId', 128);
      if (!/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(taskId)) {
        throw new Error('taskId must be a bounded task identifier');
      }
      result = await getTaskCheckpoint({ projectSlug: receiptProject, taskId });
    } else if (input.name === 'fcr_save_task_checkpoint') {
      if (input.identity.authMode !== 'oauth') throw new Error('Saving a task checkpoint requires founder-bound OAuth');
      noUnexpectedKeys(input.arguments, ['projectId', 'destinationOperator', 'continuationInput'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      if (!isRecord(input.arguments.continuationInput)) throw new Error('continuationInput must be an object');
      const checkpoint = input.arguments.continuationInput as unknown as OperatorExecutionContinuationInput;
      if (!isRecord(checkpoint.observation)) throw new Error('checkpoint observation must be an object');
      const observation = createOperatorContinuityReceiptV2(checkpoint.observation as OperatorContinuityInputV2);
      const sourceOperator = sourceOperatorForIdentity(input.identity, env);
      const destinationOperator = relaySourceOperator(input.arguments.destinationOperator, 'destinationOperator');
      const taskState = checkpoint.taskState ?? 'ACTIVE';
      const prior = await getTaskCheckpoint({ projectSlug: receiptProject, taskId: text(checkpoint.taskId, 'taskId', 128) });
      const priorRecord = isRecord(prior) && isRecord(prior.continuation) && isRecord(prior.continuation.record)
        ? prior.continuation.record as unknown as OperatorExecutionContinuation
        : null;
      const closedAt = taskState === 'CLOSED'
        ? priorRecord?.taskState === 'CLOSED' && priorRecord.closedAt
          ? priorRecord.closedAt
          : new Date().toISOString()
        : null;
      const continuation = createOperatorExecutionContinuation({
        ...checkpoint,
        sourceOperator,
        destinationOperator,
        taskState,
        resultRef: taskState === 'ACTIVE' ? null : checkpoint.resultRef ?? priorRecord?.resultRef ?? null,
        resultSubmittedByOperator: taskState === 'ACTIVE' ? null
          : taskState === 'RESULT_SUBMITTED' ? sourceOperator
            : priorRecord?.resultSubmittedByOperator ?? null,
        verificationRefs: taskState === 'VERIFIED' ? checkpoint.verificationRefs ?? []
          : taskState === 'CLOSED' ? priorRecord?.verificationRefs ?? [] : [],
        verifiedByOperator: taskState === 'VERIFIED' ? sourceOperator
          : taskState === 'CLOSED' ? priorRecord?.verifiedByOperator ?? null : null,
        closedAt,
        observation,
      });
      if (continuation.observation.projectSlug !== receiptProject) throw new Error('Checkpoint project does not match caller grant');
      evidenceRisk = 'external_side_effect';
      result = await saveTaskCheckpoint({ projectSlug: receiptProject, continuation });
    } else if (input.name === 'fcr_audit_change_genealogy') {
      noUnexpectedKeys(input.arguments, ['projectId', 'limit', 'includeComments', 'includeDiff'], input.name);
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      result = await auditChangeGenealogy({
        projectSlug: receiptProject,
        limit: boundedInteger(input.arguments.limit, 'limit', 1, 20, 10),
        includeComments: optionalBoolean(input.arguments.includeComments, 'includeComments', true),
        includeDiff: optionalBoolean(input.arguments.includeDiff, 'includeDiff', true),
      });
    } else if (input.name === 'fcr_relay_operator') {
      receiptProject = allowedProject('founder-control-room', input.allowedProjects);
      noUnexpectedKeys(
        input.arguments,
        ['targetOperator', 'capability', 'goal', 'contextSummary', 'sourceRef', 'sensitivity'],
        input.name,
      );
      const fromOperator = sourceOperatorForIdentity(input.identity, env);
      const toOperator = relayOperator(input.arguments.targetOperator, 'targetOperator');
      if (fromOperator === toOperator) throw new Error('operator relay requires a distinct target operator');
      const relayInput = {
        fromOperator,
        toOperator,
        capability: relayCapability(input.arguments.capability),
        goal: text(input.arguments.goal, 'goal', 4000),
        contextSummary: text(input.arguments.contextSummary, 'contextSummary', 12000),
        sourceRef: optionalText(input.arguments.sourceRef, 'sourceRef', 500) ?? null,
        sensitivity: relaySensitivity(input.arguments.sensitivity),
      };
      try {
        result = await relayOperatorCall(relayInput);
      } catch (error) {
        const failure = relayFailureEvidence(error, toOperator);
        const failedExternalProviderCall = failure.externalProviderCall === true;
        try {
          await recordEvidence({
            identity: input.identity,
            requestId: input.requestId,
            projectSlug: receiptProject,
            toolName: input.name,
            arguments: input.arguments,
            result: failure,
            durationMs: Math.max(0, Date.now() - startedAt),
            risk: failedExternalProviderCall ? 'external_side_effect' : 'read',
            outcomeStatus: 'failed',
            failure: {
              code: typeof failure.code === 'string' ? failure.code : 'external_mcp_failed',
              provider: typeof failure.provider === 'string' ? failure.provider : undefined,
              externalProviderCall: failedExternalProviderCall,
            },
          });
        } catch {
          throw new Error(
            failedExternalProviderCall
              ? 'operator relay evidence recording failed after external provider call'
              : 'operator relay evidence recording failed before external provider call',
          );
        }
        throw error;
      }
      relayExternalProviderCall = relayResultHasProviderEvidence(result);
      evidenceRisk = relayExternalProviderCall ? 'external_side_effect' : 'read';
    } else {
      noUnexpectedKeys(
        input.arguments,
        [
          'projectId',
          'goal',
          'action',
          'expectedHeadSha',
          'expectedRegistryHash',
          'capabilityPlan',
          'provider',
        ],
        input.name,
      );
      receiptProject = allowedProject(projectSlug(input.arguments.projectId), input.allowedProjects);
      const action = text(input.arguments.action, 'action', 40) as FcrSkillRouterAction;
      if (!READ_ONLY_ROUTE_ACTIONS.has(action)) {
        throw new Error('fcr_preview_skill_route accepts only inspect, plan, review, or draft');
      }
      const expectedHeadSha = text(input.arguments.expectedHeadSha, 'expectedHeadSha', 40);
      const expectedRegistryHash = text(
        input.arguments.expectedRegistryHash,
        'expectedRegistryHash',
        64,
      );
      if (!FULL_SHA.test(expectedHeadSha)) throw new Error('expectedHeadSha must be a full Git SHA');
      if (!HASH.test(expectedRegistryHash)) throw new Error('expectedRegistryHash must be sha256');
      if (!isRecord(input.arguments.capabilityPlan)) throw new Error('capabilityPlan must be an object');
      result = await previewSkillRoute({
        goal: text(input.arguments.goal, 'goal', 2000),
        action,
        projectSlug: receiptProject,
        expectedHeadSha,
        expectedRegistryHash,
        capabilityPlan: input.arguments.capabilityPlan as unknown as V10CapabilityPlan,
        provider: optionalText(input.arguments.provider, 'provider', 120) ?? 'github',
      });
    }

    const receipt = await recordEvidence({
      identity: input.identity,
      requestId: input.requestId,
      projectSlug: receiptProject,
      toolName: input.name,
      arguments: input.arguments,
      result,
      durationMs: Math.max(0, Date.now() - startedAt),
      risk: evidenceRisk,
    });

    const relay = input.name === 'fcr_relay_operator';
    const checkpointWrite = input.name === 'fcr_save_task_checkpoint';
    return {
      data: result,
      receipt,
      governanceBoundary: {
        readOrPreviewOnly: !relay && !checkpointWrite,
        internalCheckpointPersistenceOnly: checkpointWrite,
        externalProviderCall: relay ? relayExternalProviderCall : false,
        mutationAuthority: false,
        executionAllowed: false,
        founderApprovalGranted: false,
        cookiesUsed: false,
        fingerprintsUsed: false,
      },
    };
  };
}