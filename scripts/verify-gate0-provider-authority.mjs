import { execFileSync } from 'node:child_process';
import { lstatSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const SHA = /^(?!0{40}$)[0-9a-f]{40}$/;
const WORKFLOW = 'cloudflare-build-diagnostic.yml';

class Hold extends Error {}
const hold = (code) => { throw new Hold(code); };
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const positive = (v) => Number.isSafeInteger(v) && v > 0;
const time = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/.test(v) ? Date.parse(v) : NaN;

function inventory(payload, key) {
  if (!Array.isArray(payload?.[key]) || !Number.isSafeInteger(payload.total_count) ||
      payload.total_count !== payload[key].length || payload[key].some((entry) => !record(entry))) {
    hold('GITHUB_INVENTORY_INCOMPLETE');
  }
  return payload[key];
}

export function auditAttempt(payload, sha, repository) {
  const runs = inventory(payload, 'workflow_runs');
  if (!runs.length) hold('AUDIT_MISSING');
  if (runs.some((run) => run.head_sha !== sha || run.head_branch !== 'main' ||
      run.event !== 'workflow_dispatch' || run.head_repository?.full_name !== repository ||
      !positive(run.id) || !positive(run.run_attempt) || !Number.isFinite(time(run.created_at)))) {
    hold('AUDIT_IDENTITY_MISMATCH');
  }
  if (new Set(runs.map((run) => run.id)).size !== runs.length) hold('AUDIT_IDENTITY_MISMATCH');
  const latest = runs.slice().sort((a, b) => time(b.created_at) - time(a.created_at) || b.id - a.id)[0];
  if (latest.status !== 'completed') hold('AUDIT_PENDING');
  return latest;
}

export function auditArtifact(payload, run, now) {
  const artifactName = `cloudflare-worker-git-authority-${run.id}-${run.run_attempt}`;
  const matching = inventory(payload, 'artifacts').filter((entry) => entry.name === artifactName);
  if (!matching.length) hold('ATTEMPT_ARTIFACT_MISSING');
  if (matching.length !== 1) hold('ATTEMPT_ARTIFACT_AMBIGUOUS');
  const [artifact] = matching;
  const expiresAt = time(artifact.expires_at);
  if (artifact.expired === true || (Number.isFinite(expiresAt) && expiresAt <= now)) hold('RECEIPT_EXPIRED');
  if (artifact.expired !== false || !Number.isFinite(expiresAt) || !positive(artifact.id) ||
      !positive(artifact.size_in_bytes) || (artifact.workflow_run && artifact.workflow_run.id !== run.id)) {
    hold('ATTEMPT_ARTIFACT_INVALID');
  }
  return artifact;
}

export function verifyReceipt(receipt, sha, run, artifact, now) {
  if (!record(receipt) || receipt.scope !== 'cloudflare-worker-git-authority' ||
      receipt.expectedHeadSha !== sha || receipt.workerName !== 'founder-control-room' ||
      receipt.apiHostname !== 'api.foundercontrolroom.org' ||
      receipt.canonicalProductionAuthority !== 'github-manual-deploy-workflow') hold('RECEIPT_IDENTITY_MISMATCH');
  if (receipt.ok === false && receipt.providerCredentials?.apiTokenPresent === false) {
    hold('PROVIDER_CONFIGURATION_MISSING');
  }
  const inspectedAt = time(receipt.inspectedAt);
  const observedAt = time(receipt.truthLanes?.observed?.observedAt);
  const createdAt = time(artifact.created_at);
  if (!Number.isFinite(inspectedAt) || !Number.isFinite(createdAt) || observedAt !== inspectedAt ||
      inspectedAt < time(run.created_at) || inspectedAt > createdAt || createdAt > now) hold('RECEIPT_TIMESTAMP_INVALID');
  if (receipt.ok !== true || receipt.error !== null ||
      receipt.truthLanes?.observed?.source !== 'cloudflare-provider-readback' ||
      receipt.truthLanes?.safety?.satisfied !== true ||
      receipt.truthLanes?.drift?.currentPreferenceMatched !== true) hold('PROVIDER_AUTHORITY_UNVERIFIED');
}

export function verifyGate0({ repository, sha, api, readReceipt, clock = Date.now }) {
  if (repository !== 'jussray/founder-control-room' || !SHA.test(sha ?? '')) hold('GATE_CONFIGURATION_INVALID');
  const requireMain = () => {
    const observed = api(`/repos/${repository}/branches/main`)?.commit?.sha;
    if (!SHA.test(observed ?? '')) hold('MAIN_IDENTITY_UNAVAILABLE');
    if (observed !== sha) hold('MAIN_ADVANCED');
  };
  const attempts = () => auditAttempt(
    api(`/repos/${repository}/actions/workflows/${WORKFLOW}/runs?branch=main&head_sha=${sha}&event=workflow_dispatch&per_page=100`),
    sha,
    repository,
  );
  const requireSuccess = (run) => {
    if (run.conclusion === 'success') return;
    if (run.conclusion === 'failure') {
      const jobs = inventory(api(
        `/repos/${repository}/actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`,
      ), 'jobs').filter((job) => job.name === 'Read-only Worker Git authority receipt' &&
        job.run_id === run.id && job.run_attempt === run.run_attempt && job.head_sha === sha);
      if (jobs.length === 1 && Array.isArray(jobs[0].steps)) {
        const failed = jobs[0].steps.filter((step) => step?.conclusion === 'failure');
        if (failed.length === 1) {
          if (failed[0].name === 'Verify core read-only Cloudflare Builds token is available') {
            hold('PROVIDER_CONFIGURATION_MISSING');
          }
          if (failed[0].name === 'Audit provider truth against current Worker Git authority policy') {
            hold('PROVIDER_AUTHORITY_UNVERIFIED');
          }
        }
      }
    }
    hold('AUDIT_NOT_SUCCESSFUL');
  };
  const artifactFor = (run) => auditArtifact(
    api(`/repos/${repository}/actions/runs/${run.id}/artifacts?per_page=100`), run, clock(),
  );

  requireMain();
  const run = attempts();
  requireSuccess(run);
  const artifact = artifactFor(run);
  const receipt = readReceipt(run.id, artifact.name);
  verifyReceipt(receipt, sha, run, artifact, clock());
  const latest = attempts();
  if (latest.id !== run.id || latest.run_attempt !== run.run_attempt) hold('AUDIT_CHANGED');
  requireSuccess(latest);
  const confirmed = artifactFor(latest);
  if (confirmed.id !== artifact.id || confirmed.expires_at !== artifact.expires_at) hold('ATTEMPT_ARTIFACT_CHANGED');
  requireMain();
  return { sha, runId: run.id, attempt: run.run_attempt, artifactName: artifact.name };
}

function gh(args, code) {
  try {
    return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024, timeout: 25_000,
      stdio: ['ignore', 'pipe', 'pipe'] });
  } catch {
    hold(code);
  }
}

