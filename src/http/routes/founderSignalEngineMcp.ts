import { timingSafeEqual } from 'node:crypto';
import { FOUNDER_SIGNAL_CAMPAIGN_TOOL, planFounderSignalCampaign } from '../../lib/founderSignalCampaignPlanner.js';
import { planJPromptOSDistribution } from '../../lib/jpromptosDistributionCampaign.js';
import { FSE_HANDOFF_TOOL, reviewFounderSignalDraftHandoff } from '../../lib/founderSignalDraftHandoff.js';
import { FSE_PUBLIC_SOURCE_TOOL, verifyFounderSignalPublicSource } from '../../lib/founderSignalPublicSourceCheck.js';
import { getHandshakeBrandSpec, prepareHandshakeBrandSocialDraft, type HandshakeProject, type HandshakeDraftRequest } from '../../lib/handshakeBrandSocial.js';
import type { Request, RequestHandler, Response as ExpressResponse } from 'express';
import { supabase } from '../../lib/supabaseClient.js';

const MCP_PROTOCOL_VERSION = '2025-06-18';
const TOOL_NAME = 'invoke_founder_signal_engine';
const ACTIVE_REPOSITORY = 'jussray/Sekret-Bip';
const ACTIVE_PROJECT_SLUG = 'sekret-bip';
const OPENAI_KEY_REFERENCE = 'zapier-founder-signal-engine';
const FOUNDER_SIGNAL_CONTENT_POLICY_VERSION = 'founder-signal-content-v2' as const;
const MAX_PROVIDER_RESPONSE_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 10_000;
const INVOCATION_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMMIT_SHA_PATTERN = /^[0-9a-f]{40}$/i;
const SECRETISH_PATTERN =
  /(sk-[A-Za-z0-9_-]{12,}|Bearer\s+\S+|hooks\.zapier\.com|API[_-]?KEY|SERVICE[_-]?ROLE|PASSWORD|SECRET|TOKEN)/i;

const AUTOMATION_CHANNELS = ['linkedin', 'facebook', 'instagram', 'gmail'] as const;
const CONTENT_INTENTS = [
  'proof-update',
  'conversation-research',
  'personal-founder',
  'offer',
] as const;
const FRESHNESS_DECISIONS = ['fresh', 'revise-angle', 'hold'] as const;
type AutomationChannel = (typeof AUTOMATION_CHANNELS)[number];
type ContentIntent = (typeof CONTENT_INTENTS)[number];
type FreshnessDecision = (typeof FRESHNESS_DECISIONS)[number];
type JsonRpcId = string | number | null;
type DbRecord = Record<string, unknown>;
type RequestedAction = 'run_openai_step' | 'queue_review_draft' | 'publish_or_send';
type AuthorizationMode = 'review-only' | 'manual-reference' | 'standing-policy';

const ALLOWED_ACTIONS = new Set<RequestedAction>([
  'run_openai_step',
  'queue_review_draft',
  'publish_or_send',
]);

const ALLOWED_ARGUMENT_KEYS = new Set([
  'invocationId',
  'sourceRepository',
  'sourcePr',
  'sourceCommitSha',
  'requestedAction',
  'steeringGrantId',
  'auditPath',
  'rollbackStep',
  'requestingAgent',
  'allowHubSpotWrite',
  'founderApprovalId',
  'automationCandidate',
  'contentPolicyResult',
]);

const ALLOWED_AUTOMATION_CANDIDATE_KEYS = new Set([
  'channel',
  'audienceSegment',
  'proofUrl',
  'who',
  'what',
  'where',
  'when',
  'why',
  'how',
  'recipientId',
  'recipientSpecificWhy',
]);

const ALLOWED_CONTENT_POLICY_RESULT_KEYS = new Set([
  'version',
  'intent',
  'fingerprint',
  'freshnessDecision',
]);

interface AutomationCandidate {
  channel: AutomationChannel;
  audienceSegment: string;
  proofUrl: string;
  who: string;
  what: string;
  where: string;
  when: string;
  why: string;
  how: string;
  recipientId: string | null;
  recipientSpecificWhy: string | null;
}

interface ContentPolicyResult {
  version: typeof FOUNDER_SIGNAL_CONTENT_POLICY_VERSION;
  intent: ContentIntent;
  fingerprint: string;
  freshnessDecision: FreshnessDecision;
}

interface StandingPolicyAuthorizationContext {
  grantId: string;
  invocationId: string;
}

interface InvocationArguments {
  invocationId: string;
  sourceRepository: typeof ACTIVE_REPOSITORY;
  sourcePr: number;
  sourceCommitSha: string;
  requestedAction: RequestedAction;
  steeringGrantId: string;
  auditPath: string;
  rollbackStep: string;
  requestingAgent: string;
  allowHubSpotWrite: boolean;
  founderApprovalId: string | null;
  automationCandidate: AutomationCandidate | null;
  contentPolicyResult: ContentPolicyResult | null;
  authorizationMode: AuthorizationMode;
}

interface JsonRpcRequestBody {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface AuditEvent {
  sourceEventId: string;
  eventType: string;
  severity: 'info' | 'warning' | 'error';
  decision: string;
  metadata: DbRecord;
}

export interface FounderSignalEngineMcpDependencies {
  env?: NodeJS.ProcessEnv;
  fetchFn?: typeof fetch;
  resolveProjectId?: () => Promise<string>;
  writeAuditEvent?: (projectId: string, event: AuditEvent) => Promise<void>;
}

interface ProviderReceipt {
  accepted: boolean;
  httpStatus: number;
  runId: string | null;
  responseKind: 'json' | 'text' | 'empty';
  detail: string | null;
}

interface ParsedProviderBody {
  kind: ProviderReceipt['responseKind'];
  payload: unknown;
  detail: string | null;
}

class DuplicateInvocationError extends Error {
  constructor() {
    super('Duplicate Founder Signal Engine invocation blocked');
  }
}

function isRecord(value: unknown): value is DbRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function nonEmptyString(value: unknown, maxLength = 500): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maxLength ? trimmed : null;
}

function rpcId(value: unknown): JsonRpcId {
  if (typeof value === 'string' || typeof value === 'number') return value;
  return null;
}

function rpcResult(id: JsonRpcId, result: unknown): DbRecord {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id: JsonRpcId, code: number, message: string, data?: unknown): DbRecord {
  return {
    jsonrpc: '2.0',
    id,
    error: {
      code,
      message,
      ...(data === undefined ? {} : { data }),
    },
  };
}

function secureEqual(actual: string, expected: string): boolean {
  const actualBuffer = Buffer.from(actual);
  const expectedBuffer = Buffer.from(expected);
  if (actualBuffer.length !== expectedBuffer.length) return false;
  return timingSafeEqual(actualBuffer, expectedBuffer);
}

