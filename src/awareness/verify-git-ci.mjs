// Read-only ground truth through FCR's existing RepositoryProvider. The caller
// must supply a trusted registry connection and check policy, not agent claims.
const SHA=/^[a-f0-9]{40}$/;
const ID=/^[a-z0-9][a-z0-9_.-]{0,119}$/;
const REPO=/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
function branchName(ref){
  if(typeof ref!=='string'||!ref.startsWith('refs/heads/'))return null;
  const b=ref.slice(11);
  if(!/^[A-Za-z0-9][A-Za-z0-9_.\/-]{0,127}$/.test(b)||b.includes('..')||b.includes('//')||b.split('/').some(p=>p.startsWith('.')||p.endsWith('.')||p.endsWith('.lock')||!p))return null;
  return b;
}
const exactSha=value=>typeof value==='string'&&SHA.test(value);
export async function verifyGitCi({provider,connection,claim,requiredChecks}){
  const projectId=connection?.projectId,repository=connection?.repository,expected=claim?.sha,ref=claim?.ref,branch=branchName(ref);
  const receipt=(status,reason,checks=[])=>({contract:'fcr/awareness-git-ci-observation@1',status,reason,projectId:typeof projectId==='string'?projectId:null,repository:typeof repository==='string'?repository:null,ref:typeof ref==='string'?ref:null,expectedSha:exactSha(expected)?expected:null,observedAt:new Date().toISOString(),checks,authorizesExecution:false});
  if(typeof projectId!=='string'||!ID.test(projectId)||typeof repository!=='string'||!REPO.test(repository)||!exactSha(expected)||!branch||connection.provider!=='github'||provider?.name!=='github')return receipt('UNKNOWN','invalid_scope_or_claim');
  if(!Array.isArray(requiredChecks)||requiredChecks.length===0||requiredChecks.length>99)return receipt('UNKNOWN','invalid_check_policy');
  const policy=requiredChecks.map(x=>({name:x?.name,issuerId:x?.issuerId}));
  if(policy.some(x=>typeof x.name!=='string'||!x.name.trim()||x.name.length>255||typeof x.issuerId!=='string'||!/^[1-9][0-9]{0,19}$/.test(x.issuerId))||new Set(policy.map(x=>x.name)).size!==policy.length)return receipt('UNKNOWN','invalid_check_policy');
  try{
    const p=await provider.getProject(projectId);
    if(!p||p.projectId!==projectId||p.provider!=='github'||p.isActive!==true||typeof p.locator!=='string'||p.locator.toLowerCase()!==repository.toLowerCase())return receipt('CONFLICT','repository_identity_mismatch');
    const first=await provider.resolveRef(projectId,branch);
    if(!exactSha(first))return receipt('UNKNOWN','invalid_ref_observation');
    if(first!==expected)return receipt('CONFLICT','ref_sha_mismatch');
    const signals=await provider.listVerificationSignals(projectId,expected);
    // The current provider fetches one page of up to 100 latest check runs.
    // At capacity, completeness is unknown; do not infer uniqueness.
    if(!Array.isArray(signals)||signals.length>=100)return receipt('UNKNOWN','check_coverage_unproven');
    const checks=[];
    for(const need of policy){
      const found=signals.filter(x=>x?.name===need.name);
      if(found.length!==1)return receipt('UNKNOWN','missing_or_ambiguous_check');
      const check=found[0];
      if(check.commitSha!==expected||check.provider!=='github'||check.issuer?.kind!=='app'||check.issuer.id!==need.issuerId)return receipt('CONFLICT','check_identity_mismatch');
      if(check.status!=='passed')return receipt(check.status==='failed'?'CONFLICT':'UNKNOWN','check_not_passed');
      if(typeof check.id!=='string'||!/^[1-9][0-9]{0,19}$/.test(check.id))return receipt('UNKNOWN','invalid_check_identity');
      checks.push({name:need.name,id:check.id,issuerId:need.issuerId});
    }
    const last=await provider.resolveRef(projectId,branch);
    if(!exactSha(last))return receipt('UNKNOWN','invalid_ref_readback');
    if(last!==expected)return receipt('CONFLICT','ref_moved_during_read');
    return receipt('VERIFIED','exact_ref_and_configured_checks_observed',checks);
  }catch{return receipt('UNKNOWN','provider_read_unavailable');}
}
