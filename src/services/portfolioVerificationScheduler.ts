import { enqueueReconcile } from "../events/outbox.js";
import { supabase } from "../lib/supabaseClient.js";
import type { SupabaseClient } from "@supabase/supabase-js";

interface VerificationProject {
  id: string;
  slug: string;
  repo_identifier: string;
  verification_cadence_minutes: number;
}

/**
 * Enqueues only due repositories and never replaces an already-pending retry.
 * The minute-level Cloudflare cron is therefore cheap: most cycles enqueue
 * nothing, while provider outages keep their bounded retry timestamp intact.
 */
export async function enqueueDuePortfolioVerification(client: SupabaseClient = supabase): Promise<number> {
  const { data: projects, error: projectError } = await client
    .from("projects")
    .select("id,slug,repo_identifier,verification_cadence_minutes")
    .eq("status", "active")
    .eq("verification_enabled", true)
    .not("repo_identifier", "is", null);
  if (projectError) throw new Error(`verification_project_list_failed:${projectError.message}`);

  const candidates = (projects ?? []) as VerificationProject[];
  if (candidates.length === 0) return 0;

  const projectIds = candidates.map((project) => project.id);
  const [{ data: activeRows, error: activeError }, { data: recentRuns, error: runError }] = await Promise.all([
    client
      .from("controller_outbox")
      .select("project_id")
      .eq("controller", "ManifestController")
      .is("completed_at", null)
      .in("project_id", projectIds),
    client
      .from("repository_verification_runs")
      .select("project_id,received_at")
      .in("project_id", projectIds)
      .order("received_at", { ascending: false })
      .limit(Math.max(100, projectIds.length * 20)),
  ]);
  if (activeError) throw new Error(`verification_outbox_read_failed:${activeError.message}`);
  if (runError) throw new Error(`verification_run_read_failed:${runError.message}`);

  const activeProjectIds = new Set((activeRows ?? []).map((row) => String(row.project_id)));
  const latestRunByProject = new Map<string, number>();
  for (const row of recentRuns ?? []) {
    const projectId = String(row.project_id);
    if (latestRunByProject.has(projectId)) continue;
    latestRunByProject.set(projectId, Date.parse(String(row.received_at)) || 0);
  }

  const now = Date.now();
  let enqueued = 0;
  for (const project of candidates) {
    if (activeProjectIds.has(project.id)) continue;
    const cadenceMs = Math.max(5, project.verification_cadence_minutes || 15) * 60_000;
    const lastRunAt = latestRunByProject.get(project.id) ?? 0;
    if (lastRunAt > 0 && now - lastRunAt < cadenceMs) continue;

    // Completed work may be a terminal failure; throttle attempts without renewing evidence.
    const { data: completedRows, error: completedError } = await client
      .from("controller_outbox")
      .select("completed_at")
      .eq("controller", "ManifestController")
      .eq("project_id", project.id)
      .not("completed_at", "is", null)
      .order("completed_at", { ascending: false })
      .limit(1);
    if (completedError) throw new Error(`verification_completion_read_failed:${completedError.message}`);
    const lastCompletedAt = Date.parse(String(completedRows?.[0]?.completed_at ?? "")) || 0;
    if (lastCompletedAt > 0 && now - lastCompletedAt < cadenceMs) continue;

    await enqueueReconcile({
      projectId: project.id,
      controller: "ManifestController",
      resourceId: project.repo_identifier,
      reason: "periodic_resync",
    }, {}, client);
    enqueued += 1;
  }

  // The deployed-identity signal deduplicates one event per deployed SHA.
  // A newer main can arrive while that SHA stays unchanged; ManifestController
  // does not collect active provider deployment proof. Reobserve only the
  // already enabled canonical FCR project via the existing ProjectController
  // and minute-cron cadence. The controller independently verifies main and
  // active provider identity; this queue entry grants no release authority.
  const founder = candidates.find(project => project.slug === "founder-control-room");
  if (founder) {
    const [{ data: pending, error: pendingError }, { data: completed, error: completedError }] = await Promise.all([
      supabase.from("controller_outbox").select("project_id")
        .eq("controller", "ProjectController").eq("project_id", founder.id)
        .is("completed_at", null).limit(1),
      supabase.from("controller_outbox").select("completed_at")
        .eq("controller", "ProjectController").eq("project_id", founder.id)
        .not("completed_at", "is", null)
        .order("completed_at", { ascending: false }).limit(1),
    ]);
    if (pendingError || completedError) throw new Error("founder_deployment_proof_queue_read_failed");
    const configuredCadence = Number(founder.verification_cadence_minutes);
    const cadenceMs = Math.max(15, Number.isFinite(configuredCadence) ? configuredCadence : 15) * 60_000;
    const latestCompleted = Date.parse(String(completed?.[0]?.completed_at ?? "")) || 0;
    // Respect pending work and completion cooldown; existing controller leases
    // handle concurrent outbox workers. Do not claim exactly-once scheduling.
    if (!(pending?.length) && !(latestCompleted > 0 && now - latestCompleted < cadenceMs)) {
      await enqueueReconcile({
        projectId: founder.id,
        controller: "ProjectController",
        resourceId: founder.repo_identifier,
        reason: "periodic_resync",
      }, {}, client);
      enqueued += 1;
    }
  }

  return enqueued;
}
