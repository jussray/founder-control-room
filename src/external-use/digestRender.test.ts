import { describe, expect, it } from "vitest";
import { renderSubject, renderText, renderHtml, fmtET, translateWarning, toUseFinding, type DigestInput } from "./digestRender.js";

const base: DigestInput = {
  generatedAt: "2026-12-06T07:03:00Z", windowStart: "2026-12-06T07:00:00Z", windowEnd: "2026-12-06T07:03:00Z",
  reservationId: "test-receipt", activeProjectsAttempted: 3, activeProjectsCompleted: 3,
  failedProjects: [], warnings: [], findings: [], listLimit: 200, totalLedgerCount: 0, newItemCount: 0,
};

describe("external-use digest evidence contract", () => {
  it("does not present warnings or a zero-project scan as complete", () => {
    for (const input of [{ ...base, warnings: ["exa_mcp_unavailable:abc"] }, { ...base, activeProjectsAttempted: 0, activeProjectsCompleted: 0 }]) {
      expect(renderSubject(input)).toContain("COVERAGE INCOMPLETE");
      expect(renderText(input)).toContain("Zero here does not mean your code is unused");
    }
  });
  it("distinguishes ledger total from capped rows and shows the real reservation and window", () => {
    const input = { ...base, totalLedgerCount: 245, activeProjectsCompleted: 2, failedProjects: ["project-a"] };
    expect(renderText(input)).toContain("Showing 0 of 245");
    expect(renderText(input)).toContain("Checked 2 of 3");
    expect(renderHtml(input)).toContain("test-receipt");
    expect(renderText(input)).toContain("2:03 AM EST");
  });
  it("renders operation-specific coverage warnings without confusing authorization and limits", () => {
    expect(translateWarning("github_mcp_operation_403:forks")).toMatch(/denied access.*forks/i);
    expect(translateWarning("exa_mcp_operation_429:search")).toMatch(/request limit.*search/i);
    expect(translateWarning("github_mcp_missing_capability:code")).toMatch(/missing.*code/i);
  });
  it("distinguishes a recovered discovery attempt from exhausted retries", () => {
    expect(translateWarning("github_mcp_retry_recovered:discover")).toMatch(/recovered.*historical/i);
    expect(translateWarning("exa_mcp_retry_exhausted:discover")).toMatch(/exhausted/i);
  });
  it("handles invalid timestamps and does not assign a 403 to rate limiting", () => {
    expect(fmtET("invalid")).toBe("Time unavailable");
    expect(translateWarning("github 403")).not.toMatch(/rate limit/i);
    expect(translateWarning("exa 429")).toMatch(/Exa/i);
  });
  it("does not turn a reference search into proof of copying or invent a license", () => {
    const finding = toUseFinding({
      id: "x", projectName: "Example", projectRepository: "jussray/example",
      title: "Example match", evidenceUrl: "https://github.com/other/example", evidenceSummary: "Possible relationship",
      classification: "possible", confidence: 0.4, firstSeenAt: base.windowStart, lastSeenAt: base.windowEnd,
      sourceTool: "search_code", fiveWOneH: { who: "other", what: "Possible relationship", where: "https://github.com/other/example", when: base.windowStart, why: "Purpose unknown", how: "Public code search" },
    });
    expect(finding.kind).toBe("unknown");
    expect(finding.method).toBe("code-search");
    expect(finding.license).toBeUndefined();
    const input = { ...base, findings: [{ ...finding, locationUrl: "javascript:alert(1)", actorUrl: "javascript:alert(2)", actor: "<script>" }], totalLedgerCount: 1 };
    expect(renderHtml(input)).not.toContain('href="javascript:');
    expect(renderHtml(input)).toContain("&lt;script&gt;");
    expect(renderText(input)).toContain("Why:");
  });
});
