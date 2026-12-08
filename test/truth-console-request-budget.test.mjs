import assert from 'node:assert/strict';
import test from 'node:test';
import { createBrowserRequestBudget } from '../e2e/request-budget.mjs';

function fixture() {
  let time = 1_800_000_000_000;
  const waits = [];
  const budget = createBrowserRequestBudget({ now: () => time, sleep: async ms => { waits.push(ms); time += ms; } });
  const headers = (remaining, reset = time + 30_000, limit = 120) => ({
    'ratelimit-limit': String(limit), 'ratelimit-remaining': String(remaining), 'ratelimit-reset': String(reset / 1000),
  });
  return { budget, waits, headers };
}

test('paces a new browser burst only when the global request budget is low', async () => {
  const { budget, waits, headers } = fixture();
  budget.observe(headers(80));
  await budget.beforeBurst();
  assert.deepEqual(waits, []);
  budget.observe(headers(10));
  await budget.beforeBurst();
  await budget.beforeBurst();
  assert.deepEqual(waits, [30_250]);
});

test('ignores route-local, malformed and relative reset headers', async () => {
  const { budget, waits, headers } = fixture();
  budget.observe(headers(1, undefined, 60));
  budget.observe({ 'ratelimit-limit': '120', 'ratelimit-remaining': '0', 'ratelimit-reset': '30' });
  budget.observe(headers(-1));
  await budget.beforeBurst();
  assert.deepEqual(waits, []);
});

test('out-of-order responses cannot replenish the same request window', async () => {
  const { budget, waits, headers } = fixture();
  budget.observe(headers(8));
  budget.observe(headers(90));
  await budget.beforeBurst();
  assert.deepEqual(waits, [30_250]);
});

test('full navigation waits for a fresh real window even when a small burst would fit', async () => {
  const { budget, waits, headers } = fixture();
  budget.observe(headers(40));
  await budget.beforeBurst();
  assert.deepEqual(waits, []);
  await budget.beforeFullNavigation();
  await budget.beforeFullNavigation();
  assert.deepEqual(waits, [30_250]);
});

test('full navigation fails closed when global budget evidence is missing', async () => {
  const { budget, waits, headers } = fixture();
  budget.observe(headers(30, undefined, 60));
  await assert.rejects(budget.beforeFullNavigation(), /No valid global request-budget headers/);
  assert.deepEqual(waits, []);
});
