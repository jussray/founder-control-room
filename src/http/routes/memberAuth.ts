import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { createSupabaseAuthClient, supabaseAuth } from '../../lib/supabaseAuthClient.js';
import { supabase } from '../../lib/supabaseClient.js';
import { clearMemberSession, readMemberSession, revokeMemberSession, writeMemberSession } from '../../auth/memberSession.js';
import { clearFounderSession, revokeFounderSession } from '../../auth/founderSession.js';
import { respondError, respondSuccess } from '../apiResponse.js';
import { FOUNDER_API_URL, rateLimitMagicLink } from '../middleware/security.js';
import { onboardingContentSecurityPolicy } from '../middleware/onboardingSecurity.js';
import { memberProjectsRouter } from './memberProjects.js';
import { memberAssistantSubject } from '../../auth/memberAssistantSubject.js';

export const memberAuthRouter = Router();
memberAuthRouter.use('/projects', memberProjectsRouter);
const callbackThrottle = rateLimit({
  windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false,
});
const sessionThrottle = rateLimit({
  windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
});
// Bounds session lookups and revocations on /me and /logout before any database work.
const memberSessionReadThrottle = rateLimit({
  windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
});
const GENERIC = 'If this address can receive mail, a secure sign-in link may arrive.';
// The authenticated browser session must be set on the Pages origin, not the API subdomain.
const MEMBER_CALLBACK_ORIGIN = process.env.NODE_ENV === 'production'
  ? 'https://foundercontrolroom.org' : FOUNDER_API_URL;
// Email validation is bounded and linear even for attacker-controlled inputs.
function validMemberEmail(email: string): boolean {
  if (!email || email.length > 254 || /\s/u.test(email)) return false;
  const at = email.indexOf('@');
  const lastDot = email.lastIndexOf('.');
  return at > 0 && at === email.lastIndexOf('@') &&
    lastDot > at + 1 && lastDot < email.length - 1;
}

