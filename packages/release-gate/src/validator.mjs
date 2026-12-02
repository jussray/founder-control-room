// R5 CORRECTED VALIDATOR — release-registry / cutover-admission gate.
//
// Built against the R4 continued audit's contract. Design law: the bundle
// never vouches for itself. Every fact that decides admission is established
// from an independent live source supplied at validation time.
//
// liveSource shape (all fields established by the caller from providers):
// {
//   inventory: [{ name }],                                   // live repo inventory
//   approvedReleases: { [repo]: { sha, source, observedAt } },
//   workers: { [workerName]: { id, version } },              // live Worker identities
//   providerSnapshots: { github: {hash}, cloudflare: {hash}, supabase: {hash} }
// }

const REQUIRED_PROVIDERS = ["github", "cloudflare", "supabase"];

function err(code, detail, repo) {
  return repo ? { code, repo, detail } : { code, detail };
}

// Fix 1 — exclusive service-binding ownership.
export function validateServiceBindingOwnership(registry) {
  const errors = [];
  const owner = new Map();
  for (const repo of registry.repositories ?? []) {
    for (const binding of repo.serviceBindings ?? []) {
      if (owner.has(binding)) {
        errors.push(
          err(
            "BINDING_SHARED",
            `service binding "${binding}" claimed by both "${owner.get(binding)}" and "${repo.name}"`,
            repo.name
          )
        );
      } else {
        owner.set(binding, repo.name);
      }
    }
  }
  return errors;
}

// Fix 2 — approved release SHAs are established independently, from the live
// source at validation time. The bundle's own expectedSha is never evidence:
// a deployed SHA that merely matches the bundle's (possibly stale) expected
// SHA is rejected unless it also matches the independently approved SHA.
export function validateReleaseSha(repo, live) {
  const errors = [];
  const rel = repo.release ?? {};
  const approved = live?.approvedReleases?.[repo.name];
  if (!approved?.sha) {
    errors.push(
      err("SHA_NOT_INDEPENDENTLY_ESTABLISHED", `no independently approved release SHA for "${repo.name}"`, repo.name)
    );
    return errors;
  }
  if (!approved.source || approved.source === "bundle") {
    errors.push(
      err("SHA_SELF_ATTESTED", `approved SHA for "${repo.name}" traces to the bundle itself, not an independent source`, repo.name)
    );
  }
  if (rel.deployedSha !== approved.sha) {
    errors.push(
      err(
        "SHA_MISMATCH_LIVE",
        `deployed SHA ${rel.deployedSha ?? "(none)"} does not match independently approved SHA ${approved.sha}` +
          (rel.expectedSha === rel.deployedSha && rel.expectedSha !== approved.sha
            ? " (bundle expectedSha matches the stale deployed SHA — self-consistent but stale)"
            : ""),
        repo.name
      )
    );
  }
  return errors;
}

// Fix 3 — cutover evidence is bound to the exact live Worker identity and
// version, and a rollback snapshot is mandatory. Any failure makes the
// cutover INELIGIBLE for review.
export function cutoverEligibility(bundle, live) {
  const reasons = [];
  const cut = bundle.cutover;
  if (!cut) {
    return { eligible: false, reasons: ["NO_CUTOVER_RECORD"] };
  }
  const liveWorker = live?.workers?.[cut.workerName];
  if (!liveWorker) {
    reasons.push(`WORKER_NOT_FOUND_LIVE:${cut.workerName ?? "(unnamed)"}`);
  } else {
    if (cut.workerId !== liveWorker.id) {
      reasons.push(`WORKER_IDENTITY_MISMATCH: evidence ${cut.workerId ?? "(none)"} != live ${liveWorker.id}`);
    }
    if (cut.workerVersion !== liveWorker.version) {
      reasons.push(`WORKER_VERSION_MISMATCH: evidence ${cut.workerVersion ?? "(none)"} != live ${liveWorker.version}`);
    }
  }
  const snap = cut.rollbackSnapshot;
  if (!snap?.id || !snap?.hash) {
    reasons.push("ROLLBACK_SNAPSHOT_MISSING");
  }
  return { eligible: reasons.length === 0, reasons };
}

// Fix 4 — provider snapshots are mandatory and must match the live snapshot;
// deployment exemptions are admitted only with independent verification
// evidence. Missing snapshots and unverified exemptions are rejected.
export function validateSnapshotsAndExemptions(bundle, live) {
  const errors = [];
  const snaps = bundle.providerSnapshots ?? {};
  for (const provider of REQUIRED_PROVIDERS) {
    const claimed = snaps[provider];
    if (!claimed?.hash) {
      errors.push(err("SNAPSHOT_MISSING", `no ${provider} provider snapshot in bundle`));
      continue;
    }
    const liveHash = live?.providerSnapshots?.[provider]?.hash;
    if (!liveHash) {
      errors.push(err("SNAPSHOT_NOT_ESTABLISHED_LIVE", `no live ${provider} snapshot to bind against`));
    } else if (claimed.hash !== liveHash) {
      errors.push(err("SNAPSHOT_STALE", `${provider} snapshot hash does not match the live snapshot`));
    }
  }
  for (const repo of bundle.repositories ?? []) {
    const ex = repo.deploymentExemption;
    if (!ex) continue;
    if (!ex.verifiedBy || !ex.evidenceHash || !ex.evidenceSource || ex.evidenceSource === "bundle") {
      errors.push(
        err("EXEMPTION_UNVERIFIED", `deployment exemption for "${repo.name}" carries no independent verification evidence`, repo.name)
      );
    }
  }
  return errors;
}

// Fix 5 — the repository count is derived from the live inventory at
// validation time. No hardcoded count exists anywhere in this module.
export function validateInventory(registry, live) {
  const errors = [];
  function collect(rows, side) {
    const names = new Set();
    if (!Array.isArray(rows) || rows.length === 0) {
      errors.push(err(`${side}_INVENTORY_INVALID`, `${side} inventory must be a nonempty array`));
      return names;
    }
    for (const row of rows) {
      const name = row?.name;
      if (typeof name !== "string" || !name || name.trim() !== name) {
        errors.push(err(`${side}_REPO_INVALID`, `${side} inventory contains an invalid repository name`));
        continue;
      }
      if (names.has(name)) {
        errors.push(err(`${side}_REPO_DUPLICATE`, `${side} inventory repeats "${name}"`, name));
      }
      names.add(name);
    }
    return names;
  }
  const liveNames = collect(live?.inventory, "LIVE");
  const regNames = collect(registry?.repositories, "REGISTRY");
  for (const name of liveNames) {
    if (!regNames.has(name)) errors.push(err("REPO_MISSING_FROM_REGISTRY", `"${name}" is live but absent from the registry`, name));
  }
  for (const name of regNames) {
    if (!liveNames.has(name)) errors.push(err("REPO_NOT_LIVE", `"${name}" is in the registry but not in the live inventory`, name));
  }
  return errors;
}

export function validateBundle(bundle, live) {
  const errors = [
    ...validateInventory(bundle, live),
    ...validateServiceBindingOwnership(bundle),
    ...validateSnapshotsAndExemptions(bundle, live),
  ];
  for (const repo of bundle.repositories ?? []) {
    errors.push(...validateReleaseSha(repo, live));
  }
  const cutover = cutoverEligibility(bundle, live);
  return { ok: errors.length === 0 && cutover.eligible, errors, cutover };
}
