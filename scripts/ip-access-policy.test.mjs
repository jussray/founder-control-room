import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateManagedAccess, planManagedControl, planGlobalControl, planProjectControl, evaluateSelectiveExecutionHold } from '../src/ip-protection/access-policy.ts';
const now='2026-12-23T08:00:00.000Z';
const hash='a'.repeat(64);
const grant={id:'grant-01',tenantId:'tenant-a',projectId:'project-a',assetId:'asset-a',recipientId:'recipient-a',licenseId:'license-a',artifactDigest:hash,authority:'fcr-mediated',state:'active',version:3,expiresAt:'2027-01-01T00:00:00.000Z'};
const global={tenantId:'tenant-a',mode:'enabled',version:4,projects:{'project-a':{mode:'enabled',version:2}}};
const license={id:'license-a',tenantId:'tenant-a',projectId:'project-a',assetId:'asset-a',artifactDigest:hash,state:'verified',expiresAt:'2027-01-01T00:00:00.000Z'};
const request={tenantId:'tenant-a',projectId:'project-a',assetId:'asset-a',recipientId:'recipient-a',artifactDigest:hash,now};
const access=(g=grant,c=global,l=license,r=request)=>evaluateManagedAccess(g,c,l,r);
test('only exact current FCR-mediated grant and license allows policy use',()=>assert.deepEqual(access(),{allowed:true,reason:'eligible'}));
test('global stop denies all scoped grants; absent or malformed control fails closed',()=>{
 assert.equal(access(grant,{...global,mode:'disabled'}).allowed,false); assert.equal(evaluateManagedAccess(grant,undefined,license,request).allowed,false);assert.equal(access(grant,{...global,mode:'bogus'}).allowed,false);
});
test('wrong tenant/project/asset/recipient/source digest cannot use grant',()=>{for(const [k,v] of Object.entries({tenantId:'tenant-b',projectId:'project-b',assetId:'asset-b',recipientId:'recipient-b',artifactDigest:'b'.repeat(64)})){assert.equal(access(grant,global,license,{...request,[k]:v}).allowed,false,k)}});
test('unverified/expired/mismatched license and malformed timestamps fail closed',()=>{for(const l of [{...license,state:'unknown'},{...license,projectId:'wrong-project'},{...license,expiresAt:now},{...license,expiresAt:'bad'},{...license,artifactDigest:'b'.repeat(64)}])assert.equal(access(grant,global,l).allowed,false);assert.equal(access({...grant,expiresAt:'bad'}).allowed,false)});
test('independent copies are observation only and cannot be revoked by FCR',()=>{const copy={...grant,authority:'independent-copy'};assert.equal(access(copy).reason,'observe_only');assert.equal(planManagedControl(copy,global,license,{...request,operation:'revoke',expectedVersion:3,expectedGlobalVersion:4,expectedProjectVersion:2}).eligible,false)});
test('revoke exact current grant creates a non-authorizing proposal',()=>{const p=planManagedControl(grant,global,license,{...request,operation:'revoke',expectedVersion:3,expectedGlobalVersion:4,expectedProjectVersion:2});assert.equal(p.eligible,true);assert.equal(p.authorizesExecution,false);assert.equal(p.target.state,'revoked');assert.equal(p.target.version,4);assert.match(p.payloadDigest,/^[a-f0-9]{64}$/)});
test('restore is blocked during global hold, stale version or unverified license',()=>{const g={...grant,state:'revoked'};const q={...request,operation:'restore',expectedVersion:3,expectedGlobalVersion:4,expectedProjectVersion:2};assert.equal(planManagedControl(g,{...global,mode:'disabled'},license,q).eligible,false);assert.equal(planManagedControl(g,global,license,{...q,expectedVersion:2}).eligible,false);assert.equal(planManagedControl(g,global,{...license,state:'unknown'},q).eligible,false);assert.equal(planManagedControl(g,global,license,q).eligible,true)});
test('control digest binds exact target, old/new state, and global revision',()=>{const q={...request,operation:'revoke',expectedVersion:3,expectedGlobalVersion:4,expectedProjectVersion:2};const a=planManagedControl(grant,global,license,q);const b=planManagedControl({...grant,version:4},{...global,version:5},license,{...q,expectedVersion:4,expectedGlobalVersion:5,expectedProjectVersion:2});assert.notEqual(a.payloadDigest,b.payloadDigest);assert.equal(planManagedControl(grant,global,license,{...q,operation:'destroy'}).eligible,false)});

test('project barrier and pending reservations fail closed',()=>{assert.equal(access(grant,{...global,projects:{}}).allowed,false);assert.equal(access(grant,{...global,projects:{'project-a':{mode:'disabled',version:2}}}).reason,'project_disabled');assert.equal(access({...grant,pendingEventId:'event-1'}).allowed,false);});
test('global pause only changes tenant barrier; resume never changes a revoked grant',()=>{const p=planGlobalControl(global,{tenantId:'tenant-a',operation:'pause',expectedVersion:4,now});assert.equal(p.eligible,true);assert.equal(p.target.mode,'disabled');assert.equal(p.authorizesExecution,false);assert.equal(access({...grant,state:'revoked'},global).allowed,false);});

