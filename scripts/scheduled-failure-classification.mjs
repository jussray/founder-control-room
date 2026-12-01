const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export function classify(run, currentHead) {
  const receipt = disposition => ({disposition, mutationAuthorized:false});
  if (!run || run.event !== 'schedule' || run.conclusion !== 'failure' || run.head_branch !== 'main' || run.head_repository?.full_name !== 'jussray/founder-control-room') return receipt('ignored');
  if (!validSha(currentHead) || !validSha(run.head_sha)) return receipt('unknown');
  if (run.head_sha !== currentHead) return receipt('historical');
  return receipt('review-required');
}
