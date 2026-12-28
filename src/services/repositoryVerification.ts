import { createHash } from "node:crypto";
import type {
  RepositoryProvider,
  VerificationSignal,
} from "../providers/RepositoryProvider.js";
import {
  REPOSITORY_MANIFEST_PATH,
  REPOSITORY_MANIFEST_SCHEMA_VERSION,
  type CapabilityDeclaration,
  type CapabilityObservation,
  type CheckObservation,
  type ManifestValidationResult,
  type RepositoryManifest,
  type RepositoryManifestInspection,
  type RepositoryTestDeclaration,
  type RepositoryTestKind,
  type RequiredSignalDeclaration,
  type UsageAssertionDeclaration,
  type UsageAssertionObservation,
} from "../types/repositoryVerification.js";

export interface RegistryProjectIdentity {
  slug: string;
  repo_provider: string;
  repo_identifier: string;
}

const TEST_KINDS = new Set<RepositoryTestKind>([
  "typecheck",
  "lint",
  "unit",
  "integration",
  "e2e",
  "contract",
  "security",
  "build",
  "deployment",
  "other",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function stringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(nonEmptyString);
}

function unique(values: string[]): boolean {
  return new Set(values).size === values.length;
}

function safeRepositoryPath(value: string): boolean {
  return value.length > 0
    && !value.startsWith("/")
    && !/^[A-Za-z]:/.test(value)
    && !value.includes("\\")
    && !/[\u0000-\u001f\u007f\u2028\u2029]/.test(value)
    && !value.split("/").includes("..");
}

function validSingleLine(value: string, maxLength: number): boolean {
  return value.length <= maxLength
    && !value.includes("\n")
    && !value.includes("\r")
    && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value);
}

function validMarker(value: string): boolean {
  return validSingleLine(value, 160);
}

function parseRequiredSignals(
  value: unknown,
  errors: string[],
): RequiredSignalDeclaration[] {
  if (!Array.isArray(value)) {
    errors.push("verification.requiredSignals must be an array");
    return [];
  }

  const signals: RequiredSignalDeclaration[] = [];
  value.forEach((candidate, index) => {
    if (!isRecord(candidate)) {
      errors.push(`verification.requiredSignals[${index}] must be an object`);
      return;
    }
    if (!nonEmptyString(candidate.id)) {
      errors.push(`verification.requiredSignals[${index}].id is required`);
      return;
    }
    if (!nonEmptyString(candidate.name)) {
      errors.push(`verification.requiredSignals[${index}].name is required`);
      return;
    }
    if (candidate.required !== undefined && typeof candidate.required !== "boolean") {
      errors.push(`verification.requiredSignals[${index}].required must be boolean`);
      return;
    }
    signals.push({
      id: candidate.id,
      name: candidate.name,
      required: candidate.required ?? true,
    });
  });

  if (!unique(signals.map((signal) => signal.id))) {
    errors.push("verification.requiredSignals ids must be unique");
  }
  return signals;
}

function parseTestCatalog(
  value: unknown,
  signalIds: Set<string>,
  errors: string[],
): RepositoryTestDeclaration[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push("verification.testCatalog must be an array");
    return [];
  }

  const tests: RepositoryTestDeclaration[] = [];
  value.forEach((candidate, index) => {
    const prefix = `verification.testCatalog[${index}]`;
    if (!isRecord(candidate)) {
      errors.push(`${prefix} must be an object`);
      return;
    }
    if (!nonEmptyString(candidate.id)) {
      errors.push(`${prefix}.id is required`);
      return;
    }
    if (!nonEmptyString(candidate.name)) {
      errors.push(`${prefix}.name is required`);
      return;
    }
    if (!TEST_KINDS.has(candidate.kind as RepositoryTestKind)) {
      errors.push(`${prefix}.kind is unsupported`);
      return;
    }
    if (!nonEmptyString(candidate.signalId) || !signalIds.has(candidate.signalId)) {
      errors.push(`${prefix}.signalId must reference a declared signal`);
      return;
    }
    if (candidate.required !== undefined && typeof candidate.required !== "boolean") {
      errors.push(`${prefix}.required must be boolean`);
      return;
    }

    const command = candidate.command;
    const workflow = candidate.workflow;
    if (command === undefined && workflow === undefined) {
      errors.push(`${prefix} must declare command or workflow`);
      return;
    }
    if (
      command !== undefined
      && (!nonEmptyString(command) || !validSingleLine(command, 500))
    ) {
      errors.push(`${prefix}.command must be a single-line value of at most 500 characters`);
      return;
    }
    if (
      workflow !== undefined
      && (!nonEmptyString(workflow) || !safeRepositoryPath(workflow))
    ) {
      errors.push(`${prefix}.workflow must be a safe repository-relative path`);
      return;
    }

    const artifactPaths = candidate.artifactPaths ?? [];
    if (!stringArray(artifactPaths)) {
      errors.push(`${prefix}.artifactPaths must be a string array`);
      return;
    }
    if (!artifactPaths.every(safeRepositoryPath)) {
      errors.push(`${prefix}.artifactPaths must be repository-relative and traversal-free`);
      return;
    }
    if (!unique(artifactPaths)) {
      errors.push(`${prefix}.artifactPaths must be unique`);
      return;
    }

    tests.push({
      id: candidate.id,
      name: candidate.name,
      kind: candidate.kind as RepositoryTestKind,
      signalId: candidate.signalId,
      required: candidate.required ?? true,
      command: command as string | undefined,
      workflow: workflow as string | undefined,
      artifactPaths,
    });
  });

  if (!unique(tests.map((test) => test.id))) {
    errors.push("verification.testCatalog ids must be unique");
  }
  return tests;
}

