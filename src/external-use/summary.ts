/** Rows must be ordered by last_seen_at DESC by the database. */
export interface ExternalUseSummaryRow {
  source: string;
  classification: string;
  last_seen_at: string;
}

export function buildExternalUseSummary(
  rows: readonly ExternalUseSummaryRow[],
  exactCount: number | null | undefined,
) {
  if (typeof exactCount !== "number" || !Number.isSafeInteger(exactCount) || exactCount < rows.length) {
    throw new Error("External-use count unavailable");
  }
  const byClassification = new Map<string, number>();
  const bySource = new Map<string, number>();
  for (const row of rows) {
    byClassification.set(row.classification, (byClassification.get(row.classification) ?? 0) + 1);
    bySource.set(row.source, (bySource.get(row.source) ?? 0) + 1);
  }
  return {
    total: exactCount,
    byClassification: Object.fromEntries(byClassification),
    bySource: Object.fromEntries(bySource),
    newestSeenAt: rows[0]?.last_seen_at ?? null,
    breakdownSampleSize: rows.length,
    breakdownComplete: exactCount === rows.length,
  };
}