function bearerToken(req: Request): string | null {
  const authorization = req.header('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  return nonEmptyString(authorization.slice('Bearer '.length), 4096);
}

function containsSecretLikeMaterial(value: unknown): boolean {
  if (typeof value === 'string') return SECRETISH_PATTERN.test(value);
  if (Array.isArray(value)) return value.some(containsSecretLikeMaterial);
  if (!isRecord(value)) return false;
  return Object.entries(value).some(
    ([key, nested]) => SECRETISH_PATTERN.test(key) || containsSecretLikeMaterial(nested),
  );
}

function httpsUrl(value: unknown): string | null {
  const text = nonEmptyString(value, 1000);
  if (!text) return null;
  try {
    const parsed = new URL(text);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function optionalString(value: unknown, maxLength: number): string | null {
  if (value === undefined || value === null) return null;
  return nonEmptyString(value, maxLength);
}

function parseAutomationCandidate(
  value: unknown,
): { value: AutomationCandidate | null; errors: string[] } {
  if (value === undefined || value === null) return { value: null, errors: [] };
  if (!isRecord(value)) {
    return { value: null, errors: ['automationCandidate must be an object'] };
  }

  const errors: string[] = [];
  for (const key of Object.keys(value)) {
    if (!ALLOWED_AUTOMATION_CANDIDATE_KEYS.has(key)) {
      errors.push(`unexpected automationCandidate field: ${key}`);
    }
  }

  const channel = nonEmptyString(value.channel, 30);
  if (!channel || !AUTOMATION_CHANNELS.includes(channel as AutomationChannel)) {
    errors.push('automationCandidate.channel is not supported');
  }
  const audienceSegment = nonEmptyString(value.audienceSegment, 100);
  if (!audienceSegment) errors.push('automationCandidate.audienceSegment is required');
  const proofUrl = httpsUrl(value.proofUrl);
  if (!proofUrl) errors.push('automationCandidate.proofUrl must be a valid HTTPS URL');

  const requiredContext = ['who', 'what', 'where', 'when', 'why', 'how'] as const;
  const context: Record<(typeof requiredContext)[number], string | null> = {
    who: null,
    what: null,
    where: null,
    when: null,
    why: null,
    how: null,
  };
  for (const field of requiredContext) {
    context[field] = nonEmptyString(value[field], 2000);
    if (!context[field]) errors.push(`automationCandidate.${field} is required`);
  }

  const recipientId = optionalString(value.recipientId, 200);
  if (value.recipientId !== undefined && value.recipientId !== null && !recipientId) {
    errors.push('automationCandidate.recipientId must be a non-empty string when provided');
  }
  const recipientSpecificWhy = optionalString(value.recipientSpecificWhy, 2000);
  if (
    value.recipientSpecificWhy !== undefined &&
    value.recipientSpecificWhy !== null &&
    !recipientSpecificWhy
  ) {
    errors.push(
      'automationCandidate.recipientSpecificWhy must be a non-empty string when provided',
    );
  }

  if (
    errors.length > 0 ||
    !channel ||
    !audienceSegment ||
    !proofUrl ||
    !context.who ||
    !context.what ||
    !context.where ||
    !context.when ||
    !context.why ||
    !context.how
  ) {
    return { value: null, errors };
  }

  return {
    value: {
      channel: channel as AutomationChannel,
      audienceSegment,
      proofUrl,
      who: context.who,
      what: context.what,
      where: context.where,
      when: context.when,
      why: context.why,
      how: context.how,
      recipientId,
      recipientSpecificWhy,
    },
    errors: [],
  };
}

function parseContentPolicyResult(
  value: unknown,
): { value: ContentPolicyResult | null; errors: string[] } {
  if (value === undefined || value === null) return { value: null, errors: [] };
  if (!isRecord(value)) {
    return { value: null, errors: ['contentPolicyResult must be an object'] };
  }

  const errors: string[] = [];
  for (const key of Object.keys(value)) {
    if (!ALLOWED_CONTENT_POLICY_RESULT_KEYS.has(key)) {
      errors.push(`unexpected contentPolicyResult field: ${key}`);
    }
  }

  const version = nonEmptyString(value.version, 100);
  if (version !== FOUNDER_SIGNAL_CONTENT_POLICY_VERSION) {
    errors.push(`contentPolicyResult.version must be ${FOUNDER_SIGNAL_CONTENT_POLICY_VERSION}`);
  }

  const intent = nonEmptyString(value.intent, 50);
  if (!intent || !CONTENT_INTENTS.includes(intent as ContentIntent)) {
    errors.push('contentPolicyResult.intent is not supported');
  }

  const fingerprint = nonEmptyString(value.fingerprint, 2000);
  if (!fingerprint) errors.push('contentPolicyResult.fingerprint is required');

  const freshnessDecision = nonEmptyString(value.freshnessDecision, 50);
  if (
    !freshnessDecision ||
    !FRESHNESS_DECISIONS.includes(freshnessDecision as FreshnessDecision)
  ) {
    errors.push('contentPolicyResult.freshnessDecision is not supported');
  }

  if (errors.length > 0 || !intent || !fingerprint || !freshnessDecision) {
    return { value: null, errors };
  }

  return {
    value: {
      version: FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
      intent: intent as ContentIntent,
      fingerprint,
      freshnessDecision: freshnessDecision as FreshnessDecision,
    },
    errors: [],
  };
}

function standingPolicyContext(value: unknown): StandingPolicyAuthorizationContext | null {
  if (!isRecord(value)) return null;
  const grantId = nonEmptyString(value.grantId, 100);
  const invocationId = nonEmptyString(value.invocationId, 64);
  return grantId && invocationId ? { grantId, invocationId } : null;
}

function parseInvocationArguments(
  value: unknown,
  internalAuthorization: StandingPolicyAuthorizationContext | null,
): { value: InvocationArguments | null; errors: string[] } {
  if (!isRecord(value)) {
    return { value: null, errors: ['arguments must be an object'] };
  }

  const errors: string[] = [];
  for (const key of Object.keys(value)) {
    if (!ALLOWED_ARGUMENT_KEYS.has(key)) errors.push(`unexpected argument: ${key}`);
  }
  if (containsSecretLikeMaterial(value)) {
    errors.push('arguments must not contain credentials, hook URLs, or secret-like material');
  }

  const invocationId = nonEmptyString(value.invocationId, 64);
  if (!invocationId || !INVOCATION_ID_PATTERN.test(invocationId)) {
    errors.push('invocationId must be a UUID');
  }

  const sourceRepository = nonEmptyString(value.sourceRepository, 100);
  if (sourceRepository !== ACTIVE_REPOSITORY) {
    errors.push(`sourceRepository must be ${ACTIVE_REPOSITORY}`);
  }

  const sourcePr = Number(value.sourcePr);
  if (!Number.isInteger(sourcePr) || sourcePr <= 0) {
    errors.push('sourcePr must be a positive integer');
  }

  const sourceCommitSha = nonEmptyString(value.sourceCommitSha, 40);
  if (!sourceCommitSha || !COMMIT_SHA_PATTERN.test(sourceCommitSha)) {
    errors.push('sourceCommitSha must be an exact 40-character commit SHA');
  }

  const requestedAction = nonEmptyString(value.requestedAction, 50);
  if (!requestedAction || !ALLOWED_ACTIONS.has(requestedAction as RequestedAction)) {
    errors.push('requestedAction is not allowed');
  }

  const steeringGrantId = nonEmptyString(value.steeringGrantId, 200);
  const auditPath = nonEmptyString(value.auditPath, 500);
  const rollbackStep = nonEmptyString(value.rollbackStep, 500);
  const requestingAgent = nonEmptyString(value.requestingAgent, 100);

  if (!steeringGrantId) errors.push('steeringGrantId is required');
  if (!auditPath) errors.push('auditPath is required');
  if (!rollbackStep) errors.push('rollbackStep is required');
  if (!requestingAgent) errors.push('requestingAgent is required');

  if (typeof value.allowHubSpotWrite !== 'boolean') {
    errors.push('allowHubSpotWrite must be a boolean');
  }
  const allowHubSpotWrite = value.allowHubSpotWrite === true;

  const founderApprovalId =
    value.founderApprovalId === undefined || value.founderApprovalId === null
      ? null
      : nonEmptyString(value.founderApprovalId, 200);

  if (
    value.founderApprovalId !== undefined &&
    value.founderApprovalId !== null &&
    !founderApprovalId
  ) {
    errors.push('founderApprovalId must be a non-empty string when provided');
  }

  if ((requestedAction === 'publish_or_send' || allowHubSpotWrite) && !founderApprovalId) {
    errors.push('founderApprovalId is required for publication, sending, or HubSpot mutation');
  }

  const parsedCandidate = parseAutomationCandidate(value.automationCandidate);
  errors.push(...parsedCandidate.errors);
  const parsedContentPolicy = parseContentPolicyResult(value.contentPolicyResult);
  errors.push(...parsedContentPolicy.errors);

  let authorizationMode: AuthorizationMode = founderApprovalId
    ? 'manual-reference'
    : 'review-only';
  if (founderApprovalId?.startsWith('standing-policy:')) {
    authorizationMode = 'standing-policy';
    const expectedReceipt = internalAuthorization
      ? `standing-policy:${internalAuthorization.grantId}:${internalAuthorization.invocationId}`
      : null;
    if (!expectedReceipt || founderApprovalId !== expectedReceipt) {
      errors.push('standing-policy authorization must be minted by the runtime policy gate');
    }
    if (!parsedCandidate.value) {
      errors.push('automationCandidate is required for standing-policy authorization');
    }
  }

  if (
    errors.length > 0 ||
    !invocationId ||
    sourceRepository !== ACTIVE_REPOSITORY ||
    !Number.isInteger(sourcePr) ||
    sourcePr <= 0 ||
    !sourceCommitSha ||
    !requestedAction ||
    !ALLOWED_ACTIONS.has(requestedAction as RequestedAction) ||
    !steeringGrantId ||
    !auditPath ||
    !rollbackStep ||
    !requestingAgent
  ) {
    return { value: null, errors };
  }

  return {
    value: {
      invocationId,
      sourceRepository: ACTIVE_REPOSITORY,
      sourcePr,
      sourceCommitSha,
      requestedAction: requestedAction as RequestedAction,
      steeringGrantId,
      auditPath,
      rollbackStep,
      requestingAgent,
      allowHubSpotWrite,
      founderApprovalId,
      automationCandidate: parsedCandidate.value,
      contentPolicyResult: parsedContentPolicy.value,
      authorizationMode,
    },
    errors: [],
  };
}

function automationCandidateSchema(): DbRecord {
  return {
    type: 'object',
    additionalProperties: false,
    required: [
      'channel',
      'audienceSegment',
      'proofUrl',
      'who',
      'what',
      'where',
      'when',
      'why',
      'how',
    ],
    properties: {
      channel: { type: 'string', enum: [...AUTOMATION_CHANNELS] },
      audienceSegment: { type: 'string', minLength: 1, maxLength: 100 },
      proofUrl: { type: 'string', format: 'uri', maxLength: 1000 },
      who: { type: 'string', minLength: 1, maxLength: 2000 },
      what: { type: 'string', minLength: 1, maxLength: 2000 },
      where: { type: 'string', minLength: 1, maxLength: 2000 },
      when: { type: 'string', minLength: 1, maxLength: 2000 },
      why: { type: 'string', minLength: 1, maxLength: 2000 },
      how: { type: 'string', minLength: 1, maxLength: 2000 },
      recipientId: { type: ['string', 'null'], minLength: 1, maxLength: 200 },
      recipientSpecificWhy: {
        type: ['string', 'null'],
        minLength: 1,
        maxLength: 2000,
      },
    },
  };
}

function contentPolicyResultSchema(): DbRecord {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['version', 'intent', 'fingerprint', 'freshnessDecision'],
    properties: {
      version: { type: 'string', enum: [FOUNDER_SIGNAL_CONTENT_POLICY_VERSION] },
      intent: { type: 'string', enum: [...CONTENT_INTENTS] },
      fingerprint: { type: 'string', minLength: 1, maxLength: 2000 },
      freshnessDecision: { type: 'string', enum: [...FRESHNESS_DECISIONS] },
    },
  };
}

function founderSignalContentPolicyContract(): DbRecord {
  return {
    version: FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
    classifyBeforeDrafting: true,
    recentFingerprintRequired: true,
    intents: [...CONTENT_INTENTS],
    freshnessDecisions: [...FRESHNESS_DECISIONS],
    linkedin: {
      publishRequiresFreshness: 'fresh',
      conversationResearch: {
        publicProofLinkRequired: false,
        projectNameRequired: false,
        humanObservationFirst: true,
        maxInternalWorkflowTerms: 1,
        onePrimaryQuestion: true,
        hashtagRange: [3, 5],
      },
      proofUpdate: {
        verifiedInternalEvidenceRequired: true,
        publicProofLinkRequired: false,
      },
    },
  };
}

function campaignToolDefinition(): DbRecord {
  const boundedText = (maxLength: number) => ({ type: 'string', minLength: 1, maxLength });
  return {
    name: FOUNDER_SIGNAL_CAMPAIGN_TOOL,
    title: 'Plan Founder Signal Campaign (Read-Only)',
    description: 'Advisory end-to-end platform-native copy/hashtags/media brief and reputation review. Caller-supplied data is NOT independently verified. No media rendering, AI jobs, provider calls, storage, publication or scheduling.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['source', 'strategy', 'topics', 'platforms'],
      properties: {
        source: { type: 'object', additionalProperties: false,
          required: ['repository', 'commitSha', 'proofUrl', 'visibility'],
          properties: { repository: boundedText(100), commitSha: boundedText(40),
            proofUrl: { type: 'string', format: 'uri' },
            visibility: { type: 'string', enum: ['public'] } },
        },
        strategy: { type: 'object', additionalProperties: false,
          required: ['intent', 'audience', 'observation', 'fact', 'audienceValue', 'truthBoundary', 'callToAction', 'thesis'],
          properties: { intent: { type: 'string', enum: ['proof-update', 'conversation-research', 'personal-founder', 'offer'] },
            audience: boundedText(180), observation: boundedText(220), fact: boundedText(260),
            audienceValue: boundedText(220), truthBoundary: boundedText(240),
            callToAction: boundedText(140), thesis: boundedText(150) },
        },
        topics: { type: 'array', minItems: 3, maxItems: 10,
          items: { type: 'string', pattern: '^[A-Za-z][A-Za-z0-9]{2,23}$' } },
        platforms: { type: 'array', minItems: 1, maxItems: 11, uniqueItems: true,
          items: { type: 'string', enum: ['linkedin', 'facebook', 'instagram', 'threads',
            'x', 'tiktok', 'youtube', 'pinterest', 'bluesky', 'mastodon', 'google_business'] } },
        mediaPreference: { type: 'string', enum: ['auto', 'image', 'video', 'carousel', 'none'] },
        recentPosts: { type: 'array', maxItems: 15,
          items: { type: 'object', additionalProperties: false,
            required: ['thesis', 'publicPostUrl'],
            properties: { thesis: boundedText(150), publicPostUrl: { type: 'string', format: 'uri' } } },
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

const JPROMPTOS_DISTRIBUTION_TOOL = 'plan_jpromptos_distribution';
function jpromptosDistributionToolDefinition(): DbRecord {
  const schema = campaignToolDefinition().inputSchema as DbRecord;
  const properties = schema.properties as DbRecord;
  return {
    name: JPROMPTOS_DISTRIBUTION_TOOL,
    title: 'Plan JPromptOS Distribution (Review Only)',
    description: 'Prepare public-safe campaign and partner drafts. Caller evidence is unverified. No provider calls, storage, sending or publishing.',
    inputSchema: {type:'object',additionalProperties:false,required:['source'],
      properties:{source:properties.source,recentPosts:properties.recentPosts,
        semanticEvidence:{type:'object',additionalProperties:false,required:['model','candidate','prior'],properties:{
          model:{type:'string',maxLength:80},
          candidate:{type:'object',additionalProperties:false,required:['thesisSha256','vector'],properties:{
            thesisSha256:{type:'string',pattern:'^[a-f0-9]{64}
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  };
}

function handoffToolDefinition(): DbRecord {
  return {
    name: FSE_HANDOFF_TOOL,
    title: 'Review Founder Signal Draft Handoff (Read-Only)',
    description: 'Reconstruct one platform campaign from the original brief; inspect caller-attested media/rights metadata and validate the exact draft shape against the existing first-party post contract. This tool cannot authenticate evidence, store drafts, render media, call providers or grant release authority.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['campaign', 'platform', 'accountId'],
      properties: {
        campaign: campaignToolDefinition().inputSchema,
        platform: { type: 'string', enum: [
          'linkedin', 'facebook', 'instagram', 'threads', 'x', 'tiktok',
          'youtube', 'pinterest', 'bluesky', 'mastodon', 'google_business',
        ] },
        accountId: { type: 'string', minLength: 3, maxLength: 120 },
        platformCharacterLimit: { type: 'integer', minimum: 1, maximum: 5000 },
        media: {
          type: 'array', maxItems: 4,
          items: {
            type: 'object', additionalProperties: false,
            required: ['type', 'url', 'sha256', 'altText', 'rights', 'visualVerdict'],
            properties: {
              type: { type: 'string', enum: ['image', 'video'] },
              url: { type: 'string', format: 'uri' },
              sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
              altText: { type: 'string', minLength: 15, maxLength: 280 },
              rights: {
                type: 'object', additionalProperties: false,
                required: ['basis', 'receiptUrl', 'permissionGranted'],
                properties: {
                  basis: { type: 'string', enum: ['original', 'licensed', 'owner-provided'] },
                  receiptUrl: { type: 'string', format: 'uri' },
                  permissionGranted: { type: 'boolean' },
                },
              },
              visualVerdict: {
                type: 'object', additionalProperties: false,
                required: ['contract', 'state', 'artifactSha256'],
                properties: {
                  contract: { type: 'string', enum: ['juss/visual-wonder-artifact-verdict'] },
                  state: { type: 'string', enum: ['PASSED'] },
                  artifactSha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
                },
              },
            },
          },
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function publicSourceToolDefinition(): DbRecord {
  return {
    name: FSE_PUBLIC_SOURCE_TOOL,
    title: 'Verify Public Founder Signal GitHub Commit (Read-Only)',
    description: 'Independently check publicly accessible GitHub repository visibility and exact immutable commit SHA using bounded unauthenticated GET readbacks to api.github.com. Never proves post claims, launch, media rights, publishing or user outcomes.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['repository', 'commitSha', 'proofUrl'],
      properties: {
        repository: { type: 'string', pattern: '^jussray/[A-Za-z0-9_.-]{1,80}$' },
        commitSha: { type: 'string', pattern: '^[a-fA-F0-9]{40}$' },
        proofUrl: { type: 'string', format: 'uri' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  };
}

const HANDSHAKE_BRAND_SPEC_TOOL = 'get_handshake_brand_spec';
const HANDSHAKE_BRAND_REVIEW_TOOL = 'review_handshake_brand_social_draft';

function handshakeBrandSpecToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_SPEC_TOOL,
    title: 'Get Handshake Brand Spec (Read-Only)',
    description: 'Return the exact project-owned logo and distinct Handshake/social asset hashes. This tool does not upload media, submit Handshake projects, or publish posts.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['project'],
      properties: { project: { type: 'string', enum: ['fcr', 'bip', 'sync'] } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function handshakeBrandReviewToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_REVIEW_TOOL,
    title: 'Review Handshake-Branded Social Draft (Read-Only)',
    description: 'Validate a project-owned 4:5 social ad with its exact founder-reviewed binary digest through FCR existing social classifier, output firewall and first-party draft validator. Never uploads or publishes media.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['project', 'evidence', 'audience', 'draft', 'mediaReview', 'businessAccountBindingVerified'],
      properties: {
        project: { type: 'string', enum: ['fcr', 'bip', 'sync'] },
        audience: { type: 'string', enum: ['business', 'parents_educators_community'] },
        businessAccountBindingVerified: { type: 'boolean' },
        evidence: { type: 'object' },
        draft: { type: 'object' },
        mediaReview: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function toolDefinition(): DbRecord {
  return {
    name: TOOL_NAME,
    title: 'Invoke Founder Signal Engine',
    description:
      'Invoke the scoped Founder Signal Engine Zapier bridge for verified GitHub evidence. The tool never accepts raw credentials. Publication and sending require the server-side standing-policy gate. LinkedIn publication also requires a fresh reviewed content-policy result. A Zapier run receipt is not complete Day 3 proof.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: [
        'invocationId',
        'sourceRepository',
        'sourcePr',
        'sourceCommitSha',
        'requestedAction',
        'steeringGrantId',
        'auditPath',
        'rollbackStep',
        'requestingAgent',
        'allowHubSpotWrite',
      ],
      properties: {
        invocationId: {
          type: 'string',
          format: 'uuid',
          description: 'Caller-generated idempotency identifier.',
        },
        sourceRepository: { type: 'string', enum: [ACTIVE_REPOSITORY] },
        sourcePr: { type: 'integer', minimum: 1 },
        sourceCommitSha: { type: 'string', pattern: '^[0-9a-fA-F]{40}$' },
        requestedAction: { type: 'string', enum: Array.from(ALLOWED_ACTIONS) },
        steeringGrantId: { type: 'string', minLength: 1, maxLength: 200 },
        auditPath: { type: 'string', minLength: 1, maxLength: 500 },
        rollbackStep: { type: 'string', minLength: 1, maxLength: 500 },
        requestingAgent: { type: 'string', minLength: 1, maxLength: 100 },
        allowHubSpotWrite: { type: 'boolean' },
        founderApprovalId: {
          type: ['string', 'null'],
          minLength: 1,
          maxLength: 200,
          description: 'Runtime-populated authorization receipt. Caller values are rejected upstream.',
        },
        automationCandidate: automationCandidateSchema(),
        contentPolicyResult: contentPolicyResultSchema(),
      },
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  };
}

async function defaultResolveProjectId(): Promise<string> {
  const { data, error } = await supabase
    .from('projects')
    .select('id')
    .eq('slug', ACTIVE_PROJECT_SLUG)
    .maybeSingle();

  if (error) throw new Error(`PROJECT_LOOKUP_FAILED:${error.message}`);
  const id = isRecord(data) ? nonEmptyString(data.id, 100) : null;
  if (!id) throw new Error(`PROJECT_NOT_REGISTERED:${ACTIVE_PROJECT_SLUG}`);
  return id;
}

async function defaultWriteAuditEvent(projectId: string, event: AuditEvent): Promise<void> {
  const { error } = await supabase.from('project_events').insert({
    project_id: projectId,
    source_event_id: event.sourceEventId,
    event_type: event.eventType,
    severity: event.severity,
    screen: 'founder-signal-engine-remote-mcp',
    provider: 'zapier',
    decision: event.decision,
    metadata: event.metadata,
  });

  if (!error) return;
  if ((error as { code?: string }).code === '23505') throw new DuplicateInvocationError();
  throw new Error(`AUDIT_WRITE_FAILED:${error.message}`);
}

function hookUrl(env: NodeJS.ProcessEnv): URL {
  const raw = env.ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL?.trim();
  if (!raw) throw new Error('ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL is not configured');

  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Zapier hook URL must use http or https');
  }
  if (
    env.NODE_ENV === 'production' &&
    (url.protocol !== 'https:' || url.hostname !== 'hooks.zapier.com')
  ) {
    throw new Error('Production Zapier hook URL must use https://hooks.zapier.com');
  }
  return url;
}

function timeoutMs(env: NodeJS.ProcessEnv): number {
  const configured = Number(env.FOUNDER_SIGNAL_ENGINE_HOOK_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 500 && configured <= 60_000
    ? configured
    : DEFAULT_TIMEOUT_MS;
}

async function readProviderResponse(response: globalThis.Response): Promise<ParsedProviderBody> {
  if (!response.body) return { kind: 'empty', payload: null, detail: null };

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PROVIDER_RESPONSE_BYTES) {
    await response.body.cancel();
    throw new Error('Zapier response exceeded the allowed size');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_PROVIDER_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Zapier response exceeded the allowed size');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  const trimmed = text.trim();
  if (!trimmed) return { kind: 'empty', payload: null, detail: null };

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return { kind: 'json', payload: JSON.parse(trimmed), detail: null };
    } catch {
      return { kind: 'text', payload: null, detail: 'Zapier returned invalid JSON' };
    }
  }

  return { kind: 'text', payload: null, detail: trimmed.slice(0, 500) };
}

function explicitRunId(payload: unknown, response: globalThis.Response): string | null {
  const headerRunId = nonEmptyString(response.headers.get('x-zapier-run-id'), 200);
  if (headerRunId) return headerRunId;
  if (!isRecord(payload)) return null;

  const candidates: unknown[] = [
    payload.zapier_run_id,
    payload.zapierRunId,
    payload.run_id,
    payload.runId,
  ];
  const data = isRecord(payload.data) ? payload.data : null;
  if (data) {
    candidates.push(data.zapier_run_id, data.zapierRunId, data.run_id, data.runId);
  }

  for (const candidate of candidates) {
    const runId = nonEmptyString(candidate, 200);
    if (runId) return runId;
  }
  return null;
}

function zapierAutomationCandidate(candidate: AutomationCandidate | null): DbRecord | null {
  if (!candidate) return null;
  return {
    channel: candidate.channel,
    audience_segment: candidate.audienceSegment,
    proof_url: candidate.proofUrl,
    who: candidate.who,
    what: candidate.what,
    where: candidate.where,
    when: candidate.when,
    why: candidate.why,
    how: candidate.how,
    recipient_id: candidate.recipientId,
    recipient_specific_why: candidate.recipientSpecificWhy,
  };
}

function zapierContentPolicyResult(result: ContentPolicyResult | null): DbRecord | null {
  if (!result) return null;
  return {
    version: result.version,
    intent: result.intent,
    fingerprint: result.fingerprint,
    freshness_decision: result.freshnessDecision,
  };
}

async function callZapier(
  args: InvocationArguments,
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<ProviderReceipt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs(env));

  try {
    const response = await fetchFn(hookUrl(env).toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-founder-signal-invocation-id': args.invocationId,
      },
      body: JSON.stringify({
        event: 'founder_signal_engine_mcp_invocation',
        invocation_id: args.invocationId,
        source_repository: args.sourceRepository,
        source_pr: args.sourcePr,
        source_commit_sha: args.sourceCommitSha,
        requested_action: args.requestedAction,
        steering_grant_id: args.steeringGrantId,
        audit_path: args.auditPath,
        rollback_step: args.rollbackStep,
        requesting_agent: args.requestingAgent,
        allow_hubspot_write: args.allowHubSpotWrite,
        founder_approval_id: args.founderApprovalId,
        authorization_mode: args.authorizationMode,
        automation_candidate: zapierAutomationCandidate(args.automationCandidate),
        content_policy_contract: founderSignalContentPolicyContract(),
        content_policy_result: zapierContentPolicyResult(args.contentPolicyResult),
        key_reference: OPENAI_KEY_REFERENCE,
      }),
      signal: controller.signal,
    });

    const parsed = await readProviderResponse(response);
    return {
      accepted: response.ok,
      httpStatus: response.status,
      runId: explicitRunId(parsed.payload, response),
      responseKind: parsed.kind,
      detail: parsed.detail,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Zapier hook request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function toolResponse(receipt: DbRecord, isError: boolean): DbRecord {
  const invocationId = String(receipt.invocationId ?? 'unknown');
  const runId = nonEmptyString(receipt.zapierRunId, 200);
  const text = isError
    ? `Founder Signal Engine invocation failed or remains blocked. Invocation ${invocationId}.`
    : runId
      ? `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier run ${runId} was returned, but downstream Day 3 proof is still incomplete.`
      : `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier did not return a run ID, so end-to-end proof is still incomplete.`;

  return {
    content: [{ type: 'text', text }],
    structuredContent: receipt,
    isError,
  };
}

async function invokeTool(
  args: InvocationArguments,
  dependencies: Required<FounderSignalEngineMcpDependencies>,
): Promise<DbRecord> {
  const projectId = await dependencies.resolveProjectId();
  const contentPolicyEventId = `fse-mcp:${args.invocationId}:content-policy`;
  const requestEventId = `fse-mcp:${args.invocationId}:requested`;
  const resultEventId = `fse-mcp:${args.invocationId}:result`;

  const isLinkedInPublication =
    args.requestedAction === 'publish_or_send' &&
    args.automationCandidate?.channel === 'linkedin';
  if (isLinkedInPublication) {
    const freshnessDecision = args.contentPolicyResult?.freshnessDecision ?? null;
    if (!args.contentPolicyResult || freshnessDecision !== 'fresh') {
      try {
        await dependencies.writeAuditEvent(projectId, {
          sourceEventId: contentPolicyEventId,
          eventType: 'founder_signal_engine_content_policy_blocked',
          severity: 'warning',
          decision: 'blocked',
          metadata: {
            invocationId: args.invocationId,
            sourceCommitSha: args.sourceCommitSha,
            requestedAction: args.requestedAction,
            authorizationMode: args.authorizationMode,
            channel: 'linkedin',
            contentPolicyVersion:
              args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
            contentIntent: args.contentPolicyResult?.intent ?? null,
            contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
            freshnessDecision,
            reason: args.contentPolicyResult
              ? 'linkedin publication requires freshnessDecision=fresh'
              : 'linkedin publication requires a reviewed contentPolicyResult',
            zapierRunIdentified: false,
            endToEndProofComplete: false,
          },
        });
      } catch (error) {
        if (error instanceof DuplicateInvocationError) {
          return toolResponse(
            {
              invocationId: args.invocationId,
              accepted: false,
              auditComplete: true,
              duplicateBlocked: true,
              contentPolicyBlocked: true,
              zapierRunIdentified: false,
              endToEndProofComplete: false,
              nextGate: 'Inspect the retained content-policy decision and use a new invocationId.',
            },
            true,
          );
        }
        throw error;
      }

      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          contentPolicyBlocked: true,
          contentPolicyVersion: FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
          contentIntent: args.contentPolicyResult?.intent ?? null,
          contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
          freshnessDecision,
          zapierRunId: null,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate:
            'Regenerate or review the LinkedIn draft until contentPolicyResult.freshnessDecision is fresh, then retry with a new invocationId.',
        },
        true,
      );
    }
  }

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: requestEventId,
      eventType: 'founder_signal_engine_bridge_requested',
      severity: 'warning',
      decision: 'requested',
      metadata: {
        invocationId: args.invocationId,
        sourceRepository: args.sourceRepository,
        sourcePr: args.sourcePr,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        steeringGrantId: args.steeringGrantId,
        auditPath: args.auditPath,
        rollbackStep: args.rollbackStep,
        requestingAgent: args.requestingAgent,
        allowHubSpotWrite: args.allowHubSpotWrite,
        founderApprovalPresent: Boolean(args.founderApprovalId),
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        audienceSegment: args.automationCandidate?.audienceSegment ?? null,
        proofUrl: args.automationCandidate?.proofUrl ?? null,
        recipientId: args.automationCandidate?.recipientId ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      },
    });
  } catch (error) {
    if (error instanceof DuplicateInvocationError) {
      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          duplicateBlocked: true,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate: 'Use a new invocationId only after inspecting the prior invocation evidence.',
        },
        true,
      );
    }
    throw error;
  }

  let providerReceipt: ProviderReceipt;
  try {
    providerReceipt = await callZapier(args, dependencies.env, dependencies.fetchFn);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Zapier bridge failure';
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: 'founder_signal_engine_bridge_failed',
      severity: 'error',
      decision: 'failed',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        failure: message,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
      },
    });

    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: false,
        auditComplete: true,
        providerError: message,
        zapierRunId: null,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
        nextGate:
          'Repair the configured Zapier Catch Hook or network path, then invoke with a new invocationId.',
      },
      true,
    );
  }

  const zapierRunIdentified = providerReceipt.accepted && Boolean(providerReceipt.runId);

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: providerReceipt.accepted
        ? 'founder_signal_engine_bridge_accepted'
        : 'founder_signal_engine_bridge_rejected',
      severity: providerReceipt.accepted ? 'info' : 'error',
      decision: providerReceipt.accepted ? 'accepted' : 'rejected',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        providerHttpStatus: providerReceipt.httpStatus,
        providerResponseKind: providerReceipt.responseKind,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        endToEndProofComplete: false,
      },
    });
  } catch (error) {
    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: providerReceipt.accepted,
        providerHttpStatus: providerReceipt.httpStatus,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        auditComplete: false,
        endToEndProofComplete: false,
        auditError: error instanceof Error ? error.message : 'Unknown post-call audit failure',
        nextGate:
          'The provider call occurred, but Founder Control Room could not retain the result audit. Repair audit storage before retrying.',
      },
      true,
    );
  }

  return toolResponse(
    {
      invocationId: args.invocationId,
      accepted: providerReceipt.accepted,
      providerHttpStatus: providerReceipt.httpStatus,
      providerResponseKind: providerReceipt.responseKind,
      providerDetail: providerReceipt.detail,
      zapierRunId: providerReceipt.runId,
      zapierRunIdentified,
      auditComplete: true,
      endToEndProofComplete: false,
      sourceRepository: args.sourceRepository,
      sourcePr: args.sourcePr,
      sourceCommitSha: args.sourceCommitSha,
      requestedAction: args.requestedAction,
      authorizationMode: args.authorizationMode,
      channel: args.automationCandidate?.channel ?? null,
      contentPolicyVersion:
        args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
      contentIntent: args.contentPolicyResult?.intent ?? null,
      contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
      freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      nextGate: zapierRunIdentified
        ? 'Capture and verify the OpenAI 5W1H + content-policy result, Buffer artifact, HubSpot deal association, and final Founder Control Room evidence before marking Day 3 complete.'
        : 'Locate the invocation in Zapier history using invocationId, record its run ID, and continue downstream evidence capture.',
    },
    !providerReceipt.accepted,
  );
}

