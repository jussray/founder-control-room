import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  from: vi.fn(), rpc: vi.fn(), send: vi.fn(), unseal: vi.fn(), publicKey: vi.fn(),
}));
vi.mock('../../lib/supabaseClient.js', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));
vi.mock('../webPushTransport.js', () => ({
  sendWebPush: mocks.send, unsealSubscription: mocks.unseal, vapidPublicKey: mocks.publicKey,
}));
import { runFounderNotificationDeliveryCycle } from '../founderNotificationDelivery.js';

const owner = '11111111-1111-4111-8111-111111111111';
const workspace = '00000000-0000-0000-0000-000000000001';
const claim = {
  delivery_id: 'delivery-1', subscription_id: 'subscription-1', user_id: owner,
  encrypted_subscription: 'synthetic', claim_token: 'claim-1', attempt_count: 1,
  metadata: { contract: 'fcr/founder-notification@v1', intent: { kind: 'workflow_failed' } },
};
const subscription = {
  id: claim.subscription_id, user_id: owner, encrypted_subscription: claim.encrypted_subscription,
  revoked_at: null,
};
const valid = { user_id: owner, workspace_id: workspace, account_role: 'platform_owner' };
function query(data: unknown, error: unknown = null) {
  return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data, error }) };
}
function configure(founder: unknown, error: unknown = null) {
  const member = query(founder, error);
  const complete = query({ id: claim.delivery_id });
  mocks.from.mockImplementation((table: string) => {
    if (table === 'founder_notification_subscriptions') return query(subscription);
    if (table === 'founder_users') return member;
    if (table === 'founder_notification_deliveries') return complete;
    throw Error('unexpected table');
  });
  return { member, complete };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('FCR_WEB_PUSH_ENABLED', 'true');
  vi.stubEnv('FCR_WEB_PUSH_FOUNDER_USER_ID', owner);
  vi.stubEnv('FCR_WEB_PUSH_VAPID_PRIVATE_KEY', 'fixture');
  vi.stubEnv('FCR_WEB_PUSH_STORAGE_KEY', Buffer.alloc(32, 1).toString('base64url'));
  vi.stubEnv('FCR_WEB_PUSH_SUBJECT', 'mailto:fixture@example.test');
  mocks.rpc.mockResolvedValue({ data: [claim], error: null });
  mocks.publicKey.mockReturnValue('fixture-public');
  mocks.unseal.mockReturnValue({ synthetic: true });
  mocks.send.mockResolvedValue(201);
});
afterEach(() => vi.unstubAllEnvs());

describe('founder phone dispatch rechecks post-claim owner membership', () => {
  it.each([
    ['role downgraded', { ...valid, account_role: 'workspace_admin' }],
    ['workspace moved', { ...valid, workspace_id: '00000000-0000-0000-0000-000000000002' }],
    ['different member returned', { ...valid, user_id: '22222222-2222-4222-8222-222222222222' }],
    ['missing role and workspace', { user_id: owner }],
    ['membership removed', null],
  ])('does not send if %s', async (_label, founder) => {
    const { complete } = configure(founder);
    expect(await runFounderNotificationDeliveryCycle()).toEqual({ state: 'processed', claimed: 1 });
    expect(mocks.unseal).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled();
    expect(complete.update).toHaveBeenCalledWith(expect.objectContaining({
      state: 'failed', provider_status: null, provider_accepted_at: null,
    }));
  });
  it('requires exact current platform membership and records only mock provider acceptance', async () => {
    const { member, complete } = configure(valid);
    expect(await runFounderNotificationDeliveryCycle()).toEqual({ state: 'processed', claimed: 1 });
    expect(member.select).toHaveBeenCalledWith('user_id,workspace_id,account_role');
    expect(member.eq).toHaveBeenCalledWith('user_id', owner);
    expect(member.eq).toHaveBeenCalledWith('workspace_id', workspace);
    expect(member.eq).toHaveBeenCalledWith('account_role', 'platform_owner');
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(complete.update).toHaveBeenCalledWith(expect.objectContaining({ state: 'provider_accepted', provider_status: 201 }));
  });
  it('fails closed when the membership reread fails', async () => {
    configure(null, new Error('read unavailable'));
    await expect(runFounderNotificationDeliveryCycle()).rejects.toThrow('notification_delivery_cycle_incomplete');
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
