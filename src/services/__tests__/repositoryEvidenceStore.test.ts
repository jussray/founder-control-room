import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RepositoryManifestInspection, RepositoryVerificationPacket } from "../../types/repositoryVerification.js";

type Row = Record<string, unknown>;
type Result = { data: Row | Row[] | null; error: { message: string; code?: string } | null; count?: number };
const store = vi.hoisted(() => ({
  rows: [] as Row[],
  calls: [] as Array<{ table: string; mode: string; value: Row; filters: Record<string, unknown> }>,
  failProof: false,
  failOutcome: false,
  failFinalization: false,
  raceFingerprint: "",
  historicalManifests: [] as Row[],
  historicalCount: 0,
  historicalRun: null as Row | null,
}));
vi.mock("../../lib/supabaseClient.js", () => ({
  supabase: {
    async rpc(name: string, args: Row) {
      store.calls.push({ table: name, mode: "rpc", value: args, filters: {} });
      if (name === "resolve_repository_findings_with_receipt") {
        if (store.failOutcome) return { data: null, error: { message: "fixture atomic outcome failure" } };
        const proof = store.calls.find((call) => call.value.event_type === "repository_finding_resolution_proof");
        const metadata = proof?.value.metadata as { candidate_bindings: Row[] };
        const resolved: string[] = [];
        for (const binding of metadata.candidate_bindings) {
          const row = store.rows.find((candidate) => candidate.id === binding.id);
          if (row?.fingerprint === store.raceFingerprint) {
            row.last_seen_at = "2026-12-25T12:00:00Z";
            row.verification_run_id = "newer-racing-run";
          }
          if (row && row.project_id === args.p_project_id && row.status === "open"
            && row.last_seen_at === binding.last_seen_at && row.verification_run_id === binding.verification_run_id) {
            row.status = "resolved";
            resolved.push(String(row.fingerprint));
            store.calls.push({ table: "repository_findings", mode: "update", value: { status: "resolved" }, filters: binding });
          }
        }
        resolved.sort();
        store.calls.push({ table: "project_events", mode: "insert", filters: {}, value: {
          event_type: "repository_finding_source_resolution",
          metadata: { commit_sha: args.p_commit_sha, verification_run_id: args.p_run_id, resolved_finding_fingerprints: resolved },
        } });
        return { data: resolved, error: null };
      }
      if (name === "finalize_repository_verification_run") {
        if (store.failFinalization) return { data: null, error: { message: "fixture finalization failure" } };
        const run = store.calls.find((call) => call.table === "repository_verification_runs" && call.mode === "insert");
        const sourceStatus = (run?.value.runner as Row).source_scan_status;
        const unresolvedFindingCount = store.rows.filter((row) => row.status === "open" && row.project_id === args.p_project_id).length;
        const effectiveStatus = sourceStatus === "failed" ? "failed" : sourceStatus === "warning" || unresolvedFindingCount > 0 ? "warning" : "passed";
        store.calls.push({ table: "repository_verification_runs", mode: "update", value: { overall_status: effectiveStatus }, filters: { id: args.p_run_id } });
        store.calls.push({ table: "project_events", mode: "insert", filters: {}, value: { event_type: "repository_verification_" + effectiveStatus } });
        return { data: { sourceStatus, effectiveStatus, recordedEffectiveStatus: effectiveStatus, unresolvedFindingCount }, error: null };
      }
      throw new Error("unexpected RPC " + name);
    },
    from(table: string) {
      let mode = "select";
      let value: Row = {};
      const filters: Record<string, unknown> = {};
      const query = {
        insert(input: Row) { mode = "insert"; value = input; return query; },
        upsert(input: Row) { mode = "upsert"; value = input; return query; },
        update(input: Row) { mode = "update"; value = input; return query; },
        select() { return query; },
        eq(key: string, input: unknown) { filters[key] = input; return query; },
        is(key: string, input: unknown) { filters[key] = input; return query; },
        in(key: string, input: unknown[]) { filters[key] = input; return query; },
        limit() { return query; },
        single() { return Promise.resolve(execute(true)); },
        maybeSingle() { return Promise.resolve(execute(true)); },
        then(resolve: (result: Result) => unknown) { return Promise.resolve(execute(false)).then(resolve); },
      };
      function execute(single: boolean): Result {
        store.calls.push({ table, mode, value, filters: { ...filters } });
        if (table === "repository_verification_runs") return {
          data: mode === "select" ? store.historicalRun : { id: "current-run" }, error: null,
        };
        if (table === "project_manifests" && mode === "select") return {
          data: store.historicalManifests, count: store.historicalCount, error: null,
        };
        if (table === "project_events" && ((store.failProof && value.event_type === "repository_finding_resolution_proof") || (store.failOutcome && value.event_type === "repository_finding_source_resolution"))) {
          return { data: null, error: { message: "fixture failure" } };
        }
        if (table === "repository_findings") {
          if (mode === "select") {
            return { data: store.rows.filter((row) => row.status === "open").map((row) => ({ ...row })), error: null };
          }
          if (mode === "upsert") {
            const existing = store.rows.find((row) => row.fingerprint === value.fingerprint);
            if (existing) Object.assign(existing, value);
            else store.rows.push({ ...value, id: String(value.fingerprint) });
            return { data: null, error: null };
          }
          if (mode === "update") {
            const candidate = store.rows.find((row) => row.id === filters.id);
            if (candidate && candidate.fingerprint === store.raceFingerprint) {
              candidate.last_seen_at = "2026-12-25T12:00:00Z";
              candidate.verification_run_id = "newer-racing-run";
            }
            if (candidate && Object.entries(filters).every(([key, expected]) => candidate[key] === expected)) {
              Object.assign(candidate, value);
              return { data: single ? { id: candidate.id } : [candidate], error: null };
            }
            return { data: null, error: null };
          }
        }
        return { data: null, error: null };
      }
      return query;
    },
  },
}));
import { persistActiveInspection, persistRepositoryPacket } from "../repositoryEvidenceStore.js";
import { preservesHistoricalObligation, providerProvenFindingResolutions } from "../repositoryFindingResolution.js";

