import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { executeManagedControl, evaluateManagedAccess, executeBarrierControl } from '../src/ip-protection/access-policy.ts';
const now='2026-12-23T08:00:00.000Z',expiresAt='2027-01-01T00:00:00.000Z',artifactDigest='a'.repeat(64);
const base={id:'g1',assetId:'a1',tenantId:'t1',projectId:'p1',licenseId:'l1',recipientId:'r1',authority:'fcr-mediated',state:'active',version:1,expiresAt,artifactDigest};
const global={tenantId:'t1',mode:'enabled',version:1,projects:{p1:{mode:'enabled',version:1}}};
const license={id:'l1',tenantId:'t1',projectId:'p1',assetId:'a1',artifactDigest,state:'verified',expiresAt};
const founder={pinnedUserId:'t1',userId:'t1',role:'platform_owner',channel:'interactive',delegated:false};
const proof={approvedBy:'t1',approvalChannel:'interactive',delegated:false};
const req={grantId:'g1',tenantId:'t1',projectId:'p1',assetId:'a1',recipientId:'r1',artifactDigest,now,operation:'revoke',expectedVersion:1,expectedGlobalVersion:1,expectedProjectVersion:1,approvalId:'auth1',reviewId:'l1'};
function fixture(over={},behavior={}){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE grants(id TEXT PRIMARY KEY, version INTEGER NOT NULL, state TEXT NOT NULL, pending TEXT); CREATE TABLE events(id TEXT PRIMARY KEY, approval TEXT NOT NULL UNIQUE, digest TEXT NOT NULL, phase TEXT NOT NULL, outcome TEXT);');
 const g={...base,...over};db.prepare('INSERT INTO grants VALUES (?, ?, ?, NULL)').run(g.id,g.version,g.state);
 let calls=0, providerState=g.state; const events=[];
 const load=()=>{const r=db.prepare('SELECT * FROM grants WHERE id=?').get(g.id);return {...g,version:r.version,state:r.state,...(r.pending?{pendingEventId:r.pending}:{})}};
 const deps={founder,now:()=>behavior.clock??now,load:async()=>({grant:load(),global,license}),authorize:async(p,i)=>behavior.noAuth?undefined:{...proof,id:'signed-'+i.approvalId,approvalId:i.approvalId,reviewId:i.reviewId,tenantId:i.tenantId,projectId:i.projectId,grantId:p.target.id,action:p.action,payloadDigest:behavior.wrongDigest?'b'.repeat(64):p.payloadDigest,expiresAt},reserve:async(e)=>{db.exec('BEGIN IMMEDIATE');try{const r=db.prepare('UPDATE grants SET pending=? WHERE id=? AND version=? AND pending IS NULL').run(e.id,e.target.id,e.expectedVersion);if(r.changes!==1){db.exec('ROLLBACK');return false}db.prepare("INSERT INTO events VALUES (?, ?, ?, 'pending', NULL)").run(e.id,e.authorization.approvalId,e.authorization.payloadDigest);db.exec('COMMIT');events.push(e.id);return true}catch{db.exec('ROLLBACK');return false}},apply:async(e)=>{calls++;assert.equal(db.prepare('SELECT phase FROM events WHERE id=?').get(e.id).phase,'pending');if(behavior.applyThrows)throw Error('provider');providerState=e.target.state;if(behavior.expireAfterApply)behavior.clock=expiresAt;},verify:async(e)=>behavior.noVerify?undefined:{verified:true,providerRef:'provider-proof',eventId:behavior.wrongEvent?'wrong':e.id,payloadDigest:e.authorization.payloadDigest,grantId:e.target.id,tenantId:e.target.tenantId,projectId:e.target.projectId,assetId:e.target.assetId,recipientId:e.target.recipientId,licenseId:e.target.licenseId,artifactDigest:e.target.artifactDigest,state:providerState,version:e.target.version,observedAt:now},finish:async(e,w)=>{if(behavior.finishThrows)throw Error('lost');db.exec('BEGIN IMMEDIATE');try{if(w){const r=db.prepare('UPDATE grants SET state=?,version=?,pending=NULL WHERE id=? AND version=? AND pending=?').run(e.target.state,e.target.version,e.target.id,e.expectedVersion,e.id);if(r.changes!==1)throw Error('stale')}db.prepare("UPDATE events SET phase='outcome',outcome=? WHERE id=? AND phase='pending'").run(w?'verified':'unverified',e.id);db.exec('COMMIT');return{receiptId:'outcome-'+e.id,verified:!!w}}catch(err){db.exec('ROLLBACK');throw err}}};return {deps,load,count:()=>calls,db,events};
}
test('revoke persists reservation before provider and verified readback before access state',async()=>{const f=fixture();const r=await executeManagedControl(req,f.deps);assert.equal(r.ok,true);assert.equal(f.count(),1);assert.equal(f.load().state,'revoked');assert.equal(f.load().version,2);assert.equal(evaluateManagedAccess(f.load(),global,license,req).allowed,false);});
test('concurrent same approval exact version has one winner',async()=>{const f=fixture();const rs=await Promise.all([executeManagedControl(req,f.deps),executeManagedControl(req,f.deps)]);assert.equal(rs.filter(x=>x.ok).length,1);assert.equal(f.count(),1);assert.equal(f.events.length,1);});
test('wrong approval digest, missing authorization, wrong license or independent copy never reaches provider',async()=>{for(const [o,b] of [[{}, {wrongDigest:true}],[{}, {noAuth:true}],[{authority:'independent-copy'},{}]]){const f=fixture(o,b);assert.equal((await executeManagedControl(req,f.deps)).ok,false);assert.equal(f.count(),0)}const f=fixture();assert.equal((await executeManagedControl({...req,reviewId:'other-license'},f.deps)).ok,false);assert.equal(f.count(),0);assert.equal((await executeManagedControl({...req,grantId:'different'},f.deps)).ok,false);assert.equal(f.count(),0);});
test('failed restore remains access denied, with unresolved pending reservation',async()=>{const f=fixture({state:'revoked'},{noVerify:true});const r=await executeManagedControl({...req,operation:'restore'},f.deps);assert.equal(r.ok,false);assert.equal(f.load().state,'revoked');assert.ok(f.load().pendingEventId);assert.equal(evaluateManagedAccess(f.load(),global,license,req).allowed,false);});
test('provider throw or outcome receipt failure remains pending and cannot blindly repeat',async()=>{for(const behavior of [{applyThrows:true},{finishThrows:true}]){const f=fixture({},behavior);const r=await executeManagedControl(req,f.deps);assert.equal(r.ok,false);assert.ok(f.load().pendingEventId);assert.equal(evaluateManagedAccess(f.load(),global,license,req).allowed,false);assert.equal((await executeManagedControl(req,f.deps)).ok,false);assert.equal(f.count(),1);}});

