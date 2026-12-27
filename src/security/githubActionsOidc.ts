import {
  createPublicKey,
  verify as verifySignature,
  type JsonWebKey as NodeJsonWebKey,
} from 'node:crypto';

export const GITHUB_ACTIONS_OIDC_ISSUER = 'https://token.actions.githubusercontent.com' as const;
export const GITHUB_ACTIONS_OIDC_JWKS = 'https://token.actions.githubusercontent.com/.well-known/jwks' as const;
const MAX_TOKEN_AGE_MS = 10 * 60_000;
const MAX_CLOCK_SKEW_MS = 60_000;

export interface GitHubActionsOidcExpectation {
  audience: string;
  repository: string;
  ref: string;
  sha?: string;
  eventName?: string;
  workflowRef?: string;
  subject?: string | readonly string[];
}
export interface GitHubActionsOidcClaims {
  iss?: unknown; aud?: unknown; exp?: unknown; iat?: unknown; nbf?: unknown; jti?: unknown;
  sub?: unknown; repository?: unknown; ref?: unknown; sha?: unknown; event_name?: unknown; workflow_ref?: unknown;
}
function base64UrlJson(segment: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(Buffer.from(segment, 'base64url').toString('utf8')) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not_object');
    return parsed as Record<string, unknown>;
  } catch { throw new Error('github_oidc_malformed'); }
}
function audienceIncludes(value: unknown, expected: string): boolean {
  if (typeof value === 'string') return value === expected;
  return Array.isArray(value) && value.some((item) => item === expected);
}
async function fetchJwk(kid: string): Promise<NodeJsonWebKey> {
  const response = await fetch(GITHUB_ACTIONS_OIDC_JWKS, {
    headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`github_oidc_jwks_unavailable:${response.status}`);
  const payload = await response.json() as { keys?: NodeJsonWebKey[] };
  const key = payload.keys?.find((candidate) => candidate.kid === kid);
  if (!key) throw new Error('github_oidc_key_not_found');
  return key;
}
export async function verifyGitHubActionsOidcToken(
  token: string,
  expectation: GitHubActionsOidcExpectation,
  options: { now?: Date; fetchJwk?: (kid: string) => Promise<NodeJsonWebKey> } = {},
): Promise<GitHubActionsOidcClaims> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('github_oidc_malformed');
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  const header = base64UrlJson(encodedHeader);
  const claims = base64UrlJson(encodedPayload) as GitHubActionsOidcClaims;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) throw new Error('github_oidc_header_invalid');
  const jwk = await (options.fetchJwk ?? fetchJwk)(header.kid);
  const key = createPublicKey({ key: jwk, format: 'jwk' });
  const verified = verifySignature('RSA-SHA256', Buffer.from(`${encodedHeader}.${encodedPayload}`), key, Buffer.from(encodedSignature, 'base64url'));
  if (!verified) throw new Error('github_oidc_signature_invalid');
  const nowMs = (options.now ?? new Date()).getTime();
  const expMs = Number(claims.exp) * 1000, iatMs = Number(claims.iat) * 1000, nbfMs = Number(claims.nbf) * 1000;
  if (!Number.isFinite(expMs) || expMs < nowMs - MAX_CLOCK_SKEW_MS) throw new Error('github_oidc_expired');
  if (!Number.isFinite(iatMs) || iatMs > nowMs + MAX_CLOCK_SKEW_MS || nowMs - iatMs > MAX_TOKEN_AGE_MS) throw new Error('github_oidc_iat_invalid');
  if (Number.isFinite(nbfMs) && nbfMs > nowMs + MAX_CLOCK_SKEW_MS) throw new Error('github_oidc_not_yet_valid');
  if (claims.iss !== GITHUB_ACTIONS_OIDC_ISSUER) throw new Error('github_oidc_issuer_invalid');
  if (!audienceIncludes(claims.aud, expectation.audience)) throw new Error('github_oidc_audience_invalid');
  if (claims.repository !== expectation.repository) throw new Error('github_oidc_repository_invalid');
  if (claims.ref !== expectation.ref) throw new Error('github_oidc_ref_invalid');
  if (expectation.sha && claims.sha !== expectation.sha) throw new Error('github_oidc_sha_invalid');
  if (expectation.eventName && claims.event_name !== expectation.eventName) throw new Error('github_oidc_event_invalid');
  if (expectation.workflowRef && claims.workflow_ref !== expectation.workflowRef) throw new Error('github_oidc_workflow_invalid');
  if (expectation.subject) {
    const subjects = typeof expectation.subject === 'string' ? [expectation.subject] : expectation.subject;
    if (typeof claims.sub !== 'string' || !subjects.includes(claims.sub)) throw new Error('github_oidc_subject_invalid');
  }
  if (typeof claims.jti !== 'string' || !claims.jti) throw new Error('github_oidc_jti_missing');
  return claims;
}
