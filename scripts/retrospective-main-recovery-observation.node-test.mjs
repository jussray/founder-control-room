import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  OBSERVED_IDENTITY_PINS, EXPECTED_ARTIFACT,
  validateObservationPayload, observeRetrospectiveRecoveryArtifact,
} from './retrospective-main-recovery-observation.mjs';

const targetSha = '2a829d4cf302ae71e363ce0ac80bc2435ec3a832';
const terminalRatifiedTip = '772e674f41371bc803fc17c42a2cbe6e25128fb3';
const boundary = { targetSha, terminalRatifiedTip };
const flags = { historicalProvenanceRelabeled: false, mergeAuthorityGranted: false, deployAuthorityGranted: false };
const blocker = record => ({
  successorSha: record.incidentTip,
  reason: 'unreviewed_first_parent_successor',
  trustedRunReason: 'missing_trusted_direct_main_provenance_receipt',
});
function syntheticPayload() {
  return {
    'historical-recovery-batch-0.json': {
      kind: 'fcr/historical-recovery-batch@v1', ...boundary, ...flags, totalBlockers: 9,
      records: OBSERVED_IDENTITY_PINS.map(record => ({
        sha: record.incidentTip, provenanceReason: 'unreviewed_first_parent_successor',
        trustedRunReason: 'missing_trusted_direct_main_provenance_receipt',
        classification: 'historical_ci_missing',
        ciRuns: [], provenanceRuns: [],
        identity: { sha: record.incidentTip, tree: record.incidentTree,
          parents: [record.anchorCommit], paths: [...record.affectedFiles] },
      })),
    },
    'historical-recovery-sweep.json': {
      kind: 'fcr/historical-recovery-sweep@v1', ...boundary, ...flags, totalBlockers: 9,
      observed: 9, complete: true, nextOffset: null, classifications: { historical_ci_missing: 9 },
    },
    'main-release-provenance.json': {
      ...boundary, ok: false, blockerCount: 9, blockers: OBSERVED_IDENTITY_PINS.map(blocker),
    },
  };
}
function noAuthority(value) {
  assert.equal(value.historicalProvenanceRelabeled, false);
  assert.equal(value.mergeAuthorityGranted, false);
  assert.equal(value.deployAuthorityGranted, false);
  assert.equal(value.productionMutationAuthorized, false);
  assert.equal(value.historicalCiReceiptAvailable, false);
}
test('without actual bytes, observation explicitly remains unavailable', () => {
  for (const input of [null, undefined, new Uint8Array()]) {
    const result = observeRetrospectiveRecoveryArtifact(input);
    assert.equal(result.state, 'artifact_unavailable');
    assert.equal(result.artifactDigestVerified, false);
    assert.equal(result.providerFreshnessVerified, false);
    assert.equal(result.productionReleaseGate, 'unresolved');
    noAuthority(result);
  }
});
test('synthetic or changed bytes never acquire the native artifact digest or verified status', () => {
  assert.equal(EXPECTED_ARTIFACT.sha256, '98521b9839a41540f235a8033585945bb5c5ab67d5cff6d944253e523d69e504');
  const changed = observeRetrospectiveRecoveryArtifact(Buffer.from(JSON.stringify(syntheticPayload())));
  assert.equal(changed.state, 'artifact_digest_mismatch');
  assert.equal(changed.artifactDigestVerified, false);
  assert.notEqual(changed.observedArtifactSha256, EXPECTED_ARTIFACT.sha256);
  assert.equal(changed.productionReleaseGate, 'unresolved');
  noAuthority(changed);
  assert.equal(observeRetrospectiveRecoveryArtifact(new Uint8Array(128 * 1024 + 1)).state, 'artifact_unavailable');
});
test('synthetic structural fixture exercises nine identities without manufacturing a digest receipt', () => {
  const observations = validateObservationPayload(syntheticPayload());
  assert.equal(observations.length, 9);
  assert.deepEqual(observations.map(x => x.sha), ["b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3","53aa846b9b2700b915329434a6d849c0b545b5f3","b8878b465c14c60c150ed2d1ab3cb039b1056925","8adf49e8f47ff258a527e9b7ca2aa172ad70c789","c94395b8428f8a384c60054c26039e3162c753ea","35f61ac6d5c82a1f9cd1b9995f7ba5333eb02600","f45b28e39b5f1157cc448baa8a3107f81113b761","2b2f0331ab8c34cde3366af32890529a8789b2be","24b966b0a1c8abd3b5192fbc1ae8a1206bc08f3c"]);
  for (const item of observations) {
    assert.equal(item.historicalCiClassification, 'historical_ci_missing');
    assert.equal(item.parentTreeVerifiedByArtifact, false);
    assert.equal(Object.hasOwn(item, 'artifactDigestVerified'), false);
    noAuthority(item);
  }
});
test('rejects tampered tree, parent, path, historical CI, extra commit, and stale target', () => {
  const patches = [
    p => { p['historical-recovery-batch-0.json'].records[0].identity.tree = 'a'.repeat(40); },
    p => { p['historical-recovery-batch-0.json'].records[0].identity.parents.push('a'.repeat(40)); },
    p => { p['historical-recovery-batch-0.json'].records[0].identity.paths.push('extra.txt'); },
    p => { p['historical-recovery-batch-0.json'].records[0].ciRuns.push({ conclusion: 'success' }); },
    p => { p['historical-recovery-batch-0.json'].records[0].classification = 'historical_ci_passed_provenance_unproven'; },
    p => { p['historical-recovery-batch-0.json'].records.push(p['historical-recovery-batch-0.json'].records[0]); },
    p => { p['main-release-provenance.json'].blockers[0].successorSha = 'a'.repeat(40); },
    p => { p['historical-recovery-sweep.json'].targetSha = 'a'.repeat(40); },
    p => { p['historical-recovery-sweep.json'].deployAuthorityGranted = true; },
    p => { p['main-release-provenance.json'].ok = true; },
    p => { p['unapproved.json'] = {}; },
  ];
  for (const mutate of patches) {
    const fixture = syntheticPayload();
    mutate(fixture);
    assert.throws(() => validateObservationPayload(fixture), /mismatch/);
  }
});
test('existing production gate and historical extension do not import retrospective observations', () => {
  for (const file of ['verify-main-release-provenance.mjs', 'verify-production-migration-ledger.mjs',
    'verify-main-release-ratification-extension.mjs']) {
    const source = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(source, /retrospective-main-recovery-observation|artifact_identity_observed/);
  }
  const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  assert.doesNotMatch(deploy, /retrospective-main-recovery-observation/);
  assert.ok(deploy.indexOf('node scripts/verify-production-migration-ledger.mjs') < deploy.indexOf('- name: Push migrations'));
});


