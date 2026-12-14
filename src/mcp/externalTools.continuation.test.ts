import { describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabaseClient.js', () => ({
  supabase: { from: vi.fn() },
}));

import {
  createExternalMcpToolExecutor,
  externalMcpToolDefinitions,
  isExternalMcpToolName,
  parseTruthWeaverEvidenceReference,
  type ExternalMcpReceipt,
} from './externalTools.js';

const identity = {
  userId: 'synthetic-founder',
  email: 'founder@example.invalid',
  clientId: 'synthetic-chat-client',
  authMode: 'oauth' as const,
};
const receipt = (toolName: ExternalMcpReceipt['toolName']): ExternalMcpReceipt => ({
  contract: 'founder-control-room/external-mcp-receipt@v1',
  id: 'test-receipt',
  projectSlug: 'founder-control-room',
  toolName,
  requestHash: 'a'.repeat(64),
  resultHash: 'b'.repeat(64),
  createdAt: '2026-11-21T12:00:00.000Z',
  privacy: {
    cookiesUsed: false, fingerprintsUsed: false,
    rawArgumentsStored: false, rawResultStored: false,
  },
});
const input = (name: 'fcr_list_task_checkpoints' | 'fcr_get_task_checkpoint',
  args: Record<string, unknown>, granted = ['founder-control-room']) => ({
  name, arguments: args, allowedProjects: new Set(granted),
  identity, requestId: 'synthetic-request',
});

describe('Truth Compass project-scoped MCP boundary', () => {
  it('advertises only the four approved read-only tools for its dedicated project grant', () => {
    const tools = externalMcpToolDefinitions(new Set(['truth-compass']));
    expect(tools.map(tool => tool.name).sort()).toEqual([
      'fcr_audit_change_genealogy',
      'fcr_get_current_truth',
      'fcr_get_task_checkpoint',
      'fcr_list_task_checkpoints',
    ]);
    expect(isExternalMcpToolName('fcr_save_task_checkpoint', new Set(['truth-compass']))).toBe(false);
    expect(isExternalMcpToolName('fcr_relay_operator', new Set(['truth-compass']))).toBe(false);
    expect(isExternalMcpToolName('fcr_get_current_truth', new Set(['truth-compass']))).toBe(true);
    expect(externalMcpToolDefinitions()).toHaveLength(11);
  });

  it('gives SolContinuity only the current-truth read tool', () => {
    const tools = externalMcpToolDefinitions(new Set(['solcontinuity']));
    expect(tools.map(tool => tool.name)).toEqual(['fcr_get_current_truth']);
    expect(isExternalMcpToolName('fcr_get_current_truth', new Set(['solcontinuity']))).toBe(true);
    expect(isExternalMcpToolName('fcr_save_task_checkpoint', new Set(['solcontinuity']))).toBe(false);
    expect(isExternalMcpToolName('fcr_relay_operator', new Set(['solcontinuity']))).toBe(false);
  });

  it('reconstructs only the minimized non-authorizing receipt metadata from its URI', () => {
    const observedAt = '2026-12-04T00:00:00.000Z';
    const reference = 'truthweaver://sha256/' + 'a'.repeat(64) +
      '?status=PARTIAL&freshness=FRESH&observedAt=' + encodeURIComponent(observedAt) + '&claimRevision=3';
    expect(parseTruthWeaverEvidenceReference(reference, 'truth-compass')).toEqual({
      receipt: {
        schema: 'juss/legal-evidence-receipt@v1',
        project: 'truth-compass',
        source: 'truth-weaver',
        researchStatus: 'PARTIAL',
        fingerprint: 'a'.repeat(64),
        freshness: 'FRESH',
        observedAt,
        authorizing: false,
        complianceVerified: false,
      },
      claimRevision: 3,
    });
  });

  it('rejects malformed, extra-field and future references while binding the database project identity', () => {
    const observedAt = '2026-12-04T00:00:00.000Z';
    const base = 'truthweaver://sha256/' + 'b'.repeat(64);
    expect(parseTruthWeaverEvidenceReference(base + '?status=PARTIAL&freshness=FRESH&observedAt=' +
      encodeURIComponent(observedAt) + '&claimRevision=3&question=private', 'truth-compass')).toBeNull();
    expect(parseTruthWeaverEvidenceReference(base + '?status=PARTIAL&freshness=FRESH&observedAt=not-a-date&claimRevision=3',
      'truth-compass')).toBeNull();
    expect(parseTruthWeaverEvidenceReference(base + '?status=PARTIAL&freshness=FRESH&observedAt=' +
      encodeURIComponent('2099-01-01T00:00:00.000Z') + '&claimRevision=3', 'truth-compass')).toBeNull();
    expect(parseTruthWeaverEvidenceReference(base + '?status=PARTIAL&freshness=FRESH&observedAt=' +
      encodeURIComponent(observedAt) + '&claimRevision=3', 'chief-ai-machine')).toMatchObject({ receipt: { project: 'chief-ai-machine' }, claimRevision: 3 });
  });
});

