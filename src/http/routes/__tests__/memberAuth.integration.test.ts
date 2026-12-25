import { beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { createHash } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import request from 'supertest';

const state = vi.hoisted(() => ({
  founders: new Set<string>(),
  founderBindings: new Map<string, string>(),
  rotateFounder: vi.fn(),
  sessions: new Map<string, Record<string, unknown>>(),
  magic: vi.fn(), verify: vi.fn(), setSession: vi.fn(),
  failInsert: false, failRevoke: false, failAllowlist: false,
}));
vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { signInWithOtp: state.magic } },
  createSupabaseAuthClient: () => ({ auth: {
    verifyOtp: state.verify, setSession: state.setSession,
  } }),
}));
vi.mock('../../../auth/founderSession.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../auth/founderSession.js')>()),
  rotateFounderSession: state.rotateFounder,
}));
vi.mock('../../../lib/supabaseClient.js', () => ({
  supabase: { from: (table: string) => {
    if (table === 'founder_users') return {
      select: () => {
        let email = ''; let userId: string | undefined;
        const query = {
          eq: (column: string, value: string) => {
            if (column === 'email') email = value;
            if (column === 'user_id') userId = value;
            return query;
          },
          maybeSingle: async () => ({
            data: state.founders.has(email) &&
              (userId === undefined || state.founderBindings.get(email) === userId)
              ? { email, user_id: state.founderBindings.get(email) } : null,
            error: state.failAllowlist ? { message: 'unavailable' } : null,
          }),
        };
        return query;
      },
    };
    if (table !== 'fcr_member_browser_sessions') throw Error('unexpected table ' + table);
    return {
      insert: async (row: Record<string, unknown>) => {
        if (state.failInsert) return { error: { message: 'db unavailable' } };
        state.sessions.set(String(row.session_id_hash), { ...row });
        return { error: null };
      },
      select: () => {
        let hash = ''; let expires = '';
        const query = {
          eq: (_column: string, value: string) => { hash = value; return query; },
          is: () => query,
          gt: (_column: string, value: string) => { expires = value; return query; },
          maybeSingle: async () => {
            const row = state.sessions.get(hash);
            return { data: row && !row.revoked_at && String(row.expires_at) > expires ? row : null, error: null };
          },
        };
        return query;
      },
      update: (values: Record<string, unknown>) => {
        let hash = '';
        const query = {
          eq: (_column: string, value: string) => { hash = value; return query; },
          is: async () => {
            if (state.failRevoke) return { error: { message: 'db unavailable' } };
            const row = state.sessions.get(hash);
            if (row) state.sessions.set(hash, { ...row, ...values });
            return { error: null };
          },
        };
        return query;
      },
    };
  } },
}));

import { memberAuthRouter } from '../memberAuth.js';
import { requireFounder } from '../../middleware/requireFounder.js';

