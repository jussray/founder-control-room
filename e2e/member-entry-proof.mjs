import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';

const publicDir = resolve(process.cwd(), 'public');
const outputDir = resolve('test-results/fcr-member-entry');
const staticPaths = new Map([
  ['/', 'index.html'],
  ['/assets/app-shell.css', 'assets/app-shell.css'],
  ['/assets/app-shell.js', 'assets/app-shell.js'],
  ['/assets/fcr-atmosphere.css', 'assets/fcr-atmosphere.css'],
  ['/assets/fcr-atmosphere.js', 'assets/fcr-atmosphere.js'],
  ['/assets/fcr-support.css', 'assets/fcr-support.css'],
  ['/assets/fcr-support.js', 'assets/fcr-support.js'],
  ['/assets/member-chatgpt-entry.js', 'assets/member-chatgpt-entry.js'],
  ['/cinematic-direction.css', 'cinematic-direction.css'],
  ['/assets/front-door-auth.js', 'assets/front-door-auth.js'],
  ['/assets/front-door/hero-peak.jpg', 'assets/front-door/hero-peak.jpg'],
  ['/welcome', 'welcome.html'],
  ['/assets/welcome-door.js', 'assets/welcome-door.js'],
  ['/member/', 'member/index.html'],
  ['/member/member.js', 'member/member.js'],
  ['/member/projects.js', 'member/projects.js'],
  ['/member/styles.css', 'member/styles.css'],
]);
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.jpg': 'image/jpeg' };
const founderPaths = [];
let lastMemberEmail = '';
let failLogout = false;
let memberPresent = false;
let fixtureProjects = [];
let failProjectSave = false;
let paidAccess = 'active';
function json(res, status, body, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (/^\/(?:projects|dashboard|agents|missions|l99|promptos)(?:\/|$)/.test(url.pathname)) {
    founderPaths.push(url.pathname);
    return json(res, 403, { error: 'Founder-only' });
  }
  if (url.pathname === '/auth/me') return json(res, 401, { error: 'No founder session' });
  if (url.pathname === '/workspace/me') return json(res, 401, { error: 'No workspace session' });
  // Browser fixture only: backend ownership is exercised by memberProjects.integration.test.ts.
  if (url.pathname === '/auth/member/projects' || url.pathname.startsWith('/auth/member/projects/')) {
    if (!/(?:^|;\s*)member_fixture=1(?:;|$)/.test(req.headers.cookie ?? '')) return json(res, 401, { success: false });
    if (paidAccess !== 'active') return json(res, paidAccess === 'inactive' ? 402 : 503, { success: false, error: { code: paidAccess === 'inactive' ? 'SUBSCRIPTION_REQUIRED' : 'BILLING_UNAVAILABLE' } });
    const id = url.pathname.slice('/auth/member/projects/'.length);
    if (req.method === 'GET') return json(res, 200, { success: true, data: url.pathname === '/auth/member/projects'
      ? { projects: fixtureProjects } : { project: fixtureProjects.find(project => project.id === id) } });
    if (failProjectSave) return json(res, 503, { success: false, error: { message: 'Fixture storage unavailable' } });
    let raw = ''; for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    if (req.method === 'POST') {
      const project = { id: '11111111-1111-4111-8111-111111111111', title: body.title, goal: body.goal, version: 1 };
      fixtureProjects.push(project); return json(res, 201, { success: true, data: { project } });
    }
    const project = fixtureProjects.find(value => value.id === id && value.version === body.version);
    if (!project) return json(res, 409, { success: false, error: { message: 'Project changed' } });
    Object.assign(project, { title: body.title, goal: body.goal, version: project.version + 1 });
    return json(res, 200, { success: true, data: { project } });
  }
  if (url.pathname === '/auth/member/me') {
    const hasCookie = /(?:^|;\s*)member_fixture=1(?:;|$)/.test(req.headers.cookie ?? '');
    return json(res, hasCookie ? 200 : 401, hasCookie
      ? { success: true, data: { member: { userId: '22222222-2222-4222-8222-222222222222', email: 'member@example.com' }, workspace: { projects: [], agents: [], activity: [] } } }
      : { success: false, error: { code: 'UNAUTHENTICATED' } });
  }
  if (url.pathname === '/auth/member/magic-link' && req.method === 'POST') {
    let raw = ''; for await (const chunk of req) raw += chunk;
    lastMemberEmail = JSON.parse(raw).email;
    return json(res, 202, { success: true, data: { message: 'If this address can receive mail...' } });
  }
  if (url.pathname === '/auth/member/logout' && req.method === 'POST') {
    if (failLogout) return json(res, 503, { success: false, error: 'revocation failed' });
    res.writeHead(204, { 'Cache-Control': 'no-store', 'Set-Cookie': 'member_fixture=; Path=/; Max-Age=0' }); res.end(); return;
  }
  const file = staticPaths.get(url.pathname);
  if (!file) { res.writeHead(404); res.end('not found'); return; }
  const data = await readFile(resolve(publicDir, file));
  res.writeHead(200, { 'Content-Type': contentTypes[extname(file)], 'Cache-Control': 'no-store' });
  res.end(data);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
await mkdir(outputDir, { recursive: true });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
  for (const [label, viewport] of [
    ['desktop', { width: 1440, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    fixtureProjects = []; failProjectSave = false; paidAccess = 'inactive';
    const publicPage = await browser.newPage({ viewport });
    await publicPage.goto(origin + '/', { waitUntil: 'domcontentloaded' });
    await publicPage.locator('body[data-fcr-entry="public"]').waitFor();
    await publicPage.getByRole('link', { name: 'Get started' }).click();
    await publicPage.getByRole('dialog').waitFor();
    await publicPage.keyboard.press('Escape');
    if (await publicPage.locator('.hero-art img').evaluate(el => getComputedStyle(el).objectFit) !== 'contain') throw Error('Public scenery must not crop');
    if (!await publicPage.locator('.hero-art img').evaluate(el => {
      const style = getComputedStyle(el);
      return style.objectPosition === '50% 50%' &&
        el.getAnimations().every(animation => animation.effect.getKeyframes().every(frame => !frame.transform || frame.transform === 'none'));
    })) throw Error('Scenery must remain centered and uncropped during motion');
    await publicPage.emulateMedia({ reducedMotion: 'reduce' });
    if (await publicPage.locator('.hero-art img').evaluate(el => getComputedStyle(el).animationName) !== 'none') throw Error('Reduced motion ignored on public entrance');
    await publicPage.locator('[data-app-shell][data-shell-role="public"]').waitFor({ state: 'attached' });
    const publicNav = publicPage.getByRole('navigation', { name: 'Public sections', exact: true });
    await publicNav.getByRole('link', { name: 'Discover', exact: true }).waitFor();
    if (await publicPage.locator('[data-user-nav], [data-app-shell-nav]').count() !== 1) throw Error('Duplicate public navigation: ' + label);
    if (await publicPage.locator('[data-shell="private"], #view-founder, [data-private-messages]').count()) throw Error('Founder-only navigation or panels leaked into the public front door');
    await publicPage.screenshot({ path: outputDir + '/' + label + '-public-shell.png', fullPage: true });
    await publicPage.close();
    const signedOut = await browser.newPage({ viewport });
    await signedOut.goto(origin + '/member/', { waitUntil: 'domcontentloaded' });
    await signedOut.waitForURL('**/welcome');
    await signedOut.getByRole('heading', { name: 'Welcome to Founder Control Room' }).waitFor();
    await signedOut.getByRole('heading', { name: 'Your personal workspace' }).waitFor();
    await signedOut.locator('body[data-fcr-entry="welcome"]').waitFor();
    await signedOut.waitForFunction(() => getComputedStyle(document.querySelector('.fcr-entry-vista')).backgroundImage.includes('hero-peak.jpg'));
    await signedOut.getByRole('button', { name: 'Explore the view', exact: true }).click();
    const vista = signedOut.getByRole('dialog', { name: 'Founder Control Room at sunrise' });
    await vista.waitFor();
    if (!await vista.locator('img').evaluate(async el => {
      await el.decode();
      return el.naturalWidth > 0 && getComputedStyle(el).objectFit === 'contain';
    })) throw Error('Welcome panorama must show the original scene without cropping');
    await vista.getByRole('button', { name: 'Back to sign-in' }).click();
    await vista.waitFor({ state: 'hidden' });
    await signedOut.getByRole('link', { name: 'Explore Founder Control Room' }).waitFor();
    if (await signedOut.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) throw Error('Welcome horizontal overflow: ' + label);
    await signedOut.emulateMedia({ reducedMotion: 'reduce' });
    await signedOut.getByRole('button', { name: /scene motion/i }).waitFor({ state:'hidden' });
    for (const layer of ['.fcr-horizon-reel', '.fcr-entry-landscape']) {
      if (await signedOut.locator(layer).evaluate(el => getComputedStyle(el).animationName) !== 'none') throw Error('Reduced motion ignored on welcome: ' + layer);
    }
    await signedOut.locator('#member-email').fill('member@example.com');
    await signedOut.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await signedOut.getByRole('button', { name: 'Check your inbox' }).waitFor();
    if (lastMemberEmail !== 'member@example.com') throw Error('Incorrect member sign-in email');
    if (await signedOut.locator('.shell').count()) throw Error('Founder shell leaked into welcome');
    await signedOut.screenshot({ path: outputDir + '/' + label + '-welcome.png', fullPage: true });
    await signedOut.close();

    const context = await browser.newContext({ viewport });
    await context.addCookies([{ name: 'member_fixture', value: '1', url: origin }]);
    const member = await context.newPage();
    await member.goto(origin + '/member/', { waitUntil: 'domcontentloaded' });
    await member.getByRole('heading', { name: 'Subscription required' }).waitFor();
    if (!await member.locator('#new-project').isDisabled()) throw Error('Unpaid member can create a project');
    if (await member.locator('#project-start').isVisible()) throw Error('Unpaid member sees active project entry');
    paidAccess = 'unavailable';
    await member.getByRole('button', { name: 'Reload projects' }).click();
    await member.getByRole('heading', { name: 'Subscription verification unavailable' }).waitFor();
    paidAccess = 'active';
    await member.getByRole('button', { name: 'Reload projects' }).click();
    await member.getByRole('heading', { name: 'Your workspace is empty' }).waitFor();
    if (await member.locator('#workspace[hidden]').count()) throw Error('Authenticated member stayed hidden');
    if (await member.locator('.founder-email,.launch-dock').count()) throw Error('Founder controls leaked into member workspace');
    if (await member.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) {
      throw Error('Member workspace horizontal overflow: ' + label);
    }
    await member.screenshot({ path: outputDir + '/' + label + '-empty.png', fullPage: true });
    await member.getByRole('button', { name: 'Start a project' }).click();
    await member.getByLabel('Project name').fill('One useful product');
    await member.getByLabel('What do you want to move forward?').fill('Talk to one customer');
    await member.getByRole('button', { name: 'Create project' }).click();
    await member.getByText('Saved to your workspace.', { exact: true }).waitFor();
    await member.reload({ waitUntil: 'domcontentloaded' });
    await member.waitForFunction(() => document.getElementById('project-goal').value === 'Talk to one customer');
    await member.getByLabel('What do you want to move forward?').fill('Keep this unsaved outcome');
    paidAccess = 'inactive';
    await member.getByRole('button', { name: 'Save project' }).click();
    await member.getByRole('heading', { name: 'Subscription required' }).waitFor();
    if (await member.getByLabel('What do you want to move forward?').inputValue() !== 'Keep this unsaved outcome') throw Error('Entitlement loss erased draft');
    if (!await member.locator('#project-save').isDisabled()) throw Error('Unpaid member save remains enabled');
    paidAccess = 'active';
    await member.getByRole('button', { name: 'Reload projects' }).click();
    await member.waitForFunction(() => !document.getElementById('project-save').disabled);
    if (await member.getByLabel('What do you want to move forward?').inputValue() !== 'Keep this unsaved outcome') throw Error('Billing retry erased draft');
    failProjectSave = true;
    await member.getByRole('button', { name: 'Save project' }).click();
    await member.getByText(/Your changes remain in this form/).waitFor();
    if (await member.getByLabel('What do you want to move forward?').inputValue() !== 'Keep this unsaved outcome') throw Error('Failed save erased the draft');
    failProjectSave = false;
    await member.getByRole('button', { name: 'Save project' }).click();
    await member.getByText('Saved to your workspace.', { exact: true }).waitFor();
    if (await member.locator('#project-list .project-item').count() !== 1) throw Error('Save duplicated the project list');
    await member.screenshot({ path: outputDir + '/' + label + '-project-resumed.png', fullPage: true });
    failLogout = true;
    await member.getByRole('button', { name: 'Log out' }).click();
    await member.getByText(/Logout did not complete/).waitFor();
    if (new URL(member.url()).pathname !== '/member/') throw Error('Failed logout falsely navigated away');
    failLogout = false;
    await member.getByRole('button', { name: 'Log out' }).click();
    await member.waitForURL('**/welcome');
    await context.close();
  }
  if (founderPaths.length) throw Error('Member screen requested private APIs: ' + founderPaths.join(', '));
  console.log('FCR member welcome, private project create/resume/save, failure recovery and logout browser fixture proof passed.');
} finally {
  if (browser) await browser.close();
  await new Promise(resolve => server.close(resolve));
}
