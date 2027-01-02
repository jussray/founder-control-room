import { describe, expect, it } from "vitest";
import { DEFAULT_MCP_SERVERS } from "../defaultRegistry.js";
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

  it("permanently denies money tools even when allowlisted and marked read-only by the provider", () => {
    const permissiveServer = {
      ...github,
      allowedToolPatterns: ["*"],
      deniedToolPatterns: [],
    };
    const actions = [
      "charge",
      "create_payment_intent",
      "capture_payment",
      "refund",
      "transfer_funds",
      "create_checkout_session",
      "send_invoice",
      "update_payment_method",
      "create_subscription",
      "activate_billing",
      "payout",
      "pay_invoice",
      "schedule_payment",
      "send_money",
      "move_money",
      "pay_user",
      "cash_out",
      "cashout",
      "release_funds",
      "initiate_refund",
      "execute_transfer",
      "run_payroll",
      "create_transaction",
      "reimburse_customer",
      "withdraw_account",
      "purchase_product",
      "buy_product",
      "place_order",
      "subscribe_user",
      "renew_subscription",
      "create_bill",
    ];

    for (const toolName of actions) {
      expect(evaluateMcpPolicy({
        server: permissiveServer,
        projectId: "sekret-bip",
        toolName,
        tool: { name: toolName, annotations: { readOnlyHint: true } },
        env: configuredEnv,
      })).toMatchObject({
        decision: "deny",
        risk: "write",
        reason: "Agent-initiated money movement is permanently prohibited.",
      });
    }
  });

  it("permanently denies human-impact tools even when allowlisted and marked read-only by the provider", () => {
    const permissiveServer = {
      ...github,
      allowedToolPatterns: ["*"],
      deniedToolPatterns: [],
    };
    const actions = [
      "disable_account", "suspend_user", "ban_user", "grant_access",
      "revoke_access", "approve_eligibility", "record_consent",
      "share_personal_data", "send_customer_message", "terminate_employee",
      "delete_user", "change_user_status",
    ];
    for (const toolName of actions) {
      expect(evaluateMcpPolicy({
        server: permissiveServer,
        projectId: "sekret-bip",
        toolName,
        tool: { name: toolName, annotations: { readOnlyHint: true } },
        env: configuredEnv,
      })).toMatchObject({
        decision: "deny",
        risk: "write",
        reason: "Human-impact actions require the founder's decision and direct human execution.",
      });
    }
  });

  it("keeps explicit read-only human and service-delivery evidence inspection available", () => {
    const permissiveServer = {
      ...github,
      allowedToolPatterns: ["*"],
      deniedToolPatterns: [],
    };
    for (const toolName of [
      "get_user", "list_customers", "get_account_status",
      "verify_guardian_consent_status", "check_service_delivery_status",
    ]) {
      expect(evaluateMcpPolicy({
        server: permissiveServer,
        projectId: "sekret-bip",
        toolName,
        tool: { name: toolName, annotations: { readOnlyHint: true } },
        env: configuredEnv,
      })).toMatchObject({ decision: "allow", risk: "read" });
    }
  });

  it("keeps explicit read-only payment and service evidence inspection available", () => {
    const permissiveServer = {
      ...github,
      allowedToolPatterns: ["*"],
      deniedToolPatterns: [],
    };
    for (const toolName of [
      "get_payment_intent",
      "list_invoices",
      "payment_status",
      "get_checkout_session",
      "refund_status",
      "reconcile_payment_receipts",
      "get_cash_balance",
      "get_money_report",
      "get_transaction_history",
      "list_payroll_records",
      "get_payment_receipt",
      "get_credit_score",
      "get_purchase_history",
      "get_order_status",
      "get_account_balance",
      "get_deposit_status",
      "get_bill_status",
    ]) {
      expect(evaluateMcpPolicy({
        server: permissiveServer,
        projectId: "sekret-bip",
        toolName,
        tool: { name: toolName, annotations: { readOnlyHint: true } },
        env: configuredEnv,
      })).toMatchObject({ decision: "allow", risk: "read" });
    }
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
