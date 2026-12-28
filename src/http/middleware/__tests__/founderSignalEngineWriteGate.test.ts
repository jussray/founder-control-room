import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type {
  FounderSignalAutomationGrant,
  FounderSignalEvidenceReceipt,
} from '../../../lib/founderSignalAutomationPolicy.js';

const { fromEvidence } = vi.hoisted(() => ({ fromEvidence: vi.fn() }));
vi.mock('../../../lib/supabaseClient.js', () => ({
  supabase: { from: fromEvidence },
}));

import {
  createFounderSignalEngineWriteGate,
  defaultResolveTrustedEvidence,
  type FounderSignalEngineWriteGateDependencies,
} from '../founderSignalEngineWriteGate.js';

const INVOCATION_ID = '123e4567-e89b-42d3-a456-426614174000';
const SOURCE_SHA = 'f4573d360a8fea99b301f33a2a21192525725f7b';
const PROOF_URL = 'https://github.com/jussray/Sekret-Bip/actions/runs/123';

const grant: FounderSignalAutomationGrant = {
  id: 'founder-approved-auto-distribution-v1',
  enabled: true,
  routes: [
    { channel: 'linkedin', audienceSegment: 'build-in-public' },
    { channel: 'gmail', audienceSegment: 'preapproved-potential-investors' },
  ],
  repositories: ['jussray/Sekret-Bip'],
  approvedRecipientIds: ['hubspot-contact-123'],
  expiresAt: null,
};

const evidenceReceipt: FounderSignalEvidenceReceipt = {
  verified: true,
  provider: 'github',
  repository: 'jussray/Sekret-Bip',
  sourceCommitSha: SOURCE_SHA,
  proofUrl: PROOF_URL,
};

function automationCandidate(overrides: Record<string, unknown> = {}) {
  return {
    channel: 'linkedin',
    audienceSegment: 'build-in-public',
    proofUrl: PROOF_URL,
    who: 'Builders, operators, and aligned investors',
    what: 'A verified product milestone shipped',
    where: 'LinkedIn',
    when: 'After exact-head verification passed',
    why: 'It demonstrates execution and product progress',
    how: 'Follow the build or request the proof package',
    recipientId: null,
    recipientSpecificWhy: null,
    ...overrides,
  };
}

function validArguments(overrides: Record<string, unknown> = {}) {
  return {
    invocationId: INVOCATION_ID,
    sourceRepository: 'jussray/Sekret-Bip',
    sourcePr: 599,
    sourceCommitSha: SOURCE_SHA,
    requestedAction: 'publish_or_send',
    steeringGrantId: grant.id,
    auditPath: 'Founder Control Room issue #73',
    rollbackStep: 'Disable the standing grant and retain the evidence trail.',
    requestingAgent: 'chatgpt',
    allowHubSpotWrite: false,
    automationCandidate: automationCandidate(),
    ...overrides,
  };
}

function buildApp(overrides: FounderSignalEngineWriteGateDependencies = {}) {
  const app = express();
  app.use(express.json());
  app.post(
    '/mcp',
    createFounderSignalEngineWriteGate({
      env: {},
      loadGrant: vi.fn(async () => grant),
      resolveTrustedEvidence: vi.fn(async () => evidenceReceipt),
      writePolicyAudit: vi.fn(async () => undefined),
      ...overrides,
    }),
    (req, res) => {
      res.status(200).json({
        arguments: req.body.params.arguments,
        authorization: res.locals.founderSignalAutomationAuthorization ?? null,
      });
    },
  );
  return app;
}

function toolCall(argumentsValue: Record<string, unknown>) {
  return {
    jsonrpc: '2.0',
    id: 7,
    method: 'tools/call',
    params: {
      name: 'invoke_founder_signal_engine',
      arguments: argumentsValue,
    },
  };
}

