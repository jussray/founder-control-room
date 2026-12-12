const providers = new Set(['mailchimp', 'resend', 'beehiiv']);
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const validTime = (v) => Number.isSafeInteger(v) && v >= 0;
const base64url = (bytes) => Buffer.from(bytes).toString('base64url');

// Server-only: founderUserId comes from interactive founder middleware.
// claimDecision MUST atomically consume an existing, explicit, unrevoked
// founder decision; it must not accept a decision from the request body.
export async function issueEditorialDraftGrant({ founderUserId, decisionId, claimDecision, key, now = Date.now() }) {
  if (typeof founderUserId !== 'string' || !founderUserId.trim() ||
      typeof decisionId !== 'string' || !idPattern.test(decisionId) ||
      typeof claimDecision !== 'function' || !validTime(now) ||
      key?.type !== 'private' || key.algorithm?.name !== 'Ed25519' ||
      !key.usages.includes('sign')) return { state: 'blocked' };
  try {
    const d = await claimDecision({ founderUserId, decisionId, now, action: 'editorial-draft-create' });
    if (!d || d.id !== decisionId || d.founderUserId !== founderUserId ||
        d.action !== 'editorial-draft-create' || d.state !== 'consumed' ||
        d.consumedAt !== now || !providers.has(d.provider) ||
        typeof d.digest !== 'string' || !digestPattern.test(d.digest) ||
        !validTime(d.expiresAt) || d.expiresAt <= now) return { state: 'blocked' };
    const grant = { version: 1, issuer: 'fcr', audience: 'jussco-editorial',
      action: 'editorial-draft-create', id: decisionId, provider: d.provider,
      digest: d.digest, issuedAt: now, expiresAt: Math.min(d.expiresAt, now + 1800000) };
    const payload = base64url(new TextEncoder().encode(JSON.stringify(grant)));
    const signature = base64url(new Uint8Array(await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(payload))));
    return { state: 'issued', envelope: { payload, signature } };
  } catch {
    // Never release the claim automatically when signing fails or is ambiguous.
    return { state: 'needs_review' };
  }
}
