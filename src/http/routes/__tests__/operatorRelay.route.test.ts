import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readEffectiveDesiredState } = vi.hoisted(() => ({ readEffectiveDesiredState: vi.fn() }));
vi.mock('../../../switchboard/store.js', () => ({ readEffectiveDesiredState }));
beforeEach(() => readEffectiveDesiredState.mockReset().mockResolvedValue('on'));
import {
  OPERATOR_RELAY_REQUEST_CONTRACT,
  OPERATOR_RELAY_RESPONSE_CONTRACT,
  operatorRelayRequestHash,
  operatorRelayResponseHash,
  relayContextFingerprint,
  type OperatorRelayRequestV1,
} from '../../../lib/operatorRelay.js';
import { createOperatorRelayRouter } from '../operatorRelay.js';

function relay(): OperatorRelayRequestV1 {
  const summary = 'Bounded relay route test.';
  const sourceRef = 'route:test';
  const base: Omit<OperatorRelayRequestV1, 'requestHash'> = {
    contract: OPERATOR_RELAY_REQUEST_CONTRACT,
    relayId: 'relay-route-1',
    fromOperator: 'codex',
    toOperator: 'perplexity',
    capability: 'review',
    goal: 'Prove route returns a response from the requested operator only.',
    context: { summary, sourceRef, sourceFingerprint: relayContextFingerprint(summary, sourceRef) },
    authority: { externalWrite: false, merge: false, deploy: false, publish: false, providerMutation: false },
    sensitivity: 'internal',
    createdAt: new Date(Date.now() - 1_000).toISOString(),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  return { ...base, requestHash: operatorRelayRequestHash(base) };
}

describe('operator relay HTTP route', () => {
  it('returns denial or unavailable without calling a peer when authority is disabled or unreadable', async () => {
    const adapter = vi.fn(async () => { throw new Error('provider must not be called'); });
    const app = express();
    app.use(express.json());
    app.use(createOperatorRelayRouter({ perplexity: adapter }));
    readEffectiveDesiredState.mockResolvedValueOnce('off');
    const off = await request(app).post('/api/operator-relay').send(relay());
    expect(off.status).toBe(423);
    expect(off.body.code).toBe('relay_switch_off');
    expect(off.headers['cache-control']).toBe('no-store');
    readEffectiveDesiredState.mockRejectedValueOnce(new Error('store unavailable'));
    const unavailable = await request(app).post('/api/operator-relay').send(relay());
    expect(unavailable.status).toBe(503);
    expect(unavailable.body.code).toBe('relay_switch_unavailable');
    expect(unavailable.headers['cache-control']).toBe('no-store');
    expect(adapter).not.toHaveBeenCalled();
  });
  it('returns the requested operator response', async () => {
    const app = express();
    app.use(express.json());
    app.use(createOperatorRelayRouter({
      perplexity: async (incoming) => {
        const base = {
          contract: OPERATOR_RELAY_RESPONSE_CONTRACT,
          relayId: incoming.relayId,
          requestHash: incoming.requestHash,
          fromOperator: 'perplexity' as const,
          toOperator: 'codex' as const,
          status: 'completed' as const,
          answer: 'relay ok',
          evidenceRefs: ['provider:test'],
          unresolved: [],
          authorityRequested: 'none' as const,
          completedAt: new Date().toISOString(),
        };
        return { ...base, responseHash: operatorRelayResponseHash(base) };
      },
    }));

    const response = await request(app).post('/api/operator-relay').send(relay());
    expect(response.status).toBe(200);
    expect(response.body.fromOperator).toBe('perplexity');
  });

  it('fails closed when the requested operator is unavailable', async () => {
    const app = express();
    app.use(express.json());
    app.use(createOperatorRelayRouter({}));

    const response = await request(app).post('/api/operator-relay').send(relay());
    expect(response.status).toBe(503);
    expect(response.body.code).toBe('relay_target_unavailable');
  });
  it('returns 403 without dispatching restricted data', async () => {
    let adapterCalls = 0;
    const app = express();
    app.use(express.json());
    app.use(createOperatorRelayRouter({
      perplexity: async () => {
        adapterCalls += 1;
        throw new Error('restricted context escaped');
      },
    }));

    const restricted = relay();
    restricted.sensitivity = 'restricted';
    const { requestHash: _previous, ...identity } = restricted;
    restricted.requestHash = operatorRelayRequestHash(identity);
    const response = await request(app).post('/api/operator-relay').send(restricted);

    expect(response.status).toBe(403);
    expect(response.body.code).toBe('relay_disclosure_denied');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(adapterCalls).toBe(0);
  });

});
