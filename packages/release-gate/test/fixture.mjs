// A small, fully-valid bundle + matching live source. Defect tests clone
// this and break exactly one property — the same reproductions the R4 audit
// performed, at fixture scale.

export function cleanBundle() {
  return {
    repositories: [
      {
        name: "alpha",
        serviceBindings: ["svc-alpha"],
        workerName: "worker-alpha",
        release: { deployedSha: "aaa111", expectedSha: "aaa111" },
        providerMapping: {
          github: { resourceId: "1001", verifiedAt: "2026-12-02T00:00:00Z", evidenceSource: "live-github-inventory" },
          cloudflare: { workerName: "worker-alpha", resourceId: "w-alpha", verifiedAt: "2026-12-02T00:00:00Z" },
          supabase: { projectRef: "proj-alpha" },
        },
      },
      {
        name: "beta",
        serviceBindings: ["svc-beta"],
        release: { deployedSha: "bbb222", expectedSha: "bbb222" },
        providerMapping: {
          github: { resourceId: "1002", verifiedAt: "2026-12-02T00:00:00Z", evidenceSource: "live-github-inventory" },
          supabase: { projectRef: "proj-beta" },
        },
      },
    ],
    providerSnapshots: {
      github: { hash: "gh-hash-1" },
      cloudflare: { hash: "cf-hash-1" },
      supabase: { hash: "sb-hash-1" },
    },
    cutover: {
      workerName: "worker-alpha",
      workerId: "w-alpha",
      workerVersion: "v7",
      rollbackSnapshot: { id: "snap-1", hash: "rb-hash-1" },
    },
  };
}

export function cleanLive() {
  return {
    observedAt: "2026-12-02T00:00:00Z",
    inventory: [
      { name: "alpha", id: "1001" },
      { name: "beta", id: "1002" },
    ],
    approvedReleases: {
      alpha: { sha: "aaa111", source: "github-live-read", observedAt: "2026-12-02T00:00:00Z" },
      beta: { sha: "bbb222", source: "github-live-read", observedAt: "2026-12-02T00:00:00Z" },
    },
    workers: { "worker-alpha": { id: "w-alpha", version: "v7", repository: "alpha" } },
    supabaseProjects: { alpha: { projectRef: "proj-alpha" } },
    providerSnapshots: {
      github: { hash: "gh-hash-1" },
      cloudflare: { hash: "cf-hash-1" },
      supabase: { hash: "sb-hash-1" },
    },
  };
}

export const clone = (o) => JSON.parse(JSON.stringify(o));
