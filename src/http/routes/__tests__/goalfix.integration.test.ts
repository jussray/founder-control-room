import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetUser, supabaseMock, providerMock, providerForProjectMock, auditInsertMock } = vi.hoisted(() => ({
  mockGetUser: vi.fn(),
  supabaseMock: { from: vi.fn() },
  providerMock: {
    getRef: vi.fn(),
    listVerificationSignals: vi.fn(),
    readFile: vi.fn(),
  },
  providerForProjectMock: vi.fn(),
  auditInsertMock: vi.fn(),
}));

vi.mock('../../../lib/supabaseAuthClient.js', () => ({
  supabaseAuth: { auth: { getUser: mockGetUser } },
}));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));
vi.mock('../../../providers/providerFactory.js', () => ({
  providerForProject: providerForProjectMock,
}));

import express from 'express';
import request from 'supertest';
import { goalfixRouter } from '../goalfix.js';

const FOUNDER_EMAIL = 'founder@example.com';
const BEARER = 'Bearer test-token';
const SHA = 'abc123abc123abc123abc123abc123abc123abcd';
const OLD_SHA = 'def456def456def456def456def456def456def4';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.use('/goalfix', goalfixRouter);
  return app;
}

function founderUsersRow() {
  let requestedUserId = '';
  const query = {
    eq: (field: string, value: unknown) => {
      if (field === 'user_id') requestedUserId = String(value);
      return query;
    },
    maybeSingle: () => Promise.resolve({
      data: requestedUserId === 'founder-user-1'
        ? { user_id: 'founder-user-1' } : null,
      error: null,
    }),
  };
  return { select: () => query };
}

function projectsRow() {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: () => Promise.resolve({
          data: {
            id: 'project-1',
            slug: 'sekret-bip',
            name: "Se'kret Bip",
            repo_provider: 'github',
            repo_identifier: 'jussray/Sekret-Bip',
          },
          error: null,
        }),
      }),
    }),
  };
}

function validPayload() {
  return {
    projectSlug: 'sekret-bip',
    targetRef: 'main',
    desiredOutcome: 'Keep the public welcome available before login.',
    resolvedIntent: 'Keep the public welcome available before login.',
    constraints: ['Do not weaken protected route guards.'],
    firstFilesOrLogs: ['app/_layout.tsx', 'Playwright artifact'],
    expectedVerificationNames: ['Typecheck', 'Playwright'],
    stopCondition: 'Stop after every named exact-head check has completed.',
  };
}

function founderSession() {
  mockGetUser.mockResolvedValue({
    data: { user: { id: 'founder-user-1', email: FOUNDER_EMAIL, email_confirmed_at: '2026-11-15T00:00:00Z' } },
    error: null,
  });
}

function verificationAttempt(
  verificationName: string,
  commitSha: string,
  result: 'passed' | 'failed' | 'blocked' | 'incomplete',
) {
  return {
    approach: `Inspect ${verificationName} at ${commitSha}`,
    failureSignature: `verification:${verificationName.toLowerCase()}`,
    filesTouched: [],
    verificationName,
    commitSha,
    result,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  providerForProjectMock.mockReturnValue(providerMock);
  providerMock.getRef.mockResolvedValue({ name: 'main', commitSha: SHA });
  providerMock.readFile.mockReset();
  providerMock.listVerificationSignals.mockResolvedValue([
    { id: 'check-1', name: 'Typecheck', status: 'passed', commitSha: SHA, provider: 'github' },
    { id: 'check-2', name: 'Playwright', status: 'passed', commitSha: SHA, provider: 'github' },
  ]);
  auditInsertMock.mockResolvedValue({ error: null });
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'founder_users') return founderUsersRow();
    if (table === 'projects') return projectsRow();
    if (table === 'project_events') return { insert: auditInsertMock };
    return {};
  });
});

