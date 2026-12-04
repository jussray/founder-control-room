import test from 'node:test';
import assert from 'node:assert/strict';
import { partnerGate } from './partner-pilot.mjs';
const evidence = { agreement: true, tenantIsolation: true, billing: true, support: true, recovery: true };
test('holds missing evidence and never grants execution', () => { assert.deepEqual(partnerGate({ ...evidence, billing: false }), { state: 'hold', missing: ['billing'], canAuthorize: false }); });
test('ready evidence is review-only', () => { assert.deepEqual(partnerGate(evidence), { state: 'review', missing: [], canAuthorize: false }); });
