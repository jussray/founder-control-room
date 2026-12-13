import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import test from 'node:test';

const script = fileURLToPath(new URL('./verify-ai-repair-payment-route.mjs', import.meta.url));

function fixture(t, initial = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'fcr-ai-repair-route-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });
  const write = (file, content) => {
    const target = join(cwd, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  git('init', '-q');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@example.invalid');
  for (const [file, content] of Object.entries(initial)) write(file, content);
  git('add', '.');
  git('commit', '-qm', 'fixture', '--allow-empty');
  return { git, write, route: () => spawnSync(process.execPath, [script], { cwd, encoding: 'utf8' }) };
}

function expectRoute(f, expected) {
  const result = f.route();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, expected + '\n');
}

test('ordinary exact candidate retains the existing route', (t) => {
  const f = fixture(t, { 'src/calendar.ts': 'export const days = 6;\n' });
  f.write('src/calendar.ts', 'export const days = 7;\n');
  expectRoute(f, 'ordinary-code');
});

test('money path names are review-only even when changed code looks ordinary', (t) => {
  const f = fixture(t, { 'src/fcrCommerce/generic.ts': 'return 6;\n' });
  f.write('src/fcrCommerce/generic.ts', 'return 7;\n');
  expectRoute(f, 'review-required');
});

test('payment code hidden in a generic file still requires review', (t) => {
  const f = fixture(t, { 'src/generic.ts': 'return 6;\n' });
  f.write('src/generic.ts', 'return automatic_tax;\n');
  expectRoute(f, 'review-required');
});

test('unmodified payment context still classifies a generic condition edit', (t) => {
  const f = fixture(t, { 'src/generic.ts': 'if (!ready) return;\nreturn enforceTaxAndCheckout();\n' });
  f.write('src/generic.ts', 'if (ready) return;\nreturn enforceTaxAndCheckout();\n');
  expectRoute(f, 'review-required');
});

test('staged deletion or rename away from a protected path remains review-only', (t) => {
  const f = fixture(t, { 'src/StripeAdapter.ts': 'let a = 0;\n' });
  f.git('mv', 'src/StripeAdapter.ts', 'src/a.ts');
  expectRoute(f, 'review-required');
});

test('binary changes cannot fall through to an automatic main write', (t) => {
  const f = fixture(t, { 'src/a.dat': Buffer.from([0, 1, 2]) });
  f.write('src/a.dat', Buffer.from([0, 1, 3]));
  expectRoute(f, 'review-required');
});

test('empty candidates have no route', (t) => {
  const f = fixture(t);
  const result = f.route();
  assert.notEqual(result.status, 0);
  assert.equal(result.stdout, '');
});

test('all repair routes produce review-only local commits without remote write credentials', async () => {
  const { readFile } = await import('node:fs/promises');
  const workflow = await readFile(new URL('../.github/workflows/ai-failure-repair.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(workflow, /git push|Mint repository-scoped GitHub App write token|actions\/create-github-app-token/);
  assert.match(workflow, /Commit verified candidate locally for independent review/);
  assert.match(workflow, /cmp \.repair\/pre-test\.patch \.repair\/staged\.patch/);
  assert.match(workflow, /git show "\$FAILED_SHA:scripts\/verify-ai-repair-payment-route\.mjs"/);
  assert.match(workflow, /if: steps\.repair-route\.outputs\.disposition == 'review-required'/);
  assert.match(workflow, /livePaymentVerified:false,mainWritten:false/);
  assert.match(workflow, /state:"LOCAL_REPAIR_AWAITING_REVIEW"/);
  for (const claim of ['remoteCommitVerified','mainWritten','independentReviewVerified','councilApproved','executiveApproved','authorizesMerge','authorizesDeploy','productionVerified']) {
    assert.ok(workflow.includes(`${claim}:false`));
  }
  assert.match(workflow, /freshExactHeadCiRequired:true/);
  assert.match(workflow, /\.repair\/review-candidate\.patch/);
});
