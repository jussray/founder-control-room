import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { buildReviewReceipt, sha256 } from './codex-review-intake.mjs';

export function validateRepairEntries(entries){
 const fail=()=>{throw new Error("REPAIR_SCOPE_BLOCKED")};
 if(!Array.isArray(entries)||entries.length!==2)fail();
 const source=entries.find(x=>x?.status==="M"),regression=entries.find(x=>x?.status==="A");
 if(!source||!regression||source.oldMode!=="100644"||source.newMode!=="100644"||regression.oldMode!=="000000"||regression.newMode!=="100644"||source.binary!==false||regression.binary!==false)fail();
 const p=source.path;
 if(typeof p!=="string"||!/^src\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.ts$/.test(p)||/(?:auth|identity|credential|secret|security|payment|billing|stripe|commerce|permission|policy|review|approval|provider|council|founder|deploy|gate|token|session|tenant|migration|webhook|guard)/i.test(p))fail();
 if(regression.path!==p.replace(/\.ts$/,".test.ts"))fail();
 return {source:p,regression:regression.path};
}

export function verifyRegressionReport(report,expected){
 const fail=()=>{throw new Error("REGRESSION_PROOF_BLOCKED")};
 if(!report||!Array.isArray(report.testResults)||report.testResults.length!==1||!Array.isArray(report.testResults[0].assertionResults))fail();
 const assertions=report.testResults[0].assertionResults;
 if(assertions.length<1||assertions.some(a=>!["passed","failed"].includes(a.status)))fail();
 if(expected==="red"&&(report.success!==false||!assertions.some(a=>a.status==="failed"&&Array.isArray(a.failureMessages)&&a.failureMessages.some(m=>typeof m==="string"&&/AssertionError|expected .* (?:to|not to)/i.test(m)))))fail();
 if(expected==="green"&&(report.success!==true||assertions.some(a=>a.status!=="passed")))fail();
 if(!["red","green"].includes(expected))fail();
 return {assertions:assertions.length,passed:assertions.filter(a=>a.status==="passed").length,failed:assertions.filter(a=>a.status==="failed").length};
}

const git = (...args) => execFileSync('git', args, {encoding:'utf8',maxBuffer:16*1024*1024});
const api = (endpoint, paginate=false) => JSON.parse(execFileSync('gh',['api',endpoint,...(paginate?['--paginate','--slurp']:[])],{encoding:'utf8',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}));
const validSha = x => /^[0-9a-f]{40}$/.test(x??'') && !/^0{40}$/.test(x);
const validId = x => /^[1-9][0-9]{0,14}$/.test(x??'') && Number.isSafeInteger(Number(x));
const save = (path, data) => writeFileSync(path,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});

