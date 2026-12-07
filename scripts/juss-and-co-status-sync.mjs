#!/usr/bin/env node
// Juss & Co status sync: fills evidence fields in jussray/jussray data/worlds.json from
// live GitHub state of each world's repository. Founder-declared fields are never touched.
// Delivery: with JUSS_AND_CO_SYNC_TOKEN → branch fcr/status-sync + PR on the site repo.
// Without it → receipt-only (JSON printed + written to $SYNC_OUT), nothing delivered.

import { isDeepStrictEqual } from 'node:util';

const API = 'https://api.github.com';
const TARGET = process.env.SYNC_TARGET_REPO || 'jussray/jussray';
export function summarizeChecks(runs, totalCount = runs?.length ?? 0) {
  if (!Array.isArray(runs) || !Number.isSafeInteger(totalCount) || totalCount < runs.length) return 'unverified';
  if (!runs.length) return totalCount > 0 ? 'incomplete' : 'no checks';
  const failing = runs.filter((r) => ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure', 'stale'].includes(r?.conclusion)).length;
  if (failing) return `red (${failing} failing)`;
  if (runs.some((r) => ['in_progress', 'queued', 'pending', 'waiting', 'requested'].includes(r?.status))) return 'running';
  if (totalCount > runs.length) return 'incomplete';
  if (runs.some((r) => !['success', 'neutral', 'skipped'].includes(r?.conclusion))) return 'unverified';
  return runs.some((r) => r.conclusion === 'success') ? 'green' : 'unverified';
}

const meaningful = ({ observedAt, ...evidence }) => evidence;

export function mergeEvidence(current, evidenceByName, now = new Date(), { publish = false } = {}) {
  const next = JSON.parse(JSON.stringify(current));
  let changed = false;
  for (const w of next.worlds) {
    const e = evidenceByName[w.name];
    if (!e) continue;
    const before = w.evidence || {};
    const candidate = { ...before, ...e };
    if (isDeepStrictEqual(publish ? meaningful(before) : before, publish ? meaningful(candidate) : candidate)) continue;
    w.evidence = candidate;
    changed = true;
  }
  if (changed) next.generatedAt = now.toISOString();
  return { next, changed };
}

export const isMissingRef = error => error?.status === 404;

export function assertCatalogDelivery(observedSha, liveSha, current, branchCatalog) {
  if (!/^[0-9a-f]{40}$/.test(observedSha || '') || observedSha !== liveSha) throw new Error('STATUS_SYNC_MAIN_CATALOG_MOVED');
  const metadata = catalog => {
    const { generatedAt, worlds, ...rest } = catalog;
    return JSON.stringify({ ...rest, worlds: worlds.map(({ evidence, ...world }) => world) });
  };
  if (metadata(current) !== metadata(branchCatalog)) throw new Error('STATUS_SYNC_BRANCH_CATALOG_DRIFT');
}


export async function gh(path, token, init = {}, {
  fetchImpl = fetch,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)),
} = {}) {
  const method = (init.method || 'GET').toUpperCase();
  for (let attempt = 0; ; attempt++) {
    const res = await fetchImpl(API + path, { ...init, headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28', ...(init.headers || {}) } });
    if (res.ok) return res.status === 204 ? null : res.json();
    if (res.body) await res.body.cancel();
    if (method === 'GET' && [502, 503, 504].includes(res.status) && attempt < 2) {
      await sleep(250 * 2 ** attempt);
      continue;
    }
    const error = new Error(`${method} ${path} → ${res.status}`);
    error.status = res.status;
    throw error;
  }
}

export async function observeRepo(fullName, token) {
  const repo = await gh(`/repos/${fullName}`, token);
  const branch = repo.default_branch;
  const head = await gh(`/repos/${fullName}/commits/${branch}`, token);
  if (!/^[0-9a-f]{40}$/i.test(head?.sha || '')) throw new Error('STATUS_SYNC_SOURCE_HEAD_UNVERIFIED');
  const pulls = await gh(`/repos/${fullName}/pulls?state=closed&sort=updated&direction=desc&per_page=30`, token);
  const merged = pulls.find((p) => p.merged_at);
  const checks = await gh(`/repos/${fullName}/commits/${head.sha}/check-runs?per_page=100`, token);
  const liveHead = await gh(`/repos/${fullName}/commits/${branch}`, token);
  if (liveHead?.sha !== head.sha) throw new Error('STATUS_SYNC_SOURCE_HEAD_MOVED');
  return {
    mainSha: head.sha,
    mainDate: head.commit.committer.date,
    latestMergedPr: merged ? { number: merged.number, title: merged.title.slice(0, 90), mergedAt: merged.merged_at } : null,
    ci: summarizeChecks(checks.check_runs, checks.total_count ?? null),
    observedAt: new Date().toISOString(),
  };
}

export async function deliverEvidence({ target, syncToken, observationSha, current, next, request = gh }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(target)) throw new Error('STATUS_SYNC_TARGET_INVALID');
  const endpoint = `/repos/${target}`;
  const repo = await request(endpoint, syncToken);
  const base = repo?.default_branch;
  if (repo?.full_name?.toLowerCase() !== target.toLowerCase() || typeof base !== 'string' || !base) {
    throw new Error('STATUS_SYNC_TARGET_IDENTITY_UNVERIFIED');
  }
  const branch = 'fcr/status-sync';
  // GET preflight detects disabled/inaccessible PRs before creating a ref or
  // changing its catalogue. It is not proof that a later POST can succeed.
  const head = encodeURIComponent(`${target.split('/')[0]}:${branch}`);
  const open = await request(`${endpoint}/pulls?state=open&head=${head}`, syncToken);
  if (!Array.isArray(open) || open.length > 1 || (open.length === 1 &&
      (open[0]?.head?.ref !== branch || open[0]?.base?.ref !== base))) {
    throw new Error('STATUS_SYNC_REVIEW_TARGET_UNVERIFIED');
  }
  const baseRef = await request(`${endpoint}/git/ref/heads/${encodeURIComponent(base)}`, syncToken);
  const baseCommit = baseRef?.object?.sha;
  if (!/^[0-9a-f]{40}$/.test(baseCommit || '')) throw new Error('STATUS_SYNC_BASE_HEAD_UNVERIFIED');
  let branchSha, needsBranch = false;
  try {
    branchSha = (await request(`${endpoint}/git/ref/heads/${branch}`, syncToken))?.object?.sha;
  } catch (error) {
    if (!isMissingRef(error) || open.length) throw error;
    needsBranch = true;
    branchSha = baseCommit;
  }
  if (!/^[0-9a-f]{40}$/.test(branchSha || '')) throw new Error('STATUS_SYNC_BRANCH_HEAD_UNVERIFIED');
  const cataloguePath = `${endpoint}/contents/site/data/worlds.json`;
  const branchFile = await request(`${cataloguePath}?ref=${branchSha}`, syncToken);
  const liveFile = await request(`${cataloguePath}?ref=${encodeURIComponent(base)}`, syncToken);
  const existingSha = branchFile?.sha;
  if (!/^[0-9a-f]{40}$/.test(existingSha || '')) throw new Error('STATUS_SYNC_TARGET_BLOB_UNVERIFIED');
  const branchCatalog = JSON.parse(Buffer.from(branchFile.content, 'base64').toString('utf8'));
  assertCatalogDelivery(observationSha, liveFile?.sha, current, branchCatalog);

  const alreadyStaged = isDeepStrictEqual(
    branchCatalog.worlds.map(world => meaningful(world.evidence || {})),
    next.worlds.map(world => meaningful(world.evidence || {})),
  );
  if (alreadyStaged && open.length) return 'existing review retains the same evidence; no writes';
  if (needsBranch) {
    await request(`${endpoint}/git/refs`, syncToken, {
      method: 'POST', body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: baseCommit }),
    });
  }
  if (!alreadyStaged) {
    const body = JSON.stringify(next, null, 2) + '\n';
    await request(cataloguePath, syncToken, { method: 'PUT', body: JSON.stringify({
      message: 'chore(status): sync world evidence from Founder Control Room',
      content: Buffer.from(body).toString('base64'), branch, sha: existingSha,
    }) });
  }
  if (open.length) return 'refreshed existing review PR';
  await request(`${endpoint}/pulls`, syncToken, { method: 'POST', body: JSON.stringify({
    title: 'chore(status): sync world evidence from Founder Control Room', head: branch, base,
    body: 'Evidence fields in site/data/worlds.json updated by FCR. Founder-declared fields are unchanged. Requires review; not a release receipt.',
  }) });
  return 'opened review PR';
}

