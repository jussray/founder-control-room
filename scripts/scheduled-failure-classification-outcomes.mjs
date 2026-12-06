// Read-only exact-attempt classification. Never authorizes execution or a retry.
const REPOSITORY="jussray/founder-control-room";
const scheduledWorkflows=new Set(["Se'kret Bip Adapter Freshness","Portfolio Project Adapter Freshness","Juss & Co portfolio evidence sync","Portfolio Actions and Stale Evidence Audit","PR Hygiene"]);
const mainPushWorkflows=new Set(["CI","Playwright E2E","Verification Core","Documentation Truth","PR Continuity","Control Room Test Ledger","Repo Reality Evidence","Founder Repo Cycle","Sauce Guard + Source Guard","Main Release Provenance","Portfolio Design OS Contract","Agent Contract v1","Cloudflare + Local Parallel Preflight","Create/Delete Branch for Pull Request","Media Visual Grammar Contract","Work Supersession Contract","Independent Review Contract Tests (advisory)","FCR Search Console and Evidence Intelligence","AI Skills README paths"]);
const knownOutcomes=["success","failure","cancelled","timed_out","action_required","stale","startup_failure","skipped","neutral"];
const validSha=v=>typeof v==='string'&&/^[a-f0-9]{40}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const eligibleRun=r=>r?.head_repository?.full_name===REPOSITORY&&r.head_branch==='main'&&r.status==='completed'&&((r.event==='schedule'&&scheduledWorkflows.has(r.name))||(r.event==='push'&&mainPushWorkflows.has(r.name)))&&validSha(r.head_sha)&&positive(r.id)&&positive(r.workflow_id)&&positive(r.run_attempt)&&knownOutcomes.includes(r.conclusion);
export function classifyCompletedAttempt(run,jobsPage){
 const receipt=(disposition,owner,counts={})=>({disposition,recommendedOwner:owner,counts,mutationAuthorized:false,retryAuthorized:false,mergeAuthorized:false,deploymentVerified:false});
 if(!eligibleRun(run))return receipt('unsupported-subject','Founder Control Room');
 const jobs=jobsPage?.jobs;
 if(!Array.isArray(jobs)||!Number.isSafeInteger(jobsPage.total_count)||jobsPage.total_count!==jobs.length||jobs.length>=100)return receipt('evidence-missing','SOL');
 if(jobs.length===0)return receipt('workflow-no-jobs','Founder Control Room');
 if(jobs.some(j=>!positive(j?.id)||j.run_id!==run.id||j.head_sha!==run.head_sha||(Object.hasOwn(j,'run_attempt')&&j.run_attempt!==run.run_attempt)||j.status!=='completed'||!knownOutcomes.includes(j.conclusion)||typeof j.name!=='string'||!Array.isArray(j.steps)||j.steps.some(s=>!positive(s?.number)||typeof s.name!=='string'||!knownOutcomes.includes(s.conclusion))||new Set(j.steps.map(s=>s.number)).size!==j.steps.length)||new Set(jobs.map(j=>j.id)).size!==jobs.length)return receipt('evidence-missing','SOL');
 const counts={};for(const j of jobs)counts[j.conclusion]=(counts[j.conclusion]||0)+1;
 const failed=jobs.filter(j=>j.conclusion==='failure');
 const security=/gitguardian|secret.scan|codeql|vulnerabilit|security|branch.protection|authority|ruleset/i;
 const payment=/stripe|billing|checkout|payment|entitlement|jusspay/i;
 const failedNames=failed.flatMap(j=>[j.name,...j.steps.filter(s=>s.conclusion==='failure').map(s=>s.name)]);
 if(failedNames.some(n=>security.test(n)))return receipt('security-or-authority-review','Founder Control Room / Protect Me Model Two',counts);
 if(failedNames.some(n=>payment.test(n)))return receipt('payment-review','Founder Control Room / JussPay',counts);
 const executed=failed.some(j=>j.steps.some(s=>s.conclusion==='failure'));
 if(executed)return receipt('executed-failure-review','Chief / PromptOS',counts);
 if(jobs.some(j=>['cancelled','timed_out','action_required','stale','startup_failure'].includes(j.conclusion))||['cancelled','timed_out','action_required','stale','startup_failure'].includes(run.conclusion))return receipt('interrupted-review','Founder Control Room',counts);
 if(jobs.some(j=>['skipped','neutral'].includes(j.conclusion))||['skipped','neutral'].includes(run.conclusion))return receipt('conditional-job-review','Founder Control Room / SOL',counts);
 if(failed.length&&failed.every(j=>j.steps.length===0))return receipt('zero-step-failure-review','Founder Control Room',counts);
 return receipt('evidence-missing','SOL',counts);
}
// A recommendation is not approval. Only known source-check failures can enter the existing bounded proposal lane.
export function deriveRepairHandoff(run,jobsPage,classification){
 const hold=(reason,failedChecks=[])=>({state:'HOLD',reason,proposalEligible:false,failedChecks,mutationAuthorized:false,retryAuthorized:false,mergeAuthorized:false,deployAuthorized:false});
 if(classification?.disposition!=='executed-failure-review'||run?.name!=='CI'||run.event!=='push'||run.conclusion!=='failure'||run.run_attempt!==1)return hold('non_proposal_classification');
 const observed=classifyCompletedAttempt(run,jobsPage);
 if(observed.disposition!==classification.disposition)return hold('classification_mismatch');
 const jobs=jobsPage.jobs;
 const known=new Map([['Test','Run tests'],['Lint','Lint'],['Type check','Type check']]);
 if(jobs.some(j=>!['success','failure'].includes(j.conclusion)))return hold('mixed_or_conditional_job_outcome');
 const failedChecks=[];
 const executedTestStep='Run tests and capture executed-test JSON';
 const coverageGateStep='Fail if any discovered Vitest test was skipped, pending, or todo';
 let testEvidenceReason;
 for(const j of jobs.filter(x=>x.conclusion==='failure')){
  const failures=j.steps.filter(s=>s.conclusion==='failure');
  if(j.name==='Required Gate'&&failures.length===1&&failures[0].name==='Enforce load-bearing CI results')continue;
  if(j.name==='Test'&&j.steps.some(s=>s.name===executedTestStep||s.name===coverageGateStep)){
   const executed=j.steps.filter(s=>s.name===executedTestStep);
   const gate=j.steps.filter(s=>s.name===coverageGateStep);
   if(testEvidenceReason||executed.length!==1||gate.length!==1||executed[0].number>=gate[0].number||
      ![executed[0],gate[0]].every(s=>['success','failure'].includes(s.conclusion))||
      !failures.length||failures.some(s=>s!==executed[0]&&s!==gate[0]))return hold('unrecognized_failure_step');
   testEvidenceReason=executed[0].conclusion==='failure'
    ?'executed_test_failure_requires_source_review':'test_execution_evidence_requires_review';
   failedChecks.push(...failures.map(s=>({job:'Test',step:s.name})));
   continue;
  }
  if(!known.has(j.name)||failures.length!==1||failures[0].name!==known.get(j.name))return hold('unrecognized_failure_step');
  failedChecks.push({job:j.name,step:failures[0].name});
 }
 if(testEvidenceReason)return hold(testEvidenceReason,failedChecks);
 if(!failedChecks.length)return hold('no_known_causal_check');
 return {state:'LOCAL_PROPOSAL_ELIGIBLE',reason:'known_failed_source_check',proposalEligible:true,failedChecks,mutationAuthorized:false,retryAuthorized:false,mergeAuthorized:false,deployAuthorized:false};
}

