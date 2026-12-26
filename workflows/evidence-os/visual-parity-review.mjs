// Offline review aid. Supplied metadata is not independently authenticated.
// No network, credentials, provider writes, or release authority.
const fullSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/i.test(value);
const present = value => typeof value === 'string' && value.trim().length > 0;
const host = value => typeof value === 'string' && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
const sameSha = (a,b) => fullSha(a) && fullSha(b) && a.toLowerCase() === b.toLowerCase();
const sameHost = (a,b) => host(a) && host(b) && a.toLowerCase() === b.toLowerCase();
export function reviewVisualParity(input) {
  const receipt = (status, reason, recommendation) => ({status, reason, recommendation,
    evidenceClass:'USER-REPORTED', releaseVerified:false, externalActions:0});
  const missing = (reason, recommendation) => receipt('EVIDENCE_REQUIRED',reason,recommendation);
  if (!input || !present(input.repository) || !host(input.hostname) || !fullSha(input.expectedSha))
    return missing('INVALID_TARGET','Supply the repository, canonical hostname, and exact expected commit SHA.');
  const {hostname, expectedSha, source, route, reference, comparison} = input;
  if (!fullSha(source?.sha) || !fullSha(route?.sha) || !sameHost(route?.hostname,hostname))
    return missing('SOURCE_OR_ROUTE_UNKNOWN','Obtain current source and canonical route identity receipts.');
  if (!sameSha(source.sha,expectedSha))
    return missing('STALE_SOURCE','Refresh the source receipt against the expected commit.');
  if (!sameSha(route.sha,expectedSha))
    return receipt('REPAIR_REQUIRED','ROUTE_REVISION_MISMATCH','Review the existing release lane and proposed route correction.');
  if (!present(reference?.id) || !present(reference?.approvalId))
    return missing('REFERENCE_APPROVAL_UNKNOWN','Obtain the approved reference and its approval record.');
  if (!present(comparison?.captureId) || !present(comparison?.reviewId) ||
      !sameHost(comparison?.hostname,hostname) || !sameSha(comparison?.sha,expectedSha) ||
      comparison?.referenceId !== reference.id || !['match','mismatch'].includes(comparison?.result))
    return missing('COMPARISON_UNKNOWN','Obtain a current capture and review against the approved reference.');
  if (comparison.result === 'mismatch')
    return receipt('REPAIR_REQUIRED','VISUAL_MISMATCH','Prepare a scoped source correction and new comparison for review.');
  return receipt('REVIEW_REQUIRED','LINKED_METADATA_ONLY','Independently authenticate the supplied receipts and review the exact candidate.');
}
