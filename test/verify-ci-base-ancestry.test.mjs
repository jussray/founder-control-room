import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
const script = fileURLToPath(new URL('../scripts/verify-ci-base-ancestry.mjs', import.meta.url));
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'fcr-base-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }).trim();
  git('init','-q','-b','main'); git('config','user.name','Fixture'); git('config','user.email','fixture@example.invalid');
  git('commit','--allow-empty','-qm','root'); const root = git('rev-parse','HEAD');
  git('checkout','-qb','candidate'); git('commit','--allow-empty','-qm','candidate'); const candidate = git('rev-parse','HEAD');
  git('checkout','-q','main'); git('commit','--allow-empty','-qm','advance'); const live = git('rev-parse','HEAD');
  git('checkout','-q','candidate');
  const run = (base,head) => spawnSync(process.execPath,[script,base,head],{cwd,encoding:'utf8'});
  return {root,candidate,live,run,git};
}
test('exact checked-out candidate with ancestor base passes', t => { const f=fixture(t); assert.equal(f.run(f.root,f.candidate).status,0); });
test('advanced divergent base blocks candidate', t => { const f=fixture(t); const r=f.run(f.live,f.candidate); assert.equal(r.status,1); assert.match(r.stderr,/STALE_BASE/); });
test('mismatched candidate blocks even with valid ancestry', t => { const f=fixture(t); const r=f.run(f.root,f.live); assert.equal(r.status,1); assert.match(r.stderr,/HEAD_MISMATCH/); });
test('malformed or zero base fails closed', t => { const f=fixture(t); for (const base of ['main','0'.repeat(40)]) { const r=f.run(base,f.candidate); assert.equal(r.status,1); assert.match(r.stderr,/INVALID_SHA/); } });
test('unavailable base object fails closed', t => { const f=fixture(t); const r=f.run('a'.repeat(40),f.candidate); assert.equal(r.status,1); assert.match(r.stderr,/UNVERIFIED_BASE/); });
test('non-destructive merge of live base restores proof eligibility', t => { const f=fixture(t); f.git('merge','--no-ff','-m','reconcile',f.live); assert.equal(f.run(f.live,f.git('rev-parse','HEAD')).status,0); });
