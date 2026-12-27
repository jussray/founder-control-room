import { describe, expect, it, vi } from 'vitest';
import {
  createFounderControlDecision,
  type FounderControlProposalBinding,
} from '../founderControlDecision.js';
import {
  createProductBuildDirective,
  productBuildIdempotencyKeyHash,
  productBuildReceiptHash,
  type ProductBuildDirective,
  type ProductBuildReceipt,
} from '../productBuildDirective.js';
import {
  ProductBuildFederationError,
  dispatchStoryEngineProductBuildDirective,
} from '../productBuildFederation.js';

const HEAD = 'b'.repeat(40);
const STARTED_AT = '2026-09-04T16:00:00.000Z';

function directive(requiredProof = ['node-test', 'playwright']) {
  const proposal: FounderControlProposalBinding = {
    proposalId: 'chief-storyengine-build-001',
    proposalHash: 'a'.repeat(64),
    projectSlug: 'l99',
    actionType: 'build-product-control-room-loop',
    expectedHeadSha: HEAD,
    capabilityPlanHash: 'c'.repeat(64),
  };
  const founderDecision = createFounderControlDecision({ proposal, surface: 'fcr', decision: 'approved' });
  return createProductBuildDirective({
    directiveId: 'chief-capability-plan:' + proposal.capabilityPlanHash,
    idempotencyKey: 'chief-capability-plan:' + proposal.capabilityPlanHash,
    founderDecision,
    proposal,
    productControlRoomId: 'storyengine-control-room',
    repository: 'jussray/StoryEngine',
    objective: 'Prove one bounded FCR to StoryEngine Control Room execution and receipt loop.',
    allowedCapabilities: ['founder-control-room-federation'],
    allowedMutationScope: ['control-room:event-log'],
    requiredProof,
    stopConditions: ['one-successful-receipt', 'any-authority-drift'],
    rollback: 'Delete the single product-build audit event and revert the focused product-control-room adapter commit.',
  });
}

function actionAuthorization(buildDirective: ProductBuildDirective) {
  return {
    approvalReceiptId: buildDirective.founderDecisionHash,
    approvalValid: true,
  };
}

function receiptFor(buildDirective: ProductBuildDirective): ProductBuildReceipt {
  const withoutHash: Omit<ProductBuildReceipt, 'receiptHash'> = {
    contract: 'juss-v10/product-build-receipt@v2',
    directiveHash: buildDirective.directiveHash,
    idempotencyKeyHash: productBuildIdempotencyKeyHash(buildDirective.idempotencyKey),
    productControlRoomId: 'storyengine-control-room',
    repository: 'jussray/StoryEngine',
    status: 'completed',
    changedResources: ['control-room:event-log'],
    proofRefs: ['storyengine:event-log:42'],
    executionReceiptId: '42',
    mergePerformed: false,
    deployPerformed: false,
    providerMutationPerformed: false,
  };
  return { ...withoutHash, receiptHash: productBuildReceiptHash(withoutHash) };
}

function readbackFor(buildDirective: ProductBuildDirective, receipt = receiptFor(buildDirective), founderDecisionHash = buildDirective.founderDecisionHash) {
  const idempotencyKeyHash = productBuildIdempotencyKeyHash(buildDirective.idempotencyKey);
  return response({
    receipt,
    readback: {
      source: 'storyengine-event-log',
      read_only: true,
      event_log_outcome_verified: true,
      product_goal_outcome_verified: false,
      directive_hash: buildDirective.directiveHash,
      idempotency_key_hash: idempotencyKeyHash,
      event_id: 42,
      event_created_at: Date.parse(STARTED_AT),
      event_identity: {
        idempotencyKeyHash,
        founderDecisionHash,
        proposalId: buildDirective.proposal.proposalId,
        capabilityPlanHash: buildDirective.proposal.capabilityPlanHash,
        expectedHeadSha: buildDirective.proposal.expectedHeadSha,
        productControlRoomId: buildDirective.productControlRoomId,
        repository: buildDirective.repository,
        changedResource: buildDirective.allowedMutationScope[0],
      },
    },
  });
}

function response(value: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(value),
  };
}

