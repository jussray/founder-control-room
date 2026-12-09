import {describe,expect,it} from 'vitest';
import {buildCodexProposal,parseCodexFindingSubject,verifyCodexFinding} from './codexRepairProposal.js';
const repository='jussray/founder-control-room';
const subject={pullRequest:12,reviewId:34,commentId:56,baseSha:'a'.repeat(40),headSha:'b'.repeat(40)};
const actor={id:199175422,login:'chatgpt-codex-connector[bot]',type:'Bot'};
const fixture=()=>({pr:{number:12,state:'open',draft:false,head:{ref:'fix/test',sha:subject.headSha,repo:{full_name:repository}},base:{ref:'main',sha:subject.baseSha,repo:{full_name:repository}}},review:{id:34,state:'COMMENTED',commit_id:subject.headSha,user:{...actor}},comment:{id:56,pull_request_review_id:34,commit_id:subject.headSha,path:'src/a.ts',body:'Fix validation error',pull_request_url:'https://api.github.com/repos/'+repository+'/pulls/12',user:{...actor}}});
const verify=(f=fixture(),liveBase=subject.baseSha,liveHead=subject.headSha)=>verifyCodexFinding(repository,subject,f.pr,f.review,f.comment,liveBase,liveHead);
const project='11111111-2222-4333-8444-555555555555';
describe('provider-bound Codex proposal',()=>{
 it('deduplicates the exact finding and retains no raw review text',()=>{
  const observed=verify(), a=buildCodexProposal(project,observed), b=buildCodexProposal(project,observed);
  expect(a.id).toBe(b.id);expect(a.status).toBe('proposed');
  expect(a.policy_snapshot.mutation_authorized).toBe(false);
  expect(a.policy_snapshot.council_approved).toBe(false);
  expect(JSON.stringify(a)).not.toContain('Fix validation error');
 });
 it('separates a new exact head from an old proposal',()=>{
  const observed=verify();
  expect(buildCodexProposal(project,observed).id).not.toBe(buildCodexProposal(project,{...observed,headSha:'c'.repeat(40)}).id);
 });
 it('normalizes finding whitespace but never calls recurrence root cause proof',()=>{
  const f=fixture();f.comment.body='Fix   validation error';
  expect(verify(f).recurrenceFingerprint).toBe(verify().recurrenceFingerprint);
  expect(buildCodexProposal(project,verify(f)).policy_snapshot.repair_verified).toBe(false);
 });
 it('rejects caller-supplied authority and invalid IDs',()=>{
  expect(()=>parseCodexFindingSubject({...subject,authorizesMerge:true})).toThrow();
  expect(()=>parseCodexFindingSubject({...subject,reviewId:0})).toThrow();
 });
 it('rejects nullable or missing provider review commit IDs without weakening exact-head proof',()=>{
  const f=fixture();
  for(const commit_id of [null,undefined,'c'.repeat(40)]){
   expect(()=>verifyCodexFinding(repository,subject,f.pr,{...f.review,commit_id},f.comment,subject.baseSha,subject.headSha)).toThrow('codex_finding_unverified_or_stale');
  }
  expect(verify()).toMatchObject({headSha:subject.headSha});
 });
 it('rejects stale live refs',()=>{
  expect(()=>verify(fixture(),'c'.repeat(40))).toThrow();
  expect(()=>verify(fixture(),subject.baseSha,'c'.repeat(40))).toThrow();
 });
 it('rejects fork, draft and spoofed reviewer',()=>{
  const f=fixture();f.pr.head.repo.full_name='other/fork';expect(()=>verify(f)).toThrow();
  const d=fixture();d.pr.draft=true;expect(()=>verify(d)).toThrow();
  const h=fixture();h.review.user.id=42;expect(()=>verify(h)).toThrow();
 });
 it('rejects a comment from another PR or review',()=>{
  const f=fixture();f.comment.pull_request_url='https://api.github.com/repos/'+repository+'/pulls/13';expect(()=>verify(f)).toThrow();
  const c=fixture();c.comment.pull_request_review_id=35;expect(()=>verify(c)).toThrow();
 });
});
