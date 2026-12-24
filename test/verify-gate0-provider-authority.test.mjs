import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { verifyGate0 } from '../scripts/verify-gate0-provider-authority.mjs';

const repository = 'jussray/founder-control-room';
const sha = 'a'.repeat(40);
const now = Date.parse('2026-12-20T12:10:00Z');
const wrap = (key, values) => ({ total_count: values.length, [key]: values });

function scenario() {
  const run = {
    id: 42, run_attempt: 2, head_sha: sha, head_branch: 'main', event: 'workflow_dispatch',
    status: 'completed', conclusion: 'success', created_at: '2026-12-20T12:00:00Z',
    head_repository: { full_name: repository },
  };
  const artifact = {
    id: 43, name: 'cloudflare-worker-git-authority-42-2', expired: false, size_in_bytes: 10,
    expires_at: '2027-01-19T12:03:00Z', created_at: '2026-12-20T12:03:00Z', workflow_run: { id: 42 },
  };
  const receipt = {
    scope: 'cloudflare-worker-git-authority', ok: true, error: null, expectedHeadSha: sha,
    workerName: 'founder-control-room', apiHostname: 'api.foundercontrolroom.org',
    canonicalProductionAuthority: 'github-manual-deploy-workflow', inspectedAt: '2026-12-20T12:01:00.000Z',
    truthLanes: {
      observed: { source: 'cloudflare-provider-readback', observedAt: '2026-12-20T12:01:00.000Z' },
      safety: { satisfied: true }, drift: { currentPreferenceMatched: true },
    },
  };
  const f = {
    run, artifact, receipt, main: [sha, sha],
    runs: [wrap('workflow_runs', [run]), wrap('workflow_runs', [run])],
    jobs: wrap('jobs', []),
    artifacts: [wrap('artifacts', [artifact]), wrap('artifacts', [artifact])],
    options: {
      repository, sha, clock: () => now,
      api: (path) => {
        if (path === `/repos/${repository}/branches/main`) return { commit: { sha: f.main.shift() } };
        if (path === `/repos/${repository}/actions/workflows/cloudflare-build-diagnostic.yml/runs?branch=main&head_sha=${sha}&event=workflow_dispatch&per_page=100`) return f.runs.shift();
        if (/actions\/runs\/(42|44)\/attempts\/2\/jobs\?per_page=100$/.test(path)) return f.jobs;
        if (path === `/repos/${repository}/actions/runs/42/artifacts?per_page=100`) return f.artifacts.shift();
        assert.fail('Unexpected GitHub lookup');
      },
      readReceipt: (id, name) => {
        assert.equal(id, 42);
        assert.equal(name, 'cloudflare-worker-git-authority-42-2');
        return f.receipt;
      },
    },
  };
  return f;
}

test('passes only current manual audit, exact base, exact attempt, fresh artifact and Cloudflare readback', () => {
  assert.deepEqual(verifyGate0(scenario().options),
    { sha, runId: 42, attempt: 2, artifactName: 'cloudflare-worker-git-authority-42-2' });
});

