import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { chromium } from 'playwright';
import pagesWorker from '../public/_worker.js';
import { callbackHtml } from '../dist/http/routes/onboardingAssets/callbackHtml.js';
import { callbackJs } from '../dist/http/routes/onboardingAssets/callbackJs.js';
import { controlRoomCss } from '../dist/http/routes/onboardingAssets/controlRoomCss.js';

const apiPaths = [];
const assetPaths = [];
const sessionBodies = [];
const pageErrors = [];
const fixtureSession = 'fcr_callback_fixture=verified';
const hasFixtureSession = (cookie = '') => cookie.split(';').some(value => value.trim() === fixtureSession);
const fixtureCookie = '__Host-fcr_session=fixture-opaque-pages-session';
const authProbeStatuses = [];

function apiResponse(body, init = {}) {
  const headers = new Headers(init.headers ?? {});
  headers.set('x-founder-control-room-service', 'founder-control-room');
  return new Response(body, { ...init, headers });
}

async function captureRequiredScreenshot(page, path) {
  let lastError;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      await page.screenshot({ path, fullPage: true });
      return;
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const retryable = message.includes('Page.captureScreenshot') && message.includes('Unable to capture screenshot');
      if (!retryable || attempt === 3) throw error;
      await page.waitForTimeout(250 * attempt);
    }
  }
  throw lastError;
}

