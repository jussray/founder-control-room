import { describe, expect, it, vi } from 'vitest';
import { readFcrCloudflareDeployment } from './fcrCloudflareDeployment.js';

const sha = 'a'.repeat(40), old = 'b'.repeat(40);
const deploymentId = '86b6f1b0-6552-449a-9fd1-a3cd998fb7e3';
const versionId = '225087b0-5c56-475a-91d3-174a975cfa85';

function fixture(options: { tag?: string; wrongDomain?: boolean; mismatchId?: boolean; moved?: boolean; split?: boolean;
  denied?: boolean; wrongOrder?: boolean } = {}) {
  let snapshots = 0;
  return vi.fn<typeof fetch>(async (url, init) => {
    expect(String(url)).toMatch(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/[0-9a-f]{32}\/workers\//);
    expect(init).toMatchObject({ method: 'GET', redirect: 'error', headers: { Authorization: 'Bearer read-token' } });
    if (options.denied) return new Response(null, { status: 403 });
    let result;
    if (String(url).includes('/domains?')) result = [{ hostname: 'api.foundercontrolroom.org',
      environment: 'production', service: options.wrongDomain ? 'other-worker' : 'founder-control-room' }];
    else if (String(url).includes('/deployments?')) {
      snapshots++;
      const active = { id: options.moved && snapshots > 1 ? versionId : deploymentId,
        created_on: '2026-12-09T22:00:00Z', versions: [{ version_id: versionId, percentage: options.split ? 50 : 100 }] };
      result = { deployments: options.wrongOrder ? [active, { ...active, created_on: '2026-12-09T23:00:00Z' }] : [active] };
    } else result = { id: options.mismatchId ? deploymentId : versionId, annotations: { 'workers/tag': options.tag } };
    return Response.json({ success: true, result });
  });
}

describe('FCR active Cloudflare deployment proof', () => {
  it('binds the exact tag to the 100% active canonical production Worker', async () => {
    const fetcher = fixture({ tag: sha });
    const result = await readFcrCloudflareDeployment(sha, 'read-token', fetcher);
    expect(result?.status).toBe('verified');
    expect(result?.references).toContain('cloudflare-version-tag:' + sha);
    expect(result?.references).toContain('cloudflare-version:' + versionId);
    expect(result?.references?.some(v => v.includes('read-token'))).toBe(false);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it('keeps a missing tag unknown and a stale tag or traffic split blocked', async () => {
    expect((await readFcrCloudflareDeployment(sha, 'read-token', fixture()))?.status).toBe('unknown');
    expect((await readFcrCloudflareDeployment(sha, 'read-token', fixture({ tag: old })))?.status).toBe('blocked');
    expect((await readFcrCloudflareDeployment(sha, 'read-token', fixture({ split: true, tag: sha })))?.status).toBe('blocked');
  });

  it.each([{ wrongDomain: true }, { mismatchId: true }, { moved: true }, { denied: true }, { wrongOrder: true }])
    ('does not emit positive proof for an invalid or unstable provider read: %o', async (options) => {
      expect(await readFcrCloudflareDeployment(sha, 'read-token', fixture({ ...options, tag: sha }))).toBeNull();
    });

  it('does not call the provider without a valid token and full SHA', async () => {
    const fetcher = fixture({ tag: sha });
    for (const [candidate, token] of [[sha, undefined], [sha, ' token'], ['main', 'read-token']]) {
      expect(await readFcrCloudflareDeployment(candidate ?? '', token, fetcher)).toBeNull();
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});