const ID_A = '22222222-2222-4222-8222-222222222222';
const ID_B = '33333333-3333-4333-8333-333333333333';
const EMAIL_A = 'member-a@example.com';
const EMAIL_B = 'member-b@example.com';
const getIdentity = (email: string, id: string) => ({ id, email });
const session = (email: string, id: string) => ({
  data: { user: getIdentity(email, id), session: { access_token: 'access-token', refresh_token: 'refresh-token' } },
  error: null,
});
function app() {
  const api = express();
  // Test-only: independent simulated clients retain the production limiter budget.
  api.set('trust proxy', 'loopback');
  api.use(express.json());
  api.use('/auth/member', memberAuthRouter);
  // Exercise the founder authorization boundary behind a real, bounded limiter.
  const founderProbeThrottle = rateLimit({
    windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false,
  });
  api.get('/founder-only', founderProbeThrottle, requireFounder, (_req, res) => res.json({ private: true }));
  return api;
}
function memberCookie(response: { headers: Record<string, string | string[] | undefined> }) {
  const header = response.headers['set-cookie'];
  const cookieList = Array.isArray(header) ? header : [String(header ?? '')];
  const cookie = cookieList.find((item) => item.startsWith('__Host-fcr_member_session='));
  expect(cookie).toBeDefined();
  expect(cookie).toContain('Secure');
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  expect(cookie).not.toContain('access-token');
  expect(cookie).not.toContain('refresh-token');
  return String(cookie).split(';')[0];
}
beforeEach(() => {
  state.founders.clear(); state.founderBindings.clear(); state.sessions.clear();
  state.rotateFounder.mockReset().mockResolvedValue(undefined);
  state.failInsert = false; state.failRevoke = false; state.failAllowlist = false;
  state.magic.mockReset().mockResolvedValue({ error: null });
  state.verify.mockReset().mockResolvedValue({ data: {}, error: null });
  state.setSession.mockReset().mockResolvedValue({ data: {}, error: null });
  vi.stubEnv('NODE_ENV', 'test');
});
describe('ChatGPT member entry candidate', () => {
  const origin = 'https://foundercontrolroom.org';
  const provider = 'https://fixture.supabase.co';
  it('is disabled by default and does not mint a pending cookie', async () => {
    vi.stubEnv('FCR_MEMBER_CHATGPT_AUTH_ENABLED', 'false');
    try {
      const server = app();
      const status = await request(server).get('/auth/member/chatgpt/status');
      expect(status.status).toBe(200);
      expect(status.body.data.available).toBe(false);
      const start = await request(server).post('/auth/member/chatgpt/start').set('Origin', origin).send({ consent: true });
      expect(start.status).toBe(503);
      expect(start.headers['set-cookie']).toBeUndefined();
    } finally { vi.unstubAllEnvs(); }
  });
  it('fails closed on malformed broker readiness responses', async () => {
    vi.stubEnv('FCR_MEMBER_CHATGPT_AUTH_ENABLED', 'true');
    vi.stubEnv('SUPABASE_URL', provider);
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture_only');
    const mock = vi.fn();
    vi.stubGlobal('fetch', mock);
    try {
      const server = app();
      for (const payload of [null, [], { external: null }, { external: [] }, { external: { 'custom:chatgpt': 'true' } }]) {
        mock.mockResolvedValueOnce(Response.json(payload));
        const status = await request(server).get('/auth/member/chatgpt/status');
        expect(status.status).toBe(200);
        expect(status.body.data.available).toBe(false);
      }
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
  it('rejects cross-origin start and completion', async () => {
    const server = app();
    for (const action of ['start', 'finish']) {
      const result = await request(server).post('/auth/member/chatgpt/' + action).set('Origin', 'https://other.example').send({ consent: true, code: 'fixture-code' });
      expect(result.status).toBe(403);
    }
  });
  it('binds completion to a pending browser transaction and never grants founder access', async () => {
    vi.stubEnv('FCR_MEMBER_CHATGPT_AUTH_ENABLED', 'true');
    vi.stubEnv('SUPABASE_URL', provider);
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture_only');
    let email = EMAIL_A;
    const mocked = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/settings') return Response.json({ external: { 'custom:chatgpt': true } });
      if (url.pathname === '/auth/v1/token') return Response.json({ access_token: 'fixture-access' });
      if (url.pathname === '/auth/v1/user') return Response.json({ id: ID_A, email, email_confirmed_at: '2026-01-01T00:00:00Z', identities: [{ provider: 'custom:chatgpt' }] });
      throw Error('unexpected broker request');
    });
    vi.stubGlobal('fetch', mocked);
    try {
      const server = app();
      const start = async () => {
        const response = await request(server).post('/auth/member/chatgpt/start').set('Origin', origin).send({ consent: true });
        expect(response.status).toBe(200);
        const destination = new URL(response.body.data.url);
        expect(destination.origin).toBe(provider);
        expect(destination.searchParams.get('provider')).toBe('custom:chatgpt');
        expect(destination.searchParams.get('code_challenge_method')).toBe('s256');
        return (response.headers['set-cookie'] as unknown as string[]).find(value => value.startsWith('__Host-fcr_member_oauth='))!.split(';')[0];
      };
      const missing = await request(server).post('/auth/member/chatgpt/finish').set('Origin', origin).send({ code: 'fixture-code' });
      expect(missing.status).toBe(401);
      state.founders.add(EMAIL_A);
      const founder = await request(server).post('/auth/member/chatgpt/finish').set('Origin', origin).set('Cookie', await start()).send({ code: 'fixture-code' });
      expect(founder.status).toBe(403);
      expect(state.rotateFounder).not.toHaveBeenCalled();
      expect(state.sessions.size).toBe(0);
      state.founders.clear();
      email = EMAIL_B;
      const member = await request(server).post('/auth/member/chatgpt/finish').set('Origin', origin).set('Cookie', await start()).send({ code: 'fixture-code' });
      expect(member.status).toBe(201);
      const cookie = memberCookie(member);
      expect((await request(server).get('/founder-only').set('Cookie', cookie)).status).toBe(401);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
  it('keeps the founder path separate even when the broker reports a matching email and local user ID', async () => {
    vi.stubEnv('FCR_MEMBER_CHATGPT_AUTH_ENABLED', 'true');
    vi.stubEnv('SUPABASE_URL', provider);
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture_only');
    const verified = { id: ID_A, email: EMAIL_A, email_confirmed_at: '2026-01-01T00:00:00Z', identities: [{ provider: 'custom:chatgpt' }] };
    state.founders.add(EMAIL_A);
    state.founderBindings.set(EMAIL_A, ID_A);
    state.setSession.mockResolvedValue({ data: { user: verified, session: { user: verified, access_token: 'fixture-access', refresh_token: 'fixture-refresh' } }, error: null });
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/settings') return Response.json({ external: { 'custom:chatgpt': true } });
      if (url.pathname === '/auth/v1/token') return Response.json({ access_token: 'fixture-access', refresh_token: 'fixture-refresh' });
      if (url.pathname === '/auth/v1/user') return Response.json(verified);
      throw Error('unexpected broker request');
    }));
    try {
      const server = app();
      const start = await request(server).post('/auth/member/chatgpt/start').set('X-Forwarded-For', '192.0.2.44').set('Origin', origin).send({ consent: true });
      expect(start.status).toBe(200);
      const pending = (start.headers['set-cookie'] as unknown as string[]).find(value => value.startsWith('__Host-fcr_member_oauth='))!.split(';')[0];
      const done = await request(server).post('/auth/member/chatgpt/finish').set('X-Forwarded-For', '192.0.2.44').set('Origin', origin).set('Cookie', pending).send({ code: 'fixture-code' });
      expect(done.status).toBe(403);
      expect(state.setSession).not.toHaveBeenCalled();
      expect(state.rotateFounder).not.toHaveBeenCalled();
      expect(String(done.headers['set-cookie'] ?? '')).not.toContain('fcr_founder');
      expect(state.sessions.size).toBe(0);
      expect(JSON.stringify(done.body)).not.toContain('fixture-access');
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });

});

describe('Member provider parity', () => {
  const origin = 'https://foundercontrolroom.org';
  it('keeps Google and Apple independent, and rejects a callback on the wrong provider', async () => {
    vi.stubEnv('FCR_MEMBER_CHATGPT_AUTH_ENABLED', 'false');
    vi.stubEnv('FCR_MEMBER_GOOGLE_AUTH_ENABLED', 'true');
    vi.stubEnv('FCR_MEMBER_APPLE_AUTH_ENABLED', 'false');
    vi.stubEnv('SUPABASE_URL', 'https://fixture.supabase.co');
    vi.stubEnv('SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_fixture_only');
    const broker = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname === '/auth/v1/settings') return Response.json({ external: { google: true, apple: true } });
      throw Error('wrong-provider callback must not exchange a token');
    });
    vi.stubGlobal('fetch', broker);
    try {
      const server = app();
      expect((await request(server).get('/auth/member/google/status')).body.data.available).toBe(true);
      expect((await request(server).get('/auth/member/apple/status')).body.data.available).toBe(false);
      const start = await request(server).post('/auth/member/google/start').set('Origin', origin).send({ consent: true });
      expect(start.status).toBe(200);
      expect(new URL(start.body.data.url).searchParams.get('provider')).toBe('google');
      const pending = (start.headers['set-cookie'] as unknown as string[]).find(value => value.startsWith('__Host-fcr_member_oauth='))!.split(';')[0];
      const wrong = await request(server).post('/auth/member/apple/finish').set('Origin', origin).set('Cookie', pending).send({ code: 'fixture-code' });
      expect(wrong.status).toBe(401);
      expect(state.sessions.size).toBe(0);
      expect(broker.mock.calls.every(([input]) => new URL(String(input)).pathname === '/auth/v1/settings')).toBe(true);
    } finally { vi.unstubAllGlobals(); vi.unstubAllEnvs(); }
  });
});

