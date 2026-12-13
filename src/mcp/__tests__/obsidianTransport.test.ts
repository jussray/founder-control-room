import { afterEach, describe, expect, it, vi } from "vitest";
import { McpHttpClient } from "../client.js";
import { DEFAULT_MCP_SERVERS } from "../defaultRegistry.js";

const server = DEFAULT_MCP_SERVERS.find((entry) => entry.id === "obsidian-approved-knowledge");
if (!server) throw new Error("Obsidian approved-knowledge server missing");
const localEnv: NodeJS.ProcessEnv = {
  NODE_ENV: "development",
  MCP_OBSIDIAN_BRAIN_URL: "http://127.0.0.1:8789/mcp",
  JUSS_BRAIN_READ_TOKEN: "synthetic-" + "x".repeat(42),
};

afterEach(() => { vi.unstubAllGlobals(); });

describe("Obsidian approved-knowledge transport boundary", () => {
  it("refuses redirects on the exact local endpoint", async () => {
    const fetchMock = vi.fn((...args: Parameters<typeof fetch>) => {
      void args;
      return Promise.reject(new Error("synthetic transport"));
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(new McpHttpClient(server, localEnv).initialize()).rejects.toThrow("synthetic transport");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(localEnv.MCP_OBSIDIAN_BRAIN_URL);
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe("error");
  });

  it("blocks nonlocal or unauthorized requests before contacting a server", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const overrides of [
      { NODE_ENV: "production" },
      { JUSS_BRAIN_READ_TOKEN: "" },
      { MCP_OBSIDIAN_BRAIN_URL: "https://example.invalid/mcp" },
    ]) {
      await expect(new McpHttpClient(server, { ...localEnv, ...overrides }).initialize())
        .rejects.toThrow("requires exact local development endpoint");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
