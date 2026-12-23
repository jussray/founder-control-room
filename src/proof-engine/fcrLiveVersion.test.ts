import { expect, it, vi } from 'vitest';
import { verifyFcrLiveVersion } from './fcrLiveVersion.js';

const exact = 'a'.repeat(40);
const startedAt = '2026-12-09T22:00:00Z';
const now = Date.parse(startedAt) + 60000;
const witness = { status: 'verified' as const, runId: '41', attempt: 2, jobId: '91', startedAt };
const version = (gitSha: string, header = 'founder-control-room') => Response.json(
  { service: 'founder-control-room', gitSha }, { headers: { 'x-founder-control-room-service': header } },
);

it('requires the hosted witness and both current canonical identities without refreshing the witness time', async () => {
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => version(exact));
  const result = await verifyFcrLiveVersion(exact, witness, now, fetcher);
  expect(result).toMatchObject({ status: 'verified', checkedAt: startedAt });
  expect(result.references).toContain('workflow:41:attempt:2');
  expect(fetcher.mock.calls.map(([url]) => new URL(String(url)).origin))
    .toEqual(['https://api.foundercontrolroom.org', 'https://foundercontrolroom.org']);
  expect(fetcher.mock.calls[0][1]).toMatchObject({ redirect: 'error', headers: { 'Cache-Control': 'no-cache' } });
});

it('blocks a rollback and does not accept a denied or misidentified surface', async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(version(exact)).mockResolvedValueOnce(version('b'.repeat(40)));
  expect((await verifyFcrLiveVersion(exact, witness, now, fetcher)).status).toBe('blocked');
  for (const response of [new Response(null, { status: 403 }), version(exact, 'other')]) {
    fetcher.mockReset().mockResolvedValueOnce(version(exact)).mockResolvedValueOnce(response);
    expect((await verifyFcrLiveVersion(exact, witness, now, fetcher)).status).toBe('unknown');
  }
});

it('does not probe production for missing, stale, future, skipped, or failed witness evidence', async () => {
  const fetcher = vi.fn<typeof fetch>();
  for (const w of [null, { ...witness, status: 'unknown' as const },
    { ...witness, startedAt: '2026-12-09T19:00:00Z' }, { ...witness, startedAt: '2026-12-09T23:00:00Z' }]) {
    expect((await verifyFcrLiveVersion(exact, w, now, fetcher)).status).toBe('unknown');
  }
  expect((await verifyFcrLiveVersion(exact, { ...witness, status: 'blocked' }, now, fetcher)).status).toBe('blocked');
  expect(fetcher).not.toHaveBeenCalled();
});
