// Read-only desired-state comparison; never grants deployment authority.
export function classifyAliasPreviewConfig(settings) {
  const result = (state, reason) => ({ state, reason, canAuthorizeProviderMutation: false });
  const repo = settings?.git_repository;
  const preview = settings?.previews_base_config;
  if (!repo || !preview || typeof settings.previews_enabled !== 'boolean') {
    return result('UNVERIFIED', 'MISSING_PREVIEW_WITNESS');
  }
  if (repo.provider_type !== 'github' || repo.provider_account_name !== 'jussray'
    || repo.repo_name !== 'founder-control-room' || repo.branch !== 'main') {
    return result('DRIFT', 'REPOSITORY_IDENTITY_MISMATCH');
  }
  if (!settings.previews_enabled) return result('DRIFT', 'PREVIEWS_DISABLED');
  if (typeof preview.root_directory !== 'string' || typeof preview.deploy_command !== 'string'
    || typeof preview.build_command !== 'string') {
    return result('UNVERIFIED', 'INCOMPLETE_PREVIEW_WITNESS');
  }
  const command = preview.deploy_command.trim();
  const valid = (preview.root_directory === '/workers/juss-welcome-aliases' && command === 'npx wrangler preview')
    || (preview.root_directory === '/' && command === 'npx wrangler preview --config workers/juss-welcome-aliases/wrangler.jsonc');
  if (!valid || preview.build_command.trim() !== '') return result('DRIFT', 'PREVIEW_COMMAND_OR_ROOT_MISMATCH');
  return result('MATCHED', 'CANONICAL_PREVIEW_TEMPLATE');
}