describe('isolated member access', () => {
  it('bounds repeated requests to the test-only founder guard before authorization', async () => {
    const probe = app();
    for (let i = 0; i < 30; i++) {
      expect((await request(probe).get('/founder-only')).status).toBe(401);
    }
    expect((await request(probe).get('/founder-only')).status).toBe(429);
  });
  it('rejects long pathological email inputs without triggering OTP delivery', async () => {
    const result = await request(app()).post('/auth/member/magic-link')
      .send({ email: '!@!.' + '!.'.repeat(1000) });
    expect(result.status).toBe(400);
    expect(state.magic).not.toHaveBeenCalled();
  });
  it('provides a generic email response without giving founder accounts a member OTP', async () => {
    state.founders.add('founder@example.com');
    const founder = await request(app()).post('/auth/member/magic-link').send({ email: 'founder@example.com' });
    expect(founder.status).toBe(202);
    expect(state.magic).not.toHaveBeenCalled();
    const member = await request(app()).post('/auth/member/magic-link').send({ email: 'Member-A@Example.com' });
    expect(member.status).toBe(202);
    expect(member.body).toEqual(founder.body);
    expect(state.magic).toHaveBeenCalledWith({
      email: EMAIL_A, options: expect.objectContaining({ shouldCreateUser: true }),
    });
  });
  it('rejects unverified and founder credentials without issuing a member cookie', async () => {
    const invalid = await request(app()).post('/auth/member/session').send({ access_token: 'invalid', refresh_token: 'invalid' });
    expect(invalid.status).toBe(401);
    expect(invalid.headers['set-cookie']).toBeUndefined();
    state.founders.add('founder@example.com');
    state.setSession.mockResolvedValue(session('founder@example.com', ID_A));
    const founder = await request(app()).post('/auth/member/session').send({ access_token: 'token', refresh_token: 'token' });
    expect(founder.status).toBe(403);
    expect(founder.headers['set-cookie']).toBeUndefined();
  });
  it('creates a revocable opaque member cookie and returns only empty member state', async () => {
    state.setSession.mockResolvedValue(session(EMAIL_A, ID_A));
    const signedIn = await request(app()).post('/auth/member/session').send({ access_token: 'token', refresh_token: 'refresh' });
    expect(signedIn.status).toBe(201);
    const cookie = memberCookie(signedIn);
    expect(state.sessions.size).toBe(1);
    expect([...state.sessions.values()][0]).not.toHaveProperty('access_token');
    expect([...state.sessions.values()][0]).not.toHaveProperty('refresh_token');
    const mine = await request(app()).get('/auth/member/me').set('Cookie', cookie);
    expect(mine.status).toBe(200);
    expect(mine.body.data).toEqual({
      member: { userId: ID_A, email: EMAIL_A }, assistantSubject: createHash('sha256').update('fcr-member-assistant-subject-v1:'+ID_A).digest('hex'), workspace: { projects: [], agents: [], activity: [] },
    });
    expect(JSON.stringify(mine.body)).not.toContain('founder');
    const privateResponse = await request(app()).get('/founder-only').set('Cookie', cookie);
    expect(privateResponse.status).toBe(401);
    const stranger = await request(app()).get('/auth/member/me');
    expect(stranger.status).toBe(401);
  });
  it('keeps separate account identities isolated and denies reclassified founders', async () => {
    state.setSession.mockResolvedValueOnce(session(EMAIL_A, ID_A)).mockResolvedValueOnce(session(EMAIL_B, ID_B));
    const first = await request(app()).post('/auth/member/session').send({ access_token: 'a', refresh_token: 'a' });
    const second = await request(app()).post('/auth/member/session').send({ access_token: 'b', refresh_token: 'b' });
    const cookieA = memberCookie(first), cookieB = memberCookie(second);
    expect(cookieA).not.toBe(cookieB);
    const readA = await request(app()).get('/auth/member/me').set('Cookie', cookieA);
    const readB = await request(app()).get('/auth/member/me').set('Cookie', cookieB);
    expect(readA.body.data.member.email).toBe(EMAIL_A);
    expect(readB.body.data.member.email).toBe(EMAIL_B);
    expect(readA.body.data.assistantSubject).toMatch(/^[a-f0-9]{64}$/);
    expect(readB.body.data.assistantSubject).toMatch(/^[a-f0-9]{64}$/);
    expect(readA.body.data.assistantSubject).not.toBe(readB.body.data.assistantSubject);
    expect(readA.body.data.assistantSubject).not.toContain(ID_A);
    expect(readB.body.data.assistantSubject).not.toContain(ID_B);
    state.founders.add(EMAIL_B);
    const denyB = await request(app()).get('/auth/member/me').set('Cookie', cookieB);
    expect(denyB.status).toBe(403);
  });
  it('never claims logout after failed revocation; revokes on success', async () => {
    state.setSession.mockResolvedValue(session(EMAIL_A, ID_A));
    const signedIn = await request(app()).post('/auth/member/session').send({ access_token: 'token', refresh_token: 'refresh' });
    const cookie = memberCookie(signedIn);
    state.failRevoke = true;
    const failed = await request(app()).post('/auth/member/logout').set('Cookie', cookie).send({});
    expect(failed.status).toBe(503);
    expect(failed.headers['set-cookie']).toBeUndefined();
    expect((await request(app()).get('/auth/member/me').set('Cookie', cookie)).status).toBe(200);
    state.failRevoke = false;
    const success = await request(app()).post('/auth/member/logout').set('Cookie', cookie).send({});
    expect(success.status).toBe(204);
    expect(String(success.headers['set-cookie'])).toContain('Max-Age=0');
    expect((await request(app()).get('/auth/member/me').set('Cookie', cookie)).status).toBe(401);
  });
  it('email code login never enrolls, is generic, and verifies before cookie', async () => {
    state.founders.add('founder@example.com');
    const founder = await request(app()).post('/auth/member/request-code').send({ email: 'founder@example.com' });
    expect(founder.status).toBe(202);
    expect(state.magic).not.toHaveBeenCalled();
    const member = await request(app()).post('/auth/member/request-code').send({ email: EMAIL_A });
    expect(member.status).toBe(202);
    expect(member.body).toEqual(founder.body);
    expect(state.magic).toHaveBeenCalledWith({
      email: EMAIL_A, options: expect.objectContaining({ shouldCreateUser: false }),
    });
    state.verify.mockResolvedValue({ data: {}, error: new Error('invalid') });
    const wrong = await request(app()).post('/auth/member/verify-code').send({ email: EMAIL_A, code: '000000' });
    expect(wrong.status).toBe(401);
    expect(wrong.headers['set-cookie']).toBeUndefined();
    state.verify.mockResolvedValue(session(EMAIL_A, ID_A));
    const good = await request(app()).post('/auth/member/verify-code').send({ email: EMAIL_A, code: '123456' });
    expect(good.status).toBe(201);
    expect(state.verify).toHaveBeenCalledWith({ email: EMAIL_A, token: '123456', type: 'email' });
    memberCookie(good);
  });
  it('verifies one-time token-hash callbacks before issuing a cookie', async () => {
    state.verify.mockResolvedValue(session(EMAIL_A, ID_A));
    const result = await request(app()).get('/auth/member/callback?token_hash=safe&type=magiclink').redirects(0);
    expect(result.status).toBe(303);
    expect(result.headers.location).toBe('/member/');
    memberCookie(result);
    const callback = await request(app()).get('/auth/member/callback');
    expect(callback.status).toBe(200);
    expect(callback.text).toContain('/auth/member/callback.js');
    expect(callback.text).not.toContain('access_token');
  });
  it('fails closed if membership storage or founder authorization is unavailable', async () => {
    state.setSession.mockResolvedValue(session(EMAIL_A, ID_A));
    state.failInsert = true;
    const failStore = await request(app()).post('/auth/member/session').send({ access_token: 'token', refresh_token: 'refresh' });
    expect(failStore.status).toBe(503);
    expect(String(failStore.headers['set-cookie'])).not.toContain('__Host-fcr_member_session=');
    state.failInsert = false;
    const valid = await request(app()).post('/auth/member/session').send({ access_token: 'token', refresh_token: 'refresh' });
    state.failAllowlist = true;
    const read = await request(app()).get('/auth/member/me').set('Cookie', memberCookie(valid));
    expect(read.status).toBe(503);
    expect(read.body.data).toBeUndefined();
  });
});

describe('member session route rate limiting', () => {
  // Runs last: the router-level limiter is shared across this file.
  it('bounds repeated /me and /logout session lookups before any database work', async () => {
    const probe = app();
    // Earlier tests in this file share the same per-minute budget, so count until the limit trips.
    let sent = 0;
    let status = 0;
    while (sent < 61) {
      status = (await request(probe).get('/auth/member/me')).status;
      sent += 1;
      if (status === 429) break;
      expect(status).toBe(401);
    }
    expect(status).toBe(429);
    expect(sent).toBeLessThanOrEqual(61);
    expect((await request(probe).post('/auth/member/logout').send({})).status).toBe(429);
  });
});
