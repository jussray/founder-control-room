import { describe, expect, it } from "vitest";
import {
  extractExternalUseCandidates,
  normalizeExternalUse,
  renderExternalUseDigest,
} from "./normalize.js";

const project = {
  slug: "sekret-bip",
  name: "Se’kret Bip",
  repository: "jussray/Sekret-Bip",
};

const outsideEvidence = {
  source: "github_mcp" as const,
  sourceTool: "list_forks",
  evidenceUrl: "https://github.com/outside-owner/sekret-bip-copy",
  externalOwner: "outside-owner",
  externalRepository: "outside-owner/sekret-bip-copy",
  title: "sekret-bip-copy",
  evidenceSummary: "Forked from jussray/Sekret-Bip.",
  discoveryQuery: "forks of jussray/Sekret-Bip",
  observedAt: "2026-07-24T04:00:00.000Z",
};

describe("external code-use normalization", () => {
  it("extracts external repositories and excludes founder-owned results", () => {
    const candidates = extractExternalUseCandidates({
      project,
      source: "github_mcp",
      sourceTool: "list_forks",
      discoveryQuery: "forks of jussray/Sekret-Bip",
      observedAt: "2026-07-24T04:00:00.000Z",
      result: {
        items: [
          {
            full_name: "outside-owner/sekret-bip-copy",
            html_url: "https://github.com/outside-owner/sekret-bip-copy",
            description: "Forked from jussray/Sekret-Bip for a prototype.",
          },
          {
            full_name: "jussray/another-internal-repo",
            html_url: "https://github.com/jussray/another-internal-repo",
          },
        ],
      },
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.externalOwner).toBe("outside-owner");
  });

  it("produces a complete 5W1H record with confirmed fork confidence", () => {
    const normalized = normalizeExternalUse(project, outsideEvidence);

    expect(normalized.classification).toBe("confirmed");
    expect(normalized.confidence).toBeGreaterThan(0.9);
    expect(Object.values(normalized.fiveWOneH).every(Boolean)).toBe(true);
    expect(normalized.fiveWOneH.how).toContain("private source code was not sent");
  });

  it("deduplicates the same evidence across discovery providers", () => {
    const github = normalizeExternalUse(project, outsideEvidence);
    const exa = normalizeExternalUse(project, {
      ...outsideEvidence,
      source: "exa_mcp",
      sourceTool: "deep_search_exa",
    });

    expect(github.evidenceHash).toBe(exa.evidenceHash);
  });

  it("renders an hourly digest even when no evidence exists", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "2026-07-24T04:00:00.000Z",
      items: [],
      newItemCount: 0,
      warnings: ["exa_mcp_unavailable:test"],
    });

    expect(digest.subject).toContain("0 new / 0 tracked");
    expect(digest.text).toContain("No public external-use evidence");
    expect(digest.html).toContain("Coverage warnings");
    expect(digest.subject).toContain("[COVERAGE INCOMPLETE]");
    expect(digest.text).toContain("zero tracked results do not establish absence of external use");
    expect(digest.html).toContain("zero tracked results do not establish absence of external use");
  });

  it("does not label a warning-free empty digest as incomplete", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "2026-07-24T04:00:00.000Z",
      items: [],
      newItemCount: 0,
      warnings: [],
    });
    expect(digest.subject).not.toContain("[COVERAGE INCOMPLETE]");
    expect(digest.text).not.toContain("Coverage incomplete:");
    expect(digest.html).not.toContain("Coverage incomplete:");
    expect(digest.text).toContain("No public external-use evidence");
  });

  it("retains tracked evidence and flags incomplete coverage when a provider fails", () => {
    const normalized = normalizeExternalUse(project, outsideEvidence);
    const digest = renderExternalUseDigest({
      generatedAt: "2026-07-24T04:00:00.000Z",
      items: [{
        id: "observed-example",
        projectName: project.name,
        projectRepository: project.repository,
        title: normalized.title,
        evidenceUrl: normalized.evidenceUrl,
        evidenceSummary: normalized.evidenceSummary,
        classification: normalized.classification,
        confidence: normalized.confidence,
        fiveWOneH: normalized.fiveWOneH,
        firstSeenAt: normalized.observedAt,
        lastSeenAt: normalized.observedAt,
      }],
      newItemCount: 1,
      warnings: ["github_mcp_unavailable:test"],
    });
    expect(digest.subject).toContain("1 new / 1 tracked [COVERAGE INCOMPLETE]");
    expect(digest.text).toContain("sekret-bip-copy");
    expect(digest.html).toContain("sekret-bip-copy");
    expect(digest.html).toContain("Coverage incomplete:");
  });
  it("puts a readable coverage warning and Eastern timestamp before counts", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "2026-12-06T07:00:50.202Z",
      items: [],
      newItemCount: 0,
      warnings: ["github_mcp_unavailable:test", "exa_mcp_no_supported_search_tool"],
    });
    for (const body of [digest.text, digest.html]) {
      expect(body).toContain("December 6, 2026");
      expect(body).toContain("2:00 AM EST");
      expect(body).toContain("GitHub search was unavailable");
      expect(body).toContain("Exa has no supported search tool");
      expect(body).toContain("External Code-Use Monitoring");
      expect(body.indexOf("Coverage incomplete:")).toBeLessThan(body.indexOf("New findings:"));
      expect(body).not.toContain("2026-12-06T07:00:50.202Z");
      expect(body).toContain("Founder Control Room");
    }
  });

  it("explains that warning-free empty results do not establish absence", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "2026-07-24T04:00:00.000Z",
      items: [],
      newItemCount: 0,
    });
    expect(digest.text).toContain("12:00 AM EDT");
    expect(digest.text).toContain("No warnings reported");
    expect(digest.text).toContain("does not prove nobody is using your code");
    expect(digest.html).toContain("does not prove nobody is using your code");
  });

  it("shows the receipt reference and escapes unknown warnings in HTML", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "invalid timestamp",
      items: [],
      newItemCount: 0,
      warnings: ["<script>"],
      runId: "receipt-123",
    });
    expect(digest.text).toContain("Receipt: receipt-123");
    expect(digest.html).toContain("receipt-123");
    expect(digest.html).toContain("&lt;script&gt;");
    expect(digest.html).not.toContain("<script>");
    expect(digest.text).toContain("Time unavailable");
  });

  it("discloses attempted active-project scope and distinguishes report caps from total evidence", () => {
    const digest = renderExternalUseDigest({
      generatedAt: "2026-12-06T07:00:00Z",
      items: [],
      newItemCount: 0,
      scannedProjects: 10,
      warnings: ["digest_capped_at_250", "digest_previous_receipt_unavailable"],
    });
    for (const body of [digest.text, digest.html]) {
      expect(body).toContain("Active projects attempted: 10");
      expect(body).toContain("Not a scan of every GitHub repository");
      expect(body).toContain("Findings listed in this report:");
      expect(body).not.toContain("Total tracked findings:");
      expect(body).toContain("Report limit: 250");
      expect(body).toContain("Previous delivery receipt could not be checked");
    }
  });

});

