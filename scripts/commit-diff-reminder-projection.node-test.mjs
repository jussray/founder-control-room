import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {trackCommitDiff} from '../src/mcp/github-truth/commitDiffLedger.ts';
import {projectCommitDiffReminder} from '../src/buildEvents/commitDiffReminderProjection.ts';
import {githubNotificationIntent} from '../src/buildEvents/founderNotificationIntent.ts';
const repository='jussray/sample',sha='1'.repeat(40),parent='2'.repeat(40),now='2026-12-26T10:00:00.000Z';
const id=n=>'00000000-0000-0000-0000-'+String(n).padStart(12,'0');
const scope={authority:'native-fcr-project-connection',accountRole:'platform_owner',ownerUserId:id(1),ownerWorkspaceId:id(2),projectWorkspaceId:id(2),projectId:id(3),repository,repositoryId:123};
async function collect(authority='native-github-authenticated'){
 const rows=new Map();
 const dep={resolveOwnerScope:async()=>({repository,repositoryId:123,visibility:'owner-private',permission:'diff-metadata-read',sourceAuthority:authority,commitSha:sha,defaultBranch:'main',initialHeadSha:sha,finalHeadSha:sha,ancestry:'exact-head-or-proven-ancestor'}),
 readExactCommitPage:async()=>({repository,repositoryId:123,sha,page:1,coverageState:'complete-page',tooLarge:false,linkState:'end',parents:[parent],authoredAt:'2026-12-26T09:00:00Z',committedAt:'2026-12-26T09:00:00Z',authorAccount:{login:'fixture-bot[bot]',kind:'Bot'},stats:{additions:1,deletions:0,total:1},files:[{path:'src/private-file.ts',status:'modified',previousPath:null,additions:1,deletions:0,changes:1}]}),
 appendOnce:async o=>{if(rows.has(o.evidenceId))return{state:'duplicate',evidenceId:o.evidenceId,metadataDigest:o.metadataDigest};rows.set(o.evidenceId,o);return{state:'inserted',evidenceId:o.evidenceId,metadataDigest:o.metadataDigest};},now:()=>new Date(now)};
 return {result:await trackCommitDiff(repository,sha,dep),repeat:()=>trackCommitDiff(repository,sha,dep)};
}
function event(commitSha=sha){
 const intent=githubNotificationIntent('workflow_run',{repository:{full_name:repository},action:'completed',workflow_run:{status:'completed',conclusion:'failure',id:99,run_attempt:1,head_sha:commitSha,updated_at:now,name:'fixture workflow'}});
 return {authority:'native-fcr-project-events',projectId:scope.projectId,workspaceId:scope.ownerWorkspaceId,repositoryId:123,projectEventId:id(4),sourceEventId:'founder-notification:'+createHash('sha256').update(intent.key).digest('hex'),intent};
}
const noDispatch=r=>{assert.equal(r.dispatchAuthorized,false);assert.equal(r.delivery,'not-sent');assert.equal(r.queueState,'not-enqueued');};
test('actual synthetic native collector projection remains held without atomic cross-source claim',async()=>{
 const {result}=await collect();const p=projectCommitDiffReminder(result,scope,[]);noDispatch(p);
 assert.equal(p.reason,'atomic-cross-source-claim-required');assert.equal(p.privateDetail.fileCount,1);
 assert.equal(p.privateDetail.evidenceId,result.observation.evidenceId);assert.equal(p.privateDetail.deployment,'not-verified-by-this-observation');
 assert.equal(p.lockScreenCategory,'FCR · Source change observed');assert.equal(p.lockScreenBody,'Open Founder Control Room for evidence.');
 assert.doesNotMatch(JSON.stringify(p),/private-file|fixture-bot|ownerUserId/);
});
test('owner local import and duplicates cannot produce any proposal detail',async()=>{
 const local=await collect('owner-supplied-native-metadata-unverified');
 for(const r of [local.result,await local.repeat(),await (await collect()).repeat(),{state:'unverified',reason:'provider_unavailable'}]){
  const p=projectCommitDiffReminder(r,scope,[]);noDispatch(p);assert.equal(p.reason,'collector_unverified');assert.equal('privateDetail' in p,false);
 }
});
test('cross-tenant, repo mismatch, non-platform owner and restricted scope fail closed',async()=>{
 const {result}=await collect();
 for(const patch of [{ownerWorkspaceId:id(8)},{repositoryId:124},{repository:'jussray/other'},{repository:'jussray/jbh-private'},{accountRole:'workspace_owner'},{authority:'owner-supplied'},{projectId:'slug'}]){
  const p=projectCommitDiffReminder(result,{...scope,...patch},[]);noDispatch(p);assert.equal(p.reason,'scope_unverified');
 }
});
test('tampered receipt/digest, changed reminder or deployment claim cannot project',async()=>{
 const {result}=await collect();
 for(const mutate of [o=>o.metadataDigest='f'.repeat(64),o=>o.evidenceId='f'.repeat(64),o=>o.reminder.key='other',o=>o.reminder.evidenceUrl='https://external.invalid',o=>o.deployment='verified',o=>o.files[0].path='src/other.ts']){
  const r=structuredClone(result);mutate(r.observation);const p=projectCommitDiffReminder(r,scope,[]);noDispatch(p);assert.equal(p.reason,'receipt_unverified');
 }
});
test('existing real GitHub intent yields coalescing candidate only; exact same key stable',async()=>{
 const {result}=await collect();const p=projectCommitDiffReminder(result,scope,[event()]);noDispatch(p);
 assert.equal(p.state,'coalesce-candidate');assert.deepEqual(p.existingProjectEventIds,[id(4)]);
 assert.equal(p.correlationKey,projectCommitDiffReminder(result,scope,[]).correlationKey);
 const q=projectCommitDiffReminder(result,scope,[event(parent)]);noDispatch(q);assert.equal(q.reason,'atomic-cross-source-claim-required');
});
test('missing, malformed, conflicting or cross-scope event readback is unresolved',async()=>{
 const {result}=await collect();
 for(const list of [null,[{...event(),workspaceId:id(8)}],[{...event(),sourceEventId:'forged'}],[{...event(),repositoryId:999}],Array(101).fill(event())]){
  const p=projectCommitDiffReminder(result,scope,list);noDispatch(p);assert.equal(p.reason,'event_readback_unverified');
 }
});

