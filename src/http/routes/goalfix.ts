import { createHash, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { buildGoalfixReport, type FounderGoal } from '../../goalfix/engine.js';
import { buildGoalfixSkillRuntimeDecision } from '../../goalfix/skillRuntime.js';
import type { GoalfixAttempt } from '../../goalfix/stagnation.js';
import { supabase } from '../../lib/supabaseClient.js';
import { INCIDENT_VALIDATION_RULES, previewIncidentTriage } from '../../lib/incidentTriage.js';
import { providerForProject } from '../../providers/providerFactory.js';
import type {
  RepositoryProvider,
  RepositoryRef,
  VerificationSignal,
} from '../../providers/RepositoryProvider.js';
import { requireFounder, type FounderRequest } from '../middleware/requireFounder.js';

export const goalfixRouter = Router();
goalfixRouter.use(requireFounder);

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_REF_PATTERN = /^[A-Za-z0-9._/-]{1,200}$/;
const COMMIT_SHA_PATTERN = /^[a-f0-9]{40}$/i;
const SHA256_PATTERN = /^[a-f0-9]{64}$/i;
const RECOVERY_REF_PATTERN = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const REPEAT_WINDOW_MS = 60_000;

interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  repo_provider: string;
  repo_identifier: string | null;
}

interface GoalfixAuditInput {
  projectId: string;
  founderUserId: string | null;
  eventType: 'goalfix_inspection_completed' | 'goalfix_inspection_failed';
  severity: 'info' | 'error';
  stage: 'provider_factory' | 'resolve_ref' | 'list_verification_signals' | 'completed';
  requestedRef: string;
  target?: RepositoryRef;
  readiness?: string;
  exactHeadSignalCount?: number;
  expectedSignalCount: number;
  errorClass?: string;
  recoveryScope?: string;
  recoveryReadOutcome?: ReadOutcome;
  incidentTriageStatus?: string;
}

function optionalString(value: unknown, maxLength: number): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return undefined;
  return trimmed;
}

function stringList(value: unknown, maxItems: number, maxItemLength: number): string[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > maxItems) return null;
  const items = value.map((item) => typeof item === 'string' ? item.trim() : null);
  if (items.some((item) => item === null || item.length === 0 || item.length > maxItemLength)) return null;
  return items as string[];
}

function boundedInteger(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
): number | null {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < minimum || value > maximum) return null;
  return value;
}

function attemptList(value: unknown): GoalfixAttempt[] | null {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > 60) return null;

  const attempts: GoalfixAttempt[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
    const row = item as Record<string, unknown>;
    const approach = optionalString(row['approach'], 500);
    const filesTouched = stringList(row['filesTouched'], 20, 300);
    const result = row['result'];
    const commitSha = optionalString(row['commitSha'], 40);
    if (
      !approach
      || !filesTouched
      || (
        result !== 'passed'
        && result !== 'failed'
        && result !== 'blocked'
        && result !== 'incomplete'
      )
      || (
        row['commitSha'] !== undefined
        && row['commitSha'] !== null
        && row['commitSha'] !== ''
        && (!commitSha || !COMMIT_SHA_PATTERN.test(commitSha))
      )
    ) return null;

    attempts.push({
      approach,
      failureSignature: optionalString(row['failureSignature'], 500),
      filesTouched,
      verificationName: optionalString(row['verificationName'], 200),
      commitSha: commitSha?.toLowerCase(),
      result,
    });
  }

  return attempts;
}

function safeRef(value: unknown): string | null {
  const ref = value === undefined || value === null || value === '' ? 'main' : value;
  if (typeof ref !== 'string') return null;
  const trimmed = ref.trim();
  if (
    !SAFE_REF_PATTERN.test(trimmed)
    || trimmed.includes('..')
    || trimmed.includes('//')
    || trimmed.startsWith('/')
    || trimmed.endsWith('/')
  ) return null;
  return trimmed;
}

