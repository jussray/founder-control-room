import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import '../e2e/run-browser-proofs.test.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
const ci = read('.github/workflows/ci.yml');
const quality = read('.github/workflows/quality-gate.yml');
const playwright = read('.github/workflows/playwright.yml');
const pkg = JSON.parse(read('package.json'));

function jobBody(workflow, name) {
  const startPattern = new RegExp('^  ' + name + ':\\s*$', 'm');
  const start = startPattern.exec(workflow);
  assert.ok(start, 'missing job: ' + name);
  const remainder = workflow.slice(start.index + start[0].length);
  const nextJob = /^  [a-zA-Z][a-zA-Z0-9_-]*:\s*$/m.exec(remainder);
  return nextJob ? remainder.slice(0, nextJob.index) : remainder;
}

test('CI runs all four lockfile-bound core lanes with dependency download caching', () => {
  for (const name of ['typecheck', 'lint', 'test', 'e2e']) {
    const body = jobBody(ci, name);
    assert.match(body, /node-version: '24'[\s\S]*?cache: 'npm'/, name + ' missing npm cache');
    assert.match(body, /run: npm ci --no-audit --no-fund/, name + ' must run npm ci');
    assert.match(body, /git rev-parse HEAD/, name + ' missing exact-head assertion');
  }
  const discovery = jobBody(ci, 'test-discovery');
  assert.match(discovery, /node --test test\/ci-performance-contract\.node-test\.mjs/);
  assert.match(jobBody(ci, 'required-gate'), /test-discovery/);
});

test('Quality Gate preserves coverage and release contracts with deterministic installs', () => {
  assert.doesNotMatch(quality, /run: npm install(?:\s|$)/m);
  for (const name of ['typecheck', 'lint', 'unit-tests', 'terminal-contract', 'build', 'qodo-contracts']) {
    const body = jobBody(quality, name);
    assert.match(body, /run: npm ci --no-audit --no-fund/, name + ' must run npm ci');
    assert.match(body, /cache: 'npm'/, name + ' missing npm cache');
  }
  assert.match(jobBody(quality, 'unit-tests'), /npm test -- --coverage/);
  assert.match(jobBody(quality, 'terminal-contract'), /verify:ai-skills/);
  assert.match(jobBody(quality, 'rls-contract'), /verify:rls-contract/);
  assert.match(jobBody(quality, 'build'), /npm run build/);
});

test('separate Playwright workflow builds once then runs the identical complete harness', () => {
  assert.equal(pkg.scripts['test:e2e:prepared'], 'npm run verify:direct-browser && node e2e/run-browser-proofs.mjs');
  assert.equal(pkg.scripts['test:e2e'], 'npm run build && npm run test:e2e:prepared');
  assert.match(playwright, /run: npm ci --no-audit --no-fund/);
  assert.match(playwright, /cache: 'npm'/);
  assert.match(playwright, /npm run build/);
  assert.match(playwright, /npm run test:e2e:prepared/);
  assert.doesNotMatch(playwright, /Make E2E harness use Playwright browser discovery/);
  assert.doesNotMatch(playwright, /path\.write_text\(source\)/);
  assert.match(read('e2e/run.mjs'), /chromium\.launch\(\{ headless: true, args: \['--no-sandbox'\] \}\)/);
});

test('superseded PR runs cancel without cancelling main branch verification', () => {
  for (const [name, workflow] of [['CI', ci], ['Quality Gate', quality]]) {
    assert.match(workflow, /concurrency:/, name + ' must have bounded concurrency');
    assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"), name + ' may cancel PR runs only');
    assert.ok(workflow.includes("github.event_name == 'pull_request' && github.event.pull_request.number || github.run_id"), name + ' must isolate distinct PRs and preserve other runs');
  }
});

// A canceled predecessor cannot stand in for an exact-head PR witness; a
// main push, manual proof, or provider revalidation must not be coalesced.
test('CI wave uses PR-specific cancellation while keeping non-PR evidence independent', () => {
  const proofs = [
    '.github/workflows/ci.yml',
    '.github/workflows/quality-gate.yml',
    '.github/workflows/playwright.yml',
    '.github/workflows/documentation-truth.yml',
    '.github/workflows/verification-core.yml',
    '.github/workflows/quickscan-proof.yml',
    '.github/workflows/attack-20-v3.yml',
    '.github/workflows/pages-api-recovery-playwright.yml',
    '.github/workflows/repo-cycle.yml',
    '.github/workflows/control-room-test-ledger.yml',
  ];
  for (const file of proofs) {
    const workflow = read(file);
    assert.match(workflow, /^concurrency:$/m, file);
    assert.ok(workflow.includes("cancel-in-progress: ${{ github.event_name == 'pull_request' }}"), file);
    assert.ok(workflow.includes('github.run_id'), file + ' must retain unique non-PR run identities');
    assert.ok(workflow.includes('github.event.pull_request.number'), file + ' must cancel per PR, not globally');
  }
});

