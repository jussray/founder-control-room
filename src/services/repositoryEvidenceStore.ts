import { supabase } from "../lib/supabaseClient.js";
import { findingResolutionEligible, preservesHistoricalObligation, providerProvenFindingResolutions } from "./repositoryFindingResolution.js";
import { parseRepositoryManifest } from "./repositoryVerification.js";
import type {
  CapabilityObservation,
  RepositoryManifest,
  CheckObservation,
  RepositoryManifestInspection,
  RepositoryVerificationPacket,
} from "../types/repositoryVerification.js";

export interface RegisteredProjectRow {
  id: string;
  slug: string;
  name: string;
  repo_provider: string;
  repo_identifier: string;
}

interface FindingInput {
  fingerprint: string;
  category: "manifest" | "check" | "capability" | "runtime" | "provider";
  severity: "low" | "medium" | "high" | "critical";
  title: string;
  detail: string | null;
  suggestedAction: string;
}

function checkFindings(checks: CheckObservation[]): FindingInput[] {
  return checks
    .filter((check) => check.required && check.status !== "passed")
    .map((check) => ({
      fingerprint: `check:${check.id}`,
      category: "check" as const,
      severity: ["failed", "missing", "cancelled"].includes(check.status)
        ? "high" as const
        : "medium" as const,
      title: `${check.name} is not proven`,
      detail: `Required signal ${check.id} is ${check.status}.`,
      suggestedAction: `Inspect the ${check.name} workflow at the exact commit and prepare a repair mission.`,
    }));
}

function capabilityFindings(
  capabilities: CapabilityObservation[],
): FindingInput[] {
  return capabilities
    .filter((capability) => capability.observedStatus === "drifted")
    .map((capability) => ({
      fingerprint: `capability:${capability.id}`,
      category: "capability" as const,
      severity: "high" as const,
      title: `Capability ${capability.id} drifted from its code contract`,
      detail: capability.reason,
      suggestedAction: `Compare evidence paths, required checks, and code-usage assertions for ${capability.id}, then prepare a bounded repair mission.`,
    }));
}

function inspectionFindings(
  inspection: RepositoryManifestInspection,
): FindingInput[] {
  const manifestFindings = inspection.validation.valid
    ? []
    : [{
        fingerprint: "manifest:contract",
        category: "manifest" as const,
        severity: "high" as const,
        title: "Repository manifest is missing or invalid",
        detail: inspection.validation.errors.join("; "),
        suggestedAction: "Repair .control-room/repository.manifest.json before trusting capability claims.",
      }];
  return [
    ...manifestFindings,
    ...checkFindings(inspection.checks),
    ...capabilityFindings(inspection.capabilities),
  ];
}

