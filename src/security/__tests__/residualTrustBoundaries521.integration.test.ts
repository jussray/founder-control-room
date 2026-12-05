import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/supabaseAuthClient.js', () => ({
  createSupabaseAuthClient: vi.fn(() => ({ auth: { refreshSession: vi.fn() } })),
  supabaseAuth: { auth: { getUser: vi.fn() } },
}));

vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: { from: vi.fn() },
}));

describe('portable console trust boundary', () => {
  it('keeps Portable Console founder-gated and rate-limited even when mounted by itself', async () => {
    const { portableConsoleRouter } = await import('../../http/routes/portableConsole.js');
    const app = express();
    app.use(express.json());
    app.use('/v1', portableConsoleRouter);

    const response = await request(app).get('/v1/repo/status');

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ error: 'Founder session required' });
    expect(response.headers['ratelimit'] ?? response.headers['ratelimit-limit']).toBeDefined();
  });
});