function parseUsageAssertions(
  value: unknown,
  capabilityIndex: number,
  errors: string[],
): UsageAssertionDeclaration[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    errors.push(`capabilities[${capabilityIndex}].usageAssertions must be an array`);
    return [];
  }

  const assertions: UsageAssertionDeclaration[] = [];
  value.forEach((candidate, index) => {
    const prefix = `capabilities[${capabilityIndex}].usageAssertions[${index}]`;
    if (!isRecord(candidate)) {
      errors.push(`${prefix} must be an object`);
      return;
    }
    if (!nonEmptyString(candidate.id)) {
      errors.push(`${prefix}.id is required`);
      return;
    }
    if (!nonEmptyString(candidate.path) || !safeRepositoryPath(candidate.path)) {
      errors.push(`${prefix}.path must be a safe repository-relative path`);
      return;
    }
    if (!nonEmptyString(candidate.marker) || !validMarker(candidate.marker)) {
      errors.push(`${prefix}.marker must be a single-line value of at most 160 characters`);
      return;
    }
    if (candidate.description !== undefined && !nonEmptyString(candidate.description)) {
      errors.push(`${prefix}.description must be a non-empty string when present`);
      return;
    }

    assertions.push({
      id: candidate.id,
      path: candidate.path,
      marker: candidate.marker,
      description: candidate.description as string | undefined,
    });
  });

  if (!unique(assertions.map((assertion) => assertion.id))) {
    errors.push(`capabilities[${capabilityIndex}].usageAssertions ids must be unique`);
  }
  return assertions;
}

function parseCapabilities(
  value: unknown,
  signalIds: Set<string>,
  errors: string[],
): CapabilityDeclaration[] {
  if (!Array.isArray(value)) {
    errors.push("capabilities must be an array");
    return [];
  }

  const capabilities: CapabilityDeclaration[] = [];
  value.forEach((candidate, index) => {
    if (!isRecord(candidate)) {
      errors.push(`capabilities[${index}] must be an object`);
      return;
    }
    if (!nonEmptyString(candidate.id)) {
      errors.push(`capabilities[${index}].id is required`);
      return;
    }
    if (!nonEmptyString(candidate.description)) {
      errors.push(`capabilities[${index}].description is required`);
      return;
    }
    if (!["active", "planned", "retired"].includes(String(candidate.status))) {
      errors.push(`capabilities[${index}].status must be active, planned, or retired`);
      return;
    }
    if (!stringArray(candidate.evidencePaths)) {
      errors.push(`capabilities[${index}].evidencePaths must be a string array`);
      return;
    }
    if (!candidate.evidencePaths.every(safeRepositoryPath)) {
      errors.push(`capabilities[${index}].evidencePaths must be repository-relative and traversal-free`);
    }
    if (!unique(candidate.evidencePaths)) {
      errors.push(`capabilities[${index}].evidencePaths must be unique`);
    }

    const requiredSignals = candidate.requiredSignals ?? [];
    if (!stringArray(requiredSignals)) {
      errors.push(`capabilities[${index}].requiredSignals must be a string array`);
      return;
    }
    if (!unique(requiredSignals)) {
      errors.push(`capabilities[${index}].requiredSignals must be unique`);
    }
    for (const signalId of requiredSignals) {
      if (!signalIds.has(signalId)) {
        errors.push(`capabilities[${index}] references unknown signal "${signalId}"`);
      }
    }

    capabilities.push({
      id: candidate.id,
      description: candidate.description,
      status: candidate.status as CapabilityDeclaration["status"],
      evidencePaths: candidate.evidencePaths,
      requiredSignals,
      usageAssertions: parseUsageAssertions(candidate.usageAssertions, index, errors),
    });
  });

  if (!unique(capabilities.map((capability) => capability.id))) {
    errors.push("capability ids must be unique");
  }
  return capabilities;
}

