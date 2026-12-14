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

describe("bounded discovery recovery", () => {
  it("retries one transient discovery failure per provider per cycle and retains the warning", async () => {
    const budget = new Set<"github" | "exa">();
    const warnings: string[] = [];
    let calls = 0;
    const result = await runCoverageOperation("github", "discover", warnings, async () => {
      if (++calls === 1) throw new Error("MCP github returned HTTP 503");
      return ["tool"];
    }, budget);
    expect(result).toEqual(["tool"]);
    expect(calls).toBe(2);
    expect(warnings.some(w => /^github_mcp_retry_prior_503:discover:[a-f0-9]{16}$/.test(w))).toBe(true);
    expect(warnings).not.toContain("github_mcp_operation_503:discover");
    expect(warnings.some(w => w.startsWith("github_mcp_unavailable:"))).toBe(false);
    expect(warnings).toContain("github_mcp_retry_recovered:discover");
    expect(await runCoverageOperation("github", "discover", warnings, async () => {
      calls++; throw new Error("MCP github returned HTTP 503");
    }, budget)).toBeUndefined();
    expect(calls).toBe(3);
  });
  it("keeps provider budgets independent and records exhaustion", async () => {
    const budget = new Set<"github" | "exa">();
    const warnings: string[] = [];
    let calls = 0;
    expect(await runCoverageOperation("exa", "discover", warnings, async () => {
      calls++; throw new Error("MCP exa returned HTTP 502");
    }, budget)).toBeUndefined();
    expect(calls).toBe(2);
    expect(budget.has("exa")).toBe(true);
    expect(budget.has("github")).toBe(false);
    expect(warnings).toContain("exa_mcp_retry_exhausted:discover");
  });
  it("does not retry authorization failures, quota limits, searches or ambiguous timeouts", async () => {
    for (const [operation, message] of [["discover", "MCP exa returned HTTP 403"], ["discover", "MCP exa returned HTTP 429"], ["search", "MCP exa returned HTTP 503"], ["discover", "MCP exa request timed out"]]) {
      let calls = 0;
      const budget = new Set<"github" | "exa">();
      await runCoverageOperation("exa", operation, [], async () => {
        calls++; throw new Error(message);
      }, budget);
      expect(calls).toBe(1);
      expect(budget.size).toBe(0);
    }
  });
  it("discloses bounded envelope inspection truncation", () => {
    let deep: unknown = { incomplete_results: true };
    for (let i = 0; i < 8; i++) deep = { result: deep };
    expect(inspectSearchCoverage(deep).partial).toBe(true);
    expect(inspectSearchCoverage({ content: Array.from({ length: 101 }, () => ({ type: "text", text: "plain text" })) }).partial).toBe(true);
  });
});

describe("serialized provider envelope coverage", () => {
  it("retains partial and error flags across JSON strings and envelope arrays", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: '[{"incomplete_results":true,"items":[]}]' }] })).toEqual({ partial: true, error: false });
    expect(inspectSearchCoverage({ result: '{"isError":true}' })).toEqual({ partial: false, error: true });
    expect(inspectSearchCoverage({ structuredContent: [{ isError: true }] })).toEqual({ partial: false, error: true });
  });
  it("treats malformed structured JSON and bounded array truncation as incomplete", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: '{"incomplete_results":' }] })).toEqual({ partial: true, error: false });
    expect(inspectSearchCoverage({ result: Array.from({ length: 101 }, () => ({ url: "https://example.invalid" })) })).toEqual({ partial: true, error: false });
  });
  it("does not interpret individual search-hit fields or ordinary prose as protocol flags", () => {
    expect(inspectSearchCoverage({ result: [{ url: "https://example.invalid", isError: true, incomplete_results: true }] })).toEqual({ partial: false, error: false });
    expect(inspectSearchCoverage({ result: [] })).toEqual({ partial: false, error: false });
    expect(inspectSearchCoverage({ content: [{ type: "text", text: "A page discussing incomplete_results" }] })).toEqual({ partial: false, error: false });
  });
});

describe("named provider result-list coverage", () => {
  const keys = ["items", "results", "repositories", "forks", "matches"] as const;
  const rows = (count: number) => Array.from({ length: count }, (_, i) => ({ url: `https://example.invalid/${i}` }));

  it("marks named lists beyond the extraction limit as incomplete", () => {
    for (const key of keys) {
      expect(inspectSearchCoverage({ [key]: rows(101) })).toEqual({ partial: true, error: false });
    }
  });

  it("honors a reported total for every supported named list", () => {
    for (const key of keys) {
      expect(inspectSearchCoverage({ total_count: 2, [key]: rows(1) })).toEqual({ partial: true, error: false });
      expect(inspectSearchCoverage({ total_count: 100, [key]: rows(100) })).toEqual({ partial: false, error: false });
    }
  });

  it("retains named-list limits across serialized envelopes without inspecting hit fields", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: JSON.stringify({ results: rows(101) }) }] })).toEqual({ partial: true, error: false });
    expect(inspectSearchCoverage({ result: [{ url: "https://example.invalid", items: rows(101), total_count: 200, isError: true }] })).toEqual({ partial: false, error: false });
  });
});

