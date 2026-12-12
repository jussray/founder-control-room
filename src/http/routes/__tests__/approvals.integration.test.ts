import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetUser,
  supabaseMock,
  mockCreateBranch,
  mockResolveRef,
  mockIntegrate,
  mockCommitPatch,
  mockReadFile,
  mockEnqueue,
  mockControllerRun,
} = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  supabaseMock: { from: vi.fn() },
  mockCreateBranch: vi.fn(),
  mockResolveRef: vi.fn(),
  mockIntegrate: vi.fn(),
  mockCommitPatch: vi.fn(),
  mockReadFile: vi.fn(),
  mockEnqueue: vi.fn(),
  mockControllerRun: vi.fn(),
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));

vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));

vi.mock('../../../providers/GitHubProvider.js', () => ({
  GitHubProvider: class MockGitHubProvider {
    name = 'github';
    createBranch = mockCreateBranch;
    resolveRef = mockResolveRef;
    readFile = mockReadFile;
    integrate = mockIntegrate;
    commitPatch = mockCommitPatch;
  },
}));

vi.mock('../../../events/outbox.js', () => ({ enqueueReconcile: mockEnqueue }));

vi.mock('../../../controllers/ProofGateController.js', () => ({
  ProofGateController: class MockProofGateController {
    run = mockControllerRun;
  },
}));

import { createHash } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { approvalsRouter } from '../approvals.js';

const MISSION_ID = 'mission-uuid-001';
const PROJECT_ID = 'project-uuid-001';
const EXECUTION_ID = 'execution-uuid-001';
const FOUNDER_EMAIL = 'founder@example.com';
const FOUNDER_USER_ID = 'user-uuid-001';
const BEARER = 'Bearer test-token';
const EXPECTED_SHA = 'a'.repeat(40);

const validEvidence = {
  filesChanged: ['src/example.ts'],
  behaviorChanged: 'Exact-head verification completed.',
  checksRun: ['typecheck', 'browser_test'],
  failures: [],
  securityImpact: 'none',
  deploymentImpact: 'none',
  rollbackPath: 'Revert the merge commit.',
  unresolvedRisks: [],
};

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/approvals', approvalsRouter);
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

function twoEqUpdate(error: { message: string } | null = null) {
  return {
    eq: () => ({
      eq: () => Promise.resolve({ error }),
    }),
  };
}

function proofGateMission() {
  authSuccess();
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'founder_users') return founderUsersRow();
    if (table === 'missions') {
      return {
        select: () => ({
          eq: () => ({
            single: () => Promise.resolve({
              data: { id: MISSION_ID, project_id: PROJECT_ID, status: 'in_review' },
              error: null,
            }),
          }),
        }),
        update: () => twoEqUpdate(),
      };
    }
    return {};
  });
}

interface ExecutionRecord {
  id: string;
  mission_id?: string | null;
  project_id?: string;
  action_type?: string;
  status: 'pending' | 'succeeded' | 'failed';
  result: Record<string, unknown>;
  success: boolean | null;
}

interface ExecuteOptions {
  proofRecord?: unknown;
  missionStatus?: 'proposed' | 'approved';
  existingExecution?: ExecutionRecord | null;
  racedExecution?: ExecutionRecord | null;
  reservationError?: { message: string } | null;
  auditUpdateError?: { message: string } | null;
  missionUpdateError?: { message: string } | null;
  evidenceRows?: Array<{ kind: string; status: string; commit_sha: string; provider?: string; created_at: string }>;
  requiredChecks?: string[];
  currentHead?: string;
  repairSource?: { branch: string; sha: string };
  integrateError?: Error | null;
}