export function parseRepositoryManifest(
  raw: string,
  expected: RegistryProjectIdentity,
): ManifestValidationResult {
  const errors: string[] = [];
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    return { valid: false, errors: ["manifest is not valid JSON"], manifest: null };
  }

  if (!isRecord(decoded)) {
    return { valid: false, errors: ["manifest root must be an object"], manifest: null };
  }

  if (decoded.schemaVersion !== REPOSITORY_MANIFEST_SCHEMA_VERSION) {
    errors.push(`schemaVersion must equal ${REPOSITORY_MANIFEST_SCHEMA_VERSION}`);
  }
  if (decoded.projectId !== expected.slug) {
    errors.push(`projectId must equal registry slug "${expected.slug}"`);
  }

  const repository = decoded.repository;
  if (!isRecord(repository)) {
    errors.push("repository must be an object");
  } else {
    if (repository.provider !== expected.repo_provider) {
      errors.push(`repository.provider must equal "${expected.repo_provider}"`);
    }
    if (repository.identifier !== expected.repo_identifier) {
      errors.push(`repository.identifier must equal "${expected.repo_identifier}"`);
    }
    if (!nonEmptyString(repository.defaultBranch)) {
      errors.push("repository.defaultBranch is required");
    }
  }

  const verification = decoded.verification;
  const requiredSignals = isRecord(verification)
    ? parseRequiredSignals(verification.requiredSignals, errors)
    : (errors.push("verification must be an object"), []);
  const signalIds = new Set(requiredSignals.map((signal) => signal.id));
  const testCatalog = isRecord(verification)
    ? parseTestCatalog(verification.testCatalog, signalIds, errors)
    : [];

  const capabilities = parseCapabilities(
    decoded.capabilities,
    signalIds,
    errors,
  );

  const privacy = decoded.privacy;
  if (!isRecord(privacy)) {
    errors.push("privacy must be an object");
  } else {
    if (!stringArray(privacy.allowlistedPacketFields)) {
      errors.push("privacy.allowlistedPacketFields must be a string array");
    }
    if (!stringArray(privacy.forbiddenData)) {
      errors.push("privacy.forbiddenData must be a string array");
    }
  }

  const buildAssist = decoded.buildAssist;
  if (buildAssist !== undefined && !isRecord(buildAssist)) {
    errors.push("buildAssist must be an object when present");
  } else if (isRecord(buildAssist)) {
    if (typeof buildAssist.enabled !== "boolean") {
      errors.push("buildAssist.enabled must be boolean");
    }
    if (
      buildAssist.preferredBuilder !== undefined
      && !nonEmptyString(buildAssist.preferredBuilder)
    ) {
      errors.push("buildAssist.preferredBuilder must be a non-empty string");
    }
    if (
      buildAssist.riskLevel !== undefined
      && !["low", "medium", "high"].includes(String(buildAssist.riskLevel))
    ) {
      errors.push("buildAssist.riskLevel must be low, medium, or high");
    }
  }

  if (errors.length > 0 || !isRecord(repository) || !isRecord(privacy)) {
    return { valid: false, errors, manifest: null };
  }

  const manifest: RepositoryManifest = {
    schemaVersion: REPOSITORY_MANIFEST_SCHEMA_VERSION,
    projectId: decoded.projectId as string,
    repository: {
      provider: repository.provider as string,
      identifier: repository.identifier as string,
      defaultBranch: repository.defaultBranch as string,
    },
    verification: {
      requiredSignals,
      testCatalog,
    },
    capabilities,
    buildAssist: isRecord(buildAssist)
      ? {
          enabled: buildAssist.enabled as boolean,
          preferredBuilder: buildAssist.preferredBuilder as string | undefined,
          riskLevel: buildAssist.riskLevel as "low" | "medium" | "high" | undefined,
        }
      : undefined,
    privacy: {
      allowlistedPacketFields: privacy.allowlistedPacketFields as string[],
      forbiddenData: privacy.forbiddenData as string[],
    },
  };

  return { valid: true, errors: [], manifest };
}

