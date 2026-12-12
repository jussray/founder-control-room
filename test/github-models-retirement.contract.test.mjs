import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync(new URL('../.github/workflows/github-models-smoke.yml', import.meta.url), 'utf8');

test('retired provider has no credential, checkout, network or model invocation', () => {
  assert.match(source, /^permissions: \{\}$/m);
  assert.doesNotMatch(source, /\b(?:curl|wget|gh|node|npx|GITHUB_TOKEN|secrets|models:|uses:)\b|models\.github\.ai|\$\{\{/i);
  assert.match(source, /^  workflow_dispatch:$/m);
});

test('manual retirement status fails closed and records no runtime proof', () => {
  const shell = source.match(/^        run: \|\n((?: {10}[^\n]*\n?)+)/m)?.[1]?.replace(/^ {10}/gm, '');
  assert.ok(shell);
  const dir = mkdtempSync(join(tmpdir(), 'models-retirement-'));
  try {
    const summary = join(dir, 'summary.md');
    const result = spawnSync('bash', ['-c', shell], {
      encoding: 'utf8', env: { PATH: process.env.PATH, GITHUB_STEP_SUMMARY: summary },
    });
    assert.equal(result.status, 1);
    assert.match(result.stdout, /GITHUB_MODELS_RETIRED/);
    const receipt = readFileSync(summary, 'utf8');
    assert.match(receipt, /BLOCKED: GITHUB_MODELS_RETIRED/);
    assert.match(receipt, /No live model call was attempted/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
