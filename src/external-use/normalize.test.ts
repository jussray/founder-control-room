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

  it("captures public code path, commit, contributor, package version, and source time", () => {
    const candidates = extractExternalUseCandidates({
      project,
      source: "github_mcp",
      sourceTool: "search_code",
      discoveryQuery: "public code references",
      observedAt: "2026-12-05T12:00:00.000Z",
      result: {
        items: [{
          html_url: "https://github.com/outside-owner/sekret-bip-copy/blob/abcdef1234567890/src/index.ts",
          path: "src/index.ts",
          full_name: "outside-owner/sekret-bip-copy",
          author: { login: "outside-owner" },
          commit: {
            sha: "abcdef1234567890abcdef1234567890abcdef12",
            html_url: "https://github.com/outside-owner/sekret-bip-copy/commit/abcdef1234567890abcdef1234567890abcdef12",
            author: { name: "Avery Contributor", date: "2026-12-04T10:30:00.000Z" },
          },
          package: { name: "sekret-bip-copy", version: "2.4.1" },
          used_at: "2026-12-04T11:00:00.000Z",
          description: "Public code reference to jussray/Sekret-Bip.",
          text: "RAW_CODE_SNIPPET_MUST_NOT_ENTER_THE_LEDGER",
        }],
      },
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.evidenceSummary).toBe("Public code reference to jussray/Sekret-Bip.");
    expect(candidates[0]?.evidenceSummary).not.toContain("RAW_CODE_SNIPPET");
    expect(candidates[0]).toMatchObject({
      externalOwner: "outside-owner",
      externalRepository: "outside-owner/sekret-bip-copy",
      externalActor: "Avery Contributor",
      externalCodePath: "src/index.ts",
      externalCommitSha: "abcdef1234567890abcdef1234567890abcdef12",
      externalCommitUrl: "https://github.com/outside-owner/sekret-bip-copy/commit/abcdef1234567890abcdef1234567890abcdef12",
      externalPackageName: "sekret-bip-copy",
      externalPackageVersion: "2.4.1",
      externalUseAt: "2026-12-04T11:00:00.000Z",
      sourceEventAt: "2026-12-04T10:30:00.000Z",
    });

    const normalized = normalizeExternalUse(project, candidates[0]!);
    expect(normalized.fiveWOneH.who).toContain("Avery Contributor");
    expect(normalized.fiveWOneH.what).toContain("src/index.ts");
    expect(normalized.fiveWOneH.what).toContain("abcdef1234567890abcdef1234567890abcdef12");
    expect(normalized.fiveWOneH.when).toContain("External-use event time: 2026-12-04T11:00:00.000Z");
    expect(normalized.fiveWOneH.when).toContain("Public source/commit timestamp: 2026-12-04T10:30:00.000Z");
    expect(normalized.fiveWOneH.how).toContain("search_code");
  });

  it("captures remix and fork lineage so the digest identifies where derivatives came from", () => {
    const candidates = extractExternalUseCandidates({
      project,
      source: "github_mcp",
      sourceTool: "search_repositories",
      discoveryQuery: "public remixes and derivatives",
      observedAt: "2026-12-05T13:00:00.000Z",
      result: {
        items: [{
          full_name: "downstream/remixed-bip",
          html_url: "https://github.com/downstream/remixed-bip",
          description: "Adapted from the original project.",
          remix_type: "adaptation",
          remix_of: "jussray/Sekret-Bip",
          source: { full_name: "jussray/Sekret-Bip" },
          path: "apps/mobile/src/App.tsx",
          author: { login: "downstream-author" },
        }],
      },
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.externalLineageRepositories).toContain("jussray/Sekret-Bip");
    expect(candidates[0]?.externalRemixType).toBe("adaptation");
    expect(candidates[0]?.relationship).toContain("remix or derivative");
    const normalized = normalizeExternalUse(project, candidates[0]!);
    expect(normalized.fiveWOneH.what).toContain("Remix/derivative type: adaptation");
    expect(normalized.fiveWOneH.what).toContain("jussray/Sekret-Bip");
    expect(normalized.fiveWOneH.what).toContain("apps/mobile/src/App.tsx");
    expect(normalized.classification).toBe("probable");
    expect(normalized.confidence).toBe(0.9);
  });

  it("does not mistake a generic event timestamp for a proven external-use time", () => {
    const normalized = normalizeExternalUse(project, {
      ...outsideEvidence,
      event_at: "2026-12-04T11:00:00.000Z",
    } as typeof outsideEvidence & { event_at: string });
    expect(normalized.externalUseAt).toBeUndefined();
    expect(normalized.fiveWOneH.when).toContain("External-use event time: UNKNOWN");
  });

  it("marks individual attribution unknown when public evidence does not identify an author", () => {
    const normalized = normalizeExternalUse(project, outsideEvidence);
    expect(normalized.fiveWOneH.who).toContain("individual code author/contributor: UNKNOWN");
    expect(normalized.fiveWOneH.when).toContain("External-use event time: UNKNOWN");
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
    expect(digest.text).toContain("Scope: public evidence only");
    expect(digest.html).toContain("Scope: public evidence only");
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
    expect(digest.text).toContain("Source project: jussray/Sekret-Bip");
    expect(digest.text).toContain("What the public evidence says:");
    expect(digest.text).toContain("First seen by FCR: 2026-07-24T04:00:00.000Z");
    expect(digest.text).toContain("Last seen by FCR: 2026-07-24T04:00:00.000Z");
    expect(digest.text).toContain("individual code author/contributor: UNKNOWN");
    expect(digest.html).toContain("sekret-bip-copy");
    expect(digest.html).toContain("Coverage incomplete:");
  });
});
