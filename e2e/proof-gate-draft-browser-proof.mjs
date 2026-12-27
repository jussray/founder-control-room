// Actual app and five-screen shell DOM behavior; synthetic local fixture only.
// All browser requests are intercepted. No provider, authorization, or live
// release claim is made by this proof.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const appSource = await readFile(new URL('../public/control-room/app.js', import.meta.url), 'utf8');
const shellSource = await readFile(new URL('../public/control-room/five-screen-shell.js', import.meta.url), 'utf8');
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--no-proxy-server'] });
const context = await browser.newContext({ serviceWorkers: 'block' });
const page = await context.newPage();
const origin = 'http://fcr-fixture.test';
const errors = [];
page.on('pageerror', error => errors.push(error.message));

const missions = [
  { id: 'mission-a', status: 'in_review', title: 'Mission A', branch_ref: 'mission/a',
    project: { slug: 'demo' }, risk_level: 'low', policy_snapshot: { expectedHeadSha: 'a'.repeat(40) } },
  { id: 'mission-b', status: 'in_review', title: 'Mission B', branch_ref: 'mission/b',
    project: { slug: 'demo' }, risk_level: 'low', policy_snapshot: { expectedHeadSha: 'b'.repeat(40) } },
];
const selected = {
  gateId: 'merge', filesChanged: 'src/index.ts', checksRun: 'unit_test',
  behaviorChanged: 'modified behavior', securityImpact: 'no impact',
  deploymentImpact: 'no deploy', rollbackPath: 'git revert evidence',
};
const defaults = {
  gateId: 'create_branch', filesChanged: '', checksRun: '', behaviorChanged: '',
  securityImpact: 'none', deploymentImpact: 'none', rollbackPath: '',
};
const form = page.locator('#proof-gate-form');
let failSubmit = false;
let heldMissionRead = null;
let heldProofSubmit = null;
const posts = [];

await page.route('**/*', async route => {
  const request = route.request();
  const url = new URL(request.url());
  if (url.origin !== origin) return route.abort();
  const path = url.pathname;
  if (path === '/') {
    return route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><html><body><div id="root"></div><script src="/app.js"></script><script type="module" src="/five-screen-shell.js"></script></body></html>',
    });
  }
  if (path === '/app.js') return route.fulfill({ contentType: 'text/javascript', body: appSource });
  if (path === '/five-screen-shell.js') return route.fulfill({ contentType: 'text/javascript', body: shellSource });
  let value = {};
  let status = 200;
  if (request.method() === 'POST' && path.endsWith('/run-proof-gate')) {
    posts.push({ path, body: request.postDataJSON() });
    if (heldProofSubmit) await heldProofSubmit;
    if (failSubmit) { status = 409; value = { error: 'fixture blocked' }; }
    else value = { ok: true, gateStatus: 'converged' };
  } else if (request.method() !== 'GET') {
    status = 405;
    value = { error: 'fixture mutation not allowed' };
  } else if (path === '/dashboard/tasks') {
    value = { tasks: missions };
  } else if (path.endsWith('/costs')) {
    value = { costs: [], totalUsd: 0 };
  } else if (path === '/missions/mission-b/council' && heldMissionRead) {
    await heldMissionRead;
  }
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(value) });
});

async function login(email = 'founder@example.test') {
  await page.goto(origin + '/?screen=control&view=work');
  // Only the existing non-secret compatibility identity marker is simulated.
  await page.evaluate(email => sessionStorage.setItem('fcr_session', JSON.stringify({
    email, transport: 'opaque-http-only-cookie',
  })), email);
  await page.reload();
  await page.locator('.founder-email').waitFor();
  await page.locator('.card[data-id="mission-a"]').waitFor();
}
async function choose(id) {
  await page.locator('.card[data-id="' + id + '"]').click();
  await page.locator('#mission-detail[data-mission-id="' + id + '"] #proof-gate-form').waitFor();
}
async function fill(values = selected) {
  for (const [name, value] of Object.entries(values)) {
    const field = form.locator('[name="' + name + '"]');
    if (name === 'gateId') await field.selectOption(value);
    else await field.fill(value);
  }
}
async function snapshot() {
  return form.evaluate(element => Object.fromEntries(new FormData(element).entries()));
}
async function waitReplacement(previousForm, missionId) {
  try {
    await page.waitForFunction(({ previousForm, missionId }) => {
      const detail = document.querySelector('#mission-detail');
      const current = detail?.querySelector('#proof-gate-form');
      return detail?.dataset.missionId === missionId && current && current !== previousForm;
    }, { previousForm, missionId });
  } finally {
    await previousForm.dispose();
  }
}
async function refresh() {
  const previousForm = await form.elementHandle();
  const missionId = await page.locator('#mission-detail').getAttribute('data-mission-id');
  await page.locator('#refresh-missions').click();
  await waitReplacement(previousForm, missionId);
}

