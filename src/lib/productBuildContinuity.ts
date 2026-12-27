import { createHash } from 'node:crypto';
import {
  createOperatorContinuityReceiptV2,
  createOperatorExecutionContinuation,
  type OperatorExecutionContinuation,
} from './operatorContinuity.js';
import {
  productBuildIdempotencyKeyHash,
  type ProductBuildDirective,
  type ProductBuildReceipt,
  type ProductBuildReceiptExpectation,
} from './productBuildDirective.js';
import type { ProductBuildReadbackEvidence, StoryEngineRuntimeIdentity } from './productBuildFederation.js';

export interface ChiefTrustTransitionEvidence {
  transitionFingerprint: string;
  continuityCookie: string;
}

const PROJECT_SLUG = 'l99';
const REPOSITORY_FULL_NAME = 'jussray/StoryEngine';
const TASK_STEP_IDS = ['audit', 'plan', 'implementation', 'integrations', 'tests', 'delivery', 'verification'] as const;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function refValue(contextRefs: string[], prefix: string): string {
  const ref = contextRefs.find((value) => value.startsWith(prefix));
  return ref ? ref.slice(prefix.length) : '';
}

function evidenceRefsFor(directive: ProductBuildDirective, trustTransition: ChiefTrustTransitionEvidence): string[] {
  const keyHash = productBuildIdempotencyKeyHash(directive.idempotencyKey);
  return [
    `fcr:proposal:${directive.proposal.proposalHash}`,
    `fcr:proposal-id:${directive.proposal.proposalId}`,
    `fcr:chief-plan:${directive.proposal.capabilityPlanHash}`,
    `fcr:founder-decision:${directive.founderDecisionHash}`,
    `fcr:trust-transition:${trustTransition.transitionFingerprint}`,
    `fcr:trust-cookie:${trustTransition.continuityCookie}`,
    `fcr:storyengine:directive:${directive.directiveHash}`,
    `fcr:storyengine:idempotency:${keyHash}`,
  ];
}

function createObservation(input: {
  directive: ProductBuildDirective;
  trustTransition: ChiefTrustTransitionEvidence;
  proofFingerprint: string;
  providerFingerprint: string | null;
  predecessorFingerprint: string | null;
  additionalEvidenceRefs?: string[];
}) {
  const now = new Date();
  const evidenceRefs = [
    ...evidenceRefsFor(input.directive, input.trustTransition),
    ...(input.additionalEvidenceRefs ?? []),
  ];
  return createOperatorContinuityReceiptV2({
    source: 'chief',
    projectSlug: PROJECT_SLUG,
    repositoryFullName: REPOSITORY_FULL_NAME,
    targetBranch: 'main',
    targetSha: input.directive.proposal.expectedHeadSha ?? '',
    prNumber: null,
    baseSha: null,
    headSha: null,
    scopeFingerprint: input.directive.directiveHash,
    proofFingerprint: input.proofFingerprint,
    reviewFingerprint: input.trustTransition.transitionFingerprint,
    providerFingerprint: input.providerFingerprint,
    runtimeFingerprint: null,
    authorityFingerprint: input.directive.founderDecisionHash,
    evidenceRefs,
    observedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 15 * 60 * 1000).toISOString(),
    predecessorFingerprint: input.predecessorFingerprint,
  });
}

export function productBuildTaskId(idempotencyKeyHash: string): string {
  if (!/^[a-f0-9]{64}$/.test(idempotencyKeyHash)) throw new Error('product-build idempotency key hash is invalid');
  return `storyengine-product-build:${idempotencyKeyHash.slice(0, 32)}`;
}

export function createProductBuildActiveContinuation(input: {
  directive: ProductBuildDirective;
  trustTransition: ChiefTrustTransitionEvidence;
}): OperatorExecutionContinuation {
  const { directive, trustTransition } = input;
  const idempotencyKeyHash = productBuildIdempotencyKeyHash(directive.idempotencyKey);
  const taskId = productBuildTaskId(idempotencyKeyHash);
  const evidenceRefs = evidenceRefsFor(directive, trustTransition);
  const observation = createObservation({
    directive,
    trustTransition,
    proofFingerprint: directive.directiveHash,
    providerFingerprint: null,
    predecessorFingerprint: null,
  });

  return createOperatorExecutionContinuation({
    taskId,
    intentRef: `fcr:product-build:${idempotencyKeyHash}`,
    contextRefs: evidenceRefs,
    sourceMode: 'work',
    sourceOperator: 'chief',
    destinationOperator: 'storyengine',
    taskState: 'ACTIVE',
    completedSteps: [
      { stepId: 'audit', evidenceRefs: [`fcr:proposal:${directive.proposal.proposalHash}`] },
      { stepId: 'plan', evidenceRefs: [`fcr:chief-plan:${directive.proposal.capabilityPlanHash}`, `fcr:trust-transition:${trustTransition.transitionFingerprint}`] },
    ],
    remainingStepIds: ['implementation', 'integrations', 'tests', 'delivery', 'verification'],
    nextActionRef: `fcr:product-build:reconcile:${taskId}`,
    pendingDecisionRefs: [],
    resultRef: null,
    verificationRefs: [],
    verifiedByOperator: null,
    resultSubmittedByOperator: null,
    closedAt: null,
    observation,
  });
}