function executeStack(options: ExecuteOptions = {}) {
  authSuccess();
  mockResolveRef.mockResolvedValue(options.currentHead ?? EXPECTED_SHA);
  mockCreateBranch.mockResolvedValue('mission/test');
  if (options.integrateError) mockIntegrate.mockRejectedValue(options.integrateError);
  else mockIntegrate.mockResolvedValue('merge-commit-sha');

  const missionStatus = options.missionStatus ?? 'approved';
  const mission = {
    id: MISSION_ID,
    project_id: PROJECT_ID,
    status: missionStatus,
    branch_ref: 'codex/test',
    base_ref: options.repairSource?.branch ?? 'main',
    required_checks: options.requiredChecks ?? ['typecheck', 'browser_test'],
    policy_snapshot: {
      expectedHeadSha: EXPECTED_SHA,
      rollbackPath: 'Revert merge commit.',
      ...(options.repairSource ? { source: 'repository_verification', source_commit: options.repairSource.sha } : {}),
    },
  };

  let executionLookupCount = 0;
  const auditUpdate = vi.fn(() => twoEqUpdate(options.auditUpdateError ?? null));
  const reservationInsert = vi.fn(() => ({
    select: () => ({
      single: () => Promise.resolve(
        options.reservationError
          ? { data: null, error: options.reservationError }
          : { data: { id: EXECUTION_ID }, error: null },
      ),
    }),
  }));

  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'founder_users') return founderUsersRow();
    if (table === 'missions') {
      return {
        select: () => ({
          eq: () => ({ single: () => Promise.resolve({ data: mission, error: null }) }),
        }),
        update: () => twoEqUpdate(options.missionUpdateError ?? null),
      };
    }
    if (table === 'proof_gate_results') {
      return {
        select: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                gte: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: () => Promise.resolve({
                        data: options.proofRecord === undefined
                          ? {
                              id: 'proof',
                              status: 'pass',
                              gate_id: missionStatus === 'proposed' ? 'create_branch' : 'merge',
                              created_at: new Date().toISOString(),
                            }
                          : options.proofRecord,
                        error: null,
                      }),
                    }),
                  }),
                }),
              }),
            }),
          }),
        }),
      };
    }
    if (table === 'approval_executions') {
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => {
              const rawData = executionLookupCount === 0
                ? options.existingExecution ?? null
                : options.racedExecution ?? options.existingExecution ?? null;
              executionLookupCount += 1;
              const data = rawData
                ? {
                    mission_id: MISSION_ID,
                    project_id: PROJECT_ID,
                    action_type: missionStatus === 'proposed' ? 'create_branch' : 'merge',
                    ...rawData,
                  }
                : null;
              return Promise.resolve({ data, error: null });
            },
          }),
        }),
        insert: reservationInsert,
        update: auditUpdate,
      };
    }
    if (table === 'projects') {
      return {
        select: () => ({
          eq: () => ({
            single: () => Promise.resolve({
              data: {
                id: PROJECT_ID,
                slug: 'test-project',
                repo_provider: 'github',
                repo_identifier: 'jussray/test-project',
              },
              error: null,
            }),
          }),
        }),
      };
    }
    if (table === 'evidence') {
      return {
        select: () => ({
          eq: () => ({
            in: () => ({
              order: () => Promise.resolve({
                data: options.evidenceRows ?? [
                  { kind: 'typecheck', status: 'pass', commit_sha: EXPECTED_SHA, created_at: new Date().toISOString() },
                  { kind: 'browser_test', status: 'pass', commit_sha: EXPECTED_SHA, created_at: new Date().toISOString() },
                ],
                error: null,
              }),
            }),
          }),
        }),
      };
    }
    return {};
  });

  return { auditUpdate, reservationInsert };
}

