import { test } from 'vitest';
import assert from 'node:assert/strict';
import { shouldPublishDeploymentSignal } from '../runtimeSignalCadence.js';

test('publishes deployment proof only at :00, :15, :30 and :45 UTC', () => {
  const start = Date.parse('2026-12-20T14:00:00Z');
  const selected = Array.from({ length: 60 }, (_, minute) => minute)
    .filter(minute => shouldPublishDeploymentSignal(start + minute * 60_000));
  assert.deepEqual(selected, [0, 15, 30, 45]);
});

test('uses the provider timestamp and skips missing or invalid timing', () => {
  assert.equal(shouldPublishDeploymentSignal(Date.parse('2026-12-20T14:15:59.999Z')), true);
  assert.equal(shouldPublishDeploymentSignal(Date.parse('2026-12-20T14:16:00.000Z')), false);
  for (const value of [NaN, Infinity, -1, undefined as unknown as number]) {
    assert.equal(shouldPublishDeploymentSignal(value), false);
  }
});
