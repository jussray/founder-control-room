import { describe, expect, it, vi } from 'vitest';
import type { RepositoryProvider } from '../../providers/RepositoryProvider.js';
import {
  createProjectEvidenceAgent,
  getProjectEvidence,
} from '../projectEvidenceAgent.js';

const SHA = 'a'.repeat(40);

function fakeProvider(): RepositoryProvider {
  return {
    name: 'github',
    resolveRef: vi.fn().mockResolvedValue(SHA),
    getRef: vi.fn().mockResolvedValue({ name: 'main', commitSha: SHA, committedAt: '2026-09-22T00:00:00Z' }),
    listVerificationSignals: vi.fn().mockResolvedValue([
      {
        id: '1',
        name: 'CI',
        status: 'passed',
        commitSha: SHA,
        provider: 'github',
      },
      {
        id: '2',
        name: 'Playwright E2E',
        status: 'failed',
        commitSha: SHA,
        provider: 'github',
      },
    ]),
  } as unknown as RepositoryProvider;
}

describe('project evidence tool', () => {
  it('returns exact-subject read-only evidence without inventing runtime proof', async () => {
    const receipt = await getProjectEvidence(
      {
        repository: 'jussray/founder-control-room',
        ref: 'main',
        evidence_types: ['repository', 'ci', 'playwright', 'runtime'],
      },
      { providerFactory: () => fakeProvider() },
    );

    expect(receipt).toMatchObject({
      contract: 'juss/project-evidence-receipt@v1',
      exactSha: SHA,
      readOnly: true,
      authorityChanged: false,
      executionAuthorized: false,
    });
    expect(receipt.evidence.find((item) => item.type === 'playwright')).toMatchObject({
      status: 'verified',
      data: [expect.objectContaining({ name: 'Playwright E2E', status: 'failed', commitSha: SHA })],
    });
    expect(receipt.evidence.find((item) => item.type === 'runtime')).toMatchObject({
      status: 'unknown',
    });
  });
});

describe('OpenAI project evidence agent', () => {
  it('redacts provider response bodies and transport exception details', async () => {
    const privateMarker = 'PRIVATE_PROMPT_AND_SECRET_MARKER';
    const providerFailure = vi.fn(async () => new Response(JSON.stringify({
      error: { message: privateMarker },
    }), { status: 401, headers: { 'content-type': 'application/json' } }));
    const providerRun = createProjectEvidenceAgent({
      env: { OPENAI_API_KEY: 'test-key' },
      fetchFn: providerFailure as unknown as typeof fetch,
    });

    await expect(providerRun({
      goal: 'Find the launch blocker',
      repository: 'jussray/founder-control-room',
      ref: 'main',
      environment: 'canonical production',
    })).rejects.toMatchObject({
      message: 'OpenAI request failed with status 401',
      code: 'OPENAI_HTTP_ERROR',
      status: 401,
    });

    const transportFailure = vi.fn(async () => { throw new Error(privateMarker); });
    const transportRun = createProjectEvidenceAgent({
      env: { OPENAI_API_KEY: 'test-key' },
      fetchFn: transportFailure as unknown as typeof fetch,
    });
    await expect(transportRun({
      goal: 'Find the launch blocker',
      repository: 'jussray/founder-control-room',
      ref: 'main',
      environment: 'canonical production',
    })).rejects.toMatchObject({
      message: 'OpenAI project evidence audit failed',
      code: 'OPENAI_REQUEST_FAILED',
    });
  });
  it('executes only the read-only evidence function and replays its output before the final answer', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchFn = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      if (bodies.length === 1) {
        return new Response(JSON.stringify({
          id: 'resp_tool',
          output: [
            {
              type: 'function_call',
              call_id: 'call_1',
              name: 'get_project_evidence',
              arguments: JSON.stringify({
                repository: 'jussray/founder-control-room',
                ref: 'main',
                evidence_types: ['repository', 'ci', 'runtime'],
              }),
            },
          ],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }

      return new Response(JSON.stringify({
        id: 'resp_final',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: 'REALITY: exact evidence loaded\nFIX: none\nPROOF: receipt\nRISK: runtime unknown\nROLLBACK: none\nNEXT GATE: runtime adapter' }],
          },
        ],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const run = createProjectEvidenceAgent({
      env: { OPENAI_API_KEY: 'test-key', FCR_EVIDENCE_AGENT_MODEL: 'gpt-4o-mini' },
      fetchFn: fetchFn as unknown as typeof fetch,
      providerFactory: () => fakeProvider(),
    });

    const result = await run({
      goal: 'Find the launch blocker',
      repository: 'jussray/founder-control-room',
      ref: 'main',
      environment: 'canonical production',
    });

    expect(result).toMatchObject({
      provider: 'openai',
      model: 'gpt-4o-mini',
      responseId: 'resp_final',
      storedByProvider: false,
      toolRounds: 1,
    });
    expect(result.text).toContain('runtime unknown');

    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({
      model: 'gpt-4o-mini',
      store: false,
      parallel_tool_calls: false,
      include: ['reasoning.encrypted_content'],
      tools: [expect.objectContaining({ type: 'function', name: 'get_project_evidence', strict: true })],
    });

    const secondInput = bodies[1]?.input as Array<Record<string, unknown>>;
    expect(secondInput.some((item) => item.type === 'function_call_output' && item.call_id === 'call_1')).toBe(true);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});

describe('fixed project evidence scope', () => {
  it.each([
    ['example/different-project', 'main'],
    ['example/selected-project', 'different-ref'],
  ])('does not fetch evidence outside the selected target (%s, %s)', async (repository, ref) => {
    const providerFactory = vi.fn(() => fakeProvider());
    const run = createProjectEvidenceAgent({
      env: { OPENAI_API_KEY: 'test-key' },
      providerFactory,
      fetchFn: vi.fn(async () => new Response(JSON.stringify({
        id: 'fixture',
        output: [{ type: 'function_call', call_id: 'call_fixture', name: 'get_project_evidence',
          arguments: JSON.stringify({ repository, ref, evidence_types: ['repository'] }) }],
      }), { status: 200 })),
    });
    await expect(run({ goal: 'Review evidence', repository: 'example/selected-project', ref: 'main', environment: 'test' }))
      .rejects.toMatchObject({ code: 'EVIDENCE_SCOPE_MISMATCH' });
    expect(providerFactory).not.toHaveBeenCalled();
  });
});