const project = { id: "project", slug: "example", name: "Example", repo_provider: "github", repo_identifier: "jussray/example" };
const sha = "a".repeat(40);
const currentHead = async () => {};
const scannedAt = "2026-12-25T10:00:00Z";
const oldTime = "2026-12-25T09:00:00Z";
function finding(fingerprint: string, time = oldTime): Row {
  return { id: fingerprint, fingerprint, project_id: project.id, category: fingerprint.split(":")[0], status: "open", last_seen_at: time, verification_run_id: "historical-run" };
}
function inspection(): RepositoryManifestInspection {
  return {
    manifestPath: ".control-room/repository.manifest.json", manifestHash: "fixture", commitSha: sha, branch: "main",
    scannedAt, overallStatus: "passed",
    validation: { valid: true, errors: [], manifest: {
      schemaVersion: "1.0", projectId: project.slug, repository: { provider: "github", identifier: project.repo_identifier, defaultBranch: "main" },
      verification: { requiredSignals: [{ id: "passing", name: "Checks" }, { id: "stale", name: "Stale" }] },
      capabilities: [{ id: "working", status: "active", description: "fixture", evidencePaths: ["src/example.ts"], requiredSignals: ["passing"] }, { id: "retired", status: "retired", description: "fixture", evidencePaths: [] }],
      privacy: { allowlistedPacketFields: [], forbiddenData: [] },
    }},
    checks: [
      { id: "passing", name: "Checks", status: "passed", required: true, signal: { id: "1", name: "Checks", status: "passed", commitSha: sha, provider: "github" } },
      { id: "stale", name: "Stale", status: "passed", required: true, signal: { id: "2", name: "Stale", status: "passed", commitSha: "b".repeat(40), provider: "github" } },
    ],
    capabilities: [
      { id: "working", claimedStatus: "active", observedStatus: "verified", evidencePaths: ["src/example.ts"], requiredSignalIds: ["passing"], missingEvidencePaths: [], failedSignalIds: [], usageAssertionIds: [], failedUsageAssertionIds: [], usageAssertions: [], reason: null },
      { id: "retired", claimedStatus: "retired", observedStatus: "retired", evidencePaths: [], requiredSignalIds: [], missingEvidencePaths: [], failedSignalIds: [], usageAssertionIds: [], failedUsageAssertionIds: [], usageAssertions: [], reason: null },
    ],
  };
}
function packet(): RepositoryVerificationPacket {
  return { schemaVersion: "1.0", projectId: project.slug, repository: { provider: "github", identifier: project.repo_identifier }, commitSha: sha, branch: "main", manifestHash: "fixture", generatedAt: scannedAt, runner: { provider: "github" }, checks: [], capabilities: [] };
}
beforeEach(() => {
  store.rows = []; store.calls = []; store.failProof = false; store.failOutcome = false; store.failFinalization = false; store.raceFingerprint = "";
  const prior = inspection();
  const oldSha = "c".repeat(40);
  store.historicalManifests = [{ commit_sha: oldSha, content_hash: "old-fixture", parsed_manifest: prior.validation.manifest }];
  store.historicalCount = store.historicalManifests.length;
  store.historicalRun = { id: "historical-run", commit_sha: oldSha, manifest_hash: "old-fixture",
    checks: prior.checks.map((check) => ({ ...check, status: "failed" })),
    capabilities: prior.capabilities.map((capability) => ({ ...capability, observedStatus: "drifted" })),
  };
});

