import express from 'express';
import { rateLimit } from 'express-rate-limit';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

const { mockGetUser, mockFrom } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  mockFrom: vi.fn(),
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));
vi.mock('../../../lib/supabaseClient.js', () => ({
  supabase: { from: mockFrom },
}));
vi.mock('../../../mcp/hub.js', () => ({
  McpHub: class {},
}));
vi.mock('../../../mcp/vaultHub.js', () => ({
  hubForMcpProject: vi.fn(),
}));

import {
  createRemoteMcpProtectedResourceMetadataHandler,
  createRemoteReadMcpHandler,
  verifyRemoteMcpOauthToken,
  type RemoteReadMcpDependencies,
} from '../remoteReadMcp.js';

import { externalMcpRateLimitOptions } from '../../middleware/mcpRateLimit.js';

const ENDPOINT = '/mcp';
const TOKEN = 'test-fcr-read-token';
const CHIEF = 'chief-ai-machine';
const FCR = 'founder-control-room';
const RESOURCE = 'https://api.foundercontrolroom.org/mcp';

function rpc(method: string, params?: unknown, id: string | number = 1) {
  return { jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) };
}

function modernRpc(method: string, params: Record<string, unknown> = {}, id: string | number = 1) {
  return rpc(method, {
    ...params,
    _meta: {
      'io.modelcontextprotocol/protocolVersion': '2026-07-28',
      'io.modelcontextprotocol/clientCapabilities': {},
      'io.modelcontextprotocol/clientInfo': { name: 'test-client', version: '1.0.0' },
    },
  }, id);
}

function receipt(toolName = 'fcr_list_projects', projectSlug = FCR) {
  return {
    contract: 'founder-control-room/external-mcp-receipt@v1' as const,
    id: 'evidence-1',
    projectSlug,
    toolName: toolName as never,
    requestHash: 'a'.repeat(64),
    resultHash: 'b'.repeat(64),
    createdAt: '2026-08-25T00:00:00.000Z',
    privacy: {
      cookiesUsed: false as const,
      fingerprintsUsed: false as const,
      rawArgumentsStored: false as const,
      rawResultStored: false as const,
    },
  };
}