export function createProductBuildResultContinuation(input: {
  prior: OperatorExecutionContinuation;
  directive: ProductBuildDirective;
  trustTransition: ChiefTrustTransitionEvidence;
  receipt: ProductBuildReceipt;
  readback: ProductBuildReadbackEvidence;
  runtimeIdentityAfter: StoryEngineRuntimeIdentity;
}): OperatorExecutionContinuation {
  const { prior, directive, trustTransition, receipt, readback, runtimeIdentityAfter } = input;
  const taskId = prior.taskId;
  const receiptRef = `fcr:storyengine:receipt:${receipt.receiptHash}`;
  const readbackRef = `fcr:storyengine:readback:${readback.eventId}`;
  const observation = createObservation({
    directive,
    trustTransition,
    proofFingerprint: receipt.receiptHash,
    providerFingerprint: sha256(JSON.stringify(runtimeIdentityAfter)),
    predecessorFingerprint: prior.observation.fingerprint,
    additionalEvidenceRefs: [receiptRef, readbackRef],
  });

  return createOperatorExecutionContinuation({
    taskId,
    intentRef: prior.intentRef,
    contextRefs: [...prior.contextRefs, receiptRef, readbackRef],
    sourceMode: 'work',
    sourceOperator: 'storyengine',
    destinationOperator: 'chatgpt',
    taskState: 'RESULT_SUBMITTED',
    completedSteps: [
      { stepId: 'audit', evidenceRefs: [`fcr:proposal:${directive.proposal.proposalHash}`] },
      { stepId: 'plan', evidenceRefs: [`fcr:chief-plan:${directive.proposal.capabilityPlanHash}`, `fcr:trust-transition:${trustTransition.transitionFingerprint}`] },
      { stepId: 'implementation', evidenceRefs: [receiptRef] },
      { stepId: 'integrations', evidenceRefs: [readbackRef] },
      { stepId: 'delivery', evidenceRefs: [receiptRef, readbackRef] },
    ],
    remainingStepIds: ['tests', 'verification'],
    nextActionRef: `fcr:task-checkpoint:verify:${taskId}`,
    pendingDecisionRefs: [],
    resultRef: receiptRef,
    verificationRefs: [],
    verifiedByOperator: null,
    resultSubmittedByOperator: 'storyengine',
    closedAt: null,
    observation,
  });
}

export function productBuildReceiptExpectationFromContinuation(
  continuation: OperatorExecutionContinuation,
): ProductBuildReceiptExpectation {
  const refs = continuation.contextRefs;
  const directiveHash = refValue(refs, 'fcr:storyengine:directive:');
  const idempotencyKeyHash = refValue(refs, 'fcr:storyengine:idempotency:');
  const proposalHash = refValue(refs, 'fcr:proposal:');
  const proposalId = refValue(refs, 'fcr:proposal-id:');
  const capabilityPlanHash = refValue(refs, 'fcr:chief-plan:');
  const founderDecisionHash = refValue(refs, 'fcr:founder-decision:');
  const idempotencyKey = `chief-capability-plan:${capabilityPlanHash}`;
  if (!/^[a-f0-9]{64}$/.test(directiveHash)
    || !/^[a-f0-9]{64}$/.test(idempotencyKeyHash)
    || !/^[a-f0-9]{64}$/.test(proposalHash)
    || !proposalId
    || !/^[a-f0-9]{64}$/.test(capabilityPlanHash)
    || !/^[a-f0-9]{64}$/.test(founderDecisionHash)
    || productBuildIdempotencyKeyHash(idempotencyKey) !== idempotencyKeyHash
    || continuation.observation.repositoryFullName !== REPOSITORY_FULL_NAME
    || continuation.observation.targetBranch !== 'main'
    || !/^[a-f0-9]{40}$/.test(continuation.observation.targetSha)) {
    throw new Error('Persisted product-build continuation identity is incomplete or inconsistent');
  }
  return {
    directiveHash,
    idempotencyKey,
    founderDecisionHash,
    proposalId,
    capabilityPlanHash,
    expectedHeadSha: continuation.observation.targetSha,
    productControlRoomId: 'storyengine-control-room',
    repository: REPOSITORY_FULL_NAME,
    changedResource: 'control-room:event-log',
  };
}
