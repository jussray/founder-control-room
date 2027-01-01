const MCP_BINDINGS = [
  'MCP_GITHUB_URL', 'MCP_GITHUB_TOKEN', 'MCP_EXA_URL', 'MCP_EXA_API_KEY', 'MCP_REQUEST_TIMEOUT_MS',
] as const;

/** Keep scheduled external-use discovery bound to the Worker, not ambient process state. */
export function workerMcpEnv(bindings: object): Record<string, string> {
  const source = bindings as Record<string, unknown>;
  const result: Record<string, string> = { NODE_ENV: 'production' };
  for (const key of MCP_BINDINGS) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) result[key] = value.trim();
  }
  return result;
}
