import {test} from 'vitest';
import assert from 'node:assert/strict';
import {checkManagedIngress, type ManagedIngressDependencies, type VerifiedCredential, type CredentialWitness, type IngressSnapshot} from '../managed-ingress.js';
import type {ManagedGrant, GlobalAccessControl, LicenseWitness} from '../access-policy.js';
const now='2026-12-26T09:00:00.000Z',expiresAt='2027-01-01T00:00:00.000Z',digest='a'.repeat(64);
const scope={tenantId:'tenant',projectId:'project',assetId:'asset',artifactDigest:digest,audience:'fcr-mcp',product:'fcr',environment:'production'};
const grant: ManagedGrant={id:'grant',tenantId:'tenant',projectId:'project',assetId:'asset',artifactDigest:digest,recipientId:'partner',licenseId:'license',authority:'fcr-mediated',state:'active',version:1,expiresAt};
const global: GlobalAccessControl={tenantId:'tenant',mode:'enabled',version:1,projects:{project:{mode:'enabled',version:1}}};
const license: LicenseWitness={id:'license',tenantId:'tenant',projectId:'project',assetId:'asset',artifactDigest:digest,state:'verified',expiresAt};
const principal: VerifiedCredential={...scope,verified:true,grantId:'grant',credentialId:'token-id',recipientId:'partner',expiresAt};
const credential: CredentialWitness={...principal,active:true};
const selective:IngressSnapshot['selective']={
  identity:{state:'verified',subject:'partner',issuer:'https://test.invalid',role:'member',tenantId:'tenant',expiresAt:Date.parse(expiresAt)},
  resource:{state:'verified',tenantId:'tenant',resourceTenantId:'tenant',resourceId:'asset',expiresAt:Date.parse(expiresAt)},
  entitlement:{state:'missing'},hold:{state:'not_configured'},
};
// Fault injection deliberately models even malformed responses from trusted adapters;
// preserve every original denial case without widening the production contract.
function fixture(cred: unknown=principal,snapshot: unknown={grant,global,license}){
  let reads=0;
  const deps: ManagedIngressDependencies={
    resolveCredential:async()=>cred as VerifiedCredential | undefined,
    readFreshSnapshot:async()=>{reads++;return (snapshot ? {credential,selective,...(snapshot as object)}:snapshot) as IngressSnapshot | undefined},
    now:()=>now,
  };
  return {deps,reads:()=>reads};
}
test('allow only fresh exact mediated authorization, read again on every call',async()=>{const f=fixture();const a=await checkManagedIngress('opaque',scope,f.deps);assert.equal(a.allowed,true);assert.equal(a.reason,'eligible');assert.match('selectiveReceipt' in a?a.selectiveReceipt??'':'',/^[a-f0-9]{64}$/);assert.equal((await checkManagedIngress('opaque',scope,f.deps)).allowed,true);assert.equal(f.reads(),2)});
test('invalid credential and target mismatch deny before policy read',async()=>{for(const p of [null,{...principal,verified:false},{...principal,tenantId:'other'},{...principal,projectId:'other'},{...principal,assetId:'other'},{...principal,audience:'other'},{...principal,artifactDigest:'b'.repeat(64)},{...principal,expiresAt:now},{...principal,expiresAt:'bad'}]){const f=fixture(p);assert.equal((await checkManagedIngress({recipientId:'spoof'},scope,f.deps)).allowed,false);assert.equal(f.reads(),0)}});
test('master and repo pause, recipient/grant mismatch, inactive, pending, license and independent copy deny',async()=>{for(const snap of [{grant,global:{...global,mode:'disabled'},license},{grant,global:{...global,projects:{}},license},{grant,global:{...global,projects:{project:{mode:'disabled',version:2}}},license},{grant:{...grant,recipientId:'other'},global,license},{grant:{...grant,id:'different'},global,license},{grant:{...grant,state:'revoked'},global,license},{grant:{...grant,state:'suspended'},global,license},{grant:{...grant,pendingEventId:'pending'},global,license},{grant:{...grant,expiresAt:now},global,license},{grant,global,license:{...license,state:'withdrawn'}},{grant:{...grant,authority:'independent-copy'},global,license},null]){const f=fixture(principal,snap);assert.equal((await checkManagedIngress('opaque',scope,f.deps)).allowed,false)}});
test('pause is observed on next request, not served stale from cache',async()=>{let state=global;const f=fixture();f.deps.readFreshSnapshot=async()=>({grant,global:state,license,credential,selective});assert.equal((await checkManagedIngress('opaque',scope,f.deps)).allowed,true);state={...global,mode:'disabled',version:2};assert.deepEqual(await checkManagedIngress('opaque',scope,f.deps),{allowed:false,reason:'global_disabled'})});
test('unknown policy, adapter failure, timeout, or credential expiry during read deny',async()=>{const f=fixture();f.deps.readFreshSnapshot=async()=>{throw Error('private detail')};assert.deepEqual(await checkManagedIngress('opaque',scope,f.deps),{allowed:false,reason:'policy_unavailable'});const g=fixture();g.deps.resolveCredential=async()=>new Promise(()=>{});const t=Date.now();assert.deepEqual(await checkManagedIngress('opaque',scope,g.deps),{allowed:false,reason:'policy_unavailable'});assert.ok(Date.now()-t<2500);let n=0;const h=fixture();h.deps.now=()=>n++?expiresAt:now;assert.equal((await checkManagedIngress('opaque',scope,h.deps)).reason,'credential_expired')});