function prepare(out, rawFinding) {
  const {GITHUB_REPOSITORY:repository,PR_NUMBER,REVIEW_ID,COMMENT_ID,EXPECTED_BASE,EXPECTED_HEAD,GITHUB_SHA,GITHUB_ACTOR_ID,GITHUB_REF,GITHUB_RUN_ATTEMPT}=process.env;
  if(repository!=='jussray/founder-control-room'||GITHUB_ACTOR_ID!=='286642846'||GITHUB_REF!=='refs/heads/main'||GITHUB_RUN_ATTEMPT!=='1'||!validId(PR_NUMBER)||!validId(REVIEW_ID)||!validId(COMMENT_ID)||!validSha(EXPECTED_BASE)||!validSha(EXPECTED_HEAD)||EXPECTED_BASE===EXPECTED_HEAD||GITHUB_SHA!==EXPECTED_BASE)throw Error('REPAIR_DISPATCH_BLOCKED');
  const root='repos/'+repository;
  const pr=api(root+'/pulls/'+PR_NUMBER);
  const review=api(root+'/pulls/'+PR_NUMBER+'/reviews/'+REVIEW_ID);
  const comments=api(root+'/pulls/'+PR_NUMBER+'/reviews/'+REVIEW_ID+'/comments?per_page=100',true).flat();
  const liveMainSha=api(root+'/branches/main').commit?.sha;
  if(pr.head?.sha!==EXPECTED_HEAD||pr.base?.sha!==EXPECTED_BASE||liveMainSha!==EXPECTED_BASE||pr.head?.ref==='main'||pr.head?.ref==='master'||review.id!==Number(REVIEW_ID)||pr.number!==Number(PR_NUMBER))throw Error('REPAIR_SUBJECT_MOVED');
  const event={action:'submitted',repository:{full_name:repository},review,pull_request:pr};
  const liveHeadSha=api(root+'/branches/'+encodeURIComponent(pr.head?.ref??'')).commit?.sha;
  const receipt=buildReviewReceipt({repository,event,pr,review,comments,liveMainSha,liveHeadSha,digest:sha256});
  const finding=comments.find(c=>c.id===Number(COMMENT_ID));
  const matched=receipt?.findings.find(c=>c.commentId===Number(COMMENT_ID));
  if(receipt?.state!=='REPAIR_REQUESTED'||!finding||!matched)throw Error('REPAIR_FINDING_MISSING');
  const subject={schemaVersion:1,provenance:'FOUNDER_DISPATCH_PROVIDER_READBACK',repository,pullRequest:pr.number,baseSha:EXPECTED_BASE,headSha:EXPECTED_HEAD,reviewId:review.id,commentId:finding.id,recurrenceFingerprint:matched.recurrenceFingerprint,findingPathHash:sha256(finding.path),repairKey:sha256(JSON.stringify([receipt.requestFingerprint,finding.id])),authority:'LOCAL_CANDIDATE_ONLY',modelPassLimit:1,authorizesMerge:false,authorizesDeploy:false};
  save(out,subject);
  if(rawFinding)save(rawFinding,{path:finding.path,body:finding.body});
}

function scope(out,subjectPath) {
  const fields=git('diff','--cached','--raw','--no-renames','-z','HEAD','--').split('\0').filter(Boolean);
  if(fields.length!==4)throw Error('REPAIR_SCOPE_BLOCKED');
  const binary=git('diff','--cached','--numstat','--no-renames','HEAD','--').split('\n');
  const entries=[];
  for(let i=0;i<fields.length;i+=2){
    const match=/^:(\d{6}) (\d{6}) [0-9a-f]+ [0-9a-f]+ ([AM])$/.exec(fields[i]);
    if(!match)throw Error('REPAIR_SCOPE_BLOCKED');
    const p=fields[i+1],stat=binary.find(l=>l.split('\t')[2]===p)?.split('\t');
    entries.push({path:p,oldMode:match[1],newMode:match[2],status:match[3],binary:!stat||stat[0]==='-'||stat[1]==='-'});
  }
  const selected=validateRepairEntries(entries);
  const subject=JSON.parse(readFileSync(subjectPath,'utf8'));
  if(typeof subject?.headSha!=='string'||!validSha(subject.headSha)||git('rev-parse','HEAD').trim()!==subject.headSha)throw Error('REPAIR_SUBJECT_MOVED');
  if(subject?.findingPathHash!==sha256(selected.source))throw Error('REPAIR_FINDING_PATH_MISMATCH');
  git('diff','--cached','--check','HEAD','--');
  save(out,selected);
}

try {
  const [mode,a,b]=process.argv.slice(2);
  if(mode==='prepare')prepare(a,b);
  else if(mode==='scope')scope(a,b);
  else if(mode==='red'||mode==='green')console.log(JSON.stringify(verifyRegressionReport(JSON.parse(readFileSync(a,'utf8')),mode)));
  else throw Error('REPAIR_MODE_UNKNOWN');
} catch { console.error('CODEX_REPAIR_BLOCKED: subject, scope, or regression proof failed'); process.exitCode=1; }
