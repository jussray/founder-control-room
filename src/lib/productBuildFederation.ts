import {
  validateProductBuildDirective,
  validateProductBuildReceipt,
  productBuildIdempotencyKeyHash,
  type ProductBuildDirective,
  type ProductBuildReceipt,
} from './productBuildDirective.js';
import {
  evaluateGovernedActionAuthorization,
  type GovernedActionGrant,
} from '../ultrathink-core/governedActionAuthorization.js';

export const STORYENGINE_PRODUCT_BUILD_PROJECT = 'l99' as const;
export const STORYENGINE_PRODUCT_BUILD_REPOSITORY = 'jussray/StoryEngine' as const;
export const STORYENGINE_PRODUCT_CONTROL_ROOM = 'storyengine-control-room' as const;
export const STORYENGINE_PRODUCT_BUILD_CAPABILITY = 'founder-control-room-federation' as const;
export const STORYENGINE_PRODUCT_BUILD_ACTION = 'build-product-control-room-loop' as const;
export const STORYENGINE_PRODUCT_BUILD_MUTATION_SCOPE = 'control-room:event-log' as const;
export const STORYENGINE_PRODUCT_BUILD_ACTION_ID = 'storyengine-control-room:event-log:write' as const;

const STORYENGINE_PRODUCT_BUILD_ACTION_TARGET = `${STORYENGINE_PRODUCT_BUILD_REPOSITORY}#${STORYENGINE_PRODUCT_BUILD_MUTATION_SCOPE}`;
const MAX_JSON_BYTES = 64 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;
const FULL_SHA = /^[0-9a-f]{40}$/i;

type JsonRecord = Record<string, unknown>;

type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
    signal?: AbortSignal;
  },
) => Promise<{
  ok: boolean;
  status: number;
  text(): Promise<string>;
}>;

export interface StoryEngineRuntimeIdentity {
  service: 'l99-story-engine';
  release_sha: string;
  runtime_mode: string;
  state_backend: string;
  persistence_contract: string;
  started_at: string;
}

export interface ProductBuildFederationReconciliation {
  state: 'execution_reconciled';
  directive: ProductBuildDirective;
  receipt: ProductBuildReceipt;
  readback: ProductBuildReadbackEvidence;
  runtimeIdentityBefore: StoryEngineRuntimeIdentity;
  runtimeIdentityAfter: StoryEngineRuntimeIdentity;
  exactHeadVerified: true;
  serviceIdentityVerified: true;
  receiptVerified: true;
  eventLogOutcomeVerified: true;
  productGoalOutcomeVerified: false;
  readback: ProductBuildReadbackEvidence;
  outcomeVerified: false;
  mergePerformed: false;
  deployPerformed: false;
  providerMutationPerformed: false;
}

export interface ProductBuildReadbackEvidence {
  source: 'storyengine-event-log';
  eventId: number;
  eventCreatedAt: number;
  idempotencyKeyHash: string;
}

export class ProductBuildFederationError extends Error {
  readonly code: string;
  readonly mayHaveExecuted: boolean;
  readonly mutationRetryAllowed = false;
  readonly readbackRetryAllowed: boolean;

  constructor(code: string, message: string, mayHaveExecuted = false, readbackRetryAllowed = false) {
    super(message);
    this.name = 'ProductBuildFederationError';
    this.code = code;
    this.mayHaveExecuted = mayHaveExecuted;
    this.readbackRetryAllowed = readbackRetryAllowed;
  }
}

export interface ProductBuildFederationOptions {
  baseUrl?: string;
  apiKey?: string;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  actionAuthorization?: {
    approvalReceiptId: string;
    approvalValid: boolean;
  };
}

function record(value: unknown): JsonRecord | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as JsonRecord
    : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((item): item is string => typeof item === 'string').map((item) => item.trim()).filter(Boolean))].sort()
    : [];
}

function exactList(actual: unknown, expected: readonly string[]): boolean {
  return JSON.stringify(stringArray(actual)) === JSON.stringify([...expected].sort());
}

