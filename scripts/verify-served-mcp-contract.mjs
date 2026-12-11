#!/usr/bin/env node

/**
 * Served MCP surface contract — cross-file wiring the per-route contracts
 * don't cover.
 *
 * `verify:mcp` covers the outbound `.mcp.json` client configuration.
 * `verify-remote-read-mcp-config.mjs` (also under `verify:mcp`) already pins
 * `remoteReadMcp.ts` content, `.env.example`, `wrangler.worker.toml`, and
 * `docs/MCP_STACK.md` for the /mcp and /mcp/read lanes. This script does not
 * repeat that coverage. It pins three things nothing else does:
 *
 *   1. The tool catalog and evidence contract in `externalTools.ts` and the
 *      shared secret-argument guard in `safety.ts` — invoked by /mcp and
 *      /mcp/read but never asserted on directly.
 *   2. That every served MCP mount point (POST /mcp, POST /mcp/read,
 *      POST /mcp/founder-signal-engine, POST /mcp/founder-signal-x-engagement)
 *      still carries its middleware in `mcp.ts` and `server.ts`. A route file
 *      can keep every internal invariant intact while a mount edit silently
 *      drops the auth middleware in front of it; nothing else checks that.
 *   3. The served discovery/initialize description stays truthful about the
 *      eleven baseline tools plus the separately authorized signed awareness read.
 *
 * Scope is deliberately narrow otherwise: it does not assert OAuth claim
 * handling or protocol-version literals. The external tool catalog is pinned
 * only where authority semantics matter: nine read/preview tools stay read-only,
 * while the checkpoint writer is a bounded internal persistence action and the peer relay is an external side effect with no
 * repository/provider mutation authority.
 */

import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relativePath) {
  return fs.readFileSync(path.join(root, relativePath), "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(`[verify:served-mcp] ${message}`);
}

const externalTools = read("src/mcp/externalTools.ts");
const safety = read("src/mcp/safety.ts");
const remoteReadMcp = read("src/http/routes/remoteReadMcp.ts");
const signalEngineMcp = read("src/http/routes/founderSignalEngineMcp.ts");
const xEngagementMcp = read("src/http/routes/xEngagementSignalMcp.ts");
const mcpRouter = read("src/http/routes/mcp.ts");
const mcpRateLimit = read("src/http/middleware/mcpRateLimit.ts");
const server = read("src/http/server.ts");
const runtimeProof = read(".github/workflows/prompt-workflow-router-runtime-proof.yml");
const secretsDoc = read("docs/SECRETS.md");

/* ---------- externalTools.ts: the tool catalog invoked by /mcp and /mcp/read ---------- */

const toolDefsMatch = externalTools.match(
  /export function externalMcpToolDefinitions\([^)]*\)[\s\S]*?\n}\n/,
);
assert(toolDefsMatch, "externalMcpToolDefinitions is missing");

assert(
  (externalTools.match(/^export function externalMcpToolDefinitions\(/gm) ?? []).length === 1,
  "external MCP source must contain exactly one catalog definition",
);
const receiptPattern = externalTools.match(/^const AUDIT_RECEIPT_ID_PATTERN = '([^'\n]+)';$/m);
assert(receiptPattern, "external MCP receipt UUID pattern must be a complete string literal");
const receiptRegex = new RegExp(receiptPattern[1]);
const validReceipt = "abcdefab-1111-4111-8111-111111111111";
assert(
  receiptRegex.test(validReceipt) &&
  receiptRegex.test(validReceipt.toUpperCase()) &&
  ["not-a-uuid", validReceipt + "x", "x" + validReceipt,
    "abcdefab-1111-3111-8111-111111111111",
    "abcdefab-1111-4111-7111-111111111111"].every(value => !receiptRegex.test(value)),
  "external MCP receipt pattern must enforce anchored UUIDv4 and variant bounds",
);