async function syncFindings(
  project: RegisteredProjectRow,
  runId: string,
  findings: FindingInput[],
  resolution?: { proven: ReadonlySet<string>; observedAt: string; commitSha: string; manifest: RepositoryManifest | null; assertCurrentHead: () => Promise<void> },
): Promise<string[]> {
  const now = new Date().toISOString();

  for (const finding of findings) {
    const { error } = await supabase
      .from("repository_findings")
      .upsert({
        project_id: project.id,
        verification_run_id: runId,
        fingerprint: finding.fingerprint,
        category: finding.category,
        severity: finding.severity,
        status: "open",
        title: finding.title,
        detail: finding.detail,
        suggested_action: finding.suggestedAction,
        last_seen_at: now,
        resolved_at: null,
      }, { onConflict: "project_id,fingerprint" });
    if (error) throw new Error(`repository_finding_upsert_failed:${error.message}`);
  }

  // Signed repo-local packets can report problems but cannot prove that an
  // omitted prior obligation was resolved. Only a current independent scan can.
  if (!resolution || !resolution.proven.size) return [];
  const active = new Set(findings.map((finding) => finding.fingerprint));
  const { data: existing, error: existingError } = await supabase
    .from("repository_findings")
    .select("id,fingerprint,status,last_seen_at,verification_run_id")
    .eq("project_id", project.id)
    .in("category", ["manifest", "check", "capability"])
    .eq("status", "open");
  if (existingError) {
    throw new Error(`repository_finding_read_failed:${existingError.message}`);
  }

  const eligible = (existing ?? []).filter((finding) =>
    findingResolutionEligible(finding, active, resolution.proven, resolution.observedAt));
  if (eligible.length === 0 || !resolution.manifest) return [];

  // An existing unresolved finding may outlive several revisions of its
  // declaration. Demand complete, scoped history; never resolve on a truncated
  // response or when the linked historical active observation is unavailable.
  const scoped = eligible.filter((finding) => finding.fingerprint !== "manifest:contract");
  const candidates = eligible.filter((finding) => finding.fingerprint === "manifest:contract");
  const historicalRunIds: string[] = [];
  const historicalManifestHashes = new Set<string>();
  if (scoped.length > 0) {
    const { data: rows, count, error: historyError } = await supabase
      .from("project_manifests")
      .select("commit_sha,content_hash,parsed_manifest", { count: "exact" })
      .eq("project_id", project.id)
      .eq("repository_provider", project.repo_provider)
      .eq("repository_identifier", project.repo_identifier)
      .eq("validation_status", "valid")
      .limit(101);
    if (historyError) throw new Error(`repository_finding_history_read_failed:${historyError.message}`);
    if (rows && count !== null && count === rows.length && count > 0 && count <= 100) {
      const history = rows.map((row) => ({
        commitSha: row.commit_sha, hash: row.content_hash,
        parsed: parseRepositoryManifest(JSON.stringify(row.parsed_manifest), project),
      }));
      if (history.every((row) => row.parsed.valid && row.parsed.manifest
        && row.parsed.manifest.repository.defaultBranch === resolution.manifest?.repository.defaultBranch)) {
        for (const finding of scoped) {
          if (!finding.verification_run_id) continue;
          const { data: historical, error: historicalError } = await supabase
            .from("repository_verification_runs")
            .select("id,commit_sha,manifest_hash,checks,capabilities")
            .eq("id", finding.verification_run_id)
            .eq("project_id", project.id)
            .eq("repository_provider", project.repo_provider)
            .eq("repository_identifier", project.repo_identifier)
            .eq("branch", resolution.manifest.repository.defaultBranch)
            .eq("source", "active_scan")
            .eq("signature_verified", true)
            .maybeSingle();
          if (historicalError) throw new Error(`repository_finding_history_run_read_failed:${historicalError.message}`);
          const [category, id] = finding.fingerprint.split(":", 2);
          const priorFailure = category === "check"
            ? Array.isArray(historical?.checks) && historical.checks.some((check: CheckObservation) =>
              check.id === id && check.required && check.status !== "passed")
            : category === "capability" && Array.isArray(historical?.capabilities)
              && historical.capabilities.some((capability: CapabilityObservation) =>
                capability.id === id && capability.observedStatus === "drifted");
          const linked = history.filter((row) => row.commitSha === historical?.commit_sha && row.hash === historical?.manifest_hash);
          if (!historical || !priorFailure || linked.length !== 1 || !linked[0].parsed.manifest) continue;
          if (!preservesHistoricalObligation(finding.fingerprint, resolution.manifest, linked[0].parsed.manifest,
            history.map((row) => row.parsed.manifest!))) continue;
          candidates.push(finding);
          historicalRunIds.push(String(historical.id));
          for (const row of history) historicalManifestHashes.add(row.hash);
        }
      }
    }
  }
  if (candidates.length === 0) return [];
  await resolution.assertCurrentHead();

  // Record the exact positive source proof before changing any finding. Unlike
  // the general same-commit event, this id is scoped to this verification run.
  // It records candidate eligibility, not a successful state transition.
  const { error: proofError } = await supabase.from("project_events").insert({
    project_id: project.id,
    source_event_id: `repo-resolution-proof:${runId}`,
    event_type: "repository_finding_resolution_proof",
    severity: "info",
    provider: project.repo_provider,
    decision: "source_proof_only",
    metadata: {
      commit_sha: resolution.commitSha,
      verified_at: resolution.observedAt,
      verification_run_id: runId,
      eligible_finding_fingerprints: candidates.map((finding) => finding.fingerprint),
      candidate_bindings: candidates.map(({ id, fingerprint, last_seen_at, verification_run_id }) => ({ id, fingerprint, last_seen_at, verification_run_id })),
      historical_verification_run_ids: [...new Set(historicalRunIds)],
      historical_manifest_hashes: [...historicalManifestHashes],
      outcome_state: "pending_post_update_receipt",
    },
  });
  if (proofError) throw new Error(`repository_finding_resolution_proof_store_failed:${proofError.message}`);

  // Re-observe the exact head before entering the single database-atomic CAS
  // + outcome receipt operation. A missing RPC, exception, or failed outcome
  // insert cannot resolve any finding; no fallback update is permitted.
  await resolution.assertCurrentHead();
  const { data: resolved, error: resolveError } = await supabase.rpc("resolve_repository_findings_with_receipt", {
    p_project_id: project.id,
    p_run_id: runId,
    p_commit_sha: resolution.commitSha,
  });
  if (resolveError) throw new Error(`repository_finding_atomic_resolution_failed:${resolveError.message}`);
  const approved = new Set(candidates.map((finding) => finding.fingerprint));
  if (!Array.isArray(resolved) || resolved.some((fingerprint) => typeof fingerprint !== "string" || !approved.has(fingerprint))
      || new Set(resolved).size !== resolved.length) {
    throw new Error("repository_finding_atomic_resolution_invalid_receipt");
  }
  return resolved as string[];
}