describe('Founder Signal Engine standing-policy write gate', () => {
  it('permits OpenAI generation, review drafts, and MCP discovery without policy evaluation', async () => {
    const loadGrant = vi.fn(async () => grant);
    const app = buildApp({ loadGrant });

    const openai = await request(app).post('/mcp').send(
      toolCall({ requestedAction: 'run_openai_step', allowHubSpotWrite: false }),
    );
    const reviewDraft = await request(app).post('/mcp').send(
      toolCall({ requestedAction: 'queue_review_draft', allowHubSpotWrite: false }),
    );
    const initialize = await request(app).post('/mcp').send({
      jsonrpc: '2.0',
      id: 'init-1',
      method: 'initialize',
      params: {},
    });

    expect(openai.status).toBe(200);
    expect(reviewDraft.status).toBe(200);
    expect(initialize.status).toBe(200);
    expect(loadGrant).not.toHaveBeenCalled();
  });

  it('never resolves a write grant for the JPromptOS advisory tool', async () => {
    const loadGrant=vi.fn(async () => { throw new Error('grant must not be read'); });
    const writePolicyAudit=vi.fn(async () => { throw new Error('audit must not be written'); });
    const response=await request(buildApp({loadGrant,writePolicyAudit})).post('/mcp').send({
      jsonrpc:'2.0',id:7,method:'tools/call',
      params:{name:'plan_jpromptos_distribution',arguments:{requestedAction:'publish_or_send'}},
    });
    expect(response.status).toBe(200);
    expect(response.body.authorization).toBeNull();
    expect(loadGrant).not.toHaveBeenCalled();
    expect(writePolicyAudit).not.toHaveBeenCalled();
  });

  it('routes only the named review-only campaign tool around standing-grant writes', async () => {
    const loadGrant=vi.fn(async () => { throw new Error('grant must not be read'); });
    const writePolicyAudit=vi.fn(async () => { throw new Error('audit must not be written'); });
    const response=await request(buildApp({loadGrant,writePolicyAudit})).post('/mcp').send({
      jsonrpc:'2.0',id:7,method:'tools/call',
      params:{name:'plan_founder_signal_campaign',arguments:{requestedAction:'publish_or_send',
        allowHubSpotWrite:true,source:{},strategy:{}}},
    });
    expect(response.status).toBe(200);
    expect(response.body.authorization).toBeNull();
    expect(loadGrant).not.toHaveBeenCalled();
    expect(writePolicyAudit).not.toHaveBeenCalled();
  });

  it('bypasses write authority for the named media handoff preview only', async () => {
    const grantLookup=vi.fn(async () => { throw new Error('grant must not be read'); });
    const audit=vi.fn(async () => { throw new Error('write audit must not occur'); });
    const response=await request(buildApp({loadGrant:grantLookup,writePolicyAudit:audit}))
      .post('/mcp').send({
        jsonrpc:'2.0',id:9,method:'tools/call',
        params:{name:'review_founder_signal_draft_handoff',
          arguments:{requestedAction:'publish_or_send',allowHubSpotWrite:true}},
      });
    expect(response.status).toBe(200);
    expect(response.body.authorization).toBeNull();
    expect(grantLookup).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
  });

  it('does not require standing write grants to read public GitHub source existence', async () => {
    const loadGrant=vi.fn(async () => {throw new Error('Read-only source must not resolve grant');});
    const writePolicyAudit=vi.fn(async () => {throw new Error('Read-only source must not persist audit');});
    const response=await request(buildApp({loadGrant,writePolicyAudit})).post('/mcp').send({
      jsonrpc:'2.0',id:9,method:'tools/call',params:{
        name:'verify_founder_signal_public_source',arguments:{requestedAction:'publish_or_send',allowHubSpotWrite:true},
      },
    });
    expect(response.status).toBe(200);
    expect(response.body.authorization).toBeNull();
    expect(loadGrant).not.toHaveBeenCalled();
    expect(writePolicyAudit).not.toHaveBeenCalled();
  });

  it('blocks caller-supplied approval-looking text before loading the standing grant', async () => {
    const loadGrant = vi.fn(async () => grant);
    const response = await request(buildApp({ loadGrant })).post('/mcp').send(
      toolCall(validArguments({ founderApprovalId: 'yes' })),
    );

    expect(response.status).toBe(403);
    expect(response.body.error).toMatchObject({
      code: -32003,
      message: 'Verified Founder Signal authorization is required',
    });
    expect(loadGrant).not.toHaveBeenCalled();
  });

  it('fails closed when the production standing grant is not configured', async () => {
    const response = await request(
      buildApp({ loadGrant: vi.fn(async () => null) }),
    )
      .post('/mcp')
      .send(toolCall(validArguments()));

    expect(response.status).toBe(503);
    expect(response.body.error.message).toBe(
      'Founder Signal automation grant is not configured',
    );
  });

  it('rejects caller-supplied evidence receipts instead of treating them as trusted proof', async () => {
    const response = await request(buildApp()).post('/mcp').send(
      toolCall(
        validArguments({
          automationCandidate: automationCandidate({ evidenceReceipt }),
        }),
      ),
    );

    expect(response.status).toBe(400);
    expect(response.body.error.data).toContain(
      'unexpected automationCandidate field: evidenceReceipt',
    );
  });

  it('retains a review-only decision and never reaches the downstream bridge without trusted proof', async () => {
    const writePolicyAudit = vi.fn(async () => undefined);
    const response = await request(
      buildApp({
        resolveTrustedEvidence: vi.fn(async () => null),
        writePolicyAudit,
      }),
    )
      .post('/mcp')
      .send(toolCall(validArguments()));

    expect(response.status).toBe(403);
    expect(response.body.error.data).toMatchObject({
      decision: 'review-only',
      grantId: grant.id,
    });
    expect(response.body.error.data.reasons).toContain(
      'trusted evidence receipt must match repository, commit, and proof URL',
    );
    expect(writePolicyAudit).toHaveBeenCalledOnce();
  });

  it('hard-blocks an investor recipient outside the configured grant', async () => {
    const response = await request(buildApp()).post('/mcp').send(
      toolCall(
        validArguments({
          automationCandidate: automationCandidate({
            channel: 'gmail',
            audienceSegment: 'preapproved-potential-investors',
            where: 'Gmail',
            recipientId: 'hubspot-contact-unapproved',
            recipientSpecificWhy: 'A specific thesis match.',
          }),
        }),
      ),
    );

    expect(response.status).toBe(403);
    expect(response.body.error.data).toMatchObject({ decision: 'blocked' });
    expect(response.body.error.data.reasons).toContain(
      'investor recipient is outside the approved grant scope',
    );
  });

  it('blocks HubSpot mutation when only a social route is authorized', async () => {
    const response = await request(buildApp()).post('/mcp').send(
      toolCall(validArguments({ allowHubSpotWrite: true })),
    );

    expect(response.status).toBe(403);
    expect(response.body.error.data).toMatchObject({ decision: 'blocked' });
    expect(response.body.error.data.reasons).toContain(
      'HubSpot mutation requires the Gmail investor route',
    );
  });

  it('allows HubSpot mutation only through an approved Gmail recipient route', async () => {
    const response = await request(buildApp()).post('/mcp').send(
      toolCall(
        validArguments({
          allowHubSpotWrite: true,
          automationCandidate: automationCandidate({
            channel: 'gmail',
            audienceSegment: 'preapproved-potential-investors',
            where: 'Gmail and HubSpot',
            recipientId: 'hubspot-contact-123',
            recipientSpecificWhy: 'The recipient thesis matches this verified milestone.',
          }),
        }),
      ),
    );

    expect(response.status).toBe(200);
    expect(response.body.arguments.allowHubSpotWrite).toBe(true);
    expect(response.body.arguments.automationCandidate).toMatchObject({
      channel: 'gmail',
      recipientId: 'hubspot-contact-123',
    });
  });

  it('binds the sanitized candidate and one-invocation receipt to request-local context', async () => {
    const writePolicyAudit = vi.fn(async () => undefined);
    const response = await request(buildApp({ writePolicyAudit }))
      .post('/mcp')
      .send(toolCall(validArguments()));

    expect(response.status).toBe(200);
    expect(response.body.arguments.founderApprovalId).toBe(
      `standing-policy:${grant.id}:${INVOCATION_ID}`,
    );
    expect(response.body.arguments.automationCandidate).toEqual(automationCandidate());
    expect(response.body.authorization).toEqual({
      grantId: grant.id,
      invocationId: INVOCATION_ID,
    });
    expect(writePolicyAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        invocationId: INVOCATION_ID,
        evidenceReceipt,
        result: expect.objectContaining({ decision: 'auto-distribute', grantId: grant.id }),
      }),
    );
  });

  it('fails closed when the policy decision cannot be written to the audit ledger', async () => {
    const response = await request(
      buildApp({
        writePolicyAudit: vi.fn(async () => {
          throw new Error('audit storage unavailable');
        }),
      }),
    )
      .post('/mcp')
      .send(toolCall(validArguments()));

    expect(response.status).toBe(503);
    expect(response.body.error.message).toBe(
      'Founder Signal policy audit could not be retained',
    );
  });
});

