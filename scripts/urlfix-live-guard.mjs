import { checkRequestUrl } from './external-site-snapshot.mjs';

// Fixed first-party public origins; no caller-controlled hosts or non-read methods.
const origins = new Set(['https://sekretbip.net', 'https://api.sekretbip.net']);
export async function checkLiveRequest(raw, method, lookupFn) {
  let url;
  try { url = new URL(raw); } catch { return false; }
  if (!origins.has(url.origin) || url.username || url.password ||
      !['GET','HEAD'].includes(method)) return false;
  return (await checkRequestUrl(url.href, lookupFn)).ok === true;
}
export function markerSha(value) {
  return typeof value === 'string' && /^[a-f0-9]{40}$/.test(value) ? value : null;
}
export function classifyLiveObservation({ expected, pages, worker, blocked, passed }) {
  if (!markerSha(expected) || pages !== expected || worker !== expected) return 'BLOCKED_RUNTIME_DRIFT';
  if (blocked) return 'BLOCKED_DESTINATION_GUARD';
  return passed ? 'NOT_REPRODUCED' : 'OBSERVED';
}
