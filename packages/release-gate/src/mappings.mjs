// Provider mapping completeness depends on independent caller-supplied reads.
// An observation is not authenticated by this module and never grants authority.
function id(value) {
  return (typeof value === "string" && value.trim() === value && value !== "") || Number.isSafeInteger(value) && value > 0 ? String(value) : null;
}
function observationTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
}
function observations(repo, live) {
  const rows = Array.isArray(live?.inventory) ? live.inventory.filter(r => r?.name === repo.name) : [];
  const gh = rows.length === 1 ? rows[0] : null;
  const workerName = repo.workerName ?? repo.providerMapping?.cloudflare?.workerName;
  const worker = typeof workerName === "string" && Object.hasOwn(live?.workers ?? {}, workerName) ? live.workers[workerName] : null;
  const project = Object.hasOwn(live?.supabaseProjects ?? {}, repo.name) ? live.supabaseProjects[repo.name] : null;
  return { gh, workerName, worker: worker?.repository === repo.name ? worker : null, project };
}
export function mappingStatus(repo, live) {
  const missing = [];
  const m = repo.providerMapping ?? {};
  const {gh, workerName, worker, project} = observations(repo, live);
  if (!gh) return {repo:repo.name,complete:false,missing:["live inventory entry for this repository (unique)"]};
  if (!id(gh.id) || id(m.github?.resourceId) !== id(gh.id)) missing.push("github.resourceId (must match observed GitHub id)");
  const ghTime = observationTime(gh.observedAt ?? live?.observedAt);
  if (!ghTime || m.github?.verifiedAt !== ghTime) missing.push("github.verifiedAt (must match the observed GitHub read timestamp)");
  if (m.github?.evidenceSource !== "live-github-inventory") missing.push("github.evidenceSource (live-github-inventory required)");
  if (!workerName || !worker) missing.push("cloudflare.workerName (independent Worker-to-repository association required)");
  else {
    if (m.cloudflare?.workerName !== workerName || !id(worker.id) || id(m.cloudflare?.resourceId) !== id(worker.id)) missing.push("cloudflare.resourceId (must match observed Worker identity)");
    const workerTime = observationTime(worker.observedAt ?? live?.observedAt);
    if (!workerTime || m.cloudflare?.verifiedAt !== workerTime) missing.push("cloudflare.verifiedAt (must match the observed Worker read timestamp)");
  }
  if (!id(project?.projectRef) || id(m.supabase?.projectRef) !== id(project.projectRef)) missing.push("supabase.projectRef (must match independently observed repository binding)");
  return {repo:repo.name,complete:missing.length===0,missing};
}
export function completeMappings(registry, live) {
  const completed = [], stillPartial = [];
  const repositories = (registry.repositories ?? []).map(repo => {
    const out = JSON.parse(JSON.stringify(repo));
    const m = out.providerMapping ??= {};
    const {gh, workerName, worker, project} = observations(out,live);
    // Do not replace a conflicting existing claim; report it for review.
    if (id(gh?.id)) {
      m.github ??= {};
      m.github.resourceId ??= id(gh.id);
      const time = observationTime(gh.observedAt ?? live?.observedAt);
      if (time) m.github.verifiedAt ??= time;
      m.github.evidenceSource ??= "live-github-inventory";
    }
    if (id(worker?.id)) {
      m.cloudflare ??= {};
      m.cloudflare.workerName ??= workerName;
      m.cloudflare.resourceId ??= id(worker.id);
      const time = observationTime(worker.observedAt ?? live?.observedAt);
      if (time) m.cloudflare.verifiedAt ??= time;
    }
    if (id(project?.projectRef)) {
      m.supabase ??= {};
      m.supabase.projectRef ??= id(project.projectRef);
    }
    const status = mappingStatus(out,live);
    (status.complete ? completed : stillPartial).push(status);
    return out;
  });
  return {registry:{...registry,repositories},completed,stillPartial};
}
