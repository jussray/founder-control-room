import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createEngineeringGrantHostAdapter,EngineeringGrantDenied,ENGINEERING_OWNER_ID} from '../../src/authority/engineeringGrantHostAdapter.ts';

const target=Object.freeze({owner_login:'jussray',owner_id:286642846,repository:'jussray/synthetic-fixture',repository_id:1000,
 head_sha:'a'.repeat(40),action:'collect_test_evidence',purpose:'jussco_engineering',capability_id:'local-engineering'});
const scope=(id='b'.repeat(32),changes={})=>({...target,request_id:id,...changes});
const decision='engdec:'+'c'.repeat(64);
const receipt='eng:'+'d'.repeat(64),subject='founder:'+'e'.repeat(64);
const denied=async(fn,code)=>assert.rejects(fn,e=>e instanceof EngineeringGrantDenied&&(!code||e.code===code));

// Test-only atomic fake; it is NOT an FCR production store or authenticated owner.
function fixture(){
 let time=1_800_000_000_000;const calls={read:0,issue:0,consume:0};let grant=null;let approved=true;let installed=true;
 const same=(a,b)=>Object.keys(target).every(k=>a[k]===b[k]);
 const host={
  async readCurrentInstallation(t){calls.read++;return {target,installed,authorized:true,observed_at_ms:time}},
  async issueFromInteractiveFounderDecision(x){calls.issue++;if(!approved||x.decision_ref!==decision||!same(x.target,target))return null;approved=false;
   grant={target,decision_ref:decision,receipt_id:receipt,subject,issued_at_ms:time-1,expires_at_ms:time+1000,revoked:false,status:'issued'};return {...grant}},
  async consumeExactOneShot(x){calls.consume++;if(!grant||grant.status!=='issued'||grant.revoked||time>=grant.expires_at_ms||!same(x.scope,grant.target))return null;
   grant.status='consumed';return {scope:x.scope,receipt_id:receipt,subject,issued_at_ms:grant.issued_at_ms,expires_at_ms:grant.expires_at_ms,revoked:false,status:'consumed'}}
 };
 return {host,calls,clock:()=>time,advance:n=>time+=n,revoke:()=>{grant.revoked=true},disableInstallation:()=>{installed=false}};
}
test('no mounted host or partial callback cannot grant either issuance or consumption',async()=>{
 for(const host of [undefined,{readCurrentInstallation(){throw Error('must not call')}}]){let broker=createEngineeringGrantHostAdapter(host);await denied(()=>broker.issueFromDecision(target,decision),'engineering_host_unmounted');await denied(()=>broker.consume(scope()),'engineering_host_unmounted')}
});
test('strict CE owner/repository/action/capability scope excludes malformed, restricted and caller self-grant data',async()=>{
 let f=fixture(),b=createEngineeringGrantHostAdapter(f.host,f.clock);assert.equal(ENGINEERING_OWNER_ID,286642846);
 for(const changes of [{owner_id:81920},{owner_id:'286642846'},{owner_login:'other'},{repository:'jussray/jbh-private'},{repository:'JussRay/JBH-PRIVATE'},
 {repository:'jussray/..'},{repository:'other/example'},{repository_id:0},{repository_id:true},{head_sha:'abc'},{action:'merge'},{action:'deploy'},
 {capability_id:'bad'},{purpose:'training'},{request_id:'bad'},{founder_approved:true},{authority:{status:'consumed'}}])await denied(()=>b.consume(scope(undefined,changes)),'engineering_scope_denied');
 const malicious=scope();Object.defineProperty(malicious,'repository',{get(){throw Error('must not call getter')},enumerable:true});await denied(()=>b.consume(malicious),'engineering_scope_denied');
 await denied(()=>b.issueFromDecision({...target,approved:true},decision),'engineering_scope_denied');
 assert.deepEqual(f.calls,{read:0,issue:0,consume:0});
});
test('only a trusted exact interactive-founder decision can issue a non-authorizing grant',async()=>{
 let f=fixture(),b=createEngineeringGrantHostAdapter(f.host,f.clock);
 await denied(()=>b.issueFromDecision(target,'caller approval'),'engineering_decision_unverified');
 await denied(()=>b.issueFromDecision(target,'engdec:'+'f'.repeat(64)),'engineering_grant_invalid');
 let issued=await b.issueFromDecision(target,decision);assert.equal(issued.execution_authorized,false);assert.equal(issued.status,'issued');assert.equal(issued.subject,subject);
 await denied(()=>b.issueFromDecision(target,decision),'engineering_grant_invalid');
});
test('synthetic atomic grant claims exactly once, compatible CE fields, no merge/deploy or raw identity',async()=>{
 let f=fixture(),b=createEngineeringGrantHostAdapter(f.host,f.clock);await b.issueFromDecision(target,decision);
 let outcomes=await Promise.allSettled([b.consume(scope()),b.consume(scope('c'.repeat(32)))]);let ok=outcomes.filter(x=>x.status==='fulfilled');assert.equal(ok.length,1);
 assert.deepEqual(Object.keys(ok[0].value).sort(),['scope','receipt_id','subject','issued_at_ms','expires_at_ms','revoked','status'].sort());assert.equal(ok[0].value.status,'consumed');assert(Object.isFrozen(ok[0].value.scope));
 await denied(()=>b.consume(scope('d'.repeat(32))),'engineering_grant_invalid');
});
test('installation evidence must exactly bind stable owner/repo/head/action/capability at current time before any effect',async()=>{
 for(const change of [{repository_id:1001},{owner_id:81920},{repository:'jussray/other'},{head_sha:'b'.repeat(40)},{capability_id:'other-capability'}]){
  let f=fixture();f.host.readCurrentInstallation=async()=>({target:{...target,...change},installed:true,authorized:true,observed_at_ms:f.clock()});let b=createEngineeringGrantHostAdapter(f.host,f.clock);await denied(()=>b.consume(scope()),'engineering_installation_unverified');assert.equal(f.calls.consume,0)
 }
 for(const alters of [{installed:false},{authorized:false},{observed_at_ms:1}]){
  let f=fixture();f.host.readCurrentInstallation=async()=>({target,installed:true,authorized:true,observed_at_ms:f.clock(),...alters});let b=createEngineeringGrantHostAdapter(f.host,f.clock);await denied(()=>b.issueFromDecision(target,decision),'engineering_installation_unverified');assert.equal(f.calls.issue,0)
 }
});
test('revoked or expired synthetic store grant denied without returning an execution receipt',async()=>{
 for(const invalidate of [f=>f.revoke(),f=>f.advance(1001),f=>f.disableInstallation()]){let f=fixture(),b=createEngineeringGrantHostAdapter(f.host,f.clock);await b.issueFromDecision(target,decision);invalidate(f);await denied(()=>b.consume(scope()))}
});
test('returned receipt cannot alter bound request/repo/head/capability, expiry or opaque subject',async()=>{
 for(const change of [{scope:scope('c'.repeat(32))},{scope:scope(undefined,{repository_id:3})},{scope:scope(undefined,{head_sha:'b'.repeat(40)})},{scope:scope(undefined,{capability_id:'other-capability'})},{revoked:true},{status:'issued'},{expires_at_ms:1},{subject:'raw@example.invalid'},{receipt_id:'synthetic-private-marker'}]){
  let f=fixture();f.host.consumeExactOneShot=async x=>({scope:x.scope,receipt_id:receipt,subject,issued_at_ms:f.clock()-1,expires_at_ms:f.clock()+1000,revoked:false,status:'consumed',...change});let b=createEngineeringGrantHostAdapter(f.host,f.clock);await denied(()=>b.consume(scope()),'engineering_grant_invalid');
 }
});
test('slow atomic-store response cannot carry expired installation evidence and host error is redacted',async()=>{
 let f=fixture();f.host.consumeExactOneShot=async x=>{f.advance(121001);return {scope:x.scope,receipt_id:receipt,subject,issued_at_ms:f.clock()-1,expires_at_ms:f.clock()+1000,revoked:false,status:'consumed'}};
 await denied(()=>createEngineeringGrantHostAdapter(f.host,f.clock).consume(scope()),'engineering_grant_invalid');
 let g=fixture();g.host.consumeExactOneShot=async()=>{throw Error('synthetic private host message')};await assert.rejects(()=>createEngineeringGrantHostAdapter(g.host,g.clock).consume(scope()),e=>e.code==='engineering_authority_unavailable'&&!String(e).includes('synthetic private'));
});
