import { boundFounderRow } from './founderAuthFixture.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetUser, supabaseMock, mockControllerRun, mockAuditInsert } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  supabaseMock: { from: vi.fn() },
  mockControllerRun: vi.fn(),
  mockAuditInsert: vi.fn(),
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));

vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));

vi.mock('../../../controllers/ProjectController.js', () => ({
  ProjectController: class MockProjectController {
    run = mockControllerRun;
  },
}));

import express from 'express';
import request from 'supertest';
import { dashboardRouter } from '../dashboard.js';

const FOUNDER_EMAIL = 'founder@example.com';
const FOUNDER_USER_ID = 'user-uuid-001';
const BEARER = 'Bearer test-token';
const PROJECT_ID = 'project-uuid-001';
const PROJECT_SLUG = 'sekret-bip';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/dashboard', dashboardRouter);
  return app;
}

function authSuccess() {
  mockGetUser.mockResolvedValue({
    data: { user: { id: FOUNDER_USER_ID, email: FOUNDER_EMAIL, email_confirmed_at: '2026-11-15T00:00:00Z' } },
    error: null,
  });
}

function founderUsersRow() {
  return boundFounderRow(FOUNDER_EMAIL, FOUNDER_USER_ID);
}

const CONVERGED_RESULT = {
  status: 'converged' as const,
  observedChanges: [],
  proposedActions: [],
  evidenceIds: [],
  requiresApproval: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockControllerRun.mockResolvedValue(CONVERGED_RESULT);
  mockAuditInsert.mockResolvedValue({ error: null });
});

describe('dashboard router auth gate', () => {
  it('rejects requests with no bearer token', async () => {
    const app = buildApp();
    const res = await request(app).get('/dashboard/tasks');
    expect(res.status).toBe(401);
  });

  it('rejects requests from a non-allowlisted email', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') {
        return boundFounderRow('nonfounder@example.com', FOUNDER_USER_ID);
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app).get('/dashboard/tasks').set('Authorization', BEARER);
    expect(res.status).toBe(403);
  });
});

describe('GET /dashboard/signalloop-review-inbox', () => {
  it('rejects signed-out callers before reading the queue', async () => {
    const result = await request(buildApp()).get('/dashboard/signalloop-review-inbox');
    expect(result.status).toBe(401);
    expect(supabaseMock.from).not.toHaveBeenCalledWith('content_queue');
  });

  it('reads only unassigned SignalLoop review drafts and marks them non-authorizing', async () => {
    authSuccess();
    const item = { id: 'signalloop-example', platform: 'linkedin', caption: 'Review draft', status: 'DRAFT', status_note: 'Independent review required', updated_at: '2026-12-15T00:00:00Z' };
    const limit = vi.fn().mockResolvedValue({ data: [item], error: null });
    const order = vi.fn().mockReturnValue({ limit });
    const eqStatus = vi.fn().mockReturnValue({ order });
    const eqProject = vi.fn().mockReturnValue({ eq: eqStatus });
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'content_queue') return { select: () => ({ eq: eqProject }) };
      return {};
    });
    const result = await request(buildApp()).get('/dashboard/signalloop-review-inbox').set('Authorization', BEARER);
    expect(result.status).toBe(200);
    expect(eqProject).toHaveBeenCalledWith('project', 'signal-loop');
    expect(eqStatus).toHaveBeenCalledWith('status', 'DRAFT');
    expect(limit).toHaveBeenCalledWith(50);
    expect(result.headers['cache-control']).toBe('no-store');
    expect(result.body).toMatchObject({ schema: 'fcr/signalloop-review-inbox@1', items: [item], publication: 'not-authorized' });
  });
});

describe('GET /dashboard/tasks', () => {
  it('returns missions joined with project labels', async () => {
    authSuccess();
    const mission = {
      id: 'mission-1',
      project_id: PROJECT_ID,
      title: 'Ship the thing',
      description: null,
      status: 'in_review',
      risk_level: 'medium',
      builder_agent: 'claude-code',
      reviewer_agent: null,
      created_at: '2026-07-18T00:00:00.000Z',
      updated_at: '2026-07-18T01:00:00.000Z',
    };

    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') {
        return {
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: [mission], error: null }),
            }),
          }),
        };
      }
      if (table === 'projects') {
        return {
          select: () => ({
            in: () => Promise.resolve({
              data: [{ id: PROJECT_ID, slug: PROJECT_SLUG, name: "Se'kret Bip" }],
              error: null,
            }),
          }),
        };
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app).get('/dashboard/tasks').set('Authorization', BEARER);

    expect(res.status).toBe(200);
    expect(res.body.tasks).toHaveLength(1);
    expect(res.body.tasks[0].project).toEqual({ slug: PROJECT_SLUG, name: "Se'kret Bip" });
  });

  it('surfaces a query error as 500', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'missions') {
        return {
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: null, error: { message: 'db down' } }),
            }),
          }),
        };
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app).get('/dashboard/tasks').set('Authorization', BEARER);
    expect(res.status).toBe(500);
  });
});

