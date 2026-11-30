import { createPrivateKey, sign } from 'node:crypto';
import { Router } from 'express';
import { supabase } from '../../lib/supabaseClient.js';
import { requireInteractiveFounder, type FounderRequest } from '../middleware/requireFounder.js';
import { FOUNDER_API_URL, rateLimitFounderPermissions } from '../middleware/security.js';

const providers = new Set(['mailchimp', 'resend', 'beehiiv']);
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const digestPattern = /^[a-f0-9]{64}$/;

type Decision = {
  id: string;
  founder_user_id: string;
  action: string;
  state: string;
  provider: string;
  digest: string;
  expires_at: number;
  consumed_at: number;
};

type Claim = (owner: string, id: string, now: number) => Promise<Decision | null>;

export async function issueStoredEditorialGrant(input: {
  owner: string;
  id: string;
  now: number;
  privateKeyPem: string;
  claim: Claim;
}) {
  const { owner, id, now, privateKeyPem, claim } = input;
  if (!owner || !idPattern.test(id) || !Number.isSafeInteger(now) || now < 0) {
    return { state: 'blocked' as const };
  }
  let key;
  try {
    key = createPrivateKey(privateKeyPem);
    if (key.asymmetricKeyType !== 'ed25519') return { state: 'blocked' as const };
  } catch {
    return { state: 'blocked' as const };
  }
  try {
    const d = await claim(owner, id, now);
    if (!d || d.id !== id || d.founder_user_id !== owner ||
      d.action !== 'editorial-draft-create' || d.state !== 'consumed' ||
      d.consumed_at !== now || !providers.has(d.provider) || !digestPattern.test(d.digest) ||
      !Number.isSafeInteger(d.expires_at) || d.expires_at <= now) {
      return { state: 'blocked' as const };
    }
    const payload = Buffer.from(JSON.stringify({
      version: 1, issuer: 'fcr', audience: 'jussco-editorial', action: 'editorial-draft-create',
      id, provider: d.provider, digest: d.digest, issuedAt: now,
      expiresAt: Math.min(d.expires_at, now + 30 * 60 * 1000),
    })).toString('base64url');
    const signature = sign(null, Buffer.from(payload), key).toString('base64url');
    return { state: 'issued' as const, envelope: { payload, signature } };
  } catch {
    return { state: 'needs_review' as const };
  }
}

async function claimStoredDecision(owner: string, id: string, now: number): Promise<Decision | null> {
  const { data, error } = await supabase.from('founder_editorial_draft_decisions')
    .update({ state: 'consumed', consumed_at: now })
    .eq('id', id)
    .eq('founder_user_id', owner)
    .eq('action', 'editorial-draft-create')
    .eq('state', 'approved')
    .gt('expires_at', now)
    .select('id,founder_user_id,action,provider,digest,state,expires_at,consumed_at')
    .maybeSingle();
  if (error) throw new Error('editorial_decision_store_unavailable');
  return data;
}

// This endpoint consumes an existing decision. It cannot create or approve one.
export const founderEditorialGrantsRouter = Router();
founderEditorialGrantsRouter.post('/:decisionId/issue', rateLimitFounderPermissions,
  requireInteractiveFounder, async (req: FounderRequest, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (process.env.FCR_EDITORIAL_GRANTS_ENABLED !== 'true') {
      return res.status(503).json({ state: 'disabled' });
    }
    if (!req.founder || req.get('Origin') !== FOUNDER_API_URL ||
      (req.get('Sec-Fetch-Site') && req.get('Sec-Fetch-Site') !== 'same-origin')) {
      return res.status(403).json({ state: 'blocked' });
    }
    if (req.body && (typeof req.body !== 'object' || Array.isArray(req.body) ||
      Object.keys(req.body).length !== 0)) {
      return res.status(400).json({ state: 'blocked' });
    }
    const id = req.params.decisionId;
    if (typeof id !== 'string' || !idPattern.test(id)) {
      return res.status(400).json({ state: 'blocked' });
    }
    const privateKeyPem = process.env.FCR_EDITORIAL_SIGNING_KEY;
    if (!privateKeyPem) return res.status(503).json({ state: 'disabled' });
    const result = await issueStoredEditorialGrant({
      owner: req.founder.userId, id, now: Date.now(), privateKeyPem, claim: claimStoredDecision,
    });
    return res.status(result.state === 'issued' ? 200 : result.state === 'blocked' ? 409 : 503).json(result);
  });