async function upsertCapabilities(
  project: RegisteredProjectRow,
  commitSha: string,
  scannedAt: string,
  capabilities: CapabilityObservation[],
): Promise<void> {
  for (const capability of capabilities) {
    const { error } = await supabase
      .from("repository_capability_evidence")
      .upsert({
        project_id: project.id,
        capability_id: capability.id,
        claimed_status: capability.claimedStatus,
        observed_status: capability.observedStatus,
        evidence_paths: capability.evidencePaths,
        missing_evidence_paths: capability.missingEvidencePaths,
        required_signal_ids: capability.requiredSignalIds,
        failed_signal_ids: capability.failedSignalIds,
        usage_assertion_ids: capability.usageAssertionIds,
        failed_usage_assertion_ids: capability.failedUsageAssertionIds,
        reason: capability.reason,
        commit_sha: commitSha,
        last_verified_at: scannedAt,
        updated_at: new Date().toISOString(),
      }, { onConflict: "project_id,capability_id" });
    if (error) {
      throw new Error(`repository_capability_upsert_failed:${error.message}`);
    }
  }
}

export interface PersistedRepositoryInspection {
  runId: string;
  sourceStatus: RepositoryManifestInspection["overallStatus"];
  effectiveStatus: RepositoryManifestInspection["overallStatus"];
  unresolvedFindingCount: number;
}

export function effectiveRepositoryStatus(
  sourceStatus: RepositoryManifestInspection["overallStatus"],
  unresolvedFindingCount: number,
): RepositoryManifestInspection["overallStatus"] {
  if (sourceStatus === "failed") return "failed";
  return sourceStatus === "warning" || !Number.isSafeInteger(unresolvedFindingCount)
    || unresolvedFindingCount !== 0 ? "warning" : "passed";
}

