import { boundFounderRow } from './founderAuthFixture.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetUser, supabaseMock, runFastlaneCouncilMock, createAdaptersMock, state } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  supabaseMock: { from: vi.fn() },
  runFastlaneCouncilMock: vi.fn(),
  createAdaptersMock: vi.fn<() => Partial<Record<'codex' | 'claude-code', ReturnType<typeof vi.fn>>>>(
    () => ({ codex: vi.fn(), 'claude-code': vi.fn() }),
  ),
  state: { policySnapshot: null as unknown, round: 6, inserted: null as Record<string, any> | null },
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({ supabaseAuth: { auth: { getUser: mockGetUser } } }));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));
vi.mock('../../../lib/fastlaneCouncil.js', () => ({ runFastlaneCouncil: runFastlaneCouncilMock }));
vi.mock('../../../lib/operatorRelayModelProviders.js', () => ({ createServerOperatorRelayAdapters: createAdaptersMock }));
vi.mock('../../../lib/operatorRelayMuseProvider.js', () => ({ createServerMuseRelayAdapter: vi.fn(() => undefined) }));

import express from 'express';
import request from 'supertest';
import { missionsRouter } from '../missions.js';

const FOUNDER_EMAIL = 'founder@example.com';
const MISSION_ID = 'mission-fastlane';

function app() {
  const instance = express();
  instance.use(express.json());
  instance.use('/missions', missionsRouter);
  return instance;
}

function configureSupabase() {
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'founder_users') return { ...boundFounderRow(FOUNDER_EMAIL, 'u1') };
    if (table === 'missions') return {
      select: (columns: string) => {
        expect(columns).toBe('id, project_id, policy_snapshot');
        return { eq: () => ({ maybeSingle: () => Promise.resolve({
          data: { id: MISSION_ID, project_id: 'project-1', policy_snapshot: state.policySnapshot }, error: null,
        }) }) };
      },
    };
    if (table === 'council_conversations') return {
      select: (columns: string) => {
        expect(columns).toBe('round');
        return { eq: () => ({ order: () => ({ limit: () => ({ maybeSingle: () =>
          Promise.resolve({ data: { round: state.round }, error: null }) }) }) }) };
      },
      insert: (row: Record<string, any>) => {
        state.inserted = row;
        return { select: () => ({ single: () => Promise.resolve({ data: { id: 'fastlane-1', ...row }, error: null }) }) };
      },
    };
    throw new Error('unexpected Supabase table: ' + table);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  createAdaptersMock.mockImplementation(() => ({ codex: vi.fn(), 'claude-code': vi.fn() }));
  createAdaptersMock.mockImplementation(() => ({ codex: vi.fn(), 'claude-code': vi.fn() }));
  vi.stubEnv('FCR_COUNCIL_MAX_NEW_MODEL_PASSES', undefined);
  state.policySnapshot = null;
  state.round = 6;
  state.inserted = null;
  mockGetUser.mockResolvedValue({
    data: { user: { id: 'u1', email: FOUNDER_EMAIL, email_confirmed_at: '2026-11-15T00:00:00Z' } }, error: null,
  });
  configureSupabase();
  runFastlaneCouncilMock.mockImplementation(async (input: any) => {
    const row = {
      mission_id: input.missionId, round: input.round,
      participants: ['fcr', ...input.seats.map((seat: any) => seat.operator)],
      transcript: { contract: 'fcr.fastlane-council.v1.1', mode: 'fastlane', state: 'awaiting_acceptance',
        stage3: { tasks: [{ owner: 'codex', acceptance: 'PENDING' }] } },
      outcome: 'awaiting_acceptance',
    };
    await input.persist(row);
    return row;
  });
});

afterEach(() => vi.unstubAllEnvs());

