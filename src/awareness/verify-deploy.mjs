// Server-only read port. The trusted release resolver must verify the provenance
// of the build-to-version binding independently of the caller's claim.
const SHA=/^[a-f0-9]{40}$/;
const ETAG=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const ID=/^[a-z0-9][a-z0-9_-]{0,119}$/;
const REPO=/^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/;
const valid=(value,pattern)=>typeof value==='string'&&pattern.test(value);
function latest(rows){
  if(!Array.isArray(rows)||rows.length===0||rows.length>100)return null;
  let previous=Infinity;
  for(const d of rows){const time=Date.parse(d?.created_on);if(!valid(d?.id,UUID)||!Number.isFinite(time)||time>=previous)return null;previous=time;}
  const d=rows[0];
  if(d.strategy!=='percentage'||!Array.isArray(d.versions)||d.versions.length!==1||d.versions[0].percentage!==100||!valid(d.versions[0].version_id,UUID))return null;
  return {id:d.id,versionId:d.versions[0].version_id};
}
export async function verifyWorkerDeployment({target,expectedSha,resolveTrustedRelease,readDeployments,readVersion}){
  const scope={project:target?.project,repository:target?.repository,environment:target?.environment,accountId:target?.accountId,worker:target?.worker};
  const result=(status,reason)=>Object.freeze({contract:'fcr/awareness-worker-deployment@1',status,reason,project:valid(scope.project,ID)?scope.project:null,environment:valid(scope.environment,ID)?scope.environment:null,expectedSha:valid(expectedSha,SHA)?expectedSha:null,observedAt:new Date().toISOString(),runtimeHealthVerified:false,authorizesExecution:false});
  if(!valid(scope.project,ID)||!valid(scope.repository,REPO)||!valid(scope.environment,ID)||!valid(scope.accountId,/^[a-f0-9]{32}$/)||!valid(scope.worker,ID)||!valid(expectedSha,SHA))return result('UNKNOWN','invalid_scope_or_claim');
  try{
    const found=await resolveTrustedRelease(Object.freeze({...scope}),expectedSha);
    if(!found)return result('UNKNOWN','trusted_release_mapping_missing');
    const release={...found};
    if(Object.keys(scope).some(k=>release[k]!==scope[k])||release.commitSha!==expectedSha||!valid(release.versionId,UUID)||!valid(release.scriptEtag,ETAG))return result('CONFLICT','release_mapping_mismatch');
    const first=latest(await readDeployments(Object.freeze({...scope})));
    if(!first)return result('UNKNOWN','deployment_coverage_unproven');
    if(first.versionId!==release.versionId)return result('CONFLICT','active_version_mismatch');
    const v=await readVersion(Object.freeze({...scope}),first.versionId);
    if(v?.id!==first.versionId||v?.resources?.script?.etag!==release.scriptEtag)return result('CONFLICT','version_content_mismatch');
    const last=latest(await readDeployments(Object.freeze({...scope})));
    if(!last)return result('UNKNOWN','deployment_readback_unavailable');
    if(last.id!==first.id||last.versionId!==first.versionId)return result('CONFLICT','deployment_changed_during_read');
    return result('VERIFIED','provider_deployment_matches_trusted_release');
  }catch{return result('UNKNOWN','provider_or_release_read_unavailable');}
}