test('fresh credential witness required even if grant still active',async()=>{for(const c of [undefined,{...credential,active:false},{...credential,credentialId:'other'},{...credential,recipientId:'other'},{...credential,audience:'other'},{...credential,expiresAt:now}]){const f=fixture();f.deps.readFreshSnapshot=async()=>({grant,global,license,credential:c,selective} as unknown as IngressSnapshot);assert.equal((await checkManagedIngress('opaque',scope,f.deps)).allowed,false)} });
function delayed<Args extends unknown[], Result>(original: (...args: Args)=>Promise<Result>): (...args: Args)=>Promise<Result>{
  return async (...args: Args)=>{const end=performance.now()+1100;while(performance.now()<end){} return original(...args)};
}
test('synchronously blocked resolver or snapshot cannot allow after monotonic deadline',async()=>{for(const key of ['resolveCredential','readFreshSnapshot'] as const){const f=fixture();if(key==='resolveCredential')f.deps.resolveCredential=delayed(f.deps.resolveCredential);else f.deps.readFreshSnapshot=delayed(f.deps.readFreshSnapshot);assert.deepEqual(await checkManagedIngress('opaque',scope,f.deps),{allowed:false,reason:'policy_unavailable'})}});

const activeHold={state:'verified' as const,tenantId:'tenant',version:1,activationReceiptId:'founder-receipt',startedAt:now,expiresAt:'2026-12-27T09:00:00.000Z'};
const paid={state:'verified' as const,subject:'partner',issuer:'https://test.invalid',tenantId:'tenant',product:'fcr',environment:'production',expiresAt:Date.parse(expiresAt)};
test('managed ingress applies selective deny, never widens base grant authority',async()=>{
 const denied=fixture(principal,{grant,global,license,selective:{...selective,hold:activeHold}});
 const d=await checkManagedIngress('opaque',scope,denied.deps);assert.equal(d.allowed,false);assert.equal(d.reason,'selective_execution_denied');assert.match('selectiveReceipt' in d?d.selectiveReceipt??'':'',/^[a-f0-9]{64}$/);
 const allowed=fixture(principal,{grant,global,license,selective:{...selective,hold:activeHold,entitlement:paid}});
 assert.equal((await checkManagedIngress('opaque',scope,allowed.deps)).allowed,true);
 const revoked=fixture(principal,{grant:{...grant,state:'revoked'},global,license,selective:{...selective,hold:activeHold,entitlement:paid}});
 assert.equal((await checkManagedIngress('opaque',scope,revoked.deps)).allowed,false);
 const founderRevoked=fixture(principal,{grant:{...grant,state:'revoked'},global,license,selective:{...selective,identity:{...selective.identity,role:'founder'},hold:activeHold}});
 assert.equal((await checkManagedIngress('opaque',scope,founderRevoked.deps)).allowed,false);
});
test('missing trusted selective snapshot and wrong product/environment credential fail closed',async()=>{
 for(const bad of [undefined,{...selective,hold:undefined}]){
   const f=fixture(principal,{grant,global,license,selective:bad});
   assert.deepEqual(await checkManagedIngress('opaque',scope,f.deps),{allowed:false,reason:'policy_unavailable'});
 }
 for(const p of [{...principal,product:'different'},{...principal,environment:'preview'}]){
   assert.equal((await checkManagedIngress('opaque',scope,fixture(p).deps)).allowed,false);
 }
});
test('exact 24h boundary removes supplemental denial only, revoked base remains denied',async()=>{
 const f=fixture(principal,{grant,global,license,selective:{...selective,hold:activeHold}});
 f.deps.now=()=>activeHold.expiresAt;assert.equal((await checkManagedIngress('opaque',scope,f.deps)).allowed,true);
 const g=fixture(principal,{grant:{...grant,state:'revoked'},global,license,selective:{...selective,hold:activeHold}});
 g.deps.now=()=>activeHold.expiresAt;assert.equal((await checkManagedIngress('opaque',scope,g.deps)).allowed,false);
});
