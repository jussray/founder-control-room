import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { createClient } from '@supabase/supabase-js';

const origin = 'https://foundercontrolroom.org';
const api = 'https://api.foundercontrolroom.org';
const supabaseUrl = 'https://oojzfmmywbvficgybaxd.supabase.co';
const fullSha = /^[a-f0-9]{40}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const assert = (ok) => { if (!ok) throw new Error('assertion_failed'); };
const dashboard = '/dashboard/proof-engine?projectSlug=founder-control-room';
let phase = 'configuration';
let browser;

function signedOutDashboardDenied(response) {
  if ([401, 403].includes(response.status())) return true;
  if (response.status() !== 302) return false;
  const location = response.headers().location;
  if (!location) return false;
  const target = new URL(location, origin);
  return target.origin === 'https://jussray.cloudflareaccess.com' &&
    target.pathname === '/cdn-cgi/access/login/foundercontrolroom.org';
}

async function checkVersion(sha) {
  await Promise.all([origin, api].map(async (host) => {
    const res = await fetch(host + '/version?critical_witness=' + randomUUID(), {
      redirect: 'error', headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(8000),
    });
    assert(res.status === 200 && res.headers.get('x-founder-control-room-service') === 'founder-control-room');
    const v = await res.json();
    assert(v.service === 'founder-control-room' && v.gitSha === sha);
  }));
}

async function run() {
  const sha = process.env.EXPECTED_RELEASE_SHA ?? '';
  assert(process.env.GITHUB_ACTIONS === 'true' && process.env.GITHUB_REPOSITORY === 'jussray/founder-control-room'
    && process.env.GITHUB_REF === 'refs/heads/main' && process.env.GITHUB_SHA === sha && fullSha.test(sha));
  assert(process.env.EXPO_PUBLIC_SUPABASE_URL === supabaseUrl);
  const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  // A Supabase publishable key may be current-format or a legacy JWT anon key.
  const legacyRole = (() => {
    try { return JSON.parse(Buffer.from(key?.split('.')[1] ?? '', 'base64url').toString()).role; } catch { return null; }
  })();
  assert(typeof key === 'string' && (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) || legacyRole === 'anon'));
  const qa = JSON.parse(process.env.FCR_PRODUCTION_QA_ACCOUNTS_JSON ?? 'null');
  const configured = (role) => typeof qa?.[role]?.email === 'string' && typeof qa?.[role]?.password === 'string'
    && qa[role].email.length > 0 && qa[role].password.length > 0;
  assert(configured('founder') && configured('member') && qa.founder.email.toLowerCase() !== qa.member.email.toLowerCase()
    && qa.syntheticOnly === true && uuid.test(qa.member.projectId ?? ''));
  // The private dashboard is independently protected by Cloudflare Access.
  // An already-approved synthetic QA service credential may enter that outer gate;
  // the app's session boundary must still reject anonymous and member requests.
  assert(typeof qa.access?.clientId === 'string' && typeof qa.access?.clientSecret === 'string'
    && /^[\x21-\x7e]{1,256}$/.test(qa.access.clientId) && /^[\x21-\x7e]{1,256}$/.test(qa.access.clientSecret));
  const edgeHeaders = { 'CF-Access-Client-Id': qa.access.clientId, 'CF-Access-Client-Secret': qa.access.clientSecret };
  phase = 'version_before';
  await checkVersion(sha);
  browser = await chromium.launch({ headless: true });
  const anonymous = await browser.newContext({ baseURL: origin });
  const request = { maxRedirects: 0, timeout: 10000 };
  phase = 'anonymous_boundary';
  for (const path of ['/auth/me', '/auth/member/me']) {
    assert([401, 403].includes((await anonymous.request.get(path, request)).status()));
  }
  assert(signedOutDashboardDenied(await anonymous.request.get(dashboard, request)));
  assert([401, 403].includes((await anonymous.request.get(dashboard, { ...request, headers: edgeHeaders })).status()));
  await anonymous.close();
  for (const role of ['founder', 'member']) {
    const context = await browser.newContext({ baseURL: origin });
    const auth = role === 'founder' ? '/auth' : '/auth/member';
    const client = createClient(supabaseUrl, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    let established = false;
    try {
      phase = role + '_sign_in';
      const { data, error } = await client.auth.signInWithPassword({ email: qa[role].email, password: qa[role].password });
      assert(!error && data.session && data.user?.email?.toLowerCase() === qa[role].email.toLowerCase());
      const exchange = await context.request.post(auth + '/session', {
        ...request, headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin' },
        data: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
      });
      established = exchange.ok();
      assert(exchange.status() === 201);
      const cookie = (await context.cookies(origin)).find(c => c.name === (role === 'founder' ? '__Host-fcr_session' : '__Host-fcr_member_session'));
      assert(cookie?.httpOnly && cookie.secure);
      const page = await context.newPage();
      phase = role + '_reload';
      if (role === 'founder') {
        const pageUrl = new URL(dashboard, origin).href;
        // Route only the exact dashboard request; never attach Access credentials
        // to redirects, other origins, or public browser traffic.
        await page.route(url => url.href === pageUrl, async route => {
          const response = await route.fetch({
            maxRedirects: 0, timeout: 10000, headers: { ...route.request().headers(), ...edgeHeaders },
          });
          if (response.status() >= 300 && response.status() < 400) {
            await route.abort();
            return;
          }
          await route.fulfill({ response });
        });
        assert((await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 15000 }))?.status() === 200);
        const reloaded = await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
        const body = await reloaded?.json();
        assert(reloaded?.status() === 200 && page.url() === pageUrl && body?.project?.slug === 'founder-control-room');
        assert([401, 403].includes((await context.request.get('/auth/member/me', request)).status()));
      } else {
        assert((await page.goto('/member/', { waitUntil: 'domcontentloaded', timeout: 15000 }))?.status() === 200);
        await page.locator('#workspace').waitFor({ state: 'visible', timeout: 12000 });
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.locator('#workspace').waitFor({ state: 'visible', timeout: 12000 });
        assert(new URL(page.url()).origin === origin && new URL(page.url()).pathname === '/member/');
        assert([401, 403].includes((await context.request.get(dashboard, { ...request, headers: edgeHeaders })).status()));
        phase = 'member_seeded_project';
        const project = await context.request.get('/auth/member/projects/' + qa.member.projectId, request);
        const projectBody = await project.json();
        assert(project.status() === 200 && projectBody?.success === true &&
          projectBody?.data?.project?.id === qa.member.projectId);
      }
      phase = role + '_sign_out';
      assert((await context.request.post(auth + '/logout', {
        ...request, headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin' }, data: {},
      })).status() === 204);
      established = false;
      assert([401, 403].includes((await context.request.get(auth + '/me', request)).status()));
    } finally {
      if (established) await context.request.post(auth + '/logout', {
        ...request, headers: { Origin: origin, 'Sec-Fetch-Site': 'same-origin' }, data: {},
      }).catch(() => null);
      await client.auth.signOut({ scope: 'local' }).catch(() => null);
      await context.close();
    }
  }
  phase = 'version_after';
  await checkVersion(sha);
}

try {
  await run();
  console.log('Production critical journeys verified; no user data or credentials recorded.');
} catch {
  console.error('Production critical journeys not verified: ' + phase);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => null);
}
