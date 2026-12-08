// Authenticated, default-branch inspection and proposal reservation only.
// Existing server routes own authorization, evidence checks and atomic reservation.
export async function scanAndReserveRepair(request, slug, stillCurrent = () => true) {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const sha = /^[0-9a-f]{40}$/i;
  if (typeof slug !== 'string' || slug.length > 100 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error('Choose a registered project slug.');
  if (!stillCurrent()) throw new Error('Project selection changed.');
  const path = '/projects/' + encodeURIComponent(slug) + '/verification';
  const scan = await request(path + '/scan', { method:'POST', body:'{}' });
  const head = scan?.inspection?.commitSha;
  if (scan?.project !== slug || !uuid.test(scan?.runId ?? '') || !sha.test(head ?? '') || /^0{40}$/.test(head)) throw new Error('Invalid scan receipt.');
  const detail = await request(path);
  const run = detail?.latestRun;
  if (detail?.project?.slug !== slug || !uuid.test(detail?.project?.id ?? '') || run?.id !== scan.runId || run?.commit_sha !== head || run?.signature_verified !== true || run?.overall_status !== scan.inspection.overallStatus) throw new Error('Current verification does not match the authenticated scan. No mission reserved.');
  if (!stillCurrent()) throw new Error('Project selection changed. No mission reserved.');
  if (run.overall_status === 'passed') return { state:'no_repair_required', projectSlug:slug, runId:run.id, commitSha:head, mutationAuthorized:false };
  if (!['warning','failed'].includes(run.overall_status) || !Array.isArray(detail.findings)) throw new Error('Repair evidence is incomplete.');
  const findings = detail.findings.filter(f => f?.verification_run_id === run.id && f.status === 'open' && !f.mission_id);
  const ids = findings.map(f => f.id);
  if (!ids.length) return { state:'no_unassigned_findings', projectSlug:slug, runId:run.id, commitSha:head, mutationAuthorized:false };
  if (ids.length > 100 || ids.some(id => typeof id !== 'string' || !uuid.test(id)) || new Set(ids.map(id => id.toLowerCase())).size !== ids.length || findings.some(f => f.project_id !== detail.project.id)) throw new Error('Choose a bounded set of valid findings in the repository evidence view.');
  if (!stillCurrent()) throw new Error('Project selection changed. No mission reserved.');
  const receipt = await request(path + '/propose-mission', { method:'POST', body:JSON.stringify({ findingIds:ids }) });
  if (receipt?.authority !== 'proposal_only' || receipt?.mutationAuthorized !== false || typeof receipt.created !== 'boolean' || !uuid.test(receipt?.mission?.id ?? '') || receipt.mission.project_id !== detail.project.id || !Array.isArray(receipt.findings) || receipt.findings.length !== ids.length || !ids.every(id => receipt.findings.some(f => f.id === id && f.mission_id === receipt.mission.id))) throw new Error('Repair reservation receipt not verified. Check existing missions before retrying.');
  return { state:'proposal_reserved', projectSlug:slug, runId:run.id, commitSha:head, missionId:receipt.mission.id, findingCount:ids.length, created:receipt.created, mutationAuthorized:false };
}