test('CLI requires explicit private new output; no structured stdout; blocked observations remain nonauthorizing', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, statSync, symlinkSync, chmodSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { spawnSync } = await import('node:child_process');
  const dir=mkdtempSync(join(tmpdir(),'fcr-historical-observation-'));
  const args=['scripts/retrospective-main-recovery-observation.mjs','--stdin'];
  const out=join(dir,'blocked.json');
  const existing=join(dir,'existing.json');writeFileSync(existing,'keep',{mode:0o600});
  const alias=join(dir,'alias.json');symlinkSync(existing,alias);
  const unsafe=join(dir,'unsafe');mkdirSync(unsafe,{mode:0o755});chmodSync(unsafe,0o755);
  const none=spawnSync(process.execPath,args,{input:'',encoding:'utf8'});
  assert.equal(none.status,2);assert.equal(none.stdout,'');
  for(const path of [existing,alias,join(unsafe,'blocked.json')]) {
    const blocked=spawnSync(process.execPath,[...args,'--output',path],{input:'',encoding:'utf8'});
    assert.equal(blocked.status,2);assert.equal(blocked.stdout,'');
  }
  assert.equal(readFileSync(existing,'utf8'),'keep');
  const blocked=spawnSync(process.execPath,[...args,'--output',out],{input:'tampered bytes',encoding:'utf8'});
  assert.equal(blocked.status,2);
  assert.equal(blocked.stdout.trim(),'RETROSPECTIVE_OBSERVATION_RECEIPT_WRITTEN');
  assert.equal(blocked.stderr,'');
  const receipt=JSON.parse(readFileSync(out,'utf8'));
  assert.notEqual(receipt.state,'artifact_identity_observed');assert.equal(receipt.artifactDigestVerified,false);
  noAuthority(receipt);assert.equal(statSync(out).mode & 0o777,0o600);
  const oversized=join(dir,'oversized.json');
  const limited=spawnSync(process.execPath,[...args,'--output',oversized],{input:Buffer.alloc(128*1024+1),encoding:'utf8'});
  assert.equal(limited.status,2);
  assert.equal(JSON.parse(readFileSync(oversized,'utf8')).reason,'archive_size_limit');
});