describe('POST /missions/:missionId/council/fastlane', () => {
  it('requires explicit opt-in and rejects duplicate seats before dispatch', async () => {
    const noMode = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token').send({ goal: 'Review the council' });
    expect(noMode.status).toBe(400);
    const duplicate = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token')
      .send({ mode: 'fastlane', goal: 'Review the council', participants: ['codex', 'codex'] });
    expect(duplicate.status).toBe(400);
    expect(runFastlaneCouncilMock).not.toHaveBeenCalled();
    expect(createAdaptersMock).not.toHaveBeenCalled();
  });

  it('persists advisory tasks as PENDING and returns 202 without granting execution authority', async () => {
    const response = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token')
      .send({ mode: 'fastlane', goal: 'Review the current product change', participants: ['codex', 'claude-code'] });
    expect(response.status).toBe(202);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.executionState).toBe('awaiting_acceptance');
    expect(response.body.conversation.id).toBe('fastlane-1');
    expect(response.body.result.transcript.stage3.tasks[0].acceptance).toBe('PENDING');
    expect(response.body.budget).toMatchObject({ requestedModelPasses: 9, providerCallsAuthorized: false, preserveRequiredVerification: true });
    expect(runFastlaneCouncilMock).toHaveBeenCalledWith(expect.objectContaining({
      sourceRef: 'mission:' + MISSION_ID, missionId: MISSION_ID, round: 7,
    }), expect.objectContaining({ codex: expect.any(Function), 'claude-code': expect.any(Function) }));
    expect(createAdaptersMock).toHaveBeenCalledTimes(1);
    expect(state.inserted?.transcript?.mode).toBe('fastlane');
  });

  it('reports provider readiness without invoking a model', async () => {
    createAdaptersMock.mockReturnValueOnce({ codex: vi.fn() });
    const response = await request(app()).get('/missions/' + MISSION_ID + '/council/fastlane/readiness')
      .set('Authorization', 'Bearer test-token');
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ state: 'not_ready', availablePeers: ['codex'], requiredMinimum: 2, modelAdapterInvocations: 0 });
    expect(runFastlaneCouncilMock).not.toHaveBeenCalled();
  });

  it('fails closed before persistence when a selected peer has no configured adapter', async () => {
    createAdaptersMock.mockReturnValueOnce({ codex: vi.fn() });
    const response = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token')
      .send({ mode: 'fastlane', goal: 'Review the candidate', participants: ['codex', 'claude-code'] });
    expect(response.status).toBe(503);
    expect(response.body).toMatchObject({
      code: 'fastlane_peer_adapter_unavailable', executionState: 'not_started', modelAdapterInvocations: 0,
      requiredMinimum: 2, availablePeers: ['codex'], missingPeers: ['claude-code'],
    });
    expect(runFastlaneCouncilMock).not.toHaveBeenCalled();
    expect(supabaseMock.from).not.toHaveBeenCalledWith('council_conversations');
  });
  it('holds proposal-only policy before any provider or persistence work', async () => {
    state.policySnapshot = { source: 'codex_pr_review', authority: 'proposal_only', mutation_authorized: false };
    const response = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token')
      .send({ mode: 'fastlane', goal: 'Review the candidate', participants: ['codex', 'muse'] });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CODEX_PROPOSAL_EVIDENCE_REQUIRED');
    expect(createAdaptersMock).not.toHaveBeenCalled();
    expect(runFastlaneCouncilMock).not.toHaveBeenCalled();
    expect(supabaseMock.from).not.toHaveBeenCalledWith('council_conversations');
  });

  it('holds before adapters when the server model-call ceiling is too low', async () => {
    vi.stubEnv('FCR_COUNCIL_MAX_NEW_MODEL_PASSES', '1');
    const response = await request(app()).post('/missions/' + MISSION_ID + '/council/fastlane')
      .set('Authorization', 'Bearer test-token')
      .send({ mode: 'fastlane', goal: 'Review the candidate', participants: ['codex', 'muse'] });
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      code: 'council_model_budget_held', executionState: 'not_started', modelAdapterInvocations: 0,
      budget: { requestedModelPasses: 9, state: 'HELD' },
    });
    expect(createAdaptersMock).not.toHaveBeenCalled();
    expect(runFastlaneCouncilMock).not.toHaveBeenCalled();
    expect(supabaseMock.from).not.toHaveBeenCalledWith('council_conversations');
  });
});
