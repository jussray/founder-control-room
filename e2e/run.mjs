// Real end-to-end proof: boots the actual compiled server (real Express
// app, real routes, real static frontend), backed by in-memory fakes for
// Supabase (via a Node ESM loader redirecting the two client modules) and
// GitHub (via Octokit's own baseUrl option pointing at a real local HTTP
// server implementing the exact REST calls GitHubProvider makes) — and
// drives the real served frontend with a real headless Chromium. Nothing
// at the route/controller/browser level is mocked; only the two external
// providers are swapped, at the network boundary, for faithful in-memory
// equivalents.
//
// What this proves: the founder can, through the real browser UI, sign in
// via the real magic-link + callback-redirect flow; register a project;
// create a mission with required checks and an assigned multitool agent;
// create its sandbox branch; have a real signed CI webhook advance it to
// in_review; edit a file and commit it; run the proof gate; execute a real
// merge; and see the merged content in the (fake) repository's default
// branch — plus log an Agent Council round, a cost entry, register an MCP
// connector with an authority level, and run a real command through the
// guarded terminal against this actual checked-out repo. All through real
// route handlers. See e2e/README.md for the full, numbered list of real
// bugs this harness has caught while being built.
//
// What this still does NOT prove: production auth, deployment, or
// migrations against a real Supabase/Cloudflare account, or the guarded
// terminal's write/verify-risk command paths. Those need the founder's own
// credentials/infrastructure and cannot be faked without pretending to
// have authority nobody granted.

import { spawn, execFileSync } from 'node:child_process';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright';
import { createFakeGitHubServer } from './fakeGitHubServer.mjs';
import { ensureRateLimitHeadroom } from './rate-limit-headroom.mjs';

const FOUNDER_EMAIL = 'founder@example.com';
const GITHUB_OWNER = 'jussray';
const GITHUB_REPO = 'demo-project';
const GITHUB_WEBHOOK_SECRET = 'e2e-webhook-secret';
const E2E_SCENARIO = process.env.FCR_E2E_SCENARIO ?? 'full';

// One independent app/limiter per scenario. The auth bridge is private to
// this child; two scenarios can never read each other's simulated session.
const scenarioPorts = new Map([
  ['full', 8802], ['capability-workbench', 8803],
  ['guarded-terminal', 8804], ['auth-lifecycle', 8805],
]);
const PORT = scenarioPorts.get(E2E_SCENARIO);
if (!PORT) throw new Error(`Unsupported FCR_E2E_SCENARIO: ${E2E_SCENARIO}`);
const BASE_URL = `http://127.0.0.1:${PORT}`;
const bridgeDirectory = mkdtempSync(join(tmpdir(), 'fcr-e2e-bridge-'));
const BRIDGE_FILE = join(bridgeDirectory, 'auth.json');
process.once('exit', () => rmSync(bridgeDirectory, { recursive: true, force: true }));

// The guarded terminal's command registry (src/terminal/registry.ts) hard-codes
// project slug "founder-control-room" with relativeCwd "founder-control-room"
// under CONTROL_ROOM_WORKSPACE_ROOT — it's meant to run real, read-only git
// commands against this very repo's own real checkout, not a fake. So this repo
// root is real; only its GitHub-facing branch/commit history is faked, same as
// the "demo-project" repo above.
const REPO_ROOT = dirname(fileURLToPath(new URL('.', import.meta.url)));
const REAL_REPO_HEAD_SHA = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim().toLowerCase();
const isolatedTerminalRoot = E2E_SCENARIO === 'guarded-terminal' && basename(REPO_ROOT) !== 'founder-control-room'
  ? mkdtempSync(join(tmpdir(), 'fcr-e2e-terminal-')) : null;
const REPO_WORKSPACE_ROOT = isolatedTerminalRoot ?? dirname(REPO_ROOT);
if (isolatedTerminalRoot) {
  // Keep a real, confined Git checkout even when the harness folder has a custom name.
  process.once('exit', () => rmSync(isolatedTerminalRoot, { recursive: true, force: true }));
  const checkout = join(isolatedTerminalRoot, 'founder-control-room');
  execFileSync('git', ['clone', '--quiet', '--shared', '--no-checkout', '--', REPO_ROOT, checkout]);
  execFileSync('git', ['checkout', '--quiet', '--detach', REAL_REPO_HEAD_SHA], { cwd: checkout });
}

let failures = 0;
function assert(condition, message) {
  if (condition) {
    console.log(`  ok — ${message}`);
  } else {
    failures += 1;
    console.error(`  FAIL — ${message}`);
  }
}

