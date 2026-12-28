#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { reserveExclusivePrivateJson } from './private-cli-receipt.mjs';

// Diagnostic only. This module is not imported by the release or migration gates.
// These are exact immutable identity pins observed through GitHub; they do not
// authorize exceptions, rewrite main, imitate missing CI, or permit deployment.
const targetSha = '2a829d4cf302ae71e363ce0ac80bc2435ec3a832';
const terminalBaseline = '772e674f41371bc803fc17c42a2cbe6e25128fb3';
export const EXPECTED_ARTIFACT = Object.freeze({
  runId: 52042484579,
  artifactId: 17948682341,
  sha256: '98521b9839a41540f235a8033585945bb5c5ab67d5cff6d944253e523d69e504',
});
const MAX_ARCHIVE_BYTES = 128 * 1024;
const MAX_EXPANDED_BYTES = 1024 * 1024;
const records = [
  {
    "id": "retrospective-fcr-b1c6cafe",
    "anchorCommit": "1e1ca29755632010bcf9762df6c22b495b610194",
    "anchorTree": "4ec677a627cd6886ddc0e96c31bc754046277cea",
    "incidentTip": "b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3",
    "incidentTree": "f627769fd80eb0e941e3835d4482999f68aa8ac2",
    "affectedFiles": [
      "src/founder-os-lab/projectAdapters.ts"
    ]
  },
  {
    "id": "retrospective-fcr-53aa846b",
    "anchorCommit": "b1c6cafe8eb25f19e9c6e75f2f13eec3b389ecc3",
    "anchorTree": "f627769fd80eb0e941e3835d4482999f68aa8ac2",
    "incidentTip": "53aa846b9b2700b915329434a6d849c0b545b5f3",
    "incidentTree": "caf9c9ee799d08abe93b2a24106489ab96cbeaf9",
    "affectedFiles": [
      "src/founder-os-lab/__tests__/projectAdapters.test.ts"
    ]
  },
  {
    "id": "retrospective-fcr-b8878b46",
    "anchorCommit": "53aa846b9b2700b915329434a6d849c0b545b5f3",
    "anchorTree": "caf9c9ee799d08abe93b2a24106489ab96cbeaf9",
    "incidentTip": "b8878b465c14c60c150ed2d1ab3cb039b1056925",
    "incidentTree": "83658d8c9bcd879ae8e6135b57791b6b3947e3eb",
    "affectedFiles": [
      "docs/TRUTH_DECAY_AUDIT.md"
    ]
  },
  {
    "id": "retrospective-fcr-8adf49e8",
    "anchorCommit": "b8878b465c14c60c150ed2d1ab3cb039b1056925",
    "anchorTree": "83658d8c9bcd879ae8e6135b57791b6b3947e3eb",
    "incidentTip": "8adf49e8f47ff258a527e9b7ca2aa172ad70c789",
    "incidentTree": "f39326fdb800db537aad7360b1133761f7d8c0b9",
    "affectedFiles": [
      "docs/DOCUMENTATION_TRUTH_RECEIPT.json"
    ]
  },
  {
    "id": "retrospective-fcr-c94395b8",
    "anchorCommit": "6d67e3a25b8c06f3a215ab5609b7cf0734988b2e",
    "anchorTree": "a541d20c94dd412a2a7723c077c3643573b16746",
    "incidentTip": "c94395b8428f8a384c60054c26039e3162c753ea",
    "incidentTree": "1ceb32ef5359e4eb89781965dc95b9b4dd0fe155",
    "affectedFiles": [
      "e2e/live-council-round-proof.mjs",
      "src/http/routes/__tests__/operatorRelay.route.test.ts",
      "src/http/routes/operatorRelay.ts",
      "src/lib/__tests__/councilDeadline.test.ts",
      "src/lib/__tests__/councilRound.test.ts",
      "src/lib/__tests__/fastlaneCouncil.test.ts",
      "src/lib/__tests__/operatorRelayBridge.test.ts",
      "src/lib/__tests__/operatorRelayDispatch.test.ts",
      "src/lib/__tests__/operatorRelayUsage.test.ts",
      "src/lib/operatorRelayDispatch.ts",
      "src/switchboard/catalog.ts"
    ]
  },
  {
    "id": "retrospective-fcr-35f61ac6",
    "anchorCommit": "c94395b8428f8a384c60054c26039e3162c753ea",
    "anchorTree": "1ceb32ef5359e4eb89781965dc95b9b4dd0fe155",
    "incidentTip": "35f61ac6d5c82a1f9cd1b9995f7ba5333eb02600",
    "incidentTree": "82a47d3fca62ea916f962edb4a4d8deac6767625",
    "affectedFiles": [
      "src/lib/__tests__/fastlaneCouncil.test.ts"
    ]
  },
  {
    "id": "retrospective-fcr-f45b28e3",
    "anchorCommit": "35f61ac6d5c82a1f9cd1b9995f7ba5333eb02600",
    "anchorTree": "82a47d3fca62ea916f962edb4a4d8deac6767625",
    "incidentTip": "f45b28e39b5f1157cc448baa8a3107f81113b761",
    "incidentTree": "942aa064a1368abfc6043e2d8358ce93687b519a",
    "affectedFiles": [
      "src/lib/__tests__/fastlaneCouncil.test.ts"
    ]
  },
  {
    "id": "retrospective-fcr-2b2f0331",
    "anchorCommit": "f45b28e39b5f1157cc448baa8a3107f81113b761",
    "anchorTree": "942aa064a1368abfc6043e2d8358ce93687b519a",
    "incidentTip": "2b2f0331ab8c34cde3366af32890529a8789b2be",
    "incidentTree": "7ff98670b2bc7e89e81f302ce510bad5bc6339e5",
    "affectedFiles": [
      "src/lib/operatorRelayDispatch.ts"
    ]
  },
  {
    "id": "retrospective-fcr-24b966b0",
    "anchorCommit": "2b2f0331ab8c34cde3366af32890529a8789b2be",
    "anchorTree": "7ff98670b2bc7e89e81f302ce510bad5bc6339e5",
    "incidentTip": "24b966b0a1c8abd3b5192fbc1ae8a1206bc08f3c",
    "incidentTree": "66b5994dbd0bdc28334e76321a2566b6592f4fae",
    "affectedFiles": [
      "e2e/live-council-round-proof.mjs"
    ]
  }
];
export const OBSERVED_IDENTITY_PINS = Object.freeze(records.map(record =>
  Object.freeze({ ...record, affectedFiles: Object.freeze([...record.affectedFiles]) })));
