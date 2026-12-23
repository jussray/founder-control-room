import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC_ROOT = join(REPO_ROOT, 'public');
const RESULTS_ROOT = join(REPO_ROOT, 'test-results');

const LANDING_CSP = readFileSync(join(PUBLIC_ROOT, '_headers'), 'utf8').match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1]?.trim();
if (!LANDING_CSP || !LANDING_CSP.includes("script-src 'self'")) throw new Error('Landing CSP fixture missing');

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const relative = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '');
  const filePath = normalize(join(PUBLIC_ROOT, relative));

  if (!filePath.startsWith(PUBLIC_ROOT)) {
    res.writeHead(403).end('forbidden');
    return;
  }

  try {
    const body = readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': mime[extname(filePath)] ?? 'application/octet-stream', ...(url.pathname === '/' || url.pathname === '/index.html' ? { 'Content-Security-Policy': LANDING_CSP } : {}) });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const address = server.address();
if (!address || typeof address === 'string') throw new Error('Static proof server did not bind');
const BASE_URL = `http://127.0.0.1:${address.port}`;
mkdirSync(RESULTS_ROOT, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });

async function assertNoHorizontalOverflow(page, label) {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (overflow.scrollWidth > overflow.clientWidth + 1) {
    throw new Error(`${label}: horizontal overflow detected ${JSON.stringify(overflow)}`);
  }
}

// Internal evidence, identifiers, credentials and personal identity must never be served to the public page.
// Public profile links may identify the public Juss Rayy brand; private identity and internal evidence remain forbidden.
const PUBLIC_FORBIDDEN = [
  '228', 'cd0e0fe', '20819094', '#769', '#894', '#895', 'deploy token', 'Cloudflare',
  'Deploy:', 'Access gate', 'Johnstown', 'Taylor M', 'Alex R', 'Jordan K', '1.2K', '+42%',
  'Good evening', 'Good morning', 'Raylene',
];

