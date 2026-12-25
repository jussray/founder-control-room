import { pathToFileURL } from 'node:url';

export const PROOF_URLS = Object.freeze([
  'https://api.foundercontrolroom.org/health',
  'https://api.foundercontrolroom.org/version',
  'https://foundercontrolroom.org/version',
]);
export function classifyProbe(status, service) {
  if (status === 401 || status === 403) return 'BLOCKED_ACCESS';
  if (status >= 300 && status < 400) return 'BLOCKED_REDIRECT';
  if (status === 200) return service === 'founder-control-room' ? 'REACHABLE' : 'BLOCKED_IDENTITY';
  return 'UNVERIFIED';
}
export function hasBlocker(results) {
  return results.some(result => result.state.startsWith('BLOCKED_'));
}
// Redacted diagnostic categories only. Do not record raw headers, cookies,
// redirect locations, request identifiers, client IPs, or response bodies.
export function describeProofResponse(headers, url) {
  const service = headers.get('x-founder-control-room-service');
  const mime = (headers.get('content-type') ?? '').split(';', 1)[0].trim().toLowerCase();
  const mitigate = headers.get('cf-mitigated');
  const location = headers.get('location');
  let redirectClass = 'absent';
  if (location !== null) {
    try {
      const target = new URL(location, url);
      const original = new URL(url);
      if (target.protocol !== 'https:' && target.protocol !== 'http:') redirectClass = 'other_scheme';
      else if (target.hostname.endsWith('.cloudflareaccess.com')) redirectClass = 'access_login_host';
      else if (target.origin === original.origin) redirectClass = 'same_origin';
      else redirectClass = 'other_origin';
    } catch { redirectClass = 'invalid'; }
  }
  return {
    serviceIdentity: service === 'founder-control-room' ? 'canonical' : service === null ? 'absent' : 'other',
    contentFamily: mime === 'application/json' || mime.endsWith('+json') ? 'json' : mime === 'text/html' ? 'html' : mime === 'text/plain' ? 'plain' : mime ? 'other' : 'absent',
    edgeRequestMarkerPresent: headers.has('cf-ray'),
    edgeMitigation: mitigate === null ? 'absent' : mitigate === 'challenge' ? 'challenge' : 'other',
    redirectClass,
  };
}
export async function probeProofAccess(fetcher = globalThis.fetch) {
  return Promise.all(PROOF_URLS.map(async url => {
    try {
      const response = await fetcher(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const status = response.status;
      const state = classifyProbe(status, response.headers.get('x-founder-control-room-service'));
      const diagnostic = describeProofResponse(response.headers, url);
      // Disposal is best-effort. A cleanup failure must not erase an already
      // observed HTTP denial or identity result. Never read the response body.
      try { await response.body?.cancel(); } catch { /* No raw cleanup errors. */ }
      return { url, status, state, diagnostic };
    } catch {
      return { url, status: 0, state: 'UNVERIFIED' };
    }
  }));
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const results = await probeProofAccess();
  console.log(JSON.stringify({ contract: 'fcr/proof-access-preflight@v1', results, runtimeVerified: false, deploymentAuthorized: false }));
  if (hasBlocker(results)) {
    console.error('::error::Explicit proof access or identity blocker. Resolve the effective proof boundary before production mutation.');
    process.exitCode = 1;
  } else if (results.some(result => result.state === 'UNVERIFIED')) {
    console.warn('::warning::Proof transport remains unverified; existing approved recovery and mandatory post-deploy checks remain in force.');
  }
}
