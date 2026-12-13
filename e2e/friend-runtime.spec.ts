import type { Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { expect, test, type Page } from '@playwright/test';

let server: Server;
let origin = '';

test.beforeAll(async () => {
  const app = express();
  const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public/control-room');
  app.use('/control-room', express.static(publicDir));

  await new Promise<void>((resolve, reject) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
    server.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Friend proof server did not bind');
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  if (!server) return;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

async function prepareFriendPage(
  page: Page,
  options: {
    failSecondRun?: boolean;
    modelFailureState?: 'blocked' | 'provider_unavailable' | 'timed_out' | 'schema_invalid';
  } = {},
) {
  await page.route('**/auth/me', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        founder: { id: 'founder-playwright', email: 'founder@example.com' },
      }),
    });
  });

  let runCount = 0;
  await page.route('**/mirror/friend-intake', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue();
      return;
    }
    runCount += 1;
    const requestBody = route.request().postDataJSON();
    expect(requestBody).not.toHaveProperty('relatedMemories');

    if (options.modelFailureState) {
      const timedOut = options.modelFailureState === 'timed_out';
      await route.fulfill({
        status: timedOut ? 504 : 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: timedOut
            ? 'Friend runtime provider timed out'
            : 'Friend runtime provider failed',
          code: timedOut ? 'FRIEND_PROVIDER_TIMEOUT' : 'FRIEND_RUNTIME_FAILED',
          modelExecutionState: options.modelFailureState,
        }),
      });
      return;
    }

    if (options.failSecondRun && runCount === 2) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'Friend completion persistence is unavailable',
          code: 'FRIEND_COMPLETION_PERSISTENCE_FAILED',
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        intakeId: '11111111-1111-4111-8111-111111111111',
        runId: '22222222-2222-4222-8222-222222222222',
        privacyChoice: requestBody.privacyChoice,
        inputPersistence: requestBody.privacyChoice === 'save_redacted_summary'
          ? 'redacted_summary_only'
          : 'none',
        mirror: {
          headline: 'One reflection, one move',
          summary: 'The build needs one bounded proof, not another planning loop.',
        },
        intentTags: ['build', 'people'],
        move: {
          kind: 'tiny_move',
          text: 'Run the focused proof and record the result.',
          rationale: 'One proof reduces uncertainty.',
          timeEstimateMinutes: 10,
          gateWarning: 'No external action is authorized.',
        },
        runtimeProvider: requestBody.provider,
        modelExecutionState: requestBody.provider === 'deterministic' ? 'not_used' : 'succeeded',
        provenanceId: '33333333-3333-4333-8333-333333333333',
        timelineEventId: 'timeline-playwright',
        usefulness: null,
        provenance: {
          id: '33333333-3333-4333-8333-333333333333',
          source: requestBody.provider === 'deterministic' ? 'deterministic' : 'model_inference',
          provider: requestBody.provider,
          model: requestBody.provider === 'deterministic' ? 'friend-deterministic-v1' : 'playwright-model',
          responseId: null,
          promptVersion: 'friend-intake-v1-2026-09-08',
          inferenceReservationId: requestBody.provider === 'deterministic' ? null : 'reservation-playwright',
          providerStorageMode: requestBody.provider === 'deterministic' ? 'local_only' : 'provider_default',
          webSearchUsed: false,
          doesNotProve: [
            'founder approval beyond this Friend run',
            'external factual truth',
            'provider write outcome',
            'provider billing amount',
            'memory retrieval',
          ],
        },
      }),
    });
  });

  await page.route('**/mirror/friend-intake/*/usefulness', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        runId: '22222222-2222-4222-8222-222222222222',
        usefulness: { response: 'yes', recordedAt: '2026-09-09T03:30:00.000Z' },
      }),
    });
  });
}

test('Control Room shows Friend only inside the authenticated founder stack', async ({ page }) => {
  await page.route('**/automation/conveyor/**', async (route) => {
    await route.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });
  await page.goto(`${origin}/control-room/`);
  await page.waitForLoadState('networkidle');

  const friendLink = page.locator('a[href="/control-room/friend.html"]');
  await expect(friendLink).toHaveCount(0);

  // Simulate the already-authenticated shell in the navigation seam.
  // Actual authentication and session validation have separate route tests.
  await page.evaluate(() => {
    const root = document.getElementById('root');
    if (!root) throw new Error('Missing founder root');
    const shell = document.createElement('section');
    shell.className = 'shell';
    root.append(shell);
  });
  await expect(friendLink).toHaveCount(1);
  await expect(friendLink).toContainText('Friend');

  await page.evaluate(() => {
    document.querySelector('#root .shell')?.remove();
  });
  await expect(friendLink).toHaveCount(0);
});