describe('approval proof gates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.GITHUB_TOKEN;
  });

  it('rejects requests without a founder session', async () => {
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .send({ gateId: 'merge', evidence: validEvidence });
    expect(response.status).toBe(401);
  });

  it('rejects malformed evidence', async () => {
    proofGateMission();
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .set('Authorization', BEARER)
      .send({ gateId: 'merge', evidence: { ...validEvidence, checksRun: 'nope' } });
    expect(response.status).toBe(400);
  });

  it('sources founder approval from the verified JWT and advances review to approved', async () => {
    proofGateMission();
    mockControllerRun.mockResolvedValue({
      status: 'converged',
      proposedActions: [],
      observedChanges: [],
      evidenceIds: [],
      requiresApproval: false,
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .set('Authorization', BEARER)
      .send({ gateId: 'merge', evidence: validEvidence });

    expect(response.status).toBe(200);
    expect(mockControllerRun).toHaveBeenCalledWith(
      expect.objectContaining({
        meta: expect.objectContaining({ approvedBy: FOUNDER_EMAIL }),
      }),
    );
  });

  it('fails closed when proof persistence fails', async () => {
    proofGateMission();
    mockControllerRun.mockResolvedValue({
      status: 'blocked',
      proposedActions: [],
      observedChanges: [],
      evidenceIds: [],
      requiresApproval: false,
      message: 'Proof gate result could not be persisted: connection refused',
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .set('Authorization', BEARER)
      .send({ gateId: 'merge', evidence: validEvidence });
    expect(response.status).toBe(500);
  });

  it('pins policy_snapshot.expectedHeadSha to the branch\'s current resolved head when the merge gate converges — nothing else in this codebase ever wrote it, and the merge-execution route unconditionally requires it', async () => {
    authSuccess();
    process.env.GITHUB_TOKEN = 'test-token';
    mockResolveRef.mockResolvedValue(EXPECTED_SHA);
    mockControllerRun.mockResolvedValue({
      status: 'converged',
      proposedActions: [],
      observedChanges: [],
      evidenceIds: [],
      requiresApproval: false,
    });

    let updatedFields: Record<string, unknown> | null = null;
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({
                data: {
                  id: MISSION_ID,
                  project_id: PROJECT_ID,
                  status: 'in_review',
                  branch_ref: 'mission/test',
                  policy_snapshot: { someExistingKey: 'preserved' },
                },
                error: null,
              }),
            }),
          }),
          update: (fields: Record<string, unknown>) => {
            updatedFields = fields;
            return twoEqUpdate();
          },
        };
      }
      if (table === 'projects') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({
                data: { slug: 'test-project', repo_provider: 'github', repo_identifier: 'jussray/test-project' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .set('Authorization', BEARER)
      .send({ gateId: 'merge', evidence: validEvidence });

    expect(response.status).toBe(200);
    expect(mockResolveRef).toHaveBeenCalledWith('test-project', 'mission/test');
    expect(updatedFields).toMatchObject({
      status: 'approved',
      policy_snapshot: { someExistingKey: 'preserved', expectedHeadSha: EXPECTED_SHA },
    });
  });

  it('rejects with 502 rather than silently approving when the branch head cannot be resolved', async () => {
    authSuccess();
    process.env.GITHUB_TOKEN = 'test-token';
    mockResolveRef.mockRejectedValue(new Error('branch not found'));
    mockControllerRun.mockResolvedValue({
      status: 'converged',
      proposedActions: [],
      observedChanges: [],
      evidenceIds: [],
      requiresApproval: false,
    });

    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({
                data: { id: MISSION_ID, project_id: PROJECT_ID, status: 'in_review', branch_ref: 'mission/test', policy_snapshot: {} },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'projects') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({
                data: { slug: 'test-project', repo_provider: 'github', repo_identifier: 'jussray/test-project' },
                error: null,
              }),
            }),
          }),
        };
      }
      return {};
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/run-proof-gate`)
      .set('Authorization', BEARER)
      .send({ gateId: 'merge', evidence: validEvidence });

    expect(response.status).toBe(502);
  });
});

describe('reservation-first exact-head execution', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_TOKEN = 'test-token';
  });

  it('rejects merge without a fresh proof record before reserving or calling GitHub', async () => {
    const { reservationInsert } = executeStack({ proofRecord: null });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-no-proof',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('PROOF_GATE_REQUIRED');
    expect(reservationInsert).not.toHaveBeenCalled();
    expect(mockIntegrate).not.toHaveBeenCalled();
  });

  it('returns a prior succeeded execution without repeating the provider action', async () => {
    executeStack({
      existingExecution: {
        id: EXECUTION_ID,
        status: 'succeeded',
        result: { mergeCommitSha: 'already-merged' },
        success: true,
      },
    });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-existing',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(200);
    expect(response.body.idempotent).toBe(true);
    expect(mockIntegrate).not.toHaveBeenCalled();
  });

  it('rejects a succeeded idempotency key from a different mission scope without leaking its result', async () => {
    executeStack({
      existingExecution: {
        id: EXECUTION_ID,
        mission_id: 'mission-uuid-other',
        project_id: PROJECT_ID,
        action_type: 'merge',
        status: 'succeeded',
        result: { mergeCommitSha: 'other-mission-merge' },
        success: true,
      },
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'shared-key',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });

    expect(response.status).toBe(409);
    expect(response.body.code).toBe('IDEMPOTENCY_SCOPE_MISMATCH');
    expect(response.body.result).toBeUndefined();
    expect(mockIntegrate).not.toHaveBeenCalled();
  });

  it('blocks a pending reservation because the provider may already have mutated state', async () => {
    executeStack({
      existingExecution: {
        id: EXECUTION_ID,
        status: 'pending',
        result: {},
        success: null,
      },
    });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-pending',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('ACTION_ALREADY_PENDING');
    expect(mockIntegrate).not.toHaveBeenCalled();
  });

  it('does not call the provider when reservation persistence fails', async () => {
    executeStack({ reservationError: { message: 'database unavailable' } });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-reservation-failed',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('ACTION_RESERVATION_FAILED');
    expect(mockIntegrate).not.toHaveBeenCalled();
  });

  it('records stale exact-head evidence as a failed reserved action', async () => {
    const { auditUpdate } = executeStack({
      evidenceRows: [
        { kind: 'typecheck', status: 'pass', commit_sha: 'b'.repeat(40), created_at: new Date().toISOString() },
        { kind: 'browser_test', status: 'pass', commit_sha: EXPECTED_SHA, created_at: new Date().toISOString() },
      ],
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-stale-evidence',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/Exact-head machine evidence/);
    expect(mockIntegrate).not.toHaveBeenCalled();
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('rejects deployment_result evidence that did not come from the verified GitHub webhook', async () => {
    const { auditUpdate } = executeStack({
      requiredChecks: ['typecheck', 'deployment_result'],
      evidenceRows: [
        { kind: 'typecheck', status: 'pass', commit_sha: EXPECTED_SHA, provider: 'github', created_at: new Date().toISOString() },
        // A self-reported/custom row can never satisfy deployment_result — only
        // GitHub's own signed deployment_status webhook can attest to a real
        // deployment happening on GitHub's infrastructure.
        { kind: 'deployment_result', status: 'pass', commit_sha: EXPECTED_SHA, provider: 'custom', created_at: new Date().toISOString() },
      ],
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-wrong-provider',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/Exact-head machine evidence/);
    expect(mockIntegrate).not.toHaveBeenCalled();
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('accepts deployment_result evidence sourced from the verified GitHub webhook', async () => {
    executeStack({
      requiredChecks: ['typecheck', 'deployment_result'],
      evidenceRows: [
        { kind: 'typecheck', status: 'pass', commit_sha: EXPECTED_SHA, provider: 'github', created_at: new Date().toISOString() },
        { kind: 'deployment_result', status: 'pass', commit_sha: EXPECTED_SHA, provider: 'github', created_at: new Date().toISOString() },
      ],
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-correct-provider',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(200);
    expect(mockIntegrate).toHaveBeenCalled();
  });

  it('rejects a branch that moved after verification and finalizes the reservation as failed', async () => {
    const { auditUpdate } = executeStack({ currentHead: 'c'.repeat(40) });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-moved-head',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });
    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/Branch moved/);
    expect(mockIntegrate).not.toHaveBeenCalled();
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it('integrates only after reservation, exact-head proof, and immutable ref confirmation', async () => {
    const { auditUpdate, reservationInsert } = executeStack();
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-safe',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });

    expect(response.status).toBe(200);
    expect(reservationInsert).toHaveBeenCalled();
    expect(mockResolveRef).toHaveBeenCalledWith('test-project', 'codex/test');
    expect(mockIntegrate).toHaveBeenCalledWith('test-project', 'main', 'codex/test');
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'succeeded' }));
  });

  it('leaves the reservation pending and forbids automatic retry when audit finalization fails', async () => {
    executeStack({ auditUpdateError: { message: 'write interrupted' } });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-audit-incomplete',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });

    expect(mockIntegrate).toHaveBeenCalled();
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('ACTION_AUDIT_INCOMPLETE');
  });

  it('records provider failure and does not silently retry it', async () => {
    const { auditUpdate } = executeStack({ integrateError: new Error('merge conflict') });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'merge',
        idempotencyKey: 'merge-provider-failed',
        payload: { head: 'codex/test', base: 'main', expectedHeadSha: EXPECTED_SHA },
      });

    expect(response.status).toBe(409);
    expect(response.body.error).toMatch(/merge conflict/);
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }));
  });

  it.each([
    { requestedBase: 'main', observed: EXPECTED_SHA, status: 200 },
    { requestedBase: 'main', observed: 'b'.repeat(40), status: 409 },
    { requestedBase: 'other', observed: EXPECTED_SHA, status: 409 },
  ])('binds repair branch execution to its verified source ($requestedBase/$status)', async ({ requestedBase, observed, status }) => {
    const { reservationInsert } = executeStack({ missionStatus: 'proposed', repairSource: { branch: 'main', sha: EXPECTED_SHA }, currentHead: observed });
    const response = await request(buildApp()).post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER).send({
        actionType: 'create_branch', idempotencyKey: 'repair-source-binding',
        payload: { branchName: 'mission/test', baseRef: requestedBase },
      });
    expect(response.status).toBe(status);
    if (status === 200) {
      expect(mockCreateBranch).toHaveBeenCalledWith('test-project', EXPECTED_SHA, 'mission/test');
    } else {
      expect(response.body.code).toBe('REPAIR_SOURCE_STALE');
      expect(reservationInsert).not.toHaveBeenCalled();
      expect(mockCreateBranch).not.toHaveBeenCalled();
    }
  });

  it('creates a branch only after reserving a proposed mission action', async () => {
    const { reservationInsert, auditUpdate } = executeStack({ missionStatus: 'proposed' });
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'create_branch',
        idempotencyKey: 'branch-safe',
        payload: { branchName: 'mission/test', baseRef: 'main' },
      });

    expect(response.status).toBe(200);
    expect(reservationInsert).toHaveBeenCalled();
    expect(mockCreateBranch).toHaveBeenCalledWith('test-project', 'main', 'mission/test');
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'succeeded' }));
  });

  it('pins policy_snapshot.expectedHeadSha to the new branch head when create_branch executes — without this, the mission can never leave a permanently-null expectedHeadSha while sandboxed/in_review', async () => {
    executeStack({ missionStatus: 'proposed' });
    mockResolveRef.mockResolvedValue(EXPECTED_SHA);

    let updatedFields: Record<string, unknown> | null = null;
    const originalFrom = supabaseMock.from.getMockImplementation();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'missions') {
        return {
          select: () => ({
            eq: () => ({
              single: () => Promise.resolve({
                data: {
                  id: MISSION_ID,
                  project_id: PROJECT_ID,
                  status: 'proposed',
                  branch_ref: null,
                  policy_snapshot: { someExistingKey: 'preserved' },
                },
                error: null,
              }),
            }),
          }),
          update: (fields: Record<string, unknown>) => {
            updatedFields = fields;
            return twoEqUpdate();
          },
        };
      }
      return originalFrom!(table);
    });

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'create_branch',
        idempotencyKey: 'branch-pins-head',
        payload: { branchName: 'mission/test', baseRef: 'main' },
      });

    expect(response.status).toBe(200);
    expect(mockResolveRef).toHaveBeenCalledWith('test-project', 'mission/test');
    expect(updatedFields).toMatchObject({
      branch_ref: 'mission/test',
      status: 'sandboxed',
      policy_snapshot: { someExistingKey: 'preserved', expectedHeadSha: EXPECTED_SHA },
    });
    expect(response.body.result).toMatchObject({ expectedHeadSha: EXPECTED_SHA });
  });

  it('still creates the branch and warns, rather than failing the whole action, when the new head cannot be resolved', async () => {
    const { auditUpdate } = executeStack({ missionStatus: 'proposed' });
    mockResolveRef.mockRejectedValue(new Error('branch not found'));

    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/execute`)
      .set('Authorization', BEARER)
      .send({
        actionType: 'create_branch',
        idempotencyKey: 'branch-resolve-fails',
        payload: { branchName: 'mission/test', baseRef: 'main' },
      });

    expect(response.status).toBe(200);
    expect(mockCreateBranch).toHaveBeenCalled();
    expect(response.body.result.warnings).toEqual(
      expect.arrayContaining([expect.stringContaining('head commit could not be resolved')]),
    );
    expect(auditUpdate).toHaveBeenCalledWith(expect.objectContaining({ status: 'succeeded' }));
  });
});

