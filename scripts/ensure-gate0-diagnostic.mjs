import { execFileSync, spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { classifyGate0VerifierResult } from './classify-gate0-recovery.mjs';

const repository = 'jussray/founder-control-room';
const workflow = 'cloudflare-build-diagnostic.yml';
const validSha = /^(?!0{40}$)[0-9a-f]{40}$/;
const missing = 'GATE0_AUDIT_MISSING';
const pending = 'GATE0_AUDIT_PENDING';
const verified = 'GATE0_PROVIDER_AUTHORITY_VERIFIED';
const acceptedEvents = new Set(['workflow_dispatch', 'push', 'schedule']);

/** Trusted main-only reconciliation. The existing verifier is the sole authority.
 * A pending audit is awaited; only its explicit missing verdict permits dispatch.
 * Unknown, tampered or provider-failed receipts remain blocked. No PR/admin changes.
 */
export async function ensureGate0(context, deps, { polls = 90, intervalMs = 10_000 } = {}) {
  if (context.repository !== repository || context.ref !== 'refs/heads/main' ||
      !acceptedEvents.has(context.event) || !validSha.test(context.sha ?? '')) {
    throw new Error('GATE0_RECOVERY_CONTEXT_DENIED');
  }
  if (!Number.isSafeInteger(polls) || polls < 1 || polls > 90 ||
      !Number.isSafeInteger(intervalMs) || intervalMs < 0 || intervalMs > 10_000) {
    throw new Error('GATE0_RECOVERY_CONFIGURATION_INVALID');
  }
  const requireMain = () => {
    if (deps.readMain() !== context.sha) throw new Error('GATE0_RECOVERY_MAIN_ADVANCED');
  };
  const observe = () => {
    requireMain();
    const classification = deps.verify(context.sha);
    requireMain();
    return classification;
  };
  let state = observe();
  if (state === verified) return { verified: true, dispatched: false };
  if (state !== missing && state !== pending) throw new Error('GATE0_RECOVERY_VERIFIER_BLOCKED');
  let dispatched = false;
  if (state === missing) {
    // Recheck immediately before dispatch. Scheduled/push reconciliation jobs
    // share a concurrency group; manual producer invocations can still race.
    state = observe();
    if (state === verified) return { verified: true, dispatched: false };
    if (state === missing) {
      requireMain();
      deps.dispatch(context.sha);
      dispatched = true;
    } else if (state !== pending) throw new Error('GATE0_RECOVERY_VERIFIER_BLOCKED');
  }
  for (let i = 0; i < polls; i++) {
    await deps.sleep(intervalMs);
    state = observe();
    if (state === verified) return { verified: true, dispatched };
    if (state !== missing && state !== pending) throw new Error('GATE0_RECOVERY_VERIFIER_BLOCKED');
  }
  throw new Error('GATE0_RECOVERY_AUDIT_TIMEOUT');
}

function cli() {
  const context = { repository: process.env.GITHUB_REPOSITORY, ref: process.env.GITHUB_REF,
    event: process.env.GITHUB_EVENT_NAME, sha: process.env.GITHUB_SHA };
  const gh = (args) => execFileSync('gh', args, { encoding: 'utf8', timeout: 25_000,
    maxBuffer: 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const deps = {
    readMain: () => gh(['api', '/repos/jussray/founder-control-room/branches/main', '--jq', '.commit.sha']),
    verify: (sha) => {
      const result = spawnSync(process.execPath, ['scripts/verify-gate0-provider-authority.mjs'],
        { encoding: 'utf8', timeout: 90_000, maxBuffer: 128 * 1024,
          env: { ...process.env, REPOSITORY: repository, BASE_SHA: sha, GITHUB_OUTPUT: '' } });
      const output = [result.stdout, result.stderr].filter(Boolean).join('');
      const classification = classifyGate0VerifierResult(result.status, output);
      if (classification === 'verified') return verified;
      if (classification === 'audit_missing') return missing;
      if (classification === 'audit_pending') return pending;
      return 'GATE0_RECOVERY_VERIFIER_BLOCKED';
    },
    dispatch: (sha) => gh(['workflow', 'run', workflow, '--repo', repository, '--ref', 'main',
      '-f', 'expected_head_sha=' + sha]),
    sleep,
  };
  return ensureGate0(context, deps);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await cli();
    console.log('GATE0_RECOVERY_VERIFIED');
  } catch (error) {
    // Do not expose provider response, credentials or untrusted CLI errors.
    const allowed = new Set(['GATE0_RECOVERY_CONTEXT_DENIED', 'GATE0_RECOVERY_CONFIGURATION_INVALID',
      'GATE0_RECOVERY_MAIN_ADVANCED', 'GATE0_RECOVERY_VERIFIER_BLOCKED', 'GATE0_RECOVERY_AUDIT_TIMEOUT']);
    if (allowed.has(error?.message)) {
      // Explicit fixed labels, never forward arbitrary error strings.
      switch (error.message) {
        case 'GATE0_RECOVERY_CONTEXT_DENIED': console.error('GATE0_RECOVERY_CONTEXT_DENIED'); break;
        case 'GATE0_RECOVERY_CONFIGURATION_INVALID': console.error('GATE0_RECOVERY_CONFIGURATION_INVALID'); break;
        case 'GATE0_RECOVERY_MAIN_ADVANCED': console.error('GATE0_RECOVERY_MAIN_ADVANCED'); break;
        case 'GATE0_RECOVERY_VERIFIER_BLOCKED': console.error('GATE0_RECOVERY_VERIFIER_BLOCKED'); break;
        case 'GATE0_RECOVERY_AUDIT_TIMEOUT': console.error('GATE0_RECOVERY_AUDIT_TIMEOUT'); break;
      }
    } else console.error('GATE0_RECOVERY_PROVIDER_UNAVAILABLE');
    process.exitCode = 1;
  }
}
