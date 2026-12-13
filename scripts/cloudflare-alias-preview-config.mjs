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

// Branch-specific configuration may diverge from the shared template.
export function classifyAliasPreviewTrigger(preview, triggers) {
  const result = (state, reason) => ({ state, reason, canAuthorizeProviderMutation: false });
  if (!/^[0-9a-f]{32}$/.test(preview?.preview_id ?? '') || typeof preview?.branch !== 'string'
    || !preview.branch || typeof preview.auto_build !== 'boolean') return result('UNVERIFIED', 'MISSING_PREVIEW_IDENTITY');
  if (!preview.auto_build) return result('INACTIVE', 'AUTO_BUILD_DISABLED');
  if (!Array.isArray(triggers)) return result('UNVERIFIED', 'MISSING_TRIGGER_WITNESS');
  const active = triggers.filter(t => t && !t.deleted_on && !t.repo_connection?.deleted_on);
  if (active.length !== 1) return result('DRIFT', 'ACTIVE_TRIGGER_COUNT_MISMATCH');
  const t = active[0], repo = t.repo_connection;
  if (!repo || typeof t.external_script_id !== 'string' || !Array.isArray(t.branch_includes)) {
    return result('UNVERIFIED', 'INCOMPLETE_TRIGGER_IDENTITY');
  }
  if (t.external_script_id !== preview.preview_id || preview.branch === 'main' || /[*?\[\]]/.test(preview.branch)
    || t.branch_includes.length !== 1 || t.branch_includes[0] !== preview.branch
    || repo.provider_type !== 'github' || repo.provider_account_name !== 'jussray' || repo.repo_name !== 'founder-control-room') {
    return result('DRIFT', 'TRIGGER_SCOPE_MISMATCH');
  }
  if (typeof t.root_directory !== 'string' || typeof t.deploy_command !== 'string' || typeof t.build_command !== 'string') {
    return result('UNVERIFIED', 'INCOMPLETE_TRIGGER_CONFIG');
  }
  const valid = (t.root_directory === '/workers/juss-welcome-aliases' && t.deploy_command === 'npx wrangler preview')
    || (t.root_directory === '/' && t.deploy_command === 'npx wrangler preview --config workers/juss-welcome-aliases/wrangler.jsonc');
  return valid && t.build_command === '' ? result('MATCHED', 'CANONICAL_PREVIEW_TRIGGER') : result('DRIFT', 'PREVIEW_TRIGGER_COMMAND_OR_ROOT_MISMATCH');
}

export async function inspectAliasPreviewTriggers(listPage, readTriggers) {
  const counts = { MATCHED: 0, DRIFT: 0, UNVERIFIED: 0, INACTIVE: 0 };
  const exceptions = [];
  const seen = new Set();
  let complete = false;
  try {
    for (let page = 1; page <= 3; page++) {
      const previews = await listPage(page, 100);
      if (!Array.isArray(previews) || previews.length > 100) break;
      for (let i = 0; i < previews.length; i += 6) {
        const batch = await Promise.all(previews.slice(i, i + 6).map(async preview => {
          const id = /^[0-9a-f]{32}$/.test(preview?.preview_id ?? '') ? preview.preview_id : null;
          if (!id || seen.has(id)) return { previewId: id, state: 'UNVERIFIED', reason: 'DUPLICATE_OR_MISSING_PREVIEW_ID' };
          seen.add(id);
          let triggers = null;
          if (preview.auto_build === true) { try { triggers = await readTriggers(id); } catch { /* unknown witness */ } }
          return { previewId: id, ...classifyAliasPreviewTrigger(preview, triggers) };
        }));
        for (const row of batch) {
          counts[row.state]++;
          if (row.state === 'DRIFT' || row.state === 'UNVERIFIED') exceptions.push({ previewId: row.previewId, state: row.state, reason: row.reason });
        }
      }
      if (previews.length < 100) { complete = true; break; }
    }
  } catch { /* incomplete inventory is not a successful observation */ }
  const state = !complete || counts.UNVERIFIED ? 'UNVERIFIED' : counts.DRIFT ? 'DRIFT' : 'MATCHED';
  return { state, complete, counts, exceptions, canAuthorizeProviderMutation: false };
}