describe('StoryEngine product-build federation', () => {
  it('performs one exact-head request and reconciles the returned receipt without upgrading execution evidence to outcome proof', async () => {
    const buildDirective = directive();
    const calls: Array<{ url: string; init?: { method?: string; body?: string } }> = [];
    const results = [
      response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      }),
      response({ accepted: true }),
      readbackFor(buildDirective),
      response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      }),
    ];
    const fetchImpl = async (url: string, init?: { method?: string; body?: string }) => {
      calls.push({ url, init });
      const next = results.shift();
      if (!next) throw new Error('unexpected fetch');
      return next;
    };

    const reconciled = await dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    });

    expect(reconciled.state).toBe('execution_reconciled');
    expect(reconciled.exactHeadVerified).toBe(true);
    expect(reconciled.receiptVerified).toBe(true);
    expect(reconciled.eventLogOutcomeVerified).toBe(true);
    expect(reconciled.productGoalOutcomeVerified).toBe(false);
    expect(reconciled.outcomeVerified).toBe(false);
    expect(reconciled.readback).toMatchObject({ source: 'storyengine-event-log', eventId: 42, idempotencyKeyHash: productBuildIdempotencyKeyHash(buildDirective.idempotencyKey) });
    expect(reconciled.receipt.changedResources).toEqual(['control-room:event-log']);
    expect(reconciled.mergePerformed).toBe(false);
    expect(reconciled.deployPerformed).toBe(false);
    expect(reconciled.providerMutationPerformed).toBe(false);
    expect(calls.map((call) => call.init?.method)).toEqual(['GET', 'POST', 'GET', 'GET']);
    expect(calls[2]?.url).toBe(`http://127.0.0.1:3901/api/control-room/product-build/receipt/${productBuildIdempotencyKeyHash(buildDirective.idempotencyKey)}/${buildDirective.directiveHash}`);
    expect(calls[1]?.url).toBe('http://127.0.0.1:3901/api/control-room/product-build/execute');
    expect(calls[1]?.init?.body).toBe(JSON.stringify(buildDirective));
  });

  it('rejects StoryEngine proof-contract drift before any network call', async () => {
    let called = false;
    const buildDirective = directive(['playwright']);
    const fetchImpl = async () => {
      called = true;
      throw new Error('network should not be reached');
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_DIRECTIVE_INVALID',
      mayHaveExecuted: false,
      message: expect.stringContaining('StoryEngine product build requires node-test and playwright proof'),
    } satisfies Partial<ProductBuildFederationError>);
    expect(called).toBe(false);
  });

  it('blocks before the actuator when StoryEngine runtime identity is stale', async () => {
    const calls: string[] = [];
    const buildDirective = directive();
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return response({
        service: 'l99-story-engine',
        release_sha: 'e'.repeat(40),
        runtime_mode: 'test',
        state_backend: 'sqlite',
        persistence_contract: 'repo-local',
        started_at: STARTED_AT,
      });
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_STALE_RUNTIME',
      mayHaveExecuted: false,
    } satisfies Pick<ProductBuildFederationError, 'code' | 'mayHaveExecuted'>);
    expect(calls).toHaveLength(1);
  });

  it('requires exact founder approval again immediately before the external write', async () => {
    const buildDirective = directive();
    const calls: string[] = [];
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      });
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: {
        approvalReceiptId: 'stale-founder-decision',
        approvalValid: false,
      },
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_ACTION_UNAUTHORIZED',
      mayHaveExecuted: false,
      message: expect.stringContaining('approval_receipt_drift'),
    } satisfies Partial<ProductBuildFederationError>);
    expect(calls).toHaveLength(1);
  });

  it('fails closed when the effect boundary receives no approval context', async () => {
    const buildDirective = directive();
    const calls: string[] = [];
    const fetchImpl = async (url: string) => {
      calls.push(url);
      return response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      });
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_ACTION_UNAUTHORIZED',
      mayHaveExecuted: false,
      message: expect.stringContaining('approval_invalid'),
    } satisfies Partial<ProductBuildFederationError>);
    expect(calls).toHaveLength(1);
  });

  it('marks an ambiguous network failure as unknown and forbids blind retry semantics', async () => {
    const buildDirective = directive();
    let call = 0;
    const fetchImpl = async () => {
      call += 1;
      if (call === 1) {
        return response({
          service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
          persistence_contract: 'repo-local', started_at: STARTED_AT,
        });
      }
      if (call === 2) throw new Error('connection dropped after request');
      return response({ error: 'product_build_receipt_not_found' }, 404);
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_EXECUTION_UNKNOWN',
      mayHaveExecuted: true,
      readbackRetryAllowed: true,
      mutationRetryAllowed: false,
    } satisfies Partial<ProductBuildFederationError>);
  });

  it('treats a server error after dispatch as ambiguous execution', async () => {
    const buildDirective = directive();
    let call = 0;
    const fetchImpl = async () => {
      call += 1;
      if (call === 1) {
        return response({
          service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
          persistence_contract: 'repo-local', started_at: STARTED_AT,
        });
      }
      if (call === 2) return response({ error: 'internal failure after actuator boundary' }, 500);
      return response({ error: 'product_build_receipt_not_found' }, 404);
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_EXECUTION_UNKNOWN',
      mayHaveExecuted: true,
      readbackRetryAllowed: true,
      mutationRetryAllowed: false,
    } satisfies Partial<ProductBuildFederationError>);
  });

  it.each([
    { name: 'malformed JSON', read: async () => '{' },
    { name: 'oversized response', read: async () => 'x'.repeat(64 * 1024 + 1) },
    { name: 'body stream failure', read: async () => { throw new Error('synthetic stream failure'); } },
  ])('marks $name after dispatch as ambiguous execution', async ({ read }) => {
    const buildDirective = directive();
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) return response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      });
      if (calls === 2) return response({ accepted: true });
      return { ok: true, status: 200, text: read };
    };
    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_READBACK_UNAVAILABLE',
      mayHaveExecuted: true,
      readbackRetryAllowed: true,
    });
    expect(calls).toBe(4);
  });

  it('marks an unreadable post-dispatch runtime identity as ambiguous execution', async () => {
    const buildDirective = directive();
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) return response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      });
      if (calls === 2) return response({ accepted: true });
      if (calls === 3) return readbackFor(buildDirective);
      return { ok: true, status: 200, text: async () => { throw new Error('synthetic read failure'); } };
    };
    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_EXECUTION_UNKNOWN',
      mayHaveExecuted: true,
    });
    expect(calls).toBe(3);
  });

  it.each([1, 3, 4])('bounds a stalled response body on request %i', async (stalledRequest) => {
    vi.useFakeTimers();
    try {
      const buildDirective = directive();
      const signals: Array<AbortSignal | undefined> = [];
      let calls = 0;
      const fetchImpl = async (_url: string, init?: { signal?: AbortSignal }) => {
        calls += 1;
        signals.push(init?.signal);
        if (calls === stalledRequest) {
          return { ok: true, status: 200, text: () => new Promise<string>(() => {}) };
        }
        if (calls === 2) return response({ accepted: true });
        if (calls === 3) return readbackFor(buildDirective);
        return response({
          service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
          persistence_contract: 'repo-local', started_at: STARTED_AT,
        });
      };
      const result = dispatchStoryEngineProductBuildDirective(buildDirective, {
        baseUrl: 'http://127.0.0.1:3901', apiKey: 'scoped-fcr-key',
        actionAuthorization: actionAuthorization(buildDirective), fetchImpl, timeoutMs: 1000,
      });
      const assertion = expect(result).rejects.toMatchObject({
        code: stalledRequest === 1 ? 'PRODUCT_BUILD_RUNTIME_UNAVAILABLE' : stalledRequest === 3 ? 'PRODUCT_BUILD_READBACK_UNAVAILABLE' : 'PRODUCT_BUILD_EXECUTION_UNKNOWN',
        mayHaveExecuted: stalledRequest !== 1,
      });
      await vi.advanceTimersByTimeAsync(1001);
      await assertion;
      expect(calls).toBe(stalledRequest);
      expect(signals[stalledRequest - 1]?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats an idempotency conflict as a terminal no-replay result', async () => {
    const buildDirective = directive();
    let call = 0;
    const fetchImpl = async () => {
      call += 1;
      if (call === 1) return response({
        service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
        persistence_contract: 'repo-local', started_at: STARTED_AT,
      });
      if (call === 2) return response({ accepted: true });
      return response({ error: 'product_build_idempotency_conflict' }, 409);
    };
    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_IDEMPOTENCY_CONFLICT',
      mayHaveExecuted: true,
      mutationRetryAllowed: false,
      readbackRetryAllowed: false,
    });
    expect(call).toBe(3);
  });

  it('keeps explicit client rejection distinct from ambiguous execution', async () => {
    const buildDirective = directive();
    let call = 0;
    const fetchImpl = async () => {
      call += 1;
      if (call === 1) {
        return response({
          service: 'l99-story-engine', release_sha: HEAD, runtime_mode: 'test', state_backend: 'sqlite',
          persistence_contract: 'repo-local', started_at: STARTED_AT,
        });
      }
      return response({ error: 'directive rejected before actuator' }, 409);
    };

    await expect(dispatchStoryEngineProductBuildDirective(buildDirective, {
      baseUrl: 'http://127.0.0.1:3901',
      apiKey: 'scoped-fcr-key',
      actionAuthorization: actionAuthorization(buildDirective),
      fetchImpl,
    })).rejects.toMatchObject({
      code: 'PRODUCT_BUILD_EXECUTION_REJECTED',
      mayHaveExecuted: false,
      message: expect.stringContaining('HTTP 409'),
    } satisfies Partial<ProductBuildFederationError>);
  });
});
