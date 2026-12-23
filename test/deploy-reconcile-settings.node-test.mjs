import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const workflow = fs.readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const JOB_KEY = /^ {2}[A-Za-z0-9_-]+:\s*$/;

// Returns the lines of the top-level job (2-space key) whose `name:` equals jobName.
function jobBlock(source, jobName) {
  const lines = source.split('\n');
  const nameLine = lines.findIndex(line => line === `    name: ${jobName}`);
  assert.notEqual(nameLine, -1, `job named "${jobName}" not found`);
  let start = nameLine;
  while (start > 0 && !JOB_KEY.test(lines[start])) start -= 1;
  let end = nameLine + 1;
  while (end < lines.length && !JOB_KEY.test(lines[end]) && !/^\S/.test(lines[end])) end += 1;
  return lines.slice(start, end);
}

const reconcile = jobBlock(workflow, 'Post-Deploy Reconciliation');

test('post-deploy reconciliation keeps its 15-minute job timeout', () => {
  assert.ok(
    reconcile.some(line => line === '    timeout-minutes: 15'),
    'reconcile job must declare job-level timeout-minutes: 15 so it cannot run for the 6-hour default',
  );
});

test('post-deploy reconciliation stays non-blocking after the Worker is live', () => {
  assert.ok(
    reconcile.some(line => line === '    continue-on-error: true'),
    'reconcile job must declare job-level continue-on-error: true',
  );
});


test('rollback receipt writes real failure and skip outcomes without recording credentials', () => {
  const job = jobBlock(workflow, 'Rollback Receipt').join('\n');
  const script = job.match(/<<'PY'\n([\s\S]*?)^ {10}PY$/m)?.[1];
  assert.ok(script, 'rollback Python must be extracted from the actual workflow');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcr-rollback-test-'));
  const file = path.join(dir, 'receipt.json');
  const expected = 'a'.repeat(40);
  const statuses = {
    'authority-gate': 'success', 'supabase-migrate': 'failure',
    'worker-deploy': 'skipped', 'pages-release': 'skipped',
    'smoke-test': 'skipped', 'proof-of-ship': 'skipped', reconcile: 'skipped',
  };
  try {
    const run = spawnSync('python3', ['-', file], {
      encoding: 'utf8', input: script.replace(/^ {10}/gm, ''),
      env: {
        PATH: process.env.PATH, EXPECTED_HEAD_SHA: expected,
        SUPABASE_DB_URL: 'synthetic-credential-must-not-appear',
        ...Object.fromEntries(Object.entries(statuses).map(([key, state]) =>
          ['RESULT_' + key.replaceAll('-', '_').toUpperCase(), state]
        )),
      },
    });
    assert.ifError(run.error);
    assert.equal(run.status, 0, run.stderr);
    const raw = fs.readFileSync(file, 'utf8');
    const receipt = JSON.parse(raw);
    assert.equal(receipt.expected_head_sha, expected);
    assert.deepEqual(receipt.failed_jobs, ['supabase-migrate']);
    assert.deepEqual(receipt.job_results, statuses);
    assert.equal(receipt.secret_values_recorded, false);
    assert.doesNotMatch(raw + run.stdout + run.stderr, /synthetic-credential-must-not-appear/);
  } finally {
    fs.rmSync(dir, { force: true, recursive: true });
  }
});
