import { createHash } from 'node:crypto';

const account = '9b59861bd1747cf7525571b4c51d2aa0';
const worker = 'founder-control-room';
const host = 'api.foundercontrolroom.org';
const api = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers';
const script = '/scripts/' + worker;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha = /^[a-f0-9]{40}$/;

type Row = Record<string, unknown>;
const row = (input: unknown): Row | null =>
  input && typeof input === 'object' && !Array.isArray(input) ? input as Row : null;
const id = (value: unknown): value is string => typeof value === 'string' && uuid.test(value);

export interface FcrCloudflareDeployment {
  status: 'verified' | 'blocked' | 'unknown';
  references: string[];
}

export async function readFcrCloudflareDeployment(
  expectedSha: string, token: string | undefined, fetcher: typeof fetch = fetch,
): Promise<FcrCloudflareDeployment | null> {
  if (!sha.test(expectedSha) || !token || !/^[\x21-\x7e]{1,256}$/.test(token)) return null;
  const signal = AbortSignal.timeout(8000);
  async function get(path: string): Promise<unknown> {
    const res = await fetcher(api + path, {
      method: 'GET', redirect: 'error', signal,
      headers: { Authorization: 'Bearer ' + token, Accept: 'application/json', 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) throw new Error('CLOUDFLARE_DEPLOYMENT_READ_UNAVAILABLE');
    const envelope = row(await res.json());
    if (envelope?.success !== true) throw new Error('CLOUDFLARE_DEPLOYMENT_READ_UNAVAILABLE');
    return envelope.result;
  }
  async function current() {
    const [domains, data] = await Promise.all([
      get('/domains?hostname=' + host), get(script + '/deployments?per_page=2'),
    ]);
    const domain = Array.isArray(domains) && domains.length === 1 ? row(domains[0]) : null;
    const exactDomain = domain?.hostname === host && domain.service === worker &&
      domain.environment === 'production' && (domain.enabled === true || domain.enabled === undefined);
    const deployments = row(data)?.deployments;
    if (!exactDomain || !Array.isArray(deployments) || deployments.length < 1 || deployments.length > 2) return null;
    const parsed = deployments.map(row);
    const timestamps = parsed.map(d => typeof d?.created_on === 'string' ? Date.parse(d.created_on) : NaN);
    if (timestamps.some(t => !Number.isFinite(t)) || (timestamps.length > 1 && timestamps[0] <= timestamps[1])) return null;
    const deployment = parsed[0];
    if (!id(deployment?.id) || !Array.isArray(deployment.versions)) return null;
    if (deployment.versions.length !== 1 || row(deployment.versions[0])?.percentage !== 100) {
      return { deploymentId: deployment.id, versionId: null };
    }
    const activeId = row(deployment.versions[0])?.version_id;
    return id(activeId) ? { deploymentId: deployment.id, versionId: activeId } : null;
  }
  try {
    const first = await current();
    if (!first) return null;
    const version = first.versionId ? row(await get(script + '/versions/' + first.versionId)) : null;
    if (first.versionId && version?.id !== first.versionId) return null;
    const second = await current();
    if (!second || first.deploymentId !== second.deploymentId || first.versionId !== second.versionId) return null;
    const tag = row(version?.annotations)?.['workers/tag'];
    const observedSha = typeof tag === 'string' && sha.test(tag) ? tag : null;
    const status = !first.versionId || (observedSha !== null && observedSha !== expectedSha) ? 'blocked'
      : observedSha === expectedSha ? 'verified' : 'unknown';
    const fingerprint = createHash('sha256').update(JSON.stringify({
      account, worker, host, expectedSha, deploymentId: first.deploymentId,
      versionId: first.versionId, observedSha,
    })).digest('hex');
    return {
      status,
      references: ['cloudflare-deployment:' + first.deploymentId, 'cloudflare-deployment-sha256:' + fingerprint,
        ...(first.versionId ? ['cloudflare-version:' + first.versionId] : []),
        ...(observedSha ? ['cloudflare-version-tag:' + observedSha] : [])],
    };
  } catch {
    return null;
  }
}