function storyEngineDirectiveBoundaryErrors(directive: ProductBuildDirective): string[] {
  const errors: string[] = [];
  if (directive.proposal.projectSlug !== STORYENGINE_PRODUCT_BUILD_PROJECT) errors.push('product build directive must target project l99');
  if (directive.proposal.actionType !== STORYENGINE_PRODUCT_BUILD_ACTION) errors.push('product build directive actionType is outside the StoryEngine federation boundary');
  if (directive.repository !== STORYENGINE_PRODUCT_BUILD_REPOSITORY) errors.push('product build directive repository is outside the StoryEngine federation boundary');
  if (directive.productControlRoomId !== STORYENGINE_PRODUCT_CONTROL_ROOM) errors.push('product build directive control room is outside the StoryEngine federation boundary');
  if (!exactList(directive.allowedCapabilities, [STORYENGINE_PRODUCT_BUILD_CAPABILITY])) errors.push('product build directive capability set is outside the StoryEngine federation boundary');
  if (!exactList(directive.allowedMutationScope, [STORYENGINE_PRODUCT_BUILD_MUTATION_SCOPE])) errors.push('product build directive mutation scope is outside the StoryEngine federation boundary');
  const requiredProof = new Set(stringArray(directive.requiredProof));
  if (!requiredProof.has('node-test') || !requiredProof.has('playwright')) {
    errors.push('StoryEngine product build requires node-test and playwright proof');
  }
  return errors;
}

function storyEngineActionGrant(directive: ProductBuildDirective): GovernedActionGrant {
  return {
    actionId: STORYENGINE_PRODUCT_BUILD_ACTION_ID,
    actionClass: 'write_external',
    target: `${directive.repository}#${directive.allowedMutationScope[0] ?? ''}`,
    capability: directive.allowedCapabilities[0] ?? '',
    reversible: true,
    requiresApproval: true,
    approvalReceiptId: directive.founderDecisionHash,
    evidenceRequired: true,
  };
}

function requireStoryEngineActionAuthorization(
  directive: ProductBuildDirective,
  authorization: ProductBuildFederationOptions['actionAuthorization'],
): void {
  const decision = evaluateGovernedActionAuthorization(
    [storyEngineActionGrant(directive)],
    {
      actionId: STORYENGINE_PRODUCT_BUILD_ACTION_ID,
      actionClass: 'write_external',
      target: STORYENGINE_PRODUCT_BUILD_ACTION_TARGET,
      capability: STORYENGINE_PRODUCT_BUILD_CAPABILITY,
      approvalReceiptId: authorization?.approvalReceiptId,
      approvalValid: authorization?.approvalValid === true,
    },
  );

  if (decision.disposition !== 'EXECUTE') {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_ACTION_UNAUTHORIZED',
      `StoryEngine product-build action failed the immediate authority gate: ${decision.reasons.join(', ')}`,
      false,
    );
  }
}

function runtimeIdentity(value: unknown): StoryEngineRuntimeIdentity | null {
  const candidate = record(value);
  if (!candidate) return null;
  const service = text(candidate.service);
  const releaseSha = text(candidate.release_sha).toLowerCase();
  const runtimeMode = text(candidate.runtime_mode);
  const stateBackend = text(candidate.state_backend);
  const persistenceContract = text(candidate.persistence_contract);
  const startedAt = text(candidate.started_at);
  if (service !== 'l99-story-engine' || !FULL_SHA.test(releaseSha) || !startedAt) return null;
  return {
    service: 'l99-story-engine',
    release_sha: releaseSha,
    runtime_mode: runtimeMode,
    state_backend: stateBackend,
    persistence_contract: persistenceContract,
    started_at: startedAt,
  };
}

function receiptFromUnknown(value: unknown): ProductBuildReceipt | null {
  const candidate = record(value);
  if (!candidate) return null;
  return {
    contract: candidate.contract as ProductBuildReceipt['contract'],
    directiveHash: text(candidate.directiveHash).toLowerCase(),
    idempotencyKeyHash: text(candidate.idempotencyKeyHash).toLowerCase(),
    productControlRoomId: text(candidate.productControlRoomId),
    repository: text(candidate.repository),
    status: candidate.status as ProductBuildReceipt['status'],
    changedResources: stringArray(candidate.changedResources),
    proofRefs: stringArray(candidate.proofRefs),
    executionReceiptId: text(candidate.executionReceiptId),
    mergePerformed: candidate.mergePerformed as false,
    deployPerformed: candidate.deployPerformed as false,
    providerMutationPerformed: candidate.providerMutationPerformed as false,
    receiptHash: text(candidate.receiptHash).toLowerCase(),
  };
}