for (const [reason, mutate] of [
  ['GATE_CONFIGURATION_INVALID', (f) => { f.options.sha = '0'.repeat(40); }],
  ['MAIN_IDENTITY_UNAVAILABLE', (f) => { f.main[0] = 'unavailable'; }],
  ['MAIN_ADVANCED', (f) => { f.main[1] = 'b'.repeat(40); }],
  ['AUDIT_MISSING', (f) => { f.runs[0] = wrap('workflow_runs', []); }],
  ['AUDIT_IDENTITY_MISMATCH', (f) => { f.run.head_sha = 'b'.repeat(40); }],
  ['AUDIT_IDENTITY_MISMATCH', (f) => { f.run.head_repository.full_name = 'jussray/another-repo'; }],
  ['AUDIT_IDENTITY_MISMATCH', (f) => { f.run.event = 'push'; }],
  ['AUDIT_PENDING', (f) => { f.runs[0] = wrap('workflow_runs', [f.run, { ...f.run, id: 44, status: 'queued' }]); }],
  ['AUDIT_NOT_SUCCESSFUL', (f) => { f.runs[0] = wrap('workflow_runs', [f.run, { ...f.run, id: 44, conclusion: 'failure' }]); }],
  ['GITHUB_INVENTORY_INCOMPLETE', (f) => { f.runs[0].total_count = 101; }],
  ['ATTEMPT_ARTIFACT_MISSING', (f) => { f.artifact.name = 'cloudflare-worker-git-authority-42-1'; }],
  ['ATTEMPT_ARTIFACT_AMBIGUOUS', (f) => { f.artifacts[0] = wrap('artifacts', [f.artifact, { ...f.artifact, id: 45 }]); }],
  ['ATTEMPT_ARTIFACT_INVALID', (f) => { f.artifact.workflow_run.id = 77; }],
  ['RECEIPT_EXPIRED', (f) => { f.artifact.expires_at = '2026-12-20T12:10:00Z'; }],
  ['RECEIPT_EXPIRED', (f) => { f.artifacts[1] = wrap('artifacts', [{ ...f.artifact, expired: true }]); }],
  ['RECEIPT_IDENTITY_MISMATCH', (f) => { f.receipt.expectedHeadSha = 'b'.repeat(40); }],
  ['RECEIPT_IDENTITY_MISMATCH', (f) => { f.receipt = [f.receipt]; }],
  ['RECEIPT_TIMESTAMP_INVALID', (f) => { f.receipt.inspectedAt = '2026-12-20T11:59:00Z'; }],
  ['PROVIDER_CONFIGURATION_MISSING', (f) => { f.receipt.ok = false; f.receipt.providerCredentials = { apiTokenPresent: false }; }],
  ['PROVIDER_AUTHORITY_UNVERIFIED', (f) => { f.receipt.ok = false; f.receipt.error = 'provider rejected request'; }],
  ['PROVIDER_AUTHORITY_UNVERIFIED', (f) => { delete f.receipt.error; }],
  ['PROVIDER_AUTHORITY_UNVERIFIED', (f) => { f.receipt.truthLanes.observed.source = 'self-reported'; }],
  ['PROVIDER_AUTHORITY_UNVERIFIED', (f) => { f.receipt.truthLanes.safety.satisfied = false; }],
  ['AUDIT_CHANGED', (f) => { f.runs[1] = wrap('workflow_runs', [{ ...f.run, run_attempt: 3 }]); }],
  ['ATTEMPT_ARTIFACT_CHANGED', (f) => { f.artifacts[1] = wrap('artifacts', [{ ...f.artifact, id: 99 }]); }],
]) {
  test(`fails closed: ${reason} (case ${mutate.toString()})`, () => {
    const fixture = scenario();
    mutate(fixture);
    assert.throws(() => verifyGate0(fixture.options), { message: reason });
  });
}

for (const [name, expected] of [
  ['Verify core read-only Cloudflare Builds token is available', 'PROVIDER_CONFIGURATION_MISSING'],
  ['Audit provider truth against current Worker Git authority policy', 'PROVIDER_AUTHORITY_UNVERIFIED'],
]) {
  test(`reads only exact GitHub attempt jobs to classify ${expected}`, () => {
    const f = scenario();
    f.run.conclusion = 'failure';
    const job = { name: 'Read-only Worker Git authority receipt', run_id: 42, run_attempt: 2, head_sha: sha,
      steps: [{ name, conclusion: 'failure' }] };
    f.jobs = wrap('jobs', [job]);
    assert.throws(() => verifyGate0(f.options), { message: expected });
    const mismatched = scenario();
    mismatched.run.conclusion = 'failure';
    mismatched.jobs = wrap('jobs', [{ ...job, run_attempt: 1 }]);
    assert.throws(() => verifyGate0(mismatched.options), { message: 'AUDIT_NOT_SUCCESSFUL' });
  });
}