function emailFrom(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
async function isFounder(email: string): Promise<boolean> {
  const { data, error } = await supabase.from('founder_users')
    .select('email').eq('email', email).maybeSingle();
  if (error) throw new Error('Founder identity boundary unavailable');
  return Boolean(data);
}
function verifiedIdentity(value: unknown): { userId: string; email: string } | null {
  if (!value || typeof value !== 'object') return null;
  const user = value as { id?: unknown; email?: unknown };
  const userId = typeof user.id === 'string' ? user.id : '';
  const email = emailFrom(user.email);
  return userId && validMemberEmail(email) ? { userId, email } : null;
}

async function establishMemberSession(req: import('express').Request, res: import('express').Response, identity: {userId: string; email: string}): Promise<void> {
  // Verified account-switching must not leave an older founder capability active.
  if (!(await revokeFounderSession(req, 'member_account_switch'))) throw new Error('Founder session revocation failed');
  if (!(await revokeMemberSession(req))) throw new Error('Previous member session revocation failed');
  clearFounderSession(res);
  await writeMemberSession(res, identity);
}

const callbackHtml = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Member sign-in | Founder Control Room</title><link rel="stylesheet" href="/assets/control-room.css"><script type="module" src="/auth/member/callback.js"></script></head><body><main class="shell callback"><section class="panel"><p class="eyebrow">Member account</p><h1 id="callback-title">Completing secure sign-in</h1><p id="callback-message">Verifying your session.</p><a id="callback-return" href="/welcome" hidden>Back to welcome</a></section></main></body></html>';

const callbackJs = String.raw`const title=document.getElementById('callback-title');
const message=document.getElementById('callback-message');
const back=document.getElementById('callback-return');
function fail(){title.textContent='Sign-in could not be completed';message.textContent='The link is invalid, expired or the service is unavailable. Please request a new one.';back.hidden=false;history.replaceState(null,'','/auth/member/callback')}
const fragment=new URLSearchParams(location.hash.slice(1));
if(new URLSearchParams(location.search).has('error')||fragment.has('error')){fail()}
else{const access=fragment.get('access_token'),refresh=fragment.get('refresh_token');
if(!access||!refresh){fail()}
else{try{const response=await fetch('/auth/member/session',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({access_token:access,refresh_token:refresh})});
history.replaceState(null,'','/auth/member/callback');if(!response.ok)throw Error('member session rejected');
location.replace('/member/')}catch{fail()}}}
`;

// Candidate only: activation requires registered OpenAI OIDC client and verified broker compatibility.
const CHATGPT_ORIGIN = 'https://foundercontrolroom.org';
const MEMBER_PROVIDERS = { chatgpt: 'custom:chatgpt', google: 'google', apple: 'apple' } as const;
type MemberProvider = keyof typeof MEMBER_PROVIDERS;
const CHATGPT_COOKIE = '__Host-fcr_member_oauth';
const CHATGPT_TTL_SECONDS = 600;
// Keep the existing email-session budget intact while bounding OAuth transactions independently.
const memberOAuthThrottle = rateLimit({
  windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false,
});
const memberCallback = (provider: MemberProvider) => CHATGPT_ORIGIN + '/auth/member/' + provider + '/callback';
type ChatGPTBroker = { url: string; key: string };
function chatgptBroker(provider: MemberProvider): ChatGPTBroker | null {
  if (process.env['FCR_MEMBER_' + provider.toUpperCase() + '_AUTH_ENABLED'] !== 'true') return null;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
  if (!url || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) || !key || key.length < 20) return null;
  return { url, key };
}
function brokerRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : null;
}
async function chatgptBrokerRequest(broker: ChatGPTBroker, path: string, body?: unknown, accessToken?: string): Promise<Record<string, unknown> | null> {
  const headers: Record<string, string> = { apikey: broker.key, Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
  const response = await fetch(broker.url + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  return brokerRecord(await response.json());
}
async function readyChatGPTBroker(provider: MemberProvider): Promise<ChatGPTBroker | null> {
  const broker = chatgptBroker(provider);
  if (!broker) return null;
  try {
    const settings = await chatgptBrokerRequest(broker, '/auth/v1/settings');
    return brokerRecord(settings?.external)?.[MEMBER_PROVIDERS[provider]] === true ? broker : null;
  } catch { return null; }
}
function chatgptOrigin(req: import('express').Request): boolean {
  const site = req.get('Sec-Fetch-Site');
  return req.get('Origin') === CHATGPT_ORIGIN && (!site || site === 'same-origin');
}
function chatgptHeaders(res: import('express').Response): void {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
}
function writeChatGPTPending(res: import('express').Response, value: string, age: number): void {
  res.append('Set-Cookie', CHATGPT_COOKIE + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + age);
}
function readChatGPTPending(req: import('express').Request, provider: MemberProvider): string | null {
  const matches = (req.headers.cookie ?? '').split(';').map(p => p.trim()).filter(p => p.startsWith(CHATGPT_COOKIE + '='));
  if (matches.length !== 1) return null;
  const value = matches[0].slice(CHATGPT_COOKIE.length + 1);
  const match = /^v2\.(chatgpt|google|apple)\.(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(value);
  if (!match || match[1] !== provider) return null;
  const age = Date.now() - Number(match[2]);
  return age >= 0 && age <= CHATGPT_TTL_SECONDS * 1000 ? match[3] : null;
}

for (const provider of Object.keys(MEMBER_PROVIDERS) as MemberProvider[]) {
const base = '/' + provider;
memberAuthRouter.get(base + '/status', memberSessionReadThrottle, async (_req, res) => {
  chatgptHeaders(res);
  return respondSuccess(res, { available: Boolean(await readyChatGPTBroker(provider)) });
});
memberAuthRouter.post(base + '/start', memberOAuthThrottle, async (req, res) => {
  chatgptHeaders(res);
  if (!chatgptOrigin(req)) return respondError(res, 403, 'FORBIDDEN', 'Invalid request origin.');
  if (req.body?.consent !== true) return respondError(res, 400, 'BAD_REQUEST', 'Account consent is required.');
  const broker = await readyChatGPTBroker(provider);
  if (!broker) return respondError(res, 503, 'OAUTH_UNAVAILABLE', 'Sign-in provider is unavailable.');
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const destination = new URL(broker.url + '/auth/v1/authorize');
  destination.searchParams.set('provider', MEMBER_PROVIDERS[provider]);
  destination.searchParams.set('redirect_to', memberCallback(provider));
  destination.searchParams.set('code_challenge', challenge);
  destination.searchParams.set('code_challenge_method', 's256');
  writeChatGPTPending(res, 'v2.' + provider + '.' + Date.now() + '.' + verifier, CHATGPT_TTL_SECONDS);
  return respondSuccess(res, { url: destination.toString() });
});
// Finish from the loaded first-party page so existing Strict founder/member
// cookies are visible for revocation; no access or refresh tokens enter the browser.
memberAuthRouter.get(base + '/callback', callbackThrottle, onboardingContentSecurityPolicy, (_req, res) => {
  chatgptHeaders(res);
  return res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Member sign-in | Founder Control Room</title><link rel="stylesheet" href="/assets/control-room.css"><script type="module" src="/assets/member-chatgpt-callback.js"></script></head><body><main class="shell callback"><section class="panel"><h1>Completing secure sign-in</h1><p id="chatgpt-status" role="status">Verifying your account.</p><a href="/welcome">Back to welcome</a></section></main></body></html>');
});
memberAuthRouter.post(base + '/finish', memberOAuthThrottle, async (req, res) => {
  chatgptHeaders(res);
  if (!chatgptOrigin(req)) return respondError(res, 403, 'FORBIDDEN', 'Invalid request origin.');
  const verifier = readChatGPTPending(req, provider);
  writeChatGPTPending(res, '', 0);
  const code = req.body?.code;
  if (!verifier || typeof code !== 'string' || !/^[A-Za-z0-9._~-]{1,1024}$/.test(code)) {
    return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in expired or invalid.');
  }
  const broker = await readyChatGPTBroker(provider);
  if (!broker) return respondError(res, 503, 'OAUTH_UNAVAILABLE', 'Sign-in provider is unavailable.');
  try {
    const exchanged = await chatgptBrokerRequest(broker, '/auth/v1/token?grant_type=pkce', { auth_code: code, code_verifier: verifier });
    const token = exchanged?.access_token;
    if (typeof token !== 'string' || !token || token.length > 16384) return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in could not be verified.');
    const user = await chatgptBrokerRequest(broker, '/auth/v1/user', undefined, token);
    const identity = verifiedIdentity(user);
    if (!identity || !user || typeof user.email_confirmed_at !== 'string' || !user.email_confirmed_at ||
        !Array.isArray(user.identities) || !user.identities.some((item: unknown) => brokerRecord(item)?.provider === MEMBER_PROVIDERS[provider])) {
      return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in could not be verified.');
    }
    if (await isFounder(identity.email)) {
      // A broker user ID is not a founder's explicit binding to this external
      // identity. Keep the existing founder-only entry until independent
      // issuer, client and subject binding is supported and verified.
      return respondError(res, 403, 'FORBIDDEN', 'Use the existing founder sign-in.');
    }
    await establishMemberSession(req, res, identity);
    // Member session establishment clears founder cookies, replacing the pending deletion.
    writeChatGPTPending(res, '', 0);
    return respondSuccess(res, { member: identity }, 201);
  } catch {
    writeChatGPTPending(res, '', 0);
    return respondError(res, 503, 'SESSION_UNAVAILABLE', 'Account session unavailable.');
  }
});
}

memberAuthRouter.post('/magic-link', rateLimitMagicLink, async (req, res) => {
  const email = emailFrom(req.body?.email);
  if (!validMemberEmail(email)) {
    return respondError(res, 400, 'BAD_REQUEST', 'A valid email is required.');
  }
  res.setHeader('Cache-Control', 'no-store');
  try {
    // This is a separate customer login, not a change to the founder allowlist.
    // Founder addresses keep their existing founder-only login flow.
    if (!(await isFounder(email))) {
      const { error } = await supabaseAuth.auth.signInWithOtp({
        email, options: {
          emailRedirectTo: MEMBER_CALLBACK_ORIGIN + '/auth/member/callback',
          shouldCreateUser: true,
        },
      });
      if (error) {
        // Keep the response indistinguishable for both known and unknown addresses.
        // Provider delivery diagnostics belong in server-side telemetry, never the browser.
      }
    }
  } catch {
    // Generic response prevents discovering whether a founder email exists.
  }
  return respondSuccess(res, { message: GENERIC }, 202);
});

// Chief email-code parity: code login never enrolls (shouldCreateUser:false);
// the existing magic-link route remains the member account-creation path.
memberAuthRouter.post('/request-code', rateLimitMagicLink, async (req, res) => {
  const email = emailFrom(req.body?.email);
  if (!validMemberEmail(email)) return respondError(res, 400, 'BAD_REQUEST', 'A valid email is required.');
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!(await isFounder(email))) {
      await supabaseAuth.auth.signInWithOtp({
        email, options: {
          emailRedirectTo: MEMBER_CALLBACK_ORIGIN + '/auth/member/callback',
          shouldCreateUser: false,
        },
      });
    }
  } catch { /* Generic response prevents account/founder enumeration. */ }
  return respondSuccess(res, { message: 'If this address has an account, a sign-in code may arrive.' }, 202);
});

memberAuthRouter.post('/verify-code', sessionThrottle, async (req, res) => {
  const email = emailFrom(req.body?.email);
  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  res.setHeader('Cache-Control', 'no-store');
  if (!validMemberEmail(email) || !/^\d{6,10}$/.test(code)) {
    return respondError(res, 400, 'BAD_REQUEST', 'Email and sign-in code are required.');
  }
  try {
    const { data, error } = await createSupabaseAuthClient().auth.verifyOtp({
      email, token: code, type: 'email',
    });
    const identity = verifiedIdentity(data.user);
    if (error || !data.session || !identity || identity.email !== email) {
      return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in code invalid or expired.');
    }
    if (await isFounder(identity.email)) {
      return respondError(res, 403, 'FORBIDDEN', 'Use founder sign-in for this account.');
    }
    await establishMemberSession(req, res, identity);
    return respondSuccess(res, { member: identity }, 201);
  } catch {
    return respondError(res, 503, 'SESSION_UNAVAILABLE', 'Member session unavailable.');
  }
});

memberAuthRouter.get('/callback.js', onboardingContentSecurityPolicy, (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.type('text/javascript').send(callbackJs);
});

memberAuthRouter.get('/callback', callbackThrottle, onboardingContentSecurityPolicy, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const tokenHash = typeof req.query.token_hash === 'string' ? req.query.token_hash : '';
  if (!tokenHash) return res.type('html').send(callbackHtml);
  const type = req.query.type === 'email' ? 'email' : 'magiclink';
  try {
    const { data, error } = await createSupabaseAuthClient().auth.verifyOtp({
      token_hash: tokenHash, type,
    });
    const identity = verifiedIdentity(data.user);
    if (error || !data.session || !identity) {
      return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in link invalid or expired.');
    }
    if (await isFounder(identity.email)) {
      return respondError(res, 403, 'FORBIDDEN', 'Use founder sign-in for this account.');
    }
    await establishMemberSession(req, res, identity);
    return res.redirect(303, '/member/');
  } catch {
    return respondError(res, 503, 'SESSION_UNAVAILABLE', 'Member session unavailable.');
  }
});

