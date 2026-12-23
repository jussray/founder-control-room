import {test} from "vitest";
import assert from "node:assert/strict";
import {evaluate} from "./future-you-me.js";
const now=1700000000000, digest="a".repeat(64);
const route={id:"protected-read",configDigest:digest,exposure:"authenticated",product:"cyber-os",environment:"staging",requiresPayment:false,policyChange:false,requiresSecurityProof:false,requiredRole:"member",approvalRole:"founder"};
const identity={state:"verified",subject:"synthetic-member",issuer:"test-issuer",tenantId:"tenant-a",role:"founder",expiresAt:now+100};
const entitlement={state:"verified",subject:identity.subject,issuer:identity.issuer,tenantId:"tenant-a",product:route.product,environment:route.environment,expiresAt:now+100};
const approval={state:"verified",approverSubject:"synthetic-approver",approverIssuer:"test-issuer",role:"founder",actorSubject:identity.subject,actorIssuer:identity.issuer,tenantId:"tenant-a",resourceId:"resource-a",action:"policy:update",digest,environment:route.environment,expiresAt:now+100,revoked:false};
const context={route,routeEvidence:{state:"verified",routeId:route.id,configDigest:digest,method:"GET",environment:route.environment,verifiedAt:now-10,expiresAt:now+100},resource:{state:"verified",tenantId:"tenant-a",resourceTenantId:"tenant-a",resourceId:"resource-a",expiresAt:now+100},identity,entitlement,approval,securityEvidence:{state:"unknown"},method:"GET",action:"policy:update",requestDigest:digest,now};
const run=(c={})=>evaluate({...context,routeEvidence:{...context.routeEvidence,method:c.method??context.method},resource:c.route?.exposure==="public-read"?{state:"public-global",routeId:route.id,configDigest:digest,expiresAt:now+100}:context.resource,...c},()=> "synthetic-receipt");
const deny=(c,status,reason)=>{const d=run(c);assert.equal(d.allowed,false);assert.equal(d.status,status);assert.equal(d.reason,reason);assert.equal(d.executionAuthorized,false)};
test("ordinary verified authenticated access",()=>{assert.equal(run().allowed,true);assert.equal(run().durable,false);assert.equal(run().executionAuthorized,false)});
test("unknown route fails closed",()=>deny({route:null},404,"UNKNOWN_ROUTE"));
test("public GET and HEAD allow; unsafe method refuses",()=>{for(const method of ["GET","HEAD"])assert.equal(run({route:{...route,exposure:"public-read"},method,identity:{state:"missing"}}).allowed,true);deny({route:{...route,exposure:"public-read"},method:"POST"},405,"PUBLIC_READ_ONLY")});
test("paid or policy-changing public routes fail closed even with good proofs",()=>{for(const r of [{requiresPayment:true},{policyChange:true},{requiredRole:"founder"}])deny({route:{...route,exposure:"public-read",...r}},403,"CONFLICTING_PUBLIC_POLICY")});
test("identity invalid, absent, expired, unavailable",()=>{for(const state of ["missing","invalid"])deny({identity:{state}},401,"AUTH_REQUIRED");deny({identity:{...identity,expiresAt:now}},401,"AUTH_REQUIRED");deny({identity:{state:"unavailable"}},503,"IDENTITY_UNAVAILABLE")});
test("insufficient and unknown roles cannot authorize",()=>{deny({route:{...route,requiredRole:"founder"},identity:{...identity,role:"member"}},403,"ROLE_REQUIRED");deny({identity:{...identity,role:"toString"}},401,"AUTH_REQUIRED")});
test("paid entitlement requires exact subject issuer product environment and expiry",()=>{const r={...route,requiresPayment:true};assert.equal(run({route:r}).allowed,true);for(const e of [{subject:"other"},{issuer:"other"},{product:"other"},{environment:"production"},{expiresAt:now}])deny({route:r,entitlement:{...entitlement,...e}},403,"ENTITLEMENT_REQUIRED");deny({route:r,entitlement:{state:"unavailable"}},503,"ENTITLEMENT_UNAVAILABLE")});
test("policy action requires exact nonrevoked approval with authorized role",()=>{const r={...route,policyChange:true};assert.equal(run({route:r}).allowed,true);for(const a of [{actorSubject:"other"},{actorIssuer:"other"},{action:"other"},{digest:"b".repeat(64)},{environment:"production"},{expiresAt:now},{role:"operator"},{revoked:true}])deny({route:r,approval:{...approval,...a}},403,"APPROVAL_REQUIRED");deny({route:r,approval:{state:"unavailable"}},503,"APPROVAL_UNAVAILABLE");deny({route:r,requestDigest:""},403,"APPROVAL_REQUIRED")});
test("approval is not entitlement; entitlement is not approval",()=>{let r={...route,policyChange:true,requiresPayment:true};deny({route:r,entitlement:{state:"missing"}},403,"ENTITLEMENT_REQUIRED");deny({route:r,approval:{state:"missing"}},403,"APPROVAL_REQUIRED")});
test("malformed data and receipt non-authority",()=>{deny({now:NaN},403,"INVALID_CONTEXT");deny({route:{...route,requiresPayment:"false"}},403,"INVALID_ROUTE_POLICY");assert.equal(run().receipt,"synthetic-receipt");assert.equal(run().version,"7.1.0");assert.equal(run().timestamp,new Date(now).toISOString())});
test("all 64 legacy boolean combinations: no paid or policy bypass",()=>{
 for(let x=0;x<64;x++){
  const [pub,auth,entitled,payment,change,approved]=Array.from({length:6},(_,i)=>Boolean(x&(1<<i)));
  const d=run({route:{...route,exposure:pub?"public-read":"authenticated",requiresPayment:payment,policyChange:change},identity:auth?identity:{state:"missing"},entitlement:entitled?entitlement:{state:"missing"},approval:approved?approval:{state:"missing"}});
  const expected=pub?(!payment&&!change):(auth&&(!payment||entitled)&&(!change||approved));
  assert.equal(d.allowed,expected,JSON.stringify({pub,auth,entitled,payment,change,approved}));
 }
});
test("portable JSON conformance fixtures match independent truth table",async()=>{
 const {readFile}=await import("node:fs/promises");
 const fixture=JSON.parse(await readFile(new URL("./fixtures/legacy-boolean-conformance-v6.json",import.meta.url),"utf8"));
 assert.equal(fixture.synthetic,true);assert.equal(fixture.cases.length,64);assert.equal(new Set(fixture.cases.map(c=>c.id)).size,64);
 for(const c of fixture.cases){const {publicRoute,authenticated,entitled,requiresPayment,policyChange,humanApproved}=c.input;const d=run({route:{...route,exposure:publicRoute?"public-read":"authenticated",requiresPayment,policyChange},identity:authenticated?identity:{state:"missing"},entitlement:entitled?entitlement:{state:"missing"},approval:humanApproved?approval:{state:"missing"}});assert.equal(d.allowed,c.expectedAllowed,c.id)}
});

