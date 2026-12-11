import { createHash } from 'node:crypto';

const LIMIT = 100;
const ID = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,239}$/;
const key = (...values) => JSON.stringify(values);
const hash = text => createHash('sha256').update(text).digest('hex');
function id(value) {
  if (typeof value !== 'string' || !ID.test(value)) throw new Error('invalid identity');
  return value;
}
function time(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) || !Number.isFinite(Date.parse(value))) throw new Error('invalid UTC timestamp');
  const normalized = new Date(value).toISOString();
  if (normalized.slice(0,19) !== value.slice(0,19)) throw new Error('invalid calendar date');
  return normalized;
}
function scopeKey(s) { return key(id(s.owner),id(s.provider),id(s.platform),id(s.account)); }
function normalizedText(value) {
  if (typeof value !== 'string' || value.length > 100000) throw new Error('invalid text');
  return value.normalize('NFC').replace(/\s+/gu,' ').trim();
}


async function readWithDeadline(reader, request, timeoutMs) {
  const controller = new AbortController();
  let timer;
  let timedOut = false;
  try {
    return await Promise.race([
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          timedOut = true;
          reject(new Error('reader deadline'));
          controller.abort();
        }, timeoutMs);
      }),
      Promise.resolve().then(() => reader({...request, signal:controller.signal})),
    ]);
  } catch {
    throw new Error(timedOut ? 'reader_timeout' : 'reader_or_validation_failure');
  } finally {
    clearTimeout(timer);
  }
}

/** Read-only, bounded historical observation. The reader must already be
 * authorized by the caller for this exact owner/account. No credentials,
 * publication authority, persistence, or provider coverage guarantees. */
export async function collectPublishingHistory({scope,from,to,readPage,maxPages=10,pageTimeoutMs=30000}) {
  scope = Object.freeze({owner:scope?.owner,provider:scope?.provider,platform:scope?.platform,account:scope?.account});
  const identity = scopeKey(scope);
  const start = time(from), end = time(to);
  if (start >= end || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > LIMIT || !Number.isInteger(pageTimeoutMs) || pageTimeoutMs < 1 || pageTimeoutMs > 60000 || typeof readPage !== 'function') throw new Error('invalid scan bounds');
  const records = new Map(), conflicts = new Set(), seen = new Set();
  let cursor = null, pages = 0, state = 'UNKNOWN', reason = 'not_started';
  while (pages < maxPages) {
    let page, staged = [];
    try {
      page = await readWithDeadline(readPage,{scope:{...scope},from:start,to:end,cursor},pageTimeoutMs);
      if (scopeKey(page.scope) !== identity || time(page.from) !== start || time(page.to) !== end || !Array.isArray(page.records) || page.records.length > 1000 || !Object.hasOwn(page,'nextCursor')) throw new Error('page boundary mismatch');
      if (page.nextCursor !== null && (typeof page.nextCursor !== 'string' || !page.nextCursor || page.nextCursor.length > 4096)) throw new Error('invalid continuation');
      staged = page.records.map(r => {
        if (scopeKey(r.scope) !== identity) throw new Error('record boundary mismatch');
        const externalId = id(r.externalId), publishedAt = time(r.publishedAt), observedAt = time(r.observedAt), evidenceRef = id(r.evidenceRef);
        if (publishedAt < start || publishedAt >= end || observedAt < publishedAt) throw new Error('record outside time boundary');
        const normalized = normalizedText(r.text);
        return {scope:{owner:scope.owner,provider:scope.provider,platform:scope.platform,account:scope.account},externalId,publishedAt,observedAt,evidenceRef,textHash:normalized?hash(normalized):null};
      });
    } catch (error) {
      state = pages ? 'PARTIAL' : 'UNKNOWN'; reason = error?.message === 'reader_timeout' ? 'reader_timeout' : 'reader_or_validation_failure'; break;
    }
    pages++;
    for (const r of staged) {
      const k = r.externalId, prior = records.get(k);
      if (prior && (prior.textHash !== r.textHash || prior.publishedAt !== r.publishedAt)) conflicts.add(k);
      if (!prior) records.set(k,r);
    }
    if (page.nextCursor === null) { state='EXHAUSTED'; reason='reader_returned_terminal_page'; break; }
    if (seen.has(page.nextCursor)) { state='PARTIAL'; reason='cursor_cycle'; break; }
    seen.add(page.nextCursor); cursor=page.nextCursor;
    state='PARTIAL'; reason='page_limit';
  }
  return {contract:'fcr/publishing-history-observation@v1',scope:{owner:scope.owner,provider:scope.provider,platform:scope.platform,account:scope.account},from:start,to:end,pages,state,reason,providerCompleteness:'UNKNOWN',records:[...records.values()].filter(r=>!conflicts.has(r.externalId)),conflicts:[...conflicts],authorizesPublication:false};
}

