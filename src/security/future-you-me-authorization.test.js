import { test } from 'vitest';
import assert from 'node:assert/strict';
import { authorize } from './future-you-me-authorization.js';
import { signDecisionReceipt } from './future-you-me-receipt.js';
const now=1700000000000,digest='a'.repeat(64);
const route={id:'policy-route',configDigest:digest,exposure:'authenticated',product:'synthetic',environment:'test',requiresPayment:true,policyChange:true,requiresSecurityProof:false,requiredRole:'member',approvalRole:'founder'};
const identity={state:'verified',subject:'actor',issuer:'test-issuer',tenantId:'tenant-a',role:'member',expiresAt:now+1000};
const entitlement={state:'verified',subject:'actor',issuer:'test-issuer',tenantId:'tenant-a',product:'synthetic',environment:'test',expiresAt:now+1000};
const approval={state:'verified',approvalId:'approval-id',nonce:'one-use-nonce',approvedAt:now-10,approverSubject:'founder',approverIssuer:'test-issuer',role:'founder',actorSubject:'actor',actorIssuer:'test-issuer',tenantId:'tenant-a',resourceId:'resource-a',action:'policy:update',digest,environment:'test',expiresAt:now+1000,revoked:false};
const context={route,routeEvidence:{state:'verified',routeId:route.id,configDigest:digest,method:'POST',environment:'test',verifiedAt:now-1,expiresAt:now+1000},resource:{state:'verified',tenantId:'tenant-a',resourceTenantId:'tenant-a',resourceId:'resource-a',expiresAt:now+1000},method:'POST',identity,entitlement,approval,securityEvidence:{state:'unknown'},action:'policy:update',requestDigest:digest,now};
async function fixture(){
 const pair=await crypto.subtle.generateKey('Ed25519',true,['sign','verify']);
 const key={kid:'test-only',alg:'Ed25519',publicKey:pair.publicKey,validFrom:new Date(now-1000).toISOString(),validUntil:new Date(now+1000).toISOString(),state:'active'};
 const counters={approval:0,commit:0,read:0,sign:0};
 const receipts=new Map(),claimed=new Set();
 // This fixture has one synchronous atomic section; NOT a provider or DB proof.
 const store={commitAuthorization:async({receipt,claim})=>{counters.commit++;
  if(claim&&claimed.has(claim.nonce))return 'replay';
  if(claim)claimed.add(claim.nonce);
  receipts.set(receipt.payload.receiptId,receipt);return 'stored';},
  readAuthorization:async id=>{counters.read++;return receipts.get(id)??null}};
 const deps={now:()=>now,verifyApproval:async()=>{counters.approval++;return approval;},sign:async p=>{counters.sign++;return signDecisionReceipt(p,key,pair.privateKey,now)},registry:{resolve:async()=>key},store};
 return {deps,counters,receipts,claimed};
}
const blocked=(r,reason)=>{assert.equal(r.decision.allowed,false);assert.equal(r.decision.reason,reason);assert.equal(r.authorizationRecorded,false);assert.equal(r.executionAuthorized,false);assert.equal(Object.hasOwn(r,'authorizationReceiptId'),false)};
test('private unauthenticated or mismatched tenant never touches approval or receipt store',async()=>{
 const f=await fixture();
 blocked(await authorize({...context,identity:{state:'missing'}},'test-system',f.deps),'AUTH_REQUIRED');
 blocked(await authorize({...context,resource:{...context.resource,resourceTenantId:'tenant-b'}},'test-system',f.deps),'TENANT_MISMATCH');
 assert.deepEqual(f.counters,{approval:0,commit:0,read:0,sign:0});
});
test('unentitled and missing route evidence after approval lookup do not claim',async()=>{
 const f=await fixture();
 blocked(await authorize({...context,entitlement:{state:'missing'}},'test-system',f.deps),'ENTITLEMENT_REQUIRED');
 blocked(await authorize({...context,routeEvidence:{state:'missing'}},'test-system',f.deps),'INSUFFICIENT_ROUTE_EVIDENCE');
 assert.equal(f.counters.approval,2);assert.equal(f.counters.commit,0);assert.equal(f.counters.sign,0);
});
test('caller approval ignored; invalid scope or nonce and expired approval fail closed',async()=>{
 const f=await fixture();
 for(const a of [null,{...approval,tenantId:'tenant-b'},{...approval,resourceId:'other'},{...approval,expiresAt:now},{...approval,nonce:''},{...approval,approvedAt:now+1}]){
  blocked(await authorize(context,'test-system',{...f.deps,verifyApproval:async()=>a}),'APPROVAL_REQUIRED');
 }
 assert.equal(f.counters.commit,0);
});
test('real signed receipt must be durably recorded and read back, never execution authority',async()=>{
 const f=await fixture();const r=await authorize(context,'test-system',f.deps);
 assert.equal(r.decision.allowed,true);assert.equal(r.authorizationRecorded,true);assert.equal(r.executionAuthorized,false);
 assert.equal(r.decision.executionAuthorized,false);assert.equal(f.counters.commit,1);assert.equal(f.counters.read,1);
 assert.equal(f.receipts.get(r.authorizationReceiptId).payload.tenantId,'tenant-a');
});
test('100 overlapping authorizations: fixture atomic claim single winner',async()=>{
 const f=await fixture();const results=await Promise.all(Array.from({length:100},()=>authorize(context,'test-system',f.deps)));
 assert.equal(results.filter(r=>r.authorizationRecorded).length,1);
 assert.equal(results.filter(r=>r.decision.reason==='APPROVAL_REPLAY').length,99);
 assert.equal(f.receipts.size,1);assert.equal(f.claimed.size,1);
});
test('failed persistence or corrupt readback cannot return an allowed result',async()=>{
 const f=await fixture();
 blocked(await authorize(context,'test-system',{...f.deps,store:{...f.deps.store,commitAuthorization:async()=>{throw Error('fixture down')}}}),'AUTHORIZATION_PERSISTENCE_FAILED');
 blocked(await authorize(context,'test-system',{...f.deps,store:{commitAuthorization:async()=> 'stored',readAuthorization:async()=>null}}),'AUTHORIZATION_PERSISTENCE_FAILED');
});
test('unverified signature never touches atomic claim or persistence',async()=>{
 const f=await fixture();
 blocked(await authorize(context,'test-system',{...f.deps,sign:async p=>({ok:true,receipt:{payload:p,kid:'test-only',alg:'Ed25519',signature:'bad'},executionAuthorized:false})}),'RECEIPT_VERIFICATION_FAILED');
 assert.equal(f.counters.commit,0);
});
test('ordinary non-policy path does not verify or claim approval but still reads receipt',async()=>{
 const f=await fixture();const r=await authorize({...context,route:{...route,policyChange:false}},'test-system',f.deps);
 assert.equal(r.authorizationRecorded,true);assert.equal(f.counters.approval,0);assert.equal(f.claimed.size,0);assert.equal(f.counters.read,1);
});
test('lookup mutation cannot alter the independently copied decision context',async()=>{
 const f=await fixture();
 const result=await authorize(context,'test-system',{...f.deps,verifyApproval:async c=>{c.resource.tenantId='malicious-change';return approval}});
 assert.equal(result.authorizationRecorded,true);assert.equal(f.receipts.get(result.authorizationReceiptId).payload.tenantId,'tenant-a');
});

