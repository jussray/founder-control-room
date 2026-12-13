import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isRecordedPrDebt,
  markBlockedObservation,
} from '../scripts/pr-continuity-rollover-observation.mjs';

const strictSource = readFileSync(new URL('../scripts/pr-continuity.mjs', import.meta.url), 'utf8');

test('recorded PR debt is distinguished from operational failure', () => {
  assert.equal(isRecordedPrDebt(new Error('ROLLOVER_BLOCKED: #1:BLOCKED_MERGE_CONFLICT')), true);
  assert.equal(isRecordedPrDebt(new Error('GITHUB_API_500: unavailable')), false);
  assert.equal(isRecordedPrDebt(new Error('ROLLOVER_DEBT_RECEIPT_INVALID')), false);
});

test('blocked rollover receipt stays blocked while observation becomes recorded', () => {
  const failureReceipts = [{ pullRequest: 1, code: 'MERGE_CONFLICT' }];
  const next = markBlockedObservation({
    schema: 'juss/pr-continuity@v1',
    mode: 'rollover',
    blockedCount: 1,
    blockedByState: { BLOCKED_MERGE_CONFLICT: 1 },
    failureReceiptCount: 1,
    failureReceipts,
    mergeApprovalRequired: true,
    mergeApproved: false,
    authorizesMerge: false,
    authorizesDeploy: false,
  });

  assert.equal(next.rolloverState, 'BLOCKED_PR_DEBT');
  assert.equal(next.observationStatus, 'RECORDED');
  assert.equal(next.blockingScope, 'open-pr-graph');
  assert.equal(next.prMergeContinuityClear, false);
  assert.equal(next.blockedCount, 1);
  assert.deepEqual(next.failureReceipts, failureReceipts);
  assert.equal(next.mergeApprovalRequired, true);
  assert.equal(next.mergeApproved, false);
  assert.equal(next.authorizesMerge, false);
  assert.equal(next.authorizesDeploy, false);
});

test('missing or clear receipts cannot masquerade as recorded blocked debt', () => {
  assert.throws(() => markBlockedObservation(null), /ROLLOVER_DEBT_RECEIPT_INVALID/);
  assert.throws(() => markBlockedObservation({ schema: 'juss/pr-continuity@v1', mode: 'rollover', blockedCount: 0 }), /ROLLOVER_DEBT_RECEIPT_INVALID/);
});

test('strict rollover CLI still fails closed on blocked PR debt', () => {
  assert.match(strictSource, /throw new Error\(`ROLLOVER_BLOCKED:/);
});


import * as continuity from '../scripts/pr-continuity.mjs';

function mockGithub(t, statuses) {
  const original = process.env.GITHUB_TOKEN;
  process.env.GITHUB_TOKEN = 'synthetic-test-token';
  t.after(() => {
    if (original === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = original;
  });
  const calls = [];
  const waits = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(options.method);
    const status = statuses.shift();
    if (status === undefined) throw new Error('unexpected additional request');
    return {
      status,
      ok: status >= 200 && status < 300,
      text: async () => JSON.stringify({ message: 'synthetic provider response' }),
    };
  });
  const wait = async ms => { waits.push(ms); };
  return { calls, waits, wait };
}

test('GitHub read recovers from transient 502 and 503 with a bounded retry', async t => {
  const { calls, waits, wait } = mockGithub(t, [502, 503, 200]);
  const result = await continuity.github('/synthetic', { wait });
  assert.equal(result.status, 200);
  assert.deepEqual(calls, ['GET', 'GET', 'GET']);
  assert.deepEqual(waits, [250, 500]);
});

test('exhausted transient reads fail closed with the actual status', async t => {
  const { calls, waits, wait } = mockGithub(t, [504, 502, 503]);
  await assert.rejects(() => continuity.github('/synthetic', { wait }), /GITHUB_API_503/);
  assert.deepEqual(calls, ['GET', 'GET', 'GET']);
  assert.deepEqual(waits, [250, 500]);
});

test('credential, permission, rate limit, and allowed statuses are not retried', async t => {
  const { calls, waits, wait } = mockGithub(t, [401, 403, 429, 502]);
  for (const status of [401, 403, 429]) {
    await assert.rejects(() => continuity.github('/synthetic', { wait }), new RegExp('GITHUB_API_' + status));
  }
  assert.equal((await continuity.github('/synthetic', { allow: [502], wait })).status, 502);
  assert.deepEqual(calls, ['GET', 'GET', 'GET', 'GET']);
  assert.deepEqual(waits, []);
});

test('ambiguous write responses are never replayed automatically', async t => {
  const { calls, waits, wait } = mockGithub(t, [502, 503]);
  for (const method of ['PUT', 'PATCH']) {
    await assert.rejects(() => continuity.github('/synthetic', { method, body: {}, wait }), /GITHUB_API_50[23]/);
  }
  assert.deepEqual(calls, ['PUT', 'PATCH']);
  assert.deepEqual(waits, []);
});
