import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const playwrightWorkflow = readFileSync(
  new URL('../../../.github/workflows/playwright.yml', import.meta.url),
  'utf8',
);
const manualWitnessWorkflow = readFileSync(
  new URL('../../../.github/workflows/exact-sha-production-witness.yml', import.meta.url),
  'utf8',
);
const witness = readFileSync(
  new URL('../../../e2e/production-release-sha.spec.ts', import.meta.url),
  'utf8',
);

describe('production Playwright exact-SHA witness contract', () => {
  it('runs after a successful Deploy workflow and uses that run head as release identity', () => {
    expect(playwrightWorkflow).toContain('workflows: [Deploy]');
    expect(playwrightWorkflow).toContain('types: [completed]');
    expect(playwrightWorkflow).toContain("github.event.workflow_run.conclusion == 'success'");
    expect(playwrightWorkflow).toContain("PRODUCTION_RELEASE_WITNESS_REQUIRED: 'true'");
    expect(playwrightWorkflow).toContain(
      'EXPECTED_RELEASE_SHA: ${{ github.event.workflow_run.head_sha }}',
    );
    expect(playwrightWorkflow).toContain('ref: ${{ github.sha }}');
    expect(playwrightWorkflow).not.toContain(
      'ref: ${{ github.event.workflow_run.head_sha }}',
    );
    expect(playwrightWorkflow).toContain(
      'npx playwright test e2e/production-release-sha.spec.ts --reporter=list',
    );
  });

  it('keeps normal PR and push E2E separate from the post-deploy witness', () => {
    expect(playwrightWorkflow).toContain("if: github.event_name != 'workflow_run'");
  });

  it('uses the canonical public API origin instead of a duplicate secret', () => {
    expect(playwrightWorkflow).toContain('DEPLOY_URL: https://api.foundercontrolroom.org');
    expect(playwrightWorkflow).not.toContain('DEPLOY_URL: ${{ secrets.DEPLOY_URL }}');
  });

  it('proves one exact release before and after the browser journey', () => {
    const beforeDirect = witness.indexOf("readDirectIdentity('before-browser')");
    const beforePublic = witness.indexOf("readPublicIdentity('before-browser')");
    const browserJourney = witness.indexOf("page.goto(`${publicUrl}/`,");
    const afterDirect = witness.indexOf("readDirectIdentity('after-browser')");
    const afterPublic = witness.indexOf("readPublicIdentity('after-browser')");
    const receipt = witness.indexOf("testInfo.attach('production-release-witness.json'");

    expect(beforeDirect).toBeGreaterThan(-1);
    expect(beforePublic).toBeGreaterThan(beforeDirect);
    expect(browserJourney).toBeGreaterThan(beforePublic);
    expect(afterDirect).toBeGreaterThan(browserJourney);
    expect(afterPublic).toBeGreaterThan(afterDirect);
    expect(receipt).toBeGreaterThan(afterPublic);
    expect(witness).toContain('expect(body.gitSha).toBe(expectedReleaseSha)');
    expect(witness).toContain('directWorkerGitShaBefore');
    expect(witness).toContain('publicProxyGitShaBefore');
    expect(witness).toContain('directWorkerGitShaAfter');
    expect(witness).toContain('publicProxyGitShaAfter');
    expect(witness).toContain('production-release-witness.png');
  });

  it('offers a manual current-main witness without deploy or publication authority', () => {
    expect(manualWitnessWorkflow).toContain('workflow_dispatch:');
    expect(manualWitnessWorkflow).toContain('contents: read');
    expect(manualWitnessWorkflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(manualWitnessWorkflow).toContain('ref: ${{ github.sha }}');
    expect(manualWitnessWorkflow).toContain(
      'EXPECTED_RELEASE_SHA: ${{ inputs.expected_sha || github.sha }}',
    );
    expect(manualWitnessWorkflow).toContain('test "$EXPECTED_RELEASE_SHA" = "$GITHUB_SHA"');
    expect(manualWitnessWorkflow).toContain(
      'npx playwright test e2e/production-release-sha.spec.ts --reporter=list',
    );
    expect(manualWitnessWorkflow).not.toContain('PUBLISH_ALLOWED');
    expect(manualWitnessWorkflow).not.toContain('secrets.');
    expect(manualWitnessWorkflow).not.toContain('wrangler deploy');
    expect(manualWitnessWorkflow).not.toContain('cloudflare/pages-action');
    expect(manualWitnessWorkflow).not.toContain('ZAPIER');
    expect(manualWitnessWorkflow).not.toContain('POSTIZ');
  });
});

describe('manual witness live-main freshness', () => {
  it('rechecks the provider main ref immediately before and after browser proof', () => {
    const step = manualWitnessWorkflow.slice(
      manualWitnessWorkflow.indexOf('- name: Prove Worker, public proxy, and browser share current-main SHA'),
      manualWitnessWorkflow.indexOf('- name: Upload production release witness evidence'),
    );
    const probe = `gh api --method GET "repos/$GITHUB_REPOSITORY/git/ref/heads/main" --jq '.object.sha'`;
    expect(step).toContain('GH_TOKEN: ${{ github.token }}');
    expect(step).toContain(probe);
    const before = step.indexOf('assert_live_main before-browser');
    const browser = step.indexOf('npx playwright test e2e/production-release-sha.spec.ts --reporter=list');
    const after = step.indexOf('assert_live_main after-browser');
    expect(before).toBeGreaterThan(-1);
    expect(browser).toBeGreaterThan(before);
    expect(after).toBeGreaterThan(browser);
    expect(step).toContain('test "$live_main" = "$EXPECTED_RELEASE_SHA"');
    expect(step).toContain('set -euo pipefail');
  });
});

describe('manual exact-SHA production witness', () => {
  it('is current-main only, read-only, secretless, and non-deploying', () => {
    expect(manualWitnessWorkflow).toContain('workflow_dispatch:');
    expect(manualWitnessWorkflow).toContain('contents: read');
    expect(manualWitnessWorkflow).toContain("if: github.ref == 'refs/heads/main'");
    expect(manualWitnessWorkflow).toContain('EXPECTED_RELEASE_SHA: ${{ inputs.expected_sha || github.sha }}');
    expect(manualWitnessWorkflow).toContain('test "$EXPECTED_RELEASE_SHA" = "$GITHUB_SHA"');
    expect(manualWitnessWorkflow).toContain('npx playwright test e2e/production-release-sha.spec.ts --reporter=list');
    expect(manualWitnessWorkflow).not.toContain('PUBLISH_ALLOWED');
    expect(manualWitnessWorkflow).not.toContain('secrets.');
    expect(manualWitnessWorkflow).not.toContain('wrangler deploy');
    expect(manualWitnessWorkflow).not.toContain('ZAPIER');
    expect(manualWitnessWorkflow).not.toContain('POSTIZ');
  });

  it('resolves optional pins consistently and rejects mismatched dispatch identity', () => {
    expect(manualWitnessWorkflow).toMatch(/expected_sha:\n[^\n]+\n\s+required: false/);
    expect(manualWitnessWorkflow).toContain('group: exact-sha-production-witness-${{ inputs.expected_sha || github.sha }}');
    expect(manualWitnessWorkflow).toContain('name: manual-production-release-witness-${{ inputs.expected_sha || github.sha }}');
    const guard = manualWitnessWorkflow.split('      - name: Bind requested release identity to current main\n')[1]
      ?.split('\n      - name: Set up Node')[0]
      ?.split('        run: |\n')[1]?.trimEnd()
      .split('\n').map((line) => line.replace(/^ {10}/, '')).join('\n');
    expect(guard).toBeTruthy();
    const sha = 'a'.repeat(40);
    const other = 'b'.repeat(40);
    const cases = [
      { pin: '', ref: 'refs/heads/main', checkout: sha, status: 0 },
      { pin: sha, ref: 'refs/heads/main', checkout: sha, status: 0 },
      { pin: other, ref: 'refs/heads/main', checkout: sha, status: 1 },
      { pin: '', ref: 'refs/heads/feature', checkout: sha, status: 1 },
      { pin: 'bad', ref: 'refs/heads/main', checkout: sha, status: 1 },
      { pin: '', ref: 'refs/heads/main', checkout: other, status: 1 },
    ];
    for (const fixture of cases) {
      const result = spawnSync('bash', ['-c', 'git() { printf "%s\\n" "$FIXTURE_HEAD"; }\n' + (guard ?? '')], {
        env: { ...process.env, EXPECTED_RELEASE_SHA: fixture.pin || sha, GITHUB_SHA: sha,
          GITHUB_REF: fixture.ref, FIXTURE_HEAD: fixture.checkout },
        encoding: 'utf8',
      });
      expect(result.status).toBe(fixture.status);
    }
  });

  it('rechecks live main before and after the browser witness', () => {
    const step = manualWitnessWorkflow.slice(
      manualWitnessWorkflow.indexOf('- name: Prove Worker, public proxy, and browser share current-main SHA'),
      manualWitnessWorkflow.indexOf('- name: Upload production release witness evidence'),
    );
    expect(step).toContain('GH_TOKEN: ${{ github.token }}');
    expect(step).toContain('gh api --method GET "repos/$GITHUB_REPOSITORY/git/ref/heads/main"');
    const before = step.indexOf('assert_live_main before-browser');
    const browser = step.indexOf('npx playwright test e2e/production-release-sha.spec.ts --reporter=list');
    const after = step.indexOf('assert_live_main after-browser');
    expect(before).toBeGreaterThan(-1);
    expect(browser).toBeGreaterThan(before);
    expect(after).toBeGreaterThan(browser);
    expect(step).toContain('test "$live_main" = "$EXPECTED_RELEASE_SHA"');
  });
});
