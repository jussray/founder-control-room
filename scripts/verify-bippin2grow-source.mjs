const SOURCE = Object.freeze({ repository: 'jussray/Sekret-Bip-Parents', id: 1246557167, commit: '528bfbf5dbc6f3f7b5fa1c5aac89d06665cac859', path: 'fixed bug', blob: 'f6ca2f430cba395e076ce2ae2a811a9acf923f6e' });
const TARGET = Object.freeze({ repository: 'jussray/Sekret-Bip', id: 1251880174, path: 'screens/GrowthScreen.tsx' });
const SHA = /^[a-f0-9]{40}$/;
function requireIdentity(value, expected) {
  if (value?.full_name !== expected.repository || String(value?.id) !== String(expected.id)) throw new Error('repository_identity_mismatch');
}
function requireSha(value, expected) {
  if (value?.sha !== expected) throw new Error('source_revision_mismatch');
}
async function readGithub(path) {
  const response = await fetch('https://api.github.com/' + path, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    redirect: 'error',
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error('github_read_failed:' + response.status);
  return response.json();
}
export async function verifyBippin2GrowSource(candidateSha, expectedBlob, read = readGithub) {
  if (typeof candidateSha !== 'string' || typeof expectedBlob !== 'string' || !SHA.test(candidateSha) || !SHA.test(expectedBlob)) throw new Error('exact_candidate_required');
  const [sourceRepo, targetRepo] = await Promise.all([
    read('repos/' + SOURCE.repository), read('repos/' + TARGET.repository),
  ]);
  requireIdentity(sourceRepo, SOURCE);
  requireIdentity(targetRepo, TARGET);
  const [sourceCommit, targetCommit, sourceFile, targetFile] = await Promise.all([
    read('repos/' + SOURCE.repository + '/commits/' + SOURCE.commit),
    read('repos/' + TARGET.repository + '/commits/' + candidateSha),
    read('repos/' + SOURCE.repository + '/contents/' + encodeURIComponent(SOURCE.path) + '?ref=' + SOURCE.commit),
    read('repos/' + TARGET.repository + '/contents/' + TARGET.path + '?ref=' + candidateSha),
  ]);
  requireSha(sourceCommit, SOURCE.commit);
  requireSha(targetCommit, candidateSha);
  if (sourceFile?.type !== 'file' || targetFile?.type !== 'file') throw new Error('source_file_required');
  requireSha(sourceFile, SOURCE.blob);
  requireSha(targetFile, expectedBlob);
  return { status: 'OBSERVED_SOURCE', source: { ...SOURCE }, target: { ...TARGET, commit: candidateSha, blob: expectedBlob }, runtimeVerified: false, mutationAuthorized: false };
}