test('eligibility expiring during signing blocks before atomic store',async()=>{
 const f=await fixture();let time=now;
 const expired={...context,identity:{...identity,expiresAt:now+1}};
 const sign=async p=>{const signed=await f.deps.sign(p);time=now+2;return signed};
 blocked(await authorize(expired,'test-system',{...f.deps,now:()=>time,sign}),'AUTH_REQUIRED');
 assert.equal(f.counters.commit,0);
});
test('unavailable trusted clock fails closed before any store or lookup',async()=>{
 const f=await fixture();
 blocked(await authorize(context,'test-system',{...f.deps,now:()=>{throw Error('clock unavailable')}}),'INVALID_CONTEXT');
 assert.deepEqual(f.counters,{approval:0,commit:0,read:0,sign:0});
});
test('public read has positive global route scope and still requires receipt before allow',async()=>{
 const f=await fixture();const pub={...route,exposure:'public-read',requiresPayment:false,policyChange:false};
 const x={...context,route:pub,routeEvidence:{...context.routeEvidence,method:'GET'},method:'GET',resource:{state:'public-global',routeId:pub.id,configDigest:pub.configDigest,expiresAt:now+1000},identity:{state:'missing'},entitlement:{state:'missing'},approval:{state:'missing'},action:'public.read'};
 blocked(await authorize({...x,routeEvidence:{state:'missing'}},'test-system',f.deps),'INSUFFICIENT_ROUTE_EVIDENCE');
 const r=await authorize(x,'test-system',f.deps);assert.equal(r.authorizationRecorded,true);assert.equal(f.receipts.get(r.authorizationReceiptId).payload.tenantId,'public-global');assert.equal(r.executionAuthorized,false);assert.equal(f.counters.approval,0);
});