describe("repository findings lifecycle", () => {
  it("does not resolve omitted findings or present an empty repo packet as green", async () => {
    store.rows = [finding("check:passing"), finding("manifest:contract"), finding("capability:working")];
    await persistRepositoryPacket(project, "empty-packet", packet());
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
    expect(store.calls.some((call) => call.table === "repository_findings" && call.mode === "update")).toBe(false);
    expect(store.calls.find((call) => call.table === "repository_verification_runs")?.value.overall_status).toBe("warning");
    await persistRepositoryPacket(project, "partial-positive-packet", { ...packet(), checks: [{ id: "passing", name: "Checks", required: true, status: "passed" }] });
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
    expect(store.calls.filter((call) => call.table === "repository_verification_runs").every((call) => call.value.overall_status === "warning")).toBe(true);
  });
  it("preserves old check/capability failures when a manifest is absent or invalid", async () => {
    store.rows = [finding("check:passing"), finding("capability:working")];
    await persistActiveInspection(project, { ...inspection(), validation: { valid: false, errors: ["fixture"], manifest: null }, checks: [], capabilities: [], overallStatus: "failed" }, currentHead);
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
    expect(store.calls.some((call) => call.table === "repository_findings" && call.mode === "update")).toBe(false);
  });
  it("resolves only matching explicit provider-backed current proof, retaining old run references", async () => {
    store.rows = ["manifest:contract", "check:passing", "check:stale", "check:absent", "capability:working", "capability:retired", "runtime:keep"].map((key) => finding(key));
    const persisted = await persistActiveInspection(project, inspection(), currentHead);
    expect(persisted).toMatchObject({sourceStatus: "passed", effectiveStatus: "warning", unresolvedFindingCount: 4});
    expect(store.rows.filter((row) => row.status === "resolved").map((row) => row.fingerprint)).toEqual(["manifest:contract", "check:passing", "capability:working"]);
    expect(store.rows.every((row) => row.verification_run_id === "historical-run")).toBe(true);
    const proof = store.calls.findIndex((call) => call.value.event_type === "repository_finding_resolution_proof");
    const update = store.calls.findIndex((call) => call.table === "repository_findings" && call.mode === "update");
    const outcome = store.calls.findIndex((call) => call.value.event_type === "repository_finding_source_resolution");
    expect(proof).toBeGreaterThanOrEqual(0); expect(update).toBeGreaterThan(proof); expect(outcome).toBeGreaterThan(update);
    expect(store.calls[outcome].value.metadata).toMatchObject({ commit_sha: sha, verification_run_id: "current-run", resolved_finding_fingerprints: ["capability:working", "check:passing", "manifest:contract"] });
  });
  it("never resolves a newer or concurrently re-observed failure", async () => {
    store.rows = [finding("manifest:contract", "2026-12-25T11:00:00Z"), finding("check:passing")];
    store.raceFingerprint = "check:passing";
    await persistActiveInspection(project, inspection(), currentHead);
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
    expect(store.rows[1].verification_run_id).toBe("newer-racing-run");
    expect(store.calls.find((call) => call.value.event_type === "repository_finding_source_resolution")?.value.metadata).toMatchObject({resolved_finding_fingerprints: []});
    expect(store.calls.some((call) => call.value.event_type === "repository_verification_passed")).toBe(false);
  });
  it("re-observes canonical head before resolution and stops on movement after proof", async () => {
    store.rows = [finding("check:passing")];
    const moved = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("repository_head_changed_during_inspection"));
    await expect(persistActiveInspection(project, inspection(), moved)).rejects.toThrow("repository_head_changed_during_inspection");
    expect(moved).toHaveBeenCalledTimes(3);
    expect(store.rows[0].status).toBe("open");
    expect(store.calls.some((call) => call.value.event_type === "repository_finding_resolution_proof")).toBe(true);
    expect(store.calls.some((call) => call.value.event_type === "repository_finding_source_resolution")).toBe(false);
  });
  it("fails freshness before any manifest or run writes", async () => {
    store.rows = [finding("check:passing")];
    const moved = vi.fn().mockRejectedValueOnce(new Error("repository_head_changed_during_inspection"));
    await expect(persistActiveInspection(project, inspection(), moved)).rejects.toThrow("repository_head_changed_during_inspection");
    expect(store.calls).toEqual([]);
    expect(store.rows[0].status).toBe("open");
  });
  it("does not resolve a renamed required check or downgraded capability obligation", async () => {
    store.rows = [finding("check:passing"), finding("capability:working")];
    const weakened = inspection();
    const manifest = weakened.validation.manifest!;
    manifest.verification.requiredSignals[0].name = "Unrelated lint";
    weakened.checks[0].name = "Unrelated lint";
    weakened.checks[0].signal!.name = "Unrelated lint";
    manifest.capabilities[0].evidencePaths = [];
    manifest.capabilities[0].requiredSignals = [];
    weakened.capabilities[0].evidencePaths = [];
    weakened.capabilities[0].requiredSignalIds = [];
    expect(providerProvenFindingResolutions(weakened, "github").has("check:passing")).toBe(true);
    expect(providerProvenFindingResolutions(weakened, "github").has("capability:working")).toBe(false);
    const result = await persistActiveInspection(project, weakened, currentHead);
    expect(result).toMatchObject({ sourceStatus: "passed", effectiveStatus: "warning", unresolvedFindingCount: 2 });
    expect(store.calls.some((call) => call.value.event_type === "repository_verification_passed")).toBe(false);
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
  });
  it("preserves marker, evidence, signal and test catalog scope across all retained contracts", () => {
    const old = inspection().validation.manifest!;
    old.capabilities[0].usageAssertions = [{ id: "wired", path: "src/entry.ts", marker: "verifySecurity" }];
    old.verification.testCatalog = [{ id: "security", name: "Required security scope", kind: "security", signalId: "passing", workflow: ".github/workflows/security.yml" }];
    const current = structuredClone(old);
    expect(preservesHistoricalObligation("check:passing", current, old, [old])).toBe(true);
    expect(preservesHistoricalObligation("capability:working", current, old, [old])).toBe(true);
    current.capabilities[0].usageAssertions![0].marker = "unrelated";
    expect(preservesHistoricalObligation("capability:working", current, old, [old])).toBe(false);
    current.capabilities[0].usageAssertions = [];
    expect(preservesHistoricalObligation("capability:working", current, old, [old])).toBe(false);
    current.verification.testCatalog![0].kind = "lint";
    expect(preservesHistoricalObligation("check:passing", current, old, [old])).toBe(false);
    const earlier = structuredClone(old);
    earlier.capabilities[0].evidencePaths.push("src/mandatory.ts");
    expect(preservesHistoricalObligation("capability:working", old, old, [earlier, old])).toBe(false);
    const retired = structuredClone(old);
    retired.capabilities[0].status = "retired";
    expect(preservesHistoricalObligation("capability:working", old, old, [retired, old])).toBe(false);
  });
  it("keeps a current positive result open when linked history is missing or truncated", async () => {
    store.rows = [finding("check:passing"), finding("capability:working")];
    store.historicalCount = 101;
    await persistActiveInspection(project, inspection(), currentHead);
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
    store.historicalCount = 1;
    store.historicalRun = null;
    await persistActiveInspection(project, inspection(), currentHead);
    expect(store.rows.every((row) => row.status === "open")).toBe(true);
  });
  it("fails closed without a durable positive proof event", async () => {
    store.rows = [finding("check:passing")]; store.failProof = true;
    await expect(persistActiveInspection(project, inspection(), currentHead)).rejects.toThrow("repository_finding_resolution_proof_store_failed");
    expect(store.rows[0].status).toBe("open");
    expect(store.calls.some((call) => call.table === "repository_findings" && call.mode === "update")).toBe(false);
  });
  it("rolls back finding changes on an atomic outcome failure", async () => {
    store.rows = [finding("check:passing")]; store.failOutcome = true;
    await expect(persistActiveInspection(project, inspection(), currentHead)).rejects.toThrow("repository_finding_atomic_resolution_failed");
    const proof = store.calls.find((call) => call.value.event_type === "repository_finding_resolution_proof");
    expect(proof?.value.metadata).toMatchObject({ outcome_state: "pending_post_update_receipt" });
    expect(store.rows[0].status).toBe("open");
    expect(store.calls.some((call) => call.value.event_type === "repository_verification_passed")).toBe(false);
  });
  it("finalizes only after durable reconciliation and preserves initial warning on failure", async () => {
    const current = await persistActiveInspection(project, inspection(), currentHead);
    expect(current).toMatchObject({ sourceStatus: "passed", effectiveStatus: "passed", unresolvedFindingCount: 0 });
    expect(store.calls.find((call) => call.table === "repository_verification_runs" && call.mode === "insert")?.value.overall_status).toBe("warning");
    store.calls = []; store.failFinalization = true;
    await expect(persistActiveInspection(project, inspection(), currentHead)).rejects.toThrow("repository_verification_finalize_failed");
    expect(store.calls.find((call) => call.table === "repository_verification_runs" && call.mode === "insert")?.value.overall_status).toBe("warning");
    expect(store.calls.some((call) => call.value.event_type === "repository_verification_passed")).toBe(false);
  });
  it("rejects stale, wrong-provider, skipped and duplicate proof; retirement is not resolution", () => {
    const source = inspection();
    expect([...providerProvenFindingResolutions(source, "github")]).toEqual(["manifest:contract", "check:passing", "capability:working"]);
    expect(providerProvenFindingResolutions({ ...source, branch: "feature" }, "github").size).toBe(0);
    const duplicate = { ...source, checks: [...source.checks, source.checks[0]] };
    expect(providerProvenFindingResolutions(duplicate, "github").has("check:passing")).toBe(false);
    const skipped = { ...source, checks: [{ ...source.checks[0], status: "skipped" as const }, source.checks[1]] };
    expect(providerProvenFindingResolutions(skipped, "github").has("capability:working")).toBe(false);
  });
});