test('project pause proposal is bound only to the selected project, global pause denies resume',()=>{const q={tenantId:'tenant-a',projectId:'project-a',operation:'pause',expectedGlobalVersion:4,expectedProjectVersion:2,now};const c={...global,projects:{...global.projects,'project-b':{mode:'enabled',version:1}}};const p=planProjectControl(c,q);assert.equal(p.eligible,true);assert.deepEqual(p.target,{tenantId:'tenant-a',projectId:'project-a',mode:'disabled',version:3});assert.equal(p.authorizesExecution,false);assert.equal(c.projects['project-b'].mode,'enabled');assert.equal(planProjectControl({...c,mode:'disabled'}, {...q,operation:'resume'}).eligible,false);});

const hold={state:'verified',tenantId:'tenant-a',version:7,activationReceiptId:'approval-receipt-1',startedAt:'2026-12-23T08:00:00.000Z',expiresAt:'2026-12-24T08:00:00.000Z'};
const identity={state:'verified',subject:request.recipientId,issuer:'https://auth.example.invalid',tenantId:request.tenantId,role:'member',expiresAt:Date.parse('2027-01-01T00:00:00.000Z')};
const resource={state:'verified',tenantId:request.tenantId,resourceTenantId:request.tenantId,resourceId:request.assetId,expiresAt:identity.expiresAt};
const paid={state:'verified',subject:identity.subject,issuer:identity.issuer,tenantId:identity.tenantId,product:'fcr',environment:'production',expiresAt:identity.expiresAt};
const managed={request,identity,resource,entitlement:{state:'missing'},product:'fcr',environment:'production',hold,grant,global,license};
const selective=(overrides={})=>evaluateSelectiveExecutionHold({...managed,...overrides});
test('selective hold blocks unauthorized external usage without granting execution authority',()=>{
 const d=selective();assert.equal(d.restriction,'deny');assert.equal(d.reason,'external_access_denied');assert.equal(d.executionAuthorized,false);assert.equal(d.durable,false);assert.match(d.receipt,/^[a-f0-9]{64}$/);
});
test('same-tenant verified founder can continue existing gates; foreign or expired founder cannot',()=>{
 const founder={...identity,role:'founder'};assert.equal(selective({identity:founder}).reason,'founder_verified');
 for(const a of [{...founder,tenantId:'tenant-evil'},{...founder,subject:'other'},{...founder,expiresAt:Date.parse(now)}]) assert.equal(selective({identity:a}).restriction,'deny');
 assert.equal(selective({identity:founder,resource:{...resource,resourceTenantId:'tenant-evil'}}).restriction,'deny');
});
test('paid and licensed exact current member continues; payment alone, stale or foreign grant cannot pass',()=>{
 assert.equal(selective({entitlement:paid}).reason,'paid_license_verified');
 for(const a of [{...paid,tenantId:'other'},{...paid,issuer:'forged'},{...paid,subject:'other'},{...paid,product:'other'},{...paid,environment:'preview'},{...paid,expiresAt:Date.parse(now)}])assert.equal(selective({entitlement:a}).restriction,'deny');
 for(const a of [{grant:undefined},{license:{...license,state:'unknown'}},{grant:{...grant,state:'revoked'}},{grant:{...grant,authority:'independent-copy'}},{global:{...global,mode:'disabled'}}])assert.equal(selective({entitlement:paid,...a}).restriction,'deny');
});
test('no inferred founder identity, external unknown fails closed even when hold unavailable',()=>{
 for(const a of [{state:'missing'},{state:'invalid'},{state:'unavailable'},{...identity,role:'admin'}])assert.equal(selective({identity:a,hold:{state:'unavailable'}}).restriction,'deny');
 assert.equal(selective({hold:{state:'unavailable'}}).reason,'hold_unverified');
});
test('24-hour expiry affects supplemental barrier only, no grant is reactivated',()=>{
 const exp=selective({request:{...request,now:hold.expiresAt},grant:{...grant,state:'revoked'}});assert.equal(exp.reason,'hold_expired');assert.equal(exp.executionAuthorized,false);
 assert.equal(evaluateManagedAccess({...grant,state:'revoked'},global,license,{...request,now:hold.expiresAt}).allowed,false);
 assert.equal(selective({hold:{state:'not_configured'}}).reason,'hold_not_configured');
});
test('bad duration, future activation, wrong tenant and missing activation receipt fail closed',()=>{
 for(const a of [{...hold,expiresAt:'2026-12-25T08:00:00.000Z'},{...hold,startedAt:'2026-12-24T08:00:00.000Z',expiresAt:'2026-12-25T08:00:00.000Z'},{...hold,tenantId:'other'},{...hold,activationReceiptId:''}])assert.equal(selective({hold:a}).restriction,'deny');
});
test('receipts distinguish scope, version, decision and time and never convey authority',()=>{
 const a=selective(),b=selective({hold:{...hold,version:8}}),c=selective({entitlement:paid}),d=selective({request:{...request,now:'2026-12-23T08:00:01.000Z'}});
 assert.equal(new Set([a.receipt,b.receipt,c.receipt,d.receipt]).size,4);for(const x of [a,b,c,d]){assert.equal(x.executionAuthorized,false);assert.equal(x.durable,false)}
});
