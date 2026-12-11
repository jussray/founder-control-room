import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, stat, readdir, rm, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createPrivateHistoryStore, runPublishingHistoryPilot } from './publishingHistoryPilot.mjs';

const owner='fixture-owner', scope={owner,provider:'export',platform:'linkedin',account:'account-a'};
const other={...scope,owner:'other-owner'};
const phrase='Synthetic confidential fixture text, never write this to a receipt.';
const bundle={contract:'fcr/publishing-history-export@v1',datasets:[{scope,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',exhausted:true,records:[{externalId:'private-post-id',text:phrase,publishedAt:'2026-01-10T00:00:00Z',observedAt:'2026-02-02T00:00:00Z',evidenceRef:'fixture/one'}]}]};
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'history-pilot-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const key=randomBytes(32);return {root,key,store:await createPrivateHistoryStore({root,key})};
}
test('authorized local import creates a private encrypted receipt and supports restart readback',async t=>{
 const {root,key,store}=await fixture(t);
 const r=await runPublishingHistoryPilot({owner,authorizedScopes:[scope],bundle,store});
 assert.equal(r.status,'STORED_LOCAL');assert.equal(r.providerCompleteness,'UNKNOWN');assert.equal(r.authorizesPublication,false);
 const raw=await readFile(join(root,r.receiptId+'.json'),'utf8');
 assert.ok(!raw.includes('private-post-id'));assert.ok(!raw.includes(phrase));assert.ok(!raw.includes(owner));
 assert.equal((await stat(join(root,r.receiptId+'.json'))).mode & 0o777,0o600);
 const reopened=await createPrivateHistoryStore({root,key});
 const result=await reopened.read({owner,receiptId:r.receiptId});
 assert.equal(result.reconciliation.coverage[0].providerCompleteness,'UNKNOWN');assert.equal(result.reconciliation.coverage[0].scope.owner,owner);
 assert.ok(!JSON.stringify(result).includes(phrase));
});
test('different owner or encryption key cannot read a stored receipt',async t=>{
 const {root,store}=await fixture(t);
 const r=await runPublishingHistoryPilot({owner,authorizedScopes:[scope],bundle,store});
 await assert.rejects(store.read({owner:other.owner,receiptId:r.receiptId}),/receipt unavailable/);
 const wrong=await createPrivateHistoryStore({root,key:randomBytes(32)});
 await assert.rejects(wrong.read({owner,receiptId:r.receiptId}),/receipt unavailable/);
});
test('unauthorized scope and cross-owner allowlist fail before receipt write',async t=>{
 const {root,store}=await fixture(t);
 await assert.rejects(runPublishingHistoryPilot({owner,authorizedScopes:[other],bundle,store}),/owner scope/);
 await assert.rejects(runPublishingHistoryPilot({owner,authorizedScopes:[{...scope,account:'wrong'}],bundle,store}),/not authorized/);
 assert.deepEqual(await readdir(root),[]);
});
test('modified ciphertext is rejected and no new receipt is created',async t=>{
 const {root,store}=await fixture(t);const r=await runPublishingHistoryPilot({owner,authorizedScopes:[scope],bundle,store});
 const path=join(root,r.receiptId+'.json'),envelope=JSON.parse(await readFile(path,'utf8'));
 const bytes=Buffer.from(envelope.ciphertext,'base64');bytes[0]^=1;envelope.ciphertext=bytes.toString('base64');
 await writeFile(path,JSON.stringify(envelope),{mode:0o600});
 await assert.rejects(store.read({owner,receiptId:r.receiptId}),/receipt unavailable/);
 assert.equal((await readdir(root)).length,1);
});
test('rejects non-private storage and path traversal receipt identifiers',async t=>{
 const {root,key,store}=await fixture(t);await chmod(root,0o755);
 await assert.rejects(createPrivateHistoryStore({root,key}),/private directory/);
 await assert.rejects(store.read({owner,receiptId:'../outside'}),/receipt unavailable/);
});
test('store failure does not report success or leak provider input',async()=>{
 await assert.rejects(runPublishingHistoryPilot({owner,authorizedScopes:[scope],bundle,store:{save:async()=>{throw Error('private internal detail')}}}),/^Error: receipt persistence failed$/);
});

test('CLI imports and reads back across separate processes; scope revocation blocks readback',async t=>{
 const {root,key}=await fixture(t);
 const dir=await mkdtemp(join(tmpdir(),'history-input-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const policyPath=join(dir,'policy.json'),input=join(dir,'export.json');
 const policy={contract:'fcr/publishing-history-local-policy@v1',owner,root,authorizedScopes:[scope]};
 await writeFile(policyPath,JSON.stringify(policy),{mode:0o600});await writeFile(input,JSON.stringify(bundle),{mode:0o600});
 const cli=fileURLToPath(new URL('./publishingHistoryPilotCli.mjs',import.meta.url));
 const call=(...args)=>promisify(execFile)(process.execPath,[cli,...args],{env:{...process.env,FCR_HISTORY_PILOT_KEY:key.toString('hex')}});
 const result=JSON.parse((await call('import',policyPath,input)).stdout);
 assert.equal(result.status,'STORED_LOCAL');
 const restored=JSON.parse((await call('inspect',policyPath,result.receiptId)).stdout);
 assert.equal(restored.status,'READBACK_LOCAL');assert.equal(restored.coverageCount,1);
 assert.ok(!JSON.stringify(restored).includes('private-post-id'));
 await writeFile(policyPath,JSON.stringify({...policy,authorizedScopes:[{...scope,account:'revoked'}]}),{mode:0o600});
 await assert.rejects(call('inspect',policyPath,result.receiptId),/Command failed/);
});