function parse(s, code) {
  try { return JSON.parse(s); } catch { return hold(code); }
}

function execute() {
  const repository = process.env.REPOSITORY;
  const sha = process.env.BASE_SHA;
  const result = verifyGate0({
    repository,
    sha,
    api: (path) => parse(gh(['api', path], 'GITHUB_PROVIDER_UNAVAILABLE'), 'GITHUB_RESPONSE_INVALID'),
    readReceipt: (runId, name) => {
      const dir = mkdtempSync(join(tmpdir(), 'fcr-gate0-'));
      try {
        gh(['run', 'download', String(runId), '--repo', repository, '--name', name, '--dir', dir],
          'ATTEMPT_ARTIFACT_DOWNLOAD_FAILED');
        const path = join(dir, 'cloudflare-build-diagnostic.json');
        const file = lstatSync(path, { throwIfNoEntry: false });
        if (!file?.isFile() || file.size > 4 * 1024 * 1024) hold('RECEIPT_FILE_INVALID');
        return parse(readFileSync(path, 'utf8'), 'RECEIPT_FORMAT_INVALID');
      } finally {
        rmSync(dir, { force: true, recursive: true });
      }
    },
  });
  console.log(`gate0_base_sha=${result.sha}\ngate0_diagnostic_run_id=${result.runId}\ngate0_run_attempt=${result.attempt}\ngate0_artifact=${result.artifactName}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { execute(); } catch (error) {
    const code = error instanceof Hold ? error.message : 'GATE0_EXECUTION_FAILURE';
    console.error(`::error title=Gate 0 blocked::${code}`);
    process.exitCode = 1;
  }
}
