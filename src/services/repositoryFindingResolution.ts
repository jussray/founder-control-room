import type {
  CheckObservation,
  RepositoryManifestInspection,
  RepositoryManifest,
} from "../types/repositoryVerification.js";

/**
 * Positive, provider-observed source proof only. Missing evidence, a retired
 * declaration or a repo-local report is not a resolution decision. This set
 * does not grant review, merge, deployment or runtime authority.
 */
export function providerProvenFindingResolutions(
  inspection: RepositoryManifestInspection,
  provider: string,
): ReadonlySet<string> {
  const proven = new Set<string>();
  const manifest = inspection.validation.manifest;
  if (
    !inspection.validation.valid || !manifest
    || manifest.repository.provider !== provider
    || manifest.repository.defaultBranch !== inspection.branch
    || !/^[a-f0-9]{40}$/.test(inspection.commitSha)
    || !Number.isFinite(Date.parse(inspection.scannedAt))
  ) return proven;

  proven.add("manifest:contract");
  const declaredSignals = new Map(manifest.verification.requiredSignals.map((signal) => [signal.id, signal]));
  const checksById = new Map<string, CheckObservation>();
  const duplicateChecks = new Set<string>();
  for (const check of inspection.checks) {
    if (checksById.has(check.id)) duplicateChecks.add(check.id);
    checksById.set(check.id, check);
  }
  function exactPassedSignal(id: string): boolean {
    const check = checksById.get(id);
    const declared = declaredSignals.get(id);
    const signal = check?.signal;
    return Boolean(
      check && declared && signal && !duplicateChecks.has(id)
      && check.name === declared.name && check.status === "passed"
      && signal.status === "passed" && signal.name === declared.name
      && signal.commitSha === inspection.commitSha && signal.provider === provider
    );
  }
  for (const check of checksById.values()) {
    // Removing an obligation or making it optional is not proof it was fixed.
    if (check.required && declaredSignals.get(check.id)?.required !== false && exactPassedSignal(check.id)) {
      proven.add(`check:${check.id}`);
    }
  }

  const declaredCapabilities = new Map(manifest.capabilities.map((capability) => [capability.id, capability]));
  const capabilityCounts = new Map<string, number>();
  for (const capability of inspection.capabilities) {
    capabilityCounts.set(capability.id, (capabilityCounts.get(capability.id) ?? 0) + 1);
  }
  for (const capability of inspection.capabilities) {
    const declaration = declaredCapabilities.get(capability.id);
    if (
      declaration?.status !== "active" || capability.claimedStatus !== "active"
      || capabilityCounts.get(capability.id) !== 1 || capability.observedStatus !== "verified"
      || declaration.evidencePaths.length === 0
      || ((declaration.requiredSignals ?? []).length === 0 && (declaration.usageAssertions ?? []).length === 0)
      || capability.missingEvidencePaths.length || capability.failedSignalIds.length
      || capability.failedUsageAssertionIds.length
      || !declaration.evidencePaths.every((path) => capability.evidencePaths.includes(path))
      || !(declaration.requiredSignals ?? []).every((id) => capability.requiredSignalIds.includes(id) && exactPassedSignal(id))
      || !(declaration.usageAssertions ?? []).every((assertion) =>
        capability.usageAssertionIds.includes(assertion.id)
        && capability.usageAssertions.filter((observed) => observed.id === assertion.id).length === 1
        && capability.usageAssertions.some((observed) =>
          observed.id === assertion.id && observed.path === assertion.path && observed.passed
          && observed.reason === "matched"))
    ) continue;
    proven.add(`capability:${capability.id}`);
  }
  return proven;
}

/** Canonical scope of one required check, including its declared test catalog.
 * A provider check ID is not sufficient if its name or test scope is changed. */
function signalScope(manifest: RepositoryManifest, id: string): string | null {
  const declarations = manifest.verification.requiredSignals.filter((signal) => signal.id === id);
  if (declarations.length !== 1 || declarations[0].required === false) return null;
  const catalog = (manifest.verification.testCatalog ?? [])
    .filter((test) => test.signalId === id)
    .map((test) => ({
      id: test.id, name: test.name, kind: test.kind, signalId: test.signalId,
      required: test.required !== false, command: test.command ?? null,
      workflow: test.workflow ?? null, artifactPaths: [...(test.artifactPaths ?? [])].sort(),
    })).sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify({ id, name: declarations[0].name, catalog });
}

function capabilityScope(manifest: RepositoryManifest, id: string): string | null {
  const declarations = manifest.capabilities.filter((capability) => capability.id === id);
  if (declarations.length !== 1 || declarations[0].status !== "active") return null;
  const capability = declarations[0];
  const paths = [...capability.evidencePaths].sort();
  const signals = [...(capability.requiredSignals ?? [])].sort().map((signalId) => signalScope(manifest, signalId));
  const usage = (capability.usageAssertions ?? []).map((assertion) => ({
    id: assertion.id, path: assertion.path, marker: assertion.marker,
  })).sort((a, b) => a.id.localeCompare(b.id));
  if (!paths.length || (!signals.length && !usage.length) || signals.some((scope) => scope === null)) return null;
  return JSON.stringify({ id, description: capability.description, paths, signals, usage });
}

/** Existing unresolved obligations do not implicitly disappear on a changed
 * manifest. Compare the linked failure's manifest and every retained declaration
 * for the fingerprint. Changed/removed scope requires separate supersession
 * authority; this resolver has none. Missing history is not permission. */
export function preservesHistoricalObligation(
  fingerprint: string,
  current: RepositoryManifest,
  linkedFailure: RepositoryManifest,
  history: readonly RepositoryManifest[],
): boolean {
  const separator = fingerprint.indexOf(":");
  const category = fingerprint.slice(0, separator);
  const id = fingerprint.slice(separator + 1);
  if (separator < 1 || !id || (category !== "check" && category !== "capability")) return false;
  const scope = category === "check" ? signalScope : capabilityScope;
  const declared = (manifest: RepositoryManifest) => category === "check"
    ? manifest.verification.requiredSignals.some((signal) => signal.id === id)
    : manifest.capabilities.some((capability) => capability.id === id);
  const identityMatches = (manifest: RepositoryManifest) =>
    manifest.projectId === current.projectId
    && manifest.repository.provider === current.repository.provider
    && manifest.repository.identifier === current.repository.identifier
    && manifest.repository.defaultBranch === current.repository.defaultBranch;
  const expected = scope(current, id);
  if (!expected || !identityMatches(linkedFailure) || scope(linkedFailure, id) !== expected
    || history.length === 0 || history.some((manifest) => !identityMatches(manifest))) return false;
  return history.filter(declared).every((manifest) => scope(manifest, id) === expected);
}

export interface OpenFindingObservation {
  fingerprint: string;
  status: string;
  last_seen_at: string;
}

/** A concurrent newer observation remains open even if this older scan passed. */
export function findingResolutionEligible(
  finding: OpenFindingObservation,
  active: ReadonlySet<string>,
  proven: ReadonlySet<string>,
  observedAt: string,
): boolean {
  const seen = Date.parse(finding.last_seen_at);
  const observed = Date.parse(observedAt);
  return finding.status === "open" && !active.has(finding.fingerprint)
    && proven.has(finding.fingerprint) && Number.isFinite(seen)
    && Number.isFinite(observed) && seen <= observed;
}