describe('GET /dashboard/activity', () => {
  it('returns project_events joined with project labels', async () => {
    authSuccess();
    const event = {
      id: 'event-1',
      project_id: PROJECT_ID,
      event_type: 'project_read',
      severity: 'info',
      screen: 'control-room-api',
      metadata: {},
      created_at: '2026-07-18T02:00:00.000Z',
    };

    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'project_events') {
        return {
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({ data: [event], error: null }),
            }),
          }),
        };
      }
      if (table === 'projects') {
        return {
          select: () => ({
            in: () => Promise.resolve({
              data: [{ id: PROJECT_ID, slug: PROJECT_SLUG, name: "Se'kret Bip" }],
              error: null,
            }),
          }),
        };
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app).get('/dashboard/activity').set('Authorization', BEARER);

    expect(res.status).toBe(200);
    expect(res.body.activity).toHaveLength(1);
    expect(res.body.activity[0].project).toEqual({ slug: PROJECT_SLUG, name: "Se'kret Bip" });
  });
});

describe('POST /dashboard/manual-analysis', () => {
  it('rejects a request with no projectSlug', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      return {};
    });

    const app = buildApp();
    const res = await request(app)
      .post('/dashboard/manual-analysis')
      .set('Authorization', BEARER)
      .send({});
    expect(res.status).toBe(400);
    expect(mockControllerRun).not.toHaveBeenCalled();
  });

  it('returns 404 for an unregistered project slug', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'projects') {
        return {
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
          }),
        };
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app)
      .post('/dashboard/manual-analysis')
      .set('Authorization', BEARER)
      .send({ projectSlug: 'no-such-project' });
    expect(res.status).toBe(404);
    expect(mockControllerRun).not.toHaveBeenCalled();
  });

  it('runs ProjectController.run and audits the trigger on success', async () => {
    authSuccess();
    const insertCalls: unknown[] = [];

    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'projects') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () => Promise.resolve({
                data: { id: PROJECT_ID, slug: PROJECT_SLUG, name: "Se'kret Bip" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'project_events') {
        return {
          insert: (row: unknown) => {
            insertCalls.push(row);
            return mockAuditInsert();
          },
        };
      }
      return {};
    });

    const app = buildApp();
    const res = await request(app)
      .post('/dashboard/manual-analysis')
      .set('Authorization', BEARER)
      .send({ projectSlug: PROJECT_SLUG });

    expect(res.status).toBe(200);
    expect(mockControllerRun).toHaveBeenCalledWith({
      projectId: PROJECT_ID,
      controller: 'ProjectController',
      reason: 'founder_triggered',
    });
    expect(insertCalls).toHaveLength(1);
    expect(insertCalls[0]).toMatchObject({
      project_id: PROJECT_ID,
      event_type: 'manual_analysis_triggered',
      metadata: expect.objectContaining({ triggered_by: FOUNDER_EMAIL }),
    });
  });

  it('does not execute any GitHub mutation or accept an unauthenticated caller-supplied approval', async () => {
    // Regression guard for the bundle's unauthenticated execute-approved
    // pattern: manual-analysis must never take an "approval" payload or
    // call a GitHub execution path directly.
    const app = buildApp();
    const res = await request(app)
      .post('/dashboard/manual-analysis')
      .send({ approval: { status: 'approved', action_type: 'merge_pr' } });
    expect(res.status).toBe(401);
  });
});

