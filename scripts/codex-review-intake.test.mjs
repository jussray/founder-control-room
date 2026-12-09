import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReviewReceipt, sha256 } from './codex-review-intake.mjs';
function fixture(){
 const repository="jussray/founder-control-room",head="a".repeat(40),base="b".repeat(40);
 const review={id:123,state:"COMMENTED",commit_id:head,user:{id:199175422,login:"chatgpt-codex-connector[bot]",type:"Bot"}};
 const pr={number:42,state:"open",draft:false,head:{ref:"fix/example",sha:head,repo:{full_name:repository}},base:{sha:base,ref:"main",repo:{full_name:repository}}};
 return {repository,pr,review,event:{action:"submitted",repository:{full_name:repository},review:JSON.parse(JSON.stringify(review)),pull_request:JSON.parse(JSON.stringify(pr))},comments:[{id:11,pull_request_review_id:123,commit_id:head,path:"src/example.ts",body:"Fix confirmed validation defect",user:{...review.user},pull_request_url:"https://api.github.com/repos/"+repository+"/pulls/42"}],liveMainSha:base,liveHeadSha:head};
}
const cases = [
  ["eligible current bot finding",null,"REPAIR_REQUESTED"],
  ["empty review",f=>{f.comments=[]},"NO_INLINE_FINDINGS"],
  ["human reviewer",f=>{f.review.user.id=123},"IGNORE"],
  ["moved head",f=>{f.pr.head.sha="c".repeat(40)},"REJECT"],
  ["fork",f=>{f.pr.head.repo.full_name="other/fork"},"REJECT"],
  ["draft",f=>{f.pr.draft=true},"REJECT"],
  ["moved live source branch",f=>{f.liveHeadSha="c".repeat(40)},"REJECT"],
  ["missing live source branch",f=>{delete f.liveHeadSha},"REJECT"],
  ["stale base",f=>{f.liveMainSha="c".repeat(40)},"REJECT"],
  ["stale review commit",f=>{f.review.commit_id="c".repeat(40)},"REJECT"],
  ["duplicate inline finding",f=>{f.comments.push({...f.comments[0]})},"REJECT"],
  ["approved review",f=>{f.review.state="APPROVED"},"IGNORE"],
  ["mismatched event review",f=>{f.event.review.id=99},"REJECT"],
  ["wrong inline author",f=>{f.comments[0].user.id=9},"REJECT"],
  ["missing inline author",f=>{delete f.comments[0].user},"REJECT"],
  ["wrong PR URL",f=>{f.comments[0].pull_request_url+="0"},"REJECT"],
  ["wrong origin",f=>{f.comments[0].pull_request_url=f.comments[0].pull_request_url.replace("api.github.com","example.invalid")},"REJECT"],
  ["protected head branch",f=>{f.pr.head.ref=f.event.pull_request.head.ref="main"},"REJECT"],
  ["moved branch",f=>{f.pr.head.ref="fix/other"},"REJECT"],
  ["zero head",f=>{f.pr.head.sha=f.event.pull_request.head.sha=f.review.commit_id=f.event.review.commit_id=f.comments[0].commit_id="0".repeat(40)},"REJECT"],
  ["identical base and head",f=>{f.pr.base.sha=f.event.pull_request.base.sha=f.liveMainSha=f.pr.head.sha},"REJECT"],
  ["stale inline commit",f=>{f.comments[0].commit_id="c".repeat(40)},"REJECT"]
];
for (const [name,mutate,expected] of cases) test(name,()=>{
  const f=fixture(); mutate?.(f);
  const build=()=>buildReviewReceipt({...f,digest:sha256});
  if(expected==='REJECT') assert.throws(build,/REVIEW_INTAKE_SUBJECT_MISMATCH/);
  else assert.equal(build()?.state??'IGNORE',expected);
});
test('same finding across changed comment IDs and whitespace yields stable fingerprints',()=>{
  const f=fixture(), a=buildReviewReceipt({...f,digest:sha256});
  f.comments[0].id=15; f.comments[0].body='  Fix   confirmed validation defect ';
  const b=buildReviewReceipt({...f,digest:sha256});
  assert.equal(a.findings[0].recurrenceFingerprint,b.findings[0].recurrenceFingerprint);
  assert.equal(a.requestFingerprint,b.requestFingerprint);
  assert.match(a.requestFingerprint,/^sha256:[0-9a-f]{64}$/);
});
test('receipt contains no review text or execution authority',()=>{
  const receipt=buildReviewReceipt({...fixture(),digest:sha256});
  assert.equal(JSON.stringify(receipt).includes('Fix confirmed validation defect'),false);
  for(const key of ['providerMutation','repairExecuted','rootCauseVerified','regressionVerified','independentReviewVerified','councilApproved','executiveApproved','authorizesMerge','authorizesDeploy','productionVerified']) assert.equal(receipt[key],false,key);
});

// Exercise the exact checked-in preflight shell body in an isolated local fixture.
test('uninstalled base policy records an explicit hold, never a candidate fallback',t=>{
 const workflow=readFileSync(new URL('../.github/workflows/codex-review-intake.yml',import.meta.url),'utf8');
 const match=/      - name: Check trusted base policy installation\n[\s\S]*?        run: \|\n((?:          [^\n]*\n)+)/.exec(workflow);
 assert.ok(match,'trusted base installation preflight must exist');
 const script=match[1].split('\n').map(line=>line.slice(10)).join('\n');
 const cwd=mkdtempSync(join(tmpdir(),'codex-intake-base-'));
 t.after(()=>rmSync(cwd,{recursive:true,force:true}));
 const output=join(cwd,'output'),summary=join(cwd,'summary');
 const run=()=>{writeFileSync(output,'');writeFileSync(summary,'');execFileSync('bash',['-c',script],{cwd,env:{...process.env,GITHUB_OUTPUT:output,GITHUB_STEP_SUMMARY:summary}});return {output:readFileSync(output,'utf8'),summary:readFileSync(summary,'utf8')};};
 assert.deepEqual(run(),{output:'ready=false\n',summary:'BLOCKED_BASE_POLICY_NOT_INSTALLED: no repair request issued; candidate code was not executed.\n'});
 mkdirSync(join(cwd,'scripts'));writeFileSync(join(cwd,'scripts/codex-review-intake.mjs'),'// trusted fixture, never executed by preflight');
 assert.deepEqual(run(),{output:'ready=true\n',summary:''});
 const intake=workflow.slice(workflow.indexOf('\n  intake:'));
 assert.match(intake,/ref: \$\{\{ github\.event\.pull_request\.base\.sha \}\}/);
 assert.doesNotMatch(intake,/ref: \$\{\{ github\.event\.pull_request\.head\.sha \}\}/);
 assert.equal((intake.match(/if: steps\.policy\.outputs\.ready == 'true'/g)||[]).length,3);
});

test("request fingerprint binds exact base",()=>{
 const f=fixture(),a=buildReviewReceipt({...f,digest:sha256});
 f.pr.base.sha=f.event.pull_request.base.sha=f.liveMainSha="c".repeat(40);
 assert.notEqual(buildReviewReceipt({...f,digest:sha256}).requestFingerprint,a.requestFingerprint);
});
