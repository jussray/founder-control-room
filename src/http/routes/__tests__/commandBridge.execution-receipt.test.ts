import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetUser, supabaseMock } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  supabaseMock: { from: vi.fn() },
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));

import express from 'express';
import request from 'supertest';
import { commandBridgeRouter } from '../commandBridge.js';

const FOUNDER_EMAIL = 'founder@example.com';
const FOUNDER_USER_ID = 'user-uuid-001';
const BEARER = 'Bearer test-token';
const PROJECT_ID = 'project-uuid-001';
const PROJECT_SLUG = 'founder-control-room';
const MISSION_ID = 'mission-uuid-001';
const HEAD = 'a'.repeat(40);
const REQUEST_ID = 'request-uuid-001';
const RUN_ID = '11111111-1111-4111-8111-111111111111';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/command-bridge', commandBridgeRouter);
  return app;
}

function authSuccess() {
  mockGetUser.mockResolvedValue({
    data: { user: { id: FOUNDER_USER_ID, email: FOUNDER_EMAIL, email_confirmed_at: '2026-11-15T00:00:00Z' } },
    error: null,
  });
}

function founderUsersRow() {
  let requestedUserId = '';
  const chain = {
    eq: (field: string, value: unknown) => {
      if (field === 'user_id') requestedUserId = String(value);
      return chain;
    },
    maybeSingle: () => Promise.resolve({
      data: requestedUserId === FOUNDER_USER_ID ? { user_id: FOUNDER_USER_ID } : null,
      error: null,
    }),
  };
  return { select: () => chain };
}

function commandCard(overrides: Record<string, unknown> = {}) {
  return {
    id: REQUEST_ID,
    project_id: PROJECT_ID,
    mission_id: MISSION_ID,
    command_id: 'git.head',
    expected_commit_sha: HEAD,
    requesting_agent: 'codex',
    requested_by: FOUNDER_EMAIL,
    reason: 'Need exact proof.',
    rollback_plan: 'Do not mark executed without a matching run receipt.',
    risk: 'read',
    status: 'approved',
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    approved_by: FOUNDER_EMAIL,
    approved_at: new Date().toISOString(),
    approval_note: 'Approved.',
    terminal_run_id: null,
    created_at: '2026-08-20T20:00:00.000Z',
    updated_at: '2026-08-20T20:00:00.000Z',
    projects: { id: PROJECT_ID, slug: PROJECT_SLUG, name: 'Founder Control Room' },
    missions: { id: MISSION_ID, title: 'Receipt binding', status: 'sandboxed' },
    ...overrides,
  };
}

function terminalRun(overrides: Record<string, unknown> = {}) {
  return {
    id: RUN_ID,
    project_id: PROJECT_ID,
    mission_id: MISSION_ID,
    command_id: 'git.head',
    expected_commit_sha: HEAD,
    observed_commit_sha: HEAD,
    status: 'passed',
    output_truncated: false,
    finished_at: '2026-08-20T20:01:00.000Z',
    ...overrides,
  };
}

function installDatabase(
  run: Record<string, unknown> | null,
  approvedOverrides: Record<string, unknown> = {},
  afterReceiptRead?: () => void,
) {
  const approved = commandCard(approvedOverrides);
  const executed = commandCard({
    ...approvedOverrides,
    status: 'executed',
    terminal_run_id: RUN_ID,
    updated_at: '2026-08-20T20:02:00.000Z',
  });
  const selectResult = (data: typeof executed | null) => ({
    maybeSingle: () => Promise.resolve({ data, error: null }),
  });
  const requestUpdate = vi.fn(() => ({
    eq: () => ({
      eq: () => ({
        select: () => selectResult(executed),
        gt: (column: string, boundary: string) => ({
          select: () => selectResult(
            column === 'expires_at' && Date.parse(String(approved.expires_at)) > Date.parse(boundary)
              ? executed : null,
          ),
        }),
      }),
    }),
  }));

  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'founder_users') return founderUsersRow();
    if (table === 'command_bridge_requests') {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({ data: approved, error: null }),
            }),
          }),
        }),
        update: requestUpdate,
      };
    }
    if (table === 'terminal_runs') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => {
              afterReceiptRead?.();
              return Promise.resolve({ data: run, error: null });
            },
          }),
        }),
      };
    }
    if (table === 'project_events') return { insert: () => Promise.resolve({ error: null }) };
    return {};
  });

  return { requestUpdate };
}

