import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright';

const baseUrl = (process.env.BASE_URL || 'http://127.0.0.1:8787').replace(/\/$/, '');
const storageState = process.env.FCR_PLAYWRIGHT_STORAGE_STATE;
if (!storageState || !existsSync(storageState)) {
  throw new Error('Set FCR_PLAYWRIGHT_STORAGE_STATE to a valid signed-in founder Playwright storage-state file.');
}
const outputDir = resolve('test-results/launch-desk');
mkdirSync(outputDir, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
try {
  const context = await browser.newContext({ storageState });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(baseUrl + '/control-room/launch-desk.html', { waitUntil: 'domcontentloaded' });
  if (!page.url().includes('/control-room/launch-desk.html')) {
    throw new Error('Founder session did not reach the private Launch Desk page.');
  }

  await page.locator('textarea[name="brief"]').fill('Launch a simple campaign for a new workflow product. Keep claims grounded in the supplied details.');
  await page.locator('textarea[name="audience"]').fill('Small business owners who need clear handoffs and less admin.');
  await page.locator('textarea[name="product"]').fill('A workflow product. No verified metrics, customer quotes or pricing claims are supplied.');
  await page.locator('input[name="brand"]').fill('Juss & Co');
  await page.locator('input[name="tone"]').fill('Direct, human, practical, specific and confident without hype.');
  await page.locator('input[name="channels"][value="LinkedIn"]').check();
  await page.locator('input[name="channels"][value="Instagram"]').check();
  await page.locator('textarea[name="constraints"]').fill('Draft only. No publication, scheduling, paid spend or unverified claims.');
  await page.locator('textarea[name="assets"]').fill('No approved campaign artwork supplied. Generate a concept visual only.');
  await page.locator('input[name="generateImage"]').check();
  await page.locator('#generate').click();

  await page.locator('#result').waitFor({ state: 'visible', timeout: 150_000 });
  await page.locator('#variants .variant').nth(2).waitFor({ state: 'visible' });
  assert.equal(await page.locator('#variants .variant').count(), 3);
  assert.ok((await page.locator('#launch-checklist .task').count()) > 0);
  assert.ok((await page.locator('#risks .task').count()) > 0);
  assert.ok((await page.locator('#owners .task').count()) > 0);

  const trace = await page.locator('#trace-text').textContent();
  assert.match(trace || '', /validate_campaign_brief/);
  assert.match(trace || '', /check_launch_readiness/);
  assert.ok((trace || '').length > 20, 'Responses API text deltas should be visible in the generation trace');

  const image = page.locator('#campaign-image');
  await image.waitFor({ state: 'visible', timeout: 90_000 });
  const imageSrc = await image.getAttribute('src');
  assert.ok(imageSrc?.startsWith('data:image/png;base64,'), 'Generated campaign visual should be returned to the browser');
  assert.deepEqual(errors, []);

  await page.screenshot({ path: resolve(outputDir, 'launch-desk-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.ok(await page.locator('h1').isVisible());
  assert.ok(await page.locator('form').isVisible());
  await page.screenshot({ path: resolve(outputDir, 'launch-desk-mobile.png'), fullPage: true });
  await context.close();
  process.stdout.write('LAUNCH DESK PLAYWRIGHT: PASS\n');
} finally {
  await browser.close();
}
