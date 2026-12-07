import express from "express";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mcpRouter } from "../mcp.js";

const DEDICATED = "solcontinuity-read-token-0123456789abcdef";
const SHARED = "portfolio-wide-read-token-0123456789";

function appWithWorkerBinding(token: string) {
  const app = express();
  app.use(express.json());
  app.locals.fcrSolContinuityReadToken = token;
  app.use("/mcp", mcpRouter);
  return app;
}

function postToolsList(app: express.Express, token: string) {
  return request(app)
    .post("/mcp/portfolio/solcontinuity")
    .set("Authorization", `Bearer ${token}`)
    .set("Accept", "application/json, text/event-stream")
    .set("MCP-Protocol-Version", "2026-07-28")
    .set("Mcp-Method", "tools/list")
    .send({ jsonrpc: "2.0", id: "worker-binding-test", method: "tools/list", params: {} });
}

describe("Cloudflare project-scoped MCP Worker credential handoff", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("authenticates SolContinuity from the dedicated Worker app-local binding only", async () => {
    vi.stubEnv("FCR_REMOTE_MCP_RESOURCE", "https://api.foundercontrolroom.org/mcp");
    vi.stubEnv("FCR_REMOTE_MCP_READ_TOKEN", SHARED);
    const app = appWithWorkerBinding(DEDICATED);

    const accepted = await postToolsList(app, DEDICATED);
    expect(accepted.status).toBe(200);
    const tools = accepted.body.result.structuredContent.tools as Array<{ name: string }>;
    expect(tools.map((tool) => tool.name)).toEqual(["fcr_get_current_truth"]);

    const sharedRejected = await postToolsList(app, SHARED);
    expect(sharedRejected.status).toBe(401);
  });

  it("fails closed when the dedicated Worker binding is empty instead of falling back", async () => {
    vi.stubEnv("FCR_REMOTE_MCP_RESOURCE", "https://api.foundercontrolroom.org/mcp");
    vi.stubEnv("FCR_REMOTE_MCP_READ_TOKEN", SHARED);
    const app = appWithWorkerBinding("");

    const response = await postToolsList(app, SHARED);
    expect(response.status).toBe(503);
    expect(response.body.error.message).toContain("not configured");
  });
});
