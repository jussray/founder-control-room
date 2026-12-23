import { createHmac } from 'node:crypto';

import express from 'express';
import { rateLimit } from 'express-rate-limit';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { buildFcrWhopPaidReceipt } from '../../../fcrCommerce/whopMoneyPath.js';
import { createWhopFcrCommerceWebhookHandler, storedFcrWhopDeliveryReceiptMatches, whopReceiptVersionColumns, whopConflictAuditRow, type FcrWhopConflictRecorder, type FcrWhopReceiptStore } from '../whopFcrCommerce.js';

const SECRET = 'ws_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const HASH_SALT = 'fcr-whop-test-hash-salt';
const WEBHOOK_ID = 'msg_bQPHmO2eBnHYtWWuxAN9K3Xd';

function payload(overrides: Record<string, unknown> = {}) {
  return {
    id: WEBHOOK_ID,
    type: 'payment.succeeded',
    api_version: 'v1',
    api_version_date: '2026-09-29',
    timestamp: '2026-08-10T17:03:24.291Z',
    account_id: 'biz_FCRTESTACCOUNT',
    data: {
      id: 'pay_FCRTESTPAYMENT',
      product_id: 'prod_FCRTEST',
      line_items: [{ product_id: 'prod_FCRTEST' }],
      status: 'paid',
      substatus: 'succeeded',
      total: { amount: '50.00', currency: 'usd', decimals: 2 },
      customer_email: 'must-not-survive@example.com',
    },
    ...overrides,
  };
}

function app(store: FcrWhopReceiptStore, limit = 120, recordConflict?: FcrWhopConflictRecorder) {
  const instance = express();
  instance.post(
    '/webhooks/whop/fcr/payments-succeeded',
    rateLimit({ windowMs: 60_000, limit, standardHeaders: true, legacyHeaders: false }),
    express.raw({ type: 'application/json', limit: '64kb' }),
    createWhopFcrCommerceWebhookHandler(store, recordConflict),
  );
  return instance;
}

function headers(raw: string, overrides: Record<string, string> = {}) {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signed = Buffer.from(`${WEBHOOK_ID}.${timestamp}.${raw}`, 'utf8');
  const digest = createHmac('sha256', SECRET).update(signed).digest('base64');
  return {
    'Content-Type': 'application/json',
    'webhook-id': WEBHOOK_ID,
    'webhook-timestamp': timestamp,
    'webhook-signature': `v1,${digest}`,
    ...overrides,
  };
}

