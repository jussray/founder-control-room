import { json, Router, type ErrorRequestHandler, type Request, type RequestHandler, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { readMemberSession } from '../../auth/memberSession.js';
import { supabase } from '../../lib/supabaseClient.js';
import { requireSameOriginBrowserMutation } from '../middleware/csrf.js';
import { FOUNDER_API_URL } from '../middleware/security.js';
import { requireInteractiveFounder } from '../middleware/requireFounder.js';
import { respondError, respondSuccess } from '../apiResponse.js';

const THREADS = 'fcr_support_threads';
const MESSAGES = 'fcr_support_messages';
const FIELDS = 'id,author,body,created_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 2000;
const PAGE_SIZE = 100;
const parseSupportJson = json({ limit: '16kb' });
const privateParseError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error?.type === 'entity.too.large') {
    respondError(res, 413, 'MESSAGE_TOO_LARGE', 'Support request is too large.');
  } else {
    respondError(res, 400, 'INVALID_MESSAGE', 'Invalid support request.');
  }
};
type Author = 'member' | 'support';
type PrivateMessage = { id: string; author: Author; body: string; created_at: string };

export const memberSupportRouter = Router();
export const founderSupportRouter = Router();
const privateResponse: RequestHandler = (req, res, next) => {
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'Referrer-Policy': 'no-referrer',
  });
  // Exclude even same-site sibling origins; support is not a cross-product API.
  const origin = req.get('Origin');
  const fetchSite = req.get('Sec-Fetch-Site');
  if ((origin && origin !== FOUNDER_API_URL) || (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none')) {
    respondError(res, 403, 'FORBIDDEN', 'Open Messages from Founder Control Room.');
    return;
  }
  if (req.get('Authorization')) {
    respondError(res, 400, 'BAD_REQUEST', 'Use your signed-in browser session.');
    return;
  }
  next();
};

for (const router of [memberSupportRouter, founderSupportRouter]) {
  router.use(privateResponse, requireSameOriginBrowserMutation);
  router.use(rateLimit({windowMs: 60_000, limit: 60, standardHeaders: 'draft-7', legacyHeaders: false}));
  router.use(parseSupportJson, privateParseError);
}

function inputBody(input: unknown): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  if (Object.keys(record).length !== 1 || typeof record.body !== 'string') return null;
  const body = record.body.trim();
  return body.length > 0 && body.length <= MAX_BODY && !body.includes('\u0000') ? body : null;
}

function outputMessage(row: PrivateMessage) {
  return { id: row.id, author: row.author, body: row.body, createdAt: row.created_at };
}

function unavailable(res: Response) {
  return respondError(res, 503, 'SUPPORT_UNAVAILABLE', 'Messages are temporarily unavailable.');
}

function invalidMessage(res: Response) {
  return respondError(res, 400, 'INVALID_MESSAGE', 'Enter a message of 1 to 2,000 characters.');
}

function notFound(res: Response) {
  return respondError(res, 404, 'NOT_FOUND', 'Support thread not found.');
}

async function readMessages(threadId: string, res: Response) {
  const {data, error} = await supabase.from(MESSAGES).select(FIELDS).eq('thread_id', threadId)
    .order('created_at', {ascending: false}).order('id', {ascending: false}).limit(PAGE_SIZE);
  if (error) return unavailable(res);
  return respondSuccess(res, {messages: (data ?? []).reverse().map(outputMessage)});
}

async function appendMessage(threadId: string, author: Author, body: string, res: Response) {
  const {data, error} = await supabase.from(MESSAGES).insert({thread_id: threadId, author, body})
    .select(FIELDS).single();
  if (error || !data) return unavailable(res);
  return respondSuccess(res, {message: outputMessage(data)}, 201);
}

async function memberThread(req: Request, res: Response, create: boolean): Promise<string | null> {
  const member = await readMemberSession(req);
  if (!member) {
    respondError(res, 401, 'UNAUTHENTICATED', 'Member sign-in required.');
    return null;
  }
  if (create) {
    // Ignore an existing row rather than ever changing a thread's owner.
    const {error} = await supabase.from(THREADS).upsert(
      {owner_user_id: member.userId}, {onConflict: 'owner_user_id', ignoreDuplicates: true},
    );
    if (error) {
      unavailable(res);
      return null;
    }
  }
  const {data, error} = await supabase.from(THREADS).select('id').eq('owner_user_id', member.userId).maybeSingle();
  if (error || (create && !data)) {
    unavailable(res);
    return null;
  }
  if (!data) {
    respondSuccess(res, {messages: []});
    return null;
  }
  return data.id;
}

memberSupportRouter.get('/', async (req, res) => {
  try {
    const id = await memberThread(req, res, false);
    if (id) await readMessages(id, res);
  } catch { unavailable(res); }
});

memberSupportRouter.post('/', async (req, res) => {
  try {
    const body = inputBody(req.body);
    // The thread and author are derived exclusively from the member session.
    if (!body) return invalidMessage(res);
    const id = await memberThread(req, res, true);
    if (id) return await appendMessage(id, 'member', body, res);
  } catch { return unavailable(res); }
});

// The existing gate requires a valid interactive founder cookie and an allowlist
// entry bound to the verified immutable user ID. No member/API Bearer grants access.
founderSupportRouter.use((req, res, next) => {
  void requireInteractiveFounder(req, res, next).catch(() => unavailable(res));
});
founderSupportRouter.get('/', async (_req, res) => {
  try {
    const {data, error} = await supabase.from(THREADS).select('id,last_message_at')
      .not('last_message_at', 'is', null).order('last_message_at', {ascending: false}).limit(PAGE_SIZE);
    if (error) return unavailable(res);
    return respondSuccess(res, {threads: (data ?? []).map(row => ({id: row.id, lastMessageAt: row.last_message_at}))});
  } catch { return unavailable(res); }
});

async function founderThread(req: Request, res: Response): Promise<string | null> {
  const id = req.params.id;
  if (typeof id !== 'string' || !UUID.test(id)) {
    notFound(res);
    return null;
  }
  const {data, error} = await supabase.from(THREADS).select('id')
    .eq('id', id).not('last_message_at', 'is', null).maybeSingle();
  if (error) unavailable(res);
  else if (!data) notFound(res);
  return data?.id ?? null;
}

founderSupportRouter.get('/:id', async (req, res) => {
  try {
    const id = await founderThread(req, res);
    if (id) return await readMessages(id, res);
  } catch { return unavailable(res); }
});

founderSupportRouter.post('/:id', async (req, res) => {
  try {
    const body = inputBody(req.body);
    if (!body) return invalidMessage(res);
    const id = await founderThread(req, res);
    if (id) return await appendMessage(id, 'support', body, res);
  } catch { return unavailable(res); }
});