test("known secret exposure blocks all route types and all approvals",()=>{
 for(const exposure of ["public-read","authenticated"])deny({route:{...route,exposure},securityEvidence:{state:"secret-exposed"}},403,"EXPOSED_SECRET");
 deny({route:{...route,policyChange:true,requiresPayment:true},securityEvidence:{state:"secret-exposed"}},403,"EXPOSED_SECRET");
});
test("security verdict requires scoped positive verified clearance when selected",()=>{
 const r={...route,requiresSecurityProof:true};
 const proof={state:"verified-clear",secretExposure:false,receiptId:"synthetic-proof",digest,tenantId:"tenant-a",resourceId:"resource-a",environment:route.environment,expiresAt:now+100};
 assert.equal(run({route:r,securityEvidence:proof}).allowed,true);
 for(const p of [{state:"unknown"},{...proof,receiptId:""},{...proof,digest:"b".repeat(64)},{...proof,environment:"production"},{...proof,expiresAt:now}])deny({route:r,securityEvidence:p},403,"SECURITY_EVIDENCE_REQUIRED");
 deny({route:r,securityEvidence:{...proof,secretExposure:true}},403,"EXPOSED_SECRET");
 deny({route:{...route,exposure:"public-read"},securityEvidence:{...proof,secretExposure:true}},403,"EXPOSED_SECRET");
 deny({route:r,securityEvidence:{state:"unavailable"}},503,"SECURITY_EVIDENCE_UNAVAILABLE");
 deny({route:r,securityEvidence:{state:"blocked"}},403,"SECURITY_BLOCKED");
 deny({route:{...r,exposure:"public-read"},securityEvidence:proof},403,"CONFLICTING_PUBLIC_POLICY");
});

