import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { readEffectiveDesiredState } = vi.hoisted(() => ({
  readEffectiveDesiredState: vi.fn(),
}));

vi.mock('../../../switchboard/store.js', () => ({
  readEffectiveDesiredState,
  SwitchboardError: class SwitchboardError extends Error {
    constructor(_code: string, message: string) { super(message); }
  },
}));

import { requirePortfolioSwitchOn } from '../requirePortfolioSwitchOn.js';
import { SwitchboardError } from '../../../switchboard/store.js';

function buildApp() {
  const app = express();
  app.post(
    '/execute',
    requirePortfolioSwitchOn('fcr-privileged-execution-master'),
    (_req, res) => res.status(204).end(),
  );
  return app;
}

beforeEach(() => vi.clearAllMocks());

describe('requirePortfolioSwitchOn', () => {
  it('allows the governed action only when desired state is ON', async () => {
    readEffectiveDesiredState.mockResolvedValue('on');
    const response = await request(buildApp()).post('/execute');
    expect(response.status).toBe(204);
  });

  it('blocks the governed action when the founder turned the switch OFF', async () => {
    readEffectiveDesiredState.mockResolvedValue('off');
    const response = await request(buildApp()).post('/execute');
    expect(response.status).toBe(423);
    expect(response.body).toMatchObject({
      error: 'founder_switch_off',
      switchId: 'fcr-privileged-execution-master',
      desiredState: 'off',
    });
  });

  it('fails closed when switch authority cannot be read', async () => {
    readEffectiveDesiredState.mockRejectedValue(new Error('database unavailable'));
    const response = await request(buildApp()).post('/execute');
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('switchboard_state_unavailable');
  });
  it.each([undefined, null, '', 'malformed-provider-detail', { secret: 'synthetic-opaque-marker' }])(
    'fails closed without echoing malformed authority: case %#',
    async (value) => {
      readEffectiveDesiredState.mockResolvedValue(value);
      const response = await request(buildApp()).post('/execute');
      expect(response.status).toBe(503);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({
        error: 'switchboard_state_unavailable',
        switchId: 'fcr-privileged-execution-master',
        detail: 'Founder switch state could not be verified.',
      });
    },
  );

  it('does not disclose upstream error messages or cache decisions across requests', async () => {
    const app = buildApp();
    readEffectiveDesiredState.mockRejectedValueOnce(new SwitchboardError('read_failed', 'synthetic-private-provider-detail'));
    const unavailableResponse = await request(app).post('/execute');
    expect(unavailableResponse.status).toBe(503);
    expect(unavailableResponse.headers['cache-control']).toBe('no-store');
    expect(unavailableResponse.body.detail).toBe('Founder switch state could not be verified.');
    readEffectiveDesiredState.mockResolvedValueOnce('off');
    const offResponse = await request(app).post('/execute');
    expect(offResponse.status).toBe(423);
    expect(offResponse.headers['cache-control']).toBe('no-store');
    readEffectiveDesiredState.mockResolvedValueOnce('on');
    expect((await request(app).post('/execute')).status).toBe(204);
    expect(readEffectiveDesiredState).toHaveBeenCalledTimes(3);
  });

});
