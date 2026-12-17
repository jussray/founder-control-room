// Only explicit canonical GitHub repository destinations qualify for local proof.
export function exactGitHubRemote(value, ownerRepo) {
  if(typeof value !== 'string' || typeof ownerRepo !== 'string') return false;
  const m = /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([a-z0-9-]+\/[a-z0-9_.-]+)$/i.exec(value);
  if(!m || m[0] !== value) return false;
  return m[1].replace(/\.git$/i,'').toLowerCase() === ownerRepo.toLowerCase();
}
