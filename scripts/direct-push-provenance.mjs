const EXACT_SHA = /^[a-f0-9]{40}$/;
const REPOSITORY = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i;

export function exactMergedPull(pr, { repository, sha, branch }) {
  return pr?.state === 'closed' &&
    typeof pr.merged_at === 'string' && Number.isFinite(Date.parse(pr.merged_at)) &&
    pr.merge_commit_sha === sha && pr.base?.ref === branch &&
    pr.base?.repo?.full_name?.toLowerCase() === repository.toLowerCase();
}

export async function findMergeProvenance({
  api, repository, sha, branch = 'main', pause = () => Promise.resolve(), attempts = 4,
}) {
  if (!REPOSITORY.test(repository) || !EXACT_SHA.test(sha)) throw Error('Invalid push subject');
  let unavailable = false;
  const subject = { repository, sha, branch };
  for (let i = 0; i < attempts; i++) {
    try {
      const prs = await api(`commits/${sha}/pulls?per_page=100`);
      if (!Array.isArray(prs)) throw Error('Invalid association response');
      const found = prs.find(pr => exactMergedPull(pr, subject));
      if (found) return { status: 'MERGED', pull: found.number };
    } catch { unavailable = true; }
    if (i === 0) {
      // A squash-title suffix is only a lookup hint, never evidence.
      try {
        const commit = await api(`commits/${sha}`);
        if (commit?.sha !== sha || typeof commit?.commit?.message !== 'string')
          throw Error('Invalid commit response');
        const hint = commit.commit.message.split('\n', 1)[0].match(/\(#([1-9][0-9]{0,8})\)$/);
        if (hint) {
          const pr = await api(`pulls/${hint[1]}`);
          if (pr?.number === Number(hint[1]) && pr.merged === true && exactMergedPull(pr, subject))
            return { status: 'MERGED', pull: pr.number };
        }
      } catch { unavailable = true; }
    }
    if (i + 1 < attempts) await pause((i + 1) * 15000);
  }
  return { status: unavailable ? 'PROVIDER_UNAVAILABLE' : 'NOT_VERIFIED' };
}