const archiveMembers = Object.freeze([
  'historical-recovery-batch-0.json',
  'historical-recovery-sweep.json',
  'main-release-provenance.json',
]);
const noAuthority = Object.freeze({
  historicalProvenanceRelabeled: false,
  mergeAuthorityGranted: false,
  deployAuthorityGranted: false,
  productionMutationAuthorized: false,
});
function sameList(actual, expected, sorted = false) {
  if (!Array.isArray(actual) || actual.length !== expected.length) return false;
  const values = sorted ? [...actual].sort() : actual;
  return values.every((value, index) => value === expected[index]);
}
function check(condition, label) {
  if (!condition) throw new Error(label);
}
function falseFlags(value) {
  return value?.historicalProvenanceRelabeled === false &&
    value.mergeAuthorityGranted === false && value.deployAuthorityGranted === false;
}
function sameBoundary(value) {
  return value?.targetSha === targetSha && value.terminalRatifiedTip === terminalBaseline;
}
function matchesBlocker(value, sha, field = 'successorSha') {
  return value?.[field] === sha &&
    (value.reason ?? value.provenanceReason) === 'unreviewed_first_parent_successor' &&
    value.trustedRunReason === 'missing_trusted_direct_main_provenance_receipt';
}
// Structural check only. It deliberately never reports artifact digest verified.
export function validateObservationPayload(payload) {
  check(payload && sameList(Object.keys(payload).sort(), [...archiveMembers].sort()), 'archive_members_mismatch');
  const batch = payload[archiveMembers[0]];
  const sweep = payload[archiveMembers[1]];
  const provenance = payload[archiveMembers[2]];
  check(batch?.kind === 'fcr/historical-recovery-batch@v1' && sameBoundary(batch) &&
    falseFlags(batch) && batch.totalBlockers === 9 &&
    Array.isArray(batch.records) && batch.records.length === 9, 'batch_boundary_mismatch');
  check(sweep?.kind === 'fcr/historical-recovery-sweep@v1' && sameBoundary(sweep) &&
    falseFlags(sweep) && sweep.totalBlockers === 9 && sweep.observed === 9 &&
    sweep.complete === true && sweep.nextOffset === null &&
    sameList(Object.keys(sweep.classifications ?? {}), ['historical_ci_missing']) &&
    sweep.classifications.historical_ci_missing === 9, 'sweep_boundary_mismatch');
  check(sameBoundary(provenance) && provenance.ok === false &&
    provenance.blockerCount === 9 && Array.isArray(provenance.blockers) &&
    provenance.blockers.length === 9, 'provenance_boundary_mismatch');
  const observations = OBSERVED_IDENTITY_PINS.map((record, index) => {
    const value = batch.records[index];
    const identity = value?.identity;
    check(matchesBlocker(value, record.incidentTip, 'sha') &&
      value.classification === 'historical_ci_missing' &&
      Array.isArray(value.ciRuns) && value.ciRuns.length === 0 &&
      Array.isArray(value.provenanceRuns) && value.provenanceRuns.length === 0 &&
      matchesBlocker(provenance.blockers[index], record.incidentTip) &&
      identity?.sha === record.incidentTip && identity.tree === record.incidentTree &&
      sameList(identity.parents, [record.anchorCommit]) &&
      sameList(identity.paths, record.affectedFiles, true), 'historical_identity_mismatch:' + record.incidentTip);
    return {
      sha: record.incidentTip,
      tree: record.incidentTree,
      directParent: record.anchorCommit,
      affectedPaths: [...record.affectedFiles],
      // The parent tree was a separate native GitHub readback, not an
      // artifact field. Do not represent it as proved by the archive.
      expectedParentTree: record.anchorTree,
      parentTreeVerifiedByArtifact: false,
      historicalCiReceiptAvailable: false,
      historicalCiClassification: 'historical_ci_missing',
      ...noAuthority,
    };
  });
  return observations;
}
// Read an archive from bytes only. No extraction to disk, file paths, provider
// requests, or commands supplied by archive content. Standard-library decoder.
const ZIP_DECODER = [
  'import io,json,sys,zipfile',
  'names=json.loads(sys.argv[1]); limit=int(sys.argv[2])',
  'with zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read())) as z:',
  ' infos=z.infolist()',
  ' assert len(infos)==len(names) and set(i.filename for i in infos)==set(names)',
  ' assert all(not i.is_dir() and 0<=i.file_size<=limit for i in infos)',
  ' assert sum(i.file_size for i in infos)<=limit',
  ' print(json.dumps({name:json.loads(z.read(name)) for name in names},separators=(",",":")))',
].join('\n');
function result(state, fields = {}) {
  return {
    kind: 'fcr/retrospective-identity-observation@v1',
    state,
    sourceRunId: EXPECTED_ARTIFACT.runId,
    sourceArtifactId: EXPECTED_ARTIFACT.artifactId,
    expectedArtifactSha256: EXPECTED_ARTIFACT.sha256,
    historicalTargetSha: targetSha,
    terminalBaseline,
    providerFreshnessVerified: false,
    historicalCiReceiptAvailable: false,
    productionReleaseGate: 'unresolved',
    ...noAuthority,
    ...fields,
  };
}
export function observeRetrospectiveRecoveryArtifact(bytes) {
  if (bytes == null || bytes.byteLength === 0) {
    return result('artifact_unavailable', { artifactDigestVerified: false, reason: 'native_archive_bytes_required' });
  }
  if (!(bytes instanceof Uint8Array) || bytes.byteLength > MAX_ARCHIVE_BYTES) {
    return result('artifact_unavailable', { artifactDigestVerified: false, reason: 'archive_type_or_size_unavailable' });
  }
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== EXPECTED_ARTIFACT.sha256) {
    return result('artifact_digest_mismatch', { artifactDigestVerified: false, observedArtifactSha256: actual });
  }
  const decoded = spawnSync('python3', ['-I', '-c', ZIP_DECODER, JSON.stringify(archiveMembers), String(MAX_EXPANDED_BYTES)], {
    input: bytes, encoding: 'utf8', maxBuffer: MAX_EXPANDED_BYTES, timeout: 5000,
  });
  if (decoded.error || decoded.status !== 0) {
    return result('artifact_decode_unavailable', { artifactDigestVerified: true, observedArtifactSha256: actual });
  }
  try {
    const observations = validateObservationPayload(JSON.parse(decoded.stdout));
    return result('artifact_identity_observed', {
      artifactDigestVerified: true,
      observedArtifactSha256: actual,
      historicalRecordCount: observations.length,
      observations,
      historicalCiClassification: 'historical_ci_missing',
    });
  } catch {
    return result('artifact_identity_mismatch', { artifactDigestVerified: true, observedArtifactSha256: actual });
  }
}

