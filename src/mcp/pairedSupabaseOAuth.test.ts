import { describe, expect, it, vi } from 'vitest';

const { mockGetUser, mockFrom } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));
vi.mock('../lib/supabaseClient.js', () => ({
  supabase: { from: mockFrom },
}));

import {
  PAIRED_MCP_OAUTH_AUDIENCE,
  PAIRED_MCP_OAUTH_SCOPE,
  usesLegacyStaticMcpToken,
  verifyPairedSupabaseOauthToken,
} from './pairedSupabaseOAuth.js';

const CHIEF = 'chief-ai-machine';
const FCR = 'founder-control-room';
const ISSUER = 'https://oojzfmmywbvficgybaxd.supabase.co/auth/v1';

function jwt(claims: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.test-signature`;
}

function env(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    SUPABASE_URL: 'https://oojzfmmywbvficgybaxd.supabase.co',
    FCR_REMOTE_MCP_READ_PROJECTS: `${CHIEF},${FCR}`,
    FCR_REMOTE_MCP_OAUTH_AUDIENCE: PAIRED_MCP_OAUTH_AUDIENCE,
    FCR_REMOTE_MCP_OAUTH_REQUIRED_SCOPE: PAIRED_MCP_OAUTH_SCOPE,
    FCR_REMOTE_MCP_OAUTH_CLIENT_IDS: 'dcr-client-generated-by-supabase',
    ...overrides,
  };
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: ISSUER,
    aud: PAIRED_MCP_OAUTH_AUDIENCE,
    sub: 'founder-user-1',
    client_id: 'dcr-client-generated-by-supabase',
    scope: `openid ${PAIRED_MCP_OAUTH_SCOPE}`,
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
}

function allowFounder() {
  mockGetUser.mockResolvedValueOnce({
    data: { user: { id: 'founder-user-1', email: 'founder@example.com' } },
    error: null,
  });
  mockFrom.mockReturnValueOnce({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: { email: 'founder@example.com', user_id: 'founder-user-1' },
          error: null,
        }),
      }),
    }),
  });
}

describe('auto-dynamic compatibility token selection', () => {
  const legacyToken = 'legacy-server-held-token';

  it('selects static auth only for an exact bearer match', () => {
    expect(usesLegacyStaticMcpToken(`Bearer ${legacyToken}`, legacyToken)).toBe(true);
  });

  it.each([
    [undefined, legacyToken],
    ['Bearer wrong-token', legacyToken],
    ['Bearer legacy-server-held-token.extra', legacyToken],
    ['Basic legacy-server-held-token', legacyToken],
    [`Bearer ${legacyToken}`, undefined],
  ])('routes every non-exact credential to OAuth instead of static fallback', (header, configured) => {
    expect(usesLegacyStaticMcpToken(header, configured)).toBe(false);
  });
});

describe('paired Supabase OAuth verifier', () => {
  it('accepts only an explicitly allowlisted client after current-user and founder checks', async () => {
    allowFounder();

    const fixture = claims();
    await expect(verifyPairedSupabaseOauthToken(jwt(fixture), env())).resolves.toEqual({
      userId: 'founder-user-1',
      email: 'founder@example.com',
      clientId: 'dcr-client-generated-by-supabase',
      projectIds: [CHIEF, FCR],
      authMode: 'oauth',
      delegatedActor: {
        kind: 'delegated-oauth', issuer: ISSUER, subject: 'founder-user-1',
        audience: PAIRED_MCP_OAUTH_AUDIENCE, clientId: 'dcr-client-generated-by-supabase',
        expiresAt: fixture.exp * 1000, interactiveFounder: false,
        ownerEnrollmentVerified: false, executionAuthorized: false,
      },
    });
  });

  it('keeps two delegated clients distinct even with the same founder subject and ignores asserted authority', async () => {
    const config = env({ FCR_REMOTE_MCP_OAUTH_CLIENT_IDS: 'client-a,client-b' });
    const extra = { role: 'founder', interactiveFounder: true, ownerEnrollmentVerified: true, executionAuthorized: true };
    allowFounder(); allowFounder();
    const a = await verifyPairedSupabaseOauthToken(jwt(claims({ ...extra, client_id: 'client-a' })), config);
    const b = await verifyPairedSupabaseOauthToken(jwt(claims({ ...extra, client_id: 'client-b' })), config);
    expect(a.delegatedActor.subject).toBe(b.delegatedActor.subject);
    expect(a.delegatedActor.clientId).not.toBe(b.delegatedActor.clientId);
    for (const identity of [a,b]) {
      expect(identity.delegatedActor).toMatchObject({
        interactiveFounder: false, ownerEnrollmentVerified: false, executionAuthorized: false,
      });
      expect(Object.isFrozen(identity.delegatedActor)).toBe(true);
      expect(Object.keys(identity.delegatedActor).sort()).toEqual([
        'audience','clientId','executionAuthorized','expiresAt','interactiveFounder',
        'issuer','kind','ownerEnrollmentVerified','subject',
      ]);
    }
  });

  it('rejects expiry during the awaited provider checks', async () => {
    vi.useFakeTimers();
    try {
      const exp = Math.floor(Date.now() / 1000) + 2;
      allowFounder();
      mockGetUser.mockReset();
      mockGetUser.mockImplementationOnce(async () => {
        vi.advanceTimersByTime(3000);
        return { data: {user: {id: 'founder-user-1',email: 'founder@example.com'}}, error: null };
      });
      await expect(verifyPairedSupabaseOauthToken(jwt(claims({exp})),env()))
        .rejects.toThrow('expired');
    } finally { vi.useRealTimers(); }
  });

  it.each([{ exp: 1.5e18 }, {exp: Math.floor(Date.now()/1000) + 3600.5}, {client_id: ' dcr-client-generated-by-supabase'}])
  ('rejects noncanonical expiry or client evidence before verifier calls', async override => {
    mockGetUser.mockClear(); mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims(override)), env())).rejects.toThrow();
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects padded subject despite the same provider-confirmed user ID', async () => {
    mockGetUser.mockReset(); mockFrom.mockReset();
    mockGetUser.mockResolvedValueOnce({
      data: { user: {id: 'founder-user-1',email: 'founder@example.com'} }, error: null,
    });
    await expect(verifyPairedSupabaseOauthToken(jwt(claims({sub:' founder-user-1'})),env()))
      .rejects.toThrow('invalid or revoked');
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('lets an optional mcp_projects claim narrow but never widen server scope', async () => {
    allowFounder();

    await expect(verifyPairedSupabaseOauthToken(jwt(claims({
      mcp_projects: [CHIEF, 'not-a-real-project'],
    })), env())).resolves.toMatchObject({ projectIds: [CHIEF] });
  });

  it.each([
    ['null', null],
    ['string', CHIEF],
    ['empty array', []],
    ['invalid project slug', ['wrong project!']],
    ['mixed non-string members', [CHIEF, 42]],
  ])('rejects present malformed mcp_projects: %s instead of expanding server scope', async (_name, invalidClaim) => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims({
      mcp_projects: invalidClaim,
    })), env())).rejects.toThrow('OAuth project restriction is malformed');
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects a well-formed project restriction outside the server grant', async () => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims({
      mcp_projects: ['not-in-server'],
    })), env())).rejects.toThrow('OAuth project grant does not overlap server scope');
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects non-allowlisted clients even if the provider issued their tokens', async () => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims()), env({
      FCR_REMOTE_MCP_OAUTH_CLIENT_IDS: 'other-client',
    }))).rejects.toThrow('OAuth client is not allowed');
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('fails closed when no OAuth client identity has been approved by the server', async () => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims()), env({
      FCR_REMOTE_MCP_OAUTH_CLIENT_IDS: '',
      FCR_REMOTE_MCP_OAUTH_ENFORCE_CLIENT_ALLOWLIST: 'false',
    }))).rejects.toThrow('OAuth client is not allowed');
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each([
    ['issuer', { iss: 'https://attacker.example/auth/v1' }, 'issuer'],
    ['audience', { aud: 'wrong-audience' }, 'audience'],
    ['client identity', { client_id: '' }, 'client identity'],
    ['expiry', { exp: Math.floor(Date.now() / 1000) - 1 }, 'expired'],
    ['scope', { scope: 'profile' }, 'scope'],
  ])('fails closed on invalid %s before founder data access', async (_label, override, message) => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(verifyPairedSupabaseOauthToken(jwt(claims(override)), env())).rejects.toThrow(message);
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it.each([
    ['unbound', null],
    ['different user', 'a-different-auth-user-id'],
  ])('rejects a founder email row with %s immutable user binding', async (_label, binding) => {
    mockGetUser.mockReset();
    mockFrom.mockReset();
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'founder-user-1', email: 'founder@example.com' } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: { email: 'founder@example.com', user_id: binding },
            error: null,
          }),
        }),
      }),
    });

    await expect(verifyPairedSupabaseOauthToken(jwt(claims()), env()))
      .rejects.toThrow('OAuth identity is not on the founder allowlist');
  });

  it('rejects a valid-looking token when Supabase reports the user revoked', async () => {
    // Prior founder-binding rejection tests legitimately queried the allowlist;
    // start this test with no inherited call history or queued mock results.
    mockGetUser.mockReset();
    mockFrom.mockReset();
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('revoked') });
    await expect(verifyPairedSupabaseOauthToken(jwt(claims()), env())).rejects.toThrow('invalid or revoked');
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