function requiredDependencies(
  overrides: FounderSignalEngineMcpDependencies,
): Required<FounderSignalEngineMcpDependencies> {
  return {
    env: overrides.env ?? process.env,
    fetchFn: overrides.fetchFn ?? fetch,
    resolveProjectId: overrides.resolveProjectId ?? defaultResolveProjectId,
    writeAuditEvent: overrides.writeAuditEvent ?? defaultWriteAuditEvent,
  };
}

export function createFounderSignalEngineMcpHandler(
  overrides: FounderSignalEngineMcpDependencies = {},
): RequestHandler {
  const dependencies = requiredDependencies(overrides);

  return async (req: Request, res: ExpressResponse): Promise<void> => {
    const configuredToken = dependencies.env.FOUNDER_SIGNAL_ENGINE_MCP_TOKEN?.trim();
    if (!configuredToken) {
      res.status(503).json(
        rpcError(null, -32001, 'Founder Signal Engine MCP token is not configured'),
      );
      return;
    }

    const token = bearerToken(req);
    if (!token || !secureEqual(token, configuredToken)) {
      res.status(401).json(rpcError(null, -32000, 'Unauthorized'));
      return;
    }

    const body = req.body as JsonRpcRequestBody;
    const id = rpcId(body?.id);
    if (!isRecord(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      res.status(400).json(rpcError(id, -32600, 'Invalid JSON-RPC request'));
      return;
    }

    if (body.method === 'notifications/initialized') {
      res.status(204).send();
      return;
    }
    if (body.method === 'initialize') {
      res.json(
        rpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'founder-signal-engine-bridge', version: '1.3.0' },
        }),
      );
      return;
    }
    if (body.method === 'ping') {
      res.json(rpcResult(id, {}));
      return;
    }
    if (body.method === 'tools/list') {
      res.json(rpcResult(id, { tools: [toolDefinition(), campaignToolDefinition(), handoffToolDefinition(), publicSourceToolDefinition(), handshakeBrandSpecToolDefinition(), handshakeBrandReviewToolDefinition(), jpromptosDistributionToolDefinition()] }));
      return;
    }
    if (body.method !== 'tools/call') {
      res.status(404).json(rpcError(id, -32601, `Method not found: ${body.method}`));
      return;
    }

    const params = isRecord(body.params) ? body.params : null;
    if (params?.name === HANDSHAKE_BRAND_SPEC_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || Object.keys(args).some(key => key !== 'project') ||
          !['fcr', 'bip', 'sync'].includes(String(args.project))) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand spec'));
        return;
      }
      const spec = getHandshakeBrandSpec(args.project as HandshakeProject);
      res.json(rpcResult(id, {
        content: [{ type: 'text', text: 'Branded asset specification only. The media has not been externally hosted, approved for production, or submitted to Handshake.' }],
        structuredContent: spec, isError: false,
      }));
      return;
    }

    if (params?.name === HANDSHAKE_BRAND_REVIEW_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || containsSecretLikeMaterial(args)) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', ['Invalid or potentially secret-bearing review input']));
        return;
      }
      try {
        const review = prepareHandshakeBrandSocialDraft(args as unknown as HandshakeDraftRequest);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'First-party draft validated. No external media, Handshake, or social provider calls were performed.' }],
          structuredContent: review, isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', [
          error instanceof Error ? error.message : 'Failed project, brand, or media review',
        ]));
      }
      return;
    }

    if (params?.name === FSE_PUBLIC_SOURCE_TOOL) {
      try {
        const check = await verifyFounderSignalPublicSource(params.arguments, {
          fetchFn: dependencies.fetchFn,
        });
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Public GitHub source check completed. Existence of a commit is not evidence of deployment, product claims, customers or publication.' }],
          structuredContent: check,
          isError: false,
        }));
      } catch {
        res.status(503).json(rpcError(id, -32008, 'Public GitHub source verification unavailable'));
      }
      return;
    }

    if (params?.name === FSE_HANDOFF_TOOL) {
      try {
        const result = reviewFounderSignalDraftHandoff(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Offline shape review only. No media bytes or licensing checked; no draft created, approved or published.' }],
          structuredContent: result,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid draft handoff proposal', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }

    if (params?.name === JPROMPTOS_DISTRIBUTION_TOOL) {
      const args = params.arguments;
      try {
        if (!isRecord(args) || Object.keys(args).some(k => !['source','recentPosts','semanticEvidence'].includes(k))) {
          throw new Error('Only source, recentPosts and semanticEvidence are accepted');
        }
        const kit = planJPromptOSDistribution(args.source, args.recentPosts, args.semanticEvidence);
        res.json(rpcResult(id, {
          content:[{type:'text',text:'Review-only JPromptOS campaign; no external action or verified source claim.'}],
          structuredContent:kit,isError:false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id,-32602,'Invalid JPromptOS distribution brief',[
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (params?.name === FOUNDER_SIGNAL_CAMPAIGN_TOOL) {
      try {
        const kit = planFounderSignalCampaign(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Review-only campaign prepared from user-supplied claims. No provider calls; evidence remains unverified.' }],
          structuredContent: kit,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid campaign brief', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (!params || params.name !== TOOL_NAME) {
      res.status(400).json(rpcError(id, -32602, 'Unknown Founder Signal Engine tool'));
      return;
    }

    const internalAuthorization = standingPolicyContext(
      res.locals.founderSignalAutomationAuthorization,
    );
    const parsed = parseInvocationArguments(params.arguments, internalAuthorization);
    if (!parsed.value) {
      res.status(400).json(rpcError(id, -32602, 'Invalid tool arguments', parsed.errors));
      return;
    }

    try {
      const result = await invokeTool(parsed.value, dependencies);
      res.json(rpcResult(id, result));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Founder Signal Engine MCP failure';
      res.status(500).json(rpcError(id, -32603, message));
    }
  };
}

export const handleFounderSignalEngineMcp = createFounderSignalEngineMcpHandler();},
            vector:{type:'array',minItems:2,maxItems:512,items:{type:'number',minimum:-1,maximum:1}},
          }},
          prior:{type:'array',minItems:1,maxItems:15,items:{type:'object',additionalProperties:false,required:['publicPostUrl','thesisSha256','vector'],properties:{
            publicPostUrl:{type:'string',format:'uri'},thesisSha256:{type:'string',pattern:'^[a-f0-9]{64}
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  };
}

function handoffToolDefinition(): DbRecord {
  return {
    name: FSE_HANDOFF_TOOL,
    title: 'Review Founder Signal Draft Handoff (Read-Only)',
    description: 'Reconstruct one platform campaign from the original brief; inspect caller-attested media/rights metadata and validate the exact draft shape against the existing first-party post contract. This tool cannot authenticate evidence, store drafts, render media, call providers or grant release authority.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['campaign', 'platform', 'accountId'],
      properties: {
        campaign: campaignToolDefinition().inputSchema,
        platform: { type: 'string', enum: [
          'linkedin', 'facebook', 'instagram', 'threads', 'x', 'tiktok',
          'youtube', 'pinterest', 'bluesky', 'mastodon', 'google_business',
        ] },
        accountId: { type: 'string', minLength: 3, maxLength: 120 },
        platformCharacterLimit: { type: 'integer', minimum: 1, maximum: 5000 },
        media: {
          type: 'array', maxItems: 4,
          items: {
            type: 'object', additionalProperties: false,
            required: ['type', 'url', 'sha256', 'altText', 'rights', 'visualVerdict'],
            properties: {
              type: { type: 'string', enum: ['image', 'video'] },
              url: { type: 'string', format: 'uri' },
              sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
              altText: { type: 'string', minLength: 15, maxLength: 280 },
              rights: {
                type: 'object', additionalProperties: false,
                required: ['basis', 'receiptUrl', 'permissionGranted'],
                properties: {
                  basis: { type: 'string', enum: ['original', 'licensed', 'owner-provided'] },
                  receiptUrl: { type: 'string', format: 'uri' },
                  permissionGranted: { type: 'boolean' },
                },
              },
              visualVerdict: {
                type: 'object', additionalProperties: false,
                required: ['contract', 'state', 'artifactSha256'],
                properties: {
                  contract: { type: 'string', enum: ['juss/visual-wonder-artifact-verdict'] },
                  state: { type: 'string', enum: ['PASSED'] },
                  artifactSha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
                },
              },
            },
          },
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function publicSourceToolDefinition(): DbRecord {
  return {
    name: FSE_PUBLIC_SOURCE_TOOL,
    title: 'Verify Public Founder Signal GitHub Commit (Read-Only)',
    description: 'Independently check publicly accessible GitHub repository visibility and exact immutable commit SHA using bounded unauthenticated GET readbacks to api.github.com. Never proves post claims, launch, media rights, publishing or user outcomes.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['repository', 'commitSha', 'proofUrl'],
      properties: {
        repository: { type: 'string', pattern: '^jussray/[A-Za-z0-9_.-]{1,80}$' },
        commitSha: { type: 'string', pattern: '^[a-fA-F0-9]{40}$' },
        proofUrl: { type: 'string', format: 'uri' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  };
}

const HANDSHAKE_BRAND_SPEC_TOOL = 'get_handshake_brand_spec';
const HANDSHAKE_BRAND_REVIEW_TOOL = 'review_handshake_brand_social_draft';

function handshakeBrandSpecToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_SPEC_TOOL,
    title: 'Get Handshake Brand Spec (Read-Only)',
    description: 'Return the exact project-owned logo and distinct Handshake/social asset hashes. This tool does not upload media, submit Handshake projects, or publish posts.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['project'],
      properties: { project: { type: 'string', enum: ['fcr', 'bip', 'sync'] } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function handshakeBrandReviewToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_REVIEW_TOOL,
    title: 'Review Handshake-Branded Social Draft (Read-Only)',
    description: 'Validate a project-owned 4:5 social ad with its exact founder-reviewed binary digest through FCR existing social classifier, output firewall and first-party draft validator. Never uploads or publishes media.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['project', 'evidence', 'audience', 'draft', 'mediaReview', 'businessAccountBindingVerified'],
      properties: {
        project: { type: 'string', enum: ['fcr', 'bip', 'sync'] },
        audience: { type: 'string', enum: ['business', 'parents_educators_community'] },
        businessAccountBindingVerified: { type: 'boolean' },
        evidence: { type: 'object' },
        draft: { type: 'object' },
        mediaReview: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function toolDefinition(): DbRecord {
  return {
    name: TOOL_NAME,
    title: 'Invoke Founder Signal Engine',
    description:
      'Invoke the scoped Founder Signal Engine Zapier bridge for verified GitHub evidence. The tool never accepts raw credentials. Publication and sending require the server-side standing-policy gate. LinkedIn publication also requires a fresh reviewed content-policy result. A Zapier run receipt is not complete Day 3 proof.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: [
        'invocationId',
        'sourceRepository',
        'sourcePr',
        'sourceCommitSha',
        'requestedAction',
        'steeringGrantId',
        'auditPath',
        'rollbackStep',
        'requestingAgent',
        'allowHubSpotWrite',
      ],
      properties: {
        invocationId: {
          type: 'string',
          format: 'uuid',
          description: 'Caller-generated idempotency identifier.',
        },
        sourceRepository: { type: 'string', enum: [ACTIVE_REPOSITORY] },
        sourcePr: { type: 'integer', minimum: 1 },
        sourceCommitSha: { type: 'string', pattern: '^[0-9a-fA-F]{40}$' },
        requestedAction: { type: 'string', enum: Array.from(ALLOWED_ACTIONS) },
        steeringGrantId: { type: 'string', minLength: 1, maxLength: 200 },
        auditPath: { type: 'string', minLength: 1, maxLength: 500 },
        rollbackStep: { type: 'string', minLength: 1, maxLength: 500 },
        requestingAgent: { type: 'string', minLength: 1, maxLength: 100 },
        allowHubSpotWrite: { type: 'boolean' },
        founderApprovalId: {
          type: ['string', 'null'],
          minLength: 1,
          maxLength: 200,
          description: 'Runtime-populated authorization receipt. Caller values are rejected upstream.',
        },
        automationCandidate: automationCandidateSchema(),
        contentPolicyResult: contentPolicyResultSchema(),
      },
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  };
}

async function defaultResolveProjectId(): Promise<string> {
  const { data, error } = await supabase
    .from('projects')
    .select('id')
    .eq('slug', ACTIVE_PROJECT_SLUG)
    .maybeSingle();

  if (error) throw new Error(`PROJECT_LOOKUP_FAILED:${error.message}`);
  const id = isRecord(data) ? nonEmptyString(data.id, 100) : null;
  if (!id) throw new Error(`PROJECT_NOT_REGISTERED:${ACTIVE_PROJECT_SLUG}`);
  return id;
}

async function defaultWriteAuditEvent(projectId: string, event: AuditEvent): Promise<void> {
  const { error } = await supabase.from('project_events').insert({
    project_id: projectId,
    source_event_id: event.sourceEventId,
    event_type: event.eventType,
    severity: event.severity,
    screen: 'founder-signal-engine-remote-mcp',
    provider: 'zapier',
    decision: event.decision,
    metadata: event.metadata,
  });

  if (!error) return;
  if ((error as { code?: string }).code === '23505') throw new DuplicateInvocationError();
  throw new Error(`AUDIT_WRITE_FAILED:${error.message}`);
}

function hookUrl(env: NodeJS.ProcessEnv): URL {
  const raw = env.ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL?.trim();
  if (!raw) throw new Error('ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL is not configured');

  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Zapier hook URL must use http or https');
  }
  if (
    env.NODE_ENV === 'production' &&
    (url.protocol !== 'https:' || url.hostname !== 'hooks.zapier.com')
  ) {
    throw new Error('Production Zapier hook URL must use https://hooks.zapier.com');
  }
  return url;
}

function timeoutMs(env: NodeJS.ProcessEnv): number {
  const configured = Number(env.FOUNDER_SIGNAL_ENGINE_HOOK_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 500 && configured <= 60_000
    ? configured
    : DEFAULT_TIMEOUT_MS;
}

async function readProviderResponse(response: globalThis.Response): Promise<ParsedProviderBody> {
  if (!response.body) return { kind: 'empty', payload: null, detail: null };

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PROVIDER_RESPONSE_BYTES) {
    await response.body.cancel();
    throw new Error('Zapier response exceeded the allowed size');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_PROVIDER_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Zapier response exceeded the allowed size');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  const trimmed = text.trim();
  if (!trimmed) return { kind: 'empty', payload: null, detail: null };

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return { kind: 'json', payload: JSON.parse(trimmed), detail: null };
    } catch {
      return { kind: 'text', payload: null, detail: 'Zapier returned invalid JSON' };
    }
  }

  return { kind: 'text', payload: null, detail: trimmed.slice(0, 500) };
}

function explicitRunId(payload: unknown, response: globalThis.Response): string | null {
  const headerRunId = nonEmptyString(response.headers.get('x-zapier-run-id'), 200);
  if (headerRunId) return headerRunId;
  if (!isRecord(payload)) return null;

  const candidates: unknown[] = [
    payload.zapier_run_id,
    payload.zapierRunId,
    payload.run_id,
    payload.runId,
  ];
  const data = isRecord(payload.data) ? payload.data : null;
  if (data) {
    candidates.push(data.zapier_run_id, data.zapierRunId, data.run_id, data.runId);
  }

  for (const candidate of candidates) {
    const runId = nonEmptyString(candidate, 200);
    if (runId) return runId;
  }
  return null;
}

function zapierAutomationCandidate(candidate: AutomationCandidate | null): DbRecord | null {
  if (!candidate) return null;
  return {
    channel: candidate.channel,
    audience_segment: candidate.audienceSegment,
    proof_url: candidate.proofUrl,
    who: candidate.who,
    what: candidate.what,
    where: candidate.where,
    when: candidate.when,
    why: candidate.why,
    how: candidate.how,
    recipient_id: candidate.recipientId,
    recipient_specific_why: candidate.recipientSpecificWhy,
  };
}

function zapierContentPolicyResult(result: ContentPolicyResult | null): DbRecord | null {
  if (!result) return null;
  return {
    version: result.version,
    intent: result.intent,
    fingerprint: result.fingerprint,
    freshness_decision: result.freshnessDecision,
  };
}

async function callZapier(
  args: InvocationArguments,
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<ProviderReceipt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs(env));

  try {
    const response = await fetchFn(hookUrl(env).toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-founder-signal-invocation-id': args.invocationId,
      },
      body: JSON.stringify({
        event: 'founder_signal_engine_mcp_invocation',
        invocation_id: args.invocationId,
        source_repository: args.sourceRepository,
        source_pr: args.sourcePr,
        source_commit_sha: args.sourceCommitSha,
        requested_action: args.requestedAction,
        steering_grant_id: args.steeringGrantId,
        audit_path: args.auditPath,
        rollback_step: args.rollbackStep,
        requesting_agent: args.requestingAgent,
        allow_hubspot_write: args.allowHubSpotWrite,
        founder_approval_id: args.founderApprovalId,
        authorization_mode: args.authorizationMode,
        automation_candidate: zapierAutomationCandidate(args.automationCandidate),
        content_policy_contract: founderSignalContentPolicyContract(),
        content_policy_result: zapierContentPolicyResult(args.contentPolicyResult),
        key_reference: OPENAI_KEY_REFERENCE,
      }),
      signal: controller.signal,
    });

    const parsed = await readProviderResponse(response);
    return {
      accepted: response.ok,
      httpStatus: response.status,
      runId: explicitRunId(parsed.payload, response),
      responseKind: parsed.kind,
      detail: parsed.detail,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Zapier hook request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function toolResponse(receipt: DbRecord, isError: boolean): DbRecord {
  const invocationId = String(receipt.invocationId ?? 'unknown');
  const runId = nonEmptyString(receipt.zapierRunId, 200);
  const text = isError
    ? `Founder Signal Engine invocation failed or remains blocked. Invocation ${invocationId}.`
    : runId
      ? `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier run ${runId} was returned, but downstream Day 3 proof is still incomplete.`
      : `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier did not return a run ID, so end-to-end proof is still incomplete.`;

  return {
    content: [{ type: 'text', text }],
    structuredContent: receipt,
    isError,
  };
}

async function invokeTool(
  args: InvocationArguments,
  dependencies: Required<FounderSignalEngineMcpDependencies>,
): Promise<DbRecord> {
  const projectId = await dependencies.resolveProjectId();
  const contentPolicyEventId = `fse-mcp:${args.invocationId}:content-policy`;
  const requestEventId = `fse-mcp:${args.invocationId}:requested`;
  const resultEventId = `fse-mcp:${args.invocationId}:result`;

  const isLinkedInPublication =
    args.requestedAction === 'publish_or_send' &&
    args.automationCandidate?.channel === 'linkedin';
  if (isLinkedInPublication) {
    const freshnessDecision = args.contentPolicyResult?.freshnessDecision ?? null;
    if (!args.contentPolicyResult || freshnessDecision !== 'fresh') {
      try {
        await dependencies.writeAuditEvent(projectId, {
          sourceEventId: contentPolicyEventId,
          eventType: 'founder_signal_engine_content_policy_blocked',
          severity: 'warning',
          decision: 'blocked',
          metadata: {
            invocationId: args.invocationId,
            sourceCommitSha: args.sourceCommitSha,
            requestedAction: args.requestedAction,
            authorizationMode: args.authorizationMode,
            channel: 'linkedin',
            contentPolicyVersion:
              args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
            contentIntent: args.contentPolicyResult?.intent ?? null,
            contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
            freshnessDecision,
            reason: args.contentPolicyResult
              ? 'linkedin publication requires freshnessDecision=fresh'
              : 'linkedin publication requires a reviewed contentPolicyResult',
            zapierRunIdentified: false,
            endToEndProofComplete: false,
          },
        });
      } catch (error) {
        if (error instanceof DuplicateInvocationError) {
          return toolResponse(
            {
              invocationId: args.invocationId,
              accepted: false,
              auditComplete: true,
              duplicateBlocked: true,
              contentPolicyBlocked: true,
              zapierRunIdentified: false,
              endToEndProofComplete: false,
              nextGate: 'Inspect the retained content-policy decision and use a new invocationId.',
            },
            true,
          );
        }
        throw error;
      }

      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          contentPolicyBlocked: true,
          contentPolicyVersion: FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
          contentIntent: args.contentPolicyResult?.intent ?? null,
          contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
          freshnessDecision,
          zapierRunId: null,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate:
            'Regenerate or review the LinkedIn draft until contentPolicyResult.freshnessDecision is fresh, then retry with a new invocationId.',
        },
        true,
      );
    }
  }

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: requestEventId,
      eventType: 'founder_signal_engine_bridge_requested',
      severity: 'warning',
      decision: 'requested',
      metadata: {
        invocationId: args.invocationId,
        sourceRepository: args.sourceRepository,
        sourcePr: args.sourcePr,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        steeringGrantId: args.steeringGrantId,
        auditPath: args.auditPath,
        rollbackStep: args.rollbackStep,
        requestingAgent: args.requestingAgent,
        allowHubSpotWrite: args.allowHubSpotWrite,
        founderApprovalPresent: Boolean(args.founderApprovalId),
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        audienceSegment: args.automationCandidate?.audienceSegment ?? null,
        proofUrl: args.automationCandidate?.proofUrl ?? null,
        recipientId: args.automationCandidate?.recipientId ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      },
    });
  } catch (error) {
    if (error instanceof DuplicateInvocationError) {
      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          duplicateBlocked: true,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate: 'Use a new invocationId only after inspecting the prior invocation evidence.',
        },
        true,
      );
    }
    throw error;
  }

  let providerReceipt: ProviderReceipt;
  try {
    providerReceipt = await callZapier(args, dependencies.env, dependencies.fetchFn);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Zapier bridge failure';
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: 'founder_signal_engine_bridge_failed',
      severity: 'error',
      decision: 'failed',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        failure: message,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
      },
    });

    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: false,
        auditComplete: true,
        providerError: message,
        zapierRunId: null,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
        nextGate:
          'Repair the configured Zapier Catch Hook or network path, then invoke with a new invocationId.',
      },
      true,
    );
  }

  const zapierRunIdentified = providerReceipt.accepted && Boolean(providerReceipt.runId);

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: providerReceipt.accepted
        ? 'founder_signal_engine_bridge_accepted'
        : 'founder_signal_engine_bridge_rejected',
      severity: providerReceipt.accepted ? 'info' : 'error',
      decision: providerReceipt.accepted ? 'accepted' : 'rejected',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        providerHttpStatus: providerReceipt.httpStatus,
        providerResponseKind: providerReceipt.responseKind,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        endToEndProofComplete: false,
      },
    });
  } catch (error) {
    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: providerReceipt.accepted,
        providerHttpStatus: providerReceipt.httpStatus,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        auditComplete: false,
        endToEndProofComplete: false,
        auditError: error instanceof Error ? error.message : 'Unknown post-call audit failure',
        nextGate:
          'The provider call occurred, but Founder Control Room could not retain the result audit. Repair audit storage before retrying.',
      },
      true,
    );
  }

  return toolResponse(
    {
      invocationId: args.invocationId,
      accepted: providerReceipt.accepted,
      providerHttpStatus: providerReceipt.httpStatus,
      providerResponseKind: providerReceipt.responseKind,
      providerDetail: providerReceipt.detail,
      zapierRunId: providerReceipt.runId,
      zapierRunIdentified,
      auditComplete: true,
      endToEndProofComplete: false,
      sourceRepository: args.sourceRepository,
      sourcePr: args.sourcePr,
      sourceCommitSha: args.sourceCommitSha,
      requestedAction: args.requestedAction,
      authorizationMode: args.authorizationMode,
      channel: args.automationCandidate?.channel ?? null,
      contentPolicyVersion:
        args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
      contentIntent: args.contentPolicyResult?.intent ?? null,
      contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
      freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      nextGate: zapierRunIdentified
        ? 'Capture and verify the OpenAI 5W1H + content-policy result, Buffer artifact, HubSpot deal association, and final Founder Control Room evidence before marking Day 3 complete.'
        : 'Locate the invocation in Zapier history using invocationId, record its run ID, and continue downstream evidence capture.',
    },
    !providerReceipt.accepted,
  );
}

