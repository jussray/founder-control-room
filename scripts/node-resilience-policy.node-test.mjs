import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { decideToolFailover } from '../src/aiRuntime/toolFailover.ts';

const fixture = "const http=require('node:http');const server=http.createServer((req,res)=>res.end(process.argv[1]));server.listen(0,'127.0.0.1',()=>process.send(server.address().port));";
async function startNode(t, name) {
  const child = spawn(process.execPath, ['-e', fixture, name], {stdio:['ignore','ignore','ignore','ipc']});
  async function stop() {
    if (child.exitCode !== null || child.signalCode !== null) return;
    const exited = once(child, 'exit', {signal:AbortSignal.timeout(3000)});
    child.kill('SIGKILL');
    await exited;
  }
  t.after(stop);
  const [port] = await once(child, 'message', {signal:AbortSignal.timeout(3000)});
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536);
  return {child, stop, async read() {
    const response = await fetch('http://127.0.0.1:'+port+'/', {signal:AbortSignal.timeout(1000), redirect:'error'});
    assert.equal(response.status, 200);
    return response.text();
  }};
}

test('real local process exit permits read retry via FCR policy and backup', {timeout:15000}, async t => {
  const primary = await startNode(t, 'primary');
  const backup = await startNode(t, 'backup');
  assert.equal(await primary.read(), 'primary');
  await primary.stop();
  assert.equal(primary.child.signalCode, 'SIGKILL');
  await assert.rejects(primary.read());
  const decision = decideToolFailover({effect:'read_only',outcome:'unknown'});
  assert.equal(decision.action, 'retry_tool');
  assert.equal(decision.safeToReplayTool, true);
  const start = performance.now();
  assert.equal(await backup.read(), 'backup');
  t.diagnostic('backup request elapsed ms: '+(performance.now()-start).toFixed(2));
  await backup.stop();
  await assert.rejects(backup.read());
  const restored = await startNode(t, 'restored');
  assert.equal(await restored.read(), 'restored');
});

test('after real local node exit, FCR policy blocks replay of unknown write outcomes', {timeout:10000}, async t => {
  const primary = await startNode(t, 'primary');
  assert.equal(await primary.read(), 'primary');
  await primary.stop();
  await assert.rejects(primary.read());
  for (const effect of ['idempotent_write','non_idempotent_write']) {
    const decision = decideToolFailover({effect,outcome:'unknown',idempotencyKey:'synthetic-test-only',externalIdempotencyGuaranteed:true});
    assert.equal(decision.action, 'reconcile_before_retry');
    assert.equal(decision.safeToReplayTool, false);
    assert.equal(decision.safeToFailOverModel, false);
  }
});
