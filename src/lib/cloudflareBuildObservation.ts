/** Read-only provider evidence; a build is not an artifact, deployment or runtime proof. */
type BuildSubject = Readonly<{ repo: string; head: string }>;
type BuildTarget = Readonly<{ accountId: string; workerTag: string; branch: string; buildUuid: string }>;
type BuildOutcome = 'pass' | 'fail' | 'blocked' | 'unknown';
const record = (x: unknown): Record<string, unknown> | null => x !== null && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : null;
const valid = (x: unknown, re: RegExp): x is string => typeof x === 'string' && re.test(x);
export async function collectCloudflareBuild(subject: BuildSubject, target: BuildTarget, token: string, fetcher: typeof fetch = fetch) {
  const boundary = { source: 'cloudflare_workers_builds' as const, authorizationGranted: false as const, artifactVerified: false as const, deploymentVerified: false as const, runtimeVerified: false as const };
  const result = (outcome: BuildOutcome, reason: string, evidence: string | null = null) => ({ ...boundary, outcome, reason, evidence, observedAt: new Date().toISOString() });
  if (!valid(subject.repo, /^[\w.-]+\/[\w.-]+$/) || !valid(subject.head, /^[a-f0-9]{40}$/) || !valid(target.accountId, /^[a-f0-9]{32}$/) || !valid(target.workerTag, /^[a-f0-9]{32}$/) || !valid(target.buildUuid, /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/) || typeof target.branch !== 'string' || !target.branch.trim() || target.branch.length > 250 || typeof token !== 'string' || !token.trim()) return result('blocked', 'invalid_configuration');
  try {
    const response = await fetcher('https://api.cloudflare.com/client/v4/accounts/' + target.accountId + '/builds/builds/' + target.buildUuid, { method: 'GET', headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10000) });
    if (!response.ok) return result('blocked', 'provider_http_failure');
    const envelope = record(await response.json());
    const build = record(envelope?.result);
    const metadata = record(build?.build_trigger_metadata);
    const trigger = record(build?.trigger);
    const [owner, repo] = subject.repo.split('/');
    if (envelope?.success !== true || !build || !metadata || !trigger || build.build_uuid !== target.buildUuid || trigger.external_script_id !== target.workerTag || metadata.provider_type !== 'github' || metadata.provider_account_name !== owner || metadata.repo_name !== repo || metadata.branch !== target.branch || metadata.commit_hash !== subject.head) return result('blocked', 'provider_identity_unverified');
    const status = build.status;
    const outcome = build.build_outcome;
    if (status !== 'stopped') return result('unknown', 'build_not_terminal');
    if (outcome !== 'success' && outcome !== 'fail') return result('blocked', 'build_not_success_or_failure');
    const payload = JSON.stringify(['cloudflare-build/v1', target.accountId, target.workerTag, target.buildUuid, subject.repo, target.branch, subject.head, status, outcome]);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
    const evidence = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    return result(outcome === 'success' ? 'pass' : 'fail', 'exact_subject_build_observed', evidence);
  } catch { return result('blocked', 'provider_read_failed'); }
}
