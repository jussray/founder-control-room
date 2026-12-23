/**
 * Append-only evidence ledger. Entries are hash-chained so a later edit
 * breaks verification; no entry may claim PASS without an evidence id.
 * The chain proves integrity of the record, not truth of the claim.
 */
export interface LedgerEntry {
  id: string;
  gateId: string;
  headSha: string;
  status: 'PASS' | 'FAIL' | 'UNKNOWN' | 'SKIPPED';
  evidenceId: string;
  recordedAt: string;
  prevHash: string;
  hash: string;
}

function digest(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    h1 = Math.imul(h1 ^ input.charCodeAt(i), 0x01000193) >>> 0;
    h2 = Math.imul(h2 + input.charCodeAt(i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function appendEvidence(
  ledger: LedgerEntry[],
  entry: Omit<LedgerEntry, 'prevHash' | 'hash'>,
): LedgerEntry[] {
  if (entry.status === 'PASS' && !entry.evidenceId.trim()) {
    throw new Error('evidence ledger: PASS without evidenceId is fabricated proof');
  }
  if (!/^[0-9a-f]{40}$/.test(entry.headSha)) throw new Error('evidence ledger: headSha must be exact');
  const prevHash = ledger.length ? ledger[ledger.length - 1].hash : 'genesis';
  const hash = digest([prevHash, entry.id, entry.gateId, entry.headSha, entry.status, entry.evidenceId, entry.recordedAt].join('|'));
  return [...ledger, { ...entry, prevHash, hash }];
}

export function verifyLedger(ledger: LedgerEntry[]): boolean {
  let prevHash = 'genesis';
  for (const entry of ledger) {
    if (entry.prevHash !== prevHash) return false;
    const expected = digest([prevHash, entry.id, entry.gateId, entry.headSha, entry.status, entry.evidenceId, entry.recordedAt].join('|'));
    if (entry.hash !== expected) return false;
    prevHash = entry.hash;
  }
  return true;
}
