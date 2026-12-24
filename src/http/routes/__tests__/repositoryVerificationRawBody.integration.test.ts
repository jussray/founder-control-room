import { createHmac } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { from, persistRepositoryPacket } = vi.hoisted(() => ({
  from: vi.fn(), persistRepositoryPacket: vi.fn(),
}));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { from } }));
vi.mock('../../../providers/providerFactory.js', () => ({ providerForProject: vi.fn() }));
vi.mock('../../../services/repositoryEvidenceStore.js', () => ({
  persistActiveInspection: vi.fn(), persistRepositoryPacket,
}));
vi.mock('../../../services/repositoryVerification.js', () => ({ inspectRepositoryManifest: vi.fn() }));
vi.mock('../../middleware/requireFounder.js', () => ({ requireFounder: vi.fn() }));
vi.mock('../../../review/codexRepairArtifact.js', () => ({ prepareCodexCouncilInput: vi.fn() }));
vi.mock('../../../review/codexRepairProposal.js', () => ({
  buildCodexProposal: vi.fn(), parseCodexFindingSubject: vi.fn(),
}));
import { rateLimitGeneral } from '../../middleware/security.js';
import { handleRepositoryVerificationIngest } from '../repositoryVerification.js';

const fixtureKey = 'local-only-test-fixture';
const path = '/ingest/repository-verification';
const project = {
  id: 'project-fixture', slug: 'fixture', name: 'Fixture', repo_provider: 'github', repo_identifier: 'fixture/repository',
};
const packet = JSON.stringify({
  schemaVersion: '1.0', projectId: project.slug,
  repository: { provider: project.repo_provider, identifier: project.repo_identifier },
  commitSha: 'a'.repeat(40), branch: 'main', manifestHash: 'b'.repeat(64),
  generatedAt: '2026-12-23T00:00:00Z', runner: { provider: 'github' },
  checks: [], capabilities: [],
});

function app(parser: 'raw' | 'text' | 'json' = 'raw') {
  const server = express();
  server.set('trust proxy', 1);
  // Only raw is the production mount. The alternatives exercise the shared
  // boundary directly should a parsed body ever reach the handler.
  server.post(path, rateLimitGeneral, express[parser]({ type: 'application/json', limit: '512kb' }),
    handleRepositoryVerificationIngest);
  return server;
}
function send(parser: 'raw' | 'text' | 'json', body: string, signBody = body, ip?: string) {
  const req = request(app(parser)).post(path).type('application/json')
    .set('x-control-room-project', project.slug)
    .set('x-control-room-delivery', 'fixture-delivery')
    .set('x-control-room-signature', 'sha256=' + createHmac('sha256', fixtureKey).update(signBody).digest('hex'));
  if (ip) req.set('x-forwarded-for', ip);
  return req.send(body);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('REPOSITORY_INGEST_SECRET_FIXTURE', fixtureKey);
  from.mockReturnValue({
    select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: project, error: null }) }) }),
  });
  persistRepositoryPacket.mockResolvedValue('fixture-run');
});
afterEach(() => vi.unstubAllEnvs());

describe('repository verification HMAC raw-body boundary', () => {
  it('accepts valid exact raw bytes with the matching repository signature', async () => {
    const response = await send('raw', packet);
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ accepted: true, runId: 'fixture-run' });
    expect(persistRepositoryPacket).toHaveBeenCalledOnce();
  });
  it('rejects raw bytes that do not match the signature', async () => {
    const response = await send('raw', packet + ' ', packet);
    expect(response.status).toBe(401);
    expect(response.body.error).toBe('invalid_signature');
    expect(persistRepositoryPacket).not.toHaveBeenCalled();
  });
  it.each(['text', 'json'] as const)('rejects %s parser output before any project lookup or receipt write', async (parser) => {
    const response = await send(parser, packet);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: 'invalid_body_type' });
    expect(from).not.toHaveBeenCalled();
    expect(persistRepositoryPacket).not.toHaveBeenCalled();
  });
  it('rate limits signed ingress before parsing or persisting the 121st request', async () => {
    const ip = '198.51.100.77';
    for (let n = 0; n < 120; n++) {
      expect((await send('raw', packet, packet, ip)).status).toBe(202);
    }
    const denied = await send('raw', packet, packet, ip);
    expect(denied.status).toBe(429);
    expect(denied.body.error).toBe('Rate limit exceeded.');
    expect(Number(denied.headers['retry-after'])).toBeGreaterThan(0);
    expect(persistRepositoryPacket).toHaveBeenCalledTimes(120);
  }, 30000);
});
