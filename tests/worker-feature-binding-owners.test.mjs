import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  FEATURE_BINDING_OWNERS,
  auditWorkerFeatureBindingOwners,
} from '../scripts/worker-feature-binding-owners.mjs';

const wrangler = readFileSync(new URL('../wrangler.worker.toml', import.meta.url), 'utf8');

test('all 66 optional FCR bindings have exactly one integration owner; eight boot bindings remain separate', () => {
  const report = auditWorkerFeatureBindingOwners(wrangler);
  assert.equal(report.ok, true);
  assert.equal(report.optionalCount, 66);
  assert.equal(report.requiredCount, 8);
  assert.equal(report.ownerCount, 24);
  assert.deepEqual(report.duplicate, []);
  assert.deepEqual(report.unmapped, []);
  assert.deepEqual(report.unregistered, []);
});

test('JussPay, Whop, JBH and dedicated cross-project read bindings remain isolated', () => {
  assert.deepEqual(FEATURE_BINDING_OWNERS.jusspay, ['JUSSPAY_RECEIPT_INGEST_KEY']);
  assert.deepEqual(FEATURE_BINDING_OWNERS.commerce, [
    'FCR_SHOPIFY_WEBHOOK_SECRET',
    'FCR_WHOP_WEBHOOK_SECRET',
    'FCR_COMMERCE_HASH_SALT',
  ]);
  assert.deepEqual(FEATURE_BINDING_OWNERS.jbh, ['JBH_RECEIPT_INGEST_TOKEN']);
  assert.deepEqual(FEATURE_BINDING_OWNERS.signalloop_review, ['SIGNAL_LOOP_FCR_INGRESS_TOKEN']);
  assert.deepEqual(FEATURE_BINDING_OWNERS.protect_security_observation, ['FCR_PROTECT_EVENT_INGEST_SECRET']);
  assert.deepEqual(FEATURE_BINDING_OWNERS.project_bridges, [
    'TRUTHWEAVER_FCR_SERVICE_TOKEN',
    'FCR_TRUTH_COMPASS_READ_TOKEN',
    'FCR_SOLCONTINUITY_READ_TOKEN',
  ]);
});

test('missing, duplicated and invented ownership names fail closed', () => {
  const absent = { ...FEATURE_BINDING_OWNERS, jbh: [] };
  assert.equal(auditWorkerFeatureBindingOwners(wrangler, absent).ok, false);
  const duplicated = { ...FEATURE_BINDING_OWNERS, jbh: ['JBH_RECEIPT_INGEST_TOKEN', 'JUSSPAY_RECEIPT_INGEST_KEY'] };
  assert.deepEqual(auditWorkerFeatureBindingOwners(wrangler, duplicated).duplicate, ['JUSSPAY_RECEIPT_INGEST_KEY']);
  const invented = { ...FEATURE_BINDING_OWNERS, jbh: ['JBH_RECEIPT_INGEST_TOKEN', 'UNVERIFIED_NEW_SECRET'] };
  assert.deepEqual(auditWorkerFeatureBindingOwners(wrangler, invented).unregistered, ['UNVERIFIED_NEW_SECRET']);
});

test('Protect observation binding must have exactly its own optional owner', () => {
  const absent = { ...FEATURE_BINDING_OWNERS, protect_security_observation: [] };
  assert.deepEqual(auditWorkerFeatureBindingOwners(wrangler, absent).unmapped, ['FCR_PROTECT_EVENT_INGEST_SECRET']);
  const duplicated = { ...FEATURE_BINDING_OWNERS, project_bridges: [...FEATURE_BINDING_OWNERS.project_bridges, 'FCR_PROTECT_EVENT_INGEST_SECRET'] };
  assert.deepEqual(auditWorkerFeatureBindingOwners(wrangler, duplicated).duplicate, ['FCR_PROTECT_EVENT_INGEST_SECRET']);
});


test('paired MCP proof re-runs on ownership-map and ownership-test changes for both push and PR', () => {
  const workflow = readFileSync(new URL('../.github/workflows/mcp-paired-oauth-bootstrap-proof.yml', import.meta.url), 'utf8');
  for (const section of ['push', 'pull_request']) {
    const match = workflow.match(new RegExp('^  ' + section + ':\\s*\\n([\\s\\S]*?)(?=^  [a-z_]+:|^jobs:|$(?![\\s\\S]))', 'm'));
    assert.ok(match, 'workflow trigger is present: ' + section);
    for (const path of ['scripts/worker-feature-binding-owners.mjs', 'tests/worker-feature-binding-owners.test.mjs']) {
      assert.ok(match[1].split('\n').some(line => line.trim() === "- '" + path + "'"), section + ' misses ' + path);
    }
  }
});