memberAuthRouter.post('/session', sessionThrottle, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const accessToken = typeof req.body?.access_token === 'string' ? req.body.access_token : '';
  const refreshToken = typeof req.body?.refresh_token === 'string' ? req.body.refresh_token : '';
  if (!accessToken || !refreshToken || accessToken.length > 16384 || refreshToken.length > 16384) {
    return respondError(res, 400, 'BAD_REQUEST', 'Session credentials are missing or malformed.');
  }
  try {
    const { data, error } = await createSupabaseAuthClient().auth.setSession({
      access_token: accessToken, refresh_token: refreshToken,
    });
    const identity = verifiedIdentity(data.user);
    if (error || !data.session || !identity) {
      return respondError(res, 401, 'UNAUTHENTICATED', 'Sign-in session invalid or expired.');
    }
    if (await isFounder(identity.email)) {
      return respondError(res, 403, 'FORBIDDEN', 'Use founder sign-in for this account.');
    }
    await establishMemberSession(req, res, identity);
    return respondSuccess(res, { member: identity }, 201);
  } catch {
    return respondError(res, 503, 'SESSION_UNAVAILABLE', 'Member session unavailable.');
  }
});

memberAuthRouter.get('/me', memberSessionReadThrottle, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const identity = await readMemberSession(req);
  if (!identity) return respondError(res, 401, 'UNAUTHENTICATED', 'Member sign-in required.');
  try {
    if (await isFounder(identity.email)) {
      return respondError(res, 403, 'FORBIDDEN', 'Founder account must use the founder workspace.');
    }
  } catch {
    return respondError(res, 503, 'AUTHORIZATION_UNAVAILABLE', 'Member identity check unavailable.');
  }
  // Deliberately no founder project/agent/receipt queries and no user seed data.
  return respondSuccess(res, { member: identity, assistantSubject: memberAssistantSubject(identity), workspace: { projects: [], agents: [], activity: [] } });
});

memberAuthRouter.post('/logout', memberSessionReadThrottle, async (req, res) => {
  const revoked = await revokeMemberSession(req);
  if (!revoked) return respondError(res, 503, 'SESSION_REVOCATION_FAILED', 'Member session could not be revoked.');
  if (!(await revokeFounderSession(req, 'member_logout'))) return respondError(res, 503, 'SESSION_REVOCATION_FAILED', 'Founder session could not be revoked.');
  clearFounderSession(res);
  clearMemberSession(res);
  return res.status(204).end();
});
