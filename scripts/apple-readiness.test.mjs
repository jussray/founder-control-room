import { test } from 'node:test';
import assert from 'node:assert/strict';
import { products, assessAppleReadiness } from './apple-readiness.mjs';

test('ten standalone products have distinct domains and repositories', () => {
  assert.equal(Object.keys(products).length, 10);
  assert.equal(new Set(Object.values(products).map(p => p.domain)).size, 10);
  assert.equal(new Set(Object.values(products).map(p => p.repo)).size, 10);
  assert.equal(products.fcr.role, 'governance');
});
test('unknown or inherited product IDs are rejected', () => {
  assert.throws(() => assessAppleReadiness('toString'), /unknown_product/);
});
test('domain evidence cannot unlock a store or transfer to another product', () => {
  const dns = { product: 'fcr', domain: products.fcr.domain, reference: 'example' };
  assert.equal(assessAppleReadiness('fcr', { dns }).receipts.dns, 'receipt_supplied_unverified');
  assert.equal(assessAppleReadiness('chief', { dns }).receipts.dns, 'missing');
  assert.equal(assessAppleReadiness('fcr', { dns }).storeReady, false);
});
test('even supplied references for every gate do not confer authority or verified readiness', () => {
  const gates = assessAppleReadiness('sol').needsVerification;
  const evidence = Object.fromEntries(gates.map(gate => [gate, { product: 'sol', domain: products.sol.domain, reference: 'example' }]));
  const result = assessAppleReadiness('sol', evidence);
  assert.equal(result.canAuthorize, false);
  assert.equal(result.storeReady, false);
  assert.deepEqual(result.needsVerification, gates);
});
