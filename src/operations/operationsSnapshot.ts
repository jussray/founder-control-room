import { createGranolaReadOnlyClient } from '../integrations/granola/GranolaReadOnlyClient.js';

type Env = Record<string, string | undefined>;
type Json = Record<string, unknown>;
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type ReadResult = { data: Json; partial?: boolean };
type Reader = (() => Promise<ReadResult>) | null;
const keys = ['linear', 'vercel', 'cloudflare', 'runtimeErrors', 'github', 'stripe', 'growth', 'calendar', 'granola'] as const;
type Key = typeof keys[number];
type Section = { status: 'observed' | 'partial' | 'unavailable' | 'not_configured'; data: Json | null; observedAt: string | null };
function record(v: unknown): Json {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('invalid response');
  return v as Json;
}
function rows(v: unknown): Json[] {
  if (!Array.isArray(v)) throw new Error('invalid list');
  return v.map(record);
}
function string(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) throw new Error('invalid field');
  return v.slice(0, 500);
}
function optional(v: unknown): string | null {
  return typeof v === 'string' ? v.slice(0, 500) : null;
}
async function request(fetcher: Fetcher, url: string, init: RequestInit): Promise<Json> {
  const response = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('provider unavailable');
  return record(await response.json());
}
export function makeReaders(env: Env, fetcher: Fetcher = fetch): Record<Key, Reader> {
  const { FCR_OPERATIONS_LINEAR_KEY: linearKey, FCR_OPERATIONS_LINEAR_USER_ID: assignee, FCR_OPERATIONS_LINEAR_PROJECT_ID: project, FCR_OPERATIONS_VERCEL_TOKEN: vercelToken, FCR_OPERATIONS_VERCEL_PROJECT_ID: projectId, FCR_OPERATIONS_VERCEL_TEAM_ID: teamId, FCR_OPERATIONS_CLOUDFLARE_TOKEN: cfToken, FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID: account, FCR_OPERATIONS_CLOUDFLARE_WORKERS: workerList } = env;
  const allowed = [...new Set((workerList ?? '').split(',').map(x => x.trim()).filter(x => /^[a-z0-9_-]{1,100}$/i.test(x)))].slice(0, 100);
  return {
    linear: linearKey && assignee && project ? async () => {
      const body = await request(fetcher, 'https://api.linear.app/graphql', { method: 'POST', headers: { Authorization: linearKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ query: 'query Operations($assignee: ID!, $project: ID!) { issues(first: 50, filter: {assignee: {id: {eq: $assignee}}, project: {id: {eq: $project}}, state: {type: {nin: ["completed", "canceled"]}}}) { nodes { identifier title priority state { name type } project { name } } pageInfo { hasNextPage } } }', variables: { assignee, project } }) });
      if (body.errors !== undefined) throw new Error('provider error');
      const issues = record(record(body.data).issues);
      const next = record(issues.pageInfo).hasNextPage;
      if (typeof next !== 'boolean') throw new Error('missing page metadata');
      const items = rows(issues.nodes).map(x => ({ id: string(x.identifier), title: string(x.title), status: string(record(x.state).name), priority: typeof x.priority === 'number' ? x.priority : null, project: optional(record(x.project).name) }));
      return { data: { issues: items, openCount: next ? null : items.length }, partial: next };
    } : null,
    vercel: vercelToken && projectId && teamId ? async () => {
      const query = new URLSearchParams({ projectId, teamId, limit: '13' });
      const body = await request(fetcher, `https://api.vercel.com/v6/deployments?${query}`, { headers: { Authorization: `Bearer ${vercelToken}` } });
      const deployments = rows(body.deployments).slice(0, 13).map(x => { const meta = x.meta && typeof x.meta === 'object' ? record(x.meta) : {}; return { id: string(x.uid), project: string(x.name), state: string(x.state ?? x.readyState), branch: optional(meta.githubCommitRef), commit: optional(meta.githubCommitMessage) }; });
      const counts = { ready: 0, failed: 0, canceled: 0, other: 0 };
      for (const d of deployments) counts[d.state === 'READY' ? 'ready' : d.state === 'ERROR' ? 'failed' : d.state === 'CANCELED' ? 'canceled' : 'other']++;
      return { data: { deployments, counts, window: 'latest 13 deployments, selected project only' } };
    } : null,
    cloudflare: cfToken && account && /^[a-f0-9]{32}$/i.test(account) && allowed.length ? async () => {
      const body = await request(fetcher, `https://api.cloudflare.com/client/v4/accounts/${account}/workers/scripts`, { headers: { Authorization: `Bearer ${cfToken}` } });
      if (body.success !== true) throw new Error('provider error');
      const workers = rows(body.result).filter(x => typeof x.id === 'string' && allowed.includes(x.id)).map(x => ({ name: string(x.id), modifiedAt: optional(x.modified_on), createdAt: optional(x.created_on) }));
      const missingWorkers = allowed.filter(name => !workers.some(w => w.name === name));
      return { data: { workers, missingWorkers }, partial: missingWorkers.length > 0 };
    } : null,
    runtimeErrors: null,
    github: env.FCR_OPERATIONS_GITHUB_READ_TOKEN ? async () => {
      // Fixed FCR repository. No caller-supplied repository or ambient credential fallback.
      const base = 'https://api.github.com/repos/jussray/founder-control-room';
      const headers = { Authorization: 'Bearer ' + env.FCR_OPERATIONS_GITHUB_READ_TOKEN, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
      const [pullResponse, actions] = await Promise.all([
        fetcher(base + '/pulls?state=open&per_page=50', { headers, redirect: 'error', signal: AbortSignal.timeout(8000) }),
        request(fetcher, base + '/actions/runs?branch=main&per_page=20', { headers }),
      ]);
      if (!pullResponse.ok) throw new Error('provider unavailable');
      const pulls = rows(await pullResponse.json()).map(p => {
        if (typeof p.number !== 'number' || !Number.isSafeInteger(p.number)) throw new Error('invalid PR');
        return { number: p.number, title: string(p.title), draft: p.draft === true };
      });
      const hasNext = (pullResponse.headers.get('link') ?? '').includes('rel="next"');
      const runs = rows(actions.workflow_runs).map(r => ({ name: string(r.name), headSha: string(r.head_sha), status: string(r.status), conclusion: optional(r.conclusion) }));
      return { data: { pulls, openCount: hasNext ? null : pulls.length, runs, scope: 'FCR open PR window and latest 20 main Actions runs; not exact-head release proof' }, partial: hasNext };
    } : null,
    stripe: null, growth: null, calendar: null,
    granola: env.FCR_OPERATIONS_GRANOLA_ENABLED === 'true' && env.GRANOLA_READ_ENABLED === 'true' && env.GRANOLA_API_KEY && env.GRANOLA_ALLOWED_FOLDER_ID ? async () => {
      const client = createGranolaReadOnlyClient({
        apiKey: env.GRANOLA_API_KEY ?? '',
        allowedFolderId: env.GRANOLA_ALLOWED_FOLDER_ID ?? '',
        fetchImpl: (async (input, init) => fetcher(String(input), init ?? {})) as typeof fetch,
      });
      const result = await client.listNotes();
      // Count only; do not expose meeting titles, transcripts or note bodies.
      return { data: { notesInWindow: result.notes.length, scope: 'First page of approved folder; not a calendar or seven-day meeting count' }, partial: result.hasMore };
    } : null,
  };
}
export async function collectOperations(readers: Record<Key, Reader>, now = () => new Date()) {
  const entries = await Promise.all(keys.map(async (key): Promise<[Key, Section]> => {
    const read = readers[key];
    if (!read) return [key, { status: 'not_configured', data: null, observedAt: null }];
    try {
      const result = await read();
      return [key, { status: result.partial ? 'partial' : 'observed', data: result.data, observedAt: now().toISOString() }];
    } catch {
      return [key, { status: 'unavailable', data: null, observedAt: null }];
    }
  }));
  return { schema: 'fcr/operations@1', sections: Object.fromEntries(entries) as Record<Key, Section> };
}