export async function persistActiveInspection(
  project: RegisteredProjectRow,
  inspection: RepositoryManifestInspection,
  assertCurrentHead: () => Promise<void>,
): Promise<PersistedRepositoryInspection> {
  const manifest = inspection.validation.manifest;

  // Verify before any manifest, verification-run or capability state writes.
  await assertCurrentHead();
  const { error: supersedeError } = await supabase
    .from("project_manifests")
    .update({ superseded_at: inspection.scannedAt })
    .eq("project_id", project.id)
    .is("superseded_at", null);
  if (supersedeError) {
    throw new Error(`manifest_supersede_failed:${supersedeError.message}`);
  }

  const { error: manifestError } = await supabase
    .from("project_manifests")
    .upsert({
      project_id: project.id,
      repository_provider: project.repo_provider,
      repository_identifier: project.repo_identifier,
      path: inspection.manifestPath,
      commit_sha: inspection.commitSha,
      content_hash: inspection.manifestHash,
      schema_version: manifest?.schemaVersion ?? "unknown",
      parsed_manifest: manifest ?? {},
      validation_status: inspection.validation.valid ? "valid" : "invalid",
      validation_errors: inspection.validation.errors,
      default_branch: inspection.branch,
      imported_at: inspection.scannedAt,
      observed_at: inspection.scannedAt,
      superseded_at: null,
    }, { onConflict: "project_id,commit_sha,content_hash" });
  if (manifestError) throw new Error(`manifest_store_failed:${manifestError.message}`);

  const { data: run, error: runError } = await supabase
    .from("repository_verification_runs")
    .insert({
      project_id: project.id,
      source: "active_scan",
      repository_provider: project.repo_provider,
      repository_identifier: project.repo_identifier,
      branch: inspection.branch,
      commit_sha: inspection.commitSha,
      manifest_hash: inspection.manifestHash,
      // The source scan is NOT the effective status until findings/outcomes are reconciled.
      overall_status: inspection.overallStatus === "failed" ? "failed" : "warning",
      checks: inspection.checks,
      capabilities: inspection.capabilities,
      runner: { provider: project.repo_provider, mode: "control-room-active-scan", source_scan_status: inspection.overallStatus, resolution_complete: false },
      signature_verified: true,
      scanned_at: inspection.scannedAt,
    })
    .select("id")
    .single();
  if (runError || !run) {
    throw new Error(`verification_run_store_failed:${runError?.message ?? "missing row"}`);
  }

  await upsertCapabilities(
    project,
    inspection.commitSha,
    inspection.scannedAt,
    inspection.capabilities,
  );
  await syncFindings(
    project,
    String(run.id),
    inspectionFindings(inspection),
    {
      proven: providerProvenFindingResolutions(inspection, project.repo_provider),
      observedAt: inspection.scannedAt,
      commitSha: inspection.commitSha,
      manifest,
      assertCurrentHead,
    },
  );

  // Finalization records an effective status and receipt atomically. Existing
  // open findings (including prior obligations with missing/changed history)
  // hold a passing source scan at warning. Failed finalization leaves the
  // initially persisted non-green run and all previously committed evidence.
  await assertCurrentHead();
  const { data: finalized, error: finalizationError } = await supabase.rpc("finalize_repository_verification_run", {
    p_project_id: project.id,
    p_run_id: String(run.id),
    p_commit_sha: inspection.commitSha,
  });
  if (finalizationError) throw new Error(`repository_verification_finalize_failed:${finalizationError.message}`);
  const sourceStatus = finalized?.sourceStatus;
  const effectiveStatus = finalized?.effectiveStatus;
  const unresolvedFindingCount = finalized?.unresolvedFindingCount;
  const recordedEffectiveStatus = finalized?.recordedEffectiveStatus;
  const expectedEffective = effectiveRepositoryStatus(sourceStatus, unresolvedFindingCount);
  const boundedEffective = recordedEffectiveStatus === "failed" || expectedEffective === "failed" ? "failed"
    : recordedEffectiveStatus === "warning" || expectedEffective === "warning" ? "warning" : "passed";
  if (sourceStatus !== inspection.overallStatus || !Number.isSafeInteger(unresolvedFindingCount)
      || unresolvedFindingCount < 0 || !["passed","warning","failed"].includes(recordedEffectiveStatus) || effectiveStatus !== boundedEffective) {
    throw new Error("repository_verification_finalize_invalid_receipt");
  }
  return { runId: String(run.id), sourceStatus, effectiveStatus, unresolvedFindingCount };
}

