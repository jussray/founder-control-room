import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyGate0VerifierResult } from './classify-gate0-recovery.mjs';

const NL = String.fromCharCode(10);

test('only exact successful verifier output is verified', () => {
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_PROVIDER_AUTHORITY_VERIFIED' + NL), 'verified');
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_PROVIDER_AUTHORITY_VERIFIED' + NL + 'extra'), 'blocked');
});

test('only exact missing-audit output after a failed verifier permits recovery', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_MISSING' + NL), 'audit_missing');
});

test('configuration and tamper markers always block recovery', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_CONFIGURATION_INVALID' + NL), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_TAMPERED' + NL), 'blocked');
});

test('mixed markers cannot be misclassified as a missing audit', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_MISSING' + NL + 'GATE0_CONFIGURATION_INVALID' + NL), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'warning' + NL + 'GATE0_AUDIT_MISSING' + NL), 'blocked');
});

test('unexpected exit/output combinations fail closed', () => {
  assert.equal(classifyGate0VerifierResult(0, 'GATE0_AUDIT_MISSING'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_PROVIDER_AUTHORITY_VERIFIED'), 'blocked');
  assert.equal(classifyGate0VerifierResult(1, ''), 'blocked');
  assert.equal(classifyGate0VerifierResult(NaN, 'GATE0_AUDIT_MISSING'), 'blocked');
});

test('pending is distinct; arbitrary exit code cannot authorize dispatch', () => {
  assert.equal(classifyGate0VerifierResult(1, 'GATE0_AUDIT_PENDING' + NL), 'audit_pending');
  assert.equal(classifyGate0VerifierResult(2, 'GATE0_AUDIT_MISSING'), 'blocked');
});
