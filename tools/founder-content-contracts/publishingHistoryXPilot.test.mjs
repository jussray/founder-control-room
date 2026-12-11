import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateHistoryStore,runHistoryPilotCli} from './publishingHistoryPilot.mjs';
const owner='fixture-owner',scope={owner,provider:'x',platform:'x',account:'123'};
const from='2026-01-01T00:00:00Z',to='2026-02-01T00:00:00Z';
const actor={data:{id:'123'}},row={id:'42',author_id:'123',created_at:'2026-01-10T00:00:00Z',text:'private fixture text'};
async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'x-history-pilot-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const key=randomBytes(32),store=await createPrivateHistoryStore({root,key});
 const policyPath=join(root,'policy.json'),windowPath=join(root,'window.json');
 const policy={contract:'fcr/publishing-history-local-policy@v1',owner,root,authorizedScopes:[scope],xHistory:{enabled:true,userId:'123',readBudgetApproved:true,retentionApproved:true}};
 const setPolicy=p=>writeFile(policyPath,JSON.stringify(p),{mode:0o600});
 await setPolicy(policy);await writeFile(windowPath,JSON.stringify({contract:'fcr/publishing-history-window@v1',from,to}),{mode:0o600});
 const env={FCR_HISTORY_PILOT_KEY:key.toString('hex'),FCR_HISTORY_X_READ_TOKEN:'fixture-token'};
 const calls=[],pages=[];
 const fetchImpl=async(url,options)=>{calls.push({url,options});const p=pages.shift();if(p instanceof Error)throw p;return {ok:true,json:async()=>p};};
 const call=(args,e=env)=>runHistoryPilotCli({args,env:e,fetchImpl,now:()=>new Date('2026-02-02T00:00:00Z')});
 return {root,store,policy,policyPath,windowPath,setPolicy,env,calls,pages,call};
}
test('explicit X scan stores scoped hash-only observations and supports encrypted readback',async t=>{
 const x=await setup(t);x.pages.push(actor,{data:[row],meta:{result_count:1}});
 const r=await x.call(['scan-x',x.policyPath,x.windowPath]);
 assert.equal(r.source,'X_ACCOUNT_READ_OBSERVATION');assert.equal(r.scanState,'EXHAUSTED');assert.equal(r.observedRecords,1);
 assert.equal(r.providerCompleteness,'UNKNOWN');assert.equal(r.authorizesExternalSharing,false);
 const report=await x.store.read({owner,receiptId:r.receiptId});
 assert.match(report.observations[0].records[0].textHash,/^[a-f0-9]{64}$/);
 assert.ok(!JSON.stringify(report).includes(row.text));assert.ok(!JSON.stringify(report).includes('fixture-token'));
 const restored=await x.call(['inspect',x.policyPath,r.receiptId]);assert.equal(restored.observedRecords,1);
 await x.setPolicy({...x.policy,authorizedScopes:[{...scope,account:'999'}]});
 await assert.rejects(x.call(['inspect',x.policyPath,r.receiptId]),/receipt unavailable/);
});
test('disabled, unapproved budget, unapproved retention, foreign scope and missing token block all provider calls',async t=>{
 const x=await setup(t);
 for(const changes of [{enabled:false},{readBudgetApproved:false},{retentionApproved:false}]){
  await x.setPolicy({...x.policy,xHistory:{...x.policy.xHistory,...changes}});
  await assert.rejects(x.call(['scan-x',x.policyPath,x.windowPath]));
 }
 await x.setPolicy({...x.policy,authorizedScopes:[{...scope,account:'999'}]});
 await assert.rejects(x.call(['scan-x',x.policyPath,x.windowPath]));
 await x.setPolicy(x.policy);
 await assert.rejects(x.call(['scan-x',x.policyPath,x.windowPath],{FCR_HISTORY_PILOT_KEY:x.env.FCR_HISTORY_PILOT_KEY}));
 assert.equal(x.calls.length,0);assert.equal((await readdir(x.root)).filter(n=>/^[a-f0-9-]{36}\.json$/.test(n)).length,0);
});
test('provider failure stores UNKNOWN and does not certify an empty history',async t=>{
 const x=await setup(t);x.pages.push(new Error('private failure'));
 const r=await x.call(['scan-x',x.policyPath,x.windowPath]);
 assert.equal(r.scanState,'UNKNOWN');assert.equal(r.providerCompleteness,'UNKNOWN');
 assert.equal((await x.store.read({owner,receiptId:r.receiptId})).observations[0].state,'UNKNOWN');
});
test('window cannot override account, token or policy approval',async t=>{
 const x=await setup(t);
 await writeFile(x.windowPath,JSON.stringify({contract:'fcr/publishing-history-window@v1',from,to,userId:'999',readBudgetApproved:true}),{mode:0o600});
 await assert.rejects(x.call(['scan-x',x.policyPath,x.windowPath]),/invalid scan window/);
 assert.equal(x.calls.length,0);
});