function packetOverallStatus(
  packet: RepositoryVerificationPacket,
): "passed" | "warning" | "failed" {
  if (
    packet.checks.some(
      (check) => check.required && ["failed", "cancelled"].includes(check.status),
    )
    || packet.capabilities.some(
      (capability) => capability.observedStatus === "drifted",
    )
  ) return "failed";
  // The packet is signed but its own check/capability list can be partial.
  // Record self-reported observations without granting an overall green from
  // omissions. Only the independent active inspection can establish that.
  return "warning";
}

export async function persistRepositoryPacket(
  project: RegisteredProjectRow,
  deliveryId: string,
  packet: RepositoryVerificationPacket,
): Promise<string> {
  const overallStatus = packetOverallStatus(packet);
  const capabilities: CapabilityObservation[] = packet.capabilities.map((capability) => ({
    id: capability.id,
    claimedStatus: capability.claimedStatus,
    observedStatus: capability.observedStatus,
    evidencePaths: capability.evidencePaths,
    missingEvidencePaths: [],
    requiredSignalIds: [],
    failedSignalIds: [],
    usageAssertionIds: capability.usageAssertionIds ?? [],
    failedUsageAssertionIds: capability.failedUsageAssertionIds ?? [],
    usageAssertions: [],
    reason: capability.reason ?? null,
  }));

  const { data: run, error: runError } = await supabase
    .from("repository_verification_runs")
    .upsert({
      project_id: project.id,
      source: "repo_ping",
      delivery_id: deliveryId,
      repository_provider: packet.repository.provider,
      repository_identifier: packet.repository.identifier,
      branch: packet.branch,
      commit_sha: packet.commitSha,
      manifest_hash: packet.manifestHash,
      overall_status: overallStatus,
      checks: packet.checks,
      capabilities: packet.capabilities,
      runner: packet.runner,
      signature_verified: true,
      scanned_at: packet.generatedAt,
    }, { onConflict: "project_id,source,delivery_id" })
    .select("id")
    .single();
  if (runError || !run) {
    throw new Error(`verification_packet_store_failed:${runError?.message ?? "missing row"}`);
  }

  await upsertCapabilities(project, packet.commitSha, packet.generatedAt, capabilities);

  const checkObservations: CheckObservation[] = packet.checks.map((check) => ({
    id: check.id,
    name: check.name,
    required: check.required,
    status: check.status === "pending" ? "running" : check.status,
    signal: null,
  }));
  await syncFindings(project, String(run.id), [
    ...checkFindings(checkObservations),
    ...capabilityFindings(capabilities),
  ]);

  const { error: eventError } = await supabase.from("project_events").insert({
    project_id: project.id,
    source_event_id: `repo-ping:${deliveryId}`,
    event_type: `repository_ping_${overallStatus}`,
    severity: overallStatus === "failed"
      ? "error"
      : overallStatus === "warning"
        ? "warning"
        : "info",
    provider: packet.runner.provider,
    decision: overallStatus === "passed" ? "verified" : "attention_required",
    metadata: {
      commit_sha: packet.commitSha,
      branch: packet.branch,
      manifest_hash: packet.manifestHash,
      runner_id: packet.runner.runId ?? null,
      runner_url: packet.runner.detailsUrl ?? null,
      failed_usage_assertions: packet.capabilities.flatMap(
        (capability) => (capability.failedUsageAssertionIds ?? []).map(
          (assertionId) => `${capability.id}:${assertionId}`,
        ),
      ),
    },
  });
  if (eventError && eventError.code !== "23505") {
    throw new Error(`repository_ping_event_failed:${eventError.message}`);
  }

  return String(run.id);
}