describe('FCR Whop commerce webhook', () => {
  const originalSecret = process.env.FCR_WHOP_WEBHOOK_SECRET;
  const originalSalt = process.env.FCR_COMMERCE_HASH_SALT;
  const originalProducts = process.env.FCR_WHOP_APPROVED_PRODUCT_IDS;

  beforeEach(() => {
    process.env.FCR_WHOP_WEBHOOK_SECRET = SECRET;
    process.env.FCR_COMMERCE_HASH_SALT = HASH_SALT;
    process.env.FCR_WHOP_APPROVED_PRODUCT_IDS = 'prod_FCRTEST';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalProducts === undefined) delete process.env.FCR_WHOP_APPROVED_PRODUCT_IDS;
    else process.env.FCR_WHOP_APPROVED_PRODUCT_IDS = originalProducts;
    if (originalSecret === undefined) delete process.env.FCR_WHOP_WEBHOOK_SECRET;
    else process.env.FCR_WHOP_WEBHOOK_SECRET = originalSecret;
    if (originalSalt === undefined) delete process.env.FCR_COMMERCE_HASH_SALT;
    else process.env.FCR_COMMERCE_HASH_SALT = originalSalt;
  });

  it('matches the same persisted instant across timezone formats without accepting changed or invalid timestamps', () => {
    const receipt = buildFcrWhopPaidReceipt({ rawPayload: payload(), webhookId: WEBHOOK_ID, approvedProductIds: ['prod_FCRTEST'], hashSalt: HASH_SALT });
    const stored = {
      provider: receipt.provider, delivery_id: receipt.webhookId, event_id: receipt.eventId,
      contract_id: receipt.contract, account_fingerprint: receipt.accountFingerprint,
      resource_ref_hash: receipt.paymentRefHash, event_type: receipt.event,
      revenue_state: receipt.revenueState, collected_value_cents: receipt.collectedValueCents,
      currency: receipt.currency, api_version: receipt.apiVersion, api_version_date: receipt.apiVersionDate,
      occurred_at: '2026-08-10T17:03:24.291+00:00',
    };
    expect(storedFcrWhopDeliveryReceiptMatches(stored, receipt)).toBe(true);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, occurred_at: '2026-08-10T13:03:24.291-04:00' }, receipt)).toBe(true);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, occurred_at: '2026-08-10T17:03:24.292Z' }, receipt)).toBe(false);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, occurred_at: 'invalid' }, receipt)).toBe(false);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, occurred_at: null }, receipt)).toBe(false);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, collected_value_cents: 1 }, receipt)).toBe(false);
  });

  it('round-trips the full API revision through existing text and date columns', () => {
    const receipt = buildFcrWhopPaidReceipt({
      rawPayload: payload({ api_version_date: '2026-11-23-3' }),
      webhookId: WEBHOOK_ID, approvedProductIds: ['prod_FCRTEST'], hashSalt: HASH_SALT,
    });
    const columns = whopReceiptVersionColumns(receipt);
    expect(columns).toEqual({ api_version: 'v1@2026-11-23-3', api_version_date: '2026-11-23' });
    const stored = {
      provider: receipt.provider, delivery_id: receipt.webhookId, event_id: receipt.eventId,
      contract_id: receipt.contract, account_fingerprint: receipt.accountFingerprint,
      resource_ref_hash: receipt.paymentRefHash, event_type: receipt.event,
      revenue_state: receipt.revenueState, collected_value_cents: receipt.collectedValueCents,
      currency: receipt.currency, occurred_at: receipt.occurredAt, ...columns,
    };
    expect(storedFcrWhopDeliveryReceiptMatches(stored, receipt)).toBe(true);
    expect(storedFcrWhopDeliveryReceiptMatches({ ...stored, api_version: 'v1@2026-11-23-2' }, receipt)).toBe(false);
    expect(whopReceiptVersionColumns({ ...receipt, apiVersionDate: '2026-09-29' })).toEqual({
      api_version: 'v1', api_version_date: '2026-09-29',
    });
    expect(whopReceiptVersionColumns({ ...receipt, apiVersionDate: null })).toEqual({
      api_version: 'v1', api_version_date: null,
    });
  });

  it('accepts a verified payment.succeeded event', async () => {
    const store = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('stored');
    const raw = JSON.stringify(payload());
    const response = await request(app(store))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw))
      .send(raw);

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      accepted: true,
      duplicate: false,
      event: 'payment_collected',
      collectedValueCents: 5000,
      currency: 'USD',
    });
    expect(store).toHaveBeenCalledOnce();
    expect(store.mock.calls[0]?.[0]).toMatchObject({
      provider: 'whop',
      webhookId: WEBHOOK_ID,
      eventId: 'pay_FCRTESTPAYMENT',
    });
    expect(JSON.stringify(store.mock.calls[0]?.[0])).not.toMatch(/customer|email|phone|address/i);
  });

  it('rate limits the test ingress before a second request reaches persistence', async () => {
    const store = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('stored');
    const instance = app(store, 1);
    const raw = JSON.stringify(payload());
    const send = () => request(instance).post('/webhooks/whop/fcr/payments-succeeded').set(headers(raw)).send(raw);
    expect((await send()).status).toBe(201);
    expect((await send()).status).toBe(429);
    expect(store).toHaveBeenCalledOnce();
  });

  it('rejects an invalid signature before persistence', async () => {
    const store = vi.fn<FcrWhopReceiptStore>();
    const raw = JSON.stringify(payload());
    const response = await request(app(store))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw, { 'webhook-signature': 'v1,not-valid' }))
      .send(raw);

    expect(response.status).toBe(401);
    expect(store).not.toHaveBeenCalled();
  });

  it('preserves duplicate and conflict as distinct outcomes', async () => {
    const raw = JSON.stringify(payload());
    const duplicateStore = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('duplicate');
    const conflictStore = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('conflict');

    const duplicate = await request(app(duplicateStore))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw))
      .send(raw);
    expect(duplicate.status).toBe(200);
    expect(duplicate.body.duplicate).toBe(true);

    const recordConflict = vi.fn<FcrWhopConflictRecorder>().mockResolvedValue(undefined);
    const conflict = await request(app(conflictStore, 120, recordConflict))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw))
      .send(raw);
    expect(conflict.status).toBe(200);
    expect(conflict.body).toMatchObject({ accepted: false, conflict: true, error: 'commerce_receipt_conflict' });
    expect(conflict.body).not.toHaveProperty('collectedValueCents');
    expect(recordConflict).toHaveBeenCalledOnce();
  });

  it('returns a retryable failure when the conflict audit cannot be persisted', async () => {
    const store = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('conflict');
    const recordConflict = vi.fn<FcrWhopConflictRecorder>().mockRejectedValue(new Error('unavailable'));
    const raw = JSON.stringify(payload());
    const response = await request(app(store, 120, recordConflict))
      .post('/webhooks/whop/fcr/payments-succeeded').set(headers(raw)).send(raw);
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('receipt_store_unavailable');
  });

  it('creates stable, privacy-minimized audit evidence without recording revenue', () => {
    const receipt = buildFcrWhopPaidReceipt({ rawPayload: payload(), webhookId: WEBHOOK_ID, approvedProductIds: ['prod_FCRTEST'], hashSalt: HASH_SALT });
    const first = whopConflictAuditRow(receipt);
    expect(whopConflictAuditRow(receipt)).toEqual(first);
    expect(whopConflictAuditRow({ ...receipt, collectedValueCents: 5001 }).id).not.toBe(first.id);
    expect(first.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(first.action).toBe('fcr_whop_receipt_conflict');
    expect(Object.keys(first.metadata).sort()).toEqual(['conflict_fingerprint', 'provider']);
    expect(first.metadata.conflict_fingerprint).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(first)).not.toContain(WEBHOOK_ID);
    expect(JSON.stringify(first)).not.toContain(receipt.eventId);
  });

  it('rejects whitespace-wrapped signing secrets instead of normalizing them', async () => {
    process.env.FCR_WHOP_WEBHOOK_SECRET = ` ${SECRET} `;
    const store = vi.fn<FcrWhopReceiptStore>();
    const raw = JSON.stringify(payload());
    const response = await request(app(store))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw))
      .send(raw);

    expect(response.status).toBe(503);
    expect(response.body.error).toBe('FCR Whop commerce ingest is not configured');
    expect(store).not.toHaveBeenCalled();
  });

  it('fails closed when bindings are absent', async () => {
    delete process.env.FCR_WHOP_WEBHOOK_SECRET;
    const store = vi.fn<FcrWhopReceiptStore>();
    const raw = JSON.stringify(payload());
    const response = await request(app(store))
      .post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw))
      .send(raw);

    expect(response.status).toBe(503);
    expect(store).not.toHaveBeenCalled();
  });
  it('does not persist a correctly signed mixed-product payment', async () => {
    const store = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('stored');
    const raw = JSON.stringify(payload({data: {...payload().data,
      line_items: [{product_id: 'prod_FCRTEST'}, {product_id: 'prod_OTHER'}]}}));
    const response = await request(app(store)).post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw)).send(raw);
    expect(response.status).toBe(400);
    expect(response.body.error).toBe('payment_product_scope_unverified');
    expect(store).not.toHaveBeenCalled();
  });
  it('refuses when product scope is not configured', async () => {
    process.env.FCR_WHOP_APPROVED_PRODUCT_IDS = '';
    const store = vi.fn<FcrWhopReceiptStore>().mockResolvedValue('stored');
    const raw = JSON.stringify(payload());
    const response = await request(app(store)).post('/webhooks/whop/fcr/payments-succeeded')
      .set(headers(raw)).send(raw);
    expect(response.status).toBe(503);
    expect(store).not.toHaveBeenCalled();
  });

});
