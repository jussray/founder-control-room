import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RawProviderEvent } from '../inbox.js';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  rpc: vi.fn(),
  tableUpsert: vi.fn(),
  tableSelect: vi.fn(),
  tableUpdate: vi.fn(),
  upsertSelect: vi.fn(),
  upsertMaybeSingle: vi.fn(),
  lookupEq: vi.fn(),
  lookupMaybeSingle: vi.fn(),
  updateEq: vi.fn(),
  updateSelect: vi.fn(),
  updateMaybeSingle: vi.fn(),
}));

vi.mock('../../lib/supabaseClient.js', () => ({
  supabase: {
    from: mocks.from,
    rpc: mocks.rpc,
  },
}));

import {
  markEventFailed,
  markEventProcessed,
  persistProviderEvent,
} from '../inbox.js';

const event: RawProviderEvent = {
  provider: 'github',
  projectId: 'project-1',
  providerEventId: 'delivery-1',
  eventType: 'pull_request',
  resourceType: 'pull_request',
  resourceId: '79',
  payload: { action: 'opened' },
};

const storedEvent = {
  id: 'existing-event', provider: event.provider, project_id: event.projectId,
  provider_event_id: event.providerEventId, event_type: event.eventType,
  resource_type: event.resourceType, resource_id: event.resourceId, payload: event.payload,
};

const tableChain = {
  upsert: mocks.tableUpsert,
  select: mocks.tableSelect,
  update: mocks.tableUpdate,
};

const upsertChain = {
  select: mocks.upsertSelect,
  maybeSingle: mocks.upsertMaybeSingle,
};

const lookupChain = {
  eq: mocks.lookupEq,
  maybeSingle: mocks.lookupMaybeSingle,
};

const updateChain = {
  eq: mocks.updateEq,
  select: mocks.updateSelect,
  maybeSingle: mocks.updateMaybeSingle,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.from.mockImplementation((table: string) => {
    if (table !== 'provider_events') throw new Error(`Unexpected table ${table}`);
    return tableChain;
  });
  mocks.tableUpsert.mockReturnValue(upsertChain);
  mocks.upsertSelect.mockReturnValue(upsertChain);
  mocks.tableSelect.mockReturnValue(lookupChain);
  mocks.lookupEq.mockReturnValue(lookupChain);
  mocks.tableUpdate.mockReturnValue(updateChain);
  mocks.updateEq.mockReturnValue(updateChain);
  mocks.updateSelect.mockReturnValue(updateChain);

  mocks.upsertMaybeSingle.mockResolvedValue({ data: { id: 'event-1' }, error: null });
  mocks.lookupMaybeSingle.mockResolvedValue({ data: { id: 'event-1' }, error: null });
  mocks.updateMaybeSingle.mockResolvedValue({ data: { id: 'event-1' }, error: null });
  mocks.rpc.mockResolvedValue({ error: null });
});