export async function readCompletedAttempt({eventRun,read}={}){
 const blocked=reason=>({disposition:reason,recommendedOwner:'SOL',counts:{},mutationAuthorized:false,retryAuthorized:false,mergeAuthorized:false,deploymentVerified:false});
 if(!eligibleRun(eventRun)||eventRun.conclusion==='success'||typeof read!=='function')return blocked('unsupported-subject');
 const branchPath='/repos/'+REPOSITORY+'/branches/main';
 const latestPath='/repos/'+REPOSITORY+'/actions/runs/'+eventRun.id;
 const attempt=latestPath+'/attempts/'+eventRun.run_attempt;
 const sameIdentity=r=>eligibleRun(r)&&['id','workflow_id','run_attempt','name','event','head_sha','conclusion'].every(k=>r[k]===eventRun[k]);
 const latestDisposition=r=>{
  if(r?.id===eventRun.id&&r.workflow_id===eventRun.workflow_id&&r.head_sha===eventRun.head_sha&&positive(r.run_attempt)&&r.run_attempt>eventRun.run_attempt)return 'superseded-attempt';
  return sameIdentity(r)?null:'attempt-identity-mismatch';
 };
 try{
  const before=await read(branchPath);
  if(before?.name!=='main'||!validSha(before.commit?.sha))return blocked('current-head-unknown');
  if(before.commit.sha!==eventRun.head_sha)return blocked('historical-head');
  const latestBefore=latestDisposition(await read(latestPath));
  if(latestBefore)return blocked(latestBefore);
  const [run,page]=await Promise.all([read(attempt),read(attempt+'/jobs?per_page=100')]);
  if(!sameIdentity(run))return blocked('attempt-identity-mismatch');
  const latestAfter=latestDisposition(await read(latestPath));
  if(latestAfter)return blocked(latestAfter);
  const after=await read(branchPath);
  if(after?.name!=='main'||after.commit?.sha!==before.commit.sha)return blocked('current-head-moved');
  const classification=classifyCompletedAttempt(run,page);
  return {repository:REPOSITORY,headSha:run.head_sha,runId:run.id,runAttempt:run.run_attempt,workflowId:run.workflow_id,runConclusion:run.conclusion,...classification,handoff:deriveRepairHandoff(run,page,classification)};
 }catch{return blocked('provider-readback-unavailable');}
}
