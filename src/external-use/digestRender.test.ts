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

describe("founder-first external use digest", () => {
  it("leads with incomplete coverage and tells the founder why zero is inconclusive", () => {
    const d = { ...base, activeProjectsCompleted: 1, failedProjects: ["project-a", "project-b"], warnings: ["github_mcp_operation_403:code", "exa_mcp_operation_timeout:search"] };
    expect(renderSubject(d)).toMatch(/^\[FCR\] COVERAGE INCOMPLETE/);
    expect(renderText(d)).toContain("YOUR NEXT ACTION");
    expect(renderText(d).indexOf("YOUR NEXT ACTION")).toBeLessThan(renderText(d).indexOf("Digest reservation ID"));
    expect(renderText(d)).toContain("1 of 3");
    expect(renderHtml(d)).toContain("Your next action");
    expect(renderHtml(d)).toContain("Zero here does not mean your code is unused");
  });
  it("reports scan activity separately from the capped list and labels classifier counts as displayed only", () => {
    const d: DigestInput = { ...base, totalLedgerCount: 245, newItemCount: 1, warnings: ["digest_capped_at_200"], scanActivity: { candidates: 12, inserted: 3, refreshed: 9, sourceCounts: { search_code: 5, list_forks: 7 } } };
    expect(renderSubject(d)).toMatch(/^\[FCR\] NEW FINDINGS/);
    expect(renderText(d)).toContain("12 candidates · 3 inserted · 9 refreshed");
    expect(renderText(d)).toContain("New findings listed in this report: 1");
    expect(renderText(d)).toContain("Classification of displayed findings only");
    expect(renderHtml(d)).toContain("search_code: 5");
    expect(renderText(d)).toContain("Report limit");
  });
  it("does not label a clean configured scan as proof nobody uses the code", () => {
    expect(renderSubject(base)).toMatch(/^\[FCR\] NO NEW FINDINGS/);
    expect(renderText(base)).toContain("does not prove nobody is using your code");
    expect(renderText(base)).toContain("Not a scan of every GitHub repository");
  });
  it("shows both evidence review and provider repair when new findings arrive during an incomplete scan", () => {
    const d = { ...base, newItemCount: 1, totalLedgerCount: 1, warnings: ["exa_mcp_unavailable:abc"] };
    expect(renderSubject(d)).toContain("COVERAGE INCOMPLETE");
    expect(renderSubject(d)).toContain("1 new listed");
    expect(renderText(d)).toContain("Review the new evidence");
    expect(renderHtml(d)).toContain("Review the new evidence");
  });
});


describe("external-use intelligence evidence preservation", () => {
  it("keeps the source finding title, recorded what and how, and unknown purpose visible in both formats", () => {
    const f = toUseFinding({
      id: "evidence-1", projectName: "Example", projectRepository: "jussray/example",
      title: "Example skill directory listing", evidenceUrl: "https://example.org/skills/example",
      evidenceSummary: "Directory lists the public skill", classification: "probable", confidence: 0.82,
      firstSeenAt: base.windowStart, lastSeenAt: base.windowEnd, sourceTool: "web_search_exa",
      fiveWOneH: { who: "Directory publisher", what: "Public listing of Example skill", where: "https://example.org/skills/example", when: base.windowStart, why: "Purpose not verified", how: "Public listing search, not installation proof" },
    });
    const d = { ...base, findings: [f], totalLedgerCount: 1, newItemCount: 1 };
    for (const rendered of [renderText(d), renderHtml(d)]) {
      expect(rendered).toContain("Example skill directory listing");
      expect(rendered).toContain("Public listing of Example skill");
      expect(rendered).toContain("Public listing search, not installation proof");
      expect(rendered).toContain("Purpose not verified");
      expect(rendered).toContain("Directory lists the public skill");
    }
  });
  it("separates a whole-ledger new count from the email display count", () => {
    const d: DigestInput = { ...base, totalLedgerCount: 245, newItemCount: 1, newLedgerCount: 45 };
    expect(renderSubject(d)).toContain("45 new tracked");
    expect(renderText(d)).toContain("45 new tracked across the ledger");
    expect(renderText(d)).toContain("New findings listed in this report: 1");
    expect(renderHtml(d)).toContain("45 new tracked across the ledger");
  });
  it("shows actual per-repository provider results, including zero and unavailable separately", () => {
    const d: DigestInput = { ...base, projectCoverage: [
      { repository: "jussray/example", completed: false, sourceCounts: { search_code: 0 }, warnings: ["exa_mcp_operation_403:search"] },
    ] };
    for (const rendered of [renderText(d), renderHtml(d)]) {
      expect(rendered).toContain("jussray/example");
      expect(rendered).toContain("search_code: 0");
      expect(rendered).toContain("Exa denied access");
    }
  });
});