function normalizedBaseUrl(value: string): string {
  const configured = value.trim();
  if (!configured) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_FEDERATION_NOT_CONFIGURED',
      'STORYENGINE_PRODUCT_CONTROL_ROOM_URL is required before StoryEngine federation can execute.',
    );
  }
  let url: URL;
  try {
    url = new URL(configured);
  } catch {
    throw new ProductBuildFederationError('PRODUCT_BUILD_FEDERATION_URL_INVALID', 'StoryEngine federation URL is invalid.');
  }
  const localhost = ['127.0.0.1', 'localhost', '::1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localhost)) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_FEDERATION_URL_INSECURE',
      'StoryEngine federation requires HTTPS except for an explicit loopback test runtime.',
    );
  }
  url.hash = '';
  url.search = '';
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return url.toString().replace(/\/$/, '');
}

async function readBoundedJson(response: { text(): Promise<string> }, label: string): Promise<unknown> {
  const raw = await response.text();
  if (Buffer.byteLength(raw, 'utf8') > MAX_JSON_BYTES) {
    throw new ProductBuildFederationError('PRODUCT_BUILD_RESPONSE_TOO_LARGE', `${label} exceeded the bounded response size.`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ProductBuildFederationError('PRODUCT_BUILD_RESPONSE_INVALID', `${label} did not return valid JSON.`);
  }
}

async function withDeadline<T>(timeoutMs: number, operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ProductBuildFederationError('PRODUCT_BUILD_DEADLINE_EXCEEDED', 'StoryEngine response deadline exceeded.'));
    }, timeoutMs);
  });
  try {
    return await Promise.race([operation(controller.signal), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function defaultFetch(input: string, init?: Parameters<FetchLike>[1]) {
  return fetch(input, init);
}

type StoryEngineReceiptReadback =
  | { status: 'verified'; receipt: ProductBuildReceipt; evidence: ProductBuildReadbackEvidence }
  | { status: 'not_found' }
  | { status: 'ambiguous' }
  | { status: 'idempotency_conflict' };

function receiptExpectationFromDirective(directive: ProductBuildDirective): ProductBuildReceiptExpectation {
  return {
    directiveHash: directive.directiveHash,
    idempotencyKey: directive.idempotencyKey,
    founderDecisionHash: directive.founderDecisionHash,
    proposalId: directive.proposal.proposalId,
    capabilityPlanHash: directive.proposal.capabilityPlanHash ?? '',
    expectedHeadSha: directive.proposal.expectedHeadSha ?? '',
    productControlRoomId: directive.productControlRoomId,
    repository: directive.repository,
    changedResource: directive.allowedMutationScope[0] ?? '',
  };
}

async function readStoryEngineProductBuildReceipt(
  expected: ProductBuildReceiptExpectation,
  input: {
    baseUrl: string;
    apiKey: string;
    fetchImpl: FetchLike;
    timeoutMs: number;
  },
): Promise<StoryEngineReceiptReadback> {
  const idempotencyKeyHash = productBuildIdempotencyKeyHash(expected.idempotencyKey);
  let response: { ok: boolean; status: number; payload: unknown };
  try {
    response = await withDeadline(input.timeoutMs, async (signal) => {
      const result = await input.fetchImpl(
        `${input.baseUrl}/api/control-room/product-build/receipt/${idempotencyKeyHash}/${expected.directiveHash}`,
        { method: 'GET', headers: { Accept: 'application/json', 'X-API-Key': input.apiKey }, signal },
      );
      const payload = await readBoundedJson(result, 'StoryEngine product-build receipt readback');
      return { ok: result.ok, status: result.status, payload };
    });
  } catch {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_READBACK_UNAVAILABLE',
      'StoryEngine receipt readback could not be completed; preserve the task checkpoint and retry readback only.',
      true,
      true,
    );
  }

  const body = record(response.payload);
  if (response.status === 404) return { status: 'not_found' };
  if (response.status === 409) {
    return text(body?.error) === 'product_build_idempotency_conflict'
      ? { status: 'idempotency_conflict' }
      : { status: 'ambiguous' };
  }
  if (!response.ok) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_READBACK_REJECTED',
      `StoryEngine receipt readback returned HTTP ${response.status}.`,
      true,
      false,
    );
  }

  const receipt = receiptFromUnknown(body?.receipt);
  const readback = record(body?.readback);
  const identity = record(readback?.event_identity);
  const idempotencyKeyHash = productBuildIdempotencyKeyHash(expected.idempotencyKey);
  const errors: string[] = [];
  if (!receipt) errors.push('StoryEngine receipt readback omitted the v2 receipt');
  if (readback?.source !== 'storyengine-event-log') errors.push('StoryEngine receipt readback source is invalid');
  if (readback?.read_only !== true) errors.push('StoryEngine receipt readback must be read-only');
  if (readback?.event_log_outcome_verified !== true || readback?.product_goal_outcome_verified !== false) {
    errors.push('StoryEngine receipt readback outcome scope is invalid');
  }
  if (readback?.directive_hash !== expected.directiveHash) errors.push('StoryEngine readback directive hash mismatch');
  if (readback?.idempotency_key_hash !== idempotencyKeyHash) errors.push('StoryEngine readback idempotency-key hash mismatch');
  if (!identity) errors.push('StoryEngine readback event identity is missing');
  if (text(identity?.idempotencyKeyHash).toLowerCase() !== idempotencyKeyHash) errors.push('StoryEngine event idempotency-key identity mismatch');
  if (text(identity?.founderDecisionHash).toLowerCase() !== expected.founderDecisionHash.toLowerCase()) errors.push('StoryEngine event founder-decision identity mismatch');
  if (text(identity?.proposalId) !== expected.proposalId) errors.push('StoryEngine event proposal identity mismatch');
  if (text(identity?.capabilityPlanHash).toLowerCase() !== expected.capabilityPlanHash.toLowerCase()) errors.push('StoryEngine event capability-plan identity mismatch');
  if (text(identity?.expectedHeadSha).toLowerCase() !== expected.expectedHeadSha.toLowerCase()) errors.push('StoryEngine event exact-head identity mismatch');
  if (text(identity?.productControlRoomId) !== expected.productControlRoomId) errors.push('StoryEngine event product Control Room identity mismatch');
  if (text(identity?.repository) !== expected.repository) errors.push('StoryEngine event repository identity mismatch');
  if (text(identity?.changedResource) !== expected.changedResource) errors.push('StoryEngine event changed-resource identity mismatch');

  const eventId = Number(readback?.event_id);
  const eventCreatedAt = Number(readback?.event_created_at);
  if (!Number.isSafeInteger(eventId) || eventId <= 0) errors.push('StoryEngine readback event id is invalid');
  if (!Number.isSafeInteger(eventCreatedAt) || eventCreatedAt <= 0) errors.push('StoryEngine readback event timestamp is invalid');
  if (receipt) {
    errors.push(...validateProductBuildReceiptExpectation(receipt, expected));
    if (receipt.idempotencyKeyHash !== idempotencyKeyHash) errors.push('StoryEngine receipt idempotency-key hash mismatch');
  }

  if (errors.length > 0) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_READBACK_INVALID',
      [...new Set(errors)].join('; '),
      true,
      false,
    );
  }

  return {
    status: 'verified',
    receipt: receipt as ProductBuildReceipt,
    evidence: {
      source: 'storyengine-event-log',
      eventId,
      eventCreatedAt,
      idempotencyKeyHash,
    },
  };
}

