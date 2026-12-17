// Read-only exact-head CI observation. No release authority.
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import process from 'node:process';
const retryableRead = /^(github_transport_unavailable|github_http_50[0234])$/;
const knownReadFailure = /^(github_http_[45][0-9]{2}|github_transport_unavailable|invalid_provider_json|request_budget_exceeded|invalid_run_page|foreign_head|attempt_identity_mismatch|head_mismatch|unknown_commit_count|commit_budget_exceeded|incomplete_commit_list|commit_list_mismatch|head_moved|base_moved|invalid_observation_scope|invalid_commit_scope)$/;
export const readFailureCode = error => {
  const message = error instanceof Error ? error.message : '';
  return knownReadFailure.test(message) ? message : 'unknown';
};
export function summarizeHistory(expectedHead, commits, runs, gaps = []) {
  if (!/^[a-f0-9]{40}$/.test(expectedHead) || !Array.isArray(commits) || commits.at(-1) !== expectedHead || new Set(commits).size !== commits.length || commits.some(s=>!/^[a-f0-9]{40}$/.test(s))) throw new Error('invalid_commit_scope');
  const scope=new Set(commits), unique=new Map(), issues=[...gaps];
  for (const r of runs) {
    if (!scope.has(r?.head_sha) || !Number.isSafeInteger(r.id) || r.id<1 || !Number.isSafeInteger(r.run_attempt) || r.run_attempt<1 || typeof r.name!=='string' || !r.name || typeof r.status!=='string') { issues.push('invalid_or_foreign_run'); continue; }
    const row={sha:r.head_sha,id:r.id,attempt:r.run_attempt,name:r.name,status:r.status,conclusion:r.conclusion??null};
    const key=`${row.id}:${row.attempt}`;
    if(unique.has(key)&&JSON.stringify(unique.get(key))!==JSON.stringify(row)) {issues.push('conflicting_run_attempt');continue;}
    unique.set(key,row);
  }
  const observations=[...unique.values()];
  const byCommit=commits.map(sha=>{
    const items=observations.filter(x=>x.sha===sha);
    const latest=new Map();
    for(const x of items) if(!latest.has(x.id)||latest.get(x.id).attempt<x.attempt)latest.set(x.id,x);
    const current=[...latest.values()];
    const state=!current.length?'UNKNOWN_NO_RUNS':current.some(x=>x.status==='completed'&&x.conclusion!=='success')?'NON_SUCCESS_OBSERVED':current.some(x=>x.status!=='completed')?'PENDING_OBSERVED':'ALL_OBSERVED_RUNS_SUCCESS';
    return {sha,state,runAttempts:items};
  });
  return {contract:'juss/ci-history-observation@v1',head:expectedHead,coverage:issues.length?'INCOMPLETE':'OBSERVED_SCOPE_ONLY',gaps:[...new Set(issues)],commits:byCommit,historicalNonSuccess:observations.filter(x=>x.status==='completed'&&x.conclusion!=='success'),authorizesMerge:false,authorizesDeployment:false,productionReadinessProven:false};
}
// Support long-lived PRs across multiple commit pages, with bounded provider reads.
// Exhausted budgets still yield incomplete evidence and never authorize release.
export async function collectHistory({repo,pr,head,get,maxRequests=600,maxCommits=320}) {
  if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!Number.isSafeInteger(pr)||pr<1||!/^[a-f0-9]{40}$/.test(head))throw new Error('invalid_observation_scope');
  let calls=0;
  const gaps=[],runs=[],prefix=`/repos/${repo}`;
  async function request(path){
    if(++calls>maxRequests)throw new Error('request_budget_exceeded');
    return get(prefix+path);
  }
  async function read(path){
    try{return await request(path);}
    catch(error){
      // A single network or server retry; never retry rate limits, denial,
      // missing evidence or malformed responses. Count both reads.
      if(calls>=maxRequests||!retryableRead.test(readFailureCode(error)))throw error;
      return request(path);
    }
  }
  const start=await read(`/pulls/${pr}`);
  if(start?.head?.sha!==head)throw new Error('head_mismatch');
  const count=start.commits;
  const baseSha=start?.base?.sha;
  if(!Number.isSafeInteger(count)||count<1)throw new Error('unknown_commit_count');
  if(!/^[a-f0-9]{40}$/.test(baseSha||''))throw new Error('invalid_commit_scope');
  if(count>maxCommits)return summarizeHistory(head,[head],[],['commit_budget_exceeded']);
  // The pull-request commits endpoint is capped at 250 results. Compare is
  // paginated beyond that limit and binds the observed set to the exact base/head.
  let commits=[];
  for(let page=1;commits.length<count;page++){
    const b=await read(`/compare/${baseSha}...${head}?per_page=100&page=${page}`);
    if(!Array.isArray(b?.commits)||!Number.isSafeInteger(b.total_commits)||b.total_commits!==count)throw new Error('incomplete_commit_list');
    if(!b.commits.length)throw new Error('incomplete_commit_list');
    commits.push(...b.commits.map(x=>x.sha));
    if(commits.length>count)throw new Error('commit_list_mismatch');
  }
  if(commits.length!==count||commits.at(-1)!==head||new Set(commits).size!==count)throw new Error('commit_list_mismatch');
  for(const sha of commits){
    try{
      const seenIds=new Set();
      let expectedTotal;
      for(let page=1;;page++){
        const b=await read(`/actions/runs?head_sha=${sha}&per_page=100&page=${page}`);
        if(!Array.isArray(b?.workflow_runs)||!Number.isSafeInteger(b.total_count)||b.total_count<0)throw new Error('invalid_run_page');
        if(expectedTotal===undefined)expectedTotal=b.total_count;
        else if(expectedTotal!==b.total_count)gaps.push(`run_count_changed:${sha}`);
        if(b.total_count>1000)gaps.push(`run_search_cap:${sha}`);
        for(const r of b.workflow_runs){
          if(r.head_sha!==sha)throw new Error('foreign_head');
          if(!Number.isSafeInteger(r.id)||r.id<1){gaps.push(`invalid_run_id:${sha}`);continue;}
          if(seenIds.has(r.id))gaps.push(`duplicate_run_page:${sha}`);
          seenIds.add(r.id);
          runs.push(r);
          if(!Number.isSafeInteger(r.run_attempt)||r.run_attempt<1){gaps.push(`unknown_attempt:${r.id}`);continue;}
          for(let a=1;a<r.run_attempt;a++){
            const old=await read(`/actions/runs/${r.id}/attempts/${a}`);
            if(old?.id!==r.id||old.head_sha!==sha||old.run_attempt!==a)throw new Error('attempt_identity_mismatch');
            runs.push(old);
          }
        }
        if(seenIds.size>=expectedTotal||b.workflow_runs.length<100||page>=10){
          if(seenIds.size!==expectedTotal)gaps.push(`run_page_gap:${sha}`);
          break;
        }
      }
    }catch(error){
      gaps.push(`observation_failed:${sha}`,`observation_cause:${readFailureCode(error)}:${sha}`);
      if(calls>maxRequests)break;
    }
  }
  // Recheck head independently even when request budget is exhausted.
  const end=await get(`${prefix}/pulls/${pr}`);
  if(end?.head?.sha!==head)throw new Error('head_moved');
  if(end?.base?.sha!==baseSha)throw new Error('base_moved');
  return summarizeHistory(head,commits,runs,gaps);
}
async function main(){
 const {GITHUB_REPOSITORY:repo,PR_NUMBER,GITHUB_TOKEN,EXPECTED_HEAD:head}=process.env;
 const out='artifacts/ci-history-observation.json';
 let receipt;
 try{
   if(!GITHUB_TOKEN)throw new Error('missing_read_token');
   receipt=await collectHistory({repo,pr:Number(PR_NUMBER),head,get:async path=>{
     let response;
     try{response=await globalThis.fetch('https://api.github.com'+path,{headers:{Authorization:'Bearer '+GITHUB_TOKEN,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:globalThis.AbortSignal.timeout(15000)});}
     catch{throw new Error('github_transport_unavailable');}
     if(!response.ok)throw new Error('github_http_'+response.status);
     try{return await response.json();}
     catch{throw new Error('invalid_provider_json');}
   }});
 }catch(error){
   const cause=readFailureCode(error);
   receipt={contract:'juss/ci-history-observation@v1',head,coverage:'INCOMPLETE',gaps:['collection_failed',`collection_cause:${cause}`],authorizesMerge:false,authorizesDeployment:false,productionReadinessProven:false};
   process.exitCode=1;
 }
 mkdirSync('artifacts',{recursive:true});writeFileSync(out,JSON.stringify(receipt,null,2)+'\n');
 globalThis.console.log(JSON.stringify({coverage:receipt.coverage,gaps:receipt.gaps,head:receipt.head,authorizesMerge:false}));
 if(receipt.coverage==='INCOMPLETE')process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await main();
