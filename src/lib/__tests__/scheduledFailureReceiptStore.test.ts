import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import {
  createScheduledFailureReceiptStore,
  type ScheduledFailureReceipt,
} from '../scheduledFailureReceiptStore.js';

const receipt: ScheduledFailureReceipt = {
  repository: 'jussray/founder-control-room',
  classifierSha: 'b'.repeat(40),
  runId: 73,
  runAttempt: 2,
  headSha: 'a'.repeat(40),
  workflowId: 12,
  workflowName: 'CI',
  runConclusion: 'failure',
  disposition: 'executed-failure-review',
  recommendedOwner: 'Chief / PromptOS',
};

function fakeClient(options: {
  insertError?: { code?: string } | null;
  lookupError?: { code?: string } | null;
  existing?: Record<string, unknown> | null;
} = {}) {
  const builder: Record<string, unknown> = {};
  const insert = vi.fn(async () => ({ error: options.insertError ?? null }));
  const select = vi.fn(() => builder);
  const eq = vi.fn(() => builder);
  const maybeSingle = vi.fn(async () => ({
    data: options.existing ?? null,
    error: options.lookupError ?? null,
  }));
  Object.assign(builder, { insert, select, eq, maybeSingle });
  const from = vi.fn(() => builder);
  return {
    client: { from } as unknown as SupabaseClient,
    from,
    insert,
    select,
    eq,
    maybeSingle,
  };
}

function storedRow(overrides: Record<string, unknown> = {}) {
  return {
    repository: receipt.repository,
    classifier_sha: receipt.classifierSha,
    run_id: receipt.runId,
    run_attempt: receipt.runAttempt,
    head_sha: receipt.headSha,
    workflow_id: receipt.workflowId,
    workflow_name: receipt.workflowName,
    run_conclusion: receipt.runConclusion,
    disposition: receipt.disposition,
    recommended_owner: receipt.recommendedOwner,
    ...overrides,
  };
}

describe('scheduled failure receipt store', () => {
  it('records the first exact attempt once', async () => {
    const fake = fakeClient();
    const store = createScheduledFailureReceiptStore(fake.client);
    await expect(store.insertOnce(receipt)).resolves.toBe('stored');
    expect(fake.from).toHaveBeenCalledWith('scheduled_failure_receipts');
    expect(fake.insert).toHaveBeenCalledTimes(1);
    expect(fake.maybeSingle).not.toHaveBeenCalled();
  });

  it('returns duplicate only when the persisted row matches exactly', async () => {
    const fake = fakeClient({
      insertError: { code: '23505' },
      existing: storedRow(),
    });
    const store = createScheduledFailureReceiptStore(fake.client);
    await expect(store.insertOnce(receipt)).resolves.toBe('duplicate');
    expect(fake.maybeSingle).toHaveBeenCalledTimes(1);
  });

  it('fails closed when the same replay key carries different classified evidence', async () => {
    const fake = fakeClient({
      insertError: { code: '23505' },
      existing: storedRow({ disposition: 'historical-head' }),
    });
    const store = createScheduledFailureReceiptStore(fake.client);
    await expect(store.insertOnce(receipt)).rejects.toThrow('scheduled_failure_receipt_conflict');
  });

  it('distinguishes provider/storage failure from a duplicate', async () => {
    const fake = fakeClient({ insertError: { code: 'PGRST500' } });
    const store = createScheduledFailureReceiptStore(fake.client);
    await expect(store.insertOnce(receipt)).rejects.toThrow('scheduled_failure_receipt_store_failed');
  });

  it('fails closed when duplicate verification cannot read the stored row', async () => {
    const fake = fakeClient({
      insertError: { code: '23505' },
      lookupError: { code: 'PGRST500' },
    });
    const store = createScheduledFailureReceiptStore(fake.client);
    await expect(store.insertOnce(receipt)).rejects.toThrow('scheduled_failure_receipt_lookup_failed');
  });
});