test('caller-supplied old clock never restores expired grants; stale provider event and expiry after apply hold pending',async()=>{const expired=fixture({state:'revoked'},{clock:expiresAt});assert.equal((await executeManagedControl({...req,operation:'restore'},expired.deps)).ok,false);assert.equal(expired.count(),0);for(const behavior of [{wrongEvent:true},{expireAfterApply:true}]){const f=fixture({state:'revoked'},behavior);assert.equal((await executeManagedControl({...req,operation:'restore'},f.deps)).ok,false);assert.equal(f.load().state,'revoked');assert.ok(f.load().pendingEventId);}});

test('only the pinned interactive founder may change a managed grant', async () => {
  for (const operation of ['suspend','revoke','restore']) {
    for (const override of [
      {userId:'admin'}, {channel:'bearer'}, {role:'workspace_owner'},
      {role:'agent'}, {pinnedUserId:''}, {pinnedUserId:'other',userId:'other'}, {delegated:true}
    ]) {
      const f=fixture({state:operation==='restore'?'revoked':'active'});
      f.deps.founder={...f.deps.founder,...override};
      const result=await executeManagedControl({...req,operation,founder:{userId:'t1'}},f.deps);
      assert.equal(result.ok,false);
      assert.equal(f.events.length,0);
      assert.equal(f.count(),0);
    }
  }
});

test('a different or delegated approver cannot authorize a founder session',async()=>{
  for(const change of [{approvedBy:'admin'},{delegated:true},{approvalChannel:'bearer'},{approvedBy:undefined}]){
    const f=fixture();
    const authorize=f.deps.authorize;
    f.deps.authorize=async(...args)=>({...await authorize(...args),...change});
    assert.equal((await executeManagedControl(req,f.deps)).ok,false);
    assert.equal(f.count(),0);
    assert.equal(f.events.length,0);
  }
});

for(const scope of ['global','project'])for(const operation of ['pause','resume']){
  test(scope+' '+operation+' requires direct founder approval and matching readback',async()=>{
    const input={scope,operation,tenantId:'t1',approvalId:'a',now,
      ...(scope==='global'?{expectedVersion:1}:{projectId:'p1',expectedGlobalVersion:1,expectedProjectVersion:1})};
    const mode=operation==='pause'?'enabled':'disabled';
    const initial=scope==='global'?{...global,mode}:{...global,projects:{p1:{mode,version:1}}};
    let state=initial,commits=0;
    const deps={founder,now:()=>now,load:async()=>state,
      authorize:async plan=>({...proof,id:'event',tenantId:'t1',approvalId:'a',action:plan.action,payloadDigest:plan.payloadDigest,expiresAt}),
      commit:async plan=>{
        commits++;
        state=scope==='global'?plan.target:{...global,projects:{p1:plan.target}};
        return 'outcome';
      }};
    for(const actor of [undefined,{...founder,userId:'admin'},{...founder,channel:'bearer'},{...founder,delegated:true}]){
      assert.equal((await executeBarrierControl(input,{...deps,founder:actor})).ok,false);
    }
    for(const change of [{approvedBy:'agent'},{approvalId:'wrong'},{tenantId:'t2'},{action:'wrong'},{payloadDigest:'bad'},{expiresAt:now},{delegated:true}]){
      assert.equal((await executeBarrierControl(input,{...deps,authorize:async plan=>({...await deps.authorize(plan),...change})})).ok,false);
    }
    assert.equal(commits,0);
    assert.equal((await executeBarrierControl(input,{...deps,commit:async()=>'outcome'})).reason,'readback_unverified');
    assert.equal((await executeBarrierControl(input,deps)).ok,true);
    assert.equal((await executeBarrierControl(input,deps)).ok,false);
    assert.equal(commits,1);
  });
}