const toolDefsBody = toolDefsMatch[0];
assert(
  /const readAnnotations = \{[\s\S]{0,160}?readOnlyHint:\s*true/.test(toolDefsBody),
  "the shared read-tool annotation object must declare readOnlyHint: true",
);
assert(
  /const relayAnnotations = \{[\s\S]{0,200}?readOnlyHint:\s*false[\s\S]{0,160}?destructiveHint:\s*false[\s\S]{0,160}?idempotentHint:\s*false[\s\S]{0,160}?openWorldHint:\s*true/.test(toolDefsBody),
  "the peer relay annotation must truthfully declare a non-destructive external side effect",
);
const falseReadOnlyCount = (toolDefsBody.match(/readOnlyHint:\s*false/g) ?? []).length;
assert(
  falseReadOnlyCount === 2,
  `exactly two external MCP tool annotations must advertise readOnlyHint: false (found ${falseReadOnlyCount})`,
);
const declaredTools = [...toolDefsBody.matchAll(/^ {6}name:\s*'([^'\n]+)',\s*$/gm)];
const awarenessName = "fcr_events";
assert(
  declaredTools.length === 12 && new Set(declaredTools.map((tool) => tool[1])).size === 12,
  "external MCP source must declare 11 distinct baseline tools and one distinct optional awareness read",
);
const awarenessIndex = declaredTools.findIndex((tool) => tool[1] === awarenessName);
assert(awarenessIndex !== -1, "the only optional awareness tool must be fcr_events");
const awarenessDefinition = toolDefsBody.slice(
  declaredTools[awarenessIndex].index,
  declaredTools[awarenessIndex + 1]?.index,
);
assert(
  /annotations:\s*readAnnotations,/.test(awarenessDefinition),
  "fcr_events must use the exact shared read-only annotations",
);
assert(
  /externalMcpToolDefinitions\([^\n]*awarenessEnabled = false\)/.test(externalTools) &&
    externalTools.includes("name === 'fcr_events') return awarenessEnabled && projects?.has('founder-control-room') === true") &&
    externalTools.includes("toolAllowedForProjects(tool.name, allowedProjects, awarenessEnabled)") &&
    externalTools.includes("toolAllowedForProjects(value, allowedProjects, awarenessEnabled)") &&
    remoteReadMcp.includes("const awarenessEnabled = awarenessReadAuthorized(env, identity, allowedProjects)") &&
    remoteReadMcp.includes("externalMcpToolDefinitions(allowedProjects, awarenessEnabled)") &&
    remoteReadMcp.includes("isExternalMcpToolName(name, allowedProjects, awarenessEnabled)"),
  "fcr_events must stay hidden and non-callable by default and use the same OAuth/project gate",
);
const readAnnotationUses = (
  toolDefsBody.match(/annotations:\s*(?:readAnnotations|\{\s*\.\.\.readAnnotations)/g) ?? []
).length;
const relayAnnotationUses = (toolDefsBody.match(/annotations:\s*relayAnnotations/g) ?? []).length;
assert(
  readAnnotationUses === 10,
  `the nine baseline reads and optional fcr_events must derive from readAnnotations (found ${readAnnotationUses})`,
);
assert(
  ['fcr_list_task_checkpoints', 'fcr_get_task_checkpoint'].every(name =>
    toolDefsBody.includes(`name: '${name}'`)),
  "both shared-task discovery tools must remain in the guarded read-only MCP catalog",
);
assert(
  toolDefsBody.includes("name: 'fcr_save_task_checkpoint'") &&
    /annotations:\s*checkpointAnnotations/.test(toolDefsBody) &&
    /const checkpointAnnotations = \{[\s\S]{0,160}?readOnlyHint:\s*false/.test(toolDefsBody),
  "checkpoint persistence must remain a distinct non-read-only, non-destructive tool",
);
assert(
  relayAnnotationUses === 1 && /name:\s*'fcr_relay_operator'[\s\S]{0,1600}?annotations:\s*relayAnnotations/.test(toolDefsBody),
  "fcr_relay_operator must be the only tool using relayAnnotations",
);
assert(
  externalTools.includes("executionAllowed: false") &&
    externalTools.includes("founderApprovalGranted: false"),
  "every external MCP tool result must declare no execution authority and no founder approval",
);
assert(
  externalTools.includes("throw new Error('Requested project is outside this remote MCP grant')"),
  "a project outside the caller's grant must be refused, not silently substituted",
);
assert(
  externalTools.includes("rawArgumentsStored: false") &&
    externalTools.includes("rawResultStored: false"),
  "evidence receipts must not retain raw tool arguments or raw tool results",
);

/* ---------- remoteReadMcp.ts: served description must match the actual catalog ---------- */

assert(
  remoteReadMcp.includes('nine read/preview tools, one reference-only checkpoint write, plus one bounded peer-operator relay tool'),
  "modern server/discover must describe nine read/preview tools plus the bounded peer relay",
);
assert(
  remoteReadMcp.includes('The advertised tool catalog is narrowed to the server-held project grant; only tools returned by tools/list are callable.'),
  "legacy initialize must describe its grant-narrowed catalog and callable tool boundary",
);
assert(
  !remoteReadMcp.includes('six read/preview-only tools') &&
    !remoteReadMcp.includes('Six read/preview-only tools'),
  "served MCP must not regress to the stale read-only-only catalog description",
);

/* ---------- deployed runtime proof: founder HTTP auth != canonical MCP OAuth ---------- */

assert(
  runtimeProof.includes('FCR_OPERATOR_RELAY_OAUTH_TOKEN: ${{ secrets.FCR_OPERATOR_RELAY_OAUTH_TOKEN }}'),
  "operator relay runtime proof must use its dedicated canonical MCP OAuth token",
);
assert(
  !runtimeProof.includes('FCR_OPERATOR_RELAY_OAUTH_TOKEN: ${{ secrets.FCR_PLAYWRIGHT_FOUNDER_BEARER }}'),
  "operator relay runtime proof must not relabel the founder browser bearer as MCP OAuth authority",
);
const runtimeProofLines = runtimeProof.split("\n");
const runtimeProofJobStart = runtimeProofLines.indexOf("  playwright-runtime-proof:");
const runtimeProofJobEnd = runtimeProofLines.findIndex((line, index) =>
  index > runtimeProofJobStart && /^  [a-z0-9-]+:$/.test(line),
);
const runtimeProofJob = runtimeProofJobStart >= 0
  ? runtimeProofLines.slice(runtimeProofJobStart, runtimeProofJobEnd >= 0 ? runtimeProofJobEnd : undefined)
  : [];
assert(runtimeProofJob.length > 0, "operator relay runtime proof job must exist");
assert(
  runtimeProofJob.includes("    if: github.ref == 'refs/heads/main'") &&
    runtimeProofJob.includes("    environment: production"),
  "live OAuth proof must be restricted to trusted main and the protected production environment",
);
const runtimeProofJobEnvStart = runtimeProofJob.indexOf("    env:");
const runtimeProofJobStepsStart = runtimeProofJob.indexOf("    steps:");
const runtimeProofJobEnv = runtimeProofJob.slice(runtimeProofJobEnvStart, runtimeProofJobStepsStart);
assert(runtimeProofJobEnvStart >= 0 && runtimeProofJobStepsStart > runtimeProofJobEnvStart && !runtimeProofJobEnv.join("\n").includes("secrets."),
  "production credentials must not be exposed at job scope");
assert(
  runtimeProofLines.join("\n").includes([
    "      - name: Prove deployed prompt workflow router",
    "        env:",
    "          FCR_PLAYWRIGHT_FOUNDER_BEARER: ${{ secrets.FCR_PLAYWRIGHT_FOUNDER_BEARER }}",
  ].join("\n")) &&
    runtimeProofLines.join("\n").includes([
      "      - name: Prove exact deployed operator relay and provider receipt",
      "        env:",
      "          FCR_OPERATOR_RELAY_OAUTH_TOKEN: ${{ secrets.FCR_OPERATOR_RELAY_OAUTH_TOKEN }}",
    ].join("\n")),
  "founder and OAuth credentials must be scoped only to their respective Playwright steps",
);
// Required live proof must execute, not silently skip or accept another release.
const promptRuntimeSpec = read("e2e/builder-prompt-workflow-runtime.spec.ts");
assert(
  runtimeProof.includes("FCR_PROMPT_ROUTER_WITNESS_REQUIRED: 'true'") &&
    !runtimeProof.includes("--project=chromium") &&
    (runtimeProof.match(/--browser=chromium --trace=off --forbid-only/g) ?? []).length === 2,
  "live runtime proof must select Chromium, explicitly require execution and disable credential-bearing traces",
);
assert(
  promptRuntimeSpec.includes("test.skip(!witnessRequired,") &&
    promptRuntimeSpec.includes("expect(Boolean(founderBearer)") &&
    promptRuntimeSpec.includes("expect(Boolean(baseURL)") &&
    promptRuntimeSpec.includes("expect(versionBody.gitSha).toBe(expectedReleaseSha)"),
  "required founder witness must reject missing inputs and a different deployed SHA rather than skip",
);
assert(
  runtimeProof.includes("Validate trusted FCR production targets before exposing credentials") &&
    runtimeProofLines.some((line) => line.trim() === 'if (runtime.origin !== "https://api.foundercontrolroom.org" || runtime.pathname !== "/" || runtime.search || runtime.hash) {') &&
    runtimeProofLines.some((line) => line.trim() === 'if (publicSite.origin !== "https://foundercontrolroom.org" || publicSite.pathname !== "/" || publicSite.search || publicSite.hash) {') &&
    runtimeProof.includes("FCR production witness targets validated."),
  "live proof must validate fixed FCR production origins before loading credentials",
);
assert(
  secretsDoc.includes('| `FCR_OPERATOR_RELAY_OAUTH_TOKEN` | `prompt-workflow-router-runtime-proof.yml` |'),
  "docs/SECRETS.md must document the dedicated operator-relay OAuth proof token",
);
assert(
  remoteReadMcp.includes('research/propose/implement (semantic peer review is paused)') &&
    remoteReadMcp.includes('carries no mutation authority'),
  "served MCP must state the peer relay capability and authority ceiling truthfully",
);

assert(
  externalTools.includes("const RELAY_CAPABILITIES = new Set<RelayCapability>(['research', 'propose', 'implement'])") &&
  toolDefsBody.includes("enum: [...RELAY_CAPABILITIES]") &&
  externalTools.includes("if (!RELAY_CAPABILITIES.has(capability))"),
  "paused peer review must remain excluded by both the advertised schema and executor",
);

/* ---------- safety.ts: the shared secret-argument guard both MCP lanes call ---------- */

const secretPatternLine = safety.match(/const SECRET_KEY_PATTERN\s*=\s*\/[^\n]*\/[a-z]*/);
assert(secretPatternLine, "SECRET_KEY_PATTERN definition is missing from safety.ts");
for (const term of ["token", "secret", "password", "api[_-]?key", "service[_-]?role"]) {
  assert(
    secretPatternLine[0].includes(term),
    `SECRET_KEY_PATTERN must still cover the "${term}" shape`,
  );
}
assert(
  /export function assertNoSecretArguments\(/.test(safety),
  "assertNoSecretArguments must remain exported under its exact name for the served MCP lanes to use",
);

/* ---------- the two Founder Signal endpoints: no contract covers these yet ---------- */

assert(
  signalEngineMcp.includes("Runtime-populated authorization receipt") &&
    /Caller values are rejected upstream/.test(signalEngineMcp),
  "founder signal engine must keep founderApprovalId runtime-populated, never caller-supplied",
);
assert(
  signalEngineMcp.includes("standing-policy:"),
  "founder signal engine must mint publication authority from a server-held standing policy",
);
assert(
  /return timingSafeEqual\(actualBuffer, expectedBuffer\);/.test(xEngagementMcp),
  "x-engagement signal MCP must compare its bearer token with timingSafeEqual, not a fast-exit equality",
);

// A shared route-local limiter is required in addition to the server's global
// request baseline: /mcp and /mcp/read must not offer separate auth budgets.
assert(
  mcpRouter.includes('import { rateLimitExternalMcp } from "../middleware/mcpRateLimit.js";') &&
    /export const externalMcpRateLimitOptions = Object\.freeze\(\{\s*windowMs: 60 \* 1_000,\s*limit: 60,/.test(mcpRateLimit) &&
    mcpRateLimit.includes("export const rateLimitExternalMcp = rateLimit(externalMcpRateLimitOptions);"),
  "external MCP OAuth and compatibility routes must have a shared 60/minute local rate limiter",
);

/* ---------- every served mount point still carries its middleware ---------- */

assert(
  /mcpRouter\.post\("\/", rateLimitExternalMcp, handlePairedRemoteMcp\)/.test(mcpRouter),
  "the canonical OAuth lane must remain mounted at POST /mcp",
);
// This compatibility route must retain both security paths. Static access
// requires an exact token match; every other credential stays on OAuth.
const compatibilityHandler = mcpRouter.match(
  /const handleAutoDynamicRemoteReadMcp: RequestHandler = [\s\S]*?\n};/,
);
assert(
  /mcpRouter\.post\("\/read", rateLimitExternalMcp, handleAutoDynamicRemoteReadMcp\)/.test(mcpRouter) &&
    /const handleLegacyStaticRemoteReadMcp = createRemoteReadMcpHandler\(\{\s*authMode: "static"/.test(mcpRouter) &&
    /const handlePairedRemoteMcp = pairedOAuthMetadata\(createRemoteReadMcpHandler\(\{\s*authMode: "oauth"/.test(mcpRouter) &&
    compatibilityHandler &&
    compatibilityHandler[0].includes("if (usesLegacyStaticMcpToken(") &&
    compatibilityHandler[0].includes("return handleLegacyStaticRemoteReadMcp(req, res, next);") &&
    compatibilityHandler[0].includes("return res.redirect(307, CANONICAL_MCP_RESOURCE);") &&
    mcpRouter.includes('const CANONICAL_MCP_RESOURCE = "https://api.foundercontrolroom.org/mcp";'),
  "/mcp/read must retain exact-token legacy auth and redirect all other clients to canonical OAuth /mcp",
);
const pairedOauth = read("src/mcp/pairedSupabaseOAuth.ts");
assert(
  /return timingSafeEqual\(actualBuffer, expectedBuffer\);/.test(pairedOauth) &&
    /if \(!expected \|\| !authorizationHeader\?\.startsWith\('Bearer '\)\) return false;/.test(pairedOauth),
  "legacy token selection must reject missing credentials and use timing-safe comparison",
);
assert(
  /app\.use\('\/mcp', mcpRouter\)/.test(server),
  "the MCP router must remain mounted at /mcp",
);

const signalEngineMount = server.match(
  /app\.post\(\s*'\/mcp\/founder-signal-engine',[\s\S]{0,400}?\);/,
);
assert(signalEngineMount, "/mcp/founder-signal-engine mount is missing");
assert(
  signalEngineMount[0].includes("requireFounderSignalEngineMcpToken") &&
    signalEngineMount[0].includes("requireFounderSignalEngineReviewOnly") &&
    signalEngineMount[0].includes("handleFounderSignalEngineMcp"),
  "/mcp/founder-signal-engine must keep both its token and review-only middleware",
);

const xEngagementMount = server.match(
  /app\.post\(\s*'\/mcp\/founder-signal-x-engagement',[\s\S]{0,400}?\);/,
);
assert(xEngagementMount, "/mcp/founder-signal-x-engagement mount is missing");
assert(
  xEngagementMount[0].includes("requireFounderSignalReadMcpToken") &&
    xEngagementMount[0].includes("handleXEngagementSignalMcp"),
  "/mcp/founder-signal-x-engagement must keep its read-token middleware",
);

console.log(
  "[verify:served-mcp] Nine read/preview MCP tools, one reference-only checkpoint writer, one bounded peer relay, truthful served discovery, secret-argument guard, "
    + "Founder Signal endpoints, and every served mount point's middleware wiring are pinned.",
);
