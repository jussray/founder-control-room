import type { SupabaseClient } from '@supabase/supabase-js';

export const SCHEDULED_FAILURE_RECEIPT_DISPOSITIONS = ["security-or-authority-review","payment-review","executed-failure-review","interrupted-review","conditional-job-review","zero-step-failure-review","workflow-no-jobs","historical-head","superseded-attempt"] as const;
export type ScheduledFailureReceiptDisposition = typeof SCHEDULED_FAILURE_RECEIPT_DISPOSITIONS[number];

export interface ScheduledFailureReceipt {
  repository: 'jussray/founder-control-room';
  classifierSha: string;
  runId: number;
  runAttempt: number;
  headSha: string;
  workflowId: number;
  workflowName: string;
  runConclusion: string;
  disposition: ScheduledFailureReceiptDisposition;
  recommendedOwner: string | null;
}

export type ScheduledFailureReceiptStoreResult = 'stored' | 'duplicate';

export interface ScheduledFailureReceiptStore {
  insertOnce(receipt: ScheduledFailureReceipt): Promise<ScheduledFailureReceiptStoreResult>;
}

const COLUMNS = 'repository,classifier_sha,run_id,run_attempt,head_sha,workflow_id,workflow_name,run_conclusion,disposition,recommended_owner';

function rowMatches(row: Record<string, unknown> | null, receipt: ScheduledFailureReceipt): boolean {
  return Boolean(row)
    && row?.repository === receipt.repository
    && row?.classifier_sha === receipt.classifierSha
    && row?.run_id === receipt.runId
    && row?.run_attempt === receipt.runAttempt
    && row?.head_sha === receipt.headSha
    && row?.workflow_id === receipt.workflowId
    && row?.workflow_name === receipt.workflowName
    && row?.run_conclusion === receipt.runConclusion
    && row?.disposition === receipt.disposition
    && (row?.recommended_owner ?? null) === receipt.recommendedOwner;
}

async function findStored(
  supabase: SupabaseClient,
  receipt: ScheduledFailureReceipt,
): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase
    .from('scheduled_failure_receipts')
    .select(COLUMNS)
    .eq('repository', receipt.repository)
    .eq('run_id', receipt.runId)
    .eq('run_attempt', receipt.runAttempt)
    .eq('head_sha', receipt.headSha)
    .maybeSingle();
  if (error) throw new Error('scheduled_failure_receipt_lookup_failed');
  return data as Record<string, unknown> | null;
}

export function createScheduledFailureReceiptStore(
  supabase: SupabaseClient,
): ScheduledFailureReceiptStore {
  return {
    async insertOnce(receipt) {
      const { error } = await supabase.from('scheduled_failure_receipts').insert({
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
      });
      if (!error) return 'stored';
      if ((error as { code?: string }).code !== '23505') {
        throw new Error('scheduled_failure_receipt_store_failed');
      }

      const existing = await findStored(supabase, receipt);
      if (!rowMatches(existing, receipt)) {
        throw new Error('scheduled_failure_receipt_conflict');
      }
      return 'duplicate';
    },
  };
}

export const scheduledFailureReceiptStore: ScheduledFailureReceiptStore = {
  async insertOnce(receipt) {
    const { supabase } = await import('./supabaseClient.js');
    return createScheduledFailureReceiptStore(supabase).insertOnce(receipt);
  },
};
