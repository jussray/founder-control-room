import assert from 'node:assert/strict';
import test from 'node:test';
import { browserProofs, runBrowserProofs } from './run-browser-proofs.mjs';

const expectedProofs = [
  'pages-auth-callback-proof.mjs', 'direct-browser-run.mjs:full',
  'direct-browser-run.mjs:capability-workbench', 'direct-browser-run.mjs:guarded-terminal',
  'truth-console-proof.mjs',
  'member-entry-proof.mjs', 'founder-home-dashboard-proof.mjs',
  'proof-gate-draft-browser-proof.mjs',
];

test('parallel mode runs every existing browser proof once, with a three-process cap', async () => {
  const seen = [];
  let active = 0;
  let peak = 0;
  const failures = await runBrowserProofs({ run: async (name) => {
    seen.push(name);
    peak = Math.max(peak, ++active);
    await new Promise((done) => setImmediate(done));
    active--;
  } });
  assert.deepEqual(browserProofs, expectedProofs);
  assert.deepEqual(seen.sort(), expectedProofs.toSorted());
  assert.equal(peak, 3);
  assert.deepEqual(failures, []);
});

test('one failed group does not skip any proofs or hide failures from the other group', async () => {
  const seen = [];
  const failures = await runBrowserProofs({ run: async (name) => {
    seen.push(name);
    if (name === expectedProofs[2]) throw new Error('fixture failure');
    if (name === expectedProofs[0]) return { name, detail: 'exit 1' };
  } });
  assert.deepEqual(seen.sort(), expectedProofs.toSorted());
  assert.deepEqual(failures.map(({ name }) => name).sort(), [expectedProofs[0], expectedProofs[2]].sort());
});

test('serial rollback preserves original proof order', async () => {
  const seen = [];
  await runBrowserProofs({ serial: true, run: async (name) => { seen.push(name); } });
  assert.deepEqual(seen, expectedProofs);
});