function jwt(claims: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode(claims)}.test-signature`;
}

function oauthEnv(): NodeJS.ProcessEnv {
  return {
    SUPABASE_URL: 'https://oojzfmmywbvficgybaxd.supabase.co',
    FCR_REMOTE_MCP_OAUTH_AUDIENCE: RESOURCE,
    FCR_REMOTE_MCP_OAUTH_CLIENT_IDS: 'chatgpt-client,claude-client',
    FCR_REMOTE_MCP_OAUTH_REQUIRED_SCOPE: 'mcp:read',
  };
}

function validClaims(overrides: Record<string, unknown> = {}) {
  return {
    iss: 'https://oojzfmmywbvficgybaxd.supabase.co/auth/v1',
    aud: RESOURCE,
    sub: 'founder-user-1',
    client_id: 'chatgpt-client',
    scope: 'openid mcp:read',
    mcp_projects: [CHIEF, FCR],
    exp: Math.floor(Date.now() / 1000) + 3600,
    ...overrides,
  };
}

function dependencies(overrides: RemoteReadMcpDependencies = {}): RemoteReadMcpDependencies {
  return {
    authMode: 'static',
    env: {
      NODE_ENV: 'test',
      SUPABASE_URL: 'https://oojzfmmywbvficgybaxd.supabase.co',
      FCR_REMOTE_MCP_RESOURCE: RESOURCE,
      FCR_REMOTE_MCP_READ_TOKEN: TOKEN,
      FCR_REMOTE_MCP_READ_PROJECTS: `${CHIEF},${FCR}`,
    },
    listProjects: vi.fn(async () => [{ slug: CHIEF }, { slug: FCR }]),
    listCapabilities: vi.fn(async () => ({ project: CHIEF, capabilities: [] })),
    getCurrentTruth: vi.fn(async (projectId) => ({ projectId, exactTarget: null })),
    previewCapabilityPlan: vi.fn(async () => ({ data: { executionAuthorized: false } })),
    previewSkillRoute: vi.fn((input) => ({
      contract: 'juss/fcr-skill-router@v1',
      status: 'ready_for_runtime_discovery',
      executionAllowed: false,
      input,
    })),
    relayOperator: vi.fn(async (input) => ({
      request: { fromOperator: input.fromOperator, toOperator: input.toOperator },
      response: {
        fromOperator: input.toOperator,
        toOperator: input.fromOperator,
        answer: 'peer relay complete',
        evidenceRefs: [`provider:${input.toOperator}:test`],
      },
    })),
    invokeReadTool: vi.fn(async (input) => ({
      ...input,
      policy: { decision: 'allow', risk: 'read' },
      evidenceId: 'proofmode-evidence-1',
      result: { ok: true },
    })),
    recordEvidence: vi.fn(async (input) => receipt(input.toolName, input.projectSlug)),
    ...overrides,
  };
}

function buildApp(overrides: RemoteReadMcpDependencies = {}) {
  const app = express();
  app.use(express.json({ limit: '100kb' }));
  // Use the production policy with an isolated store for each Supertest app.
  app.post(ENDPOINT, rateLimit(externalMcpRateLimitOptions), createRemoteReadMcpHandler(dependencies(overrides)));
  return app;
}

function legacyPost(app: express.Express, body: unknown, token = TOKEN) {
  return request(app)
    .post(ENDPOINT)
    .set('Authorization', `Bearer ${token}`)
    .set('Accept', 'application/json, text/event-stream')
    .set('MCP-Protocol-Version', '2025-11-25')
    .send(body as object);
}

function modernPost(
  app: express.Express,
  body: Record<string, unknown>,
  options: { methodHeader?: string; nameHeader?: string; token?: string } = {},
) {
  const operation = options.methodHeader ?? String(body.method);
  let call = request(app)
    .post(ENDPOINT)
    .set('Authorization', `Bearer ${options.token ?? TOKEN}`)
    .set('Accept', 'application/json, text/event-stream')
    .set('MCP-Protocol-Version', '2026-07-28')
    .set('Mcp-Method', operation);
  if (options.nameHeader) call = call.set('Mcp-Name', options.nameHeader);
  return call.send(body);
}

describe('remote MCP request rate policy', () => {
  it('reports the same production limit on the fixture route', async () => {
    const response = await legacyPost(buildApp(), rpc('tools/list'));
    expect(response.status).toBe(200);
    expect(response.headers['ratelimit-limit']).toBe(String(externalMcpRateLimitOptions.limit));
  });
});

describe('Supabase OAuth token verifier', () => {
  it('accepts only a current user and founder allowlist row after claim checks', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'founder-user-1', email: 'founder@example.com', email_confirmed_at: '2026-11-15T00:00:00Z' } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => {
        const query = {
          eq: () => query,
          maybeSingle: async () => ({ data: { email: 'founder@example.com', user_id: 'founder-user-1' }, error: null }),
        };
        return query;
      },
    });

    await expect(verifyRemoteMcpOauthToken(jwt(validClaims()), oauthEnv())).resolves.toEqual({
      userId: 'founder-user-1',
      email: 'founder@example.com',
      clientId: 'chatgpt-client',
      projectIds: [CHIEF, FCR],
      authMode: 'oauth',
    });
  });

  it('denies the same founder email bound to a different user ID', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'founder-user-1', email: 'founder@example.com', email_confirmed_at: '2026-11-15T00:00:00Z' } },
      error: null,
    });
    mockFrom.mockReturnValueOnce({
      select: () => {
        const query = {
          eq: () => query,
          maybeSingle: async () => ({ data: { user_id: 'different-founder-id' }, error: null }),
        };
        return query;
      },
    });
    await expect(verifyRemoteMcpOauthToken(jwt(validClaims()), oauthEnv()))
      .rejects.toThrow('not on the founder allowlist');
  });

  it.each([
    ['issuer', { iss: 'https://attacker.example/auth/v1' }, 'issuer'],
    ['audience', { aud: 'https://attacker.example/mcp' }, 'audience'],
    ['client', { client_id: 'unknown-client' }, 'client'],
    ['expiry', { exp: Math.floor(Date.now() / 1000) - 1 }, 'expired'],
    ['scope', { scope: 'openid' }, 'scope'],
    ['project grant', { mcp_projects: [] }, 'project grant'],
  ])('rejects a token with the wrong %s before Supabase data access', async (_label, overrides, message) => {
    mockGetUser.mockClear();
    mockFrom.mockClear();
    await expect(
      verifyRemoteMcpOauthToken(jwt(validClaims(overrides)), oauthEnv()),
    ).rejects.toThrow(message);
    expect(mockGetUser).not.toHaveBeenCalled();
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('rejects a revoked token even when its decoded claims look valid', async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('revoked') });
    await expect(
      verifyRemoteMcpOauthToken(jwt(validClaims()), oauthEnv()),
    ).rejects.toThrow('invalid or revoked');
    expect(mockFrom).not.toHaveBeenCalled();
  });
});

describe('Truth Compass project-scoped static bridge', () => {
  it('exposes only the dedicated four-tool read-only catalog and rejects writers', async () => {
    const app = buildApp({
      env: {
        NODE_ENV: 'test',
        FCR_REMOTE_MCP_RESOURCE: RESOURCE,
        FCR_REMOTE_MCP_READ_TOKEN: 'truth-compass-dedicated-token',
        FCR_REMOTE_MCP_READ_PROJECTS: 'truth-compass',
      },
    });
    const listed = await modernPost(app, modernRpc('tools/list'), { token: 'truth-compass-dedicated-token' });
    expect(listed.status).toBe(200);
    expect(listed.body.result).toMatchObject({ resultType: 'complete', cacheScope: 'private' });
    const tools = listed.body.result.tools as Array<{ name: string }>;
    expect(tools.map(tool => tool.name).sort()).toEqual([
      'fcr_audit_change_genealogy',
      'fcr_get_current_truth',
      'fcr_get_task_checkpoint',
      'fcr_list_task_checkpoints',
    ]);

    const wrongProjectToken = await modernPost(app, modernRpc('tools/list'), { token: 'solcontinuity-dedicated-token' });
    expect(wrongProjectToken.status).toBe(401);
    expect(wrongProjectToken.body.result).toBeUndefined();

    const writer = await modernPost(app, modernRpc('tools/call', {
      name: 'fcr_save_task_checkpoint',
      arguments: { projectId: 'truth-compass', destinationOperator: 'chatgpt', continuationInput: {} },
    }), { token: 'truth-compass-dedicated-token', nameHeader: 'fcr_save_task_checkpoint' });
    expect(writer.status).toBe(400);
    expect(writer.body.error.message).toContain('Unknown tool');
  });
});

describe('SolContinuity project-scoped static bridge', () => {
  it('exposes only current-truth read for continuity comparisons', async () => {
    const app = buildApp({
      env: {
        NODE_ENV: 'test',
        FCR_REMOTE_MCP_RESOURCE: RESOURCE,
        FCR_REMOTE_MCP_READ_TOKEN: 'solcontinuity-dedicated-token',
        FCR_REMOTE_MCP_READ_PROJECTS: 'solcontinuity',
      },
    });
    const listed = await modernPost(app, modernRpc('tools/list'), { token: 'solcontinuity-dedicated-token' });
    expect(listed.status).toBe(200);
    expect(listed.body.result).toMatchObject({ resultType: 'complete', cacheScope: 'private' });
    const tools = listed.body.result.tools as Array<{ name: string }>;
    expect(tools.map(tool => tool.name)).toEqual(['fcr_get_current_truth']);
    const wrongProjectToken = await modernPost(app, modernRpc('tools/list'), { token: 'truth-compass-dedicated-token' });
    expect(wrongProjectToken.status).toBe(401);
    expect(wrongProjectToken.body.result).toBeUndefined();

    const writer = await modernPost(app, modernRpc('tools/call', {
      name: 'fcr_save_task_checkpoint',
      arguments: { projectId: 'solcontinuity', destinationOperator: 'chatgpt', continuationInput: {} },
    }), { token: 'solcontinuity-dedicated-token', nameHeader: 'fcr_save_task_checkpoint' });
    expect(writer.status).toBe(400);
    expect(writer.body.error.message).toContain('Unknown tool');
  });
});

describe('Founder Control Room paired remote MCP', () => {
  it('returns a protected-resource challenge when bearer auth is missing', async () => {
    const response = await request(buildApp()).post(ENDPOINT).send(rpc('tools/list'));
    expect(response.status).toBe(401);
    expect(response.headers['www-authenticate']).toContain(
      'resource_metadata="https://api.foundercontrolroom.org/.well-known/oauth-protected-resource/mcp"',
    );
    expect(response.body.error.message).toBe('Unauthorized');
  });

  it('fails closed when the static compatibility token is not configured', async () => {
    const response = await legacyPost(buildApp({
      env: {
        FCR_REMOTE_MCP_RESOURCE: RESOURCE,
        FCR_REMOTE_MCP_READ_PROJECTS: `${CHIEF},${FCR}`,
      },
    }), rpc('tools/list'));

    expect(response.status).toBe(503);
    expect(response.body.error.message).toBe('Remote MCP static token is not configured');
  });

  it('publishes Supabase OAuth protected-resource metadata without cookies', async () => {
    const app = express();
    app.get('/.well-known/oauth-protected-resource/mcp',
      createRemoteMcpProtectedResourceMetadataHandler({
        SUPABASE_URL: 'https://oojzfmmywbvficgybaxd.supabase.co',
        FCR_REMOTE_MCP_RESOURCE: RESOURCE,
      }));

    const response = await request(app).get('/.well-known/oauth-protected-resource/mcp');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      resource: RESOURCE,
      authorization_servers: ['https://oojzfmmywbvficgybaxd.supabase.co/auth/v1'],
      scopes_supported: ['mcp:read'],
      bearer_methods_supported: ['header'],
    });
    expect(response.headers).not.toHaveProperty('set-cookie');
  });

  it('keeps legacy initialization while advertising the bounded relay tool', async () => {
    const app = buildApp();
    const initialized = await legacyPost(app, rpc('initialize', {
      protocolVersion: '2025-11-25',
      capabilities: {},
      clientInfo: { name: 'legacy-test', version: '1.0.0' },
    }));
    const listed = await legacyPost(app, rpc('tools/list'));

    expect(initialized.status).toBe(200);
    expect(initialized.body.result.protocolVersion).toBe('2025-11-25');
    expect(listed.body.result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'chief_audit_repository',
      'chief_list_capabilities',
      'chief_preview_capability_plan',
      'fcr_list_projects',
      'fcr_get_current_truth',
      'fcr_list_task_checkpoints',
      'fcr_get_task_checkpoint',
      'fcr_save_task_checkpoint',
      'fcr_audit_change_genealogy',
      'fcr_preview_skill_route',
      'fcr_relay_operator',
    ]);
    expect(listed.body.result.tools.map((tool: { name: string }) => tool.name)).not.toContain(
      'invoke_read_tool',
    );
  });

  it('routes Chief capability-plan proposals through the injected private RPC adapter', async () => {
    const previewCapabilityPlan = vi.fn(async (proposal: Record<string, unknown>) => ({
      service: 'chief-ai',
      proposal,
      governanceBoundary: { executionAuthorized: false, founderApprovalRequired: true },
    }));
    const proposal = {
      goalPlan: {
        goal: 'Review the exact FCR and Chief integration',
        project: CHIEF,
      },
    };
    const response = await legacyPost(buildApp({ previewCapabilityPlan }), rpc('tools/call', {
      name: 'chief_preview_capability_plan',
      arguments: { proposal },
    }));

    expect(response.status).toBe(200);
    expect(previewCapabilityPlan).toHaveBeenCalledTimes(1);
    expect(previewCapabilityPlan).toHaveBeenCalledWith(proposal);
  });

  it('implements modern stateless discovery with private cache hints', async () => {
    const body = modernRpc('server/discover');
    const response = await modernPost(buildApp(), body);

    expect(response.status).toBe(200);
    expect(response.body.result).toMatchObject({
      resultType: 'complete',
      supportedVersions: expect.arrayContaining(['2026-07-28', '2025-11-25']),
      capabilities: { tools: {} },
      ttlMs: 300000,
      cacheScope: 'private',
      _meta: {
        'io.modelcontextprotocol/serverInfo': {
          name: 'founder-control-room-paired',
          version: '0.2.0',
        },
      },
    });
  });

  it('rejects modern header/body routing mismatches', async () => {
    const response = await modernPost(
      buildApp(),
      modernRpc('tools/list'),
      { methodHeader: 'tools/call' },
    );
    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe(-32020);
  });

  it('rejects null request IDs on the modern protocol', async () => {
    const body = modernRpc('tools/list') as Record<string, unknown>;
    body.id = null;
    const response = await modernPost(buildApp(), body);

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe('Modern MCP request IDs cannot be null');
  });

  it('routes only the namespaced Chief audit into fixed ProofMode authority', async () => {
    const invokeReadTool = vi.fn(async () => ({
      policy: { decision: 'allow', risk: 'read' },
      evidenceId: 'proofmode-evidence-1',
      result: { repository: 'jussray/chief-ai-machine' },
    }));
    const response = await legacyPost(buildApp({ invokeReadTool }), rpc('tools/call', {
      name: 'chief_audit_repository',
      arguments: { owner: 'jussray', repo: 'chief-ai-machine' },
    }));

    expect(response.status).toBe(200);
    expect(invokeReadTool).toHaveBeenCalledWith({
      serverId: 'proofmode',
      projectId: CHIEF,
      toolName: 'audit_repository',
      arguments: { owner: 'jussray', repo: 'chief-ai-machine' },
    });
    expect(response.body.result.structuredContent.governanceBoundary).toMatchObject({
      executionAllowed: false,
      cookiesUsed: false,
      fingerprintsUsed: false,
    });
  });

  it('intersects OAuth token projects with the server-held project scope', async () => {
    const getCurrentTruth = vi.fn(async () => ({ ok: true }));
    const app = buildApp({
      authMode: 'oauth',
      authenticateOauth: vi.fn(async (_token: string, _env: NodeJS.ProcessEnv) => ({
        userId: 'founder-user-1',
        email: 'founder@example.com',
        clientId: 'chatgpt-client',
        projectIds: [CHIEF],
        authMode: 'oauth' as const,
      })),
      getCurrentTruth,
    });
    const response = await modernPost(app, modernRpc('tools/call', {
      name: 'fcr_get_current_truth',
      arguments: { projectId: FCR },
    }), { nameHeader: 'fcr_get_current_truth' });

    expect(response.status).toBe(403);
    expect(response.body.error.message).toBe('Requested project is outside this remote MCP grant');
    expect(getCurrentTruth).not.toHaveBeenCalled();
  });

  it('relays from the OAuth-bound ChatGPT client to Perplexity without mutation authority', async () => {
    const relayOperator = vi.fn(async (input) => ({
      request: { fromOperator: input.fromOperator, toOperator: input.toOperator },
      response: {
        fromOperator: input.toOperator,
        toOperator: input.fromOperator,
        answer: 'Perplexity attack complete',
        evidenceRefs: ['provider:perplexity:response-1'],
      },
    }));
    const recordEvidence = vi.fn(async (input) => receipt(input.toolName, input.projectSlug));
    const app = buildApp({
      authMode: 'oauth',
      env: {
        FCR_REMOTE_MCP_RESOURCE: RESOURCE,
        FCR_REMOTE_MCP_READ_PROJECTS: `${CHIEF},${FCR}`,
        FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP: JSON.stringify({ 'chatgpt-client': 'codex' }),
      },
      authenticateOauth: vi.fn(async () => ({
        userId: 'founder-user-1',
        email: 'founder@example.com',
        clientId: 'chatgpt-client',
        projectIds: [FCR],
        authMode: 'oauth' as const,
      })),
      relayOperator,
      recordEvidence,
    });

    const body = modernRpc('tools/call', {
      name: 'fcr_relay_operator',
      arguments: {
        targetOperator: 'perplexity',
        capability: 'research',
        goal: 'Attack this bridge design.',
        contextSummary: 'Bounded current design context.',
      },
    });
    const paused = await modernPost(app, modernRpc('tools/call', {
      name: 'fcr_relay_operator',
      arguments: { targetOperator: 'perplexity', capability: 'review', goal: 'Review', contextSummary: 'Bounded context.' },
    }), { nameHeader: 'fcr_relay_operator' });
    expect(paused.status).toBe(400);
    expect(paused.body.error.message).toContain('semantic peer review is paused');
    expect(relayOperator).not.toHaveBeenCalled();
    const response = await modernPost(app, body, { nameHeader: 'fcr_relay_operator' });

    expect(response.status).toBe(200);
    expect(relayOperator).toHaveBeenCalledWith(expect.objectContaining({
      fromOperator: 'codex',
      toOperator: 'perplexity',
      capability: 'research',
    }));
    expect(response.body.result.structuredContent.data.response).toMatchObject({
      fromOperator: 'perplexity',
      toOperator: 'codex',
      evidenceRefs: ['provider:perplexity:response-1'],
    });
    expect(response.body.result.structuredContent.governanceBoundary).toMatchObject({
      externalProviderCall: true,
      mutationAuthority: false,
      executionAllowed: false,
    });
    expect(recordEvidence).toHaveBeenCalledWith(expect.objectContaining({
      toolName: 'fcr_relay_operator',
      risk: 'external_side_effect',
    }));
  });

  it('refuses peer relay through the static compatibility token', async () => {
    const relayOperator = vi.fn();
    const response = await legacyPost(buildApp({ relayOperator }), rpc('tools/call', {
      name: 'fcr_relay_operator',
      arguments: {
        targetOperator: 'perplexity',
        capability: 'review',
        goal: 'Attack this bridge design.',
        contextSummary: 'Bounded current design context.',
      },
    }));

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('requires OAuth-bound client identity');
    expect(relayOperator).not.toHaveBeenCalled();
  });

  it('rejects malformed and duplicate receipt IDs before the Chief provider boundary', async () => {
    const invokeReadTool = vi.fn();
    const app = buildApp({ invokeReadTool });
    const receipt = 'abcdefab-1111-4111-8111-111111111111';
    for (const acknowledges of [['invalid'], [receipt, receipt], [receipt, receipt.toUpperCase()]]) {
      const response = await legacyPost(app, rpc('tools/call', {
        name: 'chief_audit_repository',
        arguments: { owner: 'acme', repo: 'app', acknowledges },
      }));
      expect(response.status).toBe(400);
      expect(response.body.error.message).toContain('distinct UUIDv4');
    }
    expect(invokeReadTool).not.toHaveBeenCalled();
  });

  it('rejects out-of-schema repository fields before invoking Chief', async () => {
    const invokeReadTool = vi.fn();
    const app = buildApp({ invokeReadTool });
    const invalid = [
      { owner: 'acme' + ' '.repeat(120) },
      { repo: 'app' + ' '.repeat(120) },
      { ref: 'main' + ' '.repeat(200) },
      { ref: null },
      { ref: '' },
      { ref: '   ' },
    ];
    for (const patch of invalid) {
      const response = await legacyPost(app, rpc('tools/call', {
        name: 'chief_audit_repository',
        arguments: { owner: 'acme', repo: 'app', ...patch },
      }));
      expect(response.status).toBe(400);
    }
    expect(invokeReadTool).not.toHaveBeenCalled();
  });

  it('rejects nested secret-bearing arguments before any tool executes', async () => {
    const getCurrentTruth = vi.fn();
    const response = await legacyPost(buildApp({ getCurrentTruth }), rpc('tools/call', {
      name: 'fcr_get_current_truth',
      arguments: { projectId: CHIEF, nested: { api_key: 'must-never-cross' } },
    }));

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('Secret-bearing argument key is not allowed');
    expect(getCurrentTruth).not.toHaveBeenCalled();
  });

  it('fails the read when the redacted evidence receipt cannot persist', async () => {
    const response = await legacyPost(buildApp({
      recordEvidence: vi.fn(async () => {
        throw new Error('evidence_persistence_unavailable:mcp_tool_calls missing');
      }),
    }), rpc('tools/call', {
      name: 'fcr_list_projects',
      arguments: {},
    }));

    expect(response.status).toBe(503);
    expect(response.body.error.message).toContain('evidence_persistence_unavailable');
  });

  it('rejects mutation actions from the skill-route preview surface', async () => {
    const response = await legacyPost(buildApp(), rpc('tools/call', {
      name: 'fcr_preview_skill_route',
      arguments: {
        projectId: CHIEF,
        goal: 'deploy the repo',
        action: 'deploy',
        expectedHeadSha: 'a'.repeat(40),
        expectedRegistryHash: 'b'.repeat(64),
        capabilityPlan: {},
      },
    }));

    expect(response.status).toBe(400);
    expect(response.body.error.message).toContain('accepts only inspect, plan, review, or draft');
  });

  it('rejects oversized requests before tool dispatch', async () => {
    const listProjects = vi.fn();
    const response = await legacyPost(buildApp({ listProjects }), rpc('tools/call', {
      name: 'fcr_list_projects',
      arguments: { padding: 'x'.repeat(70 * 1024) },
    }));

    expect(response.status).toBe(413);
    expect(listProjects).not.toHaveBeenCalled();
  });
});
