import { ACTIVE_PROJECT_SLUGS } from "../config/portfolio.js";
import type {
  McpPolicyResult,
  McpRisk,
  McpServerDefinition,
  McpToolDefinition,
} from "./types.js";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchesToolPattern(toolName: string, pattern: string): boolean {
  const regex = new RegExp(
    `^${pattern.split("*").map(escapeRegExp).join(".*")}$`,
    "i",
  );
  return regex.test(toolName);
}

const DESTRUCTIVE_WORDS = new Set([
  "delete",
  "destroy",
  "drop",
  "purge",
  "remove",
  "rollback",
  "revoke",
]);
const MONEY_MOVEMENT_ACTIONS = new Set([
  "charge", "capture", "transfer", "payout", "refund", "withdraw",
  "pay", "purchase", "subscribe", "collect", "debit", "settle", "bill",
]);
const MONEY_MOVEMENT_TARGETS = new Set([
  "payment", "payments", "invoice", "invoices", "subscription", "subscriptions",
  "checkout", "billing", "wallet", "funds", "balance", "charge", "charges",
  "refund", "refunds", "payout", "payouts", "transfer", "bank", "card", "funding",
]);
const MONEY_MUTATION_WORDS = new Set([
  "create", "update", "write", "submit", "send", "start", "activate",
  "cancel", "process", "initiate", "issue", "authorize", "execute", "run",
  "charge", "capture", "transfer", "payout", "refund", "withdraw", "pay",
  "purchase", "subscribe", "collect", "debit", "settle", "bill", "confirm",
  "attach", "detach", "renew", "set", "add", "link", "remove", "delete",
  "enable", "disable", "change", "modify", "configure", "verify",
]);

const WRITE_WORDS = new Set([
  "create",
  "update",
  "write",
  "commit",
  "merge",
  "push",
  "publish",
  "deploy",
  "apply",
  "approve",
  "submit",
  "close",
  "reopen",
  "dispatch",
  "rerun",
  "cancel",
  "upload",
  "fill",
  "type",
  "click",
  "navigate",
]);

function toolNameTokens(toolName: string): string[] {
  return toolName
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isMoneyMovementTool(toolName: string): boolean {
  const tokens = toolNameTokens(toolName);
  if (!tokens.length) return false;
  return MONEY_MOVEMENT_ACTIONS.has(tokens[0]!)
    || (tokens.some((token) => MONEY_MUTATION_WORDS.has(token))
      && tokens.some((token) => MONEY_MOVEMENT_TARGETS.has(token)));
}

export function inferToolRisk(toolName: string, fallback: McpRisk): McpRisk {
  const tokens = toolNameTokens(toolName);
  if (tokens.some((word) => DESTRUCTIVE_WORDS.has(word))) {
    return "destructive";
  }
  if (tokens.some((word) => WRITE_WORDS.has(word))) {
    return "write";
  }
  return fallback;
}

export function inferAdvertisedToolRisk(
  tool: McpToolDefinition | undefined,
  fallback: McpRisk,
): McpRisk {
  // Provider hints can raise risk, never confer local authorization.
  if (!tool?.annotations || tool.annotations.readOnlyHint === true) return fallback;
  if (tool.annotations.destructiveHint === true) return "destructive";
  if (tool.annotations.readOnlyHint === false && fallback === "read") return "write";
  return fallback;
}

export function evaluateMcpPolicy(options: {
  server: McpServerDefinition;
  projectId: string;
  toolName: string;
  tool?: McpToolDefinition;
  env?: NodeJS.ProcessEnv;
}): McpPolicyResult {
  const { server, projectId, toolName, tool } = options;
  const env = options.env ?? process.env;
  const moneyMovement = isMoneyMovementTool(toolName);
  const risk: McpRisk = moneyMovement
    ? "write"
    : inferAdvertisedToolRisk(tool, inferToolRisk(toolName, server.defaultRisk));

  if (!ACTIVE_PROJECT_SLUGS.has(projectId)) {
    return {
      decision: "deny",
      risk,
      reason: "Project is not in the active portfolio registry.",
    };
  }
  if (!server.enabledProjects.includes(projectId)) {
    return {
      decision: "deny",
      risk,
      reason: "Server is not enabled for this project.",
    };
  }
  if (moneyMovement) {
    return {
      decision: "deny",
      risk,
      reason: "Money movement is permanently disabled; notify the founder instead.",
    };
  }
  if (!env[server.endpointEnv]?.trim()) {
    return {
      decision: "deny",
      risk,
      reason: `Server endpoint ${server.endpointEnv} is not configured.`,
    };
  }
  if (server.authTokenRequired && (!server.authTokenEnv || !env[server.authTokenEnv]?.trim())) {
    return {
      decision: "deny",
      risk,
      reason: `Server credential ${server.authTokenEnv ?? "required auth token"} is not configured.`,
    };
  }
  if (server.developmentOnly && env.NODE_ENV === "production") {
    return {
      decision: "deny",
      risk,
      reason: "Development-only MCP server is disabled in production.",
    };
  }
  // A configured endpoint alone must not turn the founder's local vault into a
  // network-accessible MCP source. Exact loopback + development + local secret
  // are required before even the read-only tools can be used.
  if (
    server.id === "obsidian-approved-knowledge" &&
    (
      env.NODE_ENV !== "development" ||
      env.MCP_OBSIDIAN_BRAIN_URL?.trim() !== "http://127.0.0.1:8789/mcp" ||
      (env.JUSS_BRAIN_READ_TOKEN?.trim().length ?? 0) < 32
    )
  ) {
    return {
      decision: "deny",
      risk,
      reason: "Obsidian knowledge MCP requires the exact local development endpoint and reader credential.",
    };
  }
  if (server.monthlyBudgetUsd > 0) {
    return {
      decision: "requires_approval",
      risk,
      reason: "Paid MCP capability requires explicit founder approval.",
    };
  }
  if (
    server.deniedToolPatterns.some((pattern) =>
      matchesToolPattern(toolName, pattern),
    )
  ) {
    return {
      decision: "deny",
      risk,
      reason: "Tool is explicitly denied by the server policy.",
    };
  }
  if (
    !server.allowedToolPatterns.some((pattern) =>
      matchesToolPattern(toolName, pattern),
    )
  ) {
    return {
      decision: "deny",
      risk,
      reason: "Tool is not on the Phase 1 allowlist.",
    };
  }
  if (risk !== "read") {
    return {
      decision: "requires_approval",
      risk,
      reason: "Phase 1 invokes read-only tools; mutations require a separately approved mission.",
    };
  }

  return {
    decision: "allow",
    risk,
    reason: "Read-only tool is allowed for this active project.",
  };
}
