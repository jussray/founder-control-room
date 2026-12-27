// Unmounted public-projection adapter. Only trusted release configuration may
// supply the exact, separately editorial-reviewed artifact and digest.
import { createHash } from 'node:crypto';

export const PUBLIC_RESEARCH_ENDPOINT = 'https://api.foundercontrolroom.org/public/opportunity-research/v1';
export const PUBLIC_RESEARCH_ORIGIN = 'https://www.jussco.company';
const CONTRACT = 'jussco/public-opportunity-signals@v1';
const MANIFEST = 'jussco/public-opportunity-publication@v1';
const MAX_BYTES = 16_384;
const MAX_AGE = 7 * 86_400_000;
const allowedPaths = {
  'openai.com': /^\/index\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/,
  'developers.google.com': /^\/search\/blog\/20[0-9]{2}\/(?:0[1-9]|1[0-2])\/[a-z0-9]+(?:-[a-z0-9]+)*$/,
};
function exactObject(value, keys) {
  return value !== null && typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype &&
    Object.keys(value).length === keys.length &&
    keys.every(key => Object.hasOwn(value, key));
}
function canonicalInstant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return NaN;
  const n = Date.parse(value);
  return Number.isFinite(n) && new Date(n).toISOString() === value ? n : NaN;
}
function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  return canonicalInstant(value + 'T00:00:00.000Z');
}
function title(value, max) {
  return typeof value === 'string' && value.length <= max &&
    value.length > 0 && value === value.trim() &&
    /[\p{L}\p{N}]/u.test(value) && !/[\p{C}\p{Zl}\p{Zp}<>@]/u.test(value);
}
function approvedUrl(value) {
  if (typeof value !== 'string' || value.length > 320) return false;
  try {
    const url = new URL(value);
    // WHATWG search/hash can be empty despite a literal ? or #.
    // Requiring only origin + pathname rejects their equivalent URL aliases.
    return url.href === value && value === url.origin + url.pathname &&
      url.protocol === 'https:' && !url.username &&
      !url.password && !url.port && !url.search && !url.hash &&
      Object.hasOwn(allowedPaths, url.hostname) &&
      allowedPaths[url.hostname].test(url.pathname);
  } catch { return false; }
}
function compilePublication(raw, reviewedSha256) {
  if (typeof raw !== 'string' || !raw.length || Buffer.byteLength(raw) > MAX_BYTES ||
      typeof reviewedSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(reviewedSha256) ||
      createHash('sha256').update(raw, 'utf8').digest('hex') !== reviewedSha256) return null;
  try {
    const manifest = JSON.parse(raw);
    // Only canonical JSON is accepted. Reject duplicate keys/ambiguous raw
    // encodings instead of guessing what an editor thought they reviewed.
    if (JSON.stringify(manifest) !== raw ||
        !exactObject(manifest, ['contract','reviewedAt','expiresAt','opportunities']) ||
        manifest.contract !== MANIFEST) return null;
    const reviewed = canonicalInstant(manifest.reviewedAt);
    const expires = canonicalInstant(manifest.expiresAt);
    if (!Number.isFinite(reviewed) || !Number.isFinite(expires) ||
        expires <= reviewed || expires - reviewed > MAX_AGE ||
        !Array.isArray(manifest.opportunities) || manifest.opportunities.length < 1 ||
        manifest.opportunities.length > 3) return null;
    const seen = new Set();
    const titles = new Set();
    const opportunities = [];
    for (const topic of manifest.opportunities) {
      if (!exactObject(topic, ['title','sources']) || !title(topic.title,120) ||
          titles.has(topic.title) || !Array.isArray(topic.sources) ||
          topic.sources.length < 1 || topic.sources.length > 3) return null;
      titles.add(topic.title);
      const sources = [];
      for (const item of topic.sources) {
        if (!exactObject(item, ['title','url','publishedAt']) ||
            !title(item.title,200) || !approvedUrl(item.url) || seen.has(item.url) ||
            !Number.isFinite(dateOnly(item.publishedAt)) || dateOnly(item.publishedAt) > reviewed) return null;
        seen.add(item.url);
        // Fixed public projection only. A reviewed source link is not evidence
        // of market demand, customer interest, competition or revenue.
        sources.push({title:item.title,url:item.url,publishedAt:item.publishedAt,evidenceState:'unverified'});
      }
      opportunities.push({title:topic.title,sources});
    }
    return {reviewed,expires,body:JSON.stringify({contract:CONTRACT,opportunities})};
  } catch { return null; }
}

/** Only a server-owned release composer can supply these parameters.
 * No request-derived manifest, hash, clock, credentials or provider adapter.
 * Call for the exact route after protected source and editorial approval.
 */
export function createPublicOpportunityResearch({publicationJson,reviewedSha256} = {}) {
  const publication = compilePublication(publicationJson,reviewedSha256);
  return function publicOpportunityResearch(request) {
    const origin = request.headers.get('origin');
    const headers = {'Content-Type':'application/json; charset=utf-8',
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Vary':'Origin'};
    if (origin === PUBLIC_RESEARCH_ORIGIN) headers['Access-Control-Allow-Origin'] = origin;
    const error = (status,code,more={}) => new Response(JSON.stringify({error:code}),
      {status,headers:{...headers,...more}});
    if (request.url !== PUBLIC_RESEARCH_ENDPOINT) return error(404,'NOT_FOUND');
    if (origin !== PUBLIC_RESEARCH_ORIGIN) return error(403,'ORIGIN_NOT_ALLOWED');
    if (request.method !== 'GET') return error(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
    if (request.body !== null || request.headers.has('transfer-encoding') ||
        (request.headers.has('content-length') && request.headers.get('content-length') !== '0') ||
        request.headers.has('authorization') || request.headers.has('cookie')) {
      return error(400,'UNSUPPORTED_REQUEST');
    }
    const now=Date.now();
    if (!publication || !Number.isFinite(now) ||
        now < publication.reviewed || now >= publication.expires) {
      return error(503,'RESEARCH_PUBLICATION_UNAVAILABLE');
    }
    return new Response(publication.body,{status:200,headers});
  };
}