/** Copy only validated primitives from a provider's untrusted response.
 * A provider may resolve a branch/tag to a commit, but a literal SHA must
 * resolve to itself and the returned ref must be the exact requested ref.
 */
function validatedRepositoryRef(raw: unknown, requested: string): RepositoryRef {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid repository reference');
  const data = (key: string): unknown => {
    const property = Object.getOwnPropertyDescriptor(raw, key);
    if (property && !Object.hasOwn(property, 'value')) throw new Error('Invalid repository reference');
    return property?.value;
  };
  const name = data('name'), sha = data('commitSha');
  if (typeof name !== 'string' || name !== requested || safeRef(name) !== name ||
      typeof sha !== 'string' || !COMMIT_SHA_PATTERN.test(sha) ||
      (COMMIT_SHA_PATTERN.test(requested) && sha.toLowerCase() !== requested.toLowerCase())) {
    throw new Error('Invalid repository reference');
  }
  // Optional time metadata is never used as authority. Keep a recognizable
  // timestamp only; arbitrary strings are not reflected or audited.
  const date = data('committedAt');
  const timestamp = typeof date === 'string' && date.length <= 40 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(date) ? Date.parse(date) : NaN;
  return Object.freeze({ name, commitSha: sha.toLowerCase(), ...(Number.isFinite(timestamp) ? { committedAt: new Date(timestamp).toISOString() } : {}) });
}

type ReadOutcome = 'not_attempted' | 'returned_unverified' | 'validated_ref' | 'failed_unverified' | 'not_found_or_denied' | 'denied_or_rate_limited' | 'rate_limited' | 'authentication_required';
type MethodState = 'present' | 'absent' | 'unverified';
type HistoryState = 'not_requested' | 'recent_mutable_history' | 'not_current' | 'unavailable';
type Discovery = { provider: 'github' | 'gitlab' | 'unknown'; adapter: 'registered' | 'unavailable' | 'unverified'; getRef: MethodState; listVerificationSignals: MethodState; refRead: ReadOutcome; checksRead: ReadOutcome; priorContext: HistoryState };
function readMethod<K extends 'getRef' | 'listVerificationSignals' | 'readFile'>(adapter: RepositoryProvider, key: K): {state:MethodState; method:RepositoryProvider[K] | null} {
  try {
    let cursor: object | null = adapter;
    for(let i=0;cursor && cursor!==Object.prototype && i<8;i++,cursor=Object.getPrototypeOf(cursor)){
      const own=Object.getOwnPropertyDescriptor(cursor,key);
      if(!own)continue;
      if(!Object.hasOwn(own,'value'))return {state:'unverified',method:null};
      return typeof own.value==='function'?{state:'present',method:own.value as RepositoryProvider[K]}:{state:'absent',method:null};
    }
    return {state:cursor&&cursor!==Object.prototype?'unverified':'absent',method:null};
  }catch{return {state:'unverified',method:null};}
}
// A triage manifest is additional descriptive data, never a command or a
// provider/runtime/authorization receipt. Only the reviewed product rows may
// request this one fixed path through the existing registered read adapter.
const TRIAGE_MANIFEST_PATH = '.control-room/incident-triage.v2.json';
const TRIAGE_REPOSITORIES: Readonly<Record<string,string>> = Object.freeze({
  'chief-ai-machine':'jussray/chief-ai-machine',
  solcontinuity:'jussray/solcontinuity',
  promptos:'jussray/promptos',
});
type TriagePreviewStatus = 'not_registered'|'registry_mismatch'|'read_unavailable'|'not_found_or_denied'|'invalid_manifest'|'preview';
function emptyIncidentTriage(status: TriagePreviewStatus,headSha:string) {
  return {status,headSha,manifestSourceVerified:false as const,executionAllowed:false as const,
    mutationAuthorized:false as const,retryAuthorized:false as const,killSwitchAuthorized:false as const,
    founderApprovalGranted:false as const};
}
function triageRegistryMatches(project:ProjectRow,requestedSlug:string):boolean {
  return Object.hasOwn(TRIAGE_REPOSITORIES,requestedSlug)&&project.slug===requestedSlug&&project.repo_provider==='github'&&
    typeof project.repo_identifier==='string'&&project.repo_identifier.toLowerCase()===TRIAGE_REPOSITORIES[requestedSlug];
}
async function inspectIncidentTriage(provider:RepositoryProvider,project:ProjectRow,requestedSlug:string,target:RepositoryRef) {
  if(!Object.hasOwn(TRIAGE_REPOSITORIES,requestedSlug))return emptyIncidentTriage('not_registered',target.commitSha);
  if(!triageRegistryMatches(project,requestedSlug))return emptyIncidentTriage('registry_mismatch',target.commitSha);
  const read=readMethod(provider,'readFile').method;
  if(!read)return emptyIncidentTriage('read_unavailable',target.commitSha);
  let timer:ReturnType<typeof setTimeout>|undefined;
  let raw:unknown;
  try {
    // Bound this optional read without retrying or exposing provider errors.
    const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Manifest read unavailable')),5000);});
    raw=await Promise.race([read.call(provider,project.slug,target.commitSha,TRIAGE_MANIFEST_PATH),timeout]);
  }catch(error){
    const status=failedRead(error)==='not_found_or_denied'?'not_found_or_denied':'read_unavailable';
    return emptyIncidentTriage(status,target.commitSha);
  }finally{if(timer!==undefined)clearTimeout(timer);}
  try{
    if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>65536)throw Error('Invalid incident manifest');
    const preview=previewIncidentTriage(JSON.parse(raw),project.slug,target.commitSha);
    return {status:'preview' as const,...preview,checks:preview.checks.map(row=>{
      const declared=INCIDENT_VALIDATION_RULES[row.checkId];
      if(!declared||declared.product!==preview.product)throw Error('Invalid incident manifest');
      // Static reviewed rule, not an observed Switchboard state or action.
      return {...row,declaredFailAction:declared.failAction,evidenceKind:declared.evidenceKind};
    })};
  }catch{return emptyIncidentTriage('invalid_manifest',target.commitSha);}
}