const env = {
  ASSETS: {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      assetPaths.push(pathname);
      // After a successful founder session the callback enters the private
      // Control Room. The canonical root is now public and must not act as
      // the post-login destination.
      if (pathname === '/control-room/') {
        return new Response('<!doctype html><html><body><h1>Founder Control Room</h1><p id="proof-complete">Magic-link handoff complete.</p></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      }
      return new Response('Pages asset not found', { status: 404 });
    },
  },
  FCR_API: {
    async fetch(request) {
      const url = new URL(request.url);
      apiPaths.push(url.pathname);

      if (url.pathname === '/auth/me') {
        const valid = hasFixtureSession(request.headers.get('cookie') ?? '') && sessionBodies.length === 1;
        return apiResponse(JSON.stringify(valid
          ? { success: true, data: { founder: { email: 'proof@example.com', role: 'platform_owner' } } }
          : { success: false }), {status: valid ? 200 : 401, headers: {'content-type':'application/json','cache-control':'no-store'}});
      }
      if (url.pathname === '/auth/callback') {
        return apiResponse(callbackHtml, {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      if (url.pathname === '/auth/me') {
        const authorized = (request.headers.get('cookie') ?? '').split(';').some(value => value.trim() === fixtureCookie);
        const status = authorized ? 200 : 401;
        authProbeStatuses.push(status);
        return apiResponse(JSON.stringify({ success: authorized }), {
          status,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      if (url.pathname === '/assets/auth-callback.js') {
        return apiResponse(callbackJs, {
          status: 200,
          headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
      if (url.pathname === '/assets/control-room.css') {
        return apiResponse(controlRoomCss, {
          status: 200,
          headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'no-store' },
        });
      }

      return apiResponse('API route not found', { status: 404 });
    },
  },
};

let baseUrl = '';
const server = createServer(async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
    const requestUrl = new URL(req.url ?? '/', baseUrl);

    // The proof target is the Pages routing seam that previously swallowed the
    // API-generated callback assets. Capture the browser's session handoff at
    // the HTTP boundary so Node's Request duplex requirement does not distort
    // Cloudflare Workers POST semantics inside this local harness.
    if (req.method === 'POST' && requestUrl.pathname === '/auth/session') {
      const session = JSON.parse(body?.toString('utf8') || '{}');
      sessionBodies.push(session);
      if (session.access_token !== 'proof-access-token' || session.refresh_token !== 'proof-refresh-token') {
        res.writeHead(401, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ success: false }));
        return;
      }
      res.statusCode = 201;
      res.setHeader('set-cookie', fixtureCookie + '; Path=/; Secure; HttpOnly; SameSite=Strict');
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.setHeader('cache-control', 'private, no-store');
      res.setHeader('Set-Cookie', fixtureSession + '; Path=/; HttpOnly; SameSite=Lax');
      res.end(JSON.stringify({
        success: true,
        data: { founder: { email: 'proof@example.com' } },
        meta: {},
      }));
      return;
    }

    const request = new Request(requestUrl, {
      method: req.method,
      headers: req.headers,
    });
    const response = await pagesWorker.fetch(request, env);
    res.statusCode = response.status;
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    res.statusCode = 500;
    res.setHeader('content-type', 'text/plain; charset=utf-8');
    res.end(error instanceof Error ? error.stack ?? error.message : String(error));
  }
});

server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Unable to resolve proof server address.');
baseUrl = `http://127.0.0.1:${address.port}`;

mkdirSync('test-results', { recursive: true });
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (error) => pageErrors.push(error.message));

  const signedOut = await page.request.get(`${baseUrl}/control-room/`, {
    headers: { accept: 'text/html' },
    maxRedirects: 0,
  });
  if (signedOut.status() !== 302 || signedOut.headers().location !== '/welcome'
      || assetPaths.includes('/control-room/')) {
    throw new Error('MAGIC_LINK_EDGE_PROOF_ANONYMOUS_GATE_FAILED');
  }

  await page.goto(`${baseUrl}/auth/callback#access_token=proof-access-token&refresh_token=proof-refresh-token`, {
    waitUntil: 'domcontentloaded',
  });
  await page.waitForURL(`${baseUrl}/control-room/`, { timeout: 10_000 });
  await page.waitForSelector('#proof-complete', { timeout: 10_000 });

  const requiredApiPaths = [
    '/auth/callback',
    '/auth/me',
    '/assets/control-room.css',
    '/assets/auth-callback.js',
  ];
  for (const pathname of requiredApiPaths) {
    if (!apiPaths.includes(pathname)) {
      throw new Error(`MAGIC_LINK_EDGE_PROOF_MISSING_API_ROUTE: ${pathname}`);
    }
  }

  for (const pathname of ['/assets/control-room.css', '/assets/auth-callback.js']) {
    if (assetPaths.includes(pathname)) {
      throw new Error(`MAGIC_LINK_EDGE_PROOF_STATIC_SWALLOW: ${pathname}`);
    }
  }

  if (authProbeStatuses[0] !== 401 || !authProbeStatuses.includes(200)) {
    throw new Error('MAGIC_LINK_EDGE_PROOF_SESSION_PROBE_MISSING');
  }

  if (!assetPaths.includes('/control-room/')) {
    throw new Error('MAGIC_LINK_EDGE_PROOF_MISSING_PROTECTED_DESTINATION');
  }
  if (assetPaths.includes('/')) {
    throw new Error('MAGIC_LINK_EDGE_PROOF_PUBLIC_ROOT_REDIRECT');
  }

  if (sessionBodies.length !== 1) {
    throw new Error(`MAGIC_LINK_EDGE_PROOF_SESSION_COUNT: expected 1, received ${sessionBodies.length}`);
  }
  const [sessionBody] = sessionBodies;
  if (sessionBody?.access_token !== 'proof-access-token' || sessionBody?.refresh_token !== 'proof-refresh-token') {
    throw new Error('MAGIC_LINK_EDGE_PROOF_FRAGMENT_HANDOFF: callback did not hand the expected session to /auth/session');
  }
  if (pageErrors.length > 0) {
    throw new Error(`MAGIC_LINK_EDGE_PROOF_BROWSER_ERROR: ${pageErrors.join(' | ')}`);
  }

  await captureRequiredScreenshot(page, 'test-results/pages-auth-callback-proof.png');
  console.log(JSON.stringify({
    result: 'PASS',
    finalUrl: page.url(),
    apiPaths,
    assetPaths,
    sessionHandoffCount: sessionBodies.length,
    screenshot: 'test-results/pages-auth-callback-proof.png',
  }, null, 2));
} finally {
  await browser.close();
  server.close();
  await once(server, 'close');
}
