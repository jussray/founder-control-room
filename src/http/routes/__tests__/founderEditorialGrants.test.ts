import { generateKeyPairSync, verify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: {} }));
// These signer unit tests do not exercise the real authentication middleware.
vi.mock('../../middleware/requireFounder.js', () => ({ requireInteractiveFounder: vi.fn() }));
import { issueStoredEditorialGrant } from '../founderEditorialGrants.js';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const now = 1000;
const row = {
  id: 'decision-1', founder_user_id: 'owner', action: 'editorial-draft-create',
  state: 'consumed', provider: 'resend', digest: 'a'.repeat(64),
  expires_at: now + 2000000, consumed_at: now,
};

describe('editorial grant runtime signing', () => {
  it('signs an exact consumed decision and caps expiry', async () => {
    const claim = vi.fn(async () => row);
    const result = await issueStoredEditorialGrant({ owner: 'owner', id: row.id, now, privateKeyPem, claim });
    expect(result.state).toBe('issued');
    if (result.state !== 'issued') throw new Error('not issued');
    expect(claim).toHaveBeenCalledWith('owner', row.id, now);
    expect(verify(null, Buffer.from(result.envelope.payload), publicKey,
      Buffer.from(result.envelope.signature, 'base64url'))).toBe(true);
    const payload = JSON.parse(Buffer.from(result.envelope.payload, 'base64url').toString());
    expect(payload).toMatchObject({ action: 'editorial-draft-create', digest: row.digest, expiresAt: now + 1800000 });
  });

  it('does not sign a missing, mismatched, expired, or non-consumed decision', async () => {
    for (const candidate of [null, { ...row, founder_user_id: 'other' },
      { ...row, state: 'approved' }, { ...row, expires_at: now },
      { ...row, action: 'send' }]) {
      expect(await issueStoredEditorialGrant({ owner: 'owner', id: row.id, now, privateKeyPem,
        claim: async () => candidate })).toEqual({ state: 'blocked' });
    }
  });

  it('invalid key never consumes a decision', async () => {
    const claim = vi.fn(async () => row);
    expect(await issueStoredEditorialGrant({ owner: 'owner', id: row.id, now, privateKeyPem: 'invalid', claim }))
      .toEqual({ state: 'blocked' });
    expect(claim).not.toHaveBeenCalled();
  });

  it('storage failure is not permission to sign', async () => {
    expect(await issueStoredEditorialGrant({ owner: 'owner', id: row.id, now, privateKeyPem,
      claim: async () => { throw new Error('unavailable'); } })).toEqual({ state: 'needs_review' });
  });
});