function requiredDependencies(
  overrides: FounderSignalEngineMcpDependencies,
): Required<FounderSignalEngineMcpDependencies> {
  return {
    env: overrides.env ?? process.env,
    fetchFn: overrides.fetchFn ?? fetch,
    resolveProjectId: overrides.resolveProjectId ?? defaultResolveProjectId,
    writeAuditEvent: overrides.writeAuditEvent ?? defaultWriteAuditEvent,
  };
}

export function createFounderSignalEngineMcpHandler(
  overrides: FounderSignalEngineMcpDependencies = {},
): RequestHandler {
  const dependencies = requiredDependencies(overrides);

  return async (req: Request, res: ExpressResponse): Promise<void> => {
    const configuredToken = dependencies.env.FOUNDER_SIGNAL_ENGINE_MCP_TOKEN?.trim();
    if (!configuredToken) {
      res.status(503).json(
        rpcError(null, -32001, 'Founder Signal Engine MCP token is not configured'),
      );
      return;
    }

    const token = bearerToken(req);
    if (!token || !secureEqual(token, configuredToken)) {
      res.status(401).json(rpcError(null, -32000, 'Unauthorized'));
      return;
    }

    const body = req.body as JsonRpcRequestBody;
    const id = rpcId(body?.id);
    if (!isRecord(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      res.status(400).json(rpcError(id, -32600, 'Invalid JSON-RPC request'));
      return;
    }

    if (body.method === 'notifications/initialized') {
      res.status(204).send();
      return;
    }
    if (body.method === 'initialize') {
      res.json(
        rpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'founder-signal-engine-bridge', version: '1.3.0' },
        }),
      );
      return;
    }
    if (body.method === 'ping') {
      res.json(rpcResult(id, {}));
      return;
    }
    if (body.method === 'tools/list') {
      res.json(rpcResult(id, { tools: [toolDefinition(), campaignToolDefinition(), handoffToolDefinition(), publicSourceToolDefinition(), handshakeBrandSpecToolDefinition(), handshakeBrandReviewToolDefinition(), jpromptosDistributionToolDefinition()] }));
      return;
    }
    if (body.method !== 'tools/call') {
      res.status(404).json(rpcError(id, -32601, `Method not found: ${body.method}`));
      return;
    }

    const params = isRecord(body.params) ? body.params : null;
    if (params?.name === HANDSHAKE_BRAND_SPEC_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || Object.keys(args).some(key => key !== 'project') ||
          !['fcr', 'bip', 'sync'].includes(String(args.project))) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand spec'));
        return;
      }
      const spec = getHandshakeBrandSpec(args.project as HandshakeProject);
      res.json(rpcResult(id, {
        content: [{ type: 'text', text: 'Branded asset specification only. The media has not been externally hosted, approved for production, or submitted to Handshake.' }],
        structuredContent: spec, isError: false,
      }));
      return;
    }

    if (params?.name === HANDSHAKE_BRAND_REVIEW_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || containsSecretLikeMaterial(args)) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', ['Invalid or potentially secret-bearing review input']));
        return;
      }
      try {
        const review = prepareHandshakeBrandSocialDraft(args as unknown as HandshakeDraftRequest);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'First-party draft validated. No external media, Handshake, or social provider calls were performed.' }],
          structuredContent: review, isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', [
          error instanceof Error ? error.message : 'Failed project, brand, or media review',
        ]));
      }
      return;
    }

    if (params?.name === FSE_PUBLIC_SOURCE_TOOL) {
      try {
        const check = await verifyFounderSignalPublicSource(params.arguments, {
          fetchFn: dependencies.fetchFn,
        });
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Public GitHub source check completed. Existence of a commit is not evidence of deployment, product claims, customers or publication.' }],
          structuredContent: check,
          isError: false,
        }));
      } catch {
        res.status(503).json(rpcError(id, -32008, 'Public GitHub source verification unavailable'));
      }
      return;
    }

    if (params?.name === FSE_HANDOFF_TOOL) {
      try {
        const result = reviewFounderSignalDraftHandoff(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Offline shape review only. No media bytes or licensing checked; no draft created, approved or published.' }],
          structuredContent: result,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid draft handoff proposal', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }

    if (params?.name === JPROMPTOS_DISTRIBUTION_TOOL) {
      const args = params.arguments;
      try {
        if (!isRecord(args) || Object.keys(args).some(k => !['source','recentPosts'].includes(k))) {
          throw new Error('Only source and recentPosts are accepted');
        }
        const kit = planJPromptOSDistribution(args.source, args.recentPosts);
        res.json(rpcResult(id, {
          content:[{type:'text',text:'Review-only JPromptOS campaign; no external action or verified source claim.'}],
          structuredContent:kit,isError:false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id,-32602,'Invalid JPromptOS distribution brief',[
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (params?.name === FOUNDER_SIGNAL_CAMPAIGN_TOOL) {
      try {
        const kit = planFounderSignalCampaign(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Review-only campaign prepared from user-supplied claims. No provider calls; evidence remains unverified.' }],
          structuredContent: kit,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid campaign brief', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (!params || params.name !== TOOL_NAME) {
      res.status(400).json(rpcError(id, -32602, 'Unknown Founder Signal Engine tool'));
      return;
    }

    const internalAuthorization = standingPolicyContext(
      res.locals.founderSignalAutomationAuthorization,
    );
    const parsed = parseInvocationArguments(params.arguments, internalAuthorization);
    if (!parsed.value) {
      res.status(400).json(rpcError(id, -32602, 'Invalid tool arguments', parsed.errors));
      return;
    }

    try {
      const result = await invokeTool(parsed.value, dependencies);
      res.json(rpcResult(id, result));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Founder Signal Engine MCP failure';
      res.status(500).json(rpcError(id, -32603, message));
    }
  };
}

export const handleFounderSignalEngineMcp = createFounderSignalEngineMcpHandler();},
            vector:{type:'array',minItems:2,maxItems:512,items:{type:'number',minimum:-1,maximum:1}},
          }}},
        }},
      }},
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false},
  };
}