function latestSignalsByName(
  signals: VerificationSignal[],
): Map<string, VerificationSignal> {
  const result = new Map<string, VerificationSignal>();
  for (const signal of signals) {
    const current = result.get(signal.name);
    const currentTime = Date.parse(current?.completedAt ?? current?.startedAt ?? "") || 0;
    const candidateTime = Date.parse(signal.completedAt ?? signal.startedAt ?? "") || 0;
    if (!current || candidateTime >= currentTime) result.set(signal.name, signal);
  }
  return result;
}

function checkObservations(
  declarations: RequiredSignalDeclaration[],
  signals: VerificationSignal[],
): CheckObservation[] {
  const byName = latestSignalsByName(signals);
  return declarations.map((declaration) => {
    const signal = byName.get(declaration.name) ?? null;
    return {
      id: declaration.id,
      name: declaration.name,
      required: declaration.required ?? true,
      status: signal?.status ?? "missing",
      signal,
    };
  });
}

async function inspectRepositoryFiles(
  provider: RepositoryProvider,
  projectId: string,
  commitSha: string,
  paths: string[],
): Promise<Map<string, string | null>> {
  const observations = new Map<string, string | null>();
  await Promise.all(
    [...new Set(paths)].map(async (path) => {
      try {
        observations.set(path, await provider.readFile(projectId, commitSha, path));
      } catch {
        observations.set(path, null);
      }
    }),
  );
  return observations;
}

function usageObservations(
  declarations: UsageAssertionDeclaration[],
  files: Map<string, string | null>,
): UsageAssertionObservation[] {
  return declarations.map((assertion) => {
    const content = files.get(assertion.path) ?? null;
    if (content === null) {
      return {
        id: assertion.id,
        path: assertion.path,
        passed: false,
        reason: "file_missing",
      };
    }
    if (!content.includes(assertion.marker)) {
      return {
        id: assertion.id,
        path: assertion.path,
        passed: false,
        reason: "marker_missing",
      };
    }
    return {
      id: assertion.id,
      path: assertion.path,
      passed: true,
      reason: "matched",
    };
  });
}

function capabilityObservations(
  declarations: CapabilityDeclaration[],
  checks: CheckObservation[],
  files: Map<string, string | null>,
): CapabilityObservation[] {
  const checksById = new Map(checks.map((check) => [check.id, check]));

  return declarations.map((capability) => {
    const assertions = usageObservations(capability.usageAssertions ?? [], files);
    const usageAssertionIds = assertions.map((assertion) => assertion.id);
    const failedUsageAssertionIds = assertions
      .filter((assertion) => !assertion.passed)
      .map((assertion) => assertion.id);
    const missingEvidencePaths = capability.evidencePaths.filter(
      (path) => files.get(path) === null || !files.has(path),
    );
    const requiredSignalIds = capability.requiredSignals ?? [];
    const signalObservations = requiredSignalIds.map((id) => checksById.get(id));
    const failedSignalIds = requiredSignalIds.filter((id) => {
      const check = checksById.get(id);
      return !check || ["missing", "failed", "cancelled", "skipped"].includes(check.status);
    });
    const pendingSignal = signalObservations.some(
      (check) => check && ["queued", "running", "unknown"].includes(check.status),
    );

    const common = {
      id: capability.id,
      claimedStatus: capability.status,
      evidencePaths: capability.evidencePaths,
      missingEvidencePaths,
      requiredSignalIds,
      failedSignalIds,
      usageAssertionIds,
      failedUsageAssertionIds,
      usageAssertions: assertions,
    };

    if (capability.status === "retired") {
      return {
        ...common,
        observedStatus: "retired",
        reason: null,
      };
    }

    if (capability.status === "planned") {
      return {
        ...common,
        observedStatus: "unverified",
        reason: "capability is declared as planned",
      };
    }

    if (
      missingEvidencePaths.length > 0
      || failedSignalIds.length > 0
      || failedUsageAssertionIds.length > 0
    ) {
      const reasons = [
        missingEvidencePaths.length > 0
          ? `missing evidence: ${missingEvidencePaths.join(", ")}`
          : null,
        failedSignalIds.length > 0
          ? `failed or missing signals: ${failedSignalIds.join(", ")}`
          : null,
        failedUsageAssertionIds.length > 0
          ? `failed usage assertions: ${failedUsageAssertionIds.join(", ")}`
          : null,
      ].filter((reason): reason is string => Boolean(reason));
      return {
        ...common,
        observedStatus: "drifted",
        reason: reasons.join("; "),
      };
    }

    if (!capability.evidencePaths.length || (!requiredSignalIds.length && !usageAssertionIds.length)) {
      return {
        ...common,
        observedStatus: "unverified",
        reason: "active capability has no nonvacuous evidence and verification obligation",
      };
    }

    if (pendingSignal) {
      return {
        ...common,
        observedStatus: "unverified",
        reason: "required verification is still pending",
      };
    }

    return {
      ...common,
      observedStatus: "verified",
      reason: null,
    };
  });
}