describe("founder-requested relationship taxonomy", () => {
  const item = {
    id: "evidence-taxonomy", projectName: "Example", projectRepository: "jussray/example",
    title: "Public evidence", evidenceUrl: "https://github.com/outside/example/blob/main/README.md",
    classification: "probable" as const, confidence: 0.82, firstSeenAt: base.windowStart, lastSeenAt: base.windowEnd,
    sourceTool: "search_code", externalOwner: "outside",
    fiveWOneH: { who: "outside", what: "Recorded evidence", where: "https://github.com/outside/example/blob/main/README.md", when: base.windowStart, why: "Unknown", how: "Public search" },
  };
  it.each([
    ["Adapted from jussray/example", "remix"],
    ["Copied from jussray/example", "copy"],
    ["Copied from jussray/example.", "copy"],
    ["References https://github.com/jussray/example.", "reference"],
    ["Copied from jussray/example.tools", "unknown"],
    ["Copied from jussray/example-extra", "unknown"],
    ["This isn't copied from jussray/example.", "reference"],
    ["This wasn’t adapted from jussray/example", "reference"],
    ["Not copied from jussray/example", "reference"],
    ["Not adapted from jussray/example", "reference"],
    ["No evidence that this was copied from jussray/example", "reference"],
    ["May have been copied from jussray/example", "reference"],
    ["Depends on jussray/example", "dependent"],
    ["See jussray/example", "reference"],
    ["We adapted a different project. See jussray/example", "reference"],
    ["No relationship evidence", "unknown"],
  ] as const)("labels the specific public evidence without declaring infringement: %s", (evidenceSummary, expected) => {
    expect(toUseFinding({ ...item, evidenceSummary }).kind).toBe(expected);
  });
  it("keeps an attributed remix visible above diagnostics and labels missing original paths", () => {
    const finding = toUseFinding({ ...item, evidenceSummary: "Adapted from jussray/example" });
    const d = { ...base, findings: [finding], totalLedgerCount: 1, newItemCount: 1 };
    expect(finding.actorUrl).toBe("https://github.com/outside");
    const text = renderText(d);
    const html = renderHtml(d);
    for (const body of [text, html]) {
      expect(body).toContain("Reported modified copy");
      expect(body).toContain("Similarity");
    }
    expect(text).toContain("Original code path: not verified");
    expect(html).toContain("<div><b>Original code path:</b> not verified</div>");
    expect(text.indexOf("EVIDENCE & FINDINGS")).toBeLessThan(text.indexOf("SCAN COVERAGE"));
    expect(html.indexOf("Evidence &amp; findings")).toBeLessThan(html.indexOf("Scan coverage"));
  });
});

it("points a withheld scan at GitHub metadata before suggesting credential changes", () => {
  const d = {
    ...base, activeProjectsCompleted: 0, failedProjects: ["public-project", "restricted-project"],
    warnings: [
      "project_public_visibility_unverified:public-project:rate-limited",
      "project_public_visibility_unverified:restricted-project:restricted",
    ],
  };
  expect(renderText(d)).toContain("Check the public GitHub metadata warnings before changing search-provider credentials");
  expect(renderText(d)).toContain("GitHub rate-limited the public metadata check");
  expect(renderText(d)).toContain("Excluded by the founder’s privacy rules");
  expect(renderSubject(d)).toContain("COVERAGE INCOMPLETE");
  expect(translateWarning("project_public_visibility_unverified:old-project")).toContain("external search withheld");
});

it("shows deliberate exclusions separately while never implying full portfolio coverage", () => {
  const d: DigestInput = {
    ...base, activeProjectsAttempted: 3, activeProjectsCompleted: 2, activeProjectsExcluded: 1,
    warnings: ["project_discovery_excluded:restricted:restricted"],
    projectCoverage: [{ repository: "jussray/restricted", completed: false, exclusion: "restricted", sourceCounts: {}, warnings: ["project_discovery_excluded:restricted:restricted"] }],
  };
  for (const rendered of [renderText(d), renderHtml(d)]) {
    expect(rendered).toContain("Not scanned (excluded)");
    expect(rendered).toContain("2 of 2 remaining projects completed");
  }
  expect(renderSubject(d)).toContain("COVERAGE INCOMPLETE");
  expect(renderText(d)).toContain("Keep excluded repositories out of external discovery");
});
