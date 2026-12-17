import { describe, expect, it } from "vitest";
import { buildExternalUseSummary } from "./summary.js";

const row = (source = "github_mcp", classification = "possible", last_seen_at = "2026-12-14T20:00:00Z") => ({ source, classification, last_seen_at });

describe("external-use summary coverage", () => {
  it("reports exact total separately from a truncated classification sample", () => {
    const result = buildExternalUseSummary([row(), row("exa_mcp", "confirmed", "2026-12-14T19:00:00Z")], 7500);
    expect(result.total).toBe(7500);
    expect(result.breakdownSampleSize).toBe(2);
    expect(result.breakdownComplete).toBe(false);
    expect(result.bySource).toEqual({ github_mcp: 1, exa_mcp: 1 });
    expect(result.byClassification).toEqual({ possible: 1, confirmed: 1 });
    expect(result.newestSeenAt).toBe("2026-12-14T20:00:00Z");
  });
  it("marks breakdown complete only if all counted rows were returned", () => {
    const result = buildExternalUseSummary([row(), row()], 2);
    expect(result.breakdownComplete).toBe(true);
    expect(result.bySource).toEqual({ github_mcp: 2 });
  });
  it("distinguishes a verified empty ledger from a missing count", () => {
    expect(buildExternalUseSummary([], 0)).toEqual({ total: 0, byClassification: {}, bySource: {}, newestSeenAt: null, breakdownSampleSize: 0, breakdownComplete: true });
    for (const count of [null, undefined, -1, 1.5, NaN, Infinity]) {
      expect(() => buildExternalUseSummary([], count)).toThrow("External-use count unavailable");
    }
  });
  it("rejects inconsistent counts", () => {
    expect(() => buildExternalUseSummary([row()], 0)).toThrow("External-use count unavailable");
  });
  it("uses database ordering rather than lexicographic timestamp comparison", () => {
    const result = buildExternalUseSummary([row("github_mcp", "possible", "2026-12-14T23:00:00-05:00"), row("exa_mcp", "confirmed", "2026-12-15T03:00:00Z")], 2);
    expect(result.newestSeenAt).toBe("2026-12-14T23:00:00-05:00");
  });
});