export interface ProductBuildReceiptReconciliation {
  receipt: ProductBuildReceipt;
  readback: ProductBuildReadbackEvidence;
  runtimeIdentityBefore: StoryEngineRuntimeIdentity;
  runtimeIdentityAfter: StoryEngineRuntimeIdentity;
}

export type ProductBuildReceiptReconciliationResult =
  | ({ status: 'verified' } & ProductBuildReceiptReconciliation)
  | { status: 'not_found' }
  | { status: 'ambiguous' }
  | { status: 'idempotency_conflict' };

export async function reconcileStoryEngineProductBuildReceipt(
  expected: ProductBuildReceiptExpectation,
  options: ProductBuildFederationOptions = {},
): Promise<ProductBuildReceiptReconciliationResult> {
  const baseUrl = normalizedBaseUrl(options.baseUrl ?? process.env.STORYENGINE_PRODUCT_CONTROL_ROOM_URL ?? '');
  const apiKey = (options.apiKey ?? process.env.STORYENGINE_PRODUCT_CONTROL_ROOM_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new ProductBuildFederationError('PRODUCT_BUILD_FEDERATION_NOT_CONFIGURED', 'STORYENGINE_PRODUCT_CONTROL_ROOM_API_KEY is required before StoryEngine federation can reconcile.');
  }
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const timeoutMs = Math.max(1_000, Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 60_000));
  const runtimeIdentityBefore = await fetchStoryEngineRuntimeIdentity(baseUrl, fetchImpl, timeoutMs);
  if (runtimeIdentityBefore.release_sha.toLowerCase() !== expected.expectedHeadSha.toLowerCase()) {
    throw new ProductBuildFederationError('PRODUCT_BUILD_STALE_RUNTIME', 'StoryEngine runtime head does not match the exact continuation checkpoint.');
  }
  const readback = await readStoryEngineProductBuildReceipt(expected, { baseUrl, apiKey, fetchImpl, timeoutMs });
  if (readback.status !== 'verified') return readback;
  const runtimeIdentityAfter = await fetchStoryEngineRuntimeIdentity(baseUrl, fetchImpl, timeoutMs);
  return {
    status: 'verified',
    receipt: readback.receipt,
    readback: readback.evidence,
    runtimeIdentityBefore,
    runtimeIdentityAfter,
  };
}