describe("external-use evidence is not proof of intent", () => {
  it("keeps a directory title separate from its unverified actor and purpose", () => {
    const finding = normalizeExternalUse(project, {
      ...outsideEvidence, source: "exa_mcp", sourceTool: "web_search_exa",
      evidenceUrl: "https://example.org/listings/bip", externalOwner: undefined, externalRepository: undefined,
      title: "Public skill directory listing", evidenceSummary: "Listing references jussray/Sekret-Bip.",
    });
    expect(finding.fiveWOneH.who).toContain("External actor not established");
    expect(finding.fiveWOneH.what).toContain("Public skill directory listing");
    expect(finding.fiveWOneH.why).toContain("not verified");
    expect(finding.fiveWOneH.why).not.toBe(finding.evidenceSummary);
  });
});

describe("external-use provider evidence boundaries", () => {
  it("accepts a structured fork without promoting its owner and unrelated metadata links", () => {
    const candidates = extractExternalUseCandidates({
      project, source: "github_mcp", sourceTool: "list_forks", discoveryQuery: "forks",
      result: { items: [{
        full_name: "outside-owner/sekret-bip-copy",
        html_url: "https://github.com/outside-owner/sekret-bip-copy",
        description: "Fork of jussray/Sekret-Bip; see https://github.com/unrelated/another-repo",
        owner: { login: "outside-owner", html_url: "https://github.com/outside-owner", avatar_url: "https://avatars.example.org/123" },
        parent: { full_name: "jussray/Sekret-Bip", html_url: "https://github.com/jussray/Sekret-Bip" },
        issues_url: "https://api.github.com/repos/outside-owner/sekret-bip-copy/issues",
      }] },
    });
    expect(candidates.map(c => c.evidenceUrl)).toEqual(["https://github.com/outside-owner/sekret-bip-copy"]);
    expect(normalizeExternalUse(project, candidates[0]!).classification).toBe("confirmed");
  });
  it("does not promote arbitrary prose links from a fork response into confirmed forks", () => {
    const candidates = extractExternalUseCandidates({
      project, source: "github_mcp", sourceTool: "list_forks", discoveryQuery: "forks",
      result: { content: [{ type: "text", text: "See https://github.com/unrelated/another-repo" }] },
    });
    expect(candidates).toEqual([]);
  });
  it("keeps a code match at the matching file URL rather than creating extra repo and metadata findings", () => {
    const candidates = extractExternalUseCandidates({
      project, source: "github_mcp", sourceTool: "search_code", discoveryQuery: "reference search",
      result: { items: [{
        name: "README.md", html_url: "https://github.com/outside-owner/demo/blob/main/README.md",
        snippet: "Uses jussray/Sekret-Bip; docs at https://example.org/docs",
        repository: { full_name: "outside-owner/demo", html_url: "https://github.com/outside-owner/demo" },
      }] },
    });
    expect(candidates.map(c => c.evidenceUrl)).toEqual(["https://github.com/outside-owner/demo/blob/main/README.md"]);
  });
  it("uses explicit web result URLs without harvesting every link in snippets", () => {
    const candidates = extractExternalUseCandidates({
      project, source: "exa_mcp", sourceTool: "web_search_exa", discoveryQuery: "public references",
      result: { content: [{ type: "text", text: "Title: Skill listing\nURL: https://example.org/listing\nText: References jussray/Sekret-Bip and links to https://example.org/unrelated" }] },
    });
    expect(candidates.map(c => c.evidenceUrl)).toEqual(["https://example.org/listing"]);
  });
});


describe("untyped Exa text envelopes", () => {
  const base = { project, source: "exa_mcp" as const, sourceTool: "web_search_exa", discoveryQuery: "external public reference" };
  const text = "Title: Public reference\nURL: https://example.invalid/evidence\nSummary: References jussray/Sekret-Bip.";
  it("extracts explicit results from a text-only provider envelope", () => {
    expect(extractExternalUseCandidates({ ...base, result: { text } }).map(c => c.evidenceUrl)).toEqual(["https://example.invalid/evidence"]);
  });
  it("does not mine a search hit's prose for additional evidence URLs", () => {
    expect(extractExternalUseCandidates({ ...base, result: { url: "https://example.invalid/original", text } }).map(c => c.evidenceUrl)).toEqual(["https://example.invalid/original"]);
  });
});
