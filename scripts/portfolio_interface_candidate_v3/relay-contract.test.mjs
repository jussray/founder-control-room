import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { test, after } from 'node:test';

// Advisory comparison, never the founder-approved portfolio release tuple.
const BIP = '51836e805b55ee30aa3663a62c1758c874eee2e6';
const CHIEF = '381ff4f86900f4670e06fd299c3d09f4bab3e432';
const FCR = process.env.EXPECTED_COORDINATOR_HEAD_SHA;
const roots = { fcr: process.cwd(), bip: resolve('advisory-sources/bip'), chief: resolve('advisory-sources/chief') };
const subjects = { fcr: FCR, bip: BIP, chief: CHIEF };
const files = [
  ['bip', 'scripts/control-room-juss-proof.mjs', '2e5318c9434bd7058b50ba4adee2b981afd3dd6d'],
  ['bip', 'scripts/control-room-provenance.mjs', '71ed8e7d663b4b64512244096d05b797949c1b41'],
  ['fcr', 'src/proofFederation/contract.ts', '0f0ce75b6a2cdbe284616702db15a876458bc11c'],
  ['fcr', 'src/proofFederation/bipChiefBridge.ts', 'f5f7dc4236d5b0e84a4dde4d914d6aae0d611816'],
  ['chief', 'src/domain/bip-fcr-evidence.js', '087e484eaeb640dcb1233f7f834998c1bce5bd0e'],
  ['chief', 'src/domain/control-room-evidence.js', '6e3fc4abbc51f8838287e43abb04b5997a5fb677'],
  ['chief', 'src/domain/specialist-report.js', '4136c97051527ca4961be020ccc2eed7606dbd5d'],
  ['chief', 'src/domain/executive-brief.js', '9f00bc42345aab806d75e90877b4a7946a728f81'],
];
const git = (repo, ...args) => execFileSync('git', ['-C', roots[repo], ...args], { maxBuffer: 1024 * 1024 });
const workspace = mkdtempSync(join(tmpdir(), 'portfolio-relay-'));
after(() => rmSync(workspace, { recursive: true, force: true }));
let producer, bridge, consumer;

test('bind and load real modules from exact Git objects', async () => {
  for (const [key, sha] of Object.entries(subjects)) {
    assert.match(sha ?? '', /^[a-f0-9]{40}$/);
    assert.equal(git(key, 'rev-parse', 'HEAD').toString().trim(), sha);
  }
  for (const [key, path, expected] of files) {
    const data = git(key, 'show', `${subjects[key]}:${path}`);
    const actual = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
    assert.equal(actual, expected, `reviewed source changed: ${key}/${path}`);
    const output = join(workspace, key, path.replace(/\.ts$/, '.js'));
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, path.endsWith('.ts') ? stripTypeScriptTypes(data.toString('utf8'), { mode: 'transform' }) : data);
  }
  writeFileSync(join(workspace, 'package.json'), '{"type":"module"}\n');
  const load = path => import(pathToFileURL(join(workspace, path)).href);
  producer = await load('bip/scripts/control-room-juss-proof.mjs');
  bridge = await load('fcr/src/proofFederation/bipChiefBridge.js');
  consumer = await load('chief/src/domain/bip-fcr-evidence.js');
});

const timestamp = '2026-12-12T00:00:00.000Z';
const recorded = '2026-12-12T00:00:01.000Z';
function ledger(state, count, extra = {}) {
  return { repository: 'jussray/Sekret-Bip', commitSha: BIP, branch: 'main', generatedAt: timestamp,
    aggregate: { state, counts: { total: 1, passed: 0, failed: 0, queued: 0, running: 0, skipped: 0, unknown: 0, ...count } },
    source: { includesAllDiscoveredChecks: true }, runner: { observerState: 'stable' }, ...extra };
}
const proof = value => producer.createJussProofFromTestLedger(value, { expectedRepository: 'jussray/Sekret-Bip', expectedSha: BIP });
function roundTrip(value, expected) {
  const input = proof(value);
  const receipt = bridge.createBipChiefEvidenceReceipt(input, recorded);
  assert.equal(receipt.state, expected);
  assert.equal(receipt.sourceRevision, BIP);
  assert.ok(receipt.sourceRefs.includes(`juss-proof:${input.receiptId}`));
  assert.ok(receipt.sourceRefs.includes(`github:jussray/Sekret-Bip@${BIP}`));
  assert.equal(consumer.validateBipFounderControlRoomEvidence(receipt).valid, true);
  const result = consumer.ingestBipFounderControlRoomEvidence(receipt, new Date(recorded));
  assert.equal(result.accepted, true);
  assert.equal(result.ingestion.evidence[0].state, expected);
  for (const authority of [receipt.authority, result.ingestion.authority, result.authority]) {
    for (const [key, value] of Object.entries(authority)) if (key.startsWith('permits')) assert.equal(value, false);
  }
  return receipt;
}
test('actual producer, bridge and consumer preserve verified and blocked states', () => {
  roundTrip(ledger('passed', { passed: 1 }), 'verified');
  roundTrip(ledger('failed', { failed: 1 }), 'blocked');
  roundTrip(ledger('warning', { skipped: 1 }), 'unknown');
  roundTrip(ledger('pending', { running: 1 }), 'unknown');
  roundTrip(ledger('passed', { passed: 1 }, { source: { includesAllDiscoveredChecks: false } }), 'unknown');
});
test('actual modules reject wrong revision, private fields, wrong authority hop and write escalation', () => {
  assert.throws(() => proof(ledger('passed', { passed: 1 }, { commitSha: 'a'.repeat(40) })));
  const input = proof(ledger('passed', { passed: 1 }));
  assert.throws(() => bridge.createBipChiefEvidenceReceipt({ ...input, journal: 'synthetic forbidden field' }, recorded));
  assert.throws(() => bridge.createBipChiefEvidenceReceipt({ ...input, nextAuthority: 'other' }, recorded));
  const receipt = roundTrip(ledger('passed', { passed: 1 }), 'verified');
  assert.throws(() => consumer.ingestBipFounderControlRoomEvidence({ ...receipt, authority: { ...receipt.authority, permitsExecution: true } }));
});