try {
  await login();
  await choose('mission-a');
  await fill();
  await refresh();
  assert.deepEqual(await snapshot(), selected, 'same mission refresh preserves all seven proof inputs');

  let releaseMissionRead;
  heldMissionRead = new Promise(resolve => { releaseMissionRead = resolve; });
  const missionRead = page.waitForRequest(req => new URL(req.url()).pathname === '/missions/mission-b/council');
  await page.locator('.card[data-id="mission-b"]').click();
  await missionRead;
  assert.equal(await page.locator('#mission-detail').getAttribute('data-mission-id'), 'mission-a');
  await form.locator('button[type=submit]').click();
  await page.locator('.error').filter({ hasText: 'Proof gate view changed' }).waitFor();
  assert.equal(posts.length, 0, 'prior visible form cannot submit for the old mission during new detail read');
  releaseMissionRead();
  heldMissionRead = null;
  await page.locator('#mission-detail[data-mission-id="mission-b"] #proof-gate-form').waitFor();
  assert.deepEqual(await snapshot(), defaults, 'another mission cannot receive the draft');
  await choose('mission-a');
  assert.deepEqual(await snapshot(), defaults, 'previous mission draft does not survive switching away');

  await fill();
  failSubmit = true;
  await form.locator('button[type=submit]').click();
  await page.locator('.error').filter({ hasText: 'fixture blocked' }).waitFor();
  assert.deepEqual(await snapshot(), selected, 'rejected proof submit preserves owner evidence');
  failSubmit = false;
  await form.locator('button[type=submit]').click();
  await page.locator('.notice').filter({ hasText: 'Proof gate evaluated.' }).waitFor();
  assert.deepEqual(await snapshot(), defaults, 'converged proof submit clears the submitted draft');
  assert.equal(posts.length, 2);
  assert.equal(posts[0].path, '/approvals/mission-a/run-proof-gate');
  assert.equal(posts[1].body.gateId, 'merge');
  assert.deepEqual(posts[1].body.evidence.filesChanged, ['src/index.ts']);
  assert.deepEqual(posts[1].body.evidence.checksRun, ['unit_test']);

  // An accepted request must not clear newer edits typed while it was pending.
  await fill();
  let releaseProofSubmit;
  heldProofSubmit = new Promise(resolve => { releaseProofSubmit = resolve; });
  const proofRequest = page.waitForRequest(req => req.method() === 'POST' &&
    new URL(req.url()).pathname.endsWith('/run-proof-gate'));
  await form.locator('button[type=submit]').click();
  await proofRequest;
  await form.locator('[name="rollbackPath"]').fill('newer rollback draft');
  const previousForm = await form.elementHandle();
  releaseProofSubmit();
  heldProofSubmit = null;
  await waitReplacement(previousForm, 'mission-a');
  assert.equal((await snapshot()).rollbackPath, 'newer rollback draft');
  assert.equal(posts.length, 3);

  await fill();
  missions[0].branch_ref = 'mission/replaced';
  await refresh();
  assert.deepEqual(await snapshot(), defaults, 'branch change clears stale proof draft');
  await fill();
  missions[0].policy_snapshot.expectedHeadSha = 'c'.repeat(40);
  await refresh();
  assert.deepEqual(await snapshot(), defaults, 'known expected-head change clears stale proof draft');
  await fill();
  await page.locator('#sign-out').click();
  await page.locator('#magic-link-form').waitFor();
  assert.equal(await page.evaluate(() => sessionStorage.getItem('fcr_session')), null);
  await login('other@example.test');
  await choose('mission-a');
  assert.deepEqual(await snapshot(), defaults, 'new identity cannot inherit the proof draft');
  assert.deepEqual(errors, []);
  console.log('MERGE_PROOF_DRAFT_BROWSER_FIXTURE_PASSED');
} finally {
  await browser.close();
}
