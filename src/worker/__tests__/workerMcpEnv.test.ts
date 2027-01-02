import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { workerMcpEnv } from '../workerMcpEnv.js';
import { McpRegistry } from '../../mcp/registry.js';
test('uses explicit worker bindings without ambient environment', () => {
  assert.deepEqual(workerMcpEnv({ MCP_GITHUB_URL: 'https://github.example/mcp', MCP_GITHUB_TOKEN: 'test-only', MCP_EXA_URL: 'https://exa.example/mcp', MCP_EXA_API_KEY: 'test-only' }), { NODE_ENV: 'production', MCP_GITHUB_URL: 'https://github.example/mcp', MCP_GITHUB_TOKEN: 'test-only', MCP_EXA_URL: 'https://exa.example/mcp', MCP_EXA_API_KEY: 'test-only' });
});
test('does not substitute unrelated or ambient credentials', () => {
  const env = workerMcpEnv({ GITHUB_TOKEN: 'unrelated', SUPABASE_SERVICE_ROLE_KEY: 'unrelated', MCP_GITHUB_URL: '   ' });
  assert.deepEqual(env, { NODE_ENV: 'production' });
});
test('retains only nonempty allowlisted string bindings', () => {
  assert.deepEqual(workerMcpEnv({ MCP_GITHUB_URL: 42, MCP_EXA_URL: ' https://exa.example/mcp ', MCP_REQUEST_TIMEOUT_MS: '5000' }), { NODE_ENV: 'production', MCP_EXA_URL: 'https://exa.example/mcp', MCP_REQUEST_TIMEOUT_MS: '5000' });
});

// Both scheduled MCP entrypoints must receive explicit Worker bindings.
test('wires scoped bindings into both scheduled MCP discovery paths', () => {
  const source = readFileSync(new URL('../cf-entry.ts', import.meta.url), 'utf8');
  assert.match(source, /runExternalUseHourlyCycle\(new Date\(\), \(env as unknown as ControlRoomWorkerEnv\)\.FCR_EMAIL, workerMcpEnv\(env\), workerSupabase\)/);
  assert.match(source, /const workerMcpHub = new McpHub\(undefined, workerMcpEnv\(env\), workerSupabase\)/);
  assert.match(source, /runPublicCoverageWatchCycle\(new Date\(\), workerMcpHub, workerSupabase\)/);
  assert.match(source, /runAiProviderChangeWatchCycle\(env as ControlRoomWorkerEnv, new Date\(\), workerMcpHub\)/);
  assert.match(source, /runFirecrawlMonitorCycle\(\{[\s\S]*?env: env as unknown as[\s\S]*?store: firecrawlEventStore\(workerSupabase\)/);
  assert.doesNotMatch(source, /env: process\.env/);
  assert.doesNotMatch(source, /firecrawlEventStore\(supabase\)/);
  assert.match(source, /import\('\.\.\/mcp\/hub\.js'\)/);
});

test('passes the Worker-bound Supabase client through external-use persistence', () => {
  const source = readFileSync(new URL('../cf-entry.ts', import.meta.url), 'utf8');
  const service = readFileSync(new URL('../../external-use/service.ts', import.meta.url), 'utf8');
  assert.match(source, /runExternalUseHourlyCycle\(new Date\(\), \(env as unknown as ControlRoomWorkerEnv\)\.FCR_EMAIL, workerMcpEnv\(env\), workerSupabase\)/);
  assert.match(service, /export async function runExternalUseHourlyCycle\([\s\S]*?client: SupabaseClient = supabase/);
  assert.match(service, /runExternalUseDiscoveryCycle\(mcpEnv \? new McpHub\(undefined, mcpEnv, client\) : undefined, client\)/);
  assert.match(service, /reserveDigest\(now, client\)/);
  assert.match(service, /digestItems\(client\)/);
  const hourly = service.slice(service.indexOf('export async function runExternalUseHourlyCycle'));
  assert.doesNotMatch(hourly, /await supabase/);
  const discovery = service.slice(service.indexOf('export async function runExternalUseDiscoveryCycle'), service.indexOf('function hourStart'));
  assert.match(discovery, /projectUuid\(target, client\)/);
  assert.match(discovery, /persistCandidates\(target, candidates, expectedProjectId, client\)/);
  assert.doesNotMatch(discovery, /await supabase/);
});

test('declares optional Exa authentication through the Worker binding allowlist', () => {
  assert.equal(new McpRegistry().get('exa').authTokenEnv, 'MCP_EXA_API_KEY');
});
