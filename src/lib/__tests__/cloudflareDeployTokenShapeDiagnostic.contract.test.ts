import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(
  new URL('../../../.github/workflows/cloudflare-deploy-token-shape-diagnostic.yml', import.meta.url),
  'utf8',
);

describe('Cloudflare canonical deploy-token shape diagnostic', () => {
  it('is founder-bound, issue-bound, production-scoped, and exact-current-main only', () => {
    expect(workflow).toContain('github.event.issue.number == 247');
    expect(workflow).toContain('github.event.comment.user.id == 286642846');
    expect(workflow).toContain("github.event.comment.user.login == 'jussray'");
    expect(workflow).toContain(
      "startsWith(github.event.comment.body, '/diagnose-fcr-cloudflare-deploy-token ')",
    );
    expect(workflow).toContain('environment: production');
    expect(workflow).toContain(
      'Expected exactly: /diagnose-fcr-cloudflare-deploy-token <40-char-current-main-sha> <approval-reference>',
    );
    expect(workflow).toContain(
      'current_main="$(gh api "repos/${GITHUB_REPOSITORY}/git/ref/heads/main" --jq .object.sha)"',
    );
    expect(workflow).toContain('test "$current_main" = "$EXPECTED_MAIN_SHA"');
  });

  it('keeps the production credential scoped only to the shape-classification step', () => {
    expect(workflow).toContain(
      '      - name: Classify deploy-token shape without exposing secret material',
    );
    expect(workflow).toContain(
      '          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}',
    );
    expect(workflow).not.toMatch(
      /^    env:\n(?:.|\n)*CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/m,
    );
    expect(workflow).not.toContain('actions/checkout');
  });

  it('emits only non-reconstructable shape facts and never prints secret material', () => {
    for (const field of [
      'credentialType',
      'present',
      'hasBearerPrefix',
      'hasWhitespace',
      'hasLeadingOrTrailingWhitespace',
      'hasNonAscii',
      'hasAsciiControl',
      'hasWrappingQuote',
      'looksLikeAssignment',
      'headerSafe',
    ]) {
      expect(workflow).toContain(field);
    }

    expect(workflow).toContain("schema: 'fcr/cloudflare-deploy-token-shape@v1'");
    expect(workflow).toContain('providerAuthenticationAttempted: false');
    expect(workflow).toContain('providerMutationAttempted: false');
    expect(workflow).toContain('repositoryCodeExecutedWithSecret: true');
    expect(workflow).toContain('checkedOutRepositoryCodeExecutedWithSecret: false');
    expect(workflow).toContain('secretMaterialLogged: false');
    expect(workflow).toContain('reconstructableSecretMetadataLogged: false');

    expect(workflow).not.toContain('console.log(token)');
    expect(workflow).not.toContain('console.error(token)');
    expect(workflow).not.toContain('print(token)');
    expect(workflow).not.toContain('echo "$CLOUDFLARE_API_TOKEN"');
    expect(workflow).not.toContain('createHash');
    expect(workflow).not.toContain('sha256');
    expect(workflow).not.toContain('token.length}`');
  });

  it('rechecks exact main at the classification boundary without passing the Cloudflare token to gh', () => {
    const step = workflow.split('- name: Classify deploy-token shape without exposing secret material')[1]
      .split('- name: Retain secret-safe diagnostic receipt')[0];
    const guard = step.indexOf('env -u CLOUDFLARE_API_TOKEN gh api');
    const equality = step.indexOf('test "$current_main" = "$EXPECTED_MAIN_SHA"');
    const classify = step.indexOf('node --input-type=module');
    expect(guard).toBeGreaterThan(-1);
    expect(equality).toBeGreaterThan(guard);
    expect(classify).toBeGreaterThan(equality);
  });

  it('distinguishes non-ASCII characters from ASCII controls and rejects both', () => {
    const pattern = (name: string) => {
      const line = workflow.split('\n').find((line) => line.includes('const ' + name + ' = /'));
      if (!line) throw new Error('Missing diagnostic predicate');
      return new RegExp(line.split(' = /')[1].split('/.test(token)')[0]);
    };
    expect(pattern('hasNonAscii').test('\t')).toBe(false);
    expect(pattern('hasNonAscii').test('é')).toBe(true);
    expect(pattern('hasAsciiControl').test('\t')).toBe(true);
    expect(pattern('hasAsciiControl').test('\x7f')).toBe(true);
    expect(workflow).toContain('!hasAsciiControl &&');
  });

  it('cannot authenticate to or mutate Cloudflare', () => {
    expect(workflow).not.toContain('api.cloudflare.com');
    expect(workflow).not.toContain('wrangler');
    expect(workflow).not.toContain('curl ');
    expect(workflow).not.toContain('Authorization:');
    expect(workflow).not.toContain('Bearer ${');
    expect(workflow).not.toContain('secret put');
    expect(workflow).not.toContain('deploy --config');
  });

  it('retains a sanitized receipt even when the shape check fails closed', () => {
    expect(workflow).toContain('if (!headerSafe) process.exitCode = 1;');
    expect(workflow).toContain('      - name: Retain secret-safe diagnostic receipt');
    expect(workflow).toContain('        if: always()');
    expect(workflow).toContain(
      'uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02',
    );
    expect(workflow).toContain('artifacts/cloudflare-deploy-token-shape.json');
  });
});

