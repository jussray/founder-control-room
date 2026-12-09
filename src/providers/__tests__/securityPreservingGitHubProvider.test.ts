import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetRepoRulesets, mockGetRepoRuleset, mockUpdateRepoRuleset, mockCreateRepoRuleset } = vi.hoisted(() => ({
  mockGetRepoRulesets: vi.fn(),
  mockGetRepoRuleset: vi.fn(),
  mockUpdateRepoRuleset: vi.fn(),
  mockCreateRepoRuleset: vi.fn(),
}));

vi.mock("@octokit/rest", () => ({
  Octokit: class MockOctokit {
    repos = {
      getRepoRulesets: mockGetRepoRulesets,
      getRepoRuleset: mockGetRepoRuleset,
      updateRepoRuleset: mockUpdateRepoRuleset,
      createRepoRuleset: mockCreateRepoRuleset,
    };
  },
}));

const { SecurityPreservingGitHubProvider, assessRepositoryBaseHealth } = await import("../SecurityPreservingGitHubProvider.js");
const PROJECT_ID = "chief-ai";
const provider = () => new SecurityPreservingGitHubProvider({
  token: "test-token",
  projectMap: { [PROJECT_ID]: "jussray/chief-ai-machine" },
});

const config = (overrides: Record<string, unknown> = {}) => ({
  name: "governance boundary",
  enforcement: "active" as const,
  targetRefs: ["main"],
  requirePullRequest: true,
  requiredApprovingReviewCount: 1,
  requiredStatusCheckNames: ["Typecheck", "Unit Tests"],
  blockForcePushes: true,
  blockDeletion: true,
  ...overrides,
});

describe("SecurityPreservingGitHubProvider", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetRepoRulesets.mockResolvedValue({ data: [{ id: 21261587, name: "governance boundary" }] });
    mockGetRepoRuleset.mockResolvedValue({ data: {
      id: 21261587,
      name: "governance boundary",
      enforcement: "active",
      bypass_actors: [],
      conditions: { ref_name: { include: ["~ALL"], exclude: [] } },
      rules: [],
    } });
    mockCreateRepoRuleset.mockResolvedValue({ data: {
      id: 30000001,
      name: "governance boundary",
      enforcement: "active",
    } });
  });

  it("fails closed instead of PUT-updating an existing non-FCR ruleset from a stale provider snapshot", async () => {
    await expect(provider().applyBranchRuleset(PROJECT_ID, config())).rejects.toThrow(
      "existing non-FCR ruleset updates are blocked until a concurrency-safe provider reconciliation contract exists",
    );
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
    expect(mockCreateRepoRuleset).not.toHaveBeenCalled();
  });

  it("diagnoses an exact requested ref exclusion without any provider mutation", async () => {
    mockGetRepoRuleset.mockResolvedValueOnce({ data: {
      id: 21261587,
      name: "governance boundary",
      enforcement: "active",
      bypass_actors: [],
      conditions: { ref_name: { include: ["~ALL"], exclude: ["refs/heads/main"] } },
      rules: [],
    } });

    await expect(provider().applyBranchRuleset(PROJECT_ID, config())).rejects.toThrow(
      "requested target refs remain explicitly excluded by the existing ruleset: refs/heads/main",
    );
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });

  it("diagnoses ~ALL as excluding every requested target", async () => {
    mockGetRepoRuleset.mockResolvedValueOnce({ data: {
      id: 21261587,
      name: "governance boundary",
      enforcement: "active",
      bypass_actors: [],
      conditions: { ref_name: { include: ["~ALL"], exclude: ["~ALL"] } },
      rules: [],
    } });

    await expect(provider().applyBranchRuleset(
      PROJECT_ID,
      config({ targetRefs: ["main", "release/v1"] }),
    )).rejects.toThrow(
      "requested target refs remain explicitly excluded by the existing ruleset: refs/heads/main, refs/heads/release/v1",
    );
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });

  it("does not invent ~DEFAULT_BRANCH coverage for a non-default requested ref", async () => {
    mockGetRepoRuleset.mockResolvedValueOnce({ data: {
      id: 21261587,
      name: "governance boundary",
      enforcement: "active",
      bypass_actors: [],
      conditions: { ref_name: { include: ["~ALL"], exclude: ["~DEFAULT_BRANCH"] } },
      rules: [],
    } });

    await expect(provider().applyBranchRuleset(
      PROJECT_ID,
      config({ targetRefs: ["release/v1"] }),
    )).rejects.toThrow(
      "existing non-FCR ruleset updates are blocked until a concurrency-safe provider reconciliation contract exists",
    );
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });

  it("does not approximate GitHub wildcard or character-class selectors locally", async () => {
    for (const exclusion of ["refs/heads/release/*", "refs/heads/release/?", "refs/heads/release/[0-9]"] as const) {
      mockGetRepoRuleset.mockResolvedValueOnce({ data: {
        id: 21261587,
        name: "governance boundary",
        enforcement: "active",
        bypass_actors: [],
        conditions: { ref_name: { include: ["~ALL"], exclude: [exclusion] } },
        rules: [],
      } });

      await expect(provider().applyBranchRuleset(
        PROJECT_ID,
        config({ targetRefs: ["release/1"] }),
      )).rejects.toThrow(
        "existing non-FCR ruleset updates are blocked until a concurrency-safe provider reconciliation contract exists",
      );
    }
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });

  it("keeps explicit bypass replacement fail-closed before any existing-ruleset mutation", async () => {
    mockGetRepoRuleset.mockResolvedValueOnce({ data: {
      id: 21261587,
      name: "governance boundary",
      enforcement: "active",
      bypass_actors: [{ actor_type: "Integration", actor_id: 321, bypass_mode: "pull_request" }],
      conditions: { ref_name: { include: ["~ALL"], exclude: [] } },
      rules: [],
    } });

    await expect(provider().applyBranchRuleset(
      PROJECT_ID,
      config({ bypassActors: [{ kind: "app", id: "321" }] }),
    )).rejects.toThrow("cannot replace existing bypass posture");
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });

  it("uses a direct create-only provider call when the named ruleset does not exist", async () => {
    mockGetRepoRulesets.mockResolvedValueOnce({ data: [] });

    await expect(provider().applyBranchRuleset(PROJECT_ID, config())).resolves.toEqual({
      id: "30000001",
      name: "governance boundary",
      enforcement: "active",
    });

    expect(mockCreateRepoRuleset).toHaveBeenCalledTimes(1);
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
    expect(mockCreateRepoRuleset.mock.calls[0][0]).toMatchObject({
      owner: "jussray",
      repo: "chief-ai-machine",
      name: "governance boundary",
      target: "branch",
      enforcement: "active",
      conditions: { ref_name: { include: ["refs/heads/main"], exclude: [] } },
    });
  });

  it("propagates a concurrent create conflict without falling back to PUT", async () => {
    mockGetRepoRulesets.mockResolvedValueOnce({ data: [] });
    mockCreateRepoRuleset.mockRejectedValueOnce(new Error("422 ruleset name already exists"));

    await expect(provider().applyBranchRuleset(PROJECT_ID, config())).rejects.toThrow(
      "422 ruleset name already exists",
    );
    expect(mockCreateRepoRuleset).toHaveBeenCalledTimes(1);
    expect(mockUpdateRepoRuleset).not.toHaveBeenCalled();
  });
});

