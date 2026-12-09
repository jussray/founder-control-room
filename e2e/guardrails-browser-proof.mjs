import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { once } from 'node:events';

// Isolated browser proof: no real credentials, scheduler or provider access.
Object.assign(process.env, {
  NODE_ENV: 'test',
  SUPABASE_ALLOW_LOCAL: 'true',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic-guardrail-service-key',
  SUPABASE_PUBLISHABLE_KEY: 'synthetic-guardrail-publishable-key',
  GITHUB_TOKEN: 'synthetic-guardrail-github-token',
  FOUNDER_API_URL: 'http://localhost:8787',
  FOUNDER_ALLOWED_ORIGINS: 'http://localhost:8787',
  NO_PROXY: '*',
  no_proxy: '*',
});
for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
  delete process.env[name];
}
const { createServer } = await import('../src/http/server.ts');
const server = createServer().listen(0, '127.0.0.1');
let browser;
try {
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ headless: true, args: ['--no-proxy-server'] });
  const page = await browser.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === origin
    ? route.continue() : route.abort());
  const response = await page.goto(origin + '/guardrails');
  assert.equal(response.status(), 200);
  assert.equal(await page.title(), 'Founder Control Room Guardrails');
  assert.equal(await page.locator('html').getAttribute('data-guardrails'), 'active');
  assert.equal(await page.locator('html').getAttribute('data-product-stage'), 'operational-foundation');
  assert.match(response.headers()['cache-control'], /no-store/);
  assert.match(response.headers()['content-security-policy'], /frame-ancestors 'none'/);
  for (const [id, expected] of [
    ['sensitive-status', 'sensitiveFieldsIncluded=false'],
    ['merge-authority-status', 'standingMergeAuthority=true'],
    ['merge-approval-status', 'mergeApprovalAlwaysRequired=true'],
    ['approval-status', 'approvalCarryForward=false'],
  ]) {
    assert.equal((await page.getByTestId(id).innerText()).trim(), expected);
  }
  const jsonResponse = await page.request.get(origin + '/guardrails.json');
  assert.equal(jsonResponse.status(), 200);
  assert.match(jsonResponse.headers()['cache-control'], /no-store/);
  const snapshot = await jsonResponse.json();
  assert.deepEqual(Object.keys(snapshot).sort(), [
    'approvalCarryForward', 'guardrails', 'mergeApprovalAlwaysRequired',
    'sensitiveFieldsIncluded', 'standingMergeAuthority', 'version', 'vision',
  ].sort());
  assert.equal(snapshot.sensitiveFieldsIncluded, false);
  assert.equal(snapshot.approvalCarryForward, false);
  assert.equal(snapshot.standingMergeAuthority, true);
  assert.equal(snapshot.mergeApprovalAlwaysRequired, true);
  const ids = snapshot.guardrails.map(item => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ['FCR-AUTH-001', 'FCR-APPROVAL-001', 'FCR-SECRET-001', 'FCR-DATA-001']) {
    assert.ok(ids.includes(id), 'missing guardrail: ' + id);
  }
  for (const item of snapshot.guardrails) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'status', 'summary']);
    assert.ok(['active', 'partial', 'planned'].includes(item.status));
    assert.equal(await page.locator('[data-guardrail-id="' + item.id + '"]').count(), 1);
  }
  const forbidden = /SUPABASE_SERVICE_ROLE_KEY|GITHUB_TOKEN|Bearer\s+[A-Za-z0-9._-]+|synthetic-guardrail-|journal_text|voice_transcript|private_companion|service_role_key|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
  assert.equal(forbidden.test(await page.content()), false, 'HTML includes forbidden material');
  assert.equal(forbidden.test(JSON.stringify(snapshot)), false, 'JSON includes forbidden material');
  const health = await page.request.get(origin + '/health');
  assert.equal(health.status(), 200);
  assert.deepEqual(await health.json(), { ok: true });
  const project = await page.request.get(origin + '/projects/sekret-bip');
  assert.ok([401, 403].includes(project.status()), 'anonymous project access must fail closed');
  console.log(JSON.stringify({
    contract: 'fcr/guardrails-browser-proof@v1',
    scope: 'local full Express server, synthetic unauthenticated browser',
    publicHtml: true, publicJson: true, secretMinimization: true,
    anonymousProjectDenied: true, liveDeploymentVerified: false, status: 'PASS',
  }));
} finally {
  try { if (browser) await browser.close(); }
  finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}