describe('POST /goalfix/inspect', () => {
  it('rejects requests without a founder session before repository access', async () => {
    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .send(validPayload());

    expect(response.status).toBe(401);
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(providerMock.readFile).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('rejects malformed goal input without touching the provider', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({ ...validPayload(), projectSlug: '../unsafe', desiredOutcome: '' });

    expect(response.status).toBe(400);
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('rejects an empty required proof set before repository access', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({ ...validPayload(), expectedVerificationNames: [] });

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('at least one required check name');
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('blocks nonempty raw-only intent before project or provider access', async () => {
    founderSession();
    const { resolvedIntent: _resolvedIntent, ...rawOnlyPayload } = validPayload();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({ ...rawOnlyPayload, desiredOutcome: 'cont the skill thing' });

    expect(response.status).toBe(409);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      code: 'GOALFIX_RUNTIME_BLOCKED',
      skillRuntime: {
        mayProceed: false,
        intent: {
          raw: 'cont the skill thing',
          resolved: 'cont the skill thing',
          confidence: 'low',
          confirmed: false,
        },
      },
    });
    expect(response.body.error).toContain('Resolve the founder intent');
    expect(supabaseMock.from).not.toHaveBeenCalledWith('projects');
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('blocks assumptions-only intent before project or provider access', async () => {
    founderSession();
    const { resolvedIntent: _resolvedIntent, ...rawOnlyPayload } = validPayload();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...rawOnlyPayload,
        desiredOutcome: 'cont the skill thing',
        intentAssumptions: ['The referenced skill is the uploaded Lean Build Suite.'],
      });

    expect(response.status).toBe(409);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      code: 'GOALFIX_RUNTIME_BLOCKED',
      skillRuntime: {
        mayProceed: false,
        intent: {
          raw: 'cont the skill thing',
          resolved: 'cont the skill thing',
          confidence: 'low',
          confirmed: false,
          assumptions: ['The referenced skill is the uploaded Lean Build Suite.'],
        },
      },
    });
    expect(response.body.error).toContain('Resolve the founder intent');
    expect(supabaseMock.from).not.toHaveBeenCalledWith('projects');
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('blocks missing stop conditions before project or provider access', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({ ...validPayload(), stopCondition: '' });

    expect(response.status).toBe(409);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      code: 'GOALFIX_RUNTIME_BLOCKED',
      skillRuntime: {
        version: 'goalfix-skill-runtime-v1',
        mayProceed: false,
        scope: { stopCondition: '' },
      },
    });
    expect(response.body.error).toContain('Define a concrete stop condition');
    expect(supabaseMock.from).not.toHaveBeenCalledWith('projects');
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(auditInsertMock).not.toHaveBeenCalled();
  });

  it('blocks repeated failures only when the refreshed exact-head check remains failed', async () => {
    founderSession();
    providerMock.listVerificationSignals.mockResolvedValueOnce([
      { id: 'check-1', name: 'Typecheck', status: 'passed', commitSha: SHA, provider: 'github' },
      { id: 'check-2', name: 'Playwright', status: 'failed', commitSha: SHA, provider: 'github' },
    ]);

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...validPayload(),
        attempts: [
          verificationAttempt('Playwright', SHA, 'failed'),
          verificationAttempt('Playwright', SHA, 'failed'),
        ],
      });

    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      code: 'GOALFIX_RUNTIME_BLOCKED',
      target: { name: 'main', commitSha: SHA },
      skillRuntime: {
        mayProceed: false,
        stagnation: {
          stagnant: true,
          repeatedFailureSignature: 'verification:playwright',
          matchingAttempts: 2,
        },
      },
    });
    expect(response.body.error).toContain('Stop retrying the same path');
    expect(providerForProjectMock).toHaveBeenCalledTimes(1);
    expect(providerMock.getRef).toHaveBeenCalledWith('sekret-bip', 'main');
    expect(providerMock.listVerificationSignals).toHaveBeenCalledWith('sekret-bip', SHA);
    expect(auditInsertMock).toHaveBeenCalledTimes(1);
    expect(auditInsertMock.mock.calls[0]?.[0]).toMatchObject({
      event_type: 'goalfix_inspection_failed',
      severity: 'error',
      metadata: {
        stage: 'completed',
        target_sha: SHA,
        readiness: 'blocked',
        exact_head_signal_count: 2,
      },
    });
  });

  it('ignores failures from an older commit when a moving ref advances', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...validPayload(),
        attempts: [
          verificationAttempt('Playwright', OLD_SHA, 'failed'),
          verificationAttempt('Playwright', OLD_SHA, 'failed'),
        ],
      });

    expect(response.status).toBe(200);
    expect(providerMock.getRef).toHaveBeenCalledWith('sekret-bip', 'main');
    expect(providerMock.listVerificationSignals).toHaveBeenCalledWith('sekret-bip', SHA);
    expect(response.body.skillRuntime.stagnation.stagnant).toBe(false);
  });

  it('does not block while required exact-head checks remain incomplete', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...validPayload(),
        attempts: [
          verificationAttempt('Playwright', SHA, 'incomplete'),
          verificationAttempt('Playwright', SHA, 'incomplete'),
        ],
      });

    expect(response.status).toBe(200);
    expect(providerMock.listVerificationSignals).toHaveBeenCalledWith('sekret-bip', SHA);
    expect(response.body.skillRuntime.stagnation.stagnant).toBe(false);
  });

  it('ignores exact-head attempts for checks outside the named required proof set', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...validPayload(),
        attempts: [
          verificationAttempt('Unrelated Lint', SHA, 'failed'),
          verificationAttempt('Unrelated Lint', SHA, 'failed'),
        ],
      });

    expect(response.status).toBe(200);
    expect(providerMock.listVerificationSignals).toHaveBeenCalledWith('sekret-bip', SHA);
    expect(response.body.skillRuntime.stagnation.stagnant).toBe(false);
  });

  it('returns an exact-head, read-only founder report after a sanitized audit persists', async () => {
    founderSession();

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send({
        ...validPayload(),
        maxInitialReads: 1,
        resolvedIntent: 'Preserve the public welcome while keeping protected routes guarded.',
        intentAssumptions: ['The public welcome is the current founder priority.'],
        artifactSha256: 'a'.repeat(64),
        artifactSourceName: 'lean-build-suite.zip',
      });

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(providerMock.getRef).toHaveBeenCalledWith('sekret-bip', 'main');
    expect(providerMock.listVerificationSignals).toHaveBeenCalledWith('sekret-bip', SHA);
    expect(auditInsertMock).toHaveBeenCalledTimes(1);
    const audit = auditInsertMock.mock.calls[0]?.[0];
    expect(audit).toMatchObject({
      project_id: 'project-1',
      event_type: 'goalfix_inspection_completed',
      severity: 'info',
      screen: 'control-room-goalfix',
      metadata: {
        route: 'POST /goalfix/inspect',
        actor: 'founder',
        founder_user_id: 'founder-user-1',
        stage: 'completed',
        requested_ref: 'main',
        target_ref: 'main',
        target_sha: SHA,
        readiness: 'ready_for_founder_decision',
        exact_head_signal_count: 2,
        expected_signal_count: 2,
        error_class: null,
        skill: 'goalfix',
        skill_runtime: 'goalfix-skill-runtime-v1',
      },
    });
    expect(JSON.stringify(audit)).not.toContain('Keep the public welcome available before login.');
    expect(JSON.stringify(audit)).not.toContain('Typecheck');
    expect(JSON.stringify(audit)).not.toContain('lean-build-suite.zip');
    expect(response.body).toMatchObject({
      version: 'goalfix-v1',
      readiness: 'ready_for_founder_decision',
      routing: { skill: 'goalfix', connectorAction: 'repository.read' },
      authority: {
        level: 'L1',
        mode: 'read-only',
        mutationAllowed: false,
        requiresExplicitApprovalForMutation: true,
      },
      project: { repository: 'jussray/Sekret-Bip' },
      target: { name: 'main', commitSha: SHA },
      goal: {
        desiredOutcome: 'Preserve the public welcome while keeping protected routes guarded.',
        firstFilesOrLogs: ['app/_layout.tsx'],
        expectedVerificationNames: ['Typecheck', 'Playwright'],
      },
      skillRuntime: {
        version: 'goalfix-skill-runtime-v1',
        mayProceed: true,
        intent: {
          raw: 'Keep the public welcome available before login.',
          resolved: 'Preserve the public welcome while keeping protected routes guarded.',
          confidence: 'medium',
          assumptions: ['The public welcome is the current founder priority.'],
          confirmed: true,
        },
        scope: {
          firstFilesOrLogs: ['app/_layout.tsx'],
          maxInitialReads: 1,
          stopCondition: 'Stop after every named exact-head check has completed.',
        },
        provenance: {
          artifactSha256: 'a'.repeat(64),
          sourceName: 'lean-build-suite.zip',
        },
      },
    });
  });

  it('fails closed when the sanitized completion audit cannot persist', async () => {
    founderSession();
    auditInsertMock.mockResolvedValue({ error: { message: 'audit unavailable' } });

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send(validPayload());

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: 'Goalfix access audit persistence failed',
      code: 'AUDIT_PERSISTENCE_FAILED',
    });
  });

  it('audits a ref-resolution failure and returns only bounded recovery evidence', async () => {
    founderSession();
    providerMock.getRef.mockRejectedValue(new Error('provider unavailable'));

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send(validPayload());

    expect(response.status).toBe(502);
    expect(response.body).toMatchObject({
      error: 'Unable to inspect repository evidence; see the bounded recovery gate.',
      code: 'GOALFIX_INSPECTION_FAILED',
      recovery: {
        status: 'recovery_required', category: 'missing_evidence', repository: 'jussray/Sekret-Bip',
        head_sha: null, action: 'inspect', stage: 'resolve_ref', effect: 'unknown',
        evidence_class: 'UNVERIFIED_FAILURE', audit_write_acknowledged: true, audit_readback_verified: false,
        next_gate: 'exact_repository_ref_readback', retryable: false,
        alternate_attempted: false, execution_authorized: false, provider_mutation_authorized: false,
      },
    });
    expect(auditInsertMock).toHaveBeenCalledTimes(1);
    const audit = auditInsertMock.mock.calls[0]?.[0];
    expect(audit).toMatchObject({
      event_type: 'goalfix_inspection_failed',
      severity: 'error',
      metadata: {
        stage: 'resolve_ref',
        requested_ref: 'main',
        target_ref: null,
        target_sha: null,
        expected_signal_count: 2,
        error_class: 'Error',
      },
    });
    expect(JSON.stringify(audit)).not.toContain('provider unavailable');
    expect(JSON.stringify(response.body)).not.toContain('provider unavailable');
    expect(response.body.recovery.evidence_ref).toBe(audit.source_event_id);
    expect(response.body.recovery.attempt_trace).toEqual([{ stage: 'resolve_ref', outcome: 'failed', evidence_ref: audit.source_event_id }]);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(providerMock.getRef).toHaveBeenCalledOnce();
  });

  it('audits a verification-signal failure with the already resolved exact head', async () => {
    founderSession();
    providerMock.listVerificationSignals.mockRejectedValue(new Error('checks unavailable'));

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send(validPayload());

    expect(response.status).toBe(502);
    expect(auditInsertMock).toHaveBeenCalledTimes(1);
    const audit = auditInsertMock.mock.calls[0]?.[0];
    expect(audit).toMatchObject({
      event_type: 'goalfix_inspection_failed',
      severity: 'error',
      metadata: {
        stage: 'list_verification_signals',
        requested_ref: 'main',
        target_ref: 'main',
        target_sha: SHA,
        expected_signal_count: 2,
        error_class: 'Error',
      },
    });
    expect(JSON.stringify(audit)).not.toContain('checks unavailable');
    expect(response.body.recovery).toMatchObject({ stage: 'list_verification_signals', head_sha: SHA, evidence_ref: audit.source_event_id, next_gate: 'exact_head_check_readback', retryable: false });
    expect(providerMock.listVerificationSignals).toHaveBeenCalledOnce();
  });

  it('fails closed when a provider-failure audit cannot persist', async () => {
    founderSession();
    providerMock.listVerificationSignals.mockRejectedValue(new Error('checks unavailable'));
    auditInsertMock.mockResolvedValue({ error: { message: 'audit unavailable' } });

    const response = await request(buildApp())
      .post('/goalfix/inspect')
      .set('Authorization', BEARER)
      .send(validPayload());

    expect(response.status).toBe(500);
    expect(response.body).toMatchObject({
      error: 'Goalfix access audit persistence failed',
      code: 'AUDIT_PERSISTENCE_FAILED',
      recovery: { status: 'recovery_required', evidence_ref: null, audit_write_acknowledged: false, next_gate: 'access_audit_persistence', retryable: false },
    });
  });

  it('does not leak provider-controlled error names or escalate a factory failure', async () => {
    founderSession();
    const error = new Error('SYNTHETIC_PRIVATE_MESSAGE');
    error.name = 'SYNTHETIC_PRIVATE_NAME';
    providerForProjectMock.mockImplementationOnce(() => { throw error; });
    const response = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
    expect(response.status).toBe(502);
    expect(response.body.recovery).toMatchObject({ category: 'tool_unavailable', head_sha: null, next_gate: 'canonical_read_adapter_available', retryable: false });
    expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_PRIVATE');
    const audit = auditInsertMock.mock.calls[0]?.[0];
    expect(audit.metadata.error_class).toBe('ProviderError');
    expect(JSON.stringify(audit)).not.toContain('SYNTHETIC_PRIVATE');
    expect(providerMock.getRef).not.toHaveBeenCalled();
    expect(providerForProjectMock).toHaveBeenCalledOnce();
  });

  it('fails closed if the audit provider throws instead of returning an error', async () => {
    founderSession();
    providerMock.getRef.mockRejectedValue(new Error('unavailable'));
    auditInsertMock.mockRejectedValue(new Error('SYNTHETIC_PRIVATE_AUDIT'));
    const response = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
    expect(response.status).toBe(500);
    expect(response.body.recovery).toMatchObject({ evidence_ref: null, audit_write_acknowledged: false, execution_authorized: false, next_gate: 'access_audit_persistence' });
    expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_PRIVATE');
  });
  it('reads provider error name exactly once and contains hostile instanceof traps', async () => {
    founderSession();
    let reads = 0;
    const changing = new Error('synthetic');
    Object.defineProperty(changing, 'name', { get: () => ++reads === 1 ? 'Error' : 'SYNTHETIC_PRIVATE_GETTER' });
    providerMock.getRef.mockRejectedValueOnce(changing);
    const one = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
    expect(one.status).toBe(502);
    expect(reads).toBe(1);
    expect(auditInsertMock.mock.calls[0]?.[0].metadata.error_class).toBe('Error');
    const proxy = new Proxy({}, { getPrototypeOf() { throw new Error('SYNTHETIC_PRIVATE_PROXY'); } });
    providerMock.getRef.mockRejectedValueOnce(proxy);
    const two = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
    expect(two.status).toBe(502);
    expect(auditInsertMock.mock.calls[1]?.[0].metadata.error_class).toBe('ProviderError');
    expect(JSON.stringify([one.body,two.body,auditInsertMock.mock.calls])).not.toContain('SYNTHETIC_PRIVATE');
  });

  it('redacts project registry failure without fabricating project audit or provider access', async () => {
    founderSession();
    for (const throws of [false,true]) {
      supabaseMock.from.mockImplementation((table: string) => {
        if (table === 'founder_users') return founderUsersRow();
        if (table === 'projects') return { select: () => ({ eq: () => ({ maybeSingle: async () => {
          if(throws) throw new Error('SYNTHETIC_PRIVATE_REGISTRY');
          return {data:null,error:{message:'SYNTHETIC_PRIVATE_REGISTRY'}};
        } }) }) };
        return {};
      });
      const response = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
      expect(response.status).toBe(500);
      expect(response.body).toMatchObject({code:'GOALFIX_PROJECT_REGISTRY_UNAVAILABLE',recovery:{status:'recovery_required',repository:null,head_sha:null,evidence_ref:null,audit_write_acknowledged:false,next_gate:'project_registry_readback',retryable:false}});
      expect(JSON.stringify(response.body)).not.toContain('SYNTHETIC_PRIVATE');
      expect(providerForProjectMock).not.toHaveBeenCalled();
      expect(auditInsertMock).not.toHaveBeenCalled();
    }
  });

  it('does not query checks or persist raw malformed provider reference metadata', async () => {
    founderSession();
    const bad = [
      null, [], {}, {name:'main',commitSha:'SYNTHETIC_PRIVATE_SHA'},
      {name:'SYNTHETIC_PRIVATE_REF',commitSha:SHA},
      {name:'main',commitSha:{toString:()=>SHA}},
      {name:'main',commitSha:'a'.repeat(39)}, {name:'main',commitSha:'a'.repeat(41)},
      {name:'main',commitSha:'g'.repeat(40)},
      Object.defineProperty({name:'main'},'commitSha',{get(){throw Error('SYNTHETIC_PRIVATE_GETTER');}}),
      new Proxy({}, {getOwnPropertyDescriptor(){throw Error('SYNTHETIC_PRIVATE_PROXY');}}),
    ];
    for (const target of bad) {
      providerMock.getRef.mockResolvedValueOnce(target);
      const response = await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
      expect(response.status).toBe(502);
      expect(response.body.recovery).toMatchObject({stage:'resolve_ref',head_sha:null,next_gate:'exact_repository_ref_readback',retryable:false});
      const audit=auditInsertMock.mock.lastCall?.[0];
      expect(audit.metadata).toMatchObject({target_ref:null,target_sha:null});
      expect(JSON.stringify([audit,response.body])).not.toContain('SYNTHETIC_PRIVATE');
    }
    expect(providerMock.listVerificationSignals).not.toHaveBeenCalled();
  });

  it('binds literal requested SHA to itself and snapshots the resolved ref before later awaits', async () => {
    founderSession();
    providerMock.getRef.mockResolvedValueOnce({name:SHA,commitSha:OLD_SHA});
    const mismatch=await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send({...validPayload(),targetRef:SHA});
    expect(mismatch.status).toBe(502);
    expect(providerMock.listVerificationSignals).not.toHaveBeenCalled();
    const mutable={name:'main',commitSha:SHA,committedAt:'SYNTHETIC_PRIVATE_TIME'};
    providerMock.getRef.mockResolvedValueOnce(mutable);
    providerMock.listVerificationSignals.mockImplementationOnce(async (_project,sha)=>{
      expect(sha).toBe(SHA);mutable.name='SYNTHETIC_PRIVATE_REF';mutable.commitSha=OLD_SHA;
      throw Error('fixture read failed');
    });
    const response=await request(buildApp()).post('/goalfix/inspect').set('Authorization', BEARER).send(validPayload());
    expect(response.status).toBe(502);
    expect(response.body.recovery).toMatchObject({stage:'list_verification_signals',head_sha:SHA});
    expect(auditInsertMock.mock.lastCall?.[0].metadata).toMatchObject({target_ref:'main',target_sha:SHA});
    expect(JSON.stringify([response.body,auditInsertMock.mock.calls])).not.toContain('SYNTHETIC_PRIVATE');
  });

  it('discovers actual registered method presence without equating it with permission, and classifies reported provider status conservatively',async()=>{
    founderSession();
    for(const [status,expected] of [[404,'not_found_or_denied'],[403,'denied_or_rate_limited'],[429,'rate_limited']] as const){
      providerMock.getRef.mockRejectedValueOnce(Object.assign(new Error('SYNTHETIC_PRIVATE'),{status}));
      const r=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
      expect(r.status).toBe(502);
      expect(r.body.capabilityDiscovery).toMatchObject({provider:'github',adapter:'registered',getRef:'present',listVerificationSignals:'present',refRead:expected,checksRead:'not_attempted',permissions_verified:false,execution_authorized:false,provider_mutation_authorized:false});
      expect(r.body.capabilityDiscovery.receipt_sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(JSON.stringify(r.body)).not.toContain('SYNTHETIC_PRIVATE');
    }
    expect(providerMock.listVerificationSignals).not.toHaveBeenCalled();
    const ok=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
    expect(ok.status).toBe(200);
    expect(ok.body.capabilityDiscovery).toMatchObject({refRead:'validated_ref',checksRead:'returned_unverified',head_sha:SHA,permissions_verified:false,independent_evidence_verified:false});
  });

  it('does not invoke discovered accessor or arbitrary alternative adapter methods',async()=>{
    founderSession();
    const getter=vi.fn(()=>providerMock.getRef);
    const other=vi.fn();
    providerForProjectMock.mockReturnValueOnce(Object.defineProperty({listVerificationSignals:providerMock.listVerificationSignals,other},'getRef',{get:getter}));
    const r=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
    expect(r.status).toBe(502);
    expect(r.body.capabilityDiscovery).toMatchObject({provider:'github',getRef:'unverified',listVerificationSignals:'present',refRead:'not_attempted',checksRead:'not_attempted'});
    expect(getter).not.toHaveBeenCalled();expect(other).not.toHaveBeenCalled();expect(providerMock.listVerificationSignals).not.toHaveBeenCalled();
  });

  it('reads mutable exact prior failure only as presentation context and always observes fresh scope',async()=>{
    founderSession();
    providerMock.listVerificationSignals.mockRejectedValueOnce(new Error('fixture'));
    const first=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
    expect(first.status).toBe(502);
    const stored=auditInsertMock.mock.lastCall?.[0];const id=first.body.recovery.evidence_ref;
    expect(id).toBe(stored.source_event_id);
    const eq=vi.fn();let query= {eq,maybeSingle:vi.fn(async()=>({error:null,data:{...stored,created_at:new Date(Date.now()-1000).toISOString()}}))};eq.mockReturnValue(query);
    supabaseMock.from.mockImplementation((table:string)=>table==='founder_users'?founderUsersRow():table==='projects'?projectsRow():table==='project_events'?{insert:auditInsertMock,select:()=>query}:{});
    providerMock.listVerificationSignals.mockRejectedValueOnce(new Error('fixture'));
    const second=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send({...validPayload(),recoveryEvidenceRef:id});
    expect(second.status).toBe(502);
    expect(second.body).toMatchObject({code:'GOALFIX_INSPECTION_FAILED',recovery:{repeat_notification:true,prior_history_mutable:true,current_read_attempted:true,audit_readback_verified:false,audit_write_acknowledged:true,retryable:false},capabilityDiscovery:{refRead:'validated_ref',checksRead:'failed_unverified',priorContext:'recent_mutable_history',permissions_verified:false}});
    expect(second.body.recovery.evidence_ref).not.toBe(id);
    expect(eq).toHaveBeenCalledWith('project_id','project-1');expect(eq).toHaveBeenCalledWith('source_event_id',id);
    expect(providerMock.getRef).toHaveBeenCalledTimes(2);expect(providerMock.listVerificationSignals).toHaveBeenCalledTimes(2);expect(auditInsertMock).toHaveBeenCalledTimes(2);
    expect(second.body.recovery.evidence_ref).toBe(auditInsertMock.mock.lastCall?.[0].source_event_id);
    expect(auditInsertMock.mock.lastCall?.[0]).toMatchObject({event_type:'goalfix_inspection_failed',metadata:{recovery_read_outcome:'failed_unverified',target_sha:SHA}});
    // A changed exact head is not suppressed, even with the former receipt.
    providerMock.getRef.mockResolvedValueOnce({name:'main',commitSha:OLD_SHA});
    const third=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send({...validPayload(),recoveryEvidenceRef:id});
    expect(third.status).toBe(200);
    expect(providerMock.listVerificationSignals).toHaveBeenLastCalledWith('sekret-bip',OLD_SHA);
  });

  it('does not suppress stale, foreign-actor, changed-scope or unreadable mutable history',async()=>{
    founderSession();
    providerMock.listVerificationSignals.mockRejectedValueOnce(new Error('fixture'));
    const first=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
    const stored=auditInsertMock.mock.lastCall?.[0],id=first.body.recovery.evidence_ref;
    const eq=vi.fn();let row={...stored,created_at:new Date(Date.now()-1000).toISOString()};let error:null|object=null;
    const query={eq,maybeSingle:vi.fn(async()=>({error,data:row}))};eq.mockReturnValue(query);
    supabaseMock.from.mockImplementation((table:string)=>table==='founder_users'?founderUsersRow():table==='projects'?projectsRow():table==='project_events'?{insert:auditInsertMock,select:()=>query}:{});
    for(const change of [
      {...row,created_at:new Date(Date.now()-61_000).toISOString()},
      {...row,metadata:{...row.metadata,founder_user_id:'other-actor'}},
      {...row,metadata:{...row.metadata,recovery_scope:'a'.repeat(64)}},
    ]){
      row=change;
      const next=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send({...validPayload(),recoveryEvidenceRef:id});
      expect(next.status).toBe(200);
    }
    expect(providerMock.listVerificationSignals).toHaveBeenCalledTimes(4);
    error={message:'SYNTHETIC_PRIVATE'};
    const blocked=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send({...validPayload(),recoveryEvidenceRef:id});
    expect(blocked.status).toBe(200);expect(blocked.body.capabilityDiscovery).toMatchObject({priorContext:'unavailable',checksRead:'returned_unverified',permissions_verified:false});
    expect(providerMock.listVerificationSignals).toHaveBeenCalledTimes(5);
    expect(JSON.stringify(blocked.body)).not.toContain('SYNTHETIC_PRIVATE');
  });

});
describe('GoalFix registered incident triage preview',()=>{
  function chiefRegistry(repo='jussray/chief-ai-machine'){
    supabaseMock.from.mockImplementation((table:string)=>{
      if(table==='founder_users')return founderUsersRow();
      if(table==='projects')return {select:()=>({eq:()=>({maybeSingle:()=>Promise.resolve({
        data:{id:'project-1',slug:'chief-ai-machine',name:'Chief',repo_provider:'github',repo_identifier:repo},error:null
      })})})};
      if(table==='project_events')return {insert:auditInsertMock};
      return {};
    });
  }
  function chiefManifest(){
    return {schemaVersion:'fcr.incident-triage/v2',product:'chief',checks:[
      {checkId:'chief.auth.integrity',product:'chief',priority:'P0',evidenceKind:'runtime',failAction:'kill-switch',retryLimit:1,dependsOn:[],
        description:'Authentication boundary',validationRule:{type:'http',endpoint:'registered:chief.auth.integrity',expected:'Authenticated identity and unauthorized denial match the current runtime contract'},lastRun:null,lastResult:'pending'},
      {checkId:'chief.hallucination.drift',product:'chief',priority:'P1',evidenceKind:'evaluation',failAction:'alert',retryLimit:3,dependsOn:['chief.auth.integrity'],
        description:'Reviewed evaluation',validationRule:{type:'logic',endpoint:'registered:chief.hallucination.drift',expected:'Current evaluation passes the approved factuality threshold'},lastRun:null,lastResult:'pending'},
      {checkId:'chief.signal.loop',product:'chief',priority:'P1',evidenceKind:'runtime',failAction:'auto-retry',retryLimit:3,dependsOn:['chief.auth.integrity'],
        description:'Signal evidence',validationRule:{type:'logic',endpoint:'registered:chief.signal.loop',expected:'Current signal loop completes with an exact evidence receipt'},lastRun:null,lastResult:'pending'},
    ]};
  }
  const chiefRequest=()=>request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER)
    .send({...validPayload(),projectSlug:'chief-ai-machine',manifestPath:'caller-controlled-do-not-read',incidentObservations:[{result:'PASS'}]});
  it('reads one fixed manifest at the exact resolved head and returns only a nonauthorizing preview',async()=>{
    founderSession();chiefRegistry();
    providerMock.readFile.mockResolvedValueOnce(JSON.stringify(chiefManifest()));
    const response=await chiefRequest();
    expect(response.status).toBe(200);
    expect(providerMock.readFile).toHaveBeenCalledExactlyOnceWith('chief-ai-machine',SHA,'.control-room/incident-triage.v2.json');
    expect(response.headers['cache-control']).toBe('no-store');
    const triage=response.body.incidentTriage;
    expect(triage).toMatchObject({status:'preview',schemaVersion:'fcr.incident-triage/v2',product:'chief',headSha:SHA,
      manifestSourceVerified:false,executionAllowed:false,mutationAuthorized:false,retryAuthorized:false,killSwitchAuthorized:false,founderApprovalGranted:false});
    expect(triage.checks).toHaveLength(3);
    expect(triage.checks.every((row:{lastResult:string})=>row.lastResult==='UNKNOWN')).toBe(true);
    expect(triage.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({checkId:'chief.auth.integrity',declaredFailAction:'kill-switch',lastResult:'UNKNOWN'}),
      expect.objectContaining({checkId:'chief.signal.loop',declaredFailAction:'auto-retry',blockedBy:['chief.auth.integrity']}),
    ]));
    expect(JSON.stringify(response.body)).not.toContain('caller-controlled-do-not-read');
    expect(auditInsertMock.mock.calls[0]?.[0].metadata.incident_triage_status).toBe('preview');
    expect(JSON.stringify(auditInsertMock.mock.calls[0]?.[0])).not.toContain('Authentication boundary');
  });
  it('does not probe unsupported or mismatched registered products',async()=>{
    founderSession();
    const unsupported=await request(buildApp()).post('/goalfix/inspect').set('Authorization',BEARER).send(validPayload());
    expect(unsupported.status).toBe(200);
    expect(unsupported.body.incidentTriage).toMatchObject({status:'not_registered',manifestSourceVerified:false});
    expect(providerMock.readFile).not.toHaveBeenCalled();
    providerForProjectMock.mockClear();
    chiefRegistry('jussray/unrelated-fixture');
    const mismatch=await chiefRequest();
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.code).toBe('GOALFIX_TRIAGE_PROJECT_MISMATCH');
    expect(providerForProjectMock).not.toHaveBeenCalled();
    expect(providerMock.readFile).not.toHaveBeenCalled();
  });
  it('shows unknown for missing/denied, malformed, oversized, or unverified manifest reads without exposing data',async()=>{
    founderSession();chiefRegistry();
    providerMock.readFile.mockRejectedValueOnce(Object.assign(new Error('SYNTHETIC_PRIVATE_PROVIDER_ERROR'),{status:404}));
    const missing=await chiefRequest();
    expect(missing.status).toBe(200);
    expect(missing.body.incidentTriage).toMatchObject({status:'not_found_or_denied',manifestSourceVerified:false,executionAllowed:false});
    expect(JSON.stringify(missing.body)).not.toContain('SYNTHETIC_PRIVATE_PROVIDER_ERROR');
    for(const raw of ['SYNTHETIC_PRIVATE_INVALID',JSON.stringify({...chiefManifest(),lastResult:'PASS'}),'x'.repeat(65537)]){
      providerMock.readFile.mockResolvedValueOnce(raw);
      const invalid=await chiefRequest();
      expect(invalid.status).toBe(200);
      expect(invalid.body.incidentTriage).toMatchObject({status:'invalid_manifest',manifestSourceVerified:false,killSwitchAuthorized:false});
      expect(invalid.body.incidentTriage.checks).toBeUndefined();
      expect(JSON.stringify(invalid.body)).not.toContain('SYNTHETIC_PRIVATE_INVALID');
    }
    const getter=vi.fn(()=>providerMock.readFile);
    providerForProjectMock.mockReturnValueOnce(Object.defineProperty({getRef:providerMock.getRef,listVerificationSignals:providerMock.listVerificationSignals},'readFile',{get:getter}));
    const unavailable=await chiefRequest();
    expect(unavailable.status).toBe(200);
    expect(unavailable.body.incidentTriage.status).toBe('read_unavailable');
    expect(getter).not.toHaveBeenCalled();
  });
  it('withholds the triage preview when the existing completion audit fails',async()=>{
    founderSession();chiefRegistry();
    providerMock.readFile.mockResolvedValueOnce(JSON.stringify(chiefManifest()));
    auditInsertMock.mockResolvedValueOnce({error:{message:'audit unavailable'}});
    const response=await chiefRequest();
    expect(response.status).toBe(500);
    expect(response.body.code).toBe('AUDIT_PERSISTENCE_FAILED');
    expect(response.body.incidentTriage).toBeUndefined();
  });
});
