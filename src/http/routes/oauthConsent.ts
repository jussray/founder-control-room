import { Router, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { readFounderSession } from '../../auth/founderSession.js';
import { requireInteractiveFounder, type FounderRequest } from '../middleware/requireFounder.js';

export const oauthConsentRouter = Router();

const AUTHORIZATION_ID = /^[A-Za-z0-9_-]{8,256}$/;
const consentRateLimit = rateLimit({
  windowMs: 60 * 1_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many OAuth consent requests. Please try again shortly.' },
});

type JsonRecord = Record<string, unknown>;

type ConsentAction = 'approve' | 'deny';

// Separate from client registration: the server must authorize every client.
function consentClientIds(): Set<string> {
  if (process.env.FCR_OAUTH_CONSENT_ENABLED !== 'true') return new Set();
  const items=(process.env.FCR_OAUTH_CONSENT_CLIENT_IDS ?? '')
    .split(',').map(x=>x.trim()).filter(Boolean);
  if (!items.length || items.length>16 ||
      items.some(x=>!(/^[A-Za-z0-9_-]{6,128}$/).test(x))) return new Set();
  return new Set(items);
}
function authorizedClient(body: unknown, authorizationIdValue: string): boolean {
  if (!isRecord(body) || body.authorization_id !== authorizationIdValue ||
      !isRecord(body.client) || typeof body.client.id !== 'string') return false;
  return consentClientIds().has(body.client.id);
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

// A consent decision may append OAuth response parameters, but must return to
// the same callback that the provider supplied for the allowlisted client.
function parseCallback(value: unknown): URL | null {
  if (typeof value !== 'string' || !value) return null;
  try {
    const url = new URL(value);
    const loopback = url.protocol === 'http:' &&
      (url.hostname === 'localhost' || url.hostname === '127.0.0.1');
    if ((url.protocol !== 'https:' && !loopback) || url.username || url.password || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function matchesCallback(expected: URL, value: unknown): boolean {
  const actual = parseCallback(value);
  if (!actual || actual.origin !== expected.origin || actual.pathname !== expected.pathname) return false;
  // Keep every existing callback query parameter intact, including duplicates.
  for (const key of new Set(expected.searchParams.keys())) {
    const before = expected.searchParams.getAll(key);
    const after = actual.searchParams.getAll(key);
    if (before.length !== after.length || before.some((entry, i) => entry !== after[i])) return false;
  }
  return true;
}

function authorizationId(req: Request): string | null {
  const value = typeof req.params.authorizationId === 'string'
    ? req.params.authorizationId.trim()
    : '';
  return AUTHORIZATION_ID.test(value) ? value : null;
}

function supabaseAuthBase(): string {
  const configured = process.env.SUPABASE_URL?.trim();
  if (!configured) throw new Error('SUPABASE_URL is not configured');
  const url = new URL(configured);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
    throw new Error('SUPABASE_URL must be a canonical https URL');
  }
  return `${url.origin}/auth/v1`;
}

function publishableKey(): string {
  const key = (process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY)?.trim();
  if (!key) throw new Error('Supabase publishable auth key is not configured');
  return key;
}

function upstreamMessage(body: unknown, fallback: string): string {
  if (!isRecord(body)) return fallback;
  for (const key of ['msg', 'message', 'error_description', 'error']) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 500);
  }
  return fallback;
}

async function callSupabaseConsentApi(
  req: FounderRequest,
  authorizationIdValue: string,
  action?: ConsentAction,
): Promise<{ status: number; body: unknown }> {
  const founderSession = await readFounderSession(req);
  if (!founderSession) {
    return { status: 401, body: { error: 'Interactive founder session required' } };
  }

  // Fail closed before any outbound Supabase request if the consent gate has
  // not been activated with a specific server-held client allowlist.
  if (!consentClientIds().size) {
    return { status: 503, body: { error: 'OAuth consent is not configured.' } };
  }
  const url = `${supabaseAuthBase()}/oauth/authorizations/${encodeURIComponent(authorizationIdValue)}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${founderSession.accessToken}`,
      apikey: publishableKey(),
      Accept: 'application/json',
    },
  });

  const body = await response.json().catch(() => null);
  if (!response.ok) return {status: response.status, body};
  if (!authorizedClient(body, authorizationIdValue)) {
    return { status: 403, body: { error: 'OAuth client is not allowed for this connection.' } };
  }
  // A redirect-only response does not prove the client identity. The check above
  // deliberately rejects it until the provider can return a verified client.
  const expectedCallback = isRecord(body) ? parseCallback(body.redirect_uri) : null;
  if (!expectedCallback) {
    return { status: 403, body: { error: 'OAuth callback is not valid for this connection.' } };
  }
  // The details endpoint can also return an already-completed authorization.
  // Never send an unvalidated provider redirect to the browser on either path.
  if (isRecord(body) && Object.prototype.hasOwnProperty.call(body, 'redirect_url')) {
    if (!matchesCallback(expectedCallback, body.redirect_url)) {
      return { status: 502, body: { error: 'OAuth callback did not match the authorized destination.' } };
    }
    if (action) {
      return { status: 409, body: { error: 'OAuth authorization is already complete. Restart from the requesting app.' } };
    }
    return { status: response.status, body: { redirect_url: body.redirect_url } };
  }
  if (!action) return {status: response.status, body};

  // Re-read the live provider authorization before every consequential consent
  // decision. The request body may choose approve/deny only, not client identity.
  const decision = await fetch(url + '/consent', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${founderSession.accessToken}`,
      apikey: publishableKey(),
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action }),
  });
  const decisionBody: unknown = await decision.json().catch(() => null);
  if (decision.ok && (!isRecord(decisionBody) || !matchesCallback(expectedCallback, decisionBody.redirect_url))) {
    return { status: 502, body: { error: 'OAuth callback did not match the authorized destination.' } };
  }
  return { status: decision.status, body: decisionBody };
}

function sendUpstream(res: Response, status: number, body: unknown): Response {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (status >= 200 && status < 300 && isRecord(body)) {
    return res.status(status).json(body);
  }

  const safeStatus = status >= 400 && status <= 599 ? status : 502;
  return res.status(safeStatus).json({
    error: upstreamMessage(body, 'OAuth authorization request could not be processed.'),
  });
}

oauthConsentRouter.get(
  '/authorizations/:authorizationId',
  consentRateLimit,
  requireInteractiveFounder,
  async (req: FounderRequest, res) => {
    const id = authorizationId(req);
    if (!id) return res.status(400).json({ error: 'Invalid authorization_id' });

    try {
      const upstream = await callSupabaseConsentApi(req, id);
      return sendUpstream(res, upstream.status, upstream.body);
    } catch (error) {
      console.error('OAuth consent detail proxy failed:', error instanceof Error ? error.message : String(error));
      return res.status(503).json({ error: 'OAuth consent service is temporarily unavailable.' });
    }
  },
);

oauthConsentRouter.post(
  '/authorizations/:authorizationId/consent',
  consentRateLimit,
  requireInteractiveFounder,
  async (req: FounderRequest, res) => {
    const id = authorizationId(req);
    if (!id) return res.status(400).json({ error: 'Invalid authorization_id' });
    const action = req.body?.action;
    if (action !== 'approve' && action !== 'deny') {
      return res.status(400).json({ error: 'action must be approve or deny' });
    }

    try {
      const upstream = await callSupabaseConsentApi(req, id, action);
      return sendUpstream(res, upstream.status, upstream.body);
    } catch (error) {
      console.error('OAuth consent decision proxy failed:', error instanceof Error ? error.message : String(error));
      return res.status(503).json({ error: 'OAuth consent service is temporarily unavailable.' });
    }
  },
);