describe('founder-only shared-task MCP discovery', () => {
  it('advertises read-only tools using the existing MCP surface, not a new endpoint', () => {
    for (const name of ['fcr_list_task_checkpoints', 'fcr_get_task_checkpoint']) {
      const definition = externalMcpToolDefinitions().find(tool => tool.name === name);
      expect(definition?.annotations).toMatchObject({
        readOnlyHint: true, destructiveHint: false, idempotentHint: true,
      });
      expect(definition?.inputSchema).toMatchObject({ additionalProperties: false });
    }
  });

  it('lets two independent authorized clients discover and inspect the same saved task references', async () => {
    const listTaskCheckpoints = vi.fn(async ({ projectSlug, limit }: { projectSlug: string; limit: number }) => ({
      items: [{
        taskId: 'auth-repair', observedAt: '2026-11-21T12:00:00.000Z',
        status: 'PERSISTED_NOT_REVALIDATED',
      }], projectSlug, limit, currentEvidenceVerified: false, authorizesExecution: false,
    }));
    const getTaskCheckpoint = vi.fn(async ({ projectSlug, taskId }: {
      projectSlug: string; taskId: string;
    }) => ({
      found: true, continuation: { taskId, projectSlug, status: 'PERSISTED_NOT_REVALIDATED' },
      currentEvidenceVerified: false, executionAuthorityFromHandoff: false,
    }));
    const recordEvidence = vi.fn(async ({ toolName }: { toolName: ExternalMcpReceipt['toolName'] }) => receipt(toolName));
    const clientA = createExternalMcpToolExecutor({
      listTaskCheckpoints, getTaskCheckpoint, recordEvidence,
    });
    const clientB = createExternalMcpToolExecutor({
      listTaskCheckpoints, getTaskCheckpoint, recordEvidence,
    });
    const listed = await clientA(input('fcr_list_task_checkpoints', {
      projectId: 'founder-control-room',
    }));
    const resumed = await clientB(input('fcr_get_task_checkpoint', {
      projectId: 'founder-control-room', taskId: 'auth-repair',
    }));
    expect(listTaskCheckpoints).toHaveBeenCalledWith({
      projectSlug: 'founder-control-room', limit: 10,
    });
    expect(getTaskCheckpoint).toHaveBeenCalledWith({
      projectSlug: 'founder-control-room', taskId: 'auth-repair',
    });
    expect((listed.data as { items: Array<{ taskId: string }> }).items[0].taskId)
      .toBe((resumed.data as { continuation: { taskId: string } }).continuation.taskId);
    for (const response of [listed, resumed]) {
      expect(response.governanceBoundary).toMatchObject({
        readOrPreviewOnly: true, mutationAuthority: false,
        executionAllowed: false, founderApprovalGranted: false,
      });
    }
  });

  it('refuses ungranted projects before any persistence lookup', async () => {
    const getTaskCheckpoint = vi.fn();
    const listTaskCheckpoints = vi.fn();
    const client = createExternalMcpToolExecutor({
      getTaskCheckpoint, listTaskCheckpoints, recordEvidence: vi.fn(),
    });
    await expect(client(input('fcr_get_task_checkpoint', {
      projectId: 'chief-ai-machine', taskId: 'auth-repair',
    }))).rejects.toThrow('outside this remote MCP grant');
    expect(getTaskCheckpoint).not.toHaveBeenCalled();
    await expect(client(input('fcr_list_task_checkpoints', {
      projectId: 'chief-ai-machine',
    }))).rejects.toThrow('outside this remote MCP grant');
    expect(listTaskCheckpoints).not.toHaveBeenCalled();
  });

  it('rejects malformed task IDs, unauthorized fields and excessive discovery windows', async () => {
    const getTaskCheckpoint = vi.fn();
    const listTaskCheckpoints = vi.fn();
    const client = createExternalMcpToolExecutor({
      getTaskCheckpoint, listTaskCheckpoints, recordEvidence: vi.fn(),
    });
    await expect(client(input('fcr_get_task_checkpoint', {
      projectId: 'founder-control-room', taskId: '../untrusted',
    }))).rejects.toThrow('bounded task identifier');
    await expect(client(input('fcr_get_task_checkpoint', {
      projectId: 'founder-control-room', taskId: 'auth-repair', transcript: 'private data',
    }))).rejects.toThrow('unexpected fields');
    await expect(client(input('fcr_list_task_checkpoints', {
      projectId: 'founder-control-room', limit: 21,
    }))).rejects.toThrow('limit must be an integer between 1 and 20');
    expect(getTaskCheckpoint).not.toHaveBeenCalled();
    expect(listTaskCheckpoints).not.toHaveBeenCalled();
  });
});
