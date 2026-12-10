import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';
import { chromium } from 'playwright';

const publicDir = resolve(process.cwd(), 'public');
const outputDir = resolve('test-results/fcr-member-entry');
const staticPaths = new Map([
  ['/', 'index.html'],
  ['/fcr-public-tabs.js', 'fcr-public-tabs.js'],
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
    if (req.method === 'POST' && id.endsWith('/builder-context')) {
      const project = fixtureProjects.find(value => value.id === id.split('/')[0]);
      if (!project) return json(res, 404, { success: false, error: { message: 'Project not found.' } });
      if (Object.keys(body).length !== 1 || project.version !== body.version) {
        return json(res, 409, { success: false, error: { message: 'Reload the project before using it in the builder.' } });
      }
      return json(res, 200, { success: true, data: { context: {
        kind: 'member-project-draft', projectId: project.id, title: project.title, goal: project.goal,
        version: project.version, mode: 'plan-only', executionAuthorized: false,
      } } });
    }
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
    await publicPage.getByRole('tab', { name: 'Founder View' }).click();
    await publicPage.locator('#view-founder:not([hidden])').waitFor();
    const publicProjects = publicPage.locator('#view-founder #projects');
    await publicProjects.getByText(/Private projects are not listed/).waitFor();
    if (await publicProjects.locator('.row').count()) throw Error('Public founder preview leaks named projects');
    await publicPage.screenshot({ path: outputDir + '/' + label + '-public-founder-preview.png', fullPage: true });
    await publicPage.close();
    const signedOut = await browser.newPage({ viewport });
    await signedOut.goto(origin + '/member/', { waitUntil: 'domcontentloaded' });
    await signedOut.waitForURL('**/welcome');
    await signedOut.getByRole('heading', { name: 'Welcome to Founder Control Room' }).waitFor();
    await signedOut.getByRole('heading', { name: 'Your personal workspace' }).waitFor();
    await signedOut.locator('body[data-fcr-entry="welcome"]').waitFor();
    await signedOut.waitForFunction(() => getComputedStyle(document.body).backgroundImage.includes('hero-peak.jpg'));
    if (!await signedOut.evaluate(() => {
      const style = getComputedStyle(document.body);
      return style.backgroundSize.split(',').map(v => v.trim()).includes('contain') &&
        style.backgroundRepeat.split(',').map(v => v.trim()).includes('no-repeat') &&
        !style.backgroundSize.split(',').map(v => v.trim()).includes('cover');
    })) throw Error('Welcome scenery must fit without crop or tiling');
    await signedOut.getByRole('link', { name: 'Explore Founder Control Room' }).waitFor();
    if (await signedOut.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)) throw Error('Welcome horizontal overflow: ' + label);
    await signedOut.emulateMedia({ reducedMotion: 'reduce' });
    if (await signedOut.locator('.ambient').evaluate(el => getComputedStyle(el).animationName) !== 'none') throw Error('Reduced motion ignored on welcome');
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
    const planButton = member.getByRole('button', { name: 'Open planning context' });
    const plan = member.getByRole('region', { name: 'Planning context' });
    await planButton.click();
    await plan.getByText('Talk to one customer', { exact: true }).waitFor();
    fixtureProjects[0].version += 1;
    await planButton.click();
    await member.getByText('Reload the project before using it in the builder.', { exact: true }).waitFor();
    if (await plan.isVisible()) throw Error('Stale project context stayed visible');
    await member.reload({ waitUntil: 'domcontentloaded' });
    await planButton.waitFor();
    await planButton.click();
    await plan.getByText('Talk to one customer', { exact: true }).waitFor();
    await member.getByLabel('What do you want to move forward?').fill('Keep this unsaved outcome');
    if (await plan.isVisible() || !await planButton.isDisabled()) throw Error('Unsaved edits kept planning context active');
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
