import { describe, expect, it } from "vitest";
import { inspectSearchCoverage, runCoverageOperation } from "./providerCoverage.js";

describe("external-use provider coverage", () => {
  it("preserves a later search after an earlier operation fails", async () => {
    const warnings: string[] = [];
    const first = await runCoverageOperation("github", "forks", warnings, async () => {
      throw new Error("MCP github returned HTTP 403");
    });
    const second = await runCoverageOperation("github", "repositories", warnings, async () => ["public finding"]);
    expect(first).toBeUndefined();
    expect(second).toEqual(["public finding"]);
    expect(warnings).toContain("github_mcp_operation_403:forks");
    expect(warnings.some(w => /^github_mcp_unavailable:[0-9a-f]{16}$/.test(w))).toBe(true);
  });

  it("recognizes structured incomplete results, including MCP text JSON", () => {
    expect(inspectSearchCoverage({ structuredContent: { incomplete_results: true } })).toEqual({ partial: true, error: false });
    expect(inspectSearchCoverage({ content: [{ type: "text", text: '{"incomplete_results":true,"items":[]}' }] })).toEqual({ partial: true, error: false });
    expect(inspectSearchCoverage({ content: [{ type: "text", text: "A page discussing incomplete_results" }] })).toEqual({ partial: false, error: false });
  });

  it("recognizes tool-level errors without treating them as search findings", () => {
    expect(inspectSearchCoverage({ isError: true, content: [{ type: "text", text: "error" }] })).toEqual({ partial: false, error: true });
    expect(inspectSearchCoverage({ items: [], incomplete_results: false })).toEqual({ partial: false, error: false });
  });

  it("does not expose raw provider error text or credentials", async () => {
    const warnings: string[] = [];
    await runCoverageOperation("exa", "search", warnings, async () => {
      throw new Error("MCP exa returned HTTP 429: private token example");
    });
    expect(warnings).toContain("exa_mcp_operation_429:search");
    expect(warnings.join(" ")).not.toContain("private token example");
  });
});
