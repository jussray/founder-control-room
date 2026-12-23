import {describe,it,expect} from 'vitest';
import {recognizeFounderIdentity,type AliasRecord,type VerifiedAlias,type RecognitionDependencies} from '../founderIdentityRecognition.js';
const now=100000;
const scope={issuer:'https://fixture.invalid/auth/v1',clientId:'client-1',subject:'alias-1',tenantId:'tenant-a',product:'chief' as const};
const alias:VerifiedAlias={...scope,state:'verified',audience:'chief-recognition',purpose:'recognition',issuedAt:now-1000,expiresAt:now+1000,revoked:false,assurance:'mfa'};
const row:AliasRecord={...scope,bindingId:'binding-1',version:1,canonicalIssuer:'https://fcr-fixture.invalid/auth/v1',canonicalSubject:'founder-1',approvedReceiptId:'approval-1',validFrom:now-10000,validUntil:now+5000,revokedAt:null};
const token=Symbol('fixture proof');
const input={product:'chief' as const,audience:'chief-recognition',evidence:token};
function deps(extra:Partial<RecognitionDependencies>={},verified:VerifiedAlias|null=alias,links:readonly AliasRecord[]=[row]):RecognitionDependencies{return{
 verify:async evidence=>evidence===token?verified:null,
 lookup:async()=>links,verifyBindingApproval:async()=>true,
 readCanonicalFounder:async()=>({issuer:row.canonicalIssuer,subject:row.canonicalSubject,tenantId:row.tenantId,active:true}),
 now:()=>now,...extra};}
describe('founder recognition (non-authorizing)',()=>{
 it('maps trusted exact scope to canonical founder without role or entitlement',async()=>{
  const r=await recognizeFounderIdentity(input,deps());
  expect(r).toMatchObject({recognized:true,bindingId:row.bindingId,expiresAt:now+1000,canonical:{subject:'founder-1',tenantId:'tenant-a'},authorizationGranted:false,entitlementGranted:false});
 });
 it('rejects raw email/claims and unverified identities',async()=>{
  expect((await recognizeFounderIdentity({...input,evidence:{email:'fixture@example.invalid',role:'founder'}},deps())).recognized).toBe(false);
  expect((await recognizeFounderIdentity(input,deps({},null))).recognized).toBe(false);
 });
 it('rejects wrong issuer, client, subject, tenant, requested product, audience, purpose and MFA',async()=>{
  for(const a of [{issuer:'https://other.invalid'},{clientId:'other'},{subject:'other'},{tenantId:'other'},{product:'promptos'},{audience:'other'},{purpose:'session'},{assurance:'none'},{revoked:true}]){
   expect((await recognizeFounderIdentity(input,deps({}, {...alias,...a} as VerifiedAlias))).recognized).toBe(false);
  }
 });
 it('rejects expired, future and overlong proof; revoked, missing, duplicate and stale link',async()=>{
  for(const a of [{issuedAt:now+1},{expiresAt:now},{expiresAt:now+300001}])expect((await recognizeFounderIdentity(input,deps({}, {...alias,...a}))).recognized).toBe(false);
  for(const links of [[],[row,row],[{...row,revokedAt:now}],[{...row,validUntil:now}],[{...row,validFrom:now+1}],[{...row,approvedReceiptId:''}]])expect((await recognizeFounderIdentity(input,deps({},alias,links))).recognized).toBe(false);
 });
 it('requires independent enrollment approval and currently active canonical identity',async()=>{
  for(const extra of [{verifyBindingApproval:async()=>false},{readCanonicalFounder:async()=>null},{readCanonicalFounder:async()=>({issuer:row.canonicalIssuer,subject:'other',tenantId:row.tenantId,active:true as const})}])expect((await recognizeFounderIdentity(input,deps(extra))).recognized).toBe(false);
 });
 it('rejects alias change after initial read and proof expiry before return',async()=>{
  let count=0;expect((await recognizeFounderIdentity(input,deps({lookup:async()=>[++count===1?row:{...row,version:2}]}))).recognized).toBe(false);
  let t=now;expect((await recognizeFounderIdentity(input,deps({now:()=>t,verifyBindingApproval:async()=>{t=now+1000;return true;}}))).recognized).toBe(false);
 });
 it('provider/store errors fail closed without disclosing details',async()=>{
  const result=await recognizeFounderIdentity(input,deps({lookup:async()=>{throw Error('private fixture');}}));
  expect(result).toEqual({recognized:false,reason:'unavailable',authorizationGranted:false,entitlementGranted:false});
 });
});
