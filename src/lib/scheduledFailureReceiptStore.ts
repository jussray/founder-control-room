import { supabase } from './supabaseClient.js';

export interface ScheduledFailureReceipt {
 repository: string;
 runId: number;
 runAttempt: number;
 headSha: string;
 disposition: 'review-required' | 'historical';
}

export const scheduledFailureReceiptStore = {
 async insertOnce(receipt: ScheduledFailureReceipt): Promise<boolean> {
  const { error } = await supabase.from('scheduled_failure_receipts').insert({
   repository: receipt.repository,
   run_id: receipt.runId,
   run_attempt: receipt.runAttempt,
   head_sha: receipt.headSha,
   disposition: receipt.disposition,
  });
  if (!error) return true;
  if (error.code === '23505') return false;
  throw new Error('scheduled_failure_receipt_store_failed');
 },
};
