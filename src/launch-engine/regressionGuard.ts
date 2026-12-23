/** Never fail twice: a recurring failure class requires a named guard. */
export interface FailureOccurrence { fingerprint: string; headSha: string; seenAt: string }
export interface GuardRequirement { fingerprint: string; occurrences: number; guard: string | null; satisfied: boolean }

export function fingerprintFailure(repo: string, check: string, cause: string): string {
  return `${repo.toLowerCase()}::${check.toLowerCase()}::${cause.toLowerCase().replace(/\s+/g, '-')}`;
}

export function requiredGuards(
  occurrences: FailureOccurrence[],
  guards: Record<string, string>,
  recurrenceThreshold = 2,
): GuardRequirement[] {
  const counts = new Map<string, number>();
  for (const occ of occurrences) counts.set(occ.fingerprint, (counts.get(occ.fingerprint) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, n]) => n >= recurrenceThreshold)
    .map(([fingerprint, occurrencesCount]) => ({
      fingerprint,
      occurrences: occurrencesCount,
      guard: guards[fingerprint]?.trim() || null,
      satisfied: Boolean(guards[fingerprint]?.trim()),
    }))
    .sort((a, b) => b.occurrences - a.occurrences);
}
