import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';
import {
  FIRST_PARTY_PLATFORM_CAPABILITIES,
  FirstPartySocialPublisherError,
  validateFirstPartySocialPost,
  type FirstPartySocialPlatform,
} from '../../lib/firstPartySocialPublisher.js';
import { verifyFounderSignalPublicSource } from '../../lib/founderSignalPublicSourceCheck.js';

const CONTRACT = 'signalloop/fcr-buffer-review-handoff@v1';
const TOKEN_MIN_LENGTH = 32;
const SHA1 = /^[0-9a-f]{40}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REPOSITORY = /^jussray\/[A-Za-z0-9_.-]{1,80}$/i;
const SUPPORTED_CHANNELS = ['x', 'linkedin', 'bluesky'] as const;
type HandoffChannel = (typeof SUPPORTED_CHANNELS)[number];

export interface SignalLoopHandoffQueueRow {
  id: string;
  project: 'signal-loop';
  account: 'unassigned';
  account_id: null;
  platform: HandoffChannel;
  caption: string;
  fingerprint: string;
  content_hash: string;
  status: 'DRAFT';
  status_note: string;
}

export type SignalLoopHandoffStoreDisposition = 'stored' | 'duplicate' | 'conflict';
type SourceCheck = Awaited<ReturnType<typeof verifyFounderSignalPublicSource>>;

