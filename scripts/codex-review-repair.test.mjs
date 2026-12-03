import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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
  execFileSync(process.execPath,[cli,'scope',output],{cwd,stdio:'pipe'});
  assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),{source:'src/a.ts',regression:'src/a.test.ts'});
  git('commit','-qm','repair');
  writeFileSync(join(cwd,'src/a.ts'),'export const a = 3;\n');
  writeFileSync(join(cwd,'src/a.test.ts'),'// changed test\n');git('add','src');
  assert.throws(()=>execFileSync(process.execPath,[cli,'scope',join(cwd,'second.json')],{cwd,stdio:'pipe'}));
});
