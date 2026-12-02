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
});
