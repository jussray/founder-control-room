import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import test from 'node:test';

const source = readFileSync(new URL('../.github/workflows/github-models-smoke.yml', import.meta.url), 'utf8');

function verifyRetirementWorkflow(workflow) {
  assert.match(workflow, /^permissions: \{\}$/m);
  assert.doesNotMatch(workflow, /\b(?:curl|wget|gh|node|npx|GITHUB_TOKEN|secrets)\b|models\.github\.ai|\$\{\{/i);
  assert.doesNotMatch(workflow, /^\s*(?:-\s*)?(?:models|uses)\s*:/mi);
  assert.match(workflow, /^  workflow_dispatch:$/m);
}

test('retired provider has no credential, checkout, network or model invocation', () => {
  verifyRetirementWorkflow(source);
});

test('retirement contract rejects action steps and Models permissions', () => {
  assert.throws(() => verifyRetirementWorkflow(source.replace(
    '      - name:', '      - uses: fixture-only\n      - name:',
  )), /uses: fixture-only/);
  assert.throws(() => verifyRetirementWorkflow(source.replace(
    '    runs-on:', '    permissions:\n      models: read\n    runs-on:',
  )), /models: read/);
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
