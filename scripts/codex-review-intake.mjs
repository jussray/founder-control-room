import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function buildReviewReceipt({repository,event,pr,review,comments,liveMainSha,digest}){
 const fail=()=>{throw new Error("REVIEW_INTAKE_SUBJECT_MISMATCH")};
 const isId=x=>Number.isSafeInteger(x)&&x>0;
 const isSha=x=>typeof x==="string"&&/^[0-9a-f]{40}$/.test(x);
 if(event?.action!=="submitted"||event.repository?.full_name!==repository)fail();
 if(review?.user?.id!==199175422||review.user.login!=="chatgpt-codex-connector[bot]"||review.user.type!=="Bot"||!["COMMENTED","CHANGES_REQUESTED"].includes(review.state))return null;
 if(!isId(pr?.number)||!isId(review.id)||event.pull_request?.number!==pr.number||event.review?.id!==review.id||event.review?.user?.id!==review.user.id||event.review?.commit_id!==review.commit_id)fail();
 const head=pr.head?.sha,base=pr.base?.sha;
 if(pr.state!=="open"||pr.draft!==false||pr.head?.repo?.full_name!==repository||pr.base?.repo?.full_name!==repository||pr.base?.ref!=="main"||!isSha(head)||!isSha(base)||base!==liveMainSha||head!==event.pull_request.head?.sha||base!==event.pull_request.base?.sha||review.commit_id!==head)fail();
 if(!Array.isArray(comments)||comments.length>1000)fail();
 const ids=new Set();
 const findings=comments.map(c=>{
   if(!isId(c?.id)||ids.has(c.id)||c.pull_request_review_id!==review.id||c.commit_id!==head||typeof c.path!=="string"||!c.path||c.path.length>4096||typeof c.body!=="string"||!c.body.trim()||c.body.length>65536)fail();
   ids.add(c.id);
   return {commentId:c.id,recurrenceFingerprint:digest(JSON.stringify([repository,c.path,c.body.trim().replace(/\s+/g," ")]))};
 });
 findings.sort((a,b)=>a.commentId-b.commentId);
 return {schemaVersion:1,state:findings.length?"REPAIR_REQUESTED":"NO_INLINE_FINDINGS",repository,pullRequest:pr.number,baseSha:base,headSha:head,reviewId:review.id,reviewerId:review.user.id,requestFingerprint:digest(JSON.stringify([repository,pr.number,head,review.id])),findings,providerMutation:false,repairExecuted:false,rootCauseVerified:false,regressionVerified:false,independentReviewVerified:false,councilApproved:false,executiveApproved:false,authorizesMerge:false,authorizesDeploy:false,productionVerified:false};
}

export const sha256 = value => 'sha256:' + createHash('sha256').update(value).digest('hex');

function api(path, paginate = false) {
  const args = ['api', path];
  if (paginate) args.push('--paginate', '--slurp');
  return JSON.parse(execFileSync('gh', args, {encoding:'utf8',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));
}

function main() {
  const repository = process.env.GITHUB_REPOSITORY;
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? '')) throw new Error('REVIEW_INTAKE_INVALID_REPOSITORY');
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
  const prNumber = event.pull_request?.number, reviewId = event.review?.id;
  if (!Number.isSafeInteger(prNumber) || prNumber <= 0 || !Number.isSafeInteger(reviewId) || reviewId <= 0) throw new Error('REVIEW_INTAKE_INVALID_IDS');
  const root = 'repos/' + repository;
  const pr = api(root + '/pulls/' + prNumber);
  const review = api(root + '/pulls/' + prNumber + '/reviews/' + reviewId);
  const comments = api(root + '/pulls/' + prNumber + '/reviews/' + reviewId + '/comments?per_page=100', true).flat();
  const liveMainSha = api(root + '/branches/main').commit?.sha;
  const receipt = buildReviewReceipt({repository,event,pr,review,comments,liveMainSha,digest:sha256});
  if (!receipt) { console.log('REVIEW_INTAKE_IGNORED'); return; }
  writeFileSync(process.argv[2], JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(receipt.state);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch { console.error('REVIEW_INTAKE_BLOCKED: provider readback or subject validation failed'); process.exitCode=1; }
}