function overallStatus(
  validation: ManifestValidationResult,
  checks: CheckObservation[],
  capabilities: CapabilityObservation[],
): RepositoryManifestInspection["overallStatus"] {
  if (!validation.valid) return "failed";
  if (
    checks.some(
      (check) => check.required
        && ["missing", "failed", "cancelled", "skipped"].includes(check.status),
    )
    || capabilities.some((capability) => capability.observedStatus === "drifted")
  ) {
    return "failed";
  }
  if (
    checks.some((check) => check.required && check.status !== "passed")
    || capabilities.some((capability) => capability.observedStatus === "unverified")
  ) {
    return "warning";
  }
  // A valid but empty manifest is only a parsed contract, not positive proof.
  if (!checks.some((check) => check.required && check.status === "passed")
      && !capabilities.some((capability) => capability.claimedStatus === "active" && capability.observedStatus === "verified")) {
    return "warning";
  }
  return "passed";
}

export async function assertCurrentRepositoryHead(
  provider: RepositoryProvider,
  project: RegistryProjectIdentity,
  expected: Pick<RepositoryManifestInspection, "branch" | "commitSha">,
): Promise<void> {
  const latestProject = await provider.getProject(project.slug);
  const latestRef = await provider.getRef(project.slug, expected.branch);
  if (latestProject.defaultBranch !== expected.branch || latestRef.commitSha !== expected.commitSha) {
    throw new Error("repository_head_changed_during_inspection");
  }
}

export async function inspectRepositoryManifest(
  provider: RepositoryProvider,
  project: RegistryProjectIdentity,
): Promise<RepositoryManifestInspection> {
  const live = await provider.getProject(project.slug);
  const branch = live.defaultBranch;
  const ref = await provider.getRef(project.slug, branch);
  let raw = "";
  let validation: ManifestValidationResult;

  try {
    raw = await provider.readFile(project.slug, ref.commitSha, REPOSITORY_MANIFEST_PATH);
    validation = parseRepositoryManifest(raw, project);
  } catch (error) {
    validation = {
      valid: false,
      errors: [
        `${REPOSITORY_MANIFEST_PATH} is missing or unreadable: ${error instanceof Error ? error.message : String(error)}`,
      ],
      manifest: null,
    };
  }

  const signals = (await provider.listVerificationSignals(project.slug, ref.commitSha))
    .filter((signal) => signal.commitSha === ref.commitSha && signal.provider === provider.name);
  const checks = validation.manifest
    ? checkObservations(validation.manifest.verification.requiredSignals, signals)
    : [];
  const paths = validation.manifest
    ? validation.manifest.capabilities.flatMap((capability) => [
        ...capability.evidencePaths,
        ...(capability.usageAssertions ?? []).map((assertion) => assertion.path),
      ])
    : [];
  const files = await inspectRepositoryFiles(
    provider,
    project.slug,
    ref.commitSha,
    paths,
  );
  const capabilities = validation.manifest
    ? capabilityObservations(validation.manifest.capabilities, checks, files)
    : [];

  // An exact-historical scan may still be useful to a human, but cannot be
  // reported or persisted as a current-main inspection after the ref moves.
  await assertCurrentRepositoryHead(provider, project, { branch, commitSha: ref.commitSha });

  return {
    manifestPath: REPOSITORY_MANIFEST_PATH,
    manifestHash: createHash("sha256").update(raw).digest("hex"),
    commitSha: ref.commitSha,
    branch,
    validation,
    checks,
    capabilities,
    overallStatus: overallStatus(validation, checks, capabilities),
    scannedAt: new Date().toISOString(),
  };
}
