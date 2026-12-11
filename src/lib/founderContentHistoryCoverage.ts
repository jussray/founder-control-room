import type { StoredFounderContentPost } from './founderContentLifecycleStore.js';

const VALID_ID = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const valid = (value: unknown): value is string => typeof value === 'string' && VALID_ID.test(value);
function safeTime(value: unknown): string | null {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return null;
  return new Date(value).toISOString();
}
function isHttps(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

/** Bounded existing-ledger observation only; no provider call or write authority. */
export function summarizeFounderHistoryCoverage(
  owner: string, posts: readonly StoredFounderContentPost[], limit: number,
) {
  if (!valid(owner)) throw new Error('invalid owner boundary');
  if (!Array.isArray(posts) || !Number.isInteger(limit) || limit < 1 || limit > 200 || posts.length > limit) {
    throw new Error('invalid sample limit');
  }
  // Never return a partial summary from a cross-owner result.
  if (posts.some(post => post?.founderUserId !== owner)) throw new Error('owner boundary mismatch');
  const seen = new Map<string, { hash: string; timestamp: string; permalink: string; platform: string }>();
  const conflicts = new Set<string>();
  let repeatedReceiptRows = 0;
  let ineligibleRows = 0;
  for (const post of posts) {
    const timestamp = safeTime(post.postedAt);
    if (post.status !== 'posted' || post.providerWriteState !== 'verified_published' ||
        !valid(post.provider) || !valid(post.platform) || !valid(post.accountId) ||
        !valid(post.externalPostId) || typeof post.contentHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(post.contentHash) || !timestamp ||
        !isHttps(post.permalink) || typeof post.permalink !== 'string') {
      ineligibleRows++;
      continue;
    }
    const key = JSON.stringify([post.provider, post.platform, post.accountId, post.externalPostId]);
    const candidate = { hash: post.contentHash, timestamp, permalink: post.permalink, platform: post.platform };
    const prior = seen.get(key);
    if (prior) {
      repeatedReceiptRows++;
      if (prior.hash !== candidate.hash || prior.timestamp !== candidate.timestamp || prior.permalink !== candidate.permalink) {
        conflicts.add(key);
      }
    } else seen.set(key, candidate);
  }
  const byHash = new Map<string, number>();
  const byPlatform = new Map<string, number>();
  let uniqueReceiptIdentities = 0;
  for (const [key, row] of seen) {
    if (conflicts.has(key)) continue;
    uniqueReceiptIdentities++;
    byHash.set(row.hash, (byHash.get(row.hash) ?? 0) + 1);
    byPlatform.set(row.platform, (byPlatform.get(row.platform) ?? 0) + 1);
  }
  return {
    contract: 'fcr/founder-content-history-coverage@v1',
    evidenceSource: 'EXISTING_FCR_LEDGER_SAMPLE',
    sampleState: posts.length === limit ? 'AT_LIMIT' : 'BELOW_LIMIT',
    sampleLimit: limit, sampledRows: posts.length, uniqueReceiptIdentities,
    repeatedReceiptRows, ineligibleRows, conflictingReceiptIdentities: conflicts.size,
    payloadHashMatchCandidateGroups: [...byHash.values()].filter(count => count > 1).length,
    byPlatform: Object.fromEntries(byPlatform),
    providerCompleteness: 'UNKNOWN',
    externalPublicationVerification: 'UNKNOWN',
    originalAuthor: 'UNKNOWN',
    authorizesPublication: false, authorizesDeletion: false, authorizesExternalSharing: false,
  } as const;
}