async function provePublicFrontDoor(label, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  // Screens are local fixtures, never a production or signed-in observation.
  await context.route('**/*', (route) => new URL(route.request().url()).origin === BASE_URL
    ? route.continue() : route.abort());
  await context.routeWebSocket('**/*', (socket) => socket.close());
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  // Check the bytes the public server actually serves, not only the rendered DOM.
  const served = await (await fetch(`${BASE_URL}/`)).text();
  const leaks = PUBLIC_FORBIDDEN.filter((term) => served.includes(term));
  if (leaks.length > 0) {
    throw new Error(`${label}: internal or personal strings served to the public page: ${leaks.join(', ')}`);
  }

  await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
  for (const asset of ['app-shell.js', 'front-door-auth.js', 'member-chatgpt-entry.js']) {
    const path = `/assets/${asset}`;
    const response = await page.request.get(BASE_URL + path);
    if (await page.locator(`script[src="${path}"]`).count() !== 1 || !response.ok()
        || !response.headers()['content-type']?.includes('javascript')) {
      throw new Error(`${label}: external front-door script missing or not served as JavaScript: ${path}`);
    }
  }
  if (await page.locator('script:not([src])').count()) throw new Error(label + ': CSP-forbidden inline script present');
  const csp = (await page.request.get(BASE_URL + '/')).headers()['content-security-policy'];
  if (!csp || !csp.includes("script-src 'self'")) throw new Error(label + ': landing test must enforce deployed CSP');

  const visualSignature = await page.locator('body').getAttribute('data-fcr-visual');
  if (visualSignature !== 'approved-mockup-v3') {
    throw new Error(`${label}: public FCR visual signature drifted: ${visualSignature}`);
  }

  const headline = await page.locator('#home-title').innerText();
  if (!headline.includes('Back Founders') || !headline.includes('Build a Brighter')) {
    throw new Error(`${label}: approved public headline drifted: ${headline}`);
  }

  if (await page.getByRole('main').count() !== 1 || await page.locator('#top').count() !== 1) {
    throw new Error(label + ': public front door requires one main landmark and a real home target');
  }

  const userPanel = page.locator('[data-view-panel="user"]');
  const publicNav = page.getByRole('navigation', { name: 'Public sections', exact: true });
  await page.waitForFunction(() => Boolean(document.querySelector('[data-shell-role]')));
  if (await page.locator('[data-user-nav], [data-app-shell-nav]').count() !== 1) {
    throw new Error(`${label}: duplicate primary navigation`);
  }
  const authDialog = page.getByRole('dialog');
  const privatePreview = page.locator('[data-view-panel="founder"], [data-account-view="fcr-owner"], [data-private-messages], .owner-cta');
  if (await publicNav.count() !== 1 || !(await userPanel.isVisible()) || await privatePreview.count()) {
    throw new Error(`${label}: public front door must show Discover without embedding founder controls`);
  }
  if (await authDialog.count() || await page.getByRole('tab').count()) {
    throw new Error(`${label}: anonymous front door must not expose auth tabs before opening sign-in`);
  }

  const userCopy = await userPanel.innerText();
  if (!/No account is required to explore the public FCR world/i.test(userCopy)) {
    throw new Error(`${label}: user view must make the no-account boundary explicit`);
  }
  const discover = page.locator('#discover');
  const explore = discover.getByRole('link', { name: /^Explore Founders/ });
  const signup = discover.getByRole('link', { name: /^Get started/ });
  if (await explore.count() !== 1 || !(await explore.isVisible()) || await explore.getAttribute('href') !== '/work.html') {
    throw new Error(`${label}: public Explore action must route to the real public work directory`);
  }
  if (await signup.count() !== 1 || !(await signup.isVisible()) || await signup.getAttribute('href') !== '/welcome' || await signup.getAttribute('data-auth-open') !== 'signup') {
    throw new Error(`${label}: public Get started action must preserve the separate authentication entry`);
  }
  // Visual cards must preserve real keyboard-accessible public destinations.
  for (const [kind, expectedHref] of [
    ['story', '/juss-rayy/'],
    ['missions', '/work.html'],
    ['learn', '/welcome'],
  ]) {
    const cardLink = page.locator(`a[data-public-card-link="${kind}"]`);
    if (await cardLink.count() !== 1 || !(await cardLink.isVisible()) || await cardLink.getAttribute('href') !== expectedHref) {
      throw new Error(`${label}: public ${kind} card lost its real route to ${expectedHref}`);
    }
  }
  if (await page.locator('a[data-public-card-link="learn"]').getAttribute('data-auth-open') !== 'signin') {
    throw new Error(label + ': Learn card must require the explicit sign-in entry');
  }
  if (await page.locator('#community a').count() !== 0) {
    throw new Error(`${label}: community preview must not advertise a not-yet-live destination`);
  }

  await assertNoHorizontalOverflow(page, `${label} user view`);
  await page.screenshot({ path: join(RESULTS_ROOT, `public-fcr-user-${label}.png`), fullPage: true });

  await signup.focus();
  if (await page.evaluate(() => document.activeElement?.textContent?.trim().startsWith('Get started')) !== true) {
    throw new Error(`${label}: Get started is not keyboard reachable`);
  }
  await page.keyboard.press('Enter');
  await authDialog.waitFor({ state: 'visible' });
  const createAccount = authDialog.getByRole('tab', { name: 'Create account' });
  const signIn = authDialog.getByRole('tab', { name: 'Welcome back' });
  if (await createAccount.getAttribute('aria-selected') !== 'true'
      || !(await authDialog.getByRole('tabpanel', { name: 'Create account' }).isVisible())) {
    throw new Error(`${label}: Get started must open the signup form, not private controls`);
  }
  await signIn.click();
  if (await signIn.getAttribute('aria-selected') !== 'true'
      || !(await authDialog.getByRole('tabpanel', { name: 'Welcome back' }).getByLabel('Email').isVisible())) {
    throw new Error(`${label}: sign-in must open the email form without authenticating the browser`);
  }
  await assertNoHorizontalOverflow(page, `${label} sign-in view`);
  await page.screenshot({ path: join(RESULTS_ROOT, `public-fcr-signin-${label}.png`), fullPage: true });
  await page.keyboard.press('Escape');
  await authDialog.waitFor({ state: 'hidden' });
  const learnCard = page.locator('a[data-public-card-link="learn"]');
  await learnCard.click();
  await authDialog.waitFor({ state: 'visible' });
  if (await signIn.getAttribute('aria-selected') !== 'true' || await privatePreview.count()) {
    throw new Error(`${label}: Learn must open sign-in and never reveal founder controls`);
  }
  await page.keyboard.press('Escape');
  await authDialog.waitFor({ state: 'hidden' });

  const footerCopy = await page.locator('footer').innerText();
  if (!footerCopy.includes('Same truth. Higher outcomes.')) {
    throw new Error(`${label}: canonical FCR visual thesis missing from footer`);
  }


  // Old founder hashes must leave the single public front door in place.
  // The dedicated API/auth lifecycle proof verifies the separate server-side boundary.
  for (const section of ['founder', 'dashboard', 'projects', 'proof', 'automations', 'community-f']) {
    await page.goto(BASE_URL + '/#' + section, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await userPanel.waitFor({ state: 'visible' });
    if (await privatePreview.count() || await authDialog.count()) {
      throw new Error(label + ': private controls or unsolicited sign-in exposed by legacy hash: #' + section);
    }
  }
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('a.logo').click();
  await userPanel.waitFor({ state: 'visible', timeout: 5000 });
  const homeState = await page.evaluate(() => ({ hash: window.location.hash, scrollY: window.scrollY }));
  if (homeState.hash !== '#top' || homeState.scrollY > 3 || !(await userPanel.isVisible())) {
    throw new Error(label + ': home link must scroll to an existing top target and show public User View');
  }

  await page.goto(BASE_URL + '/#discover', { waitUntil: 'networkidle' });
  if (!(await userPanel.isVisible()) || await privatePreview.count()) {
    throw new Error(label + ': Discover must preserve the public view');
  }

  if (pageErrors.length > 0) throw new Error(`${label}: public browser errors: ${pageErrors.join(' | ')}`);

  await context.close();
}

async function proveViewport(label, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  // Screens are local fixtures, never a production or signed-in observation.
  await context.route('**/*', (route) => new URL(route.request().url()).origin === BASE_URL
    ? route.continue() : route.abort());
  await context.routeWebSocket('**/*', (socket) => socket.close());
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(`${BASE_URL}/control-room/founder-shell.html`, { waitUntil: 'networkidle' });
  await page.locator('[data-fcr-experience]').waitFor({ state: 'visible' });

  const signatureRootCount = await page.locator('[data-fcr-signature="cinematic-proof-v1"]').count();
  if (signatureRootCount !== 1) {
    throw new Error(`${label}: FCR cinematic-proof visual signature missing or duplicated`);
  }

  const signatureCopy = await page.locator('[data-signature-strip]').innerText();
  if (!signatureCopy.includes('Same mission. Bigger impact.') || !signatureCopy.includes('A brighter tomorrow.')) {
    throw new Error(`${label}: FCR signature phrases drifted: ${signatureCopy}`);
  }

  const viewCount = await page.locator('[data-account-view]').count();
  if (viewCount !== 3) throw new Error(`${label}: expected exactly 3 experience views, got ${viewCount}`);

  const memberCount = await page.locator('[data-account-class="member"]').count();
  const ownerCount = await page.locator('[data-account-class="owner"]').count();
  if (memberCount !== 2 || ownerCount !== 1) {
    throw new Error(`${label}: account classes drifted; member=${memberCount}, owner=${ownerCount}`);
  }

  for (const view of ['user', 'founder', 'fcr-owner']) {
    const count = await page.locator(`[data-account-view="${view}"]`).count();
    if (count !== 1) throw new Error(`${label}: missing unique ${view} view`);
  }

  const crownCount = await page.locator('.view-brand.crown').count();
  if (crownCount !== 1) {
    throw new Error(`${label}: crown must remain owner-only visual authority; found ${crownCount}`);
  }

  const bipCard = page.locator('[data-account-view="user"] .platform-strip').getByText('Se’kret Bip').locator('..');
  if (!(await bipCard.innerText()).includes('Platform')) {
    throw new Error(`${label}: Se’kret Bip must be classified as a Platform in the user view`);
  }

  const founderCopy = await page.locator('[data-account-view="founder"]').innerText();
  if (!founderCopy.includes('never inherits the FCR owner’s portfolio authority')) {
    throw new Error(`${label}: regular founder view must deny owner-authority inheritance`);
  }

  const ownerCard = page.locator('[data-account-view="fcr-owner"]');
  const ownerCopy = await ownerCard.innerText();
  if (!ownerCopy.includes('Founder-gated') && !ownerCopy.includes('founder-gated')) {
    throw new Error(`${label}: owner view must retain founder-gated authority copy`);
  }
  const ownerHref = await ownerCard.locator('.owner-cta').getAttribute('href');
  if (ownerHref !== '/control-room/') {
    throw new Error(`${label}: owner CTA must route to the authenticated Control Room; got ${ownerHref}`);
  }

  const truthNote = await page.locator('.truth-note').innerText();
  if (!truthNote.includes('Member email sign-in and a blank personal workspace exist as a source candidate, not a verified production login')
    || !truthNote.includes('member accounts do not inherit FCR owner authority')
    || !truthNote.includes('General founder multi-tenancy remains unimplemented')) {
    throw new Error(`${label}: visual shell must distinguish member source code, founder authority, and unverified production login`);
  }

  await assertNoHorizontalOverflow(page, label);

  await page.locator('.brand').focus();
  const focusOutline = await page.locator('.brand').evaluate((node) => getComputedStyle(node).outlineStyle);
  if (focusOutline === 'none') throw new Error(`${label}: keyboard focus outline missing on primary navigation`);

  if (pageErrors.length > 0) throw new Error(`${label}: browser errors: ${pageErrors.join(' | ')}`);

  await page.screenshot({
    path: join(RESULTS_ROOT, `founder-experience-shell-${label}.png`),
    fullPage: true,
  });

  await context.close();
}

try {
  await provePublicFrontDoor('desktop-1440', { width: 1440, height: 1100 });
  await provePublicFrontDoor('mobile-390', { width: 390, height: 844 });
  await proveViewport('desktop-1440', { width: 1440, height: 1100 });
  await proveViewport('mobile-390', { width: 390, height: 844 });
  console.log('PASS: public FCR approved-mockup-v3 Discover and explicit sign-in, no internal evidence served publicly, honest sign-in boundary, FCR cinematic signature, user/founder/owner authority classes, owner-only crown authority, Bip platform identity, responsive layout, and keyboard focus are preserved.');
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
}
