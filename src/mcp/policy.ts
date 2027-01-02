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

const MONEY_DOMAIN_WORDS = new Set([
  "payment", "payments", "payment_intent", "payment_method", "payment_link",
  "invoice", "invoices", "billing", "subscription", "subscriptions", "checkout",
  "charge", "charges", "refund", "refunds", "payout", "payouts", "transfer",
  "debit", "withdrawal", "wallet", "bank", "fund", "funds", "price", "discount",
  "topup", "top_up", "money", "cash", "cashout", "pay", "payroll",
  "transaction", "transactions", "salary", "wage", "reimburse", "reimbursement",
  "reimbursements", "disburse", "disbursement", "remittance", "deposit", "credit",
  "purchase", "buy", "order", "bill", "spend", "settle", "settlement", "account",
  "subscribe",
]);
const MONEY_READ_VERBS = new Set([
  "get", "list", "read", "search", "inspect", "status", "verify", "audit",
  "view", "fetch", "retrieve", "show", "lookup", "check", "reconcile",
  "report", "summarize", "summary", "find", "preview", "balance", "history",
  "ledger", "receipt", "receipts", "statement", "statements",
]);
const MONEY_MUTATION_VERBS = new Set([
  "process", "issue", "schedule", "enable", "disable", "modify", "set",
  "send", "move", "capture", "authorize", "initiate", "execute", "settle",
  "release", "disburse", "reimburse", "redeem", "withdraw", "place",
  "subscribe", "renew", "activate", "collect",
]);
const HUMAN_DOMAIN_WORDS = new Set([
  "user", "users", "person", "people", "customer", "customers", "client", "clients",
  "employee", "employees", "worker", "workers", "candidate", "applicant", "student",
  "learner", "tenant", "patient", "guardian", "parent", "child", "member", "members",
  "account", "profile", "identity", "consent", "privacy", "personal", "safety", "eligibility",
  "employment", "housing", "education", "health", "access", "message", "messages",
  "email", "sms", "phone", "call", "contact", "notification", "recipient", "service",
]);
const HUMAN_READ_VERBS = new Set([
  "get", "list", "read", "search", "inspect", "status", "verify", "audit",
  "view", "fetch", "retrieve", "show", "lookup", "check", "report", "summarize",
  "summary", "find", "preview",
]);
const HUMAN_MUTATION_VERBS = new Set([
  "create", "update", "write", "set", "modify", "change", "delete", "destroy",
  "remove", "revoke", "grant", "deny", "approve", "reject", "suspend", "disable",
  "ban", "unban", "hire", "fire", "terminate", "discipline", "promote", "demote",
  "assign", "unassign", "enroll", "exclude", "select", "moderate", "disclose",
  "share", "consent", "record", "contact", "notify", "message", "send", "email",
  "call", "cancel", "close", "restrict", "publish", "invite", "kick", "block",
  "unblock",
]);

/**
 * Money-related tools are read-only only when their name explicitly describes
 * an observation. Ambiguous money tools fail closed. Provider readOnlyHint
 * metadata cannot override this local rule.
 */
export function isMoneyMovementToolName(toolName: string): boolean {
  const tokens = toolNameTokens(toolName);
  if (!tokens.some((word) => MONEY_DOMAIN_WORDS.has(word))) return false;
  // An account alone is not necessarily financial. Preserve the human-impact
  // denial for account mutations without a separate financial domain marker.
  if (tokens.includes("account") &&
    !tokens.some((word) => word !== "account" && MONEY_DOMAIN_WORDS.has(word)) &&
    tokens.some((word) => HUMAN_MUTATION_VERBS.has(word)) &&
    !tokens.some((word) => MONEY_MUTATION_VERBS.has(word) && !HUMAN_MUTATION_VERBS.has(word))) {
    return false;
  }
  if (tokens.some((word) => WRITE_WORDS.has(word) || MONEY_MUTATION_VERBS.has(word))) {
    return true;
  }
  return !tokens.some((word) => MONEY_READ_VERBS.has(word));
}

/**
 * Human-impact mutations and external contact stay with the founder.
 * Ambiguous tools touching a person's account, access, privacy, consent,
 * eligibility, safety, or communications fail closed. Explicit read-only
 * inspection remains available.
 */
function isHumanImpactToolName(toolName: string): boolean {
  const tokens = toolNameTokens(toolName);
  if (!tokens.some((word) => HUMAN_DOMAIN_WORDS.has(word))) return false;
  // Consent is the object of this explicitly observational operation, not a
  // consent mutation. All normal project, server, allowlist and risk gates remain.
  if (tokens.join("_") === "verify_guardian_consent_status") return false;
  if (tokens.some((word) =>
    WRITE_WORDS.has(word) || DESTRUCTIVE_WORDS.has(word) || HUMAN_MUTATION_VERBS.has(word)
  )) return true;
  return !tokens.some((word) => HUMAN_READ_VERBS.has(word));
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
  const risk = inferAdvertisedToolRisk(tool, inferToolRisk(toolName, server.defaultRisk));

  if (isMoneyMovementToolName(toolName)) {
    return {
      decision: "deny",
      risk: "write",
      reason: "Agent-initiated money movement is permanently prohibited.",
    };
  }

  if (isHumanImpactToolName(toolName)) {
    return {
      decision: "deny",
      risk: "write",
      reason: "Human-impact actions require the founder's decision and direct human execution.",
    };
  }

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
  if (!env[server.endpointEnv]?.trim()) {
    return {
      decision: "deny",
      risk,
      reason: `Server endpoint ${server.endpointEnv} is not configured.`,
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
