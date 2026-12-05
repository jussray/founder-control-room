export const EMPTY_DIGEST_HEARTBEAT_MS = 24 * 60 * 60_000;

interface DigestState {
  itemCount: number;
  newItemCount: number;
  warnings: readonly string[];
}

interface SentDigestReceipt {
  item_count: unknown;
  new_item_count: unknown;
  warnings: unknown;
  completed_at: unknown;
  resend_email_id: unknown;
}

/** Suppress only an unchanged empty digest with recent acknowledged delivery. */
export function shouldSuppressEmptyDigest(
  current: DigestState,
  previous: SentDigestReceipt | null,
  now: Date,
): boolean {
  if (current.itemCount !== 0 || current.newItemCount !== 0 || !previous) return false;
  if (previous.item_count !== 0 || previous.new_item_count !== 0) return false;
  if (typeof previous.resend_email_id !== 'string' || !previous.resend_email_id.trim()) return false;
  if (typeof previous.completed_at !== 'string') return false;
  const age = now.getTime() - Date.parse(previous.completed_at);
  if (!Number.isFinite(age) || age < 0 || age >= EMPTY_DIGEST_HEARTBEAT_MS) return false;
  if (!Array.isArray(previous.warnings) || !previous.warnings.every((value: unknown) => typeof value === 'string')) return false;
  return JSON.stringify([...new Set(current.warnings)].sort()) ===
    JSON.stringify([...new Set(previous.warnings as string[])].sort());
}