async function fetchStoryEngineRuntimeIdentity(
  baseUrl: string,
  fetchImpl: FetchLike,
  timeoutMs: number,
): Promise<StoryEngineRuntimeIdentity> {
  let parsed: StoryEngineRuntimeIdentity | null;
  try {
    parsed = await withDeadline(timeoutMs, async (signal) => {
      const response = await fetchImpl(`${baseUrl}/runtime-identity`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });
      if (!response.ok) {
        throw new ProductBuildFederationError(
          'PRODUCT_BUILD_RUNTIME_UNAVAILABLE',
          `StoryEngine runtime identity returned HTTP ${response.status}.`,
        );
      }
      return runtimeIdentity(await readBoundedJson(response, 'StoryEngine runtime identity'));
    });
  } catch (error) {
    if (error instanceof ProductBuildFederationError && error.code !== 'PRODUCT_BUILD_DEADLINE_EXCEEDED') throw error;
    throw new ProductBuildFederationError('PRODUCT_BUILD_RUNTIME_UNAVAILABLE', 'StoryEngine runtime identity could not be read.');
  }
  if (!parsed) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_RUNTIME_IDENTITY_INVALID',
      'StoryEngine runtime identity is missing exact service/release evidence.',
    );
  }
  return parsed;
}

export function reconcileStoryEngineProductBuild(input: {
  directive: ProductBuildDirective;
  receipt: ProductBuildReceipt;
  runtimeIdentityBefore: StoryEngineRuntimeIdentity;
  runtimeIdentityAfter: StoryEngineRuntimeIdentity;
}): ProductBuildFederationReconciliation {
  const directiveErrors = validateProductBuildDirective(input.directive);
  const errors = [...directiveErrors, ...storyEngineDirectiveBoundaryErrors(input.directive)];
  const expectedHead = input.directive.proposal.expectedHeadSha?.toLowerCase() ?? '';

  if (input.runtimeIdentityBefore.service !== 'l99-story-engine' || input.runtimeIdentityAfter.service !== 'l99-story-engine') {
    errors.push('StoryEngine service identity mismatch');
  }
  if (!FULL_SHA.test(expectedHead)) errors.push('StoryEngine exact target head is invalid');
  if (input.runtimeIdentityBefore.release_sha.toLowerCase() !== expectedHead) errors.push('StoryEngine runtime head did not match the exact directive head before execution');
  if (input.runtimeIdentityAfter.release_sha.toLowerCase() !== expectedHead) errors.push('StoryEngine runtime head did not match the exact directive head after execution');
  if (input.runtimeIdentityAfter.started_at !== input.runtimeIdentityBefore.started_at) errors.push('StoryEngine runtime changed during product-build execution');

  errors.push(...validateProductBuildReceipt(input.receipt, input.directive));
  if (!exactList(input.receipt.changedResources, [STORYENGINE_PRODUCT_BUILD_MUTATION_SCOPE])) {
    errors.push('StoryEngine receipt changed resources outside the bounded event-log actuator');
  }

  if (errors.length > 0) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_RECONCILIATION_FAILED',
      [...new Set(errors)].join('; '),
      true,
    );
  }

  return {
    state: 'execution_reconciled',
    directive: input.directive,
    receipt: input.receipt,
    runtimeIdentityBefore: input.runtimeIdentityBefore,
    runtimeIdentityAfter: input.runtimeIdentityAfter,
    exactHeadVerified: true,
    serviceIdentityVerified: true,
    receiptVerified: true,
    eventLogOutcomeVerified: true,
    productGoalOutcomeVerified: false,
    readback: input.readback,
    outcomeVerified: false,
    mergePerformed: false,
    deployPerformed: false,
    providerMutationPerformed: false,
  };
}