describe("combined named result-list coverage", () => {
  const rows = (count: number, kind: string) => Array.from({ length: count }, (_, i) => ({ url: `https://example.invalid/${kind}/${i}` }));

  it("marks combined named lists beyond the extraction limit as incomplete", () => {
    expect(inspectSearchCoverage({ items: rows(60, "items"), results: rows(60, "results") })).toEqual({ partial: true, error: false });
  });

  it("does not mark combined named lists at the limit as incomplete", () => {
    expect(inspectSearchCoverage({ items: rows(50, "items"), results: rows(50, "results") })).toEqual({ partial: false, error: false });
  });

  it("preserves combined-list incompleteness inside serialized envelopes", () => {
    const text = JSON.stringify({ items: rows(60, "items"), results: rows(60, "results") });
    expect(inspectSearchCoverage({ content: [{ type: "text", text }] })).toEqual({ partial: true, error: false });
  });
});


describe("provider pagination marker coverage", () => {
  for (const key of ["next_cursor", "next_page_token", "nextPageToken", "nextCursor"]) {
    it(`${key} marks a paginated response incomplete`, () => {
      expect(inspectSearchCoverage({ items: [], [key]: "opaque-token" })).toEqual({ partial: true, error: false });
    });
    it(`${key} empty does not imply continuation`, () => {
      expect(inspectSearchCoverage({ items: [], [key]: "" })).toEqual({ partial: false, error: false });
    });
  }

  it("retains continuation metadata in serialized MCP envelopes", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: '{"next_page_token":"opaque","results":[]}' }] })).toEqual({ partial: true, error: false });
  });

  it("does not treat individual search-hit fields as continuation metadata", () => {
    expect(inspectSearchCoverage({ result: [{ url: "https://example.invalid", next_page_token: "opaque" }] })).toEqual({ partial: false, error: false });
  });
});


describe("aggregate result coverage across provider packets", () => {
  const rows = (count: number, kind: string) =>
    Array.from({ length: count }, (_, i) => ({ url: `https://example.invalid/${kind}/${i}` }));
  const packets = (a: number, b: number) => ({
    content: [
      { type: "text", text: JSON.stringify({ items: rows(a, "a") }) },
      { type: "text", text: JSON.stringify({ results: rows(b, "b") }) },
    ],
  });

  it("discloses aggregate truncation across structured envelopes", () => {
    expect(inspectSearchCoverage({ structuredContent: { items: rows(60, "a") }, result: { results: rows(60, "b") } })).toEqual({ partial: true, error: false });
  });

  it("discloses aggregate truncation across serialized packets", () => {
    expect(inspectSearchCoverage(packets(60, 60))).toEqual({ partial: true, error: false });
  });

  it("does not flag the aggregate limit itself", () => {
    expect(inspectSearchCoverage(packets(50, 50))).toEqual({ partial: false, error: false });
  });
});

describe("plain-text provider packet coverage", () => {
  const packet = (count: number, offset = 0) => ({
    type: "text",
    text: Array.from({ length: count }, (_, i) =>
      `Title: Result ${i + offset}\nURL: https://example.invalid/${i + offset}\nText: Public reference`).join("\n"),
  });
  it("discloses text results beyond extraction capacity", () => {
    expect(inspectSearchCoverage({ content: [packet(501)] })).toEqual({ partial: true, error: false });
  });
  it("counts text and structured results toward the shared coverage limit", () => {
    const results = Array.from({ length: 41 }, (_, i) => ({ url: `https://example.invalid/structured/${i}` }));
    expect(inspectSearchCoverage({ content: [packet(60)], structuredContent: { results } })).toEqual({ partial: true, error: false });
  });
  it("does not flag exactly the limit across text packets", () => {
    expect(inspectSearchCoverage({ content: [packet(60), packet(40, 60)] })).toEqual({ partial: false, error: false });
  });
  it("does not count ordinary prose links as explicit result fields", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: "A page about https://example.invalid" }] })).toEqual({ partial: false, error: false });
  });
  it("marks oversized text packets incomplete without parsing their contents", () => {
    expect(inspectSearchCoverage({ content: [{ type: "text", text: "x".repeat(1_000_001) }] }).partial).toBe(true);
  });
});


describe("untyped provider text envelopes", () => {
  it("counts explicit result URLs in a plain text-only provider envelope", () => {
    const text = Array.from({ length: 101 }, (_, i) => `Title: Result ${i}\nURL: https://example.invalid/${i}`).join("\n");
    expect(inspectSearchCoverage({ text })).toEqual({ partial: true, error: false });
  });
  it("does not interpret an individual result's text as an envelope", () => {
    expect(inspectSearchCoverage({ url: "https://example.invalid", text: '{"isError":true}' })).toEqual({ partial: false, error: false });
  });
});
