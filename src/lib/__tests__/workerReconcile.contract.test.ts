import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(
  new URL('../../../.github/workflows/worker-reconcile.yml', import.meta.url),
  'utf8',
);
const tokenVerifier = readFileSync(
  new URL('../../../scripts/verify-cloudflare-token.sh', import.meta.url),
  'utf8',
);

describe('canonical Worker reconcile credential preflight contract', () => {
  it('binds the production reconcile to the canonical Cloudflare deploy token', () => {
    expect(workflow).toContain('environment: production');
    expect(workflow).toContain('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}');
    expect(workflow).toContain('wrangler secret put FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON');
    expect(workflow).toContain('--config wrangler.worker.toml');
    expect(workflow).toContain('apiToken: ${{ secrets.CLOUDFLARE_API_TOKEN }}');
  });

  it('probes the repository Actions secret without an environment before production deployment', () => {
    const probeStart = workflow.indexOf('  repository-secret-probe:');
    const authorityStart = workflow.indexOf('  authority-gate:');
    const probe = workflow.slice(probeStart, authorityStart);
    expect(probeStart).toBeGreaterThanOrEqual(0);
    expect(authorityStart).toBeGreaterThan(probeStart);
    expect(probe).toContain('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}');
    expect(probe).toContain('bash scripts/verify-cloudflare-token.sh');
    expect(probe).not.toContain('environment:');
    expect(workflow).toContain('needs: [authority-gate, repository-secret-probe]');
    expect(tokenVerifier).toContain('does not identify the secret scope');
    expect(tokenVerifier).toContain('Compare the no-environment repository-secret probe');
    expect(tokenVerifier).not.toContain('overrides the repository secret.');
  });

  it('fails closed on malformed token shape before Wrangler mutation without printing the token', () => {
    expect(workflow).toContain("token = os.environ.get('CLOUDFLARE_API_TOKEN', '')");
    expect(workflow).toContain("token.encode('ascii')");
    expect(workflow).toContain('contains non-ASCII characters and cannot be used as an HTTP Authorization value');
    expect(workflow).toContain('contains whitespace or non-printable characters');
    expect(workflow).toContain('The repository Actions secret is a valid source');
    expect(workflow).toContain('this error does not establish secret scope');
    expect(workflow).toContain('only if one is configured');
    expect(workflow).toContain('do not silently trim, rotate, expose, or bypass validation');
    expect(workflow).toContain('without a Bearer prefix');
    expect(workflow).toContain('without a NAME=value wrapper');
    expect(workflow).toContain('without wrapping quotes');
    expect(workflow).toContain('The token value was not printed.');
    expect(workflow).not.toContain('echo "$CLOUDFLARE_API_TOKEN"');
    expect(workflow).not.toContain('print(token)');
  });

  it('fails closed on absent provider-held secrets before any Worker mutation', () => {
    const reconcileGate = workflow.indexOf('  authority-gate:');
    const preflight = workflow.indexOf('- name: Verify provider-held Worker secret names before reconciliation');
    const authorityReceipt = workflow.indexOf('- name: Record bounded authority receipt');
    const deployJob = workflow.indexOf('  worker-deploy:');
    const firstMutation = workflow.indexOf('- name: Force publication grant disabled on canonical Worker');
    expect(reconcileGate).toBeGreaterThanOrEqual(0);
    expect(preflight).toBeGreaterThan(reconcileGate);
    expect(authorityReceipt).toBeGreaterThan(preflight);
    expect(deployJob).toBeGreaterThan(authorityReceipt);
    expect(firstMutation).toBeGreaterThan(deployJob);

    const preflightStep = workflow.slice(preflight, authorityReceipt);
    expect(preflightStep).toContain('npx --yes wrangler@4.110.0 secret list');
    expect(preflightStep).toContain('--config wrangler.worker.toml');
    expect(preflightStep).toContain('--format json');
    expect(preflightStep).toContain("names = config.get('secrets', {}).get('required')");
    expect(preflightStep).toContain("workflow_written = {'FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON'}");
    expect(preflightStep).toContain('len(set(names)) != len(names)');
    expect(preflightStep).toContain('required = set(names) - workflow_written');
    expect(preflightStep).toContain('missing = sorted(required - present)');
    expect(preflightStep).toContain('contains_stale_cf_api_token(config)');
    expect(preflightStep).toContain("if not isinstance(observed, list)");
    expect(preflightStep).toContain('node scripts/verify-worker-binding-types.mjs');
    expect(preflightStep).toContain('sys.exit(1)');
    expect(preflightStep).not.toContain('wrangler secret get');
    expect(preflightStep).not.toContain('wrangler secret put');
  });

  it('explains exhausted live proof safely without weakening exact-head validation', () => {
    expect(workflow).toContain('for attempt in $(seq 1 24); do');
    expect(workflow).toContain('Runtime proof diagnostics (last attempt): health_http=');
    expect(workflow).toContain('version_http=$version_http');
    expect(workflow).toContain('health_service_header=$health_service_header');
    expect(workflow).toContain('version_service_header=$version_service_header');
    expect(workflow).toContain('live_sha=$live_sha expected_sha=$EXPECTED_HEAD_SHA');
    expect(workflow).toContain('grant_contract=$grant_contract');
    expect(workflow).toContain('if [[ ! "$live_sha" =~ ^[0-9a-f]{40}$ ]]');
    expect(workflow).not.toContain('echo "$candidate_version"');
    expect(workflow).not.toContain('echo "$candidate_health"');
    expect(workflow).toContain('api.foundercontrolroom.org did not prove canonical service identity and exact deployed SHA');
  });

  it('preserves exact-head authority and the existing runtime proof boundary', () => {
    expect(workflow).toContain('test "$CURRENT_MAIN_SHA" = "$EXPECTED_HEAD_SHA"');
    expect(workflow).toContain('needs: [authority-gate, repository-secret-probe]');
    expect(workflow).toContain('needs: worker-deploy');
    expect(workflow).toContain('api.foundercontrolroom.org did not prove canonical service identity and exact deployed SHA');
    expect(workflow).toContain('.founderSignalAutomationGrant.configured == true');
    expect(workflow).toContain('.founderSignalAutomationGrant.enabled == false');
  });

  it('fails closed on missing provider-held Worker secret bindings before any mutation', () => {
    // Current main owns the canonical reconcile secret-name preflight; this PR's
    // contract binds that step rather than a parallel duplicate preflight.
    const authority = workflow.slice(workflow.indexOf('  authority-gate:'), workflow.indexOf('  worker-deploy:'));
    const secretPreflight = authority.indexOf('- name: Verify provider-held Worker secret names before reconciliation');
    const authorityReceipt = authority.indexOf('- name: Record bounded authority receipt');
    const reconcileMutation = workflow.indexOf('  worker-deploy:');

    expect(secretPreflight).toBeGreaterThanOrEqual(0);
    expect(authorityReceipt).toBeGreaterThan(secretPreflight);
    expect(reconcileMutation).toBeGreaterThan(workflow.indexOf('  authority-gate:'));
    expect(authority).toContain('npx --yes wrangler@4.110.0 secret list');
    expect(authority).toContain('--config wrangler.worker.toml');
    expect(authority).toContain('--format json');
    expect(authority).toContain("workflow_written = {'FOUNDER_SIGNAL_AUTOMATION_GRANT_JSON'}");
    expect(authority).toContain('required = set(names) - workflow_written');
    expect(authority).toContain('missing = sorted(required - present)');
    expect(authority).not.toContain('wrangler secret get');
    expect(authority).not.toContain("entry.get('value')");
  });
});