export async function dispatchStoryEngineProductBuildDirective(
  directive: ProductBuildDirective,
  options: ProductBuildFederationOptions = {},
): Promise<ProductBuildFederationReconciliation> {
  const directiveErrors = [
    ...validateProductBuildDirective(directive),
    ...storyEngineDirectiveBoundaryErrors(directive),
  ];
  if (directiveErrors.length > 0) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_DIRECTIVE_INVALID',
      [...new Set(directiveErrors)].join('; '),
    );
  }

  const baseUrl = normalizedBaseUrl(options.baseUrl ?? process.env.STORYENGINE_PRODUCT_CONTROL_ROOM_URL ?? '');
  const apiKey = (options.apiKey ?? process.env.STORYENGINE_PRODUCT_CONTROL_ROOM_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_FEDERATION_NOT_CONFIGURED',
      'STORYENGINE_PRODUCT_CONTROL_ROOM_API_KEY is required before StoryEngine federation can execute.',
    );
  }
  const fetchImpl = options.fetchImpl ?? defaultFetch;
  const timeoutMs = Math.max(1_000, Math.min(options.timeoutMs ?? DEFAULT_TIMEOUT_MS, 60_000));

  const runtimeIdentityBefore = await fetchStoryEngineRuntimeIdentity(baseUrl, fetchImpl, timeoutMs);
  const expectedHead = directive.proposal.expectedHeadSha?.toLowerCase() ?? '';
  if (runtimeIdentityBefore.release_sha.toLowerCase() !== expectedHead) {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_STALE_RUNTIME',
      `StoryEngine runtime head ${runtimeIdentityBefore.release_sha} does not match directive head ${expectedHead}.`,
    );
  }

  // Per-action authority is evaluated at the effect boundary, after exact runtime
  // identity is known and immediately before the external POST. Planning, routing,
  // capability choice, model quality, and earlier validation cannot bypass this gate.
  requireStoryEngineActionAuthorization(directive, options.actionAuthorization);

  let postStatus: number | null = null;
  try {
    const response = await withDeadline(timeoutMs, async (signal) => fetchImpl(`${baseUrl}/api/control-room/product-build/execute`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
      },
      body: JSON.stringify(directive),
      signal,
    }));
    postStatus = response.status;
  } catch {
    // The POST may have committed before the connection failed. Reconcile by
    // the durable idempotency key; never replay the mutation from this catch.
  }

  const readback = await readStoryEngineProductBuildReceipt(receiptExpectationFromDirective(directive), {
    baseUrl,
    apiKey,
    fetchImpl,
    timeoutMs,
  });
  if (readback.status === 'not_found') {
    if (postStatus !== null && postStatus >= 400 && postStatus < 500) {
      throw new ProductBuildFederationError(
        'PRODUCT_BUILD_EXECUTION_REJECTED',
        `StoryEngine rejected product-build execution with HTTP ${postStatus}; no matching event-log receipt was observed.`,
        false,
        true,
      );
    }
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_EXECUTION_UNKNOWN',
      'No matching event-log receipt is visible yet. Preserve the continuation checkpoint and retry readback only; mutation replay is forbidden.',
      true,
      true,
    );
  }
  if (readback.status === 'idempotency_conflict') {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_IDEMPOTENCY_CONFLICT',
      'The stable idempotency key is already bound to a different directive. No second mutation is permitted.',
      true,
      false,
    );
  }
  if (readback.status === 'ambiguous') {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_RECEIPT_AMBIGUOUS',
      'StoryEngine returned ambiguous receipt evidence. Preserve the checkpoint and require manual reconciliation.',
      true,
      false,
    );
  }

  const runtimeIdentityAfter = await fetchStoryEngineRuntimeIdentity(baseUrl, fetchImpl, timeoutMs).catch((error) => {
    throw new ProductBuildFederationError(
      'PRODUCT_BUILD_EXECUTION_UNKNOWN',
      error instanceof ProductBuildFederationError
        ? error.message
        : 'StoryEngine runtime identity could not be read after receipt reconciliation; preserve the checkpoint.',
      true,
      true,
    );
  });

  return reconcileStoryEngineProductBuild({
    directive,
    receipt: readback.receipt,
    readback: readback.evidence,
    runtimeIdentityBefore,
    runtimeIdentityAfter,
  });
}
