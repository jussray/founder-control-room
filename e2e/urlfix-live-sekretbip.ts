import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { checkLiveRequest, markerSha, classifyLiveObservation } from '../scripts/urlfix-live-guard.mjs';

const proofDir = resolve(process.env.URLFIX_LIVE_PROOF_DIR || 'test-results/urlfix-live-sekretbip');
const expected = markerSha(process.env.EXPECTED_SEKRET_SOURCE_SHA);
const target = 'https://sekretbip.net/?bipDevAudience=teen';
const receiptPath = join(proofDir, 'receipt.json');
mkdirSync(proofDir, { recursive: true });
let blocked = false;
let passed = false;
let pages: string | null = null;
let worker: string | null = null;
let code = 'NOT_RUN';

async function marker(url: string, key: string): Promise<string | null> {
  if (!await checkLiveRequest(url, 'GET')) { blocked = true; return null; }
  const response = await fetch(url, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (response.status >= 300 && response.status < 400) { blocked = true; return null; }
  if (!response.ok) return null;
  const body = await response.json();
  return markerSha(body?.[key]);
}

try {
  if (expected) {
    pages = await marker('https://sekretbip.net/.well-known/sekret-release.json', 'commitSha');
    worker = await marker('https://api.sekretbip.net/health', 'releaseSha');
  }
  if (expected && pages === expected && worker === expected && !blocked) {
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await context.routeWebSocket('**/*', socket => { blocked = true; socket.close(); });
      await context.route('**/*', async route => {
        try {
          if (!await checkLiveRequest(route.request().url(), route.request().method())) {
            blocked = true; await route.abort(); return;
          }
          // Never follow a redirect inside the fetch; deny all redirects for this narrow witness.
          const response = await route.fetch({ maxRedirects: 0, timeout: 15000 });
          if (response.status() >= 300 && response.status() < 400) {
            blocked = true; await route.abort(); return;
          }
          await route.fulfill({ response });
        } catch { blocked = true; await route.abort().catch(() => undefined); }
      });
      const page = await context.newPage();
      const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 45000 });
      const hero = page.getByTestId('web-welcome-hero-teen');
      const enter = page.getByTestId('web-welcome-enter');
      await hero.waitFor({ state: 'visible', timeout: 30000 });
      await enter.waitFor({ state: 'visible', timeout: 30000 });
      const canon = await page.getByText('YOUR PEOPLE. YOUR PEACE.', { exact: true }).isVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      if (!blocked && response?.ok() && canon && !overflow) {
        await enter.click();
        await page.waitForURL(url => url.origin === 'https://sekretbip.net' && url.pathname === '/welcome', { timeout: 30000 });
        await page.getByText('How old are you?', { exact: true }).waitFor({ state: 'visible', timeout: 30000 });
        passed = !blocked;
      }
      code = passed ? 'ANONYMOUS_PATH_OBSERVED' : 'ANONYMOUS_PATH_NOT_CONFIRMED';
    } finally { await browser.close(); }
    // Observe runtime identity again; a change during the witness invalidates it.
    pages = await marker('https://sekretbip.net/.well-known/sekret-release.json', 'commitSha');
    worker = await marker('https://api.sekretbip.net/health', 'releaseSha');
  }
} catch { code = 'OBSERVATION_INCOMPLETE'; passed = false; }
const state = classifyLiveObservation({ expected, pages, worker, blocked, passed });
const receipt = { schema: 'juss/urlfix-redacted-observation@v1', expected, pages, worker,
  state, code, rawArtifactsCaptured: false, releaseProof: false, sourceMutationAllowed: false, mergeAuthorityGranted: false };
writeFileSync(receiptPath, JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(receipt));
if (state !== 'NOT_REPRODUCED') process.exitCode = state === 'OBSERVED' ? 2 : 3;
