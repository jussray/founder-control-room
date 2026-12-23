import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PUBLIC_ORIGIN = 'https://foundercontrolroom.org';
const PUBLIC_ASSETS = /^(?:\/cinematic-direction\.css|\/favicon\.ico|\/assets\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:css|js|mjs|png|jpg|jpeg|webp|svg|woff2))$/;
export function isPublicVisualRequest(url, method) {
  try {
    const u = new URL(url);
    return u.origin === PUBLIC_ORIGIN && !u.username && !u.password && !u.search && !u.hash
      && ['GET', 'HEAD'].includes(method) && (u.pathname === '/' || PUBLIC_ASSETS.test(u.pathname));
  } catch { return false; }
}
export function classifyPublicVisual(record) {
  if (record.documentBlocked || record.httpStatus !== 200) return 'BLOCKED';
  return record.heroVisible && record.artworkCount === 4 && record.artworkReadyCount === 4
    && record.pageErrorCount === 0 && record.overflow === false && record.privateUiVisible === false
    && record.liveUrlMatched ? 'OBSERVED' : 'REVIEW_REQUIRED';
}

async function run() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const results = [];
  try {
    for (const [name, viewport] of Object.entries({ desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } })) {
      const record = { name, viewport, httpStatus: null, artworkCount: 0, artworkReadyCount: 0, overflow: null,
        pageErrorCount: 0, documentBlocked: false, heroVisible: false, privateUiVisible: null, liveUrlMatched: false };
      const context = await browser.newContext({ viewport, isMobile: name === 'mobile', hasTouch: name === 'mobile',
        reducedMotion: 'reduce', serviceWorkers: 'block', acceptDownloads: false });
      try {
        await context.routeWebSocket('**/*', (socket) => socket.close());
        await context.route('**/*', async (route) => {
          const req = route.request();
          try {
            if (!isPublicVisualRequest(req.url(), req.method())) {
              if (req.isNavigationRequest()) record.documentBlocked = true;
              return await route.abort();
            }
            // Use a cookie-jar-free fetch. Do not forward browser headers or follow redirects.
            const response = await fetch(req.url(), { method: req.method(), redirect: 'manual',
              signal: AbortSignal.timeout(10000) });
            if (response.status >= 300 && response.status < 400) {
              if (req.isNavigationRequest()) record.documentBlocked = true;
              await response.body?.cancel();
              return await route.abort();
            }
            const publicHeaders = Object.fromEntries([...response.headers]
              .filter(([key]) => ['content-type', 'content-security-policy', 'x-content-type-options'].includes(key)));
            const body = req.method() === 'HEAD' ? undefined : Buffer.from(await response.arrayBuffer());
            await route.fulfill({ status: response.status, headers: publicHeaders, body });
          } catch {
            if (req.isNavigationRequest()) record.documentBlocked = true;
            await route.abort().catch(() => {});
          }
        });
        const page = await context.newPage();
        page.on('pageerror', () => { record.pageErrorCount += 1; });
        const response = await page.goto(PUBLIC_ORIGIN + '/', { waitUntil: 'load', timeout: 25000 });
        record.httpStatus = response?.status() ?? null;
        record.liveUrlMatched = page.url() === PUBLIC_ORIGIN + '/';
        record.heroVisible = await page.locator('#home-title').isVisible();
        record.privateUiVisible = await page.locator('[data-view-panel="founder"], [data-account-view="fcr-owner"], [data-private-messages], .owner-cta')
          .evaluateAll(nodes => nodes.some(n => n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden'));
        record.overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
        const artwork = await page.locator('.card-photo').evaluateAll(cards => Promise.all(cards.map(async card => {
          const src = getComputedStyle(card).backgroundImage.match(/^url\(["']?([^"']+?)["']?\)$/)?.[1];
          if (!src) return false;
          const image = new Image();
          image.src = src;
          try { await image.decode(); return image.naturalWidth > 0; } catch { return false; }
        })));
        record.artworkCount = artwork.length;
        record.artworkReadyCount = artwork.filter(Boolean).length;
      } catch { record.documentBlocked = true; }
      finally { results.push({ ...record, status: classifyPublicVisual(record) }); await context.close(); }
    }
  } finally { await browser.close(); }
  const sourceSha = /^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA || '') ? process.env.GITHUB_SHA : null;
  const receipt = { kind: 'fcr-anonymous-public-visual-observation', observedAt: new Date().toISOString(),
    witnessSourceSha: sourceSha, deployedIdentity: 'UNVERIFIED', productionVisualParity: 'UNVERIFIED',
    authenticatedViewTested: false, rawArtifactsCaptured: false, results };
  mkdirSync('test-results/fcr-live-visual-witness', { recursive: true });
  writeFileSync('test-results/fcr-live-visual-witness/receipt.json', JSON.stringify(receipt, null, 2) + '\n');
  console.log(JSON.stringify(receipt));
  if (results.some(result => result.status !== 'OBSERVED')) process.exitCode = 1;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await run();