test('application jobs remain independent and required aggregation still fails closed', () => {
  const read = (p) => readFileSync(new URL(`../.github/workflows/${p}`, import.meta.url), 'utf8');
  const ci = read('ci.yml');
  const checks = ci.split('  gate0-diagnostic:')[0];
  assert.doesNotMatch(checks, /needs:.*gate0/);
  assert.match(ci, /needs\.gate0-diagnostic\.result/);
  assert.match(ci, /test "\$GATE0_RESULT" = "success"/);
  assert.match(ci, /NOT_APPLICABLE: exact-base Gate 0 applies/);
  const producer = read('cloudflare-build-diagnostic.yml');
  assert.match(producer, /on:\n  workflow_dispatch:/);
  assert.match(producer, /environment: production/);
  assert.doesNotMatch(producer, /^  (push|schedule|pull_request|pull_request_target):/m);
});


test('CLI failures log fixed labels and do not print supplied inputs', () => {
  const script = fileURLToPath(new URL('../scripts/verify-gate0-provider-authority.mjs', import.meta.url));
  const bad = 'private-user-supplied-value';
  const r = spawnSync(process.execPath, [script], {
    env: { ...process.env, REPOSITORY: repository, BASE_SHA: bad }, encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.equal(r.stderr.trim(), 'GATE0_CONFIGURATION_INVALID');
  assert.equal(r.stdout, '');
});

// The trusted-main scheduler does not replace or weaken verifyGate0.
import { ensureGate0 } from '../scripts/ensure-gate0-diagnostic.mjs';
const recoveryContext = { repository, ref: 'refs/heads/main', event: 'workflow_dispatch', sha };
function recovery(states, main = sha) {
  const dispatches = [];
  return { dispatches, verify: () => states.shift(), readMain: () => main,
    dispatch: (value) => dispatches.push(value), sleep: async () => {} };
}
test('recovery: valid exact-base receipt does not dispatch', async () => {
  const d = recovery(['GATE0_PROVIDER_AUTHORITY_VERIFIED']);
  assert.deepEqual(await ensureGate0(recoveryContext, d), { verified: true, dispatched: false });
  assert.deepEqual(d.dispatches, []);
});
test('recovery: explicitly missing audit dispatches exact sha once then re-verifies', async () => {
  const d = recovery(['GATE0_AUDIT_MISSING','GATE0_AUDIT_MISSING','GATE0_AUDIT_PENDING','GATE0_PROVIDER_AUTHORITY_VERIFIED']);
  assert.deepEqual(await ensureGate0(recoveryContext, d), { verified:true, dispatched:true });
  assert.deepEqual(d.dispatches, [sha]);
});
test('recovery: pending audit or a competing dispatch does not duplicate', async () => {
  for (const sequence of [['GATE0_AUDIT_PENDING','GATE0_PROVIDER_AUTHORITY_VERIFIED'],
    ['GATE0_AUDIT_MISSING','GATE0_AUDIT_PENDING','GATE0_PROVIDER_AUTHORITY_VERIFIED']]) {
    const d = recovery(sequence);
    await ensureGate0(recoveryContext,d);
    assert.deepEqual(d.dispatches,[]);
  }
});
test('recovery: provider configuration, identity, expired and unknown errors do not dispatch', async () => {
  for (const reason of ['GATE0_PROVIDER_CONFIGURATION_MISSING','GATE0_PROVIDER_AUTHORITY_UNVERIFIED',
    'GATE0_AUDIT_IDENTITY_MISMATCH','GATE0_RECEIPT_EXPIRED','GATE0_GITHUB_PROVIDER_UNAVAILABLE','unknown']) {
    const d = recovery([reason]);
    await assert.rejects(ensureGate0(recoveryContext,d), {message:'GATE0_RECOVERY_VERIFIER_BLOCKED'});
    assert.deepEqual(d.dispatches,[]);
  }
});
test('recovery: main drift or untrusted trigger cannot dispatch', async () => {
  for (const patch of [{event:'pull_request'},{event:'pull_request_target'},{event:'workflow_run'},{event:'repository_dispatch'},{ref:'refs/heads/other'},{repository:'other/repo'}]) {
    const d = recovery(['GATE0_AUDIT_MISSING']);
    await assert.rejects(ensureGate0({...recoveryContext,...patch},d),{message:'GATE0_RECOVERY_CONTEXT_DENIED'});
    assert.deepEqual(d.dispatches,[]);
  }
  const d = recovery(['GATE0_AUDIT_MISSING'],'b'.repeat(40));
  await assert.rejects(ensureGate0(recoveryContext,d),{message:'GATE0_RECOVERY_MAIN_ADVANCED'});
  assert.deepEqual(d.dispatches,[]);
});
test('recovery: bounded wait never upgrades missing or failed audit to green', async () => {
  const d = recovery(['GATE0_AUDIT_MISSING','GATE0_AUDIT_MISSING','GATE0_AUDIT_PENDING']);
  await assert.rejects(ensureGate0(recoveryContext,d,{polls:1,intervalMs:0}),{message:'GATE0_RECOVERY_AUDIT_TIMEOUT'});
  assert.deepEqual(d.dispatches,[sha]);
  const f = recovery(['GATE0_AUDIT_MISSING','GATE0_AUDIT_MISSING','GATE0_AUDIT_NOT_SUCCESSFUL']);
  await assert.rejects(ensureGate0(recoveryContext,f),{message:'GATE0_RECOVERY_VERIFIER_BLOCKED'});
  assert.deepEqual(f.dispatches,[sha]);
});
test('recovery workflow grants actions write only on trusted main; never a PR trigger', () => {
  const wf = readFileSync(new URL('../.github/workflows/gate0-recover.yml',import.meta.url),'utf8');
  assert.doesNotMatch(wf, /^  pull_request(?:_target)?:/m);
  assert.match(wf, /^on:\n  push:\n    branches: \[main\]\n  schedule:/m);
  assert.match(wf, /^    - cron: '7,22,37,52 \* \* \* \*'$/m);
  assert.match(wf, /^  workflow_dispatch:\s*$/m);
  assert.match(wf, /^permissions:\n  contents: read$/m);
  assert.match(wf, /github\.ref == 'refs\/heads\/main'/);
  assert.match(wf, /cancel-in-progress: false/);
  assert.match(wf, /      actions: write/);
  assert.match(wf, /persist-credentials: false/);
});

test('recovery: automatic main push and schedule retain verifier-first bounds', async () => {
 for (const event of ['push','schedule']) {
  const context = {...recoveryContext,event};
  const d = recovery(['GATE0_AUDIT_MISSING','GATE0_AUDIT_MISSING','GATE0_PROVIDER_AUTHORITY_VERIFIED']);
  assert.deepEqual(await ensureGate0(context,d),{verified:true,dispatched:true}); assert.deepEqual(d.dispatches,[sha]);
  const pending = recovery(['GATE0_AUDIT_PENDING','GATE0_PROVIDER_AUTHORITY_VERIFIED']);
  assert.deepEqual(await ensureGate0(context,pending),{verified:true,dispatched:false}); assert.deepEqual(pending.dispatches,[]);
  const drift = recovery(['GATE0_AUDIT_MISSING'],'b'.repeat(40));
  await assert.rejects(ensureGate0(context,drift),{message:'GATE0_RECOVERY_MAIN_ADVANCED'}); assert.deepEqual(drift.dispatches,[]);
  const blocked = recovery(['GATE0_PROVIDER_CONFIGURATION_MISSING']);
  await assert.rejects(ensureGate0(context,blocked),{message:'GATE0_RECOVERY_VERIFIER_BLOCKED'}); assert.deepEqual(blocked.dispatches,[]);
 }
});
