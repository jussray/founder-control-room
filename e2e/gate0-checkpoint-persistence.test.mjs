import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove, requireLocalDatabase } from './gate0-checkpoint-persistence.mjs';
const input = { taskId: 'gate0-test', sourceMode: 'chat', observation: { targetSha: 'a'.repeat(40) } };
function fixture(fault = '') {
  const record = { ...input, fingerprint: 'b'.repeat(64), authorizing: false };
  const row = { id: 'row-1', task_id: input.taskId, proof_cookie: record.fingerprint, execution_state: record, invalidated_at: null };
  let rows = []; let saves = 0; const steps = [];
  return { steps, run: () => prove({ projectId: 'fcr-test', destinationOperator: 'codex', input,
    readRows: async () => structuredClone(rows), emit: (step) => steps.push(step),
    call: async (name, args) => {
      if (name === 'fcr_save_task_checkpoint') {
        assert.deepEqual(args.continuationInput, input); saves++;
        if (saves === 1 || fault === 'duplicate-row') rows.push(row);
        return { recordId: row.id, taskId: input.taskId, disposition: saves === 1 ? 'stored' : 'duplicate', currentEvidenceVerified: false, executionAuthorityFromHandoff: false };
      }
      if (name === 'fcr_list_task_checkpoints') {
        assert.deepEqual(args, { projectId: 'fcr-test', limit: 20 });
        return { items: fault === 'missing-list' ? [] : [{ taskId: input.taskId, fingerprint: row.proof_cookie }], currentEvidenceVerified: false, authorizesExecution: false };
      }
      return { found: true, continuation: { id: row.id, record: fault === 'wrong-record' ? { ...record, sourceMode: 'work' } : record }, resumeAllowed: false, currentEvidenceVerified: false, executionAuthorityFromHandoff: false };
    }
  }) };
}
test('four-step persistence witness accepts matching stored state', async () => {
  const f = fixture(); await f.run(); assert.deepEqual(f.steps, ['save','list','get','resave']);
});
test('missing list entry fails closed', async () => {
  const f = fixture('missing-list'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save']);
});
test('mismatched get record fails closed', async () => {
  const f = fixture('wrong-record'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save','list']);
});
test('duplicate database row fails closed even when MCP reports duplicate', async () => {
  const f = fixture('duplicate-row'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save','list','get']);
});
test('production and nonlocal DB addresses are rejected', () => {
  assert.equal(requireLocalDatabase('http://127.0.0.1:54321','test','true'),'http://127.0.0.1:54321');
  for (const url of ['https://example.supabase.co','http://127.0.0.1:54321@evil.invalid','http://localhost:54321','http://127.0.0.1:54321/path']) assert.throws(()=>requireLocalDatabase(url,'test','true'));
  assert.throws(()=>requireLocalDatabase('http://127.0.0.1:54321','production','true'));
  assert.throws(()=>requireLocalDatabase('http://127.0.0.1:54321','test','false'));
});