function handoffToolDefinition(): DbRecord {
  return {
    name: FSE_HANDOFF_TOOL,
    title: 'Review Founder Signal Draft Handoff (Read-Only)',
    description: 'Reconstruct one platform campaign from the original brief; inspect caller-attested media/rights metadata and validate the exact draft shape against the existing first-party post contract. This tool cannot authenticate evidence, store drafts, render media, call providers or grant release authority.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: ['campaign', 'platform', 'accountId'],
      properties: {
        campaign: campaignToolDefinition().inputSchema,
        platform: { type: 'string', enum: [
          'linkedin', 'facebook', 'instagram', 'threads', 'x', 'tiktok',
          'youtube', 'pinterest', 'bluesky', 'mastodon', 'google_business',
        ] },
        accountId: { type: 'string', minLength: 3, maxLength: 120 },
        platformCharacterLimit: { type: 'integer', minimum: 1, maximum: 5000 },
        media: {
          type: 'array', maxItems: 4,
          items: {
            type: 'object', additionalProperties: false,
            required: ['type', 'url', 'sha256', 'altText', 'rights', 'visualVerdict'],
            properties: {
              type: { type: 'string', enum: ['image', 'video'] },
              url: { type: 'string', format: 'uri' },
              sha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
              altText: { type: 'string', minLength: 15, maxLength: 280 },
              rights: {
                type: 'object', additionalProperties: false,
                required: ['basis', 'receiptUrl', 'permissionGranted'],
                properties: {
                  basis: { type: 'string', enum: ['original', 'licensed', 'owner-provided'] },
                  receiptUrl: { type: 'string', format: 'uri' },
                  permissionGranted: { type: 'boolean' },
                },
              },
              visualVerdict: {
                type: 'object', additionalProperties: false,
                required: ['contract', 'state', 'artifactSha256'],
                properties: {
                  contract: { type: 'string', enum: ['juss/visual-wonder-artifact-verdict'] },
                  state: { type: 'string', enum: ['PASSED'] },
                  artifactSha256: { type: 'string', pattern: '^[a-fA-F0-9]{64}$' },
                },
              },
            },
          },
        },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function publicSourceToolDefinition(): DbRecord {
  return {
    name: FSE_PUBLIC_SOURCE_TOOL,
    title: 'Verify Public Founder Signal GitHub Commit (Read-Only)',
    description: 'Independently check publicly accessible GitHub repository visibility and exact immutable commit SHA using bounded unauthenticated GET readbacks to api.github.com. Never proves post claims, launch, media rights, publishing or user outcomes.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['repository', 'commitSha', 'proofUrl'],
      properties: {
        repository: { type: 'string', pattern: '^jussray/[A-Za-z0-9_.-]{1,80}$' },
        commitSha: { type: 'string', pattern: '^[a-fA-F0-9]{40}$' },
        proofUrl: { type: 'string', format: 'uri' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  };
}

const HANDSHAKE_BRAND_SPEC_TOOL = 'get_handshake_brand_spec';
const HANDSHAKE_BRAND_REVIEW_TOOL = 'review_handshake_brand_social_draft';

function handshakeBrandSpecToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_SPEC_TOOL,
    title: 'Get Handshake Brand Spec (Read-Only)',
    description: 'Return the exact project-owned logo and distinct Handshake/social asset hashes. This tool does not upload media, submit Handshake projects, or publish posts.',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['project'],
      properties: { project: { type: 'string', enum: ['fcr', 'bip', 'sync'] } },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function handshakeBrandReviewToolDefinition(): DbRecord {
  return {
    name: HANDSHAKE_BRAND_REVIEW_TOOL,
    title: 'Review Handshake-Branded Social Draft (Read-Only)',
    description: 'Validate a project-owned 4:5 social ad with its exact founder-reviewed binary digest through FCR existing social classifier, output firewall and first-party draft validator. Never uploads or publishes media.',
    inputSchema: {
      type: 'object', additionalProperties: false,
      required: ['project', 'evidence', 'audience', 'draft', 'mediaReview', 'businessAccountBindingVerified'],
      properties: {
        project: { type: 'string', enum: ['fcr', 'bip', 'sync'] },
        audience: { type: 'string', enum: ['business', 'parents_educators_community'] },
        businessAccountBindingVerified: { type: 'boolean' },
        evidence: { type: 'object' },
        draft: { type: 'object' },
        mediaReview: { type: 'object' },
      },
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  };
}

function toolDefinition(): DbRecord {
  return {
    name: TOOL_NAME,
    title: 'Invoke Founder Signal Engine',
    description:
      'Invoke the scoped Founder Signal Engine Zapier bridge for verified GitHub evidence. The tool never accepts raw credentials. Publication and sending require the server-side standing-policy gate. LinkedIn publication also requires a fresh reviewed content-policy result. A Zapier run receipt is not complete Day 3 proof.',
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      required: [
        'invocationId',
        'sourceRepository',
        'sourcePr',
        'sourceCommitSha',
        'requestedAction',
        'steeringGrantId',
        'auditPath',
        'rollbackStep',
        'requestingAgent',
        'allowHubSpotWrite',
      ],
      properties: {
        invocationId: {
          type: 'string',
          format: 'uuid',
          description: 'Caller-generated idempotency identifier.',
        },
        sourceRepository: { type: 'string', enum: [ACTIVE_REPOSITORY] },
        sourcePr: { type: 'integer', minimum: 1 },
        sourceCommitSha: { type: 'string', pattern: '^[0-9a-fA-F]{40}$' },
        requestedAction: { type: 'string', enum: Array.from(ALLOWED_ACTIONS) },
        steeringGrantId: { type: 'string', minLength: 1, maxLength: 200 },
        auditPath: { type: 'string', minLength: 1, maxLength: 500 },
        rollbackStep: { type: 'string', minLength: 1, maxLength: 500 },
        requestingAgent: { type: 'string', minLength: 1, maxLength: 100 },
        allowHubSpotWrite: { type: 'boolean' },
        founderApprovalId: {
          type: ['string', 'null'],
          minLength: 1,
          maxLength: 200,
          description: 'Runtime-populated authorization receipt. Caller values are rejected upstream.',
        },
        automationCandidate: automationCandidateSchema(),
        contentPolicyResult: contentPolicyResultSchema(),
      },
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
  };
}

async function defaultResolveProjectId(): Promise<string> {
  const { data, error } = await supabase
    .from('projects')
    .select('id')
    .eq('slug', ACTIVE_PROJECT_SLUG)
    .maybeSingle();

  if (error) throw new Error(`PROJECT_LOOKUP_FAILED:${error.message}`);
  const id = isRecord(data) ? nonEmptyString(data.id, 100) : null;
  if (!id) throw new Error(`PROJECT_NOT_REGISTERED:${ACTIVE_PROJECT_SLUG}`);
  return id;
}

async function defaultWriteAuditEvent(projectId: string, event: AuditEvent): Promise<void> {
  const { error } = await supabase.from('project_events').insert({
    project_id: projectId,
    source_event_id: event.sourceEventId,
    event_type: event.eventType,
    severity: event.severity,
    screen: 'founder-signal-engine-remote-mcp',
    provider: 'zapier',
    decision: event.decision,
    metadata: event.metadata,
  });

  if (!error) return;
  if ((error as { code?: string }).code === '23505') throw new DuplicateInvocationError();
  throw new Error(`AUDIT_WRITE_FAILED:${error.message}`);
}

function hookUrl(env: NodeJS.ProcessEnv): URL {
  const raw = env.ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL?.trim();
  if (!raw) throw new Error('ZAPIER_FOUNDER_SIGNAL_ENGINE_HOOK_URL is not configured');

  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Zapier hook URL must use http or https');
  }
  if (
    env.NODE_ENV === 'production' &&
    (url.protocol !== 'https:' || url.hostname !== 'hooks.zapier.com')
  ) {
    throw new Error('Production Zapier hook URL must use https://hooks.zapier.com');
  }
  return url;
}

function timeoutMs(env: NodeJS.ProcessEnv): number {
  const configured = Number(env.FOUNDER_SIGNAL_ENGINE_HOOK_TIMEOUT_MS ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 500 && configured <= 60_000
    ? configured
    : DEFAULT_TIMEOUT_MS;
}

async function readProviderResponse(response: globalThis.Response): Promise<ParsedProviderBody> {
  if (!response.body) return { kind: 'empty', payload: null, detail: null };

  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_PROVIDER_RESPONSE_BYTES) {
    await response.body.cancel();
    throw new Error('Zapier response exceeded the allowed size');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_PROVIDER_RESPONSE_BYTES) {
        await reader.cancel();
        throw new Error('Zapier response exceeded the allowed size');
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  const trimmed = text.trim();
  if (!trimmed) return { kind: 'empty', payload: null, detail: null };

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      return { kind: 'json', payload: JSON.parse(trimmed), detail: null };
    } catch {
      return { kind: 'text', payload: null, detail: 'Zapier returned invalid JSON' };
    }
  }

  return { kind: 'text', payload: null, detail: trimmed.slice(0, 500) };
}

function explicitRunId(payload: unknown, response: globalThis.Response): string | null {
  const headerRunId = nonEmptyString(response.headers.get('x-zapier-run-id'), 200);
  if (headerRunId) return headerRunId;
  if (!isRecord(payload)) return null;

  const candidates: unknown[] = [
    payload.zapier_run_id,
    payload.zapierRunId,
    payload.run_id,
    payload.runId,
  ];
  const data = isRecord(payload.data) ? payload.data : null;
  if (data) {
    candidates.push(data.zapier_run_id, data.zapierRunId, data.run_id, data.runId);
  }

  for (const candidate of candidates) {
    const runId = nonEmptyString(candidate, 200);
    if (runId) return runId;
  }
  return null;
}

function zapierAutomationCandidate(candidate: AutomationCandidate | null): DbRecord | null {
  if (!candidate) return null;
  return {
    channel: candidate.channel,
    audience_segment: candidate.audienceSegment,
    proof_url: candidate.proofUrl,
    who: candidate.who,
    what: candidate.what,
    where: candidate.where,
    when: candidate.when,
    why: candidate.why,
    how: candidate.how,
    recipient_id: candidate.recipientId,
    recipient_specific_why: candidate.recipientSpecificWhy,
  };
}

function zapierContentPolicyResult(result: ContentPolicyResult | null): DbRecord | null {
  if (!result) return null;
  return {
    version: result.version,
    intent: result.intent,
    fingerprint: result.fingerprint,
    freshness_decision: result.freshnessDecision,
  };
}

async function callZapier(
  args: InvocationArguments,
  env: NodeJS.ProcessEnv,
  fetchFn: typeof fetch,
): Promise<ProviderReceipt> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs(env));

  try {
    const response = await fetchFn(hookUrl(env).toString(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-founder-signal-invocation-id': args.invocationId,
      },
      body: JSON.stringify({
        event: 'founder_signal_engine_mcp_invocation',
        invocation_id: args.invocationId,
        source_repository: args.sourceRepository,
        source_pr: args.sourcePr,
        source_commit_sha: args.sourceCommitSha,
        requested_action: args.requestedAction,
        steering_grant_id: args.steeringGrantId,
        audit_path: args.auditPath,
        rollback_step: args.rollbackStep,
        requesting_agent: args.requestingAgent,
        allow_hubspot_write: args.allowHubSpotWrite,
        founder_approval_id: args.founderApprovalId,
        authorization_mode: args.authorizationMode,
        automation_candidate: zapierAutomationCandidate(args.automationCandidate),
        content_policy_contract: founderSignalContentPolicyContract(),
        content_policy_result: zapierContentPolicyResult(args.contentPolicyResult),
        key_reference: OPENAI_KEY_REFERENCE,
      }),
      signal: controller.signal,
    });

    const parsed = await readProviderResponse(response);
    return {
      accepted: response.ok,
      httpStatus: response.status,
      runId: explicitRunId(parsed.payload, response),
      responseKind: parsed.kind,
      detail: parsed.detail,
    };
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Zapier hook request timed out');
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

function toolResponse(receipt: DbRecord, isError: boolean): DbRecord {
  const invocationId = String(receipt.invocationId ?? 'unknown');
  const runId = nonEmptyString(receipt.zapierRunId, 200);
  const text = isError
    ? `Founder Signal Engine invocation failed or remains blocked. Invocation ${invocationId}.`
    : runId
      ? `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier run ${runId} was returned, but downstream Day 3 proof is still incomplete.`
      : `Founder Signal Engine bridge accepted invocation ${invocationId}. Zapier did not return a run ID, so end-to-end proof is still incomplete.`;

  return {
    content: [{ type: 'text', text }],
    structuredContent: receipt,
    isError,
  };
}

async function invokeTool(
  args: InvocationArguments,
  dependencies: Required<FounderSignalEngineMcpDependencies>,
): Promise<DbRecord> {
  const projectId = await dependencies.resolveProjectId();
  const contentPolicyEventId = `fse-mcp:${args.invocationId}:content-policy`;
  const requestEventId = `fse-mcp:${args.invocationId}:requested`;
  const resultEventId = `fse-mcp:${args.invocationId}:result`;

  const isLinkedInPublication =
    args.requestedAction === 'publish_or_send' &&
    args.automationCandidate?.channel === 'linkedin';
  if (isLinkedInPublication) {
    const freshnessDecision = args.contentPolicyResult?.freshnessDecision ?? null;
    if (!args.contentPolicyResult || freshnessDecision !== 'fresh') {
      try {
        await dependencies.writeAuditEvent(projectId, {
          sourceEventId: contentPolicyEventId,
          eventType: 'founder_signal_engine_content_policy_blocked',
          severity: 'warning',
          decision: 'blocked',
          metadata: {
            invocationId: args.invocationId,
            sourceCommitSha: args.sourceCommitSha,
            requestedAction: args.requestedAction,
            authorizationMode: args.authorizationMode,
            channel: 'linkedin',
            contentPolicyVersion:
              args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
            contentIntent: args.contentPolicyResult?.intent ?? null,
            contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
            freshnessDecision,
            reason: args.contentPolicyResult
              ? 'linkedin publication requires freshnessDecision=fresh'
              : 'linkedin publication requires a reviewed contentPolicyResult',
            zapierRunIdentified: false,
            endToEndProofComplete: false,
          },
        });
      } catch (error) {
        if (error instanceof DuplicateInvocationError) {
          return toolResponse(
            {
              invocationId: args.invocationId,
              accepted: false,
              auditComplete: true,
              duplicateBlocked: true,
              contentPolicyBlocked: true,
              zapierRunIdentified: false,
              endToEndProofComplete: false,
              nextGate: 'Inspect the retained content-policy decision and use a new invocationId.',
            },
            true,
          );
        }
        throw error;
      }

      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          contentPolicyBlocked: true,
          contentPolicyVersion: FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
          contentIntent: args.contentPolicyResult?.intent ?? null,
          contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
          freshnessDecision,
          zapierRunId: null,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate:
            'Regenerate or review the LinkedIn draft until contentPolicyResult.freshnessDecision is fresh, then retry with a new invocationId.',
        },
        true,
      );
    }
  }

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: requestEventId,
      eventType: 'founder_signal_engine_bridge_requested',
      severity: 'warning',
      decision: 'requested',
      metadata: {
        invocationId: args.invocationId,
        sourceRepository: args.sourceRepository,
        sourcePr: args.sourcePr,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        steeringGrantId: args.steeringGrantId,
        auditPath: args.auditPath,
        rollbackStep: args.rollbackStep,
        requestingAgent: args.requestingAgent,
        allowHubSpotWrite: args.allowHubSpotWrite,
        founderApprovalPresent: Boolean(args.founderApprovalId),
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        audienceSegment: args.automationCandidate?.audienceSegment ?? null,
        proofUrl: args.automationCandidate?.proofUrl ?? null,
        recipientId: args.automationCandidate?.recipientId ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      },
    });
  } catch (error) {
    if (error instanceof DuplicateInvocationError) {
      return toolResponse(
        {
          invocationId: args.invocationId,
          accepted: false,
          auditComplete: true,
          duplicateBlocked: true,
          zapierRunIdentified: false,
          endToEndProofComplete: false,
          nextGate: 'Use a new invocationId only after inspecting the prior invocation evidence.',
        },
        true,
      );
    }
    throw error;
  }

  let providerReceipt: ProviderReceipt;
  try {
    providerReceipt = await callZapier(args, dependencies.env, dependencies.fetchFn);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown Zapier bridge failure';
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: 'founder_signal_engine_bridge_failed',
      severity: 'error',
      decision: 'failed',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        failure: message,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
      },
    });

    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: false,
        auditComplete: true,
        providerError: message,
        zapierRunId: null,
        zapierRunIdentified: false,
        endToEndProofComplete: false,
        nextGate:
          'Repair the configured Zapier Catch Hook or network path, then invoke with a new invocationId.',
      },
      true,
    );
  }

  const zapierRunIdentified = providerReceipt.accepted && Boolean(providerReceipt.runId);

  try {
    await dependencies.writeAuditEvent(projectId, {
      sourceEventId: resultEventId,
      eventType: providerReceipt.accepted
        ? 'founder_signal_engine_bridge_accepted'
        : 'founder_signal_engine_bridge_rejected',
      severity: providerReceipt.accepted ? 'info' : 'error',
      decision: providerReceipt.accepted ? 'accepted' : 'rejected',
      metadata: {
        invocationId: args.invocationId,
        sourceCommitSha: args.sourceCommitSha,
        requestedAction: args.requestedAction,
        authorizationMode: args.authorizationMode,
        channel: args.automationCandidate?.channel ?? null,
        contentPolicyVersion:
          args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
        contentIntent: args.contentPolicyResult?.intent ?? null,
        contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
        freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
        providerHttpStatus: providerReceipt.httpStatus,
        providerResponseKind: providerReceipt.responseKind,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        endToEndProofComplete: false,
      },
    });
  } catch (error) {
    return toolResponse(
      {
        invocationId: args.invocationId,
        accepted: providerReceipt.accepted,
        providerHttpStatus: providerReceipt.httpStatus,
        zapierRunId: providerReceipt.runId,
        zapierRunIdentified,
        auditComplete: false,
        endToEndProofComplete: false,
        auditError: error instanceof Error ? error.message : 'Unknown post-call audit failure',
        nextGate:
          'The provider call occurred, but Founder Control Room could not retain the result audit. Repair audit storage before retrying.',
      },
      true,
    );
  }

  return toolResponse(
    {
      invocationId: args.invocationId,
      accepted: providerReceipt.accepted,
      providerHttpStatus: providerReceipt.httpStatus,
      providerResponseKind: providerReceipt.responseKind,
      providerDetail: providerReceipt.detail,
      zapierRunId: providerReceipt.runId,
      zapierRunIdentified,
      auditComplete: true,
      endToEndProofComplete: false,
      sourceRepository: args.sourceRepository,
      sourcePr: args.sourcePr,
      sourceCommitSha: args.sourceCommitSha,
      requestedAction: args.requestedAction,
      authorizationMode: args.authorizationMode,
      channel: args.automationCandidate?.channel ?? null,
      contentPolicyVersion:
        args.contentPolicyResult?.version ?? FOUNDER_SIGNAL_CONTENT_POLICY_VERSION,
      contentIntent: args.contentPolicyResult?.intent ?? null,
      contentFingerprint: args.contentPolicyResult?.fingerprint ?? null,
      freshnessDecision: args.contentPolicyResult?.freshnessDecision ?? null,
      nextGate: zapierRunIdentified
        ? 'Capture and verify the OpenAI 5W1H + content-policy result, Buffer artifact, HubSpot deal association, and final Founder Control Room evidence before marking Day 3 complete.'
        : 'Locate the invocation in Zapier history using invocationId, record its run ID, and continue downstream evidence capture.',
    },
    !providerReceipt.accepted,
  );
}

