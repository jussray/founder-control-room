import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PORTFOLIO_MCP_BRIDGE_PROJECTS } from '../../mcp/portfolioRegistry.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const SERVICE_HEADER = 'x-founder-control-room-service';
const SERVICE_IDENTITY = 'founder-control-room';

type FetchBinding = {
  fetch(request: Request): Promise<Response>;
};

type PagesEnv = {
  ASSETS: FetchBinding;
  FCR_API?: FetchBinding;
};

type PagesHandler = {
  fetch(request: Request, env: PagesEnv): Promise<Response>;
};

async function loadHandler(): Promise<PagesHandler> {
  const source = readFileSync(resolve(repoRoot, 'public/_worker.js'), 'utf8');
  const encoded = Buffer.from(source, 'utf8').toString('base64');
  const module = await import(`data:text/javascript;base64,${encoded}#${Date.now()}`);
  return module.default as PagesHandler;
}

function identifiedResponse(body: string | null, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set(SERVICE_HEADER, SERVICE_IDENTITY);
  return new Response(body, { ...init, headers });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Cloudflare Pages edge proxy', () => {
  it('denies direct private page entry without a verified role session', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('private'));
    const api = vi.fn(async (_request: Request) => identifiedResponse(null, {status: 401}));
    for (const path of ['/control-room/', '/control-room/security.html', '/member/', '/member/index.html', '/app/', '/founder-onboarding/']) {
      const response = await handler.fetch(new Request('https://foundercontrolroom.org' + path), {ASSETS: {fetch: assets}, FCR_API: {fetch: api}});
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/welcome');
    }
    expect(assets).not.toHaveBeenCalled();
  });

  it('returns rotated session cookies before serving a protected document', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('private'));
    const cookies = new Headers();
    cookies.append('Set-Cookie', '__Host-fcr_session=v1.synthetic; Path=/; Secure; HttpOnly; SameSite=Lax');
    cookies.append('Set-Cookie', 'fcr_session=; Path=/; Secure; HttpOnly; Max-Age=0');
    const api = vi.fn(async (_request: Request) => identifiedResponse(
      JSON.stringify({success:true,data:{founder:{email:'founder@example.test',role:'platform_owner'}}}),
      {headers:cookies},
    ));
    const response = await handler.fetch(new Request('https://foundercontrolroom.org/control-room/?tab=terminal'), {ASSETS:{fetch:assets},FCR_API:{fetch:api}});
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://foundercontrolroom.org/control-room/?tab=terminal');
    expect(response.headers.getSetCookie()).toEqual(cookies.getSetCookie());
    expect(response.headers.get('cache-control')).toContain('no-store');
    expect(assets).not.toHaveBeenCalled();
  });

  it('serves verified private documents with private no-store cache policy', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('private', {headers:{'Cache-Control':'public, max-age=3600'}}));
    const api = vi.fn(async (_request: Request) => identifiedResponse(JSON.stringify({success:true,data:{founder:{email:'founder@example.test',role:'platform_owner'}}})));
    const response = await handler.fetch(new Request('https://foundercontrolroom.org/control-room/'), {ASSETS:{fetch:assets},FCR_API:{fetch:api}});
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.text()).toBe('private');
  });

  it('fails closed when a role verification response is not authoritative', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('private'));
    const api = vi.fn(async () => identifiedResponse(JSON.stringify({success:true,data:{founder:{email:'tenant@example.test',role:'workspace_owner'}}})));
    const response = await handler.fetch(new Request('https://foundercontrolroom.org/control-room/'), {ASSETS: {fetch: assets}, FCR_API: {fetch: api}});
    expect(response.status).toBe(503);
    expect(assets).not.toHaveBeenCalled();
  });

  it('serves the existing public homepage at the canonical root without accessing the founder API', async () => {
    const handler = await loadHandler();
    let requestedAsset: Request | undefined;
    const assets = vi.fn(async (request: Request) => {
      requestedAsset = request;
      return new Response('public homepage', { status: 200 });
    });
    const api = vi.fn(async () => identifiedResponse('wrong API'));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/'),
      { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('public homepage');
    expect(api).not.toHaveBeenCalled();
    expect(requestedAsset).toBeInstanceOf(Request);
    expect(new URL(requestedAsset!.url).pathname).toBe('/');
  });

  it('serves a private founder asset only after the API confirms a founder session', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('asset', { status: 200 }));
    const fcrApiFetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe('/auth/me');
      return identifiedResponse('{}', { status: 200 });
    });

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/control-room/app.js', {
        headers: { Cookie: '__Host-fcr_session=synthetic-session' },
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('asset');
    expect(assetFetch).toHaveBeenCalledOnce();
    expect(fcrApiFetch).toHaveBeenCalledOnce();
  });

  it('never serves the founder surface to signed-out or public visitors', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('founder ui', { status: 200 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse('{}', { status: 401 }));
    const env = { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } };

    const page = await handler.fetch(
      new Request('https://foundercontrolroom.org/control-room/', {
        headers: { Accept: 'text/html' },
      }), env,
    );
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('/welcome');
    expect(await page.text()).not.toContain('founder ui');

    const asset = await handler.fetch(
      new Request('https://foundercontrolroom.org/control-room/app.js'), env,
    );
    expect(asset.status).toBe(404);
    expect(await asset.text()).not.toContain('founder ui');
    expect(assetFetch).not.toHaveBeenCalled();
  });

  it('proxies consent from Pages to FCR_API while retaining the browser host and session', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('wrong asset'));
    const api = vi.fn(async (_request: Request) => identifiedResponse('API-rendered consent', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/oauth/consent?authorization_id=request_12345678', {
        headers: { Cookie: '__Host-fcr_session=synthetic-session' },
      }),
      { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
    );
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('API-rendered consent');
    expect(response.headers.get('location')).toBeNull();
    expect(assets).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledOnce();
    const forwarded = api.mock.calls[0]?.[0];
    expect(forwarded?.url).toBe('https://api.foundercontrolroom.org/oauth/consent?authorization_id=request_12345678');
    expect(forwarded?.headers.get('cookie')).toBe('__Host-fcr_session=synthetic-session');
    expect(forwarded?.headers.get('x-forwarded-host')).toBe('foundercontrolroom.org');
  });

  it('keeps the browser Origin and founder cookie for a proxied consent decision', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('wrong asset'));
    const api = vi.fn(async (_request: Request) => identifiedResponse('{"ok":true}', { status: 200 }));
    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/auth/oauth/authorizations/request_12345678/consent', {
        method: 'POST',
        headers: {
          Origin: 'https://foundercontrolroom.org',
          Cookie: '__Host-fcr_session=synthetic-session',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ action: 'approve' }),
      }),
      { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
    );
    expect(response.status).toBe(200);
    expect(assets).not.toHaveBeenCalled();
    expect(api).toHaveBeenCalledOnce();
    const forwarded = api.mock.calls[0]?.[0];
    expect(forwarded?.headers.get('origin')).toBe('https://foundercontrolroom.org');
    expect(forwarded?.headers.get('cookie')).toBe('__Host-fcr_session=synthetic-session');
    expect(forwarded?.headers.get('x-forwarded-host')).toBe('foundercontrolroom.org');
    expect(await forwarded?.text()).toBe(JSON.stringify({ action: 'approve' }));
  });

  it('normalizes www welcome and member navigation to the apex browser-session origin', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('asset'));
    const api = vi.fn(async () => identifiedResponse('API'));
    const cases: Array<[string, string]> = [
      ['/welcome', '/welcome'],
      ['/welcome/?ref=home', '/welcome?ref=home'],
      ['/member', '/member/'],
      ['/member/?ref=welcome', '/member/?ref=welcome'],
    ];
    for (const [requestPath, expectedPath] of cases) {
      const response = await handler.fetch(
        new Request('https://www.foundercontrolroom.org' + requestPath),
        { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
      );
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('https://foundercontrolroom.org' + expectedPath);
      expect(response.headers.get('cache-control')).toBe('no-store');
      expect(response.headers.get('referrer-policy')).toBe('no-referrer');
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(response.headers.get('set-cookie')).toBeNull();
    }
    expect(assets).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();

    const memberApi = vi.fn(async () => identifiedResponse(JSON.stringify({success: true, data: {member: {email: 'member@example.test'}}})));
    const apex = await handler.fetch(
      new Request('https://foundercontrolroom.org/member/'),
      { ASSETS: { fetch: assets }, FCR_API: { fetch: memberApi } },
    );
    expect(apex.status).toBe(200);
    expect(assets).toHaveBeenCalledOnce();
    expect(memberApi).toHaveBeenCalledOnce();
  });

  it('normalizes www consent navigation to the apex founder session origin', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('unreachable'));
    const api = vi.fn(async () => identifiedResponse('unreachable'));
    const response = await handler.fetch(
      new Request('https://www.foundercontrolroom.org/oauth/consent?authorization_id=request_12345678'),
      { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
    );
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(
      'https://foundercontrolroom.org/oauth/consent?authorization_id=request_12345678',
    );
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(assets).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalled();
  });

  it('routes consent JavaScript/CSS assets to API even when requested through Pages', async () => {
    const handler = await loadHandler();
    const assets = vi.fn(async () => new Response('wrong asset'));
    const api = vi.fn(async () => identifiedResponse('api asset', { status: 200 }));
    for (const path of ['/assets/oauth-consent.js', '/assets/oauth-consent.css']) {
      const response = await handler.fetch(
        new Request(`https://foundercontrolroom.org${path}`),
        { ASSETS: { fetch: assets }, FCR_API: { fetch: api } },
      );
      expect(response.status).toBe(200);
      expect(await response.text()).toBe('api asset');
    }
    expect(api).toHaveBeenCalledTimes(2);
    expect(assets).not.toHaveBeenCalled();
  });

  it('serves the portable founder console only with a founder session', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('portable console', { status: 200 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse('{}', { status: 200 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/portable-founder-console/'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('portable console');
    expect(assetFetch).toHaveBeenCalledOnce();
    expect(fcrApiFetch).toHaveBeenCalledOnce();
  });

  it('serves the public work page from Pages when the edge redirect strips the extension', async () => {
    const handler = await loadHandler();
    // Model the real Pages asset layer: the /work.html filename is not
    // served; it canonicalizes to /work with a 308. Only the canonical
    // extensionless URL returns the page. A mock that answers 200 for the
    // filename hides the production /work -> /work redirect loop.
    const assetFetch = vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname === '/work.html') {
        return new Response(null, { status: 308, headers: { Location: '/work' } });
      }
      return new Response('work page', { status: 200 });
    });
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response(null, { status: 500 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/work'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('work page');
    expect(assetFetch).toHaveBeenCalledOnce();
    expect(fcrApiFetch).not.toHaveBeenCalled();
    const requested = assetFetch.mock.calls[0]?.[0];
    expect(requested).toBeInstanceOf(Request);
    expect(new URL(requested?.url).pathname).toBe('/work');
  });

  it('serves the public work page with trailing slash and preserves query strings', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname === '/work.html') {
        return new Response(null, { status: 308, headers: { Location: '/work' } });
      }
      return new Response('work page', { status: 200 });
    });
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response(null, { status: 500 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/work/?ref=homepage'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(fcrApiFetch).not.toHaveBeenCalled();
    const requested = assetFetch.mock.calls[0]?.[0];
    const url = new URL(requested?.url);
    expect(url.pathname).toBe('/work');
    expect(url.search).toBe('?ref=homepage');
  });

  it('serves the public welcome page from Pages instead of the API proxy', async () => {
    const handler = await loadHandler();
    // Model the real Pages asset layer: the /welcome.html filename is not
    // served; it canonicalizes to /welcome with a 308. Only the canonical
    // extensionless URL returns the page. A mock that answers 200 for the
    // filename would hide the production fall-through to the API proxy.
    const assetFetch = vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname === '/welcome.html') {
        return new Response(null, { status: 308, headers: { Location: '/welcome' } });
      }
      return new Response('welcome page', { status: 200 });
    });
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response(null, { status: 500 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/welcome'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('welcome page');
    expect(assetFetch).toHaveBeenCalledOnce();
    expect(fcrApiFetch).not.toHaveBeenCalled();
    const requested = assetFetch.mock.calls[0]?.[0];
    expect(requested).toBeInstanceOf(Request);
    expect(new URL(requested?.url).pathname).toBe('/welcome');
  });

  it('serves the public welcome page with trailing slash and preserves query strings', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (request: Request) => {
      if (new URL(request.url).pathname === '/welcome.html') {
        return new Response(null, { status: 308, headers: { Location: '/welcome' } });
      }
      return new Response('welcome page', { status: 200 });
    });
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response(null, { status: 500 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/welcome/?ref=homepage'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(fcrApiFetch).not.toHaveBeenCalled();
    const requested = assetFetch.mock.calls[0]?.[0];
    const url = new URL(requested?.url);
    expect(url.pathname).toBe('/welcome');
    expect(url.search).toBe('?ref=homepage');
  });

  it('forwards dynamic GET routes through the FCR_API service binding', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 200 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse('{"ok":true}', {
      status: 200,
      headers: { 'content-type': 'application/json' },
    }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/health?source=pages'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get(SERVICE_HEADER)).toBe(SERVICE_IDENTITY);
    expect(assetFetch).not.toHaveBeenCalled();
    expect(fcrApiFetch).toHaveBeenCalledOnce();
    const forwarded = fcrApiFetch.mock.calls[0]?.[0];
    expect(forwarded).toBeInstanceOf(Request);
    expect(forwarded?.url).toBe('https://api.foundercontrolroom.org/health?source=pages');
    expect(forwarded?.redirect).toBe('manual');
    expect(forwarded?.headers.get('x-forwarded-host')).toBe('foundercontrolroom.org');
    expect(forwarded?.headers.get('x-forwarded-proto')).toBe('https');
  });

  it('forwards every allowlisted MCP protocol route through the FCR_API binding', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse('{"ok":true}', { status: 200 }));
    const env = { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } };

    const allowed: Array<[string, string]> = [
      ['POST', '/mcp'],
      ['POST', '/mcp/'],
      ['POST', '/mcp/read'],
      ['POST', '/mcp/public'],
      ['POST', '/mcp/founder-signal-x-engagement'],
      ['GET', '/mcp/registry/v0.1/servers?search=promptos'],
      // Derived from the API's mounted bridge set so a new bridge project
      // cannot silently fail closed at the public Pages edge.
      ...PORTFOLIO_MCP_BRIDGE_PROJECTS.map((slug): [string, string] => ['POST', `/mcp/portfolio/${slug}`]),
    ];
    for (const [method, path] of allowed) {
      const response = await handler.fetch(
        new Request(`https://foundercontrolroom.org${path}`, {
          method,
          ...(method === 'POST' ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}),
        }),
        env,
      );
      expect(response.status, path).toBe(200);
      const forwarded = fcrApiFetch.mock.calls.at(-1)?.[0];
      expect(forwarded?.url, path).toBe(`https://api.foundercontrolroom.org${path}`);
      expect(forwarded?.method, path).toBe(method);
    }
    expect(fcrApiFetch).toHaveBeenCalledTimes(allowed.length);
    expect(assetFetch).not.toHaveBeenCalled();
  });

  it('fails closed on unlisted, administrative, and encoded MCP paths without calling the API', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected Pages asset'));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse('unsafe API execution'));
    const env = { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } };

    for (const path of [
      '/mcp/founder-signal-engine',
      '/MCP/FOUNDER-SIGNAL-ENGINE/',
      '/mcp/vault',
      '/mcp/vault/resolve?projectId=x',
      '/mcp/vault/tokens',
      '/mcp/founder-permissions/requests',
      '/mcp/servers',
      '/mcp/servers/test/tools/read/invoke',
      '/MCP/VAULT/',
      '/mcp%2fvault',
      '/%6dcp/servers',
      '/mcp//vault',
      '/mcp/unknown',
      '/mcp/portfolio/not-a-project',
      '/mcp/vault/config.json',
      '/mcp/%E0%A4%A',
    ]) {
      const response = await handler.fetch(
        new Request(`https://foundercontrolroom.org${path}`, { method: 'POST', body: '{}' }),
        env,
      );
      expect(response.status, path).toBe(404);
      expect(response.headers.get('cache-control'), path).toBe('no-store');
      await expect(response.json()).resolves.toMatchObject({ ok: false, code: 'MCP_ROUTE_NOT_PUBLIC' });
    }

    const head = await handler.fetch(
      new Request('https://foundercontrolroom.org/mcp/servers', { method: 'HEAD' }),
      env,
    );
    expect(head.status).toBe(404);
    expect(await head.text()).toBe('');

    expect(assetFetch).not.toHaveBeenCalled();
    expect(fcrApiFetch).not.toHaveBeenCalled();
  });

  it('leaves non-MCP routes that merely share the prefix on the existing API path', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse(null, { status: 404 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/mcpx/status'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(404);
    expect(fcrApiFetch).toHaveBeenCalledOnce();
    expect(assetFetch).not.toHaveBeenCalled();
  });

  it('forwards auth callbacks through the FCR_API binding rather than serving Pages', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('landing', { status: 200 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse(null, {
      status: 303,
      headers: { location: '/control-room/#verified' },
    }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/auth/callback?token_hash=verified'),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/control-room/#verified');
    expect(assetFetch).not.toHaveBeenCalled();
    const forwarded = fcrApiFetch.mock.calls[0]?.[0];
    expect(forwarded?.url).toBe('https://api.foundercontrolroom.org/auth/callback?token_hash=verified');
  });

  it('sends mutations directly through the FCR_API binding without probing static assets', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => identifiedResponse(null, { status: 202 }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/auth/magic-link', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(202);
    expect(assetFetch).not.toHaveBeenCalled();
    expect(fcrApiFetch).toHaveBeenCalledOnce();
    const forwarded = fcrApiFetch.mock.calls[0]?.[0];
    expect(forwarded).toBeInstanceOf(Request);
    expect(forwarded?.method).toBe('POST');
    expect(forwarded?.url).toBe('https://api.foundercontrolroom.org/auth/magic-link');
    expect(forwarded?.headers.get('x-founder-control-room-edge')).toBe('cloudflare-pages');
  });

  it('falls back to the canonical API origin when the FCR_API binding is unavailable', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const originFetch = vi.fn(async (_request: Request) => identifiedResponse('{"ok":true}', {
      headers: { 'content-type': 'application/json' },
    }));
    vi.stubGlobal('fetch', originFetch);
    try {
      const response = await handler.fetch(
        new Request('https://foundercontrolroom.org/health', {
          headers: { accept: 'application/json' },
        }),
        { ASSETS: { fetch: assetFetch } },
      );
      expect(response.status).toBe(200);
      expect(originFetch).toHaveBeenCalledOnce();
      expect(originFetch.mock.calls[0]?.[0]?.url).toBe('https://api.foundercontrolroom.org/health');
      await expect(response.json()).resolves.toMatchObject({ ok: true });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('still fails closed when the binding-less fallback answers with the wrong identity', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    vi.stubGlobal('fetch', vi.fn(async (_request: Request) => new Response('Hello world', { status: 200 })));
    try {
      const response = await handler.fetch(
        new Request('https://foundercontrolroom.org/health', {
          headers: { accept: 'application/json' },
        }),
        { ASSETS: { fetch: assetFetch } },
      );
      expect(response.status).toBe(503);
      expect(response.headers.get('x-founder-control-room-degraded')).toBe(
        'API_SERVICE_IDENTITY_MISMATCH',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects a false 200 response from the wrong API service', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response('Hello world', {
      status: 200,
      headers: { 'content-type': 'text/plain' },
    }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/health', {
        headers: { accept: 'application/json' },
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('120');
    expect(response.headers.get('x-founder-control-room-degraded')).toBe(
      'API_SERVICE_IDENTITY_MISMATCH',
    );
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Founder Control Room is temporarily unavailable.',
      code: 'API_SERVICE_IDENTITY_MISMATCH',
      requestOutcome: 'unknown',
      safeToRetry: true,
      retryAfterSeconds: 120,
    });
  });

  it('renders conservative recovery guidance for a one-time auth callback during a Cloudflare 52x', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => new Response('Connection timed out', {
      status: 522,
    }));

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/auth/callback?type=magiclink', {
        headers: { accept: 'text/html' },
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(response.headers.get('retry-after')).toBeNull();
    expect(response.headers.get('x-founder-control-room-degraded')).toBe('API_UPSTREAM_52X');
    const html = await response.text();
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('cannot confirm whether this request completed');
    expect(html).toContain('Check the control room before repeating this request');
    expect(html).not.toContain('href="/auth/callback?type=magiclink"');
    expect(html).not.toContain('Try again');
    expect(html).toContain('href="/">Check control room</a>');
  });

  it('marks a failed mutation outcome unknown without advertising automatic retry', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => {
      throw new Error('service binding unavailable');
    });

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/auth/magic-link', {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({ email: 'synthetic@example.com' }),
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBeNull();
    await expect(response.json()).resolves.toEqual({
      ok: false,
      error: 'Founder Control Room is temporarily unavailable.',
      code: 'API_UPSTREAM_UNREACHABLE',
      requestOutcome: 'unknown',
      safeToRetry: false,
      retryAfterSeconds: null,
    });
  });

  it('returns a fail-closed JSON response when the API Worker cannot be reached through the binding', async () => {
    const handler = await loadHandler();
    const assetFetch = vi.fn(async (_request: Request) => new Response('unexpected', { status: 500 }));
    const fcrApiFetch = vi.fn(async (_request: Request) => {
      throw new Error('service binding unavailable');
    });

    const response = await handler.fetch(
      new Request('https://foundercontrolroom.org/version', {
        headers: { accept: 'application/json' },
      }),
      { ASSETS: { fetch: assetFetch }, FCR_API: { fetch: fcrApiFetch } },
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('retry-after')).toBe('120');
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'API_UPSTREAM_UNREACHABLE',
      requestOutcome: 'unknown',
      safeToRetry: true,
    });
  });
});
