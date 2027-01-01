import { describe, expect, it, vi } from 'vitest';
import type { McpHub } from '../mcp/hub.js';

const db = vi.hoisted(() => ({
  from: vi.fn(),
  read: vi.fn(),
}));
vi.mock('../lib/supabaseClient.js', () => ({
  supabase: { from: db.from },
}));
vi.mock('../mcp/hub.js', () => ({ McpHub: class {} }));
vi.mock('./normalize.js', () => ({ extractExternalUseCandidates: () => [] }));

import { runPublicCoverageWatchCycle } from './publicCoverageService.js';

const due = new Date('2026-12-02T06:00:00Z');
function fixture(tools: unknown[], searchError?: Error): McpHub {
  db.from.mockReturnValue({
    select: () => ({
      eq: () => ({
        eq: () => ({
          order: () => ({ limit: db.read }),
        }),
      }),
    }),
  });
  db.read.mockResolvedValue({ data: [], error: null });
  return {
    discoverCapabilities: vi.fn().mockResolvedValue({ tools }),
    invoke: searchError ? vi.fn().mockRejectedValue(searchError) : vi.fn().mockResolvedValue({ result: [] }),
  } as unknown as McpHub;
}

describe('public coverage failure stages', () => {
  it('fails instead of reporting quiet when the search capability is absent', async () => {
    const hub = fixture([]);
    const result = await runPublicCoverageWatchCycle(due, hub);
    expect(result.status).toBe('failed');
    expect(result.warnings).toContain('public_coverage_stage_failed:search_tool_unavailable');
    expect(hub.invoke).not.toHaveBeenCalled();
  });
  it('distinguishes search rejection from an actual empty search', async () => {
    const tools = [{ name: 'web_search_exa' }];
    const failed = await runPublicCoverageWatchCycle(due, fixture(tools, new Error('synthetic-provider-detail')));
    expect(failed.status).toBe('failed');
    expect(failed.warnings).toContain('public_coverage_stage_failed:search');
    expect(JSON.stringify(failed)).not.toContain('synthetic-provider-detail');
    const quiet = await runPublicCoverageWatchCycle(due, fixture(tools));
    expect(quiet.status).toBe('quiet');
    expect(quiet.discovered).toBe(0);
  });
  it('identifies a persistence error without exposing the database message', async () => {
    const hub = fixture([{ name: 'web_search_exa' }]);
    db.read.mockResolvedValueOnce({ data: null, error: { message: 'synthetic-db-detail' } });
    const result = await runPublicCoverageWatchCycle(due, hub);
    expect(result.status).toBe('failed');
    expect(result.warnings).toContain('public_coverage_stage_failed:persistence');
    expect(hub.discoverCapabilities).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('synthetic-db-detail');
  });

  it('uses the supplied Worker-bound database for event reads', async () => {
    const hub = fixture([{ name: 'web_search_exa' }]);
    // Earlier cases intentionally exercise the module singleton; isolate this assertion.
    db.from.mockClear();
    const workerRead = vi.fn().mockResolvedValue({ data: [], error: null });
    const workerDb = {
      from: vi.fn(() => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              order: () => ({ limit: workerRead }),
            }),
          }),
        }),
      })),
    };
    const result = await runPublicCoverageWatchCycle(due, hub, workerDb as never);
    expect(result.status).toBe('quiet');
    expect(workerDb.from).toHaveBeenCalledWith('events');
    expect(db.from).not.toHaveBeenCalled();
  });

});
