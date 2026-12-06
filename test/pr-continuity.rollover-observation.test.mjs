import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isRecordedPrDebt,
  markBlockedObservation,
} from '../scripts/pr-continuity-rollover-observation.mjs';

import { observeUncertainBranchUpdate, readBranchSha } from '../scripts/pr-continuity.mjs';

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

test('branch read retries a GitHub 502, then returns only the fresh SHA', async () => {
  const sha = 'c'.repeat(40);
  const waits = [];
  const requests = [];
  const actual = await readBranchSha('jussray/example', 'fix/branch', {
    read: async (path, options) => {
      requests.push([path, options]);
      return requests.length === 1 ? {status:502} : {status:200,payload:{commit:{sha}}};
    },
    pause: async (ms) => waits.push(ms),
  });
  assert.equal(actual, sha);
  assert.deepEqual(waits, [250]);
  assert.deepEqual(requests, Array(2).fill(['/repos/jussray/example/branches/fix%2Fbranch', {allow:[502,503,504]}]));
});

test('persistent branch read errors stop after three attempts', async () => {
  const waits = [];
  let calls = 0;
  await assert.rejects(readBranchSha('jussray/example', 'main', {
    read: async () => { calls += 1; return {status:502}; },
    pause: async (ms) => waits.push(ms),
  }), /GITHUB_API_502: branch read unavailable after 3 attempts/);
  assert.deepEqual(waits, [250, 1000]);
  assert.equal(calls, 3);
});

test('branch access denial fails immediately, without weakening write gates', async () => {
  let calls = 0;
  await assert.rejects(readBranchSha('jussray/example', 'main', {
    read: async () => { calls += 1; throw new Error('GITHUB_API_403: forbidden'); },
    pause: async () => assert.fail('unexpected retry'),
  }), /GITHUB_API_403/);
  assert.equal(calls, 1);
});


const ambiguousRepo = 'jussray/example';
const ambiguousBase = 'a'.repeat(40);
const oldHead = 'b'.repeat(40);
const newHead = 'c'.repeat(40);
const oldPull = {number:42,state:'open',head:{ref:'fix/one',sha:oldHead,repo:{full_name:ambiguousRepo}},
  base:{ref:'main',repo:{full_name:ambiguousRepo}}};
const newPull = {...oldPull,head:{...oldPull.head,sha:newHead}};
const writeReadback = overrides => observeUncertainBranchUpdate({
  repository:ambiguousRepo,prior:oldPull,expectedBaseSha:ambiguousBase,providerStatus:502,
  assertGeneration:async()=>{},readPull:async()=>newPull,readBase:async()=>ambiguousBase,
  readCompare:async()=> 'ahead',...overrides,
});

test('an ambiguous GitHub write is reconciled only by repeated exact-head reads', async () => {
  let reads=0;
  const result=await writeReadback({readPull:async()=>{reads+=1;return newPull;}});
  assert.equal(reads,2);
  assert.equal(result.headSha,newHead);
  assert.equal(result.state,'CURRENT');
  assert.equal(result.updateOutcome,'CURRENT_HEAD_OBSERVED_WITHOUT_REPLAY');
  assert.equal(result.metadata.updated,false);
  assert.equal(result.predecessorProofExpiresOnHeadMove,true);
});

test('unchanged, moved, closed and diverged branches remain unverified after a GitHub 502', async () => {
  let movingReads=0;
  const cases=[
    {readPull:async()=>oldPull},
    {readPull:async()=>++movingReads===1?newPull:{...newPull,head:{...newPull.head,sha:'d'.repeat(40)}}},
    {readPull:async()=>({...newPull,state:'closed'})},
    {readCompare:async()=> 'diverged'},
    {readBase:async()=> 'e'.repeat(40)},
    {readPull:async()=>{throw new Error('read rejected');}},
  ];
  for(const variant of cases) {
    await assert.rejects(writeReadback(variant), error => {
      assert.equal(error.message,'ROLLOVER_BRANCH_UPDATE_UNVERIFIED');
      assert.equal(error.failureReceipt.pullRequest,42);
      assert.equal(error.failureReceipt.expectedHeadSha,oldHead);
      assert.equal(error.failureReceipt.replayed,false);
      assert.equal(error.failureReceipt.authorizesMerge,false);
      assert.equal(error.failureReceipt.authorizesDeploy,false);
      return true;
    });
  }
});