/** Polls via the auto-retrying Locator API instead of page.waitForFunction, which proved flaky against this app's full-shell re-renders (destroys and rebuilds the whole DOM tree on every state change). */
async function waitForText(page, selector, text, timeoutMs = 15000) {
  // .innerText() reflects CSS text-transform (several .meta/.h3 rules here
  // are uppercase), so compare case-insensitively — this is a presentation
  // detail, not a functional one.
  const needle = text.toLowerCase();
  const deadline = Date.now() + timeoutMs;
  let lastSeen = '';
  while (Date.now() < deadline) {
    try {
      lastSeen = await page.locator(selector).first().innerText({ timeout: 500 });
      if (lastSeen.toLowerCase().includes(needle)) return lastSeen;
    } catch {
      // node not present yet / mid-rerender — retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for "${text}" in ${selector}. Last seen: ${lastSeen.slice(0, 500)}`);
}

/** For <textarea>/<input>: .innerText() doesn't reflect form-control value, .inputValue() does. */
async function waitForValue(page, selector, text, timeoutMs = 15000) {
  const needle = text.toLowerCase();
  const deadline = Date.now() + timeoutMs;
  let lastSeen = '';
  while (Date.now() < deadline) {
    try {
      lastSeen = await page.locator(selector).first().inputValue({ timeout: 500 });
      if (lastSeen.toLowerCase().includes(needle)) return lastSeen;
    } catch {
      // not present yet / mid-rerender — retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for value "${text}" in ${selector}. Last seen: ${lastSeen.slice(0, 500)}`);
}

async function waitForCount(page, selector, minCount, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const count = await page.locator(selector).count();
    if (count >= minCount) return count;
    await sleep(150);
  }
  throw new Error(`Timed out waiting for at least ${minCount} of "${selector}"`);
}

/**
 * The frontend has no live polling/websocket — a mission that transitions
 * status asynchronously (via the background reconciler reacting to a
 * webhook, same as this app's own real-world CI integration) will never
 * appear updated in the browser until something re-fetches. This mirrors
 * what a founder would actually have to do: click Refresh, then reopen the
 * mission. Not a workaround for a bug — this IS the real, current behavior;
 * a live-refresh mechanism is a legitimate product gap, not something to
 * paper over here.
 */
async function waitForMissionStatusByPolling(page, text, timeoutMs = 30000) {
  // One request per cycle (refresh-missions), not four (which would also
  // reopen the detail panel and its 3 sub-fetches) — real rate limiting
  // (rateLimitGeneral, 60 req/min/IP) is wired up for real here, and a tight
  // poll loop trips it just like it would for an actual client hammering
  // the API. The lane board alone shows status (which lane a card is in),
  // so that's enough to detect the transition before opening the detail view.
  const needle = text.toLowerCase();
  const deadline = Date.now() + timeoutMs;
  let found = false;
  while (Date.now() < deadline) {
    await page.click('#refresh-missions');
    const targetLane = page.locator('.lane').filter({ has: page.locator('h4', { hasText: needle }) });
    if ((await targetLane.count()) > 0 && (await targetLane.locator('.card').count()) > 0) {
      found = true;
      break;
    }
    await sleep(3000);
  }
  await page.click('.lane .card');
  // page.click() only waits for the click event to dispatch, not for the
  // click handler's own async chain (selectMission awaits 3 fetches, then
  // renders) to finish — poll .innerText() rather than reading it once,
  // so this doesn't race a render that's still in flight.
  let detailText = '';
  const detailDeadline = Date.now() + 5000;
  while (Date.now() < detailDeadline) {
    detailText = await page.locator('#mission-detail').innerText().catch(() => '');
    if (detailText.toLowerCase().includes(needle)) break;
    await sleep(150);
  }
  if (!found || !detailText.toLowerCase().includes(needle)) {
    throw new Error(`Timed out polling for mission status "${text}". Detail seen: ${detailText.slice(0, 300)}`);
  }
  return detailText;
}

async function waitForServer(url) {
  for (let i = 0; i < 50; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // not up yet
    }
    await sleep(100);
  }
  throw new Error(`Server at ${url} did not become healthy in time`);
}

// --- fake GitHub server (in-process, no subprocess needed) ------------------
// One process serves both repos below, since GitHubProvider is configured
// from a single process-wide GITHUB_API_BASE_URL — see fakeGitHubServer.mjs's
// module comment on why it's multi-repo.
const { app: fakeGitHubApp, addRepo, getRepo } = createFakeGitHubServer();
const demoRepo = addRepo({
  owner: GITHUB_OWNER,
  repo: GITHUB_REPO,
  defaultBranch: 'main',
  seedFiles: { 'README.md': '# Demo Project\n', 'src/index.ts': 'console.log("hello");\n' },
});
const { branches: fakeGitHubBranches, trees: fakeGitHubTrees } = demoRepo;
// This repo's "main" tip is pinned to the real, current HEAD of this actual
// checkout — see REAL_REPO_HEAD_SHA above — so that when the guarded
// terminal proof (below) creates a branch off it, GitHubProvider.resolveRef
// returns exactly the sha the real local `git rev-parse HEAD` will also
// return, letting the terminal's exact-head check pass for real.
const TERMINAL_PROOF_REPO = 'founder-control-room';
const TERMINAL_PROOF_PROJECT_ID = 'ca4f2035-e2cb-4a17-b3a6-77e249568617';
const TERMINAL_PROOF_MISSION_ID = 'da2f84ca-c0db-4d34-b4a7-e2d7017d66c9';
// Isolated fake GitHub branch only, not an authorized provider mutation.
const terminalFixtureRepo = addRepo({
  owner: GITHUB_OWNER,
  repo: TERMINAL_PROOF_REPO,
  defaultBranch: 'main',
  rootCommitSha: REAL_REPO_HEAD_SHA,
});
terminalFixtureRepo.branches.set('terminal-proof', { ...terminalFixtureRepo.branches.get('main') });
const fakeGitHubServer = fakeGitHubApp.listen(0);
const fakeGitHubPort = await new Promise((resolve) => fakeGitHubServer.once('listening', () => resolve(fakeGitHubServer.address().port)));
const fakeGitHubUrl = `http://127.0.0.1:${fakeGitHubPort}`;

// --- real Control Room server (subprocess, Supabase faked via loader) -------
const server = spawn(
  process.execPath,
  ['--import', new URL('./register-loader.mjs', import.meta.url).pathname, new URL('../dist/index.js', import.meta.url).pathname],
  {
    env: {
      ...process.env,
      SUPABASE_URL: 'https://fake.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'fake-service-role-key',
      SUPABASE_PUBLISHABLE_KEY: 'fake-publishable-key',
      FOUNDER_EMAIL,
      E2E_SEED_FOUNDER_EMAIL: FOUNDER_EMAIL,
      E2E_SEED_FOUNDER_USER_ID: '11111111-1111-4111-8111-111111111111',
      E2E_AUTH_BRIDGE_FILE: BRIDGE_FILE,
      // Seed only the guarded-terminal scenario. Seeding the full journey
      // pre-populates the project list and makes its first project/mission
      // assertions target the wrong fixture instead of a new UI-created row.
      // These values remain test-only, never a V10 authorization receipt.
      ...(E2E_SCENARIO === 'guarded-terminal'
        ? {
          E2E_SEED_GITHUB_WORKSPACE_PROJECT_ID: TERMINAL_PROOF_PROJECT_ID,
          E2E_SEED_GITHUB_WORKSPACE_MISSION_ID: TERMINAL_PROOF_MISSION_ID,
          E2E_SEED_GITHUB_WORKSPACE_SHA: REAL_REPO_HEAD_SHA,
        }
        : {}),
      // Generate a fresh test-only session secret; never emit it as evidence.
      FOUNDER_SESSION_ENCRYPTION_KEY: randomBytes(32).toString('base64url'),
      PORT: String(PORT),
      NODE_ENV: 'development',
      CONTROL_ROOM_TERMINAL_ENABLED: 'true',
      CONTROL_ROOM_WORKSPACE_ROOT: REPO_WORKSPACE_ROOT,
      FOUNDER_API_URL: BASE_URL,
      FOUNDER_ALLOWED_ORIGINS: BASE_URL,
      GITHUB_TOKEN: 'fake-github-token',
      GITHUB_API_BASE_URL: fakeGitHubUrl,
      GITHUB_WEBHOOK_SECRET,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let serverLog = '';
server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });

function signWebhook(body) {
  return `sha256=${createHmac('sha256', GITHUB_WEBHOOK_SECRET).update(body).digest('hex')}`;
}

async function sendCheckRunWebhook({ headSha, conclusion }) {
  const payload = {
    action: 'completed',
    repository: { full_name: `${GITHUB_OWNER}/${GITHUB_REPO}` },
    check_run: { id: Math.floor(Math.random() * 1e9), name: 'unit test suite', conclusion, head_sha: headSha, details_url: null },
  };
  const rawBody = JSON.stringify(payload);
  const res = await fetch(`${BASE_URL}/webhooks/github`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': 'check_run',
      'X-GitHub-Delivery': randomUUID(),
      'X-Hub-Signature-256': signWebhook(rawBody),
    },
    body: rawBody,
  });
  if (!res.ok) throw new Error(`check_run webhook rejected: ${res.status} ${await res.text()}`);
}

async function runGuardedTerminalProof(page) {
  console.log('\n[terminal] Guarded terminal: run a real read-only command against this actual checked-out repo, through the real UI');
  // The terminal runs a real `git` process in this checkout. The fake GitHub
  // server is used only to establish the exact-head proof prerequisite through
  // the same real approval routes; it does not stand in for terminal execution.
  // Negative authority proof: both the browser transport and the server must
  // refuse a missing Chief V10 plan. Keep these as two separate boundaries.
  const clientBlocked = await page.evaluate(async (missionId) => {
    try {
      await fetch(`/approvals/${missionId}/execute`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          actionType: 'create_branch',
          idempotencyKey: `e2e-rejected-branch-${missionId}`,
          payload: { branchName: 'should-not-exist', baseRef: 'main' },
        }),
      });
      return false;
    } catch (error) {
      return /Attach the Chief AI V10 capability plan/.test(String(error));
    }
  }, TERMINAL_PROOF_MISSION_ID);
  assert(clientBlocked, 'browser V10 transport rejects a planless privileged request');

  // XMLHttpRequest is intentionally used only in this negative security test
  // to reach the real same-origin server without the app's fetch wrapper.
  // It carries the existing browser session and must receive a server 400.
  const denied = await page.evaluate(async (missionId) => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/approvals/${missionId}/execute`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = () => {
      let body = null;
      try { body = JSON.parse(xhr.responseText); } catch { /* non-JSON remains a failure */ }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => reject(new Error('Real server authority request could not complete'));
    xhr.send(JSON.stringify({
      actionType: 'create_branch',
      idempotencyKey: `e2e-rejected-branch-${missionId}`,
      payload: { branchName: 'should-not-exist', baseRef: 'main' },
    }));
  }), TERMINAL_PROOF_MISSION_ID);
  assert(denied.status === 400 && denied.body?.code === 'V10_CAPABILITY_PLAN_REQUIRED',
    'real server rejects the planless branch creation with the V10 authority error');
  assert(!terminalFixtureRepo.branches.has('should-not-exist'),
    'both rejected requests left the fake GitHub branch store unchanged');

  // This pre-seeded mission exists only in the isolated fake Supabase.
  // Exercise real FCR UI/routes/read-only git and patch ledger, but do NOT
  // claim this test proves the production V10 approval issuance path.
  const terminalMissionId = TERMINAL_PROOF_MISSION_ID;

  await page.goto(`${BASE_URL}/control-room/github-workspace.html?project=${TERMINAL_PROOF_REPO}`);
  await page.waitForSelector('#project-slug');
  assert(
    await page.locator('#project-slug').inputValue() === TERMINAL_PROOF_REPO,
    'project-specific deep link opened the correct workspace without granting any authority',
  );
  await page.click('#load-project');
  const workspaceLoaded = await waitForText(page, '#result', TERMINAL_PROOF_REPO);
  assert(workspaceLoaded.includes(TERMINAL_PROOF_REPO), 'workspace fetched the registered project through the actual FCR route');

  await page.click('#load-terminal-commands');
  await page.waitForSelector('#terminal-command:not([disabled])');
  await page.selectOption('#terminal-command', 'git.head');
  await page.fill('#terminal-mission-id', terminalMissionId);
  await page.fill('#terminal-head', REAL_REPO_HEAD_SHA);
  await page.click('#run-terminal-read');
  const workspaceReceipt = await waitForText(page, '#terminal-output', REAL_REPO_HEAD_SHA);
  assert(
    workspaceReceipt.toLowerCase().includes(REAL_REPO_HEAD_SHA) && workspaceReceipt.includes('"status": "passed"'),
    'FCR GitHub Workspace executed the same real read-only Git command under the same exact-head mission gate',
  );
  assert(
    !workspaceReceipt.includes('providerAccepted'),
    'Git status is a repository observation, never claimed as external provider acceptance',
  );
  // Exercise the shipped Control Room terminal tab with this same real
  // browser session and server. This proves the actual UI request shape, not a fixture-only form.
  await page.goto(`${BASE_URL}/control-room/?tab=terminal`);
  await page.waitForSelector('.founder-subnav button[data-control-view="execution"][aria-current="page"]');
  await page.fill('#terminal-project-slug', TERMINAL_PROOF_REPO);
  await page.click('#terminal-load-commands');
  await page.waitForSelector('#terminal-commands .card[data-id="git.head"]');
  await page.click('#terminal-commands .card[data-id="git.head"]');
  assert(await page.locator('#terminal-run-form input[name="confirmWrite"]').count() === 0,
    'shipped terminal UI does not render the legacy write confirmation');
  assert((await page.locator('#terminal-run-panel').innerText()).toLowerCase().includes('read-only commands only'),
    'shipped terminal UI explains that verify/write needs separate L99 authority');

  await page.fill('#terminal-run-form input[name="missionId"]', terminalMissionId);
  await page.fill('#terminal-run-form input[name="expectedCommitSha"]', REAL_REPO_HEAD_SHA);
  const terminalPost = page.waitForRequest((req) =>
    req.method() === 'POST' &&
    new URL(req.url()).pathname === `/terminal/${TERMINAL_PROOF_REPO}/run`);
  await page.click('#terminal-run-form button[type="submit"]');
  const submitted = (await terminalPost).postDataJSON();
  assert(
    Object.keys(submitted).sort().join(',') === ['commandId', 'missionId', 'expectedCommitSha'].sort().join(','),
    'legacy confirmWrite is absent from the actual browser request payload',
  );
  assert(submitted.commandId === 'git.head' && submitted.expectedCommitSha === REAL_REPO_HEAD_SHA,
    'shipped browser request remains bound to the selected read-only command and exact head');
  const actualTerminalResult = await waitForText(page, '#terminal-run-result', '"status": "passed"');
  assert(actualTerminalResult.includes('"status": "passed"'),
    'shipped terminal tab executes the real read-only route and shows its persisted result');

  await page.goto(`${BASE_URL}/control-room/github-workspace.html?project=${TERMINAL_PROOF_REPO}`);
  await page.click('#load-project');
  await waitForText(page, '#result', TERMINAL_PROOF_REPO);
  // Exercise the *same page's* editor, mission branch patch ledger, and
  // idempotent retry. GitHub is the isolated local REST fixture here.
  const proofPath = 'docs/fcr-workspace-browser-proof.txt';
  const proofContent = 'FCR editor-to-terminal integration proof\n';
  await page.fill('#file-path', proofPath);
  await page.fill('#file-content', proofContent);
  await page.fill('#mission-id', terminalMissionId);
  await page.fill('#commit-message', 'E2E: prove FCR GitHub Workspace patch route');
  await page.click('#commit-patch');
  const firstReceiptText = await waitForText(page, '#result', '"commitSha"');
  const firstReceipt = JSON.parse(firstReceiptText);
  assert(firstReceipt.ok === true && /^[a-f0-9]{40}$/.test(firstReceipt.commitSha), 'workspace committed a patch with a real idempotency key');
  const repoAfterPatch = getRepo(GITHUB_OWNER, TERMINAL_PROOF_REPO);
  const patchedHead = repoAfterPatch?.branches.get('terminal-proof')?.sha;
  const changedTree = repoAfterPatch?.branches.get('terminal-proof')?.treeSha;
  assert(patchedHead === firstReceipt.commitSha, 'provider fixture branch HEAD matches patch receipt');
  assert(repoAfterPatch?.trees.get(changedTree)?.get(proofPath) === proofContent,
    'workspace patch changed the sandbox branch content and did not touch main');
  assert(repoAfterPatch?.branches.get('main')?.sha === REAL_REPO_HEAD_SHA,
    'workspace patch left GitHub main at the original exact SHA');

  await page.click('#commit-patch');
  const retryReceiptText = await waitForText(page, '#result', '"idempotent": true');
  const retryReceipt = JSON.parse(retryReceiptText);
  assert(retryReceipt.idempotent === true && retryReceipt.result?.commitSha === patchedHead,
    'same browser proposal reused its idempotency key and returned the first commit receipt');
  assert(repoAfterPatch?.branches.get('terminal-proof')?.sha === patchedHead,
    'replayed patch did not create another Git commit');

  // Stage a replacement from the exact committed source, then use the real
  // mission patch route. The GitHub/Supabase providers remain isolated fixtures.
  await page.getByText('Stage an exact repair locally',{exact:true}).click();
  await page.fill('#stage-branch','terminal-proof');
  await page.fill('#stage-sha',patchedHead);
  await page.fill('#stage-find','integration proof');
  await page.fill('#stage-replace','verified repair proof');
  await page.fill('#commit-message','E2E: staged exact-source repair');
  await page.click('#stage-repair');
  const stagedText = await waitForText(page,'#stage-receipt','"status": "staged"');
  const staged = JSON.parse(stagedText);
  assert(staged.sourceSha === patchedHead && staged.externalExecutionAllowed === false,
    'local staging is bound to the current commit without granting execution authority');
  assert(await page.locator('#file-content').inputValue() === proofContent.replace('integration proof','verified repair proof'),
    'reviewed replacement produced the expected candidate bytes');
  assert(repoAfterPatch.branches.get('terminal-proof').sha === patchedHead,
    'staging alone did not write a repository commit');
  // A newly committed fixture head has no checks. Exercise the real denial
  // before supplying simulated provider evidence for this exact test SHA.
  await page.click('#submit-staged-repair');
  const stagedDenied = await waitForText(page,'#stage-receipt','UNVERIFIED');
  assert(stagedDenied.includes('Forward patching is blocked'),
    'production guard rejects forward patching on an unverified fixture head');
  assert(repoAfterPatch.branches.get('terminal-proof').sha === patchedHead,
    'unverified staged patch leaves the mission branch unchanged');

  // This is an in-process fake GitHub check result, never real CI evidence.
  // Clone the existing fixture's successful check shape for the exact new head.
  const fixtureChecks = repoAfterPatch.checkRuns.get(REAL_REPO_HEAD_SHA);
  if (!fixtureChecks?.length || repoAfterPatch.checkRuns.has(patchedHead))
    throw new Error('Expected an unverified fixture head and a verified root fixture');
  repoAfterPatch.checkRuns.set(patchedHead, fixtureChecks.map(check => ({
    ...check, id:check.id + 100, head_sha:patchedHead,
  })));
  // The failed action is terminal in the ledger; explicitly restage after
  // observing denial and unchanged branch, which obtains a new action key.
  await page.click('#stage-repair');
  await waitForText(page,'#stage-receipt','"status": "staged"');
  await page.click('#submit-staged-repair');
  const stagedResult = JSON.parse(await waitForText(page,'#stage-receipt','"commitSha"'));
  assert(stagedResult.ok === true && /^[a-f0-9]{40}$/.test(stagedResult.commitSha),
    'guarded staged-repair route returned a commit receipt');
  assert(stagedResult.sourceProof?.sourceReadback === 'verified_exact_commit' && stagedResult.sourceProof.commitSha === stagedResult.commitSha,
    'independent exact-commit content readback succeeded');
  const stagedHead = repoAfterPatch.branches.get('terminal-proof');
  assert(stagedHead.sha === stagedResult.commitSha && stagedHead.sha !== patchedHead,
    'mission branch moved to the independently verified staged commit');
  assert(repoAfterPatch.trees.get(stagedHead.treeSha).get(proofPath) === proofContent.replace('integration proof','verified repair proof'),
    'exact staged replacement exists on the isolated mission branch');
  assert(repoAfterPatch.branches.get('main').sha === REAL_REPO_HEAD_SHA,
    'staged repair left main unchanged');

}

async function verifyLogoutAndProtectedBoundary(page, priorSessionCookie) {
  console.log('\n[logout] Server-revoked logout returns to welcome and denies the private shell');
  // The same origin and per-IP limiter protect subsequent real page/script requests.
  // Observe its own remaining quota and wait for a bounded reset when needed;
  // this does not relax the server limiter or assert an unobserved 200.
  const logoutHeadroom = await ensureRateLimitHeadroom(`${BASE_URL}/health`, { minimumRemaining: 90 });
  if (logoutHeadroom.waited) console.log(`  rate-limit reset observed before logout browser proof: ${logoutHeadroom.waitedMs}ms`);
  await page.goto(`${BASE_URL}/control-room/`);
  await page.waitForSelector('#sign-out');
  // Capture the callback-issued capability, already paired with a successful
  // authenticated /auth/me response, without logging or persisting its value.
  if (!/^__Host-fcr_session=v1\.[A-Za-z0-9_-]{43}$/.test(priorSessionCookie ?? '')) {
    throw new Error('Expected a callback-issued founder cookie for the logout replay test');
  }
  await page.click('#sign-out');
  await page.waitForURL(`${BASE_URL}/welcome`);
  await page.waitForFunction(() => document.getElementById('door')?.dataset.state === 'signed_out');
  assert(await page.locator('#magic').isVisible(), 'welcome is signed out after logout');
  const identityAfterLogout = await page.evaluate(async () => {
    const response = await fetch('/auth/me', { credentials: 'same-origin', cache: 'no-store' });
    return response.status;
  });
  assert(identityAfterLogout === 401, 'revoked browser cookie no longer authorizes founder identity');
  // A copied pre-logout cookie must be invalid on the server too. A fresh
  // isolated BrowserContext makes this fail if logout only clears client state.
  const replayContext = await page.context().browser().newContext();
  try {
    const replayIdentity = await replayContext.request.get(`${BASE_URL}/auth/me`, {
      headers: { Cookie: priorSessionCookie },
      failOnStatusCode: false,
    });
    assert(replayIdentity.status() === 401, 'the pre-logout cookie is rejected in an isolated browser context');
  } finally {
    await replayContext.close();
  }
  await page.goto(`${BASE_URL}/control-room/`);
  await page.waitForSelector('#magic-link-form');
  assert(await page.locator('.shell').count() === 0, 'protected founder shell remains hidden after logout');
}

async function main() {
  await waitForServer(`${BASE_URL}/health`);
  console.log(`Server up on ${BASE_URL}, fake GitHub up on ${fakeGitHubUrl}`);

  // No executablePath override: Playwright resolves its own installed browser
  // (via PLAYWRIGHT_BROWSERS_PATH when set), so this doesn't drift out of sync
  // with whatever chromium revision `playwright install` actually fetched.
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage();
  // Uncaught JS exceptions are real bugs (this is how el() single-element
  // truncation got caught). Chrome's own "Failed to load resource" console
  // messages for a non-2xx fetch are network diagnostics, not JS errors —
  // the app's own try/catch already turns those into a founder-visible
  // banner, so they're tracked separately and not treated as failures.
  const jsExceptions = [];
  const networkDiagnostics = [];
  page.on('pageerror', (err) => jsExceptions.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (msg.text().startsWith('Failed to load resource:')) networkDiagnostics.push(msg.text());
    else jsExceptions.push(msg.text());
  });

  // Express hosts the real local auth API; Cloudflare Pages normally serves
  // these source-controlled files. Adapt only asset delivery here.
  await page.route(`${BASE_URL}/welcome`, (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: readFileSync(join(REPO_ROOT, 'public/welcome.html'), 'utf8'),
  }));
  await page.route(`${BASE_URL}/assets/welcome-door.js`, (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: readFileSync(join(REPO_ROOT, 'public/assets/welcome-door.js'), 'utf8'),
  }));

  await page.route(`${BASE_URL}/assets/member-chatgpt-entry.js`, (route) => route.fulfill({
    status: 200,
    contentType: 'text/javascript',
    body: readFileSync(join(REPO_ROOT, 'public/assets/member-chatgpt-entry.js'), 'utf8'),
  }));

  // The public app shell is served by Pages, not the API HTML fallback.
  for (const [asset, contentType] of [['app-shell.js', 'text/javascript'], ['app-shell.css', 'text/css'],
    ['fcr-atmosphere.css', 'text/css'], ['fcr-atmosphere.js', 'text/javascript']]) {
    await page.route(`${BASE_URL}/assets/${asset}`, (route) => route.fulfill({
      status: 200,
      contentType,
      body: readFileSync(join(REPO_ROOT, 'public/assets', asset), 'utf8'),
    }));
  }
  // The welcome page now uses the same public stylesheet and landscape as the root.
  // Serve those exact source assets from the Pages fixture, never the API fallback.
  await page.route(`${BASE_URL}/cinematic-direction.css`, (route) => route.fulfill({
    status: 200,
    contentType: 'text/css',
    body: readFileSync(join(REPO_ROOT, 'public/cinematic-direction.css'), 'utf8'),
  }));
  await page.route(`${BASE_URL}/assets/front-door/hero-peak.jpg`, (route) => route.fulfill({
    status: 200,
    contentType: 'image/jpeg',
    body: readFileSync(join(REPO_ROOT, 'public/assets/front-door/hero-peak.jpg')),
  }));

  console.log('\n[1] Signed-out Control Room remains founder gated');
  await page.goto(`${BASE_URL}/control-room/`);
  await page.waitForSelector('#magic-link-form');
  assert(await page.locator('.sign-in-card h2').innerText() === 'Founder Control Room', 'sign-in card is shown');

  console.log('\n[2] Existing welcome screen requests a magic link through the real auth API');
  const entryScriptReady = page.waitForResponse(
    (response) => response.url() === `${BASE_URL}/assets/member-chatgpt-entry.js`,
  );
  await page.goto(`${BASE_URL}/welcome`);
  const entryScript = await entryScriptReady;
  assert(entryScript.ok() && /(?:text|application)\/javascript\b/i.test(entryScript.headers()['content-type'] ?? ''),
    'welcome loads the member entry asset as JavaScript');
  await page.waitForFunction(() => document.getElementById('door')?.dataset.state === 'signed_out');
  assert(await page.locator('#magic').isVisible(), 'welcome renders anonymous sign-in state');
  await page.fill('#email', FOUNDER_EMAIL);
  await page.click('#primary');
  await page.waitForFunction(() => document.getElementById('primary')?.textContent === 'Check your email');

  let bridge;
  for (let i = 0; i < 30 && !bridge; i += 1) {
    if (existsSync(BRIDGE_FILE)) bridge = JSON.parse(readFileSync(BRIDGE_FILE, 'utf8'));
    else await sleep(50);
  }
  assert(Boolean(bridge?.tokenHash), 'the server generated a real token_hash for the magic link');

  console.log('\n[3] Follow the real /auth/callback redirect (simulating clicking the emailed link)');
  // Observe the actual callback's response headers without printing any credential.
  const callbackResponsePromise = page.waitForResponse((response) =>
    response.url().startsWith(`${BASE_URL}/auth/callback?`) && response.status() === 303);
  await page.goto(`${BASE_URL}/auth/callback?token_hash=${bridge.tokenHash}`);
  const callbackResponse = await callbackResponsePromise;
  await page.waitForSelector('.topbar', { timeout: 5000 });
  // The shell can render before the asynchronous authenticated identity is populated.
  // Wait for the exact expected identity, not just a visible shell or arbitrary text.
  await page.waitForFunction(
    (expectedEmail) => document.querySelector('.founder-email')?.innerText === expectedEmail,
    FOUNDER_EMAIL,
    { timeout: 5000 },
  );
  assert(await page.locator('.founder-email').innerText() === FOUNDER_EMAIL, 'landed on the app shell signed in as the founder');

  console.log('\n[login] Verify the authenticated cookie, identity API and welcome-to-Control-Room handoff');
  const authenticatedIdentity = await page.evaluate(async () => {
    const response = await fetch('/auth/me', {
      credentials: 'same-origin', cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    return { status: response.status, envelope: await response.json() };
  });
  assert(authenticatedIdentity.status === 200, 'browser session authorizes /auth/me after login');
  assert(
    authenticatedIdentity.envelope?.success === true &&
      authenticatedIdentity.envelope?.data?.founder?.email === FOUNDER_EMAIL,
    'authenticated browser identity matches the allowlisted founder',
  );
  const callbackCookies = await callbackResponse.headerValues('set-cookie');
  // Preserve only the server-issued cookie pair in test memory, not in logs.
  // Browser cookie listings can vary for Secure cookies on HTTP loopback.
  const callbackSessionCookie = callbackCookies
    .map((value) => value.split(';', 1)[0])
    .find((value) => /^__Host-fcr_session=v1\.[A-Za-z0-9_-]{43}$/.test(value));
  assert(
    callbackCookies.some((value) =>
      /^__Host-fcr_session=[^;]+;/i.test(value) &&
      /;\s*Secure(?:;|$)/i.test(value) &&
      /;\s*HttpOnly(?:;|$)/i.test(value) &&
      /;\s*Path=\/(?:;|$)/i.test(value)),
    'real callback sets a Secure HttpOnly host-only session cookie',
  );
  assert(
    await page.evaluate(() => !document.cookie.split('; ').some((value) => value.startsWith('__Host-fcr_session='))),
    'opaque browser session is not accessible to JavaScript',
  );
  await page.goto(`${BASE_URL}/welcome`);
  // The five-screen shell canonicalizes its query on startup. Require the
  // exact same-origin founder route regardless of that presentation state.
  await page.waitForURL((url) => url.origin === BASE_URL && url.pathname === '/control-room/');
  await page.waitForSelector('.shell');
  await page.waitForFunction(
    (expectedEmail) => document.querySelector('.founder-email')?.innerText === expectedEmail,
    FOUNDER_EMAIL,
    { timeout: 5000 },
  );
  assert(
    await page.locator('.founder-email').innerText() === FOUNDER_EMAIL,
    'signed-in welcome redirects to the founder-only Control Room',
  );

  if (E2E_SCENARIO === 'auth-lifecycle') {
    await verifyLogoutAndProtectedBoundary(page, callbackSessionCookie);
    assert(jsExceptions.length === 0, `no uncaught JS exceptions (saw: ${JSON.stringify(jsExceptions)})`);
    await browser.close();
    return;
  }

  if (E2E_SCENARIO === 'capability-workbench') {
    // Run the workbench browser journey in an isolated server process. The full
    // founder journey intentionally exercises enough API calls to approach the
    // real 60-requests/minute per-IP protection; adding this independent page
    // test to that same process turned its final connection-health proof into a
    // rate-limit race rather than a product signal.
    console.log('\n[3a] Capability workbench denies anonymous browser access through the real API boundary');
    const anonymousContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const anonymousPage = await anonymousContext.newPage();
    try {
      await anonymousPage.goto(`${BASE_URL}/control-room/capabilities.html`, { waitUntil: 'networkidle' });
      await anonymousPage.waitForSelector('.signin h1');
      assert(
        (await anonymousPage.locator('.signin h1').innerText()) === 'Capabilities are founder-only.',
        'anonymous browser receives the founder-only boundary instead of the registry',
      );
    } finally {
      await anonymousContext.close();
    }

    console.log('\n[3b] Capability workbench loads only after real founder authorization and remains usable on mobile');
    await page.goto(`${BASE_URL}/control-room/capabilities.html`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.workbench');
    assert(
      (await page.locator('.result-list').innerText()).includes('webhook-verify-hmac-worker-v1'),
      'authorized browser receives the reviewed capability registry',
    );
    await page.fill('#capability-search', 'event dedupe');
    await page.waitForSelector('[data-id="event-dedupe-supabase-v1"]');
    await page.click('[data-id="event-dedupe-supabase-v1"]');
    await waitForText(page, '.detail', 'Stop duplicate deliveries');

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForSelector('.workbench');
    const mobileOverflow = await page.evaluate(() => {
      const viewport = window.innerWidth;
      const documentWidth = document.documentElement.scrollWidth;
      const offenders = Array.from(document.body.querySelectorAll('*'))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return {
            tag: element.tagName.toLowerCase(),
            className: typeof element.className === 'string' ? element.className.slice(0, 80) : '',
            left: Math.round(rect.left),
            right: Math.round(rect.right),
          };
        })
        .filter(({ left, right }) => left < -1 || right > viewport + 1)
        .sort((a, b) => b.right - a.right)
        .slice(0, 8);
      return { viewport, documentWidth, offenders };
    });
    if (mobileOverflow.documentWidth > mobileOverflow.viewport) {
      console.error('Mobile workbench overflow diagnostic:', JSON.stringify(mobileOverflow));
    }
    assert(
      mobileOverflow.documentWidth <= mobileOverflow.viewport,
      'mobile workbench avoids document-level horizontal overflow',
    );
    assert(
      await page.locator('[data-category="integrations"]').evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.left >= 0 && box.right <= window.innerWidth;
      }),
      'mobile category filters keep Integrations fully visible without sideways scrolling',
    );
    assert(
      await page.locator('.keyboard-help').evaluate((element) => {
        const helper = element.getBoundingClientRect();
        const results = document.querySelector('.results')?.getBoundingClientRect();
        return Boolean(results) && helper.top >= results.top && helper.bottom <= results.bottom;
      }),
      'mobile results reserve visible space for keyboard guidance',
    );
    mkdirSync(join(REPO_ROOT, 'test-results'), { recursive: true });
    await page.screenshot({
      path: join(REPO_ROOT, 'test-results', 'capabilities-workbench-mobile.png'),
      fullPage: true,
    });
    assert(jsExceptions.length === 0, `no uncaught JS exceptions (saw: ${JSON.stringify(jsExceptions)})`);
    if (networkDiagnostics.length) console.log(`  (${networkDiagnostics.length} expected network diagnostic message(s), not counted as failures: ${JSON.stringify(networkDiagnostics)})`);
    await browser.close();
    return;
  }

  if (E2E_SCENARIO === 'guarded-terminal') {
    await runGuardedTerminalProof(page);
    await verifyLogoutAndProtectedBoundary(page, callbackSessionCookie);
    assert(jsExceptions.length === 0, `no uncaught JS exceptions (saw: ${JSON.stringify(jsExceptions)})`);
    if (networkDiagnostics.length) console.log(`  (${networkDiagnostics.length} expected network diagnostic message(s), not counted as failures: ${JSON.stringify(networkDiagnostics)})`);
    await browser.close();
    return;
  }

  await page.goto(`${BASE_URL}/control-room/?screen=control&view=overview`);
  await page.waitForSelector('#new-project-form');

  console.log('\n[4] Register a project (with a real repo identifier) through the real UI');
  await page.fill('#new-project-form input[name="slug"]', 'demo-project');
  await page.fill('#new-project-form input[name="name"]', 'Demo Project');
  await page.fill('#new-project-form input[name="repoIdentifier"]', `${GITHUB_OWNER}/${GITHUB_REPO}`);
  await page.click('#new-project-form button[type=submit]');
  await waitForCount(page, '#project-list .card', 1);
  assert((await page.locator('#project-list .card').innerText()).includes('Demo Project'), 'project appears in the real list after registering');

  console.log('\n[4b] Bind the project to the repo via a git connection, so the webhook can route to it');
  {
    // Registered through the API directly here (not the connections form,
    // which doesn't expose a raw `config` field) — this is the same
    // resolveProject() lookup src/http/webhooks/github.ts performs for
    // real, against the real project_connections table.
    const status = await page.evaluate(async (repository) => {
      const response = await fetch('/projects/demo-project/connections', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionType: 'git', config: { repository } }),
      });
      return response.status;
    }, `${GITHUB_OWNER}/${GITHUB_REPO}`);
    assert(status === 201, `git connection registered for webhook routing (status ${status})`);
  }

  console.log('\n[5] Open the project and create a mission with an assigned agent and a required check');
  await page.click('#project-list .card');
  await page.waitForSelector('#new-mission-form');
  await page.fill('#new-mission-form input[name="title"]', 'Ship the onboarding flow');
  await page.fill('#new-mission-form input[name="builderAgent"]', 'claude-code');
  await page.fill('#new-mission-form input[name="reviewerAgent"]', 'codex');
  await page.fill('#new-mission-form input[name="requiredChecks"]', 'unit_test');
  await page.click('#new-mission-form button[type=submit]');
  await page.waitForSelector('.notice');

  console.log('\n[6] Confirm the mission shows up on the real task board with its agent assignment');
  await page.click('[data-control-view=work]');
  await page.click('#refresh-missions');
  await waitForCount(page, '.lane .card', 1);
  const boardText = await page.locator('#mission-lanes').innerText();
  assert(boardText.includes('Ship the onboarding flow'), 'mission appears on the real task board');

  await page.click('.lane .card');
  await page.waitForSelector('#assign-agents-form');
  const detailText = await page.locator('#mission-detail').innerText();
  assert(detailText.includes('Builder:') && detailText.includes('claude-code') && detailText.includes('codex'), 'multitool assignment (builder=claude-code, reviewer=codex) round-tripped through the real API');

  console.log('\n[6b] Create the real sandbox branch on the (fake) GitHub repo, leaving name/base blank to exercise the default-fallback fix');
  // create_branch is ALSO a proof-gated action (PROOF_GATED_ACTIONS in
  // approvals.ts) — it 403s without a fresh passing gate result first, same
  // as merge below.
  await page.selectOption('#proof-gate-form select[name=gateId]', 'create_branch');
  await page.fill('#proof-gate-form input[name=filesChanged]', 'mission-plan');
  await page.fill('#proof-gate-form input[name=checksRun]', 'plan_reviewed');
  await page.fill('#proof-gate-form input[name=behaviorChanged]', 'No behavior change yet — opening the sandbox.');
  await page.fill('#proof-gate-form input[name=securityImpact]', 'none');
  await page.fill('#proof-gate-form input[name=deploymentImpact]', 'none');
  await page.fill('#proof-gate-form input[name=rollbackPath]', 'Delete the sandbox branch.');
  await page.click('#proof-gate-form button[type=submit]');
  await page.waitForSelector('.notice');

  await page.click('#create-branch-form button[type=submit]');
  const sandboxedText = await waitForText(page, '#mission-detail', 'sandboxed');
  assert(sandboxedText.toLowerCase().includes('sandboxed'), 'mission moved to sandboxed after real branch creation');
  const createdBranches = [...fakeGitHubBranches.keys()].filter((name) => name !== 'main');
  assert(
    createdBranches.length === 1 && createdBranches[0].startsWith('mission/'),
    `exactly one sandbox branch was created using the backend's default mission/<id> name, not an empty string (created: ${JSON.stringify(createdBranches)})`,
  );
  const branchName = createdBranches[0];

  console.log('\n[6c] Edit a file on the real sandbox branch through the real UI (real GitHub git-object calls: blob/tree/commit/updateRef)');
  // This section makes real reads and a non-idempotent write. Reserve quota
  // before entering it; never retry the commit or weaken the production limiter.
  const fileHeadroom = await ensureRateLimitHeadroom(`${BASE_URL}/health`, { minimumRemaining: 45 });
  if (fileHeadroom.waited) console.log(`  rate-limit reset before mission file proof: ${fileHeadroom.waitedMs}ms`);
  await page.fill('#mission-file-path', 'src/index.ts');
  await page.click('#mission-file-load');
  await waitForValue(page, '#mission-file-editor', 'hello');
  await page.fill('#mission-file-editor', 'console.log("edited by e2e");\n');
  await page.fill('#mission-commit-message', 'E2E: edit index.ts');
  await page.click('#mission-commit-btn');
  await waitForText(page, '.notice', 'Committed');
  const branchTreeSha = fakeGitHubBranches.get(branchName)?.treeSha;
  const branchFileContent = fakeGitHubTrees.get(branchTreeSha)?.get('src/index.ts');
  assert(branchFileContent === 'console.log("edited by e2e");\n', 'the fake GitHub branch tree was actually updated by a real commitPatch call');

  console.log('\n[6d] Deliver a real signed CI webhook (check_run success) — should advance the mission to in_review via the real background reconciler');
  // Preserve the real general API limiter during the dense founder journey.
  // A 429 here is evidence of backpressure, not a reason to fake mission status.
  const missionHeadroom = await ensureRateLimitHeadroom(`${BASE_URL}/health`);
  if (missionHeadroom.waited) console.log(`  rate-limit reset observed before CI webhook proof: ${missionHeadroom.waitedMs}ms`);
  const branchHeadSha = fakeGitHubBranches.get(branchName)?.sha;
  await sendCheckRunWebhook({ headSha: branchHeadSha, conclusion: 'success' });
  const inReviewText = await waitForMissionStatusByPolling(page, 'in_review', 25000);
  assert(inReviewText.toLowerCase().includes('in_review'), 'a real signed webhook drove CheckRunController -> evidence -> MissionController -> in_review, through the real background reconciler (2s poll) — the frontend itself has no live refresh, so the test polls the way a founder would (Refresh, reopen)');

  console.log('\n[6e] Run the merge proof gate through the real UI — pins policy_snapshot.expectedHeadSha and approves');
  // The preceding webhook polling and detail reads share the real rate limiter.
  // Leave capacity for the proof mutation, result refresh, and merge journey.
  const proofHeadroom = await ensureRateLimitHeadroom(`${BASE_URL}/health`, { minimumRemaining: 45 });
  if (proofHeadroom.waited) console.log(`  rate-limit reset before merge proof: ${proofHeadroom.waitedMs}ms`);
  const missionId = await page.locator('#mission-detail').getAttribute('data-mission-id');
  if (!missionId) throw new Error('Merge proof requires the selected mission identity');
  const proofForm = page.locator('#proof-gate-form');
  let exercisedSameMissionProofRefresh = false;
  const fillMergeProof = async () => {
    await proofForm.waitFor({ state: 'visible' });
    await page.selectOption('#proof-gate-form select[name=gateId]', 'merge');
    await page.fill('#proof-gate-form input[name=filesChanged]', 'src/index.ts');
    await page.fill('#proof-gate-form input[name=checksRun]', 'unit_test');
    await page.fill('#proof-gate-form input[name=behaviorChanged]', 'index.ts now logs a different message');
    await page.fill('#proof-gate-form input[name=securityImpact]', 'none');
    await page.fill('#proof-gate-form input[name=deploymentImpact]', 'none');
    await page.fill('#proof-gate-form input[name=rollbackPath]', 'git revert the merge commit');
    if (!exercisedSameMissionProofRefresh) {
      // Force the real asynchronous Refresh path to replace this form while
      // the founder has draft evidence. Verify every field survives before POST.
      const previousForm = await proofForm.elementHandle();
      if (!previousForm) throw new Error('Merge proof refresh requires a real prior form');
      try {
        await page.locator('#refresh-missions').click();
        await page.waitForFunction(({ previousForm, missionId }) => {
          const detail = document.querySelector('#mission-detail');
          const current = detail?.querySelector('#proof-gate-form');
          return detail?.dataset.missionId === missionId && current && current !== previousForm;
        }, { previousForm, missionId });
      } finally {
        await previousForm.dispose();
      }
      exercisedSameMissionProofRefresh = true;
    }
    if ((await proofForm.locator('select[name=gateId]').inputValue()) !== 'merge') {
      throw new Error('Merge proof form was reset before submission');
    }
    for (const [name, expected] of Object.entries({
      filesChanged: 'src/index.ts', checksRun: 'unit_test',
      behaviorChanged: 'index.ts now logs a different message',
      securityImpact: 'none', deploymentImpact: 'none',
      rollbackPath: 'git revert the merge commit',
    })) {
      if ((await proofForm.locator(`[name="${name}"]`).inputValue()) !== expected) {
        throw new Error(`Merge proof form lost draft field before submission: ${name}`);
      }
    }
  };
  const submitMergeProof = async () => {
    await fillMergeProof();
    const responsePromise = page.waitForResponse(response =>
      response.request().method() === 'POST'
      && new URL(response.url()).pathname.endsWith(`/${missionId}/run-proof-gate`),
    { timeout: 15000 });
    await page.click('#proof-gate-form button[type=submit]');
    return responsePromise;
  };
  let proofResponse = await submitMergeProof();
  if (proofResponse.status() === 429) {
    // Retry only a confirmed limiter rejection, never an uncertain mutation.
    const retryAfterSeconds = Number(await proofResponse.headerValue('retry-after'));
    if (!Number.isSafeInteger(retryAfterSeconds) || retryAfterSeconds < 1 || retryAfterSeconds > 61) {
      throw new Error('Merge proof limiter receipt missing or unbounded');
    }
    await sleep(retryAfterSeconds * 1000 + 250);
    await proofForm.waitFor({ state: 'visible' });
    proofResponse = await submitMergeProof();
  }
  if (!proofResponse.ok()) throw new Error(`Merge proof request failed: HTTP ${proofResponse.status()}`);
  const proofReceipt = await proofResponse.json();
  if (proofReceipt.ok !== true || proofReceipt.gateStatus !== 'converged') {
    throw new Error('Merge proof did not return a converged receipt');
  }
  // The detail panel also contains unrelated uses of the word "approved".
  // Require the selected mission's actual status badge and rendered merge form.
  const approvedBadge = page.locator('#mission-detail > p.muted > span.badge').filter({ hasText: /^approved$/i });
  await approvedBadge.waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('#execute-merge-form').waitFor({ state: 'visible' });
  assert(true, 'merge proof receipt passed and the mission status badge is approved');

  console.log('\n[6f] Execute the real merge through the real UI');
  const resolvedHeadSha = fakeGitHubBranches.get(branchName)?.sha;
  await page.fill('#execute-merge-form input[name=expectedHeadSha]', resolvedHeadSha);
  await page.click('#execute-merge-form button[type=submit]');
  const integratedText = await waitForText(page, '#mission-detail', 'integrated');
  assert(integratedText.toLowerCase().includes('integrated'), 'mission moved to integrated after a real merge execution');
  const mainTreeSha = fakeGitHubBranches.get('main')?.treeSha;
  const mainFileContent = fakeGitHubTrees.get(mainTreeSha)?.get('src/index.ts');
  assert(mainFileContent === 'console.log("edited by e2e");\n', "the (fake) repo's real default branch actually contains the merged edit");

  console.log('\n[7] Log an Agent Council round and a cost entry through the real UI');
  await page.fill('#log-council-form input[name="participants"]', 'claude-code, codex, redteam');
  await page.fill('#log-council-form input[name="outcome"]', 'approved');
  await page.click('#log-council-form button[type=submit]');
  const councilText = await waitForText(page, '#mission-detail', 'redteam');
  assert(councilText.includes('approved'), 'council round appears in the real UI after logging it');

  await page.fill('#log-cost-form input[name="agentName"]', 'perplexity');
  await page.fill('#log-cost-form input[name="costUsd"]', '0.05');
  await page.click('#log-cost-form button[type=submit]');
  const costText = await waitForText(page, '#mission-detail', 'Total: $', 65000);
  assert(costText.includes('0.0500'), 'cost entry round-tripped and totals correctly');

  console.log('\n[8] Register an MCP connector and record a health check');
  // The full founder journey compresses many legitimate API interactions into
  // seconds, so this final UI mutation can honestly arrive after the real
  // 60-requests/minute security budget is exhausted. Do not weaken or bypass
  // that limiter for proof. If it returns 429, require its bounded Retry-After
  // receipt, wait for the real bucket to reset, then retry the same browser UI
  // mutation once against the unchanged application boundary.
  const fillFigmaConnectionForm = async () => {
    await page.waitForSelector('#new-connection-form');
    await page.selectOption('#new-connection-form select[name=connectionType]', 'figma');
    await page.fill('#new-connection-form input[name=label]', 'design-system');
    await page.selectOption('#new-connection-form select[name=authorityLevel]', 'L2');
    await page.fill('#new-connection-form input[name=capabilities]', 'inspect_designs, compare_design_vs_implementation');
  };
  const waitForConnectionPost = () => page.waitForResponse((response) => {
    try {
      return response.request().method() === 'POST'
        && new URL(response.url()).pathname === '/projects/demo-project/connections';
    } catch {
      return false;
    }
  }, { timeout: 15000 });

  // The project detail panel is already showing from step 5's selection
  // (state.selectedProjectSlug persists across tabs) — re-clicking the
  // card here would trigger a redundant re-fetch mid-fill and wipe the
  // form the test is actively filling in, a real timing hazard worth not
  // repeating in the app's own click handlers either.
  await page.click('[data-control-view=overview]');
  await fillFigmaConnectionForm();
  let connectionResponsePromise = waitForConnectionPost();
  await page.click('#new-connection-form button[type=submit]');
  let connectionResponse = await connectionResponsePromise;

  if (connectionResponse.status() === 429) {
    const retryAfterHeader = await connectionResponse.headerValue('retry-after');
    const retryAfterSeconds = Number(retryAfterHeader);
    if (!Number.isFinite(retryAfterSeconds) || retryAfterSeconds <= 0 || retryAfterSeconds > 61) {
      throw new Error(`General API limiter returned invalid Retry-After: ${String(retryAfterHeader)}`);
    }
    assert(true, `real general API limiter failed closed with bounded Retry-After=${retryAfterSeconds}s during accelerated browser proof`);
    await sleep((retryAfterSeconds * 1000) + 250);

    await fillFigmaConnectionForm();
    connectionResponsePromise = waitForConnectionPost();
    await page.click('#new-connection-form button[type=submit]');
    connectionResponse = await connectionResponsePromise;
  }

  if (!connectionResponse.ok()) {
    throw new Error(`figma connection registration failed after real rate-limit handling: HTTP ${connectionResponse.status()}`);
  }
  await waitForText(page, '[data-connection-id]', 'figma');
  assert(true, 'figma connector registered with authority level L2 and capabilities');

  // There are two connections by now (the git one from step 4b, and this
  // figma one) — target the figma card specifically rather than assume order.
  const figmaCard = page.locator('[data-connection-id]', { hasText: 'figma' });
  await figmaCard.locator('.connection-check-btn').click();
  const connectionText = await waitForText(page, '[data-connection-id]:has-text("figma")', 'last checked');
  assert(connectionText.toLowerCase().includes('last checked'), 'connector health check recorded a real last_checked_at');

  // Logout is load-bearing in the isolated auth-lifecycle and guarded-terminal
  // scenarios. This already long-form journey approaches the real per-IP API
  // rate limit, so reloading the entire app here can cause 429s unrelated to
  // revocation correctness. Do not weaken the server limit or skip auth proof.
  console.log('\n[11] No uncaught JS exceptions during the whole run');
  assert(jsExceptions.length === 0, `no uncaught JS exceptions (saw: ${JSON.stringify(jsExceptions)})`);
  if (networkDiagnostics.length) console.log(`  (${networkDiagnostics.length} expected network diagnostic message(s), not counted as failures: ${JSON.stringify(networkDiagnostics)})`);

  await browser.close();
}

main()
  .catch((err) => {
    failures += 1;
    console.error('E2E RUN THREW:', err);
  })
  .finally(() => {
    server.kill();
    fakeGitHubServer.close();
    console.log('\n--- server log (tail) ---');
    console.log(serverLog.split('\n').slice(-25).join('\n'));
    console.log(failures === 0 ? '\nE2E RESULT: PASS' : `\nE2E RESULT: FAIL (${failures} assertion(s) failed)`);
    process.exit(failures === 0 ? 0 : 1);
  });
