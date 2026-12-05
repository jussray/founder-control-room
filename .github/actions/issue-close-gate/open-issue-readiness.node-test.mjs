import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyOpenIssue,readOpenIssueReadiness} from './open-issue-readiness.mjs';

const head='a'.repeat(40);
const iso=d=>'2026-12-'+d+'T00:00:00Z';
const observedAt=iso('04');
const issue={number:42,state:'open',comments:1};
const evidence={created_at:iso('02'),updated_at:iso('02'),user:{login:'jussray'},
 author_association:'OWNER',body:`## Closure Evidence
Resolution: Verified fix.
Scope: code
Exact head: ${head}
Proof: Linked CI and runtime proof.
Rollback: Revert the release.
Next gate: none
Unresolved risks: none
Founder approval: @jussray
`};
const classify=(comments,events=[])=>classifyOpenIssue({issue,comments,events,head,observedAt});
test('valid founder evidence still requires independent proof, never authorizes closure',()=>{
 assert.deepEqual(classify([evidence]),{number:42,status:'INDEPENDENT_PROOF_REVIEW_REQUIRED',closureAuthorized:false});
});
test('spoofed author, invalid approval and stale heads do not pass',()=>{
 assert.equal(classify([{...evidence,user:{login:'someone'}}]).status,'FRESH_FOUNDER_EVIDENCE_MISSING');
 assert.equal(classify([{...evidence,body:evidence.body.replace('Unresolved risks: none','Unresolved risks: APIs offline')}]).status,'FOUNDER_EVIDENCE_INVALID');
 assert.equal(classify([{...evidence,body:evidence.body.replace(head,'b'.repeat(40))}]).status,'FOUNDER_EVIDENCE_STALE_HEAD');
});
test('reopening invalidates earlier evidence and malformed provider records fail closed',()=>{
 assert.equal(classify([evidence],[{event:'reopened',created_at:iso('03')}]).status,'FRESH_FOUNDER_EVIDENCE_MISSING');
 assert.equal(classify([evidence],[{event:'reopened'}]).status,'EVIDENCE_READ_INCOMPLETE');
 assert.equal(classify([null]).status,'EVIDENCE_READ_INCOMPLETE');
});
function fixture({moved=false}={}){
 let reads=0;
 return async(url,options)=>{
  const u=new URL(url);
  assert.equal(u.origin,'https://api.github.com');
  assert.equal(options.method,'GET');
  const path=u.pathname.split('/').slice(4).join('/');
  let body;
  if(path==='git/ref/heads/main')body={object:{sha:++reads===2&&moved?'b'.repeat(40):head}};
  else if(path==='issues')body=[issue,{...issue,number:43,pull_request:{}}];
  else if(path==='issues/42/comments')body=[evidence];
  else if(path==='issues/42/events')body=[];
  else assert.fail(path);
  return {ok:true,json:async()=>body};
 };
}
test('collector excludes PRs and emits only minimized proof metadata over GET',async()=>{
 const report=await readOpenIssueReadiness({token:'fixture-token',expectedHead:head,request:fixture(),now:()=>observedAt});
 assert.equal(report.openIssues,1);
 assert.equal(report.issues[0].status,"INDEPENDENT_PROOF_REVIEW_REQUIRED");
 assert.equal(report.closureAuthorizedCount,0);
 assert.equal(report.authorizationGranted,false);
 assert.doesNotMatch(JSON.stringify(report),/Linked CI|fixture-token|Founder approval/);
});
test('live main movement invalidates the full read',async()=>{
 await assert.rejects(readOpenIssueReadiness({token:'fixture-token',expectedHead:head,request:fixture({moved:true}),now:()=>observedAt}),/FCR_MAIN_MOVED/);
});