test('focused verification and QuickScan proofs retain their complete steps on cached lockfile installs', () => {
  for (const file of ['.github/workflows/verification-core.yml', '.github/workflows/quickscan-proof.yml']) {
    const workflow = read(file);
    assert.match(workflow, /cache: npm/, file);
    assert.match(workflow, /run: npm ci --no-audit --no-fund/, file);
    assert.doesNotMatch(workflow, /run: npm install/, file);
  }
  assert.match(read('.github/workflows/verification-core.yml'), /packages\/ultrathink-verification-core test/);
  assert.match(read('.github/workflows/quickscan-proof.yml'), /Playwright control-board proof/);
});

test('migration lint executes real local DB checks only on an exact-head Supabase change and blocks the required gate', () => {
  const migration = jobBody(ci, 'migration-lint');
  assert.match(migration, /git merge-base --is-ancestor/);
  assert.match(migration, /node scripts\/ci-migration-scope\.mjs/);
  assert.match(migration, /Require an explicit fail-closed schema scope decision/);
  assert.match(migration, /case "\$SCHEMA_SCOPE" in/);
  assert.match(migration, /supabase init/);
  assert.match(migration, /supabase start/);
  assert.match(migration, /supabase db lint --local --fail-on error/);
  assert.doesNotMatch(migration, /continue-on-error/);
  assert.match(jobBody(ci, 'test-discovery'), /ci-migration-scope\.node-test\.mjs/);
  assert.match(jobBody(ci, 'required-gate'), /- migration-lint/);
  assert.match(jobBody(ci, 'required-gate'), /MIGRATION_RESULT/);
});

test('Deploy workflow retains the provider secret-name JSON parser inside its executable YAML block', () => {
  const workflow = read('.github/workflows/deploy.yml');
  assert.match(workflow, /^          receipt = json\.loads\(receipt_text\[array_start:array_end \+ 1\]\)$/m);
  assert.doesNotMatch(workflow, /^        receipt = json\.loads\(receipt_text\[array_start:array_end \+ 1\]\)$/m);
  assert.match(workflow, /secret list \\\n\s+--config wrangler\.worker\.toml/);
});

// The pilot now has an open PR. Do not run the same exact-head proof twice.
test('canonical CI and Codex repair proof retain independent main, PR, queue and founder dispatch boundaries', () => {
  assert.match(ci, /^  push:\n    branches: \[main\]\n  pull_request:\n    branches: \[main\]\n  merge_group:\n    types: \[checks_requested\]/m);
  const repair = read('.github/workflows/codex-review-repair.yml');
  assert.doesNotMatch(repair, /^  push:/m);
  assert.match(repair, /^  pull_request:/m);
  assert.match(repair, /^  workflow_dispatch:/m);
  for (const name of ['contract', 'isolation-proof']) {
    assert.match(jobBody(repair, name), /if: github.event_name == 'pull_request'\s*$/m);
  }
  assert.match(jobBody(repair, 'prepare'), /github.event_name == 'workflow_dispatch'/);
  assert.match(jobBody(repair, 'prepare'), /github.ref == 'refs\/heads\/main'/);
  for (const name of ['base-preflight', 'documentation-truth', 'test-discovery', 'migration-lint']) {
    const body = jobBody(ci, name);
    assert.match(body, /elif \[ "\$EVENT_NAME" = "push" \] && \[ "\$GITHUB_REF" = "refs\/heads\/fix\/codex-repair-review-handoff-20261203" \]; then\n\s+(?:live_base_sha|base_sha)="\$\(git ls-remote --heads origin "refs\/heads\/main"/, name);
  }
  assert.match(jobBody(ci, 'required-gate'), /at least one load-bearing CI job is not successful/);
});

test('every checkout-bearing main CI and Playwright job installs pinned Git before checkout', () => {
  for (const [name, workflow] of [['CI', ci], ['Playwright', playwright]]) {
    const jobs = workflow.slice(workflow.indexOf('\njobs:\n'));
    for (const [, job] of jobs.matchAll(/^  ([\w-]+):[ \t]*$/gm)) {
      const body = jobBody(jobs, job);
      const checkout = body.search(/^\s+uses: actions\/checkout@/m);
      if (checkout < 0) continue;
      assert.match(
        body.slice(0, checkout),
        /^      - name: Install upstream Git security release before checkout\n        uses: jussray\/founder-control-room\/\.github\/actions\/refresh-git-security@[0-9a-f]{40}\n(?=      - )/m,
        name + '/' + job + ' must install patched Git first without a conditional or ignored failure',
      );
    }
  }
});

test('specialized Pages browser proof pins the proven Playwright runner', () => {
  const pages = read('.github/workflows/pages-api-recovery-playwright.yml');
  const job = jobBody(pages, 'verify-pages-api-recovery');
  assert.match(job, /runs-on: ubuntu-22\.04/);
  assert.doesNotMatch(job, /runs-on: ubuntu-latest/);
  assert.match(job, /npx playwright install --with-deps chromium/);
});
