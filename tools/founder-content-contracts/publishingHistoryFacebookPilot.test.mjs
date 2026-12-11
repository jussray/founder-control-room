import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateHistoryStore,runFacebookHistoryPilot,runHistoryPilotCli} from './publishingHistoryPilot.mjs';
const owner='fixture-owner';
const binding={owner,pageId:'123',apiVersion:'v99.0',accessToken:'fixture-secret'};
const scope={owner,provider:'facebook',platform:'facebook',account:'123'};
const from='2026-01-01T00:00:00Z',to='2026-02-01T00:00:00Z';
const now=()=>new Date('2026-02-02T00:00:00Z');
const response=body=>({ok:true,json:async()=>body});
const post={id:'123_1',from:{id:'123'},created_time:'2026-01-10T00:00:00Z',message:'private fixture message'};
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'history-provider-store-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const key=randomBytes(32),store=await createPrivateHistoryStore({root,key});
 return {root,key,store};
}
function transport(pages){
 const calls=[];
 return {calls,fetchImpl:async(url,options)=>{calls.push({url,options});const page=pages.shift();if(page instanceof Error)throw page;return page;}};
}
test('provider read through encrypted store retains unique observation and unknown near accuracy',async t=>{
 const {store}=await fixture(t);
 const x=transport([response({id:'123'}),response({data:[post]})]);
 const r=await runFacebookHistoryPilot({owner,authorizedScopes:[scope],binding,from,to,store,now,fetchImpl:x.fetchImpl});
 assert.equal(r.scanState,'EXHAUSTED');assert.equal(r.observedRecords,1);assert.equal(r.providerCompleteness,'UNKNOWN');
 const report=await store.read({owner,receiptId:r.receiptId});
 assert.equal(report.observations[0].records[0].externalId,'123_1');assert.match(report.observations[0].records[0].textHash,/^[a-f0-9]{64}$/);
 assert.equal(report.nearMatch.state,'NOT_EVALUATED_HASH_ONLY');assert.ok(!JSON.stringify(report).includes('private fixture message'));assert.ok(!JSON.stringify(report).includes('fixture-secret'));
});
test('foreign scope cannot contact provider or create a receipt',async t=>{
 const {store,root}=await fixture(t);const x=transport([]);
 await assert.rejects(runFacebookHistoryPilot({owner,authorizedScopes:[{...scope,account:'999'}],binding,from,to,store,now,fetchImpl:x.fetchImpl}),/owner scope/);
 assert.equal(x.calls.length,0);assert.deepEqual(await readdir(root),[]);
});
test('failed provider read is stored as UNKNOWN, not an empty verified history',async t=>{
 const {store}=await fixture(t);const x=transport([new Error('private error')]);
 const r=await runFacebookHistoryPilot({owner,authorizedScopes:[scope],binding,from,to,store,now,fetchImpl:x.fetchImpl});
 assert.equal(r.scanState,'UNKNOWN');assert.equal(r.observedRecords,0);
 assert.equal((await store.read({owner,receiptId:r.receiptId})).observations[0].state,'UNKNOWN');
});
test('CLI requires enabled private policy and dedicated token; readback honors scope revocation',async t=>{
 const {root,key}=await fixture(t);
 const dir=await mkdtemp(join(tmpdir(),'history-provider-input-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const policyPath=join(dir,'policy.json'),windowPath=join(dir,'window.json');
 const policy={contract:'fcr/publishing-history-local-policy@v1',owner,root,authorizedScopes:[scope],facebookHistory:{enabled:true,pageId:'123',apiVersion:'v99.0'}};
 await writeFile(policyPath,JSON.stringify(policy),{mode:0o600});await writeFile(windowPath,JSON.stringify({contract:'fcr/publishing-history-window@v1',from,to}),{mode:0o600});
 const x=transport([response({id:'123'}),response({data:[post]})]);
 const env={FCR_HISTORY_PILOT_KEY:key.toString('hex'),FCR_HISTORY_FACEBOOK_READ_TOKEN:'fixture-secret'};
 const call=(args,e=env)=>runHistoryPilotCli({args,env:e,now,fetchImpl:x.fetchImpl});
 await assert.rejects(call(['scan-facebook',policyPath,windowPath],{FCR_HISTORY_PILOT_KEY:env.FCR_HISTORY_PILOT_KEY}),/binding unavailable/);
 assert.equal(x.calls.length,0);
 const r=await call(['scan-facebook',policyPath,windowPath]);assert.equal(r.observedRecords,1);
 const read=await call(['inspect',policyPath,r.receiptId]);assert.equal(read.scanState,'EXHAUSTED');assert.equal(read.observedRecords,1);
 await writeFile(policyPath,JSON.stringify({...policy,authorizedScopes:[{...scope,account:'999'}],facebookHistory:{...policy.facebookHistory,enabled:false}}),{mode:0o600});
 await assert.rejects(call(['inspect',policyPath,r.receiptId]),/receipt unavailable/);
 await assert.rejects(call(['scan-facebook',policyPath,windowPath]),/binding unavailable/);
 assert.equal(x.calls.length,2);
});