beforeEach(() => {
  vi.clearAllMocks();
  authSuccess();
});

describe('POST /command-bridge/requests/:requestId/mark-executed receipt binding', () => {
  it('accepts a successful non-truncated read receipt bound to the approved card and exact observed head', async () => {
    const { requestUpdate } = installDatabase(terminalRun());

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(200);
    expect(res.body.request.status).toBe('executed');
    expect(res.body.request.terminalRunId).toBe(RUN_ID);
    expect(requestUpdate).toHaveBeenCalledTimes(1);
  });

  it('rejects an arbitrary terminalRunId that resolves to no terminal receipt', async () => {
    const { requestUpdate } = installDatabase(null);

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a terminal run from a different mission before changing the card', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ mission_id: 'other-mission' }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a terminal run for a different command', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ command_id: 'git.status' }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a receipt whose expected head differs from the approved card', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ expected_commit_sha: 'b'.repeat(40) }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a completed run that observed a different commit', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ observed_commit_sha: 'b'.repeat(40) }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a still-running receipt even when every identity field matches', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ status: 'running', finished_at: null }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it.each(['failed', 'timed_out', 'cancelled'])('rejects a %s terminal result as an execution witness', async (status) => {
    const { requestUpdate } = installDatabase(terminalRun({ status }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('rejects a passed but truncated terminal result as non-proof execution', async () => {
    const { requestUpdate } = installDatabase(terminalRun({ output_truncated: true }));

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('TERMINAL_RUN_RECEIPT_MISMATCH');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it.each(['verify', 'write'])('rejects legacy terminal execution receipts for %s-risk cards', async (risk) => {
    const commandId = risk === 'verify' ? 'verify.typecheck' : 'deps.install';
    const { requestUpdate } = installDatabase(
      terminalRun({ command_id: commandId }),
      { command_id: commandId, risk },
    );

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('L99_AUTHORITY_REQUIRED');
    expect(res.body.authorityRequired).toBe('L99_APPROVAL_RECEIPT');
    expect(requestUpdate).not.toHaveBeenCalled();
  });

  it('expires an approved card instead of binding a receipt after its execution window closes', async () => {
    const { requestUpdate } = installDatabase(
      terminalRun(),
      { expires_at: new Date(Date.now() - 60_000).toISOString() },
    );

    const res = await request(buildApp())
      .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
      .set('Authorization', BEARER)
      .send({ terminalRunId: RUN_ID });

    expect(res.status).toBe(409);
    expect(res.body.code).toBe('COMMAND_CARD_EXPIRED');
    expect(requestUpdate).toHaveBeenCalledTimes(1);
  });

  it('does not bind or audit a valid receipt if the card expires during its lookup', async () => {
    const start = new Date('2026-12-17T00:00:00.000Z');
    const expiresAt = new Date(start.getTime() + 1_000);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(start);
    try {
      installDatabase(terminalRun(), { expires_at: expiresAt.toISOString() }, () => {
        vi.setSystemTime(expiresAt);
      });
      const res = await request(buildApp())
        .post(`/command-bridge/requests/${REQUEST_ID}/mark-executed`)
        .set('Authorization', BEARER)
        .send({ terminalRunId: RUN_ID });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('COMMAND_CARD_STATE_CHANGED');
      expect(supabaseMock.from).not.toHaveBeenCalledWith('project_events');
    } finally {
      vi.useRealTimers();
    }
  });
});