async function run() {
  const readToken = process.env.GITHUB_TOKEN;
  const syncToken = process.env.JUSS_AND_CO_SYNC_TOKEN || '';
  if (!readToken) { console.error('::error::GITHUB_TOKEN missing'); process.exit(2); }
  const file = await gh(`/repos/${TARGET}/contents/site/data/worlds.json`, readToken);
  const current = JSON.parse(Buffer.from(file.content, 'base64').toString('utf8'));
  const evidence = {};
  for (const w of current.worlds) {
    if (!w.repo) continue;
    try { evidence[w.name] = { ...await observeRepo(w.repo, readToken), observationStatus: 'observed' }; console.log(`observed ${w.repo}: ${evidence[w.name].mainSha.slice(0, 7)} ${evidence[w.name].ci}`); }
    catch (error) {
      // Retain last successful source identity, but never present its CI as current.
      evidence[w.name] = { ci: 'unverified', observationStatus: 'failed' };
      console.log(`::warning::${w.repo}: repository observation failed${Number.isInteger(error?.status) ? ` (HTTP ${error.status})` : ''}`);
    }
  }
  const { next } = mergeEvidence(current, evidence);
  // Classify the receipt only; the reviewed site catalog remains unchanged.
  const body = JSON.stringify({
    ...next,
    proof_scope: {
      source: 'github_observed_checks_only',
      required_policy_verified: false,
      deployments_verified: false,
      runtime_verified: false,
      merge_authorized: false,
      deploy_authorized: false,
    },
  }, null, 2) + '\n';
  if (process.env.SYNC_OUT) { const { writeFileSync } = await import('node:fs'); writeFileSync(process.env.SYNC_OUT, body); }
  if (!syncToken) { console.log('::notice::receipt-only: JUSS_AND_CO_SYNC_TOKEN not set, evidence computed but NOT delivered'); console.log(body); return; }
  const delivery = mergeEvidence(current, evidence, new Date(), { publish: true });
  if (!delivery.changed) { console.log('no substantive evidence change; receipt retained without delivery'); return; }
  const result = await deliverEvidence({ target: TARGET, syncToken, observationSha: file.sha, current, next: delivery.next });
  console.log(result);

}

import { fileURLToPath } from 'node:url'; import { resolve } from 'node:path';
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) run().catch((e) => { console.error(e); process.exit(1); });