function copyScope(scope) {
  return {owner:id(scope?.owner),provider:id(scope?.provider),platform:id(scope?.platform),account:id(scope?.account)};
}

/** Treat saved observations as untrusted until their metadata and all records
 * have passed validation, even records that will later be quarantined. */
function normalizeObservation(scan) {
  if (scan?.contract !== 'fcr/publishing-history-observation@v1' ||
      scan.providerCompleteness !== 'UNKNOWN' || scan.authorizesPublication !== false ||
      !Array.isArray(scan.records) || !Array.isArray(scan.conflicts) ||
      !Number.isInteger(scan.pages) || scan.pages < 0 || scan.pages > LIMIT ||
      scan.records.length + scan.conflicts.length > scan.pages * 1000) throw new Error('invalid scan');
  const reasonByState = {
    EXHAUSTED: ['reader_returned_terminal_page'],
    PARTIAL: ['reader_timeout','reader_or_validation_failure','cursor_cycle','page_limit'],
    UNKNOWN: ['reader_timeout','reader_or_validation_failure'],
  };
  if (!Object.hasOwn(reasonByState,scan.state) || !reasonByState[scan.state].includes(scan.reason) ||
      (scan.state === 'UNKNOWN' ? scan.pages !== 0 : scan.pages < 1)) throw new Error('invalid scan state');
  const scope = copyScope(scan.scope), identity = scopeKey(scope);
  const from = time(scan.from), to = time(scan.to);
  if (from >= to) throw new Error('invalid scan window');
  const conflicts = scan.conflicts.map(id);
  const records = scan.records.map(r => {
    if (scopeKey(r.scope) !== identity) throw new Error('record scope mismatch');
    const externalId = id(r.externalId), evidenceRef = id(r.evidenceRef);
    const publishedAt = time(r.publishedAt), observedAt = time(r.observedAt);
    if (publishedAt < from || publishedAt >= to || observedAt < publishedAt) throw new Error('record outside time boundary');
    if (r.textHash !== null && (typeof r.textHash !== 'string' || !/^[a-f0-9]{64}$/.test(r.textHash))) throw new Error('invalid text hash');
    return {scope:copyScope(scope),externalId,evidenceRef,publishedAt,observedAt,textHash:r.textHash};
  });
  return {scope,from,to,pages:scan.pages,state:scan.state,reason:scan.reason,records,conflicts};
}

/** Exact normalized text matches are candidates, not duplicate declarations
 * or original-author attribution. Never group across owner boundaries. */
export function reconcilePublishingHistory(scans) {
  if (!Array.isArray(scans) || scans.length > LIMIT) throw new Error('invalid scan collection');
  let entryCount = 0;
  const normalized = scans.map(scan => {
    if (!Array.isArray(scan?.records) || !Array.isArray(scan?.conflicts)) throw new Error('invalid scan');
    entryCount += scan.records.length + scan.conflicts.length;
    if (entryCount > 100000) throw new Error('invalid scan collection size');
    return normalizeObservation(scan);
  });
  const rows = new Map(), conflicting = new Set(), groups = new Map();
  for (const scan of normalized) {
    const scope = scopeKey(scan.scope);
    for (const externalId of scan.conflicts) conflicting.add(key(scope,externalId));
    for (const r of scan.records) {
      const k=key(scope,r.externalId), prior=rows.get(k);
      if (prior && (prior.textHash!==r.textHash || prior.publishedAt!==r.publishedAt)) conflicting.add(k);
      if (!prior) rows.set(k,r);
    }
  }
  for (const [k,r] of rows) {
    if (conflicting.has(k) || r.textHash === null) continue;
    const g=key(r.scope.owner,r.textHash);
    const list=groups.get(g)??[];list.push({scope:r.scope,externalId:r.externalId,evidenceRef:r.evidenceRef});groups.set(g,list);
  }
  return {contract:'fcr/publishing-history-reconciliation@v1',candidateGroups:[...groups.values()].filter(g=>g.length>1).map(records=>({classification:'EXACT_TEXT_MATCH_CANDIDATE',records,originalAuthor:'UNKNOWN'})),conflictCount:conflicting.size,coverage:normalized.map(s=>({scope:s.scope,from:s.from,to:s.to,pages:s.pages,state:s.state,reason:s.reason,providerCompleteness:'UNKNOWN'})),authorizesPublication:false,authorizesDeletion:false};
}