function requiredDependencies(
  overrides: FounderSignalEngineMcpDependencies,
): Required<FounderSignalEngineMcpDependencies> {
  return {
    env: overrides.env ?? process.env,
    fetchFn: overrides.fetchFn ?? fetch,
    resolveProjectId: overrides.resolveProjectId ?? defaultResolveProjectId,
    writeAuditEvent: overrides.writeAuditEvent ?? defaultWriteAuditEvent,
  };
}

export function createFounderSignalEngineMcpHandler(
  overrides: FounderSignalEngineMcpDependencies = {},
): RequestHandler {
  const dependencies = requiredDependencies(overrides);

  return async (req: Request, res: ExpressResponse): Promise<void> => {
    const configuredToken = dependencies.env.FOUNDER_SIGNAL_ENGINE_MCP_TOKEN?.trim();
    if (!configuredToken) {
      res.status(503).json(
        rpcError(null, -32001, 'Founder Signal Engine MCP token is not configured'),
      );
      return;
    }

    const token = bearerToken(req);
    if (!token || !secureEqual(token, configuredToken)) {
      res.status(401).json(rpcError(null, -32000, 'Unauthorized'));
      return;
    }

    const body = req.body as JsonRpcRequestBody;
    const id = rpcId(body?.id);
    if (!isRecord(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      res.status(400).json(rpcError(id, -32600, 'Invalid JSON-RPC request'));
      return;
    }

    if (body.method === 'notifications/initialized') {
      res.status(204).send();
      return;
    }
    if (body.method === 'initialize') {
      res.json(
        rpcResult(id, {
          protocolVersion: MCP_PROTOCOL_VERSION,
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'founder-signal-engine-bridge', version: '1.3.0' },
        }),
      );
      return;
    }
    if (body.method === 'ping') {
      res.json(rpcResult(id, {}));
      return;
    }
    if (body.method === 'tools/list') {
      res.json(rpcResult(id, { tools: [toolDefinition(), campaignToolDefinition(), handoffToolDefinition(), publicSourceToolDefinition(), handshakeBrandSpecToolDefinition(), handshakeBrandReviewToolDefinition(), jpromptosDistributionToolDefinition()] }));
      return;
    }
    if (body.method !== 'tools/call') {
      res.status(404).json(rpcError(id, -32601, `Method not found: ${body.method}`));
      return;
    }

    const params = isRecord(body.params) ? body.params : null;
    if (params?.name === HANDSHAKE_BRAND_SPEC_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || Object.keys(args).some(key => key !== 'project') ||
          !['fcr', 'bip', 'sync'].includes(String(args.project))) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand spec'));
        return;
      }
      const spec = getHandshakeBrandSpec(args.project as HandshakeProject);
      res.json(rpcResult(id, {
        content: [{ type: 'text', text: 'Branded asset specification only. The media has not been externally hosted, approved for production, or submitted to Handshake.' }],
        structuredContent: spec, isError: false,
      }));
      return;
    }

    if (params?.name === HANDSHAKE_BRAND_REVIEW_TOOL) {
      const args = params.arguments;
      if (!isRecord(args) || containsSecretLikeMaterial(args)) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', ['Invalid or potentially secret-bearing review input']));
        return;
      }
      try {
        const review = prepareHandshakeBrandSocialDraft(args as unknown as HandshakeDraftRequest);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'First-party draft validated. No external media, Handshake, or social provider calls were performed.' }],
          structuredContent: review, isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid Handshake brand social draft', [
          error instanceof Error ? error.message : 'Failed project, brand, or media review',
        ]));
      }
      return;
    }

    if (params?.name === FSE_PUBLIC_SOURCE_TOOL) {
      try {
        const check = await verifyFounderSignalPublicSource(params.arguments, {
          fetchFn: dependencies.fetchFn,
        });
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Public GitHub source check completed. Existence of a commit is not evidence of deployment, product claims, customers or publication.' }],
          structuredContent: check,
          isError: false,
        }));
      } catch {
        res.status(503).json(rpcError(id, -32008, 'Public GitHub source verification unavailable'));
      }
      return;
    }

    if (params?.name === FSE_HANDOFF_TOOL) {
      try {
        const result = reviewFounderSignalDraftHandoff(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Offline shape review only. No media bytes or licensing checked; no draft created, approved or published.' }],
          structuredContent: result,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid draft handoff proposal', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }

    if (params?.name === JPROMPTOS_DISTRIBUTION_TOOL) {
      const args = params.arguments;
      try {
        if (!isRecord(args) || Object.keys(args).some(k => !['source','recentPosts'].includes(k))) {
          throw new Error('Only source and recentPosts are accepted');
        }
        const kit = planJPromptOSDistribution(args.source, args.recentPosts);
        res.json(rpcResult(id, {
          content:[{type:'text',text:'Review-only JPromptOS campaign; no external action or verified source claim.'}],
          structuredContent:kit,isError:false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id,-32602,'Invalid JPromptOS distribution brief',[
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (params?.name === FOUNDER_SIGNAL_CAMPAIGN_TOOL) {
      try {
        const kit = planFounderSignalCampaign(params.arguments);
        res.json(rpcResult(id, {
          content: [{ type: 'text', text: 'Review-only campaign prepared from user-supplied claims. No provider calls; evidence remains unverified.' }],
          structuredContent: kit,
          isError: false,
        }));
      } catch (error) {
        res.status(400).json(rpcError(id, -32602, 'Invalid campaign brief', [
          error instanceof Error ? error.message : 'Input validation failed',
        ]));
      }
      return;
    }
    if (!params || params.name !== TOOL_NAME) {
      res.status(400).json(rpcError(id, -32602, 'Unknown Founder Signal Engine tool'));
      return;
    }

    const internalAuthorization = standingPolicyContext(
      res.locals.founderSignalAutomationAuthorization,
    );
    const parsed = parseInvocationArguments(params.arguments, internalAuthorization);
    if (!parsed.value) {
      res.status(400).json(rpcError(id, -32602, 'Invalid tool arguments', parsed.errors));
      return;
    }

    try {
      const result = await invokeTool(parsed.value, dependencies);
      res.json(rpcResult(id, result));
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Founder Signal Engine MCP failure';
      res.status(500).json(rpcError(id, -32603, message));
    }
  };
}

export const handleFounderSignalEngineMcp = createFounderSignalEngineMcpHandler();