describe('GET /dashboard/costs', () => {
  it('rejects unauthenticated requests', async () => {
    const res = await request(buildApp()).get('/dashboard/costs');
    expect(res.status).toBe(401);
  });

  it('rolls costs up by agent and computes a grand total', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'agent_costs') {
        return {
          select: () => ({
            order: () => ({
              limit: () => Promise.resolve({
                data: [
                  { id: 'c1', project_id: 'p1', agent_name: 'claude-code', provider: 'anthropic', input_tokens: 100, output_tokens: 50, cost_usd: 1.2 },
                  { id: 'c2', project_id: 'p1', agent_name: 'claude-code', provider: 'anthropic', input_tokens: 10, output_tokens: 5, cost_usd: 0.3 },
                  { id: 'c3', project_id: 'p1', agent_name: 'codex', provider: 'openai', input_tokens: 40, output_tokens: 20, cost_usd: 0.5 },
                ],
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'projects') {
        return {
          select: () => ({
            in: () => Promise.resolve({ data: [{ id: 'p1', slug: 'sekret-bip', name: "Se'kret Bip" }], error: null }),
          }),
        };
      }
      return {};
    });

    const res = await request(buildApp()).get('/dashboard/costs').set('Authorization', BEARER);
    expect(res.status).toBe(200);
    expect(res.body.totalUsd).toBeCloseTo(2.0);
    expect(res.body.byAgent).toEqual([
      expect.objectContaining({ agentName: 'claude-code', costUsd: expect.closeTo(1.5, 5) }),
      expect.objectContaining({ agentName: 'codex', costUsd: 0.5 }),
    ]);
  });
});

describe('GET /dashboard/jusspay-observations',()=>{
 it('requires a founder session',async()=>{
  expect((await request(buildApp()).get('/dashboard/jusspay-observations')).status).toBe(401);
 });
 it('returns an explicit unavailable state for failed ledger reads',async()=>{
  authSuccess();
  supabaseMock.from.mockImplementation((table:string)=>{
   if(table==='founder_users')return founderUsersRow();
   if(table==='projects'){const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:PROJECT_ID},error:null})};return q;}
   if(table==='provider_events'){const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:null,count:null,error:{message:'private fixture error'}})};return q;}
   return {};
  });
  const res=await request(buildApp()).get('/dashboard/jusspay-observations').set('Authorization',BEARER);
  expect(res.status).toBe(503);
  expect(res.body).toEqual({state:'unavailable',error:'receipt_ledger_unavailable'});
 });
 it('returns observed empty, not a fabricated revenue total',async()=>{
  authSuccess();
  supabaseMock.from.mockImplementation((table:string)=>{
   if(table==='founder_users')return founderUsersRow();
   if(table==='projects'){const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{id:PROJECT_ID},error:null})};return q;}
   if(table==='provider_events'){const q={select:()=>q,eq:()=>q,order:()=>q,limit:async()=>({data:[],count:0,error:null})};return q;}
   return {};
  });
  const res=await request(buildApp()).get('/dashboard/jusspay-observations').set('Authorization',BEARER);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({state:'no_observations',observedGrossMinor:null,netRevenueMinor:null,settlementVerified:false});
  expect(res.headers['cache-control']).toBe('no-store');
 });
});

describe('GET /dashboard/operations', () => {
  it('rejects unauthenticated provider reads', async () => {
    const response = await request(buildApp()).get('/dashboard/operations');
    expect(response.status).toBe(401);
  });
  it('returns a no-store operations contract to an authenticated founder', async () => {
    authSuccess();
    supabaseMock.from.mockImplementation((table:string) => table === 'founder_users' ? founderUsersRow() : {});
    const response = await request(buildApp()).get('/dashboard/operations').set('Authorization',BEARER);
    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    expect(response.body.schema).toBe('fcr/operations@1');
  });
});

describe('GET /dashboard/proof-engine for FCR', () => {
  it('shows a recorded source observation without certifying launch', async () => {
    authSuccess();
    const sha = 'a'.repeat(40);
    const slug = 'founder-control-room';
    const metadata = {
      id: 'github:main-head', provider: 'github', label: 'Canonical FCR main head', status: 'verified',
      evidence: ['commit:' + sha, 'repository:jussray/founder-control-room', 'ref:refs/heads/main'],
      checkedAt: new Date().toISOString(),
    };
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'founder_users') return founderUsersRow();
      if (table === 'projects') {
        const q = { select: () => q, eq: (column: string, value: string) => {
          expect([column, value]).toEqual(['slug', slug]); return q;
        }, maybeSingle: async () => ({ data: { id: PROJECT_ID, slug, name: 'Founder Control Room' }, error: null }) };
        return q;
      }
      if (table === 'project_events') {
        const filters: Array<[string, string]> = [];
        const q = { select: () => q, eq: (column: string, value: string) => {
          filters.push([column, value]); return q;
        }, order: () => q, limit: async () => {
          expect(filters).toEqual([['project_id', PROJECT_ID], ['event_type', 'proof_signal']]);
          return { data: [{ metadata }], error: null };
        } };
        return q;
      }
      return {};
    });
    const res = await request(buildApp()).get('/dashboard/proof-engine')
      .query({ projectSlug: slug }).set('Authorization', BEARER);
    expect(res.status).toBe(200);
    expect(res.body.project.slug).toBe(slug);
    expect(res.body.snapshot).toMatchObject({ score: 17, status: 'blocked' });
    expect(res.body.snapshot.signals).toContainEqual(expect.objectContaining({ id: 'github:main-head', status: 'verified' }));
  });
});