describe("SecurityPreservingGitHubProvider exact-head write handoff", () => {
  const HEAD = "a".repeat(40);
  const MOVED = "b".repeat(40);
  const COMMIT = "c".repeat(40);

  it.each(["passed", "failed"] as const)("pins a %s base to the actual write", async (status) => {
    const instance = provider();
    const { GitHubProvider } = await import("../GitHubProvider.js");
    const write = vi.spyOn(GitHubProvider.prototype, "commitPatch").mockResolvedValue(COMMIT);
    try {
      vi.spyOn(instance, "resolveRef").mockResolvedValue(HEAD);
      vi.spyOn(instance, "listVerificationSignals").mockResolvedValue([
        { id: "1", name: "Unit", status, commitSha: HEAD, provider: "github" },
      ]);
      const patch = {
        message: status === "failed" ? `repair-base:${HEAD} repair unit regression` : "Implement approved change",
        authorName: "founder-control-room",
        changes: [{ path: "src/example.ts", content: "export const value = true;" }],
      };
      await expect(instance.commitPatch(PROJECT_ID, "mission/test", patch)).resolves.toBe(COMMIT);
      expect(write).toHaveBeenCalledWith(PROJECT_ID, "mission/test", { ...patch, expectedHeadSha: HEAD });
    } finally {
      write.mockRestore();
    }
  });

  it("does not replace a caller's stale expected head with the newly observed head", async () => {
    const instance = provider();
    const { GitHubProvider } = await import("../GitHubProvider.js");
    const write = vi.spyOn(GitHubProvider.prototype, "commitPatch").mockResolvedValue(COMMIT);
    try {
      vi.spyOn(instance, "resolveRef").mockResolvedValue(HEAD);
      vi.spyOn(instance, "listVerificationSignals").mockResolvedValue([
        { id: "1", name: "Unit", status: "passed", commitSha: HEAD, provider: "github" },
      ]);
      await expect(instance.commitPatch(PROJECT_ID, "mission/test", {
        message: "Approved change",
        expectedHeadSha: MOVED,
        authorName: "founder-control-room",
        changes: [{ path: "src/example.ts", content: "export const value = true;" }],
      })).rejects.toThrow(/expected head/i);
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });
});


describe("cancelled exact-head evidence recovery", () => {
  const HEAD = "a".repeat(40);
  const cancelled = { id: "cancel", name: "Browser", status: "cancelled" as const, commitSha: HEAD, provider: "github" };
  const passed = { id: "pass", name: "Unit", status: "passed" as const, commitSha: HEAD, provider: "github" };

  it("keeps cancellation unverified even when another check passed", () => {
    expect(assessRepositoryBaseHealth(HEAD, [passed, cancelled])).toMatchObject({ status: "UNVERIFIED", evidenceIds: ["github:cancel"] });
    expect(assessRepositoryBaseHealth(HEAD, [cancelled])).toMatchObject({ status: "UNVERIFIED" });
  });

  it("preserves a genuine failed check alongside a cancellation", () => {
    expect(assessRepositoryBaseHealth(HEAD, [{ ...passed, status: "failed" }, cancelled])).toMatchObject({ status: "KNOWN_BAD", evidenceIds: ["github:pass"] });
  });

  it("does not let a cancellation authorize a repair patch", async () => {
    const instance = provider();
    const { GitHubProvider } = await import("../GitHubProvider.js");
    const write = vi.spyOn(GitHubProvider.prototype, "commitPatch");
    try {
      vi.spyOn(instance, "resolveRef").mockResolvedValue(HEAD);
      vi.spyOn(instance, "listVerificationSignals").mockResolvedValue([cancelled]);
      await expect(instance.commitPatch(PROJECT_ID, "mission/test", {
        message: `repair-base:${HEAD} recover check`,
        authorName: "founder-control-room",
        changes: [{ path: "src/example.ts", content: "export const value = true;" }],
      })).rejects.toThrow(/UNVERIFIED/);
      expect(write).not.toHaveBeenCalled();
    } finally {
      write.mockRestore();
    }
  });
});
