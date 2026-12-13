import {pathToFileURL} from 'node:url';
export const TARGETS=Object.freeze(["jussray/aegis","jussray/sarissa","jussray/medusa","jussray/juss-protect-me","jussray/juss-protect-me-2","jussray/ProofPrint"]);
export function buildPlan(i){
 const fail=m=>{throw Error("PROTECTION_PLAN_BLOCKED: "+m)};
 const {repository,expectedMain,expectedHead,main,pr,rulesets,checks,contexts,reviewerConfirmed}=i;
 const sha=/^[a-f0-9]{40}$/;
 if(!TARGETS.includes(repository))fail("repository not allowlisted");
 if(!sha.test(expectedMain||"")||!sha.test(expectedHead||""))fail("exact SHAs required");
 if(main?.commit?.sha!==expectedMain||main?.protected!==false)fail("main changed or already protected");
 if(!Array.isArray(rulesets)||rulesets.length!==0)fail("existing or unknown rulesets require separate reconciliation");
 if(pr?.state!=="open"||pr.draft!==false||pr.base?.ref!=="main"||pr.base?.repo?.full_name!==repository||pr.head?.repo?.full_name!==repository||pr.base?.sha!==expectedMain||pr.head?.sha!==expectedHead)fail("ineligible or stale PR");
 if(reviewerConfirmed!==true)fail("independent reviewer confirmation required");
 if(!Array.isArray(contexts)||!contexts.length||new Set(contexts).size!==contexts.length||contexts.some(x=>typeof x!=="string"||!x.trim()))fail("explicit unique check names required");
 if(!Array.isArray(checks?.check_runs)||checks.total_count!==checks.check_runs.length||checks.total_count>=100)fail("incomplete check results");
 if(checks.check_runs.some(x=>x.head_sha!==expectedHead||x.status!=="completed"||!["success","skipped","neutral"].includes(x.conclusion)))fail("incomplete, mismatched or failing head checks");
 const required=contexts.map(context=>{
  const m=checks.check_runs.filter(x=>x.name===context);
  if(!m.length||m.some(x=>x.conclusion!=="success"||x.app?.slug!=="github-actions"||!Number.isSafeInteger(x.app?.id)||x.app.id<=0)||new Set(m.map(x=>x.app.id)).size!==1)fail("required context lacks unambiguous successful Actions proof: "+context);
  return {context,integration_id:m[0].app.id};
 });
 return {contract:"fcr/defensive-os-ruleset-plan@1",repository,expectedMain,expectedHead,applied:false,providerMutationAuthority:false,payload:{name:"Defensive OS main protection",target:"branch",enforcement:"active",bypass_actors:[],conditions:{ref_name:{include:["refs/heads/main"],exclude:[]}},rules:[{type:"deletion"},{type:"non_fast_forward"},{type:"pull_request",parameters:{required_approving_review_count:1,dismiss_stale_reviews_on_push:true,require_code_owner_review:false,require_last_push_approval:true,required_review_thread_resolution:true}},{type:"required_status_checks",parameters:{strict_required_status_checks_policy:true,required_status_checks:required}}]}};
}

export async function collectPlan({repository,prNumber,expectedMain,expectedHead,contexts,reviewerConfirmed,token,request=fetch}){
 if(!TARGETS.includes(repository)||!Number.isSafeInteger(prNumber)||prNumber<1||!(/^[a-f0-9]{40}$/).test(expectedMain||"")||!(/^[a-f0-9]{40}$/).test(expectedHead||""))throw Error("Invalid plan subject");
 if(!token)throw Error("Owner-approved read credential required");
 const root="https://api.github.com/repos/"+repository;
 const get=async path=>{
  const r=await request(root+path,{method:"GET",redirect:"error",signal:AbortSignal.timeout(15000),headers:{Accept:"application/vnd.github+json",Authorization:"Bearer "+token,"X-GitHub-Api-Version":"2022-11-28"}});
  if(!r.ok)throw Error("GitHub read unavailable: HTTP "+r.status);
  if(r.headers.get("link")?.includes('rel="next"'))throw Error("Incomplete paginated provider result");
  return r.json();
 };
 const read=()=>Promise.all([get("/branches/main"),get("/pulls/"+prNumber),get("/rulesets?includes_parents=true&per_page=100"),get("/commits/"+expectedHead+"/check-runs?filter=latest&per_page=100")]);
 const make=([main,pr,rulesets,checks])=>buildPlan({repository,expectedMain,expectedHead,main,pr,rulesets,checks,contexts,reviewerConfirmed});
 const first=make(await read()),second=make(await read());
 if(JSON.stringify(first)!==JSON.stringify(second))throw Error("Provider plan drift; reacquire evidence");
 return second;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  const [repository,prNumber,expectedMain,expectedHead,flag,...contexts]=process.argv.slice(2);
  if(flag!=="--independent-reviewer-confirmed")throw Error("Explicit reviewer confirmation required");
  console.log(JSON.stringify(await collectPlan({repository,prNumber:Number(prNumber),expectedMain,expectedHead,contexts,reviewerConfirmed:true,token:process.env.FCR_GITHUB_RULESET_READ_TOKEN}),null,2));
 }catch(e){console.error("Plan blocked: "+e.message);process.exitCode=1;}
}