test("all routes including public require positive current registry proof",()=>{
 const r={...route,exposure:"public-read"};
 for(const routeEvidence of [{state:"missing"},{...context.routeEvidence,routeId:"other"},{...context.routeEvidence,configDigest:"b".repeat(64)},{...context.routeEvidence,method:"POST"},{...context.routeEvidence,environment:"production"},{...context.routeEvidence,verifiedAt:now+1},{...context.routeEvidence,verifiedAt:now-300001},{...context.routeEvidence,expiresAt:now}])deny({route:r,routeEvidence},403,"INSUFFICIENT_ROUTE_EVIDENCE");
 deny({route:r,routeEvidence:{state:"unavailable"}},503,"ROUTE_EVIDENCE_UNAVAILABLE");
 deny({route:r,resource:{state:"missing"}},403,"PUBLIC_RESOURCE_SCOPE_REQUIRED");
 deny({route:r,resource:context.resource},403,"PUBLIC_RESOURCE_SCOPE_REQUIRED");
 assert.equal(run({route:r,identity:{state:"missing"}}).allowed,true);
});
test("tenant identity and resource ownership are mandatory and bound",()=>{
 deny({resource:{state:"missing"}},403,"RESOURCE_OWNERSHIP_REQUIRED");
 deny({resource:{state:"unavailable"}},503,"RESOURCE_OWNERSHIP_UNAVAILABLE");
 deny({resource:{...context.resource,resourceTenantId:"tenant-b"}},403,"TENANT_MISMATCH");
 deny({identity:{...identity,tenantId:"tenant-b"}},403,"TENANT_MISMATCH");
 deny({route:{...route,requiresPayment:true},entitlement:{...entitlement,tenantId:"tenant-b"}},403,"ENTITLEMENT_REQUIRED");
 deny({route:{...route,policyChange:true},approval:{...approval,tenantId:"tenant-b"}},403,"APPROVAL_REQUIRED");
 deny({route:{...route,policyChange:true},approval:{...approval,resourceId:"resource-b"}},403,"APPROVAL_REQUIRED");
});
test("malformed context and security status deny",()=>{
 for(const c of [null,"str",[],42])assert.equal(evaluate(c,()=> "synthetic-receipt").reason,"INVALID_CONTEXT");
 deny({securityEvidence:{state:"fake-clear"}},403,"INVALID_SECURITY_EVIDENCE");
});
test("portable V7 evidence and tenant fixtures",async()=>{
 const {readFile}=await import("node:fs/promises");
 const f=JSON.parse(await readFile(new URL("./fixtures/v7-boundary-conformance.json",import.meta.url),"utf8"));
 assert.equal(f.synthetic,true);
 for(const c of f.cases){const d=run(c.patch);assert.deepEqual({allowed:d.allowed,status:d.status,reason:d.reason},c.expected,c.name)}
});

test("authentication precedes missing route proof, approval before payment, evidence last",()=>{
 const r={...route,requiresPayment:true,policyChange:true};
 deny({route:r,identity:{state:"missing"},routeEvidence:{state:"missing"},approval:{state:"missing"},entitlement:{state:"missing"}},401,"AUTH_REQUIRED");
 deny({route:r,approval:{state:"missing"},entitlement:{state:"missing"},routeEvidence:{state:"missing"}},403,"APPROVAL_REQUIRED");
 deny({route:r,entitlement:{state:"missing"},routeEvidence:{state:"missing"}},403,"ENTITLEMENT_REQUIRED");
 deny({route:r,routeEvidence:{state:"missing"}},403,"INSUFFICIENT_ROUTE_EVIDENCE");
 assert.equal(evaluate({securityEvidence:{state:"secret-exposed"}},()=>"synthetic-receipt").reason,"EXPOSED_SECRET");
});

test("7.1.0: private auth wins over approval/payment; public policy change never bypasses approval",()=>{
 const r={...route,requiresPayment:true};
 deny({route:r,identity:{state:"missing"},entitlement:{state:"missing"}},401,"AUTH_REQUIRED");
 deny({route:{...route,policyChange:true},identity:{state:"missing"},approval:{state:"missing"}},401,"AUTH_REQUIRED");
 deny({route:{...route,policyChange:true},approval:{state:"missing"}},403,"APPROVAL_REQUIRED");
 deny({route:r,entitlement:{state:"missing"}},403,"ENTITLEMENT_REQUIRED");
 deny({route:{...route,exposure:"public-read",policyChange:true},approval:{state:"missing"}},403,"APPROVAL_REQUIRED");
 deny({route:{...route,exposure:"public-read",policyChange:true}},403,"CONFLICTING_PUBLIC_POLICY");
 assert.equal(run({route:{...route,exposure:"public-read"},identity:{state:"missing"}}).allowed,true);
});