for (const viewport of [
  { label: 'desktop', width: 1280, height: 900 },
  { label: 'mobile', width: 390, height: 844 },
]) {
  test(`Friend Intake renders exactly one move with provenance and usefulness on ${viewport.label}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await prepareFriendPage(page);

    await page.goto(`${origin}/control-room/friend.html`);
    await expect(page.getByRole('heading', { name: 'One reflection. One move.' })).toBeVisible();
    await expect(page.getByText('FCR stores no founder content.')).toBeVisible();

    await page.getByLabel('What is on your mind?').fill('I need one proof for the build.');
    await page.getByLabel('Runtime').selectOption('anthropic');
    await page.getByRole('button', { name: 'Run Friend' }).click();

    await expect(page.getByText('One reflection, one move')).toBeVisible();
    await expect(page.locator('.move')).toHaveCount(1);
    await expect(page.locator('.tag-input')).toHaveCount(2);

    await page.getByText('Provenance · what this does and does not prove').click();
    await expect(page.getByText('model_inference')).toBeVisible();
    await expect(page.getByText('reservation-playwright')).toBeVisible();
    await expect(page.getByText('external factual truth')).toBeVisible();

    await page.getByRole('button', { name: 'Yes' }).click();
    await expect(page.getByText('Usefulness recorded.')).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
  });
}

test('Friend hides the previous receipt before a failed rerun', async ({ page }) => {
  await prepareFriendPage(page, { failSecondRun: true });
  await page.goto(`${origin}/control-room/friend.html`);

  await page.getByLabel('What is on your mind?').fill('First run.');
  await page.getByRole('button', { name: 'Run Friend' }).click();
  await expect(page.getByText('One reflection, one move')).toBeVisible();

  await page.getByLabel('What is on your mind?').fill('Second run.');
  await page.getByRole('button', { name: 'Run Friend' }).click();

  await expect(page.getByRole('alert')).toContainText('Friend completion persistence is unavailable');
  await expect(page.locator('#friend-receipt')).toBeHidden();
  await expect(page.getByText('One reflection, one move')).toHaveCount(0);
});

test('Friend renders a provider failure execution state distinctly', async ({ page }) => {
  await prepareFriendPage(page, { modelFailureState: 'timed_out' });
  await page.goto(`${origin}/control-room/friend.html`);

  await page.getByLabel('What is on your mind?').fill('Try one bounded live reflection.');
  await page.getByLabel('Runtime').selectOption('openai');
  await page.getByRole('button', { name: 'Run Friend' }).click();

  await expect(page.getByRole('alert')).toContainText('Friend runtime provider timed out');
  await expect(page.getByRole('alert')).toContainText('Model state: timed_out');
  await expect(page.getByText('No successful receipt was created. Model state: timed_out.')).toBeVisible();
  await expect(page.locator('#friend-receipt')).toBeHidden();
});

test('Friend preserves the draft and refuses an incomplete success response', async ({ page }) => {
  await prepareFriendPage(page);
  await page.route('**/mirror/friend-intake', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '{}',
    });
  });
  await page.goto(`${origin}/control-room/friend.html`);
  const draft = page.getByLabel('What is on your mind?');
  await draft.fill('Keep this draft until a valid receipt arrives.');
  await page.getByRole('button', { name: 'Run Friend' }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid Friend receipt');
  await expect(draft).toHaveValue('Keep this draft until a valid receipt arrives.');
  await expect(page.locator('#friend-receipt')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Run Friend' })).toBeEnabled();
});

test('Friend preserves a newer draft typed while a valid receipt is pending', async ({ page }) => {
  await prepareFriendPage(page);
  let release!: () => void;
  const responseGate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/mirror/friend-intake', async (route) => {
    await responseGate;
    await route.fallback();
  });
  await page.goto(`${origin}/control-room/friend.html`);
  const draft = page.getByLabel('What is on your mind?');
  const run = page.getByRole('button', { name: 'Run Friend' });
  await draft.fill('First reflection.');
  await run.click();
  try {
    await expect(run).toBeDisabled();
    await draft.fill('My next reflection.');
  } finally {
    release();
  }
  await expect(page.getByText('One reflection, one move')).toBeVisible();
  await expect(draft).toHaveValue('My next reflection.');
  await expect(run).toBeEnabled();
});

for (const invalidFeedback of [
  {},
  { runId: 'different-run', usefulness: { response: 'yes', recordedAt: '2026-09-09T03:30:00.000Z' } },
  { runId: '22222222-2222-4222-8222-222222222222', usefulness: { response: 'wrong_time', recordedAt: '2026-09-09T03:30:00.000Z' } },
  { runId: '22222222-2222-4222-8222-222222222222', usefulness: { response: 'yes', recordedAt: 'invalid' } },
].entries()) {
  test(`Friend refuses an invalid feedback receipt (case ${invalidFeedback[0] + 1}) and allows a retry`, async ({ page }) => {
    await prepareFriendPage(page);
    await page.route('**/mirror/friend-intake/*/usefulness', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(invalidFeedback[1]),
      });
    });
    await page.goto(`${origin}/control-room/friend.html`);
    await page.getByLabel('What is on your mind?').fill('Check the feedback receipt.');
    await page.getByRole('button', { name: 'Run Friend' }).click();
    const yes = page.getByRole('button', { name: 'Yes' });
    await yes.click();
    await expect(page.locator('#feedback-status')).toHaveText('Feedback recording could not be confirmed.');
    await expect(yes).toBeEnabled();
    await expect(yes).not.toHaveAttribute('aria-pressed', 'true');
    await page.unroute('**/mirror/friend-intake/*/usefulness');
    await page.route('**/mirror/friend-intake/*/usefulness', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          runId: '22222222-2222-4222-8222-222222222222',
          usefulness: { response: 'yes', recordedAt: '2026-09-09T03:30:00.000Z' },
        }),
      });
    });
    await yes.click();
    await expect(page.locator('#feedback-status')).toHaveText('Usefulness recorded.');
    await expect(yes).toHaveAttribute('aria-pressed', 'true');
  });
}