export interface SignalLoopHandoffIngressDependencies {
  token?: string;
  fetchFn?: typeof fetch;
  verifySource?: (input: unknown) => Promise<SourceCheck>;
  store?: (row: SignalLoopHandoffQueueRow) => Promise<SignalLoopHandoffStoreDisposition>;
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function tokenMatches(provided: string, expected: string): boolean {
  const left = Buffer.from(provided, 'utf8');
  const right = Buffer.from(expected, 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

function setHeaders(res: Response): void {
  res.set({
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
  });
}

async function persistSignalLoopHandoff(
  row: SignalLoopHandoffQueueRow,
): Promise<SignalLoopHandoffStoreDisposition> {
  const { supabase } = await import('../../lib/supabaseClient.js');
  const { error } = await supabase.from('content_queue').insert(row).select('id').single();
  if (!error) return 'stored';
  if (error.code !== '23505') throw new Error('signalloop_handoff_store_failed');

  const { data: existing, error: readError } = await supabase
    .from('content_queue')
    .select('fingerprint,content_hash,status')
    .eq('id', row.id)
    .maybeSingle();
  if (readError || !existing) throw new Error('signalloop_handoff_duplicate_read_failed');
  if (
    existing.fingerprint === row.fingerprint &&
    existing.content_hash === row.content_hash &&
    existing.status === 'DRAFT'
  ) return 'duplicate';
  return 'conflict';
}

function validateHandoff(raw: unknown): {
  signalId: string;
  repository: string;
  sourceCommitSha: string;
  proofUrl: string;
  channel: HandoffChannel;
  text: string;
  contentFingerprint: string;
} {
  const input = record(raw);
  const allowed = new Set([
    'contract', 'authority', 'publication', 'signalId', 'repository',
    'sourceCommitSha', 'proofUrl', 'channel', 'text', 'contentFingerprint',
  ]);
  if (!input || Object.keys(input).some((key) => !allowed.has(key))) {
    throw new Error('invalid_handoff_shape');
  }
  if (input.contract !== CONTRACT ||
      input.authority !== 'fcr-reapproval-required' ||
      input.publication !== 'not-authorized') {
    throw new Error('unsupported_handoff_contract_or_authority');
  }

  const signalId = text(input.signalId);
  const repository = text(input.repository);
  const sourceCommitSha = text(input.sourceCommitSha).toLowerCase();
  const proofUrl = text(input.proofUrl);
  const channel = text(input.channel);
  const draftText = typeof input.text === 'string' ? input.text : '';
  const contentFingerprint = text(input.contentFingerprint).toLowerCase();

  if (!UUID.test(signalId)) throw new Error('invalid_signal_id');
  if (!REPOSITORY.test(repository)) throw new Error('repository_not_founder_owned');
  if (!SHA1.test(sourceCommitSha)) throw new Error('invalid_source_commit_sha');
  if (proofUrl !== 'https://github.com/' + repository + '/commit/' + sourceCommitSha) {
    throw new Error('proof_url_must_match_exact_commit');
  }
  if (!(SUPPORTED_CHANNELS as readonly string[]).includes(channel)) {
    throw new Error('channel_requires_fcr_account_capability_review');
  }
  if (draftText.length < 80 || draftText.length > 5000 || draftText !== draftText.trim()) {
    throw new Error('draft_text_must_be_bounded_and_canonical');
  }
  if (!SHA256.test(contentFingerprint)) throw new Error('invalid_content_fingerprint');

  const identity = {
    signalId,
    repository,
    sourceCommitSha,
    proofUrl,
    channel,
    text: draftText,
  };
  const expectedFingerprint = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  if (contentFingerprint !== expectedFingerprint) throw new Error('content_fingerprint_mismatch');

  return {
    signalId, repository, sourceCommitSha, proofUrl,
    channel: channel as HandoffChannel,
    text: draftText,
    contentFingerprint,
  };
}

export function createSignalLoopHandoffIngressHandler(
  dependencies: SignalLoopHandoffIngressDependencies = {},
): RequestHandler {
  const verifySource = dependencies.verifySource ?? ((input) =>
    verifyFounderSignalPublicSource(input, { fetchFn: dependencies.fetchFn }));
  const store = dependencies.store ?? persistSignalLoopHandoff;

  return async function handleSignalLoopHandoffIngress(req: Request, res: Response): Promise<void> {
    setHeaders(res);
    const expectedToken = dependencies.token?.trim() ?? '';
    if (expectedToken.length < TOKEN_MIN_LENGTH) {
      res.status(503).json({ error: 'SignalLoop handoff ingress is not configured' });
      return;
    }
    const authorization = req.get('authorization') ?? '';
    const providedToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!tokenMatches(providedToken, expectedToken)) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    let handoff: ReturnType<typeof validateHandoff>;
    try {
      handoff = validateHandoff(req.body);
    } catch (error) {
      res.status(400).json({
        error: error instanceof Error ? error.message : 'invalid_handoff',
        publication: 'not-authorized',
      });
      return;
    }

    let prepared: ReturnType<typeof validateFirstPartySocialPost>;
    try {
      const capability = FIRST_PARTY_PLATFORM_CAPABILITIES[handoff.channel as FirstPartySocialPlatform];
      prepared = validateFirstPartySocialPost({
        platform: handoff.channel,
        accountId: 'unassigned',
        contentField: capability.contentField,
        // Conservative review-only bound; destination capability must still be independently checked.
        platformCharacterLimit: handoff.channel === 'bluesky' ? 300 : capability.safeCharacterLimit,
        text: handoff.text,
        traction: 'unknown: no verified audience outcomes',
        governanceAdvantage: 'source-bound review candidate only',
        audienceValue: 'independent founder review required before account assignment',
        investorSignal: 'unknown: no verified investor outcome',
        proofLinks: [{ label: 'Exact public source commit', url: handoff.proofUrl }],
        sourceRepository: handoff.repository,
        sourceCommitSha: handoff.sourceCommitSha,
        mode: 'draft',
        publishAllowed: false,
        founderApprovalId: null,
        media: [],
      });
      if (prepared.text !== handoff.text) throw new Error('draft_text_not_canonical');
    } catch (error) {
      res.status(422).json({
        error: 'draft_rejected',
        issues: error instanceof FirstPartySocialPublisherError
          ? error.details
          : [error instanceof Error ? error.message : 'draft_validation_failed'],
        publication: 'not-authorized',
      });
      return;
    }

    let source: SourceCheck;
    try {
      source = await verifySource({
        repository: handoff.repository,
        commitSha: handoff.sourceCommitSha,
        proofUrl: handoff.proofUrl,
      });
    } catch {
      res.status(503).json({ error: 'public_source_verification_unavailable', publication: 'not-authorized' });
      return;
    }
    if (source.status !== 'VERIFIED_PUBLIC_GITHUB_COMMIT') {
      res.status(409).json({ error: 'public_source_not_verified', publication: 'not-authorized' });
      return;
    }

    const row: SignalLoopHandoffQueueRow = {
      id: 'signalloop-' + handoff.signalId,
      project: 'signal-loop',
      account: 'unassigned',
      account_id: null,
      platform: handoff.channel,
      caption: handoff.text,
      fingerprint: 'signalloop:v1:' + handoff.contentFingerprint,
      content_hash: prepared.contentHash,
      status: 'DRAFT',
      status_note: 'SignalLoop import. Public commit existence was independently checked; content claims remain unverified. Account assignment and FCR founder approval are required before any provider action. No provider write occurred.',
    };

    let disposition: SignalLoopHandoffStoreDisposition;
    try {
      disposition = await store(row);
    } catch {
      res.status(503).json({ error: 'review_queue_store_unavailable', publication: 'not-authorized' });
      return;
    }
    if (disposition === 'conflict') {
      res.status(409).json({ accepted: false, error: 'handoff_conflict', id: row.id, publication: 'not-authorized' });
      return;
    }

    res.status(disposition === 'stored' ? 201 : 200).json({
      accepted: true,
      duplicate: disposition === 'duplicate',
      id: row.id,
      reviewQueueStatus: 'DRAFT',
      accountSelectionRequired: true,
      founderApprovalRequired: true,
      sourceStatus: source.status,
      sourceClaimVerified: false,
      providerWriteOccurred: false,
      publishAllowed: false,
      publication: 'not-authorized',
    });
  };
}