describe('read-only Worker secret proof uses repository Actions credentials', () => {
  const runtimeProofWorkflow = readFileSync(
    new URL('../../../.github/workflows/openai-runtime-secret-proof.yml', import.meta.url),
    'utf8',
  );

  it('cannot shadow the repository Actions secret with a production environment override', () => {
    expect(runtimeProofWorkflow).not.toMatch(/^\s+environment:\s+production\s*$/m);
    expect(runtimeProofWorkflow).toContain('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}');
    expect(runtimeProofWorkflow).toContain('CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}');
  });

  it('retains fail-closed token validation before the read-only provider registry proof', () => {
    const credentialCheck = runtimeProofWorkflow.indexOf('node scripts/provider-credential-contract.mjs');
    const providerRead = runtimeProofWorkflow.indexOf('await readSecretRegistry(process.env)');
    expect(credentialCheck).toBeGreaterThanOrEqual(0);
    expect(providerRead).toBeGreaterThan(credentialCheck);
    expect(runtimeProofWorkflow).toContain("from './scripts/runtime-secret-registry-read.mjs'");
    const registry = readFileSync(new URL('../../../scripts/runtime-secret-registry-read.mjs', import.meta.url), 'utf8');
    expect(registry).toContain("method:'GET',redirect:'error'");
    expect(registry).toContain('/workers/scripts/founder-control-room/secrets');
    expect(runtimeProofWorkflow).not.toContain('wrangler secret put');
    expect(runtimeProofWorkflow).not.toContain('wrangler deploy');
  });
});

describe('dedicated Builds credential scope diagnostics', () => {
  const resolution = readFileSync(
    new URL('../../../.github/workflows/cloudflare-credential-resolution.yml', import.meta.url),
    'utf8',
  );

  it('separates repository resolution from production resolution and keeps both founder-bound', () => {
    const repository = resolution.split('  builds-repository-scope:\n')[1]?.split('  builds-production-scope:\n')[0] ?? '';
    const production = resolution.split('  builds-production-scope:\n')[1] ?? '';
    expect(repository).not.toContain('environment: production');
    expect(production).toContain('environment: production');
    for (const scope of [repository, production]) {
      expect(scope).toContain("github.actor_id == '286642846'");
      expect(scope).toContain("github.triggering_actor == 'jussray'");
      expect(scope).toContain("github.ref == 'refs/heads/main'");
      expect(scope).toContain('test "$current_main" = "$EXPECTED_MAIN_SHA"');
      expect(scope).toContain('FCR_CLOUDFLARE_BUILDS_USER_TOKEN: ${{ secrets.FCR_CLOUDFLARE_BUILDS_USER_TOKEN }}');
      expect(scope).not.toContain('actions/checkout');
      expect(scope).not.toContain('api.cloudflare.com');
      expect(scope).not.toContain('createHash');
      expect(scope).toContain('providerAuthenticationAttempted: false');
      expect(scope).toContain('providerMutationAttempted: false');
      expect(scope).toContain('effectiveSecretOrigin: "unobserved"');
    }
  });
});
