import { expect, test } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const outputDir = resolve(repoRoot, 'test-results/public-work-directory');

type FetchBinding = {
  fetch(request: Request): Promise<Response>;
};

type PagesHandler = {
  fetch(request: Request, env: { ASSETS: FetchBinding; FCR_API: FetchBinding }): Promise<Response>;
};

async function loadHandler(): Promise<PagesHandler> {
  const source = readFileSync(resolve(repoRoot, 'public/_worker.js'), 'utf8');
  const encoded = Buffer.from(source, 'utf8').toString('base64');
  const module = await import(`data:text/javascript;base64,${encoded}#${Date.now()}`);
  return module.default as PagesHandler;
}

function publicAssets(): FetchBinding {
  return {
    fetch: async (request: Request) => {
      const pathname = new URL(request.url).pathname;
      const source = pathname === '/'
        ? 'public/index.html'
        : pathname === '/welcome'
          ? 'public/welcome.html'
        : pathname === '/work.html'
          ? 'public/work.html'
          : pathname === '/juss-rayy/' || pathname === '/juss-rayy'
            ? 'public/juss-rayy/index.html'
            : null;
      if (!source) return new Response('not found', { status: 404 });
      return new Response(readFileSync(resolve(repoRoot, source), 'utf8'), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  };
}

test('canonical root serves the approved public FCR homepage without calling the API', async ({ page }) => {
  const handler = await loadHandler();
  let apiCalls = 0;
  const fcrApi = {
    fetch: async () => {
      apiCalls += 1;
      return new Response('unexpected API route', { status: 500 });
    },
  };

  const response = await handler.fetch(
    new Request('https://foundercontrolroom.org/', { headers: { accept: 'text/html' } }),
    { ASSETS: publicAssets(), FCR_API: fcrApi },
  );

  expect(response.status).toBe(200);
  expect(apiCalls).toBe(0);
  await page.setContent(await response.text());

  await expect(page).toHaveTitle('Founder Control Room');
  await expect(page.locator('body')).toHaveAttribute('data-fcr-visual', 'approved-mockup-v3');
  await expect(page.locator('#home-title')).toContainText('Back Founders.');
  await expect(page.locator('[data-view-panel="user"]')).toBeVisible();
  await expect(page.locator('[data-view-panel="founder"]')).toBeHidden();
  await expect(page.getByRole('link', { name: /Explore Founders/ })).toHaveAttribute('href', '/work.html');
  await expect(page.getByRole('link', { name: 'Sign up or sign in' }).first()).toHaveAttribute('href', '/welcome');

  mkdirSync(outputDir, { recursive: true });
  await page.screenshot({ path: resolve(outputDir, 'desktop-public-front-door.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: resolve(outputDir, 'mobile-public-front-door.png'), fullPage: true });
});

test('separate /welcome serves static HTML without calling the API and reveals only verified sign-in lanes', async ({ page }) => {
  const handler = await loadHandler();
  let apiCalls = 0;
  const fcrApi = {
    fetch: async () => {
      apiCalls += 1;
      return new Response('unexpected API route', { status: 500 });
    },
  };

  const response = await handler.fetch(
    new Request('https://foundercontrolroom.org/welcome', { headers: { accept: 'text/html' } }),
    { ASSETS: publicAssets(), FCR_API: fcrApi },
  );

  expect(response.status).toBe(200);
  expect(apiCalls).toBe(0);
  const html = await response.text();
  await page.setContent(html);

  await expect(page).toHaveTitle('Welcome | Founder Control Room');
  // The raw Pages asset must stay fail-closed until the actual Welcome
  // script checks the signed-out session. Relative scripts do not load
  // from page.setContent('about:blank'); do not mistake raw markup for readiness.
  await expect(page.locator('#door')).toHaveAttribute('data-state', 'checking');
  await expect(page.locator('#statusline')).toHaveText('Checking session…');
  await expect(page.locator('[data-for="signed_out"] h1')).toContainText('Welcome to Founder Control Room');
  await expect(page.locator('#magic')).toBeHidden();
  await expect(page.locator('#member-tier')).toBeHidden();
  await expect(page.locator('#workspace-tier')).toBeHidden();

  // Exercise the exact checked-out scripts and scenery in a deterministic
  // browser fixture; every request is intercepted, no live provider or
  // API binding is used, and no sign-in link is requested.
  const fixtureAssets = new Map([
    ['/cinematic-direction.css', 'text/css'],
    ['/assets/fcr-atmosphere.css', 'text/css'],
    ['/assets/fcr-atmosphere.js', 'application/javascript'],
    ['/assets/welcome-door.js', 'application/javascript'],
    ['/assets/member-chatgpt-entry.js', 'application/javascript'],
    ['/assets/front-door/hero-peak.jpg', 'image/jpeg'],
  ]);
  const sessionReads: string[] = [];
  const unexpectedRequests: string[] = [];
  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (url.origin !== 'https://foundercontrolroom.org' || request.method() !== 'GET') {
      unexpectedRequests.push(request.method() + ' ' + path);
      return route.abort();
    }
    if (path === '/welcome') return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html });
    const contentType = fixtureAssets.get(path);
    if (contentType) return route.fulfill({ status: 200, contentType, body: readFileSync(resolve(repoRoot, 'public' + path)) });
    if (path === '/auth/me') {
      sessionReads.push(path);
      return route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ success: false, error: { code: 'UNAUTHENTICATED' } }) });
    }
    if (path === '/auth/member/me') {
      sessionReads.push(path);
      return route.fulfill({ status: 403, contentType: 'text/html', body: '<h1>Fixture: access unavailable</h1>' });
    }
    if (/^\/auth\/member\/(chatgpt|google|apple)\/status$/.test(path)) {
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ success: false }) });
    }
    if (path === '/favicon.ico') return route.fulfill({ status: 404 });
    unexpectedRequests.push(request.method() + ' ' + path);
    return route.abort();
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('https://foundercontrolroom.org/welcome');
  await expect(page.locator('#door')).toHaveAttribute('data-state', 'signed_out');
  await expect(page.getByRole('heading', { name: /Welcome to Founder Control Room/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Founder sign-in' })).toBeVisible();
  await expect(page.locator('#magic')).toBeVisible();
  await expect(page.locator('#member-tier')).toBeHidden();
  await expect(page.locator('#workspace-tier')).toBeHidden();
  await expect(page.locator('#partial-readiness')).toBeVisible();
  await expect(page.locator('#statusline')).toContainText('Email delivery not verified');
  await expect(page).toHaveURL('https://foundercontrolroom.org/welcome');
  expect(sessionReads).toEqual(['/auth/me', '/auth/member/me']);
  expect(apiCalls).toBe(0);
  expect(unexpectedRequests).toEqual([]);
  await expect(page.getByRole('link', { name: 'Explore public work' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Meet Juss Rayy' })).toHaveCount(0);

  // Snapshot the settled, motion-free state so frame timing cannot change the evidence.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.fcr-entry-landscape')).toHaveCSS('animation-name', 'none');
  expect(await page.locator('#primary').evaluate((el) => getComputedStyle(el).transitionDuration.split(',').every((value) => Number.parseFloat(value) === 0))).toBe(true);
  await page.evaluate(async () => {
    await document.fonts.ready;
    const scene = document.querySelector('.fcr-entry-vista');
    if (!scene) throw new Error('Missing welcome scene for deterministic snapshot');
    const imageUrl = getComputedStyle(scene).backgroundImage.match(/url\\([\"']?(.*?)[\"']?\\)/)?.[1];
    if (imageUrl) { const image = new Image(); image.src = imageUrl; await image.decode(); }
  });
  mkdirSync(outputDir, { recursive: true });
  await page.screenshot({ path: resolve(outputDir, 'desktop-private-welcome-door.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.fcr-entry-vista')).toHaveCSS('background-size', 'cover');
  await expect(page.locator('.fcr-entry-vista')).toHaveCSS('position', 'fixed');
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: resolve(outputDir, 'mobile-private-welcome-door.png'), fullPage: true });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(page.locator('.fcr-entry-landscape')).toHaveCSS('animation-name', 'fcr-landscape-depth');
  await page.getByRole('button', { name: 'Pause scene motion' }).click();
  await expect(page.locator('.fcr-entry-landscape')).toHaveCSS('animation-play-state', 'paused');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.fcr-entry-landscape')).toHaveCSS('animation-name', 'none');
  expect(unexpectedRequests).toEqual([]);
});

test('serves the public work directory from Pages and keeps live/source states distinct', async ({ page }) => {
  const handler = await loadHandler();
  let apiCalls = 0;

  const fcrApi = {
    fetch: async () => {
      apiCalls += 1;
      return new Response('unexpected API route', { status: 500 });
    },
  };

  const response = await handler.fetch(
    new Request('https://foundercontrolroom.org/work.html', {
      headers: { accept: 'text/html' },
    }),
    { ASSETS: publicAssets(), FCR_API: fcrApi },
  );

  expect(response.status).toBe(200);
  expect(apiCalls).toBe(0);
  await page.setContent(await response.text());

  await expect(page).toHaveTitle('Juss Rayy | Work you can use and inspect');
  await expect(page.getByRole('heading', { name: 'Work you can use. Proof you can inspect.' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Juss Rayy ↗' })).toHaveAttribute('href', '/juss-rayy/');
  await expect(page.locator('[data-project="founder-control-room"]')).toContainText('PUBLIC SITE');
  await expect(page.locator('[data-project="sekret-bip"]')).toContainText('PUBLIC SITE');
  await expect(page.locator('[data-project="juss-beautiful-hair"]')).toContainText('STORE PATH UNDER VERIFICATION');
  await expect(page.locator('[data-project="untold-stories"]')).toContainText('STORE PATH UNDER VERIFICATION');
  await expect(page.getByRole('link', { name: 'Open public site' }).first()).toHaveAttribute('href', 'https://www.foundercontrolroom.org/');
  await expect(page.getByRole('link', { name: 'Open public site' }).nth(1)).toHaveAttribute('href', 'https://sekretbip.net/');

  mkdirSync(outputDir, { recursive: true });
  await page.screenshot({ path: resolve(outputDir, 'desktop-work-directory.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: resolve(outputDir, 'mobile-work-directory.png'), fullPage: true });
});

test('renders Claude Cowork as a GitHub-grounded Council lane in the founder stack', async ({ page }) => {
  const appHtml = readFileSync(resolve(repoRoot, 'public/control-room/index.html'), 'utf8');
  const stackRouterSource = readFileSync(resolve(repoRoot, 'public/control-room/stack-router.js'), 'utf8')
    .replace("import { installMissionBoard } from './mission-board.js';", 'const installMissionBoard = () => {};')
    .replace("import { installProjectShellUi } from './project-shell-ui.js';", 'const installProjectShellUi = () => {};')
    .replace("import { installTruthConsole } from './truth-console.js';", 'const installTruthConsole = () => {};');

  await page.setContent(appHtml);
  await expect(page.locator('.launch-dock')).toBeHidden();
  // This isolated structural fixture has no auth server. Simulate only the DOM
  // shell after proving that the signed-out navigation starts hidden; the
  // separate opaque-cookie Playwright test is authoritative for sign-in.
  await page.evaluate(() => {
    const root = document.getElementById('root');
    if (!root) throw new Error('Missing Control Room root');
    root.innerHTML = '<main class="shell" data-synthetic-auth-fixture></main>';
  });
  await page.addScriptTag({ content: stackRouterSource, type: 'module' });
  await expect(page.locator('.launch-dock')).toBeVisible();
  await page.locator('.launch-dock > summary').click();

  const cowork = page.locator('[data-lane="cowork"]');
  await expect(cowork).toBeVisible();
  await expect(cowork.getByRole('heading', { name: /Cowork/ })).toBeVisible();
  await expect(cowork).toContainText('Claude Cowork');
  await expect(cowork).toContainText('Claude GitHub connector required');
  await expect(cowork).toContainText('FCR receipt adapter not wired');
  await expect(cowork).not.toContainText('GitHub + Council receipts');
  await expect(cowork.getByRole('link', { name: /Shared GitHub source/ })).toHaveAttribute('href', '/control-room/github-workspace.html');
  await expect(cowork.getByRole('link', { name: /Founder AI Council/ })).toHaveAttribute('href', '/control-room/?tab=missions');
  await expect(page.getByText('Cowork changes return through GitHub commit / PR evidence; FCR receipt binding remains separate')).toBeVisible();

  mkdirSync(outputDir, { recursive: true });
  await page.screenshot({ path: resolve(outputDir, 'desktop-cowork-council.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 844 });
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({ path: resolve(outputDir, 'mobile-cowork-council.png'), fullPage: true });
});
