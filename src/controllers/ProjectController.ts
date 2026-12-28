/**
 * ProjectController
 *
 * Refreshes exact repository identity, default branch SHA, and latest provider
 * verification signals. It reads the canonical project registry directly and
 * never depends on stale connection-column names.
 */

import { supabase } from "../lib/supabaseClient.js";
import type { MainReleaseProvenanceObservation, RequiredChecksObservation } from "../providers/RepositoryProvider.js";
import { classifyFcrBrowserWitness, verifyFcrLiveVersion } from "../proof-engine/fcrLiveVersion.js";
import { readFcrCloudflareDeployment, type FcrCloudflareDeployment } from "../proof-engine/fcrCloudflareDeployment.js";
import { providerForProject } from "../providers/providerFactory.js";
import type { ReconcileRequest, ReconcileResult } from "../reconciliation/types.js";
import { BaseController } from "./base.js";

interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  repo_provider: string;
  repo_identifier: string | null;
  status: "active" | "paused" | "archived";
  workspace_id?: string | null;
}

export class ProjectController extends BaseController {
  readonly name = "ProjectController";

  protected async reconcile(req: ReconcileRequest): Promise<ReconcileResult> {
    const { data, error } = await supabase
      .from("projects")
      .select("*")
      .eq("id", req.projectId)
      .maybeSingle();

    if (error) return this.retry(`Project lookup failed: ${error.message}`);
    if (!data) return this.retry(`Project ${req.projectId} not found`);

    const project = data as ProjectRow;
    if (project.status !== "active") {
      return this.done("converged", `Project ${project.slug} is ${project.status}`);
    }
    if (!project.repo_identifier) {
      return this.done(
        "converged",
        `Project ${project.slug} is active without a repository connection`,
      );
    }

    // Global platform credentials must never operate in a customer workspace.
    // Legacy rows without workspace_id retain their existing pre-migration path.
    const tenantWorkspace = typeof project.workspace_id === 'string' ? project.workspace_id.trim() : '';
    if (tenantWorkspace) {
      const { data: platformOwner, error: ownerError } = await supabase
        .from('founder_users').select('workspace_id')
        .eq('workspace_id', tenantWorkspace)
        .eq('account_role', 'platform_owner').maybeSingle();
      if (ownerError) return this.retry('Project workspace authority lookup failed');
      if (!platformOwner) {
        return this.done('converged', `Project ${project.slug} is tenant-scoped; platform provider automation is disabled`);
      }
    }

    try {
      const provider = providerForProject({
        repo_provider: project.repo_provider,
        slug: project.slug,
        repo_identifier: project.repo_identifier,
      });
      const live = await provider.getProject(project.slug);
      const ref = await provider.getRef(project.slug, live.defaultBranch);
      const signals = await provider.listVerificationSignals(project.slug, ref.commitSha);
      const canonical = project.slug === "sekret-bip"
        ? { repo: "jussray/Sekret-Bip", name: "Bip" }
        : project.slug === "founder-control-room"
          ? { repo: "jussray/founder-control-room", name: "FCR" }
          : null;
      let provenance: MainReleaseProvenanceObservation | null = null;
      let required: RequiredChecksObservation | null = null;
      let deployed: FcrCloudflareDeployment | null = null;
      let liveVersion: Awaited<ReturnType<typeof verifyFcrLiveVersion>> | null = null;
      let criticalJourneys: ReturnType<typeof classifyFcrBrowserWitness> | null = null;
      if (canonical) {
        const repo = canonical.repo.toLowerCase();
        if (project.repo_provider !== "github" || project.repo_identifier.toLowerCase() !== repo
          || live.provider !== "github" || live.locator.toLowerCase() !== repo
          || live.defaultBranch !== "main" || ref.name !== "main" || !/^[0-9a-f]{40}$/.test(ref.commitSha)) {
          return this.retry(`${canonical.name} launch proof requires the canonical GitHub main identity`);
        }
        if (project.slug === "founder-control-room") {
          // A denied or incomplete provider read cannot be promoted to green.
          [provenance, required, deployed, liveVersion, criticalJourneys] = await Promise.all([
            provider.readMainReleaseProvenance?.(project.slug, ref.commitSha).catch(() => null) ?? null,
            provider.readFcrRequiredChecks?.(project.slug, ref.commitSha).catch(() => null) ?? null,
            readFcrCloudflareDeployment(ref.commitSha, process.env.FCR_WORKER_DEPLOYMENT_READ_TOKEN),
            (provider.readFcrBrowserWitness?.(project.slug, ref.commitSha).catch(() => null) ?? Promise.resolve(null))
              .then(witness => verifyFcrLiveVersion(ref.commitSha, witness)),
            (provider.readFcrBrowserWitness?.(project.slug, ref.commitSha, "critical-journeys").catch(() => null) ?? Promise.resolve(null))
              .then(witness => classifyFcrBrowserWitness(witness)),
          ]);
        }
        const current = await provider.getRef(project.slug, "main");
        if (current.name !== "main" || current.commitSha !== ref.commitSha) {
          return this.retry(`${canonical.name} main moved during observation`);
        }
      }
      const observedAt = new Date().toISOString();
      const observedState = {
        projectId: project.slug,
        repository: {
          provider: live.provider,
          identifier: live.locator,
          name: live.name,
          active: live.isActive,
        },
        defaultBranch: live.defaultBranch,
        commitSha: ref.commitSha,
        committedAt: ref.committedAt ?? null,
        verificationSignals: signals.map((signal) => ({
          id: signal.id,
          name: signal.name,
          status: signal.status,
          commitSha: signal.commitSha,
          provider: signal.provider,
          startedAt: signal.startedAt ?? null,
          completedAt: signal.completedAt ?? null,
          detailsUrl: signal.detailsUrl ?? null,
        })),
        observedAt,
      };

      const { error: observationError } = await supabase
        .from("provider_observations")
        .upsert({
          project_id: project.id,
          provider: live.provider,
          resource_type: "repository",
          resource_id: live.locator,
          observed_state: observedState,
          observed_at: observedAt,
          source_event_id: req.sourceEventId ?? null,
        }, { onConflict: "project_id,provider,resource_type,resource_id" });
      if (observationError) {
        return this.retry(`Repository observation persistence failed: ${observationError.message}`);
      }

      if (canonical) {
        // A canonical head observation is not a check-policy, deployment or release attestation.
        const { error: proofError } = await supabase.from("project_events").insert({
          project_id: project.id,
          source_event_id: `proof:github:main-head:${req.sourceEventId ?? observedAt}:${ref.commitSha}`,
          event_type: "proof_signal",
          provider: "github",
          severity: "info",
          metadata: {
            id: "github:main-head",
            provider: "github",
            label: `Canonical ${canonical.name} main head`,
            status: "verified",
            evidence: [`commit:${ref.commitSha}`, `repository:${canonical.repo}`, "ref:refs/heads/main"],
            checkedAt: observedAt,
          },
        });
        if (proofError && proofError.code !== "23505") return this.retry(`${canonical.name} head proof persistence failed`);
      }

      if (project.slug === "founder-control-room") {
        const status = provenance?.status ?? "unknown";
        const run = provenance ? `workflow:${provenance.runId}:attempt:${provenance.attempt}` : null;
        const { error: proofError } = await supabase.from("project_events").insert({
          project_id: project.id,
          source_event_id: `proof:github:release-provenance:${req.sourceEventId ?? observedAt}:${ref.commitSha}`,
          event_type: "proof_signal",
          provider: "github",
          severity: status === "blocked" ? "warning" : "info",
          metadata: {
            id: "github:release-provenance",
            provider: "github",
            label: "FCR main release provenance",
            status,
            evidence: [`commit:${ref.commitSha}`, ...(run ? [run] : []),
              ...(provenance?.jobId ? [`job:${provenance.jobId}`] : [])],
            checkedAt: observedAt,
          },
        });
        if (proofError && proofError.code !== "23505") return this.retry("FCR release provenance persistence failed");
      }

      if (project.slug === "founder-control-room") {
        const status = required?.status ?? "unknown";
        const { error: proofError } = await supabase.from("project_events").insert({
          project_id: project.id,
          source_event_id: `proof:github:required-checks:${req.sourceEventId ?? observedAt}:${ref.commitSha}`,
          event_type: "proof_signal",
          provider: "github",
          severity: status === "blocked" ? "warning" : "info",
          metadata: {
            id: "github:required-checks",
            provider: "github",
            label: required ? `GitHub required checks (${required.passed}/${required.total} passed)` : "GitHub required checks unavailable",
            status,
            evidence: [`commit:${ref.commitSha}`, ...(required?.references ?? [])],
            checkedAt: observedAt,
          },
        });
        if (proofError && proofError.code !== "23505") return this.retry("FCR required check proof persistence failed");
      }

      if (project.slug === "founder-control-room") {
        const status = deployed?.status ?? "unknown";
        const { error: proofError } = await supabase.from("project_events").insert({
          project_id: project.id,
          source_event_id: `proof:cloudflare:deployed-version:${req.sourceEventId ?? observedAt}:${ref.commitSha}`,
          event_type: "proof_signal",
          provider: "cloudflare",
          severity: status === "blocked" ? "warning" : "info",
          metadata: {
            id: "cloudflare:deployed-version",
            provider: "cloudflare",
            label: "FCR production Worker deployment version",
            status,
            evidence: [`commit:${ref.commitSha}`, ...(deployed?.references ?? [])],
            checkedAt: observedAt,
          },
        });
        if (proofError && proofError.code !== "23505") return this.retry("FCR Cloudflare deployment proof persistence failed");
      }

      if (project.slug === "founder-control-room") {
        for (const [id, label, proof] of [
          ["playwright:live-version", "FCR exact production browser version", liveVersion],
          ["playwright:critical-journeys", "FCR production founder and member journeys", criticalJourneys],
        ] as const) {
          const status = proof?.status ?? "unknown";
          const { error: proofError } = await supabase.from("project_events").insert({
            project_id: project.id,
            source_event_id: `proof:${id}:${req.sourceEventId ?? observedAt}:${ref.commitSha}`,
            event_type: "proof_signal",
            provider: "playwright",
            severity: status === "blocked" ? "warning" : "info",
            metadata: {
              id,
              provider: "playwright",
              label,
              status,
              evidence: [`commit:${ref.commitSha}`, ...(proof?.references ?? [])],
              checkedAt: proof?.checkedAt ?? null,
            },
          });
          if (proofError && proofError.code !== "23505") return this.retry(`FCR ${id} proof persistence failed`);
        }
      }

      this.log("info", "Project observation refreshed", {
        projectId: project.id,
        projectSlug: project.slug,
        repository: live.locator,
        commitSha: ref.commitSha,
        signalCount: signals.length,
      });

      return {
        status: "converged",
        observedChanges: [{
          resourceType: "repository",
          resourceId: live.locator,
          field: "commitSha",
          previousValue: null,
          newValue: ref.commitSha,
        }],
        proposedActions: [],
        evidenceIds: [],
        requiresApproval: false,
        message: `Observed ${live.locator}@${ref.commitSha}`,
      };
    } catch (error) {
      return this.retry(error instanceof Error ? error.message : String(error));
    }
  }

  private retry(message: string): ReconcileResult {
    return {
      status: "retry",
      observedChanges: [],
      proposedActions: [],
      evidenceIds: [],
      requiresApproval: false,
      retryAfter: new Date(Date.now() + 5 * 60_000).toISOString(),
      message,
    };
  }

  private done(status: ReconcileResult["status"], message: string): ReconcileResult {
    return {
      status,
      observedChanges: [],
      proposedActions: [],
      evidenceIds: [],
      requiresApproval: false,
      message,
    };
  }
}
