import { it as test } from 'vitest';
import assert from 'node:assert/strict';
import { workerMcpEnv } from '../workerMcpEnv.js';
test('uses explicit worker bindings without ambient environment', () => {
  assert.deepEqual(workerMcpEnv({ MCP_GITHUB_URL: 'https://github.example/mcp', MCP_GITHUB_TOKEN: 'test-only', MCP_EXA_URL: 'https://exa.example/mcp' }), { NODE_ENV: 'production', MCP_GITHUB_URL: 'https://github.example/mcp', MCP_GITHUB_TOKEN: 'test-only', MCP_EXA_URL: 'https://exa.example/mcp' });
});
test('does not substitute unrelated or ambient credentials', () => {
  const env = workerMcpEnv({ GITHUB_TOKEN: 'unrelated', SUPABASE_SERVICE_ROLE_KEY: 'unrelated', MCP_GITHUB_URL: '   ' });
  assert.deepEqual(env, { NODE_ENV: 'production' });
});
test('retains only nonempty allowlisted string bindings', () => {
  assert.deepEqual(workerMcpEnv({ MCP_GITHUB_URL: 42, MCP_EXA_URL: ' https://exa.example/mcp ', MCP_REQUEST_TIMEOUT_MS: '5000' }), { NODE_ENV: 'production', MCP_EXA_URL: 'https://exa.example/mcp', MCP_REQUEST_TIMEOUT_MS: '5000' });
});
