import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';

vi.mock('../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: vi.fn() } },
}));
vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: { from: vi.fn(), rpc: vi.fn() },
}));

import { debugRouter } from '../routes/debug.js';

afterEach(() => vi.unstubAllEnvs());

describe('provider diagnostic authority', () => {
  it.each([
    ['test', 'test'],
    ['test', 'production'],
    ['production', 'test'],
  ])('denies anonymous diagnostics for NODE_ENV=%s ENVIRONMENT=%s', async (nodeEnv, environment) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    vi.stubEnv('ENVIRONMENT', environment);
    const app = express();
    app.use('/_debug', debugRouter);
    const response = await request(app).get('/_debug/provider');
    expect(response.status).toBe(401);
    for (const field of ['provider', 'openaiKeyPresent', 'perplexityKeyPresent', 'deepseekKeyPresent']) {
      expect(response.body).not.toHaveProperty(field);
    }
  });
});
