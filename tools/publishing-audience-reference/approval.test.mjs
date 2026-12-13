import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openApprovalProof } from './approval.mjs';
test('durable claim and immutable terminal state across connections', t => {
  const dir=mkdtempSync(join(tmpdir(),'approval-proof-')); const path=join(dir,'proof.db');
  const a=openApprovalProof(path),b=openApprovalProof(path);
  t.after(()=>{a.close();b.close();rmSync(dir,{recursive:true,force:true});});
  a.insert('synthetic'); assert.equal(b.claim('synthetic'),true);
  assert.equal(a.claim('synthetic'),false);
  a.complete('synthetic','published','synthetic');
  assert.throws(()=>b.complete('synthetic','failed','overwrite'));
  assert.equal(b.state('synthetic'),'published');
});
