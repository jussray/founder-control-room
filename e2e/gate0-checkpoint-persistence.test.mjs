import { createHash } from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prove, requireLocalDatabase, selectGate0Database, verifyWitnessCheckout } from './gate0-checkpoint-persistence.mjs';
const input = { taskId: 'gate0-test', sourceMode: 'chat', observation: { targetSha: 'a'.repeat(40), observedAt: '2026-12-05T00:00:00.000Z', fingerprint: 'c'.repeat(64) } };
function fixture(fault = '') {
  const record = { ...input, fingerprint: 'b'.repeat(64), authorizing: false };
  const row = { id: 'row-1', task_id: input.taskId, proof_cookie: record.fingerprint, subject_fingerprint: record.observation.fingerprint, checkpoint_observed_at: record.observation.observedAt, execution_state: record, invalidated_at: null };
  let rows = []; let saves = 0; const steps = [];
  return { steps, run: () => prove({ projectId: 'fcr-test', destinationOperator: 'codex', input,
    readRows: async () => structuredClone(rows), emit: (step) => steps.push(step),
    call: async (name, args) => {
      if (name === 'fcr_save_task_checkpoint') {
        assert.deepEqual(args.continuationInput, input); saves++;
        if (saves === 1 || fault === 'duplicate-row') rows.push(fault === 'wrong-observation' ? {...row, subject_fingerprint:'d'.repeat(64)} : row);
        if (fault === 'ambiguous-save' && saves === 1) throw new Error('connection lost after write');
        return { recordId: row.id, taskId: input.taskId, disposition: saves === 1 ? 'stored' : 'duplicate', currentEvidenceVerified: false, executionAuthorityFromHandoff: false };
      }
      if (name === 'fcr_list_task_checkpoints') {
        assert.deepEqual(args, { projectId: 'fcr-test', limit: 20 });
        return { items: fault === 'missing-list' ? [] : fault === 'conflicting-list' ? [{ taskId: input.taskId, fingerprint: row.proof_cookie }, { taskId: input.taskId, fingerprint: 'c'.repeat(64) }] : [{ taskId: input.taskId, fingerprint: row.proof_cookie }], currentEvidenceVerified: false, authorizesExecution: false };
      }
      return { found: true, continuation: { id: row.id, record: fault === 'wrong-record' ? { ...record, sourceMode: 'work' } : record }, resumeAllowed: false, currentEvidenceVerified: false, executionAuthorityFromHandoff: false };
    }
  }) };
}
test('four-step persistence witness accepts matching stored state', async () => {
  const f = fixture(); await f.run(); assert.deepEqual(f.steps, ['save-prepared','save','list','get','resave-prepared','resave']);
});
test('missing list entry fails closed', async () => {
  const f = fixture('missing-list'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save-prepared','save']);
});
test('mismatched get record fails closed', async () => {
  const f = fixture('wrong-record'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save-prepared','save','list']);
});
test('duplicate database row fails closed even when MCP reports duplicate', async () => {
  const f = fixture('duplicate-row'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save-prepared','save','list','get','resave-prepared']);
});
test('production and nonlocal DB addresses are rejected', () => {
  assert.equal(requireLocalDatabase('http://127.0.0.1:54321','test','true'),'http://127.0.0.1:54321');
  for (const url of ['https://example.supabase.co','http://127.0.0.1:54321@evil.invalid','http://localhost:54321','http://127.0.0.1:54321/path']) assert.throws(()=>requireLocalDatabase(url,'test','true'));
  assert.throws(()=>requireLocalDatabase('http://127.0.0.1:54321','production','true'));
  assert.throws(()=>requireLocalDatabase('http://127.0.0.1:54321','test','false'));
});

test('ambiguous write retains the prepared marker and never retries', async () => {
  const f = fixture('ambiguous-save'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save-prepared']);
});
test('conflicting list entries for the same task fail closed', async () => {
  const f = fixture('conflicting-list'); await assert.rejects(f.run()); assert.deepEqual(f.steps, ['save-prepared','save']);
});

test('MCP receipt is bound to exact tool, project, and non-authorizing boundary', async () => {
  const { validateToolReceipt } = await import('./gate0-checkpoint-persistence.mjs');
  const name='fcr_save_task_checkpoint', projectId='fcr-test';
  const args={projectId};
  const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
  const result={data:{taskId:'gate0-test'},receipt:{contract:'founder-control-room/external-mcp-receipt@v1',id:'r1',projectSlug:projectId,toolName:name,requestHash:digest(args),resultHash:digest({taskId:'gate0-test'})},governanceBoundary:{executionAllowed:false,mutationAuthority:false,founderApprovalGranted:false}};
  assert.equal(validateToolReceipt(result,name,projectId,args).taskId,'gate0-test');
  assert.throws(()=>validateToolReceipt({...result,receipt:{...result.receipt,projectSlug:'other'}},name,projectId,args));
  assert.throws(()=>validateToolReceipt({...result,receipt:{...result.receipt,toolName:'fcr_list_task_checkpoints'}},name,projectId,args));
  assert.throws(()=>validateToolReceipt({...result,receipt:{...result.receipt,resultHash:''}},name,projectId,args));
  assert.throws(()=>validateToolReceipt({...result,receipt:{...result.receipt,resultHash:'b'.repeat(64)}},name,projectId,args),/result hash mismatch/);
  assert.throws(()=>validateToolReceipt(result,name,projectId,{projectId,limit:20}),/request hash mismatch/);
  assert.throws(()=>validateToolReceipt({...result,data:{taskId:'wrong-task'}},name,projectId,args),/result hash mismatch/);
  assert.throws(()=>validateToolReceipt({...result,governanceBoundary:{...result.governanceBoundary,executionAllowed:true}},name,projectId,args));
});

test('C3 selects the exact isolated database without Docker', () => {
  const ref='abcdefghijklmnopqrst';
  const env={NODE_ENV:'test',FCR_GATE0_MODE:'C3',FCR_GATE0_TEST_PROJECT_REF:ref,SUPABASE_URL:'https://'+ref+'.supabase.co'};
  assert.deepEqual(selectGate0Database(env),{origin:env.SUPABASE_URL,mode:'C3'});
  for (const changes of [
    {NODE_ENV:'production'}, {FCR_GATE0_TEST_PROJECT_REF:undefined},
    {FCR_GATE0_TEST_PROJECT_REF:'oojzfmmywbvficgybaxd',SUPABASE_URL:'https://oojzfmmywbvficgybaxd.supabase.co'},
    {SUPABASE_URL:'https://oojzfmmywbvficgybaxd.supabase.co'},
    {SUPABASE_URL:env.SUPABASE_URL+'.example.invalid'}, {SUPABASE_URL:env.SUPABASE_URL+'/rest/v1'},
    {SUPABASE_ALLOW_LOCAL:'true'}, {FCR_GATE0_MODE:'unknown'}, {FCR_GATE0_MODE:'C1'}
  ]) assert.throws(()=>selectGate0Database({...env,...changes}));
});
test('C1 remains available without a cloud test reference', () => {
  assert.deepEqual(selectGate0Database({NODE_ENV:'test',SUPABASE_URL:'http://127.0.0.1:54321',SUPABASE_ALLOW_LOCAL:'true'}),{origin:'http://127.0.0.1:54321',mode:'C1'});
});

test('database observation fingerprint mismatch fails closed', async () => {
  const f = fixture('wrong-observation'); await assert.rejects(f.run()); assert.deepEqual(f.steps,['save-prepared']);
});

test('witness accepts the exact current base with the reviewed Sync regression', () => {
  const baseline = 'a'.repeat(40);
  const head = 'b'.repeat(40);
  const git = (command) => ({ remote: 'https://github.com/jussray/founder-control-room', 'ls-remote': baseline + '\trefs/heads/main',
    'rev-parse': head, status: '', 'merge-base': baseline, diff: 'src/config/__tests__/portfolio.sync.test.ts' })[command];
  assert.deepEqual(verifyWitnessCheckout(baseline, git), { baseline, head });
  assert.throws(() => verifyWitnessCheckout('', git), /Explicit reviewed main SHA/);
  assert.throws(() => verifyWitnessCheckout(head, git), /main changed/);
});
test('witness rejects unrelated changes, dirty tracked files and stale ancestry', () => {
  const baseline = 'a'.repeat(40);
  const base = { remote: 'https://github.com/jussray/founder-control-room', 'ls-remote': baseline + '\trefs/heads/main',
    'rev-parse': 'b'.repeat(40), status: '', 'merge-base': baseline, diff: '' };
  for (const [change, reason] of [
    [{ diff: 'src/http/server.ts' }, /non-witness changes/],
    [{ status: ' M src/http/server.ts' }, /checkout is dirty/],
    [{ 'merge-base': 'c'.repeat(40) }, /not based on exact main/],
  ]) assert.throws(() => verifyWitnessCheckout(baseline, (command) => ({ ...base, ...change })[command]), reason);
});
