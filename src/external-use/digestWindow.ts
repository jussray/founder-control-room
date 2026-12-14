// PostgreSQL can return offsets and microseconds; lexical comparison and
// Date.parse alone can disagree with database timestamp predicates.
export function parseObservationInstant(value: string): bigint {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) throw new Error("external_use_invalid_observation_timestamp");
  const seconds = Date.parse(match[1] + match[3]);
  if (!Number.isFinite(seconds)) throw new Error("external_use_invalid_observation_timestamp");
  return BigInt(seconds) * 1000000n + BigInt((match[2] ?? "").padEnd(9, "0"));
}

export function countNewListedFindings(
  items: readonly { firstSeenAt: string }[],
  start: string,
  end: string,
): number {
  const lower = parseObservationInstant(start);
  const upper = parseObservationInstant(end);
  if (lower > upper) throw new Error("external_use_invalid_observation_window");
  return items.filter(item => {
    const seen = parseObservationInstant(item.firstSeenAt);
    return seen >= lower && seen <= upper;
  }).length;
}
