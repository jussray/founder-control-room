import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createPrivateHistoryStore,runPublishingHistoryPilot,runFacebookHistoryPilot,runHistoryPilotCli} from './publishingHistoryPilot.mjs';
const owner='fixture-owner';
const a={owner,provider:'export',platform:'linkedin',account:'a'};
const b={owner,provider:'facebook',platform:'facebook',account:'123'};
const from='2026-01-01T00:00:00Z',to='2026-02-01T00:00:00Z';
const body='private synthetic fixture for cross-receipt reconciliation';
const row=(externalId,text=body)=>({externalId,text,publishedAt:'2026-01-10T00:00:00Z',observedAt:'2026-02-02T00:00:00Z',evidenceRef:'fixture/'+externalId});
const bundle=(scope,records,exhausted=true)=>({contract:'fcr/publishing-history-export@v1',datasets:[{scope,from,to,exhausted,records}]});
async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'receipt-merge-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const key=randomBytes(32),store=await createPrivateHistoryStore({root,key});
 const policyPath=join(root,'policy.json'),manifestPath=join(root,'merge.json');
 const policy={contract:'fcr/publishing-history-local-policy@v1',owner,root,authorizedScopes:[a,b]};
 await writeFile(policyPath,JSON.stringify(policy),{mode:0o600});
 const load=(scope,records,exhausted)=>runPublishingHistoryPilot({owner,authorizedScopes:[a,b],bundle:bundle(scope,records,exhausted),store});
 const merge=async ids=>{await writeFile(manifestPath,JSON.stringify({contract:'fcr/publishing-history-receipt-set@v1',receiptIds:ids}),{mode:0o600});return runHistoryPilotCli({args:['reconcile-receipts',policyPath,manifestPath],env:{FCR_HISTORY_PILOT_KEY:key.toString('hex')}});};
 const inspect=receiptId=>runHistoryPilotCli({args:['inspect',policyPath,receiptId],env:{FCR_HISTORY_PILOT_KEY:key.toString('hex')}});
 return {store,load,merge,inspect,policy,policyPath};
}
test('cross-receipt comparison retains unmatched fingerprints and matches a separate provider observation',async t=>{
 const {load,merge,store}=await fixture(t);
 const l=await load(a,[row('l'),row('unique','unmatched text')]);
 const pages=[{id:'123'},{data:[{id:'123_1',from:{id:'123'},message:body,created_time:'2026-01-10T00:00:00Z'}]}];
 const r=await runFacebookHistoryPilot({owner,authorizedScopes:[b],binding:{owner,pageId:'123',apiVersion:'v99.0',accessToken:'synthetic'},from,to,store,now:()=>new Date('2026-02-02'),fetchImpl:async()=>({ok:true,json:async()=>pages.shift()})});
 const result=await merge([l.receiptId,r.receiptId]);
 assert.equal(result.exactCandidateGroups,1);assert.equal(result.inputReceiptCount,2);assert.equal(result.observationCount,2);
 assert.equal(result.providerCompleteness,'UNKNOWN');assert.equal(result.nearMatchState,'NOT_EVALUATED_HASH_ONLY');
 assert.equal(result.authorizesExternalSharing,false);assert.ok(!JSON.stringify(result).includes(body));
 const stored=await store.read({owner,receiptId:result.receiptId});
 assert.equal(stored.observations[0].records.length,2);assert.equal(stored.reconciliation.candidateGroups[0].records.length,2);
});
test('repeated receipts are rejected and contradictory identities quarantined',async t=>{
 const {load,merge}=await fixture(t);
 const x=await load(a,[row('same')]),y=await load(a,[row('same','edited')]),z=await load(b,[row('other')]);
 await assert.rejects(merge([x.receiptId,x.receiptId]),/receipt set/);
 const result=await merge([x.receiptId,y.receiptId,z.receiptId]);assert.equal(result.conflicts,1);assert.equal(result.exactCandidateGroups,0);
});
test('legacy receipt without observations fails closed instead of claiming no matches',async t=>{
 const {store,load,merge}=await fixture(t);
 const old=await store.save({owner,report:{contract:'fcr/publishing-history-export-report@v1',reconciliation:{coverage:[{scope:a}],candidateGroups:[]},nearMatch:{candidates:[]}}});
 const next=await load(a,[row('l')]);await assert.rejects(merge([old,next.receiptId]),/observation evidence unavailable/);
});
test('scope revocation blocks entire receipt set and partial input remains partial',async t=>{
 const {load,merge,policy,policyPath}=await fixture(t);
 const x=await load(a,[row('l')],false),y=await load(b,[row('r')]);
 const result=await merge([x.receiptId,y.receiptId]);assert.equal(result.inputState,'PARTIAL_OR_UNKNOWN');
 await writeFile(policyPath,JSON.stringify({...policy,authorizedScopes:[a]}),{mode:0o600});
 await assert.rejects(merge([x.receiptId,y.receiptId]),/receipt unavailable/);
});

test('combined receipt inspection includes every scan and counts occurrences, not unique posts',async t=>{
 const {load,merge,inspect}=await fixture(t);
 const first=await load(a,[row('same'),row('different','different text')]);
 const second=await load(a,[row('same')]);
 const combined=await merge([first.receiptId,second.receiptId]);
 const result=await inspect(combined.receiptId);
 assert.equal(result.coverageCount,2);
 assert.equal(result.scanState,'ALL_SCANS_EXHAUSTED');
 assert.equal(result.observedRecords,3);
 assert.equal(result.observedRecordCountMeaning,'SCAN_RECORD_OCCURRENCES_NOT_UNIQUE_POSTS');
 assert.equal(result.providerCompleteness,'UNKNOWN');
});
test('a later partial scan is visible when inspecting a combined receipt',async t=>{
 const {load,merge,inspect}=await fixture(t);
 const first=await load(a,[row('one')]);
 const second=await load(b,[row('two'),row('three')],false);
 const combined=await merge([first.receiptId,second.receiptId]);
 const result=await inspect(combined.receiptId);
 assert.equal(result.scanState,'PARTIAL_OR_UNKNOWN');
 assert.equal(result.observedRecords,3);
 assert.equal(result.providerCompleteness,'UNKNOWN');
});
test('receipt inspection rejects observations that disagree with authorized coverage',async t=>{
 const {store,load,inspect}=await fixture(t);
 const first=await load(a,[row('one')]);
 const report=await store.read({owner,receiptId:first.receiptId});
 const revoked={...a,account:'not-authorized'};
 report.observations[0].scope=revoked;
 report.observations[0].records[0].scope=revoked;
 const receiptId=await store.save({owner,report});
 await assert.rejects(inspect(receiptId),/receipt unavailable/);
});
