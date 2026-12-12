import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { spawnSync } from 'node:child_process';

const files = ['.mcp.json', '.mcp.example.json', '.vscode/mcp.json', '.cursor/mcp.json', 'config/agent-fleet/opencode.jsonc', 'config/agent-fleet/windsurf-mcp_config.json', 'config/mcp-skill-routing.json', 'scripts/verify-mcp-config.mjs', 'docs/FIGMA_SOURCE_OF_TRUTH.md'];
function fixture(change) {
  const dir = mkdtempSync(join(tmpdir(), 'fcr-mcp-contract-'));
  try {
    for (const file of files) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      cpSync(file, join(dir, file));
    }
    cpSync('.agents/skills', join(dir, '.agents/skills'), { recursive: true });
    if (change) {
      const [file, edit] = change;
      const value = JSON.parse(readFileSync(join(dir, file), 'utf8'));
      edit(value);
      writeFileSync(join(dir, file), JSON.stringify(value));
    }
    return spawnSync(process.execPath, ['scripts/verify-mcp-config.mjs'], { cwd: dir, encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
test('coordinated configs and routes pass the exact MCP verifier', () => {
  const result = fixture();
  assert.equal(result.status, 0, result.stderr);
});
for (const [name, file, edit] of [
  ['unknown server', '.mcp.json', c => { c.mcpServers.unknown = { type: 'http', url: 'https://example.invalid' }; }],
  ['missing lockdown', '.mcp.json', c => { delete c.mcpServers.github.headers['X-MCP-Lockdown']; }],
  ['unpinned browser', '.mcp.example.json', c => { c.mcpServers.playwright.args = ['-y', '@playwright/mcp@latest']; }],
  ['broad metadata group', '.vscode/mcp.json', c => { c.servers['bright-data'].env.GROUPS = 'browser'; }],
  ['literal metadata credential', '.vscode/mcp.json', c => { c.servers['bright-data'].env.API_TOKEN = 'synthetic-test-value'; }],
  ['missing metadata routing', 'config/mcp-skill-routing.json', c => { delete c.servers['bright-data']; }],
  ['wrong Supabase scope', '.mcp.json', c => { c.mcpServers.supabase.url = 'https://mcp.supabase.com/mcp?project_ref=other&read_only=true&features=database,docs'; }],
]) {
  test('rejects ' + name, () => {
    const result = fixture([file, edit]);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /\[verify:mcp\]/);
  });
}
