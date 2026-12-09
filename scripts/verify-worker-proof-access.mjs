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
export async function probeProofAccess(fetcher = globalThis.fetch) {
  return Promise.all(PROOF_URLS.map(async url => {
    try {
      const response = await fetcher(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10000) });
      const state = classifyProbe(response.status, response.headers.get('x-founder-control-room-service'));
      await response.body?.cancel();
      return { url, status: response.status, state };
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