async function main() {
  if (process.argv.length !== 5 || process.argv[2] !== '--stdin' ||
      process.argv[3] !== '--output' || !process.argv[4]) {
    console.error('RETROSPECTIVE_OBSERVATION_OUTPUT_REQUIRED');
    process.exitCode = 2;
    return;
  }
  let output;
  try {
    output = reserveExclusivePrivateJson(process.argv[4], MAX_EXPANDED_BYTES);
    let length = 0;
    const chunks = [];
    let observation;
    for await (const chunk of process.stdin) {
      length += chunk.byteLength;
      if (length > MAX_ARCHIVE_BYTES) {
        observation = result('artifact_unavailable', { artifactDigestVerified: false, reason: 'archive_size_limit' });
        break;
      }
      chunks.push(chunk);
    }
    observation ??= observeRetrospectiveRecoveryArtifact(Buffer.concat(chunks));
    output.write(observation);
    output.close();
    console.log('RETROSPECTIVE_OBSERVATION_RECEIPT_WRITTEN');
    if (observation.state !== 'artifact_identity_observed') process.exitCode = 2;
  } catch {
    // An incomplete private result file is not a valid observation. Preserve
    // it, fail closed and require a different selected path for retry.
    console.error('RETROSPECTIVE_OBSERVATION_UNAVAILABLE');
    process.exitCode = 2;
  } finally {
    try { output?.close(); } catch {
      console.error('RETROSPECTIVE_OBSERVATION_UNAVAILABLE');
      process.exitCode = 2;
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
