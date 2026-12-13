import { randomUUID } from 'node:crypto';
import type { FcrBrowserWitnessObservation } from '../providers/RepositoryProvider.js';

const fcr = 'founder-control-room';
const canonicalUrls = ['https://api.foundercontrolroom.org/version', 'https://foundercontrolroom.org/version'] as const;
const fullSha = /^[a-f0-9]{40}$/;
const proofAgeMs = 60 * 60 * 1000;

const emptyWitness = { status: 'unknown' as const, references: [] as string[], checkedAt: null };

export function classifyFcrBrowserWitness(
  witness: FcrBrowserWitnessObservation | null, now = Date.now(),
): { status: 'verified' | 'blocked' | 'unknown'; references: string[]; checkedAt: string | null } {
  if (!witness || witness.status === 'unknown') return emptyWitness;
  const started = Date.parse(witness.startedAt);
  if (!Number.isFinite(now) || !Number.isFinite(started) || started > now || now - started >= proofAgeMs) return emptyWitness;
  const references = [`workflow:${witness.runId}:attempt:${witness.attempt}`,
    ...(witness.jobId ? [`job:${witness.jobId}`] : [])];
  return { status: witness.status, references, checkedAt: witness.startedAt };
}

export async function verifyFcrLiveVersion(
  expectedSha: string, witness: FcrBrowserWitnessObservation | null, now = Date.now(), fetcher = fetch,
): Promise<ReturnType<typeof classifyFcrBrowserWitness>> {
  if (!fullSha.test(expectedSha)) return emptyWitness;
  const proof = classifyFcrBrowserWitness(witness, now);
  if (proof.status !== 'verified') return proof;
  const { references, checkedAt } = proof;

  try {
    const signal = AbortSignal.timeout(8000);
    const nonce = randomUUID();
    const observed = await Promise.all(canonicalUrls.map(async (url) => {
      const res = await fetcher(url + '?fcr_tracker_witness=' + nonce, {
        method: 'GET', redirect: 'error', signal, headers: { 'Cache-Control': 'no-cache', Accept: 'application/json' },
      });
      if (res.status !== 200 || res.headers.get('x-founder-control-room-service') !== fcr) return null;
      const body = await res.json() as { service?: unknown; gitSha?: unknown } | null;
      return body?.service === fcr && typeof body.gitSha === 'string' && fullSha.test(body.gitSha)
        ? body.gitSha : null;
    }));
    if (observed.some(value => value !== null && value !== expectedSha)) {
      return { status: 'blocked', references, checkedAt };
    }
    if (observed.some(value => value === null)) return emptyWitness;
    // Preserve the workflow witness time, not the refresh time, for freshness.
    return { status: 'verified', references: [...references, ...canonicalUrls], checkedAt };
  } catch {
    return emptyWitness;
  }
}
