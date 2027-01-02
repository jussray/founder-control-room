import { describe, expect, it } from "vitest";
import { DEFAULT_MCP_SERVERS } from "../defaultRegistry.js";
import { McpRegistry } from "../registry.js";
import {
  evaluateMcpPolicy,
  inferToolRisk,
  matchesToolPattern,
} from "../policy.js";

const github = DEFAULT_MCP_SERVERS.find((server) => server.id === "github");
if (!github) throw new Error("GitHub MCP definition missing");

const configuredEnv = {
  NODE_ENV: "development",
  MCP_GITHUB_URL: "https://mcp.example.test/github",
} as NodeJS.ProcessEnv;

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

  it("requires Exa authentication before reporting it configured or allowing discovery", () => {
    const exa = DEFAULT_MCP_SERVERS.find((server) => server.id === "exa");
    if (!exa) throw new Error("Exa MCP definition missing");
    const missingCredential = {
      NODE_ENV: "production",
      MCP_EXA_URL: "https://mcp.exa.ai/mcp",
    } as NodeJS.ProcessEnv;
    const registry = new McpRegistry();

    expect(registry.isConfigured("exa", missingCredential)).toBe(false);
    expect(registry.publicView(missingCredential).find((server) => server.id === "exa")?.configured).toBe(false);
    expect(evaluateMcpPolicy({
      server: exa,
      projectId: "founder-control-room",
      toolName: "deep_search_exa",
      env: missingCredential,
    })).toMatchObject({
      decision: "deny",
      reason: "Server credential MCP_EXA_API_KEY is not configured.",
    });

    const authenticated = { ...missingCredential, MCP_EXA_API_KEY: "test-only-key" };
    expect(registry.isConfigured("exa", authenticated)).toBe(true);
    expect(evaluateMcpPolicy({
      server: exa,
      projectId: "founder-control-room",
      toolName: "deep_search_exa",
      env: authenticated,
    })).toMatchObject({ decision: "allow", risk: "read" });
  });

  it.each([
    "charge_customer",
    "create_payment_intent",
    "capture_payment",
    "transfer_funds",
    "refund_payment",
    "create_invoice",
    "send_invoice",
    "create_checkout_session",
    "cancel_subscription",
    "authorize_payment",
    "send_payment",
    "initiate_transfer",
    "payout",
    "payment_intent.confirm",
    "payment_method.attach",
    "payment_method.detach",
    "subscription.renew",
    "set_default_payment_method",
    "add_payment_method",
    "remove_payment_method",
    "bank.transfer",
    "wallet.transfer",
    "bank_account.verify",
    "card.update",
  ])("permanently denies money movement tool %s", (toolName) => {
    const permissive = { ...github, allowedToolPatterns: ["*"], deniedToolPatterns: [] };
    expect(evaluateMcpPolicy({
      server: permissive,
      projectId: "founder-control-room",
      toolName,
      tool: { name: toolName, annotations: { readOnlyHint: true } },
      env: configuredEnv,
    })).toMatchObject({
      decision: "deny",
      risk: "write",
      reason: "Money movement is permanently disabled; notify the founder instead.",
    });
  });

  it("keeps payment-status reads available without permitting money movement", () => {
    const permissive = { ...github, allowedToolPatterns: ["*"], deniedToolPatterns: [] };
    expect(evaluateMcpPolicy({
      server: permissive,
      projectId: "founder-control-room",
      toolName: "list_payment_events",
      env: configuredEnv,
    })).toMatchObject({ decision: "allow", risk: "read" });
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
