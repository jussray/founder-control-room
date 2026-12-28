import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,readFile,stat,symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash,generateKeyPairSync,sign } from 'node:crypto';
import { allowedDownloadURL,buildIntakeArgs,createDownloadReceipt,verifyDownloadReceipt,retainArchive,checkedSimilarityThreshold } from '../scripts/private-skill-manual-download.mjs';
test('only exact supported official download origin; no hidden retrieval',()=>{
  for(const value of ['https://claude.ai/download/a','blob:https://claude.ai/abc']) assert.equal(allowedDownloadURL(value),true);
  for(const value of ['https://claude.ai.evil.test/a','https://user@claude.ai/a','http://claude.ai/a','blob:https://other.test/a','data:text/plain,x','invalid','https://cdn.example/a']) assert.equal(allowedDownloadURL(value),false);
});
test('local child args remain separate literal values, no shell interpolation',()=>{
  const x=buildIntakeArgs('/tmp/file','SKILL.md',{output:'/tmp/my private.json','owner-baseline':'/tmp/base.json','owner-source-root':'/tmp/source'});
  assert.deepEqual(x.slice(1),['--input','/tmp/file','--input-name','SKILL.md','--output','/tmp/my private.json','--owner-baseline','/tmp/base.json','--owner-source-root','/tmp/source']);
});

test('one-time receipt signs data and detects tampering, no stable identity or private key output',()=>{
  const arc={sha256:'a'.repeat(64),bytes:100},manifest={sha256:'b'.repeat(64),bytes:200};
  const r=createDownloadReceipt(arc,manifest,'official-claude-https-download');
  assert.equal(verifyDownloadReceipt(r),true);
  assert.equal(r.payload.clock,'local-utc-unverified');
  assert.equal('privateKey' in r,false);
  assert.notEqual(r.payload.nonce,createDownloadReceipt(arc,manifest,'official-claude-https-download').payload.nonce);
  for(const field of ['archive','manifest']){const x=structuredClone(r);x.payload[field].bytes++;assert.equal(verifyDownloadReceipt(x),false)}
  const x=structuredClone(r);x.payload.timestampUtc='2026-01-01T00:00:00.000Z';assert.equal(verifyDownloadReceipt(x),false);
  const y=structuredClone(r);y.payload.downloadSourceClass='other';assert.equal(verifyDownloadReceipt(y),false);
  const z=structuredClone(r);z.payload.deviceId='unrequested';assert.equal(verifyDownloadReceipt(z),false);
  const w=structuredClone(r);w.signature=w.signature.replace(/^./,w.signature[0]==='A'?'B':'A');assert.equal(verifyDownloadReceipt(w),false);
});

test('malformed signed digest array is denied without string coercion',()=>{
  const arc={sha256:['a'.repeat(64)],bytes:100},manifest={sha256:'b'.repeat(64),bytes:200};
  assert.throws(()=>createDownloadReceipt(arc,manifest,'official-claude-https-download'),/invalid_receipt_payload/);
  const r=createDownloadReceipt({sha256:'a'.repeat(64),bytes:100},manifest,'official-claude-https-download');
  r.payload.archive.sha256=['a'.repeat(64)];
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  const p=r.payload;
  const oldVulnerableCanonical=Buffer.from(JSON.stringify({schema:p.schema,clock:p.clock,nonce:p.nonce,timestampUtc:p.timestampUtc,downloadSourceClass:p.downloadSourceClass,archiveRetention:p.archiveRetention,archive:{sha256:p.archive.sha256,bytes:p.archive.bytes},manifest:{sha256:p.manifest.sha256,bytes:p.manifest.bytes}}));
  r.publicKeySpki=publicKey.export({type:'spki',format:'der'}).toString('base64');
  r.signature=sign(null,oldVulnerableCanonical,privateKey).toString('base64');
  assert.equal(verifyDownloadReceipt(r),false);
});
test('explicit retention is exact private new copy, no overwrite, signed mode is tamper-evident',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'skill-retention-fixture-'));
  const source=join(dir,'original.zip'),dest=join(dir,'retained.zip'),link=join(dir,'link.zip');
  const bytes=Buffer.from([0,255,13,10,7,8]);
  await writeFile(source,bytes,{mode:0o600});
  const retained=await retainArchive(source,dest);
  assert.equal(retained.sha256,createHash('sha256').update(bytes).digest('hex'));
  assert.equal(retained.bytes,bytes.length);
  assert.deepEqual(await readFile(dest),bytes);
  assert.equal((await stat(dest)).mode & 0o777,0o600);
  await assert.rejects(retainArchive(source,dest));
  assert.deepEqual(await readFile(dest),bytes);
  await symlink(source,link);
  await assert.rejects(retainArchive(link,join(dir,'unexpected.zip')));
  await assert.rejects(retainArchive(source,link));
  const receipt=createDownloadReceipt(retained,{sha256:'b'.repeat(64),bytes:2},'official-claude-https-download','owner-selected-new-private-copy');
  assert.equal(verifyDownloadReceipt(receipt),true);
  receipt.payload.archiveRetention='ephemeral-hash-only';
  assert.equal(verifyDownloadReceipt(receipt),false);
});

test('95% default/minimum with inclusive boundary and no invalid threshold passed to browser intake',()=>{
  assert.equal(checkedSimilarityThreshold(),'0.95');
  for(const value of ['0.95','0.950001','1','1.00'])assert.equal(checkedSimilarityThreshold(value),value);
  for(const value of ['0.90','0.949999','1.000001','NaN','0.9',0.95])assert.throws(()=>checkedSimilarityThreshold(value),/invalid_similarity_threshold/);
  assert.throws(()=>buildIntakeArgs('/tmp/file','SKILL.md',{output:'/tmp/out','threshold':'0.90'}),/invalid_similarity_threshold/);
});