function failedRead(error:unknown):ReadOutcome {
  // A status reported by the adapter is not an authenticated permission check.
  try{
    const status=error&&typeof error==='object'?Object.getOwnPropertyDescriptor(error,'status')?.value:undefined;
    if(status===404)return 'not_found_or_denied';
    if(status===403)return 'denied_or_rate_limited';
    if(status===429)return 'rate_limited';
    if(status===401)return 'authentication_required';
  }catch{/* no raw provider errors */}
  return 'failed_unverified';
}
function capabilityReceipt(discovery:Discovery,repository:string,target?:RepositoryRef){
  const body={
    contract:'fcr/goalfix-read-capability@v1',source:'registered_repository_provider',observed_at:new Date().toISOString(),
    repository:/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)?repository:null,
    head_sha:target?.commitSha??null,action:'inspect',...discovery,
    permissions_verified:false,independent_evidence_verified:false,execution_authorized:false,provider_mutation_authorized:false,
  };
  return {...body,receipt_sha256:createHash('sha256').update(JSON.stringify(body)).digest('hex')};
}
function recoveryScope(repository:string,provider:string,ref:string,names:string[]){
  return createHash('sha256').update(JSON.stringify([repository,provider,ref,[...new Set(names.map(normalizeSignalName))].sort()])).digest('hex');
}
async function priorExactFailure(projectId:string,actor:string|null,ref:string,target:RepositoryRef,scope:string,receipt:string){
  if(!actor)return {status:'unavailable' as const};
  try {
    const {data,error}=await supabase.from('project_events')
      .select('project_id,source_event_id,event_type,created_at,metadata')
      .eq('project_id',projectId).eq('source_event_id',receipt).eq('event_type','goalfix_inspection_failed').maybeSingle();
    if(error!==null)return {status:'unavailable' as const};
    const m=data?.metadata;
    const observed=typeof data?.created_at==='string'?Date.parse(data.created_at):NaN;
    const now=Date.now();
    if(!data||data.project_id!==projectId||data.source_event_id!==receipt||data.event_type!=='goalfix_inspection_failed'||!m||
      m.route!=='POST /goalfix/inspect'||m.founder_user_id!==actor||m.stage!=='list_verification_signals'||
      m.requested_ref!==ref||m.target_ref!==target.name||m.target_sha!==target.commitSha||m.recovery_scope!==scope||
      !Number.isFinite(observed)||observed>now||now-observed>=REPEAT_WINDOW_MS)return {status:'not_current' as const};
    // project_events rows are mutable under existing founder access. Their
    // readback is historical presentation context only, never retry authority
    // or a reason to suppress a fresh same-scope read.
    const outcome:unknown=m.recovery_read_outcome;
    return {status:'recent_history' as const,observedAt:new Date(observed).toISOString(),
      outcome:typeof outcome==='string'&&['failed_unverified','not_found_or_denied','denied_or_rate_limited','rate_limited','authentication_required'].includes(outcome)?outcome:null};
  }catch{return {status:'unavailable' as const};}
}

