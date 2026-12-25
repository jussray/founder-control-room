import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReconcileRequest } from "../../../reconciliation/types.js";
const fixture = vi.hoisted(() => ({
  project: { id: "project-id", slug: "example", name: "Example", repo_identifier: "owner/example", repo_provider: "github", status: "active", verification_enabled: true },
  persist: vi.fn(), inspect: vi.fn(),
}));
vi.mock("../../../lib/supabaseClient.js", () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: fixture.project, error: null }) }) }),
}) } }));
vi.mock("../../../providers/providerFactory.js", () => ({ providerForProject: vi.fn() }));
vi.mock("../../../services/repositoryVerification.js", () => ({ inspectRepositoryManifest: fixture.inspect, assertCurrentRepositoryHead: vi.fn() }));
vi.mock("../../../services/repositoryEvidenceStore.js", () => ({ persistActiveInspection: fixture.persist, persistRepositoryPacket: vi.fn() }));
vi.mock("../../middleware/requireFounder.js", () => ({ requireFounder: (_req: unknown, _res: unknown, next: () => void) => next() }));
import { ManifestController } from "../../../controllers/ManifestController.js";
import { repositoryVerificationRouter } from "../repositoryVerification.js";
class TestController extends ManifestController { check(req: ReconcileRequest) { return this.reconcile(req); } }
const sha = "a".repeat(40);
const req: ReconcileRequest = { projectId: "project-id", controller: "ManifestController", reason: "scheduled" };
beforeEach(() => {
  fixture.inspect.mockResolvedValue({ commitSha: sha, overallStatus: "passed", capabilities: [], checks: [] });
  fixture.persist.mockResolvedValue({ runId: "run-id", sourceStatus: "passed", effectiveStatus: "warning", unresolvedFindingCount: 2 });
});
describe("effective repository evidence consumers", () => {
  it("controller never returns converged for a passing source scan with unresolved findings", async () => {
    const result = await new TestController().check(req);
    expect(result.status).toBe("drifted");
    expect(result.observedChanges[0].newValue).toBe("warning");
    expect(result.requiresApproval).toBe(true);
    expect(result.proposedActions[0].payload).toMatchObject({sourceStatus:"passed", effectiveStatus:"warning", unresolvedFindingCount:2});
  });
  it("logs only opaque fixed events while retaining reconciliation evidence", async () => {
    const events = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      const result = await new TestController().check(req);
      expect(result.evidenceIds).toEqual(["run-id"]);
      expect(result.proposedActions[0].payload).toMatchObject({commitSha:sha, effectiveStatus:"warning", unresolvedFindingCount:2});
      expect(events.mock.calls).toHaveLength(1);
      const warning = JSON.parse(events.mock.calls[0][0]);
      expect(warning).toEqual({ts:expect.any(String), controller:"ManifestController", level:"warn", msg:"REPOSITORY_MANIFEST_REVIEW_REQUIRED"});
      fixture.persist.mockResolvedValue({ runId:"run-id", sourceStatus:"passed", effectiveStatus:"passed", unresolvedFindingCount:0 });
      const success = await new TestController().check(req);
      expect(success.status).toBe("converged");
      expect(JSON.parse(events.mock.calls[1][0])).toEqual({ts:expect.any(String), controller:"ManifestController", level:"info", msg:"REPOSITORY_MANIFEST_RECONCILED"});
      fixture.persist.mockRejectedValueOnce(new Error("synthetic-sensitive-provider-context"));
      const retry = await new TestController().check(req);
      expect(retry.status).toBe("retry");
      expect(retry.message).toBe("synthetic-sensitive-provider-context");
      expect(JSON.parse(events.mock.calls[2][0])).toEqual({ts:expect.any(String), controller:"ManifestController", level:"warn", msg:"REPOSITORY_VERIFICATION_PROVIDER_READ_FAILED"});
      expect(events.mock.calls).toHaveLength(3);
    } finally {
      events.mockRestore();
    }
  });
  it("manual scan preserves source status separately and exposes only effective status as overall", async () => {
    const app = express();
    app.use("/projects", repositoryVerificationRouter);
    const response = await request(app).post("/projects/example/verification/scan");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ sourceStatus:"passed", effectiveStatus:"warning", unresolvedFindingCount:2,
      inspection:{ sourceOverallStatus:"passed", overallStatus:"warning" } });
  });
  it("controller returns converged only after effective positive persistence", async () => {
    fixture.persist.mockResolvedValue({ runId:"run-id", sourceStatus:"passed", effectiveStatus:"passed", unresolvedFindingCount:0 });
    const result = await new TestController().check(req);
    expect(result.status).toBe("converged");
    expect(result.requiresApproval).toBe(false);
  });
});
