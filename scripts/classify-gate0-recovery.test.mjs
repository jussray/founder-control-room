import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGate0VerifierResult } from './classify-gate0-recovery.mjs';

test('only exact successful verifier output is verified', () => {
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_PROVIDER_AUTHORITY_VERIFIED\\n'), 'verified');
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_PROVIDER_AUTHORITY_VERIFIED\\nextra'), 'blocked');
});

test('only exact missing-audit output after a failed verifier permits recovery', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_MISSING\\n'), 'audit_missing');
});

test('configuration and tamper markers always block recovery', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_CONFIGURATION_INVALID\\n'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_TAMPERED\\n'), 'blocked');
});

test('mixed markers cannot be misclassified as a missing audit', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_MISSING\\nGATE0_CONFIGURATION_INVALID\\n'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'warning\\nGATE0_AUDIT_MISSING\\n'), 'blocked');
});

test('unexpected exit/output combinations fail closed', () => {
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_AUDIT_MISSING'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_PROVIDER_AUTHORITY_VERIFIED'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, ''), 'blocked');
  assert.equal(classifyGate0VerifierResult(NaN, 'GATE0_AUDIT_MISSING'), 'blocked');
});
