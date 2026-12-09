import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyAliasPreviewConfig } from '../scripts/cloudflare-alias-preview-config.mjs';

const fixture = (root = '/workers/juss-welcome-aliases', command = 'npx wrangler preview') => ({
  git_repository: { provider_type: 'github', provider_account_name: 'jussray', repo_name: 'founder-control-room', branch: 'main' },
  previews_enabled: true,
  previews_base_config: { root_directory: root, deploy_command: command, build_command: '' },
});

test('accepts the observed canonical nested preview root', () => {
  assert.equal(classifyAliasPreviewConfig(fixture()).state, 'MATCHED');
});
test('accepts the verified explicit config command at repository root', () => {
  assert.equal(classifyAliasPreviewConfig(fixture('/', 'npx wrangler preview --config workers/juss-welcome-aliases/wrangler.jsonc')).state, 'MATCHED');
});
test('rejects the missing Worker name recurrence', () => {
  assert.equal(classifyAliasPreviewConfig(fixture('/', 'npx wrangler preview')).state, 'DRIFT');
});
test('rejects an unsafe or unrelated command, wrong root and unexpected build hook', () => {
  for (const command of ['npx wrangler deploy', 'npx wrangler preview && echo extra', 'npx wrangler preview --config other.toml']) {
    assert.equal(classifyAliasPreviewConfig(fixture('/', command)).state, 'DRIFT');
  }
  assert.equal(classifyAliasPreviewConfig(fixture('/other')).state, 'DRIFT');
  const value = fixture(); value.previews_base_config.build_command = 'npm run other';
  assert.equal(classifyAliasPreviewConfig(value).state, 'DRIFT');
});
test('missing, disabled and mismatched identities cannot pass', () => {
  assert.equal(classifyAliasPreviewConfig(null).state, 'UNVERIFIED');
  const missing = fixture(); delete missing.previews_base_config;
  assert.equal(classifyAliasPreviewConfig(missing).state, 'UNVERIFIED');
  const disabled = fixture(); disabled.previews_enabled = false;
  assert.equal(classifyAliasPreviewConfig(disabled).state, 'DRIFT');
  const wrong = fixture(); wrong.git_repository.repo_name = 'other';
  assert.equal(classifyAliasPreviewConfig(wrong).state, 'DRIFT');
});
test('result never echoes arbitrary provider fields or grants mutation authority', () => {
  const result = classifyAliasPreviewConfig(fixture('/', 'synthetic-secret-value'));
  assert.equal(result.canAuthorizeProviderMutation, false);
  assert.equal(JSON.stringify(result).includes('synthetic-secret-value'), false);
});
