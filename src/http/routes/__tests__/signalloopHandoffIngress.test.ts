import { createHash } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import type { verifyFounderSignalPublicSource } from '../../../lib/founderSignalPublicSourceCheck.js';
import {
  createSignalLoopHandoffIngressHandler,
  type SignalLoopHandoffIngressDependencies,
  type SignalLoopHandoffQueueRow,
} from '../signalloopHandoffIngress.js';

const TOKEN = 'signalloop-ingress-test-token-'.padEnd(48, 'x');
const SIGNAL_ID = '123e4567-e89b-42d3-a456-426614174000';
const SHA = 'a'.repeat(40);
const REPOSITORY = 'jussray/signal-loop';
const PROOF_URL = 'https://github.com/' + REPOSITORY + '/commit/' + SHA;
const COPY = 'A source-bound review candidate that still needs independent founder review before any account or provider action. ' + PROOF_URL;

function handoff(overrides: Record<string, unknown> = {}) {
  const identity = {
    signalId: SIGNAL_ID,
    repository: REPOSITORY,
    sourceCommitSha: SHA,
    proofUrl: PROOF_URL,
    channel: 'linkedin',
    text: COPY,
    ...overrides,
  };
  return {
    contract: 'signalloop/fcr-buffer-review-handoff@v1',
    authority: 'fcr-reapproval-required',
    publication: 'not-authorized',
    ...identity,
    contentFingerprint: createHash('sha256').update(JSON.stringify(identity)).digest('hex'),
  };
}

const verifiedSource = {
  status: 'VERIFIED_PUBLIC_GITHUB_COMMIT',
} as unknown as Awaited<ReturnType<typeof verifyFounderSignalPublicSource>>;

function app(handler: ReturnType<typeof createSignalLoopHandoffIngressHandler>) {
  const server = express();
  server.use(express.json({ limit: '32kb' }));
  server.post('/ingest', handler);
  return server;
}

function handlerOptions(
  overrides: Partial<SignalLoopHandoffIngressDependencies> = {},
): SignalLoopHandoffIngressDependencies {
  return {
    token: TOKEN,
    verifySource: vi.fn(async () => verifiedSource),
    store: vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const),
    ...overrides,
  };
}

describe('SignalLoop FCR review inbox ingress', () => {
  it('fails closed when the dedicated ingress token is missing or incorrect', async () => {
    const missing = await request(app(createSignalLoopHandoffIngressHandler({ token: '' })))
      .post('/ingest').send(handoff());
    expect(missing.status).toBe(503);

    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const response = await request(app(createSignalLoopHandoffIngressHandler({
      token: TOKEN,
      store,
    }))).post('/ingest').set('Authorization', 'Bearer wrong-token').send(handoff());
    expect(response.status).toBe(401);
    expect(store).not.toHaveBeenCalled();
  });

  it('independently verifies the source and stores only a DRAFT with no account or provider authority', async () => {
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const verifySource = vi.fn(async () => verifiedSource);
    const response = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store, verifySource }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff());

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      accepted: true,
      duplicate: false,
      reviewQueueStatus: 'DRAFT',
      accountSelectionRequired: true,
      founderApprovalRequired: true,
      sourceClaimVerified: false,
      providerWriteOccurred: false,
      publishAllowed: false,
      publication: 'not-authorized',
    });
    expect(response.body.id).toBe('signalloop-' + SIGNAL_ID);
    expect(verifySource).toHaveBeenCalledWith({
      repository: REPOSITORY, commitSha: SHA, proofUrl: PROOF_URL,
    });
    const row = store.mock.calls[0]![0];
    expect(row).toMatchObject({
      id: 'signalloop-' + SIGNAL_ID,
      project: 'signal-loop',
      account: 'unassigned',
      account_id: null,
      platform: 'linkedin',
      caption: COPY,
      status: 'DRAFT',
    });
    expect(row.content_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(row.fingerprint).toMatch(/^signalloop:v1:[a-f0-9]{64}$/);
    expect(row.status_note).toContain('content claims remain unverified');
  });

  it('acknowledges exact duplicates without creating a second queue item', async () => {
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'duplicate' as const);
    const response = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff());

    expect(response.status).toBe(200);
    expect(response.body.duplicate).toBe(true);
    expect(store).toHaveBeenCalledTimes(1);
  });

  it('rejects changed payloads for an existing signal instead of overwriting the first review', async () => {
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'conflict' as const);
    const response = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff());

    expect(response.status).toBe(409);
    expect(response.body.error).toBe('handoff_conflict');
  });

  it('rejects fingerprint tampering and non-founder-owned repositories before source reads', async () => {
    const verifySource = vi.fn(async () => verifiedSource);
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const changed = handoff();
    changed.contentFingerprint = '0'.repeat(64);
    const invalidFingerprint = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store, verifySource }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(changed);
    expect(invalidFingerprint.status).toBe(400);
    expect(verifySource).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();

    const external = handoff({ repository: 'example/external', proofUrl: 'https://github.com/example/external/commit/' + SHA });
    const invalidRepository = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store, verifySource }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(external);
    expect(invalidRepository.status).toBe(400);
    expect(verifySource).not.toHaveBeenCalled();
  });

  it('holds source proof that cannot be independently read back', async () => {
    const verifySource = vi.fn(async () => ({ status: 'HOLD_UNVERIFIED' }) as never);
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const response = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store, verifySource }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff());

    expect(response.status).toBe(409);
    expect(store).not.toHaveBeenCalled();
  });

  it('accepts a bounded Bluesky handoff as a review-only draft', async () => {
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const response = await request(app(createSignalLoopHandoffIngressHandler(handlerOptions({ store }))))
      .post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff({ channel: 'bluesky' }));
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ reviewQueueStatus: 'DRAFT', publishAllowed: false, providerWriteOccurred: false });
    expect(store.mock.calls[0]![0].platform).toBe('bluesky');
  });

  it('rejects Bluesky text over the server-owned review limit before storage', async () => {
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const tooLong = 'a'.repeat(301 - PROOF_URL.length - 1) + ' ' + PROOF_URL;
    const response = await request(app(createSignalLoopHandoffIngressHandler(handlerOptions({ store }))))
      .post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(handoff({ channel: 'bluesky', text: tooLong }));
    expect(response.status).toBe(422);
    expect(response.body.issues).toContain('text exceeds the configured bluesky limit of 300 characters');
    expect(store).not.toHaveBeenCalled();
  });

  it('rejects channels without an independently pinned FCR account limit', async () => {
    const verifySource = vi.fn(async () => verifiedSource);
    const store = vi.fn(async (_row: SignalLoopHandoffQueueRow) => 'stored' as const);
    const unsupported = handoff({ channel: 'threads' });
    const response = await request(app(createSignalLoopHandoffIngressHandler(
      handlerOptions({ store, verifySource }),
    ))).post('/ingest').set('Authorization', 'Bearer ' + TOKEN).send(unsupported);

    expect(response.status).toBe(400);
    expect(verifySource).not.toHaveBeenCalled();
    expect(store).not.toHaveBeenCalled();
  });
});
