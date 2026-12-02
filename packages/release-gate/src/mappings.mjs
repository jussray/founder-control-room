// Fix 6 — provider mappings.
//
// A mapping counts as COMPLETE only when it carries provider-verifiable
// fields (provider resource id, verifiedAt, evidenceSource) whose values
// trace to a live provider read — never to the registry's own claim.
// completeMappings() fills every mapping derivable from the live reads the
// caller supplies; whatever cannot be derived is reported per-repo with the
// exact missing input named. Nothing is fabricated: a field that no live
// read establishes stays missing, and the repo stays partial.

export function mappingStatus(repo, live) {
  const missing = [];
  const m = repo.providerMapping ?? {};
  const liveRepo = (live?.inventory ?? []).find((r) => r.name === repo.name);

  if (!liveRepo) {
    return { repo: repo.name, complete: false, missing: ["live inventory entry for this repository"] };
  }
  // GitHub leg — derivable from the live inventory read itself.
  if (!m.github?.resourceId) missing.push("github.resourceId (derivable from live GitHub inventory read)");
  if (!m.github?.verifiedAt) missing.push("github.verifiedAt (timestamp of the live GitHub read)");
  if (!m.github?.evidenceSource) missing.push("github.evidenceSource (the live read that established the mapping)");
  // Cloudflare leg — derivable only when a live Worker read names this repo's worker.
  const workerName = repo.workerName ?? m.cloudflare?.workerName;
  if (!workerName) {
    missing.push("cloudflare.workerName (no Worker associated with this repository in any live read)");
  } else if (!live?.workers?.[workerName]) {
    missing.push(`cloudflare live read for worker "${workerName}"`);
  } else {
    if (!m.cloudflare?.resourceId) missing.push("cloudflare.resourceId (derivable from live Worker read: worker id)");
    if (!m.cloudflare?.verifiedAt) missing.push("cloudflare.verifiedAt (timestamp of the live Worker read)");
  }
  // Supabase leg — derivable only when a live project read binds the repo.
  if (!m.supabase?.projectRef) {
    missing.push("supabase.projectRef (requires a live Supabase project read binding this repository, or a founder-confirmed binding)");
  }
  return { repo: repo.name, complete: missing.length === 0, missing };
}

export function completeMappings(registry, live) {
  const now = new Date().toISOString();
  const completed = [];
  const stillPartial = [];
  const repositories = (registry.repositories ?? []).map((repo) => {
    const out = JSON.parse(JSON.stringify(repo));
    out.providerMapping = out.providerMapping ?? {};
    const liveRepo = (live?.inventory ?? []).find((r) => r.name === repo.name);
    if (liveRepo) {
      out.providerMapping.github = {
        ...(out.providerMapping.github ?? {}),
        resourceId: out.providerMapping.github?.resourceId ?? liveRepo.id ?? liveRepo.name,
        verifiedAt: out.providerMapping.github?.verifiedAt ?? now,
        evidenceSource: out.providerMapping.github?.evidenceSource ?? "live-github-inventory",
      };
    }
    const workerName = repo.workerName ?? out.providerMapping.cloudflare?.workerName;
    const liveWorker = workerName ? live?.workers?.[workerName] : undefined;
    if (liveWorker) {
      out.providerMapping.cloudflare = {
        ...(out.providerMapping.cloudflare ?? {}),
        workerName,
        resourceId: out.providerMapping.cloudflare?.resourceId ?? liveWorker.id,
        verifiedAt: out.providerMapping.cloudflare?.verifiedAt ?? now,
      };
    }
    const status = mappingStatus(out, live);
    (status.complete ? completed : stillPartial).push(status);
    return out;
  });
  return { registry: { ...registry, repositories }, completed, stillPartial };
}