function normalizeSignalName(value?: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

function liveAttemptResult(status: VerificationSignal['status']): GoalfixAttempt['result'] {
  if (status === 'passed') return 'passed';
  if (status === 'failed') return 'failed';
  return 'incomplete';
}

function signalTime(signal: VerificationSignal): number {
  return Date.parse(signal.completedAt ?? signal.startedAt ?? '') || 0;
}

function currentRequiredCheckResults(
  signals: VerificationSignal[],
  targetSha: string,
  expectedVerificationNames: string[],
): Map<string, GoalfixAttempt['result']> {
  const results = new Map<string, GoalfixAttempt['result']>();
  const latest = new Map<string, VerificationSignal>();

  for (const name of expectedVerificationNames) {
    results.set(normalizeSignalName(name), 'incomplete');
  }

  for (const signal of signals) {
    if (signal.commitSha.toLowerCase() !== targetSha.toLowerCase()) continue;
    const key = normalizeSignalName(signal.name);
    if (!results.has(key)) continue;
    const current = latest.get(key);
    if (!current || signalTime(signal) >= signalTime(current)) latest.set(key, signal);
  }

  for (const [key, signal] of latest) {
    results.set(key, liveAttemptResult(signal.status));
  }

  return results;
}

function refreshAttemptHistory(
  attempts: GoalfixAttempt[],
  currentResults: Map<string, GoalfixAttempt['result']>,
): GoalfixAttempt[] {
  return attempts.filter((attempt) => {
    const current = currentResults.get(normalizeSignalName(attempt.verificationName));
    return current === 'failed' || current === 'blocked';
  });
}

function errorClass(error: unknown): string {
  // Never persist attacker-controlled provider error names/messages.
  try {
    if (!(error instanceof Error)) return 'UnknownError';
    const known = ['Error', 'TypeError', 'RangeError', 'AbortError', 'RequestError'];
    const name: unknown = error.name;
    return typeof name === 'string' && known.includes(name) ? name : 'ProviderError';
  } catch { return 'ProviderError'; }
}

type FailureStage = Exclude<GoalfixAuditInput['stage'], 'completed'>;
function inspectionRecovery(stage: FailureStage | 'project_registry', repository: string | null, target: RepositoryRef | undefined, evidenceRef: string | null) {
  // Compatible with the Council engineering recovery vocabulary. This mounted
  // route has one canonical read adapter, not a verified alternate executor.
  // Unknown failures never authorize retry, scope changes, or writes.
  const details = {
    project_registry: ['missing_evidence', 'Restore the authorized project registry readback before selecting a repository.', 'project_registry_readback'],
    provider_factory: ['tool_unavailable', 'Inspect the existing repository provider configuration and authorized read scope.', 'canonical_read_adapter_available'],
    resolve_ref: ['missing_evidence', 'Reacquire the requested reference through the same authorized provider before continuing.', 'exact_repository_ref_readback'],
    list_verification_signals: ['missing_evidence', 'Reacquire current exact-head check evidence through the same authorized provider.', 'exact_head_check_readback'],
  } as const;
  const [category, correctiveAction, nextGate] = details[stage];
  return {
    status: 'recovery_required' as const,
    category: evidenceRef ? category : 'missing_evidence' as const,
    repository: typeof repository === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ? repository : null,
    head_sha: typeof target?.commitSha === 'string' && COMMIT_SHA_PATTERN.test(target.commitSha) ? target.commitSha.toLowerCase() : null,
    action: 'inspect' as const,
    stage,
    effect: 'unknown' as const,
    evidence_class: 'UNVERIFIED_FAILURE' as const,
    evidence_ref: evidenceRef,
    audit_write_acknowledged: evidenceRef !== null,
    audit_readback_verified: false,
    attempt_trace: [{ stage, outcome: 'failed' as const, evidence_ref: evidenceRef }],
    corrective_action: evidenceRef || stage === 'project_registry' ? correctiveAction : 'Restore the existing access-audit receipt store; no inspection result was verified.',
    next_gate: evidenceRef || stage === 'project_registry' ? nextGate : 'access_audit_persistence',
    retryable: false,
    alternate_attempted: false,
    execution_authorized: false,
    provider_mutation_authorized: false,
  };
}

async function persistGoalfixAudit(input: GoalfixAuditInput): Promise<string | null> {
  const sourceEventId = randomUUID();
  try {
    const { error } = await supabase.from('project_events').insert({
      project_id: input.projectId,
      source_event_id: sourceEventId,
      event_type: input.eventType,
      severity: input.severity,
      screen: 'control-room-goalfix',
      metadata: {
        route: 'POST /goalfix/inspect',
        actor: 'founder',
        founder_user_id: input.founderUserId,
        stage: input.stage,
        requested_ref: input.requestedRef,
        target_ref: input.target?.name ?? null,
        target_sha: input.target?.commitSha ?? null,
        readiness: input.readiness ?? null,
        exact_head_signal_count: input.exactHeadSignalCount ?? null,
        expected_signal_count: input.expectedSignalCount,
        error_class: input.errorClass ?? null,
        recovery_scope: input.recoveryScope ?? null,
        recovery_read_outcome: input.recoveryReadOutcome ?? null,
        ...(input.incidentTriageStatus ? {incident_triage_status:input.incidentTriageStatus} : {}),
        skill: 'goalfix',
        skill_runtime: 'goalfix-skill-runtime-v1',
      },
    });
    return error === null ? sourceEventId : null;
  } catch { return null; }
}

/**
 * POST /goalfix/inspect
 *
 * Executes the first Goalfix vertical slice: founder goal intake, one bounded
 * repository read, exact-head evidence classification, and a founder-ready
 * report. It never creates a branch, changes a file, merges, deploys, writes to
 * CRM, or mutates provider state. A sanitized internal access-audit event is
 * required for both completed and failed provider-read attempts.
 */
goalfixRouter.post('/inspect', async (req: FounderRequest, res) => {
  const body = req.body as Record<string, unknown>;
  const projectSlug = typeof body['projectSlug'] === 'string' ? body['projectSlug'].trim() : '';
  const desiredOutcome = typeof body['desiredOutcome'] === 'string' ? body['desiredOutcome'].trim() : '';
  const targetRef = safeRef(body['targetRef']);
  const constraints = stringList(body['constraints'], 20, 300);
  const firstFilesOrLogs = stringList(body['firstFilesOrLogs'], 20, 300);
  const expectedVerificationNames = stringList(body['expectedVerificationNames'], 20, 200);
  const intentAssumptions = stringList(body['intentAssumptions'], 20, 300);
  const attempts = attemptList(body['attempts']);
  const previousFailure = body['recoveryEvidenceRef'];
  if(previousFailure!==undefined&&(typeof previousFailure!=='string'||!RECOVERY_REF_PATTERN.test(previousFailure)))return res.status(400).json({error:'Invalid recovery evidence reference'});

  if (!projectSlug || !SLUG_PATTERN.test(projectSlug)) {
    return res.status(400).json({ error: 'projectSlug must be lowercase alphanumeric segments separated by hyphens' });
  }
  if (!desiredOutcome || desiredOutcome.length > 1_000) {
    return res.status(400).json({ error: 'desiredOutcome is required and must be at most 1000 characters' });
  }
  if (!targetRef) {
    return res.status(400).json({ error: 'targetRef contains an unsupported ref format' });
  }
  if (!constraints || !firstFilesOrLogs || !expectedVerificationNames || !intentAssumptions || !attempts) {
    return res.status(400).json({
      error: 'constraints, firstFilesOrLogs, expectedVerificationNames, intentAssumptions, and attempts must be bounded valid values',
    });
  }
  if (expectedVerificationNames.length === 0) {
    return res.status(400).json({ error: 'expectedVerificationNames must contain at least one required check name' });
  }

  const maxInitialReads = boundedInteger(
    body['maxInitialReads'],
    1,
    20,
    Math.max(1, Math.min(firstFilesOrLogs.length || 1, 5)),
  );
  if (maxInitialReads === null) {
    return res.status(400).json({ error: 'maxInitialReads must be an integer between 1 and 20' });
  }

  const artifactSha256 = optionalString(body['artifactSha256'], 64);
  if (
    body['artifactSha256'] !== undefined
    && body['artifactSha256'] !== null
    && body['artifactSha256'] !== ''
    && (!artifactSha256 || !SHA256_PATTERN.test(artifactSha256))
  ) {
    return res.status(400).json({ error: 'artifactSha256 must be a 64-character hexadecimal SHA-256 value' });
  }

  const runtimeInput = {
    intent: {
      raw: desiredOutcome,
      resolved: optionalString(body['resolvedIntent'], 1_000),
      assumptions: intentAssumptions,
    },
    scope: {
      firstFilesOrLogs,
      maxInitialReads,
      stopCondition: optionalString(body['stopCondition'], 500) ?? '',
    },
    provenance: {
      artifactSha256,
      sourceName: optionalString(body['artifactSourceName'], 300),
    },
  };

  const preflightDecision = buildGoalfixSkillRuntimeDecision({
    ...runtimeInput,
    attempts: [],
  });

  if (!preflightDecision.mayProceed) {
    res.set('Cache-Control', 'no-store');
    return res.status(409).json({
      error: preflightDecision.nextAction,
      code: 'GOALFIX_RUNTIME_BLOCKED',
      skillRuntime: preflightDecision,
    });
  }

  const registryFailure = () => {
    res.set('Cache-Control', 'no-store');
    // No project identity was verified, so no project-scoped audit may be invented.
    return res.status(500).json({
      error: 'Unable to inspect the project registry; see the bounded recovery gate.',
      code: 'GOALFIX_PROJECT_REGISTRY_UNAVAILABLE',
      recovery: inspectionRecovery('project_registry', null, undefined, null),
    });
  };
  let project: ProjectRow | null;
  try {
    const { data, error } = await supabase
      .from('projects')
      .select('id, slug, name, repo_provider, repo_identifier')
      .eq('slug', projectSlug)
      .maybeSingle();
    if (error !== null) return registryFailure();
    project = data as ProjectRow | null;
  } catch { return registryFailure(); }
  if (!project) return res.status(404).json({ error: `No project registered with slug "${projectSlug}"` });
  if (!project.repo_identifier) {
    return res.status(503).json({ error: 'Project has no repository configured.', code: 'REPOSITORY_PROVIDER_UNAVAILABLE' });
  }
  // A reviewed triage slug must never point to an unrelated repository.
  // No provider lookup or invented project-scoped receipt on mismatch.
  if(Object.hasOwn(TRIAGE_REPOSITORIES,projectSlug)&&!triageRegistryMatches(project,projectSlug)){
    res.set('Cache-Control','no-store');
    return res.status(409).json({error:'Registered triage project identity could not be confirmed.',code:'GOALFIX_TRIAGE_PROJECT_MISMATCH'});
  }

  const founderUserId = req.founder?.userId ?? null;
  const scopeFingerprint = recoveryScope(project.repo_identifier, project.repo_provider, targetRef, expectedVerificationNames);
  const discovery:Discovery={provider:project.repo_provider==='github'||project.repo_provider==='gitlab'?project.repo_provider:'unknown',adapter:'unverified',getRef:'unverified',listVerificationSignals:'unverified',refRead:'not_attempted',checksRead:'not_attempted',priorContext:'not_requested'};
  let previousHistory:Awaited<ReturnType<typeof priorExactFailure>>|null=null;
  const providerFailure = async (
    stage: FailureStage,
    providerError: unknown,
    target?: RepositoryRef,
  ) => {
    const audited = await persistGoalfixAudit({
      projectId: project.id,
      founderUserId,
      eventType: 'goalfix_inspection_failed',
      severity: 'error',
      stage,
      requestedRef: targetRef,
      target,
      expectedSignalCount: expectedVerificationNames.length,
      errorClass: errorClass(providerError),
      recoveryScope: scopeFingerprint,
      recoveryReadOutcome: stage==='list_verification_signals'?discovery.checksRead:stage==='resolve_ref'?discovery.refRead:undefined,
    });
    const recovery = {
      ...inspectionRecovery(stage, project.repo_identifier!, target, audited),
      // A repeat is presentation-only and requires a new actual failed read.
      ...(stage==='list_verification_signals'&&previousHistory?.status==='recent_history'&&previousHistory.outcome===discovery.checksRead?{
        repeat_notification:true, prior_failure_observed_at:previousHistory.observedAt,
        prior_history_mutable:true, current_read_attempted:true,
      }:{}),
    };
    res.set('Cache-Control', 'no-store');
    if (!audited) {
      return res.status(500).json({
        error: 'Goalfix access audit persistence failed',
        code: 'AUDIT_PERSISTENCE_FAILED',
        recovery,
        capabilityDiscovery: capabilityReceipt(discovery,project.repo_identifier!,target),
      });
    }
    return res.status(502).json({
      error: 'Unable to inspect repository evidence; see the bounded recovery gate.',
      code: 'GOALFIX_INSPECTION_FAILED',
      recovery,
      capabilityDiscovery: capabilityReceipt(discovery,project.repo_identifier!,target),
    });
  };

  let provider: RepositoryProvider;
  try {
    provider = providerForProject({
      repo_provider: project.repo_provider,
      slug: project.slug,
      repo_identifier: project.repo_identifier,
    });
    discovery.adapter='registered';
  } catch (providerError) {
    discovery.adapter='unavailable';
    return providerFailure('provider_factory', providerError);
  }
  const refMethod=readMethod(provider,'getRef'), checksMethod=readMethod(provider,'listVerificationSignals');
  discovery.getRef=refMethod.state; discovery.listVerificationSignals=checksMethod.state;
  if(!refMethod.method||!checksMethod.method)return providerFailure('provider_factory',new Error('Registered read method unavailable'));

  let target: RepositoryRef;
  try {
    target = validatedRepositoryRef(await refMethod.method.call(provider,project.slug, targetRef), targetRef);
    discovery.refRead='validated_ref';
  } catch (providerError) {
    discovery.refRead=failedRead(providerError);
    return providerFailure('resolve_ref', providerError);
  }

  if(typeof previousFailure==='string'){
    previousHistory=await priorExactFailure(project.id,founderUserId,targetRef,target,scopeFingerprint,previousFailure);
    discovery.priorContext=previousHistory.status==='recent_history'?'recent_mutable_history':previousHistory.status;
  }
  // Even an exact, recently read prior row is mutable historical context.
  // Always perform the explicitly requested fresh canonical read; never
  // suppress it or grant any action based on history alone.

  let verificationSignals: VerificationSignal[];
  try {
    verificationSignals = await checksMethod.method.call(provider,project.slug, target.commitSha);
    if(!Array.isArray(verificationSignals))throw new Error('Invalid verification response');
    discovery.checksRead='returned_unverified';
  } catch (providerError) {
    discovery.checksRead=failedRead(providerError);
    return providerFailure('list_verification_signals', providerError, target);
  }

  const expectedNameKeys = new Set(expectedVerificationNames.map(normalizeSignalName));
  const exactHeadAttempts = attempts.filter((attempt) => (
    attempt.commitSha?.toLowerCase() === target.commitSha.toLowerCase()
    && expectedNameKeys.has(normalizeSignalName(attempt.verificationName))
  ));
  const currentResults = currentRequiredCheckResults(
    verificationSignals,
    target.commitSha,
    expectedVerificationNames,
  );
  const runtimeDecision = buildGoalfixSkillRuntimeDecision({
    ...runtimeInput,
    attempts: refreshAttemptHistory(exactHeadAttempts, currentResults),
  });
  const exactHeadSignalCount = verificationSignals.filter(
    (signal) => signal.commitSha.toLowerCase() === target.commitSha.toLowerCase(),
  ).length;

  if (!runtimeDecision.mayProceed) {
    const audited = await persistGoalfixAudit({
      projectId: project.id,
      founderUserId,
      eventType: 'goalfix_inspection_failed',
      severity: 'error',
      stage: 'completed',
      requestedRef: targetRef,
      target,
      readiness: 'blocked',
      exactHeadSignalCount,
      expectedSignalCount: expectedVerificationNames.length,
    });
    if (!audited) {
      return res.status(500).json({
        error: 'Goalfix access audit persistence failed',
        code: 'AUDIT_PERSISTENCE_FAILED',
      });
    }

    res.set('Cache-Control', 'no-store');
    return res.status(409).json({
      error: runtimeDecision.nextAction,
      code: 'GOALFIX_RUNTIME_BLOCKED',
      skillRuntime: runtimeDecision,
      target,
      capabilityDiscovery:capabilityReceipt(discovery,project.repo_identifier,target),
    });
  }

  const goal: FounderGoal = {
    desiredOutcome: runtimeDecision.intent.resolved,
    reason: optionalString(body['reason'], 2_000),
    constraints,
    suspectedFailureArea: optionalString(body['suspectedFailureArea'], 500),
    firstFilesOrLogs: runtimeDecision.scope.firstFilesOrLogs,
    expectedVerificationNames,
    stopCondition: runtimeDecision.scope.stopCondition,
  };

  const report = buildGoalfixReport({
    project: {
      id: project.id,
      slug: project.slug,
      name: project.name,
      repository: project.repo_identifier,
      provider: project.repo_provider,
    },
    target,
    goal,
    verificationSignals,
  });

  const incidentTriage = await inspectIncidentTriage(provider,project,projectSlug,target);
  const audited = await persistGoalfixAudit({
    projectId: project.id,
    founderUserId,
    eventType: 'goalfix_inspection_completed',
    severity: report.readiness === 'blocked' ? 'error' : 'info',
    stage: 'completed',
    requestedRef: targetRef,
    target,
    readiness: report.readiness,
    exactHeadSignalCount,
    expectedSignalCount: expectedVerificationNames.length,
    incidentTriageStatus: incidentTriage.status,
  });

  if (!audited) {
    return res.status(500).json({
      error: 'Goalfix access audit persistence failed',
      code: 'AUDIT_PERSISTENCE_FAILED',
    });
  }

  res.set('Cache-Control', 'no-store');
  return res.json({ ...report, skillRuntime: runtimeDecision, capabilityDiscovery:capabilityReceipt(discovery,project.repo_identifier,target),incidentTriage });
});