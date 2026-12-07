import { describe, expect, it } from "vitest";
import { DEFAULT_MCP_SERVERS } from "../defaultRegistry.js";
import {
  evaluateMcpPolicy,
  inferToolRisk,
  matchesToolPattern,
} from "../policy.js";

const github = DEFAULT_MCP_SERVERS.find((server) => server.id === "github");
if (!github) throw new Error("GitHub MCP definition missing");

const remoteDesktopCommander = DEFAULT_MCP_SERVERS.find(
  (server) => server.id === "remote-desktop-commander",
);
if (!remoteDesktopCommander) throw new Error("Remote Desktop Commander MCP definition missing");

const configuredEnv = {
  NODE_ENV: "development",
  MCP_GITHUB_URL: "https://mcp.example.test/github",
} as NodeJS.ProcessEnv;

describe("Remote Desktop Commander read-only boundary", () => {
  const env = {
    NODE_ENV: "development",
    MCP_REMOTE_DESKTOP_COMMANDER_URL: "https://mcp.desktopcommander.app/mcp",
    MCP_REMOTE_DESKTOP_COMMANDER_TOKEN: "oauth-access-token-test-only",
  } as NodeJS.ProcessEnv;

  it("registers only the FCR project and a bounded inspection allowlist", () => {
    expect(remoteDesktopCommander.enabledProjects).toEqual(["founder-control-room"]);
    expect(remoteDesktopCommander.authTokenEnv).toBe("MCP_REMOTE_DESKTOP_COMMANDER_TOKEN");
    expect(remoteDesktopCommander.allowedToolPatterns).toContain("list_directory");
    expect(remoteDesktopCommander.allowedToolPatterns).toContain("read_file");
    for (const tool of ["get_config", "stop_search", "list_sessions"]) {
      expect(remoteDesktopCommander.allowedToolPatterns).not.toContain(tool);
    }
    for (const tool of ["start_process", "write_file", "edit_block", "set_config_value", "shutdown"]) {
      expect(remoteDesktopCommander.allowedToolPatterns).not.toContain(tool);
    }
  });

  it("allows bounded read-only inspection and denies process execution or mutations", () => {
    expect(evaluateMcpPolicy({
      server: remoteDesktopCommander,
      projectId: "founder-control-room",
      toolName: "list_directory",
      env,
    })).toMatchObject({ decision: "allow", risk: "read" });

    for (const toolName of ["get_config", "stop_search", "list_sessions", "start_process", "write_file", "edit_block", "set_config_value", "shutdown"]) {
      expect(evaluateMcpPolicy({
        server: remoteDesktopCommander,
        projectId: "founder-control-room",
        toolName,
        env,
      })).toMatchObject({ decision: "deny" });
    }
  });

  it("fails closed without the OAuth bearer token or on another project", () => {
    expect(evaluateMcpPolicy({
      server: remoteDesktopCommander,
      projectId: "founder-control-room",
      toolName: "read_file",
      env: { ...env, MCP_REMOTE_DESKTOP_COMMANDER_TOKEN: "" },
    })).toMatchObject({ decision: "deny", reason: "Remote Desktop Commander OAuth bearer token is not configured." });
    expect(evaluateMcpPolicy({
      server: remoteDesktopCommander,
      projectId: "founder-control-room",
      toolName: "read_file",
      env: { ...env, MCP_REMOTE_DESKTOP_COMMANDER_URL: "https://example.test/mcp" },
    })).toMatchObject({ decision: "deny", reason: "Remote Desktop Commander must use its exact HTTPS MCP endpoint." });
    expect(evaluateMcpPolicy({
      server: remoteDesktopCommander,
      projectId: "sekret-bip",
      toolName: "read_file",
      env,
    })).toMatchObject({ decision: "deny" });
  });
});