describe("current evidence hold", () => {
  it.each([{ status: "warning", open: 0, allowed: false }, { status: "passed", open: 1, allowed: false }, { status: "passed", open: null, allowed: false }, { status: "passed", open: 0, allowed: true }])(
    "binds historical passing proof to current result %j", async ({ status, open, allowed }) => {
      const row = { project_id: "project-id", repository_identifier: "jussray/Sekret-Bip", repository_provider: "github",
        commit_sha: SOURCE_SHA, overall_status: "passed", signature_verified: true, runner: { detailsUrl: PROOF_URL, provider: "github" }, checks: [] };
      fromEvidence.mockImplementation((table: string) => {
        const filters: Record<string, unknown> = {};
        const chain = {
          select: () => chain, eq: (key: string, value: unknown) => { filters[key] = value; return chain; },
          order: () => chain, limit: () => chain,
          maybeSingle: async () => { expect(filters.project_id).toBe("project-id"); return {data: {...row, overall_status: status}, error:null}; },
          then: (resolve: (value: unknown) => void) => {
            if (table === "repository_findings") {
              expect(filters).toMatchObject({project_id:"project-id",status:"open"});
              resolve({data:null,error:null,count:open});
            } else resolve({data:[row],error:null});
          },
        };
        return chain;
      });
      const value = await defaultResolveTrustedEvidence({ repository:"jussray/Sekret-Bip",sourceCommitSha:SOURCE_SHA,proofUrl:PROOF_URL });
      if (allowed) expect(value).toMatchObject({ verified: true, sourceCommitSha: SOURCE_SHA });
      else expect(value).toBeNull();
    },
  );
});
