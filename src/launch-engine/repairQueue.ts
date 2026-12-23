/** Repair queue: batches of ten, oldest first, duplicates named not re-fired. */
export interface RepairItem {
  repo: string;
  pr: number | null;
  title: string;
  createdAt: string;
  lane: 'repair' | 'evidence-recovery' | 'founder-credential' | 'diagnose';
}

export function batchRepairs(items: RepairItem[], batchSize = 10): RepairItem[][] {
  const size = Math.max(1, Math.min(10, Math.floor(batchSize) || 10));
  const seen = new Set<string>();
  const unique = items.filter((item) => {
    const key = `${item.repo.toLowerCase()}#${item.pr ?? item.title.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const batches: RepairItem[][] = [];
  for (let i = 0; i < unique.length; i += size) batches.push(unique.slice(i, i + size));
  return batches;
}