function redigest(observation){
 const o=observation;
 const metadata={repository:o.repository,commitSha:o.commitSha,parentShas:o.parentShas,authoredAt:o.authoredAt,committedAt:o.committedAt,authorAccount:o.authorAccount,files:o.files,counts:o.counts};
 o.metadataDigest=createHash('sha256').update(JSON.stringify(metadata)).digest('hex');
}
const rekey=e=>({...e,sourceEventId:'founder-notification:'+createHash('sha256').update(e.intent.key).digest('hex')});
test('R2 rejects recomputed bogus keys, external evidence URL and missing occurredAt',async()=>{
 const {result}=await collect();
 const e=event();
 for(const bad of [
  rekey({...e,intent:{...e.intent,key:'github:jussray/sample:bogus:99:1'}}),
  {...e,intent:{...e.intent,evidenceUrl:'https://external.invalid/path'}},
  {...e,intent:{...e.intent,occurredAt:null}},
  rekey({...e,intent:{...e.intent,key:'github:jussray/sample:workflow:099:1'}}),
  {...e,intent:{...e.intent,kind:'workflow_recovered'}},
  {...e,intent:{...e.intent,kind:'pull_request_merged'}},
 ]){
  const p=projectCommitDiffReminder(result,scope,[bad]);noDispatch(p);assert.equal(p.reason,'event_readback_unverified');
 }
});
test('R2 rejects contradictory duplicate event identities even with canonical source ID',async()=>{
 const {result}=await collect();const e=event(),other=event(parent);
 for(const list of [[e,other],[e,{...other,projectEventId:id(5)}],[e,{...e,projectEventId:id(5)}]]){
  const p=projectCommitDiffReminder(result,scope,list);noDispatch(p);assert.equal(p.reason,'event_readback_unverified');
 }
 const p=projectCommitDiffReminder(result,scope,[e,structuredClone(e)]);noDispatch(p);assert.deepEqual(p.existingProjectEventIds,[id(4)]);
});
test('R2 validates normalized observation independently of recomputed metadata digest',async()=>{
 const {result}=await collect();
 for(const mutate of [
  o=>{o.counts.additions=999;o.counts.changes=999},
  o=>{o.files[0].path='../private'},
  o=>{o.files[0].changes=999;o.counts.changes=999},
  o=>{o.files[0].status='bogus'},
  o=>{o.files[0].rawPatch='private'},
  o=>{o.parentShas=[o.commitSha]},
  o=>{o.authorAccount.email='private@example.invalid'},
  o=>{o.observedDefaultBranchHead='main'},
  o=>{o.observedDefaultBranch='../private'},
  o=>{o.authoredAt='2026-02-30T09:00:00.000Z'},
  o=>{o.reminder.extra='private'},
  o=>{o.extra='private'},
 ]){
  const v=structuredClone(result);mutate(v.observation);redigest(v.observation);
  const p=projectCommitDiffReminder(v,scope,[]);noDispatch(p);assert.equal(p.reason,'receipt_unverified');
 }
});
test('R2 accepts exact PR, deployment and recovered workflow readbacks from native intent projection',async()=>{
 const {result}=await collect();
 const mk=(kind,payload)=>githubNotificationIntent(kind,{repository:{full_name:repository},...payload});
 const wrap=(intent,n)=>({...event(),projectEventId:id(n),sourceEventId:'founder-notification:'+createHash('sha256').update(intent.key).digest('hex'),intent});
 const pr=mk('pull_request',{action:'closed',pull_request:{number:3,merge_commit_sha:sha,updated_at:now,state:'closed',merged:true,base:{ref:'main'}}});
 const deployment=mk('deployment_status',{deployment:{id:4,sha,environment:'production'},deployment_status:{state:'success',updated_at:now}});
 const recovered={...event().intent,key:'github:jussray/sample:workflow:99:2',kind:'workflow_recovered',evidenceUrl:'https://github.com/jussray/sample/actions/runs/99/attempts/2',recoveryEvidenceUrl:'https://github.com/jussray/sample/actions/runs/99/attempts/1'};
 const p=projectCommitDiffReminder(result,scope,[wrap(pr,5),wrap(deployment,6),wrap(recovered,7)]);noDispatch(p);assert.deepEqual(p.existingProjectEventIds,[id(5),id(6),id(7)]);
});