describe('protected Worker reconcile preserves exact provider-active witness', () => {
  it('tags the explicitly approved deployment and verifies active 100% provider version before runtime proof', () => {
    const deploy = workflow.indexOf('command: deploy --config wrangler.worker.toml');
    const readback = workflow.indexOf('- name: Read back active Worker version tag (fail closed)');
    const runtime = workflow.indexOf('  runtime-proof:');
    expect(workflow).toContain('command: deploy --config wrangler.worker.toml --var GIT_SHA:${{ inputs.expected_head_sha }} --tag ${{ inputs.expected_head_sha }} --message fcr-reconcile-run-${{ github.run_id }}.${{ github.run_attempt }}');
    expect(readback).toBeGreaterThan(deploy);
    expect(runtime).toBeGreaterThan(readback);
    const step = workflow.slice(readback, runtime);
    expect(step).toContain('node scripts/worker-deployment-version-tag.mjs active-version');
    expect(step).toContain('node scripts/worker-deployment-version-tag.mjs verify');
    expect(step).toContain('EXPECTED_HEAD_SHA: ${{ inputs.expected_head_sha }}');
    expect(step).not.toMatch(/continue-on-error|secret (put|bulk|delete)|versions (upload|deploy)/);
    expect(workflow).toContain('needs: worker-deploy');
  });
});