describe('POST /:missionId/patch — founder read/write/edit on a sandbox branch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GITHUB_TOKEN = 'test-token';
    authSuccess();
  });

  interface MissionRowOptions {
    missionUpdateError?: { message: string } | null;
    onMissionUpdate?: (fields: Record<string, unknown>) => void;
  }

  function missionRow(overrides: Record<string, unknown> = {}, options: MissionRowOptions = {}) {
    return {
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({
            data: {
              id: MISSION_ID,
              project_id: PROJECT_ID,
              status: 'sandboxed',
              branch_ref: 'mission/test',
              policy_snapshot: { someExistingKey: 'preserved' },
              ...overrides,
            },
            error: null,
          }),
        }),
      }),
      update: (fields: Record<string, unknown>) => {
        options.onMissionUpdate?.(fields);
        return { eq: () => Promise.resolve({ error: options.missionUpdateError ?? null }) };
      },
    };
  }

  function projectRow() {
    return {
      select: () => ({
        eq: () => ({
          single: () => Promise.resolve({
            data: { id: PROJECT_ID, slug: 'test-project', repo_provider: 'github', repo_identifier: 'jussray/test-project' },
            error: null,
          }),
        }),
      }),
    };
  }

  function wireStandardTables(
    missionOverrides: Record<string, unknown> = {},
    projectEventInsert = vi.fn(() => Promise.resolve({ error: null })),
    missionRowOptions: MissionRowOptions = {},
  ) {
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') return missionRow(missionOverrides, missionRowOptions);
      if (table === 'projects') return projectRow();
      if (table === 'project_events') return { insert: projectEventInsert };
      // A patch reserves an idempotent execution before touching GitHub.
      // Keep this mock faithful to the Supabase select/insert/update chain.
      if (table === 'approval_executions') return {
        select: () => ({
          eq: () => ({
            maybeSingle: () => Promise.resolve({ data: null, error: null }),
          }),
        }),
        insert: () => ({
          select: () => ({
            single: () => Promise.resolve({ data: { id: EXECUTION_ID }, error: null }),
          }),
        }),
        update: () => twoEqUpdate(),
      };
      return {};
    });
    return { projectEventInsert };
  }

  it('rejects a missing message', async () => {
    wireStandardTables();
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ changes: [{ path: 'a.txt', content: 'hi' }] });
    expect(res.status).toBe(400);
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('rejects an empty changes array', async () => {
    wireStandardTables();
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', changes: [] });
    expect(res.status).toBe(400);
  });

  it('rejects a path-traversal attempt', async () => {
    wireStandardTables();
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', changes: [{ path: '../../etc/passwd', content: 'x' }] });
    expect(res.status).toBe(400);
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('rejects a non-delete change with no content', async () => {
    wireStandardTables();
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', changes: [{ path: 'a.txt' }] });
    expect(res.status).toBe(400);
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('refuses to patch a mission that has not been sandboxed yet', async () => {
    wireStandardTables({ status: 'proposed', branch_ref: null });
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', idempotencyKey: 'patch-test-key', changes: [{ path: 'a.txt', content: 'hi' }] });
    expect(res.status).toBe(409);
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('refuses to patch a mission that has already integrated (no editing after merge)', async () => {
    wireStandardTables({ status: 'integrated' });
    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', idempotencyKey: 'patch-test-key', changes: [{ path: 'a.txt', content: 'hi' }] });
    expect(res.status).toBe(409);
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('requires an idempotency key before any patch provider mutation', async () => {
    wireStandardTables();
    const response = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', changes: [{ path: 'src/example.ts', content: 'hello' }] });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('commits the patch to the mission branch and audits it — never touches base_ref', async () => {
    const { projectEventInsert } = wireStandardTables();
    mockCommitPatch.mockResolvedValue('deadbeef'.repeat(5));

    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({
        message: 'Fix the thing',
        idempotencyKey: 'patch-key-1',
        changes: [{ path: 'src/example.ts', content: 'export const x = 1;' }],
      });

    expect(res.status).toBe(201);
    // The provider write is reachable only through a completed idempotency reservation.
    expect(supabaseMock.from).toHaveBeenCalledWith('approval_executions');
    expect(mockCommitPatch).toHaveBeenCalledWith(
      'test-project',
      'mission/test',
      expect.objectContaining({ message: 'Fix the thing' }),
    );
    // The branch argument must be the mission's sandbox branch, never "main".
    expect(mockCommitPatch.mock.calls[0][1]).not.toBe('main');
    expect(projectEventInsert).toHaveBeenCalledWith(
      expect.objectContaining({ event_type: 'mission_patch_committed' }),
    );
  });


  it('applies a matching simulator receipt only through the founder-authenticated sandbox mission path', async () => {
    wireStandardTables({ policy_snapshot: { expectedHeadSha: EXPECTED_SHA, someExistingKey: 'preserved' } });
    const original = 'export const active = false;\\n';
    const changed = 'export const active = true;\\n';
    const digest = (value: string) => createHash('sha256').update(value).digest('hex');
    const receipt = {
      version: 'founder-os-virtual-workspace-edit-v1',
      status: 'staged',
      mode: 'in-memory-only',
      sourceClassification: 'repository-source',
      repository: 'jussray/test-project',
      branch: 'mission/test',
      sourceSha: EXPECTED_SHA,
      changes: [{ path: 'src/example.ts', beforeSha256: digest(original), afterSha256: digest(changed) }],
      providerCalls: false,
      filesystemWrites: false,
      sourceBranchWrites: false,
      externalExecutionAllowed: false,
    };
    mockResolveRef.mockResolvedValue(EXPECTED_SHA);
    mockReadFile.mockResolvedValue(original);
    mockCommitPatch.mockResolvedValue('deadbeef'.repeat(5));
    const res = await request(buildApp()).post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER).send({
        message: 'Apply one staged edit',
        idempotencyKey: 'simulator-patch-1',
        changes: [{ path: 'src/example.ts', content: changed }],
        stagedWorkspaceReceipt: receipt,
      });
    expect(res.status).toBe(201);
    expect(mockResolveRef).toHaveBeenCalledWith('test-project', 'mission/test');
    expect(mockReadFile).toHaveBeenCalledWith('test-project', 'mission/test', 'src/example.ts');
    expect(mockCommitPatch).toHaveBeenCalledWith(
      'test-project',
      'mission/test',
      expect.objectContaining({ expectedHeadSha: EXPECTED_SHA }),
    );
  });

  it('rejects a stale staged workspace before any commit is reserved', async () => {
    wireStandardTables({ policy_snapshot: { expectedHeadSha: EXPECTED_SHA } });
    mockResolveRef.mockResolvedValue('b'.repeat(40));
    mockReadFile.mockResolvedValue('old');
    const res = await request(buildApp()).post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER).send({
        message: 'Apply stale simulator edit',
        idempotencyKey: 'simulator-stale-patch',
        changes: [{ path: 'src/example.ts', content: 'new' }],
        stagedWorkspaceReceipt: {
          version: 'founder-os-virtual-workspace-edit-v1',
          status: 'staged',
          mode: 'in-memory-only',
      sourceClassification: 'repository-source',
          repository: 'jussray/test-project',
          branch: 'mission/test',
          sourceSha: EXPECTED_SHA,
          changes: [{
            path: 'src/example.ts',
            beforeSha256: createHash('sha256').update('old').digest('hex'),
            afterSha256: createHash('sha256').update('new').digest('hex'),
          }],
          providerCalls: false,
          filesystemWrites: false,
          sourceBranchWrites: false,
          externalExecutionAllowed: false,
        },
      });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('STAGED_WORKSPACE_PROOF_REJECTED');
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('rejects nonboolean staged delete flags before provider reads or commits', async () => {
    wireStandardTables({ policy_snapshot: { expectedHeadSha: EXPECTED_SHA } });
    for (const invalid of ['false', 0, 1, null, {}, []]) {
      const res = await request(buildApp()).post(`/approvals/${MISSION_ID}/patch`)
        .set('Authorization', BEARER).send({
          message: 'Reject unsafe deletion flag',
          idempotencyKey: 'reject-delete-flag-1',
          changes: [{ path: 'src/example.ts', content: 'safe replacement', delete: invalid }],
          stagedWorkspaceReceipt: {},
        });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('STAGED_WORKSPACE_UNSAFE_FILES');
    }
    expect(mockReadFile).not.toHaveBeenCalled();
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('rejects unsafe staged file paths before source reads or branch commits', async () => {
    wireStandardTables({ policy_snapshot: { expectedHeadSha: EXPECTED_SHA } });
    const res = await request(buildApp()).post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER).send({
        message: 'Attempt unsafe simulator edit',
        idempotencyKey: 'simulator-unsafe-patch',
        changes: [{ path: 'src/.env.local', content: 'secret' }],
        stagedWorkspaceReceipt: {},
      });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('STAGED_WORKSPACE_UNSAFE_FILES');
    expect(mockReadFile).not.toHaveBeenCalled();
    expect(mockCommitPatch).not.toHaveBeenCalled();
  });

  it('surfaces a provider failure as 502 without treating it as success', async () => {
    wireStandardTables();
    mockCommitPatch.mockRejectedValue(new Error('branch moved'));

    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', idempotencyKey: 'patch-provider-failure', changes: [{ path: 'a.txt', content: 'hi' }] });

    expect(res.status).toBe(502);
  });

  it('re-pins policy_snapshot.expectedHeadSha to the new commit — without this, CheckRunController silently orphans CI evidence for every commit after the first', async () => {
    let updatedFields: Record<string, unknown> | null = null;
    wireStandardTables({}, undefined, { onMissionUpdate: (fields) => { updatedFields = fields; } });
    const newHeadSha = 'deadbeef'.repeat(5);
    mockCommitPatch.mockResolvedValue(newHeadSha);

    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'Fix the thing', idempotencyKey: 'patch-key-2', changes: [{ path: 'src/example.ts', content: 'export const x = 1;' }] });

    expect(res.status).toBe(201);
    expect(res.body.warning).toBeUndefined();
    expect(updatedFields).toMatchObject({
      policy_snapshot: { someExistingKey: 'preserved', expectedHeadSha: newHeadSha },
    });
  });

  it('still returns success with a warning when the re-pin update fails, since the commit itself already succeeded', async () => {
    wireStandardTables({}, undefined, { missionUpdateError: { message: 'write conflict' } });
    mockCommitPatch.mockResolvedValue('deadbeef'.repeat(5));

    const res = await request(buildApp())
      .post(`/approvals/${MISSION_ID}/patch`)
      .set('Authorization', BEARER)
      .send({ message: 'edit', idempotencyKey: 'patch-key-3', changes: [{ path: 'a.txt', content: 'hi' }] });

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);
    expect(res.body.warning).toMatch(/could not be re-pinned/);
  });
});

describe('Codex proposal-only approval boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authSuccess();
    supabaseMock.from.mockImplementation((table:string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') return {select:()=>({eq:()=>({single:()=>Promise.resolve({data:{id:MISSION_ID,project_id:PROJECT_ID,status:'in_review',branch_ref:'mission/test',policy_snapshot:{source:'codex_pr_review', authority:'proposal_only', mutation_authorized:false}},error:null})})})};
      throw new Error('unexpected post-hold table '+table);
    });
  });
  it.each([
    ['run-proof-gate',{gateId:'merge',evidence:validEvidence}],
    ['execute',{actionType:'create_branch',idempotencyKey:'proposal-branch'}],
    ['execute',{actionType:'merge',idempotencyKey:'proposal-merge'}],
    ['patch',{message:'patch',changes:[{path:'src/example.ts',content:'example'}],idempotencyKey:'proposal-patch'}],
  ] as const)('holds %s before proof or repository mutation', async (suffix,body) => {
    const response=await request(buildApp()).post(`/approvals/${MISSION_ID}/${suffix}`).set('Authorization',BEARER).send(body);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CODEX_PROPOSAL_EVIDENCE_REQUIRED');
    expect(mockControllerRun).not.toHaveBeenCalled();
    expect(mockCreateBranch).not.toHaveBeenCalled();
    expect(mockCommitPatch).not.toHaveBeenCalled();
    expect(mockIntegrate).not.toHaveBeenCalled();
  });
});
