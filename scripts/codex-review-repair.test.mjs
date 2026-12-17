import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
// Exercise the exact CLI contract against a disposable repository.
test('one existing source and matching new test is eligible; modifying the existing test is not',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'review-repair-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const git=(...args)=>execFileSync('git',args,{cwd,stdio:'pipe'});
  git('init','-q'); git('config','user.name','Fixture'); git('config','user.email','fixture@example.invalid');
  mkdirSync(join(cwd,'src')); writeFileSync(join(cwd,'src/a.ts'),'export const a = 1;\n');
  git('add','.'); git('commit','-qm','base');
  writeFileSync(join(cwd,'src/a.ts'),'export const a = 2;\n');
  writeFileSync(join(cwd,'src/a.test.ts'),'// regression\n'); git('add','.');
  const cli=fileURLToPath(new URL('./codex-review-repair.mjs',import.meta.url));
  const output=join(cwd,'scope.json');
  const subject=join(cwd,'subject.json');
  const pathHash=path=>'sha256:'+createHash('sha256').update(path).digest('hex');
  const headSha=git('rev-parse','HEAD').toString('utf8').trim();
  writeFileSync(subject,JSON.stringify({headSha,findingPathHash:pathHash('src/b.ts')}));
  assert.throws(()=>execFileSync(process.execPath,[cli,'scope',output,subject],{cwd,stdio:'pipe'}),'unrelated ordinary file must fail');
  writeFileSync(subject,JSON.stringify({headSha}));
  assert.throws(()=>execFileSync(process.execPath,[cli,'scope',output,subject],{cwd,stdio:'pipe'}),'missing path binding must fail');
  for(const invalidHead of [undefined,'0'.repeat(40),'a'.repeat(40)]){
    writeFileSync(subject,JSON.stringify({headSha:invalidHead,findingPathHash:pathHash('src/a.ts')}));
    assert.throws(()=>execFileSync(process.execPath,[cli,'scope',output,subject],{cwd,stdio:'pipe'}),'missing or mismatched reviewed head must fail');
  }
  writeFileSync(subject,JSON.stringify({headSha,findingPathHash:pathHash('src/a.ts')}));
  execFileSync(process.execPath,[cli,'scope',output,subject],{cwd,stdio:'pipe'});
  assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),{source:'src/a.ts',regression:'src/a.test.ts'});
  git('commit','-qm','repair');
  writeFileSync(join(cwd,'src/a.ts'),'export const a = 3;\n');
  writeFileSync(join(cwd,'src/a.test.ts'),'// changed test\n');git('add','src');
  writeFileSync(subject,JSON.stringify({headSha:git('rev-parse','HEAD').toString('utf8').trim(),findingPathHash:pathHash('src/a.ts')}));
  assert.throws(()=>execFileSync(process.execPath,[cli,'scope',join(cwd,'second.json'),subject],{cwd,stdio:'pipe'}));
});

// A default-branch dispatch can read provider evidence but cannot execute candidate code or use model credentials.
test('founder dispatch is intake-only until independent execution isolation exists',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/codex-review-repair.yml',import.meta.url),'utf8');
  const dispatch=workflow.slice(workflow.indexOf('\n  prepare:'));
  assert.ok(workflow.includes('\n  prepare:'));
  assert.doesNotMatch(dispatch,/inputs\.expected_head\s*\}\}|openai\/codex-action|secrets\.|npm ci|vitest|git apply/);
  assert.match(dispatch,/CODEX_REPAIR_EXECUTION_HELD/);
  assert.match(dispatch,/scripts\/codex-review-repair\.mjs prepare/);
  assert.match(dispatch,/persist-credentials: false/);
});

test('synthetic isolation proof is separate, read-only, fail-closed and cannot release dispatch',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/codex-review-repair.yml',import.meta.url),'utf8');
  const start=workflow.indexOf('\n  isolation-proof:\n');
  const end=workflow.indexOf('\n  prepare:\n');
  assert.ok(start>=0&&end>start);
  const proof=workflow.slice(start,end);
  assert.match(proof,/python3 -I -B scripts\/codex_review_isolation\.py/);
  assert.match(proof,/persist-credentials: false/);
  assert.match(proof,/contents: read/);
  assert.doesNotMatch(proof,/secrets\.|GH_TOKEN|sudo |continue-on-error|npm ci|git apply/);
  assert.match(workflow.slice(end),/CODEX_REPAIR_EXECUTION_HELD/);
});