describe("MCP Phase 1 policy", () => {
  it("matches wildcard tool patterns", () => {
    expect(matchesToolPattern("search_code", "search_*")).toBe(true);
    expect(matchesToolPattern("create_issue", "search_*")).toBe(false);
  });

  it("classifies exact mutation verbs without flagging innocent substrings", () => {
    expect(inferToolRisk("browser_type", "read")).toBe("write");
    expect(inferToolRisk("generate_typescript_types", "read")).toBe("read");
  });

  it("allows an allowlisted read tool for an active project", () => {
    expect(
      evaluateMcpPolicy({
        server: github,
        projectId: "sekret-bip",
        toolName: "search_code",
        env: configuredEnv,
      }),
    ).toMatchObject({ decision: "allow", risk: "read" });
  });

  it("never grants read access when fresh provider metadata raises risk", () => {
    for (const [annotations, risk] of [
      [{ readOnlyHint: false }, "write"],
      [{ destructiveHint: true }, "destructive"],
    ] as const) {
      expect(evaluateMcpPolicy({
        server: github, projectId: "sekret-bip", toolName: "search_code",
        tool: { name: "search_code", annotations }, env: configuredEnv,
      })).toMatchObject({ decision: "requires_approval", risk });
    }
  });

  it("never uses provider metadata to lower named risk", () => {
    expect(evaluateMcpPolicy({
      server: github, projectId: "sekret-bip", toolName: "create_pull_request",
      tool: { name: "create_pull_request", annotations: { readOnlyHint: true } },
      env: configuredEnv,
    })).toMatchObject({ decision: "deny", risk: "write" });
  });

  it("keeps ProofMode as a second read-only MCP instead of replacing GitHub", () => {
    const proofmode = DEFAULT_MCP_SERVERS.find((server) => server.id === "proofmode");
    if (!proofmode) throw new Error("ProofMode MCP definition missing");

    expect(github.id).toBe("github");
    expect(
      evaluateMcpPolicy({
        server: proofmode,
        projectId: "founder-control-room",
        toolName: "audit_repository",
        env: {
          NODE_ENV: "development",
          MCP_PROOFMODE_URL: "https://proofmode.example.test/mcp",
        },
      }),
    ).toMatchObject({ decision: "allow", risk: "read" });
    expect(
      evaluateMcpPolicy({
        server: proofmode,
        projectId: "founder-control-room",
        toolName: "create_issue",
        env: {
          NODE_ENV: "development",
          MCP_PROOFMODE_URL: "https://proofmode.example.test/mcp",
        },
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("keeps Componecat catalog context read-only and authority-bearing projects only", () => {
    const componecat = DEFAULT_MCP_SERVERS.find((server) => server.id === "componecat");
    if (!componecat) throw new Error("Componecat MCP definition missing");

    const env = {
      NODE_ENV: "development",
      MCP_COMPONECAT_URL: "https://app.componecat.ai/api/mcp",
      COMPONECAT_MCP_TOKEN: "test-only-token",
    } as NodeJS.ProcessEnv;

    expect(componecat.role).toBe("portfolio-architecture-context");
    expect(
      evaluateMcpPolicy({
        server: componecat,
        projectId: "founder-control-room",
        toolName: "search_catalog",
        env,
      }),
    ).toMatchObject({ decision: "allow", risk: "read" });
    expect(
      evaluateMcpPolicy({
        server: componecat,
        projectId: "founder-control-room",
        toolName: "update_component",
        env,
      }),
    ).toMatchObject({ decision: "deny" });
    expect(
      evaluateMcpPolicy({
        server: componecat,
        projectId: "sleepwealth-agent",
        toolName: "search_catalog",
        env,
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("uses the official Cloudflare API MCP and keeps generic execute blocked", () => {
    const cloudflareApi = DEFAULT_MCP_SERVERS.find(
      (server) => server.id === "cloudflare-api",
    );
    if (!cloudflareApi) throw new Error("Cloudflare API MCP definition missing");

    const env = {
      NODE_ENV: "development",
      MCP_CLOUDFLARE_API_URL: "https://mcp.cloudflare.com/mcp",
      FCR_CLOUDFLARE_MCP_READ_TOKEN: "test-only-token",
    } as NodeJS.ProcessEnv;

    expect(cloudflareApi.endpointEnv).toBe("MCP_CLOUDFLARE_API_URL");
    expect(cloudflareApi.authTokenEnv).toBe("FCR_CLOUDFLARE_MCP_READ_TOKEN");
    expect(
      DEFAULT_MCP_SERVERS.some((server) => server.id === "cloudflare-stack"),
    ).toBe(false);
    expect(
      evaluateMcpPolicy({
        server: cloudflareApi,
        projectId: "founder-control-room",
        toolName: "search",
        env,
      }),
    ).toMatchObject({ decision: "allow", risk: "read" });
    expect(
      evaluateMcpPolicy({
        server: cloudflareApi,
        projectId: "founder-control-room",
        toolName: "execute",
        env,
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("denies write tools even when the provider is configured", () => {
    expect(
      evaluateMcpPolicy({
        server: github,
        projectId: "sekret-bip",
        toolName: "create_pull_request",
        env: configuredEnv,
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("allows the explicitly read-only Supabase type generator in development", () => {
    const supabase = DEFAULT_MCP_SERVERS.find(
      (server) => server.id === "supabase-dev",
    );
    if (!supabase) throw new Error("Supabase development MCP definition missing");

    expect(
      evaluateMcpPolicy({
        server: supabase,
        projectId: "founder-control-room",
        toolName: "generate_typescript_types",
        env: {
          NODE_ENV: "development",
          MCP_SUPABASE_DEV_URL: "https://mcp.example.test/supabase",
        },
      }),
    ).toMatchObject({ decision: "allow", risk: "read" });
  });

  it("denies quarantined or unknown projects", () => {
    expect(
      evaluateMcpPolicy({
        server: github,
        projectId: "sekret-bip-demo",
        toolName: "search_code",
        env: configuredEnv,
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("fails closed when the endpoint is not configured", () => {
    expect(
      evaluateMcpPolicy({
        server: github,
        projectId: "sekret-bip",
        toolName: "search_code",
        env: { NODE_ENV: "development" },
      }),
    ).toMatchObject({ decision: "deny" });
  });

  it("disables development-only servers in production", () => {
    const supabase = DEFAULT_MCP_SERVERS.find(
      (server) => server.id === "supabase-dev",
    );
    if (!supabase) throw new Error("Supabase development MCP definition missing");

    expect(
      evaluateMcpPolicy({
        server: supabase,
        projectId: "founder-control-room",
        toolName: "list_tables",
        env: {
          NODE_ENV: "production",
          MCP_SUPABASE_DEV_URL: "https://mcp.example.test/supabase",
        },
      }),
    ).toMatchObject({ decision: "deny" });
  });
});
