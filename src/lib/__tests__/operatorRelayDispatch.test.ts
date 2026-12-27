import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readEffectiveDesiredState } = vi.hoisted(() => ({ readEffectiveDesiredState: vi.fn() }));
vi.mock('../../switchboard/store.js', () => ({ readEffectiveDesiredState }));
beforeEach(() => readEffectiveDesiredState.mockReset().mockResolvedValue('on'));
import {
  OPERATOR_RELAY_REQUEST_CONTRACT,
  OPERATOR_RELAY_RESPONSE_CONTRACT,
  operatorRelayRequestHash,
  operatorRelayResponseHash,
  relayContextFingerprint,
  type OperatorRelayRequestV1,
} from '../operatorRelay.js';
import { dispatchOperatorRelay } from '../operatorRelayDispatch.js';

function request(): OperatorRelayRequestV1 {
  const summary = 'Relay a bounded adversarial review to Perplexity.';
  const sourceRef = 'chat:relay-dispatch-test';
  const base: Omit<OperatorRelayRequestV1, 'requestHash'> = {
    contract: OPERATOR_RELAY_REQUEST_CONTRACT,
    relayId: 'relay-dispatch-1',
    fromOperator: 'codex',
    toOperator: 'perplexity',
    capability: 'review',
    goal: 'Return an independent review to the source conversation.',
    context: { summary, sourceRef, sourceFingerprint: relayContextFingerprint(summary, sourceRef) },
    authority: { externalWrite: false, merge: false, deploy: false, publish: false, providerMutation: false },
    sensitivity: 'internal',
    createdAt: '2026-09-16T06:30:00.000Z',
    expiresAt: '2026-09-16T06:40:00.000Z',
  };
  return { ...base, requestHash: operatorRelayRequestHash(base) };
}

describe('dispatchOperatorRelay', () => {
  it('checks fresh authority before each provider call and never dispatches when off or unavailable', async () => {
    const now = Date.parse('2026-09-16T06:31:00.000Z');
    const adapter = vi.fn(async () => { throw new Error('provider reached'); });
    const adapters = { perplexity: adapter };
    readEffectiveDesiredState.mockResolvedValueOnce('off');
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toMatchObject({ code: 'relay_switch_off', externalProviderCall: false });
    readEffectiveDesiredState.mockRejectedValueOnce(new Error('store unreachable'));
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toMatchObject({ code: 'relay_switch_unavailable', externalProviderCall: false });
    readEffectiveDesiredState.mockResolvedValueOnce(undefined);
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toMatchObject({ code: 'relay_switch_unavailable', externalProviderCall: false });
    expect(adapter).not.toHaveBeenCalled();
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toThrow('provider reached');
    expect(adapter).toHaveBeenCalledTimes(1);
    readEffectiveDesiredState.mockResolvedValueOnce('off');
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toMatchObject({ code: 'relay_switch_off' });
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(readEffectiveDesiredState).toHaveBeenCalledTimes(5);
    expect(readEffectiveDesiredState).toHaveBeenLastCalledWith('fcr-privileged-execution-master');
  });
  it('keeps concurrent decisions independent and never caches an allow result', async () => {
    const now = Date.parse('2026-09-16T06:31:00.000Z');
    const adapter = vi.fn(async () => { throw new Error('provider reached'); });
    const adapters = { perplexity: adapter };
    let release!: (state: 'off') => void;
    const delayedDenial = new Promise<'off'>((resolve) => { release = resolve; });
    readEffectiveDesiredState.mockImplementationOnce(() => delayedDenial)
      .mockResolvedValueOnce('on');
    const first = dispatchOperatorRelay(request(), adapters, now);
    const firstCheck = expect(first).rejects.toMatchObject({ code: 'relay_switch_off', externalProviderCall: false });
    const second = dispatchOperatorRelay(request(), adapters, now);
    try {
      await expect(second).rejects.toThrow('provider reached');
      expect(readEffectiveDesiredState).toHaveBeenCalledTimes(2);
      expect(adapter).toHaveBeenCalledTimes(1);
    } finally {
      release('off');
      await firstCheck;
    }
    readEffectiveDesiredState.mockRejectedValueOnce(new Error('authority unavailable'));
    await expect(dispatchOperatorRelay(request(), adapters, now)).rejects.toMatchObject({ code: 'relay_switch_unavailable', externalProviderCall: false });
    expect(readEffectiveDesiredState).toHaveBeenCalledTimes(3);
    expect(adapter).toHaveBeenCalledTimes(1);
  });

  it('dispatches only to the explicitly requested adapter and validates its response', async () => {
    const req = request();
    let perplexityCalls = 0;
    let claudeCalls = 0;
    const result = await dispatchOperatorRelay(req, {
      perplexity: async (incoming) => {
        perplexityCalls += 1;
        const base = {
          contract: OPERATOR_RELAY_RESPONSE_CONTRACT,
          relayId: incoming.relayId,
          requestHash: incoming.requestHash,
          fromOperator: 'perplexity' as const,
          toOperator: 'codex' as const,
          status: 'completed' as const,
          answer: 'Independent review complete.',
          evidenceRefs: ['provider:perplexity:test'],
          unresolved: [],
          authorityRequested: 'none' as const,
          completedAt: '2026-09-16T06:31:00.000Z',
        };
        return { ...base, responseHash: operatorRelayResponseHash(base) };
      },
      'claude-code': async () => {
        claudeCalls += 1;
        throw new Error('wrong adapter');
      },
    }, Date.parse('2026-09-16T06:31:00.000Z'));

    expect(result.fromOperator).toBe('perplexity');
    expect(perplexityCalls).toBe(1);
    expect(claudeCalls).toBe(0);
  });

  it('fails closed instead of silently substituting another operator', async () => {
    await expect(dispatchOperatorRelay(request(), {
      'claude-code': async () => { throw new Error('must not be called'); },
    }, Date.parse('2026-09-16T06:31:00.000Z'))).rejects.toMatchObject({
      code: 'relay_target_unavailable',
    });
  });

  it('rejects an unbound provider response', async () => {
    const req = request();
    await expect(dispatchOperatorRelay(req, {
      perplexity: async (incoming) => {
        const base = {
          contract: OPERATOR_RELAY_RESPONSE_CONTRACT,
          relayId: incoming.relayId,
          requestHash: '0'.repeat(64),
          fromOperator: 'perplexity' as const,
          toOperator: 'codex' as const,
          status: 'completed' as const,
          answer: 'tampered',
          evidenceRefs: [],
          unresolved: [],
          authorityRequested: 'none' as const,
          completedAt: '2026-09-16T06:31:00.000Z',
        };
        return { ...base, responseHash: operatorRelayResponseHash(base) };
      },
    }, Date.parse('2026-09-16T06:31:00.000Z'))).rejects.toMatchObject({
      code: 'relay_response_invalid',
      externalProviderCall: true,
    });
  });
  it('blocks a hash-valid restricted request before a custom provider adapter sees context', async () => {
    const req = request();
    req.sensitivity = 'restricted';
    const { requestHash: _oldHash, ...identity } = req;
    req.requestHash = operatorRelayRequestHash(identity);
    let adapterCalls = 0;

    await expect(dispatchOperatorRelay(req, {
      perplexity: async () => {
        adapterCalls += 1;
        throw new Error('restricted content must never reach this adapter');
      },
    }, Date.parse('2026-09-16T06:31:00.000Z'))).rejects.toMatchObject({
      code: 'relay_disclosure_denied',
    });
    expect(adapterCalls).toBe(0);
  });

});