describe('persistProviderEvent', () => {
  it('returns the persisted row id for a new event', async () => {
    await expect(persistProviderEvent(event)).resolves.toEqual({
      id: 'event-1',
      isDuplicate: false,
    });

    expect(mocks.tableUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: 'github',
        project_id: 'project-1',
        provider_event_id: 'delivery-1',
        processing_status: 'pending',
        attempt_count: 0,
      }),
      {
        onConflict: 'provider,provider_event_id',
        ignoreDuplicates: true,
      },
    );
  });

  it('resolves a duplicate only after the existing row lookup succeeds', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { code: 'PGRST116', message: 'No row returned' },
    });
    mocks.lookupMaybeSingle.mockResolvedValue({
      data: storedEvent,
      error: null,
    });

    await expect(persistProviderEvent(event)).resolves.toEqual({
      id: 'existing-event',
      isDuplicate: true,
    });
    expect(mocks.lookupEq).toHaveBeenNthCalledWith(1, 'provider', 'github');
    expect(mocks.lookupEq).toHaveBeenNthCalledWith(
      2,
      'provider_event_id',
      'delivery-1',
    );
  });

  it('resolves an ignored duplicate from a null maybeSingle result without a 406', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.lookupMaybeSingle.mockResolvedValue({ data: storedEvent, error: null });

    await expect(persistProviderEvent(event)).resolves.toEqual({
      id: 'existing-event',
      isDuplicate: true,
    });
    expect(mocks.upsertMaybeSingle).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['project_id', 'project-2'],
    ['provider', 'cloudflare'],
    ['provider_event_id', 'different-delivery'],
    ['event_type', 'push'],
    ['resource_type', 'different-resource'],
    ['resource_id', '80'],
    ['payload', { action: 'closed' }],
    ['payload', null],
  ])('rejects a conflicting duplicate %s', async (field, value) => {
    mocks.upsertMaybeSingle.mockResolvedValue({data:null,error:{code:'PGRST116'}});
    mocks.lookupMaybeSingle.mockResolvedValue({data:{...storedEvent,[field as string]:value},error:null});
    await expect(persistProviderEvent(event)).rejects.toThrow('conflicting provider delivery identity');
  });

  it('uses the pre-await snapshot for duplicate matching', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({data:null,error:{code:'PGRST116'}});
    mocks.lookupMaybeSingle.mockResolvedValue({data:storedEvent,error:null});
    const input=structuredClone(event);
    const pending=persistProviderEvent(input);
    input.projectId='project-2';
    input.payload.action='closed';
    await expect(pending).resolves.toEqual({id:'existing-event',isDuplicate:true});
  });

  it('compares JSON objects independently of property order and omitted optional properties', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({data:null,error:{code:'PGRST116'}});
    mocks.lookupMaybeSingle.mockResolvedValue({data:{...storedEvent,payload:{b:2,a:1}},error:null});
    await expect(persistProviderEvent({...event,payload:{a:1,b:2,optional:undefined}})).resolves.toEqual({id:'existing-event',isDuplicate:true});
  });

  it('fails closed when the duplicate lookup errors', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { code: 'PGRST116', message: 'No row returned' },
    });
    mocks.lookupMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'lookup unavailable' },
    });

    await expect(persistProviderEvent(event)).rejects.toThrow(
      'Failed to resolve duplicate provider event: lookup unavailable',
    );
  });

  it('fails closed when the duplicate lookup returns no row', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { code: 'PGRST116', message: 'No row returned' },
    });
    mocks.lookupMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(persistProviderEvent(event)).rejects.toThrow(
      'Failed to resolve duplicate provider event: database returned no row id',
    );
  });

  it('fails closed when a null upsert result has no matching duplicate row', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({ data: null, error: null });
    mocks.lookupMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(persistProviderEvent(event)).rejects.toThrow(
      'Failed to resolve duplicate provider event: database returned no row id',
    );
  });

  it('propagates ordinary persistence errors', async () => {
    mocks.upsertMaybeSingle.mockResolvedValue({
      data: null,
      error: { code: 'XX000', message: 'write unavailable' },
    });

    await expect(persistProviderEvent(event)).rejects.toThrow(
      'Failed to persist provider event: write unavailable',
    );
  });
});

describe('markEventProcessed', () => {
  it('requires a confirmed updated row', async () => {
    await expect(markEventProcessed('event-1')).resolves.toBeUndefined();

    expect(mocks.tableUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        processing_status: 'processed',
        last_error: null,
      }),
    );
    expect(mocks.updateEq).toHaveBeenCalledWith('id', 'event-1');
    expect(mocks.updateSelect).toHaveBeenCalledWith('id');
  });

  it('throws when the processed update fails', async () => {
    mocks.updateMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'update unavailable' },
    });

    await expect(markEventProcessed('event-1')).rejects.toThrow(
      'Failed to mark provider event processed: update unavailable',
    );
  });

  it('throws when no provider event row was updated', async () => {
    mocks.updateMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(markEventProcessed('missing-event')).rejects.toThrow(
      'Failed to mark provider event processed: database returned no row id',
    );
  });
});

describe('markEventFailed', () => {
  it('confirms the failed update and increments the attempt counter', async () => {
    await expect(
      markEventFailed('event-1', `private\u0000failure\n${'x'.repeat(1_200)}`),
    ).resolves.toBeUndefined();

    const update = mocks.tableUpdate.mock.calls[0][0];
    expect(update.processing_status).toBe('failed');
    expect(update.last_error).not.toContain('\u0000');
    expect(update.last_error).not.toContain('\n');
    expect(update.last_error).toHaveLength(1_000);
    expect(mocks.rpc).toHaveBeenCalledWith('increment_attempt_count', {
      row_id: 'event-1',
    });
  });

  it('does not increment attempts when the failed update errors', async () => {
    mocks.updateMaybeSingle.mockResolvedValue({
      data: null,
      error: { message: 'update unavailable' },
    });

    await expect(markEventFailed('event-1', 'failure')).rejects.toThrow(
      'Failed to mark provider event failed: update unavailable',
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('does not increment attempts when no event row was updated', async () => {
    mocks.updateMaybeSingle.mockResolvedValue({ data: null, error: null });

    await expect(markEventFailed('missing-event', 'failure')).rejects.toThrow(
      'Failed to mark provider event failed: database returned no row id',
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it('surfaces attempt increment failures', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'rpc unavailable' } });

    await expect(markEventFailed('event-1', 'failure')).rejects.toThrow(
      'Failed to increment provider event attempts: rpc unavailable',
    );
  });
});
