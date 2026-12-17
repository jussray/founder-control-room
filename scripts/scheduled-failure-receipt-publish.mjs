import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const SCHEDULED_FAILURE_RECEIPT_CONTRACT='fcr/scheduled-failure-receipt@v2';
export const SCHEDULED_FAILURE_INGEST_URL='https://api.foundercontrolroom.org/ingest/scheduled-failure-receipts';
export const SCHEDULED_FAILURE_OIDC_AUDIENCE=SCHEDULED_FAILURE_INGEST_URL;
const REPOSITORY='jussray/founder-control-room',FULL_SHA=/^[a-f0-9]{40}$/;
const PERSISTABLE=new Set(["security-or-authority-review","payment-review","executed-failure-review","interrupted-review","conditional-job-review","zero-step-failure-review","workflow-no-jobs","historical-head","superseded-attempt"]),NON_SUCCESS=new Set(["failure","cancelled","timed_out","action_required","stale","startup_failure","skipped","neutral"]);
const positive=value=>Number.isSafeInteger(value)&&value>0;
export function buildScheduledFailureReceiptEnvelope(eventRun,classification,classifierSha){
  if(!eventRun||!classification||!PERSISTABLE.has(classification.disposition))return null;
  if(eventRun.head_repository?.full_name!==REPOSITORY||eventRun.head_branch!=='main')throw Error('INVALID_EVENT_REPOSITORY');
  if(!positive(eventRun.id)||!positive(eventRun.run_attempt)||!positive(eventRun.workflow_id))throw Error('INVALID_EVENT_IDENTITY');
  if(!FULL_SHA.test(eventRun.head_sha)||!FULL_SHA.test(classifierSha))throw Error('INVALID_EVENT_SHA');
  if(typeof eventRun.name!=='string'||!eventRun.name.trim()||eventRun.name.length>200)throw Error('INVALID_WORKFLOW_NAME');
  if(!NON_SUCCESS.has(eventRun.conclusion))throw Error('INVALID_RUN_CONCLUSION');
  const recommendedOwner=typeof classification.recommendedOwner==='string'&&classification.recommendedOwner.trim()?classification.recommendedOwner.trim():null;
  return {contract:SCHEDULED_FAILURE_RECEIPT_CONTRACT,repository:REPOSITORY,classifierSha,runId:eventRun.id,runAttempt:eventRun.run_attempt,headSha:eventRun.head_sha,workflowId:eventRun.workflow_id,workflowName:eventRun.name,runConclusion:eventRun.conclusion,disposition:classification.disposition,recommendedOwner};
}
export async function requestGitHubOidcToken({requestUrl,requestToken,audience=SCHEDULED_FAILURE_OIDC_AUDIENCE,fetchImpl=fetch}){
  if(typeof requestUrl!=='string'||!requestUrl||typeof requestToken!=='string'||!requestToken)throw Error('OIDC_REQUEST_UNAVAILABLE');
  const url=new URL(requestUrl);url.searchParams.set('audience',audience);
  const response=await fetchImpl(url,{headers:{authorization:'Bearer '+requestToken,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('OIDC_REQUEST_FAILED');const payload=await response.json();if(typeof payload?.value!=='string'||!payload.value)throw Error('OIDC_TOKEN_MISSING');return payload.value;
}
export async function publishScheduledFailureReceipt({eventRun,classification,classifierSha,requestUrl,requestToken,fetchImpl=fetch}){
  const envelope=buildScheduledFailureReceiptEnvelope(eventRun,classification,classifierSha);
  if(!envelope)return {persisted:false,reason:'non_persistable_disposition'};
  const token=await requestGitHubOidcToken({requestUrl,requestToken,fetchImpl});
  const response=await fetchImpl(SCHEDULED_FAILURE_INGEST_URL,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json','user-agent':'fcr-scheduled-failure-classification'},body:JSON.stringify(envelope),redirect:'error',signal:AbortSignal.timeout(15000)});
  const body=await response.json().catch(()=>null);if(!response.ok||body?.accepted!==true||body.contract!==SCHEDULED_FAILURE_RECEIPT_CONTRACT||body.mutationAuthorized!==false||body.mergeAuthorized!==false||body.deployAuthorized!==false||!((response.status===201&&body.storage==='stored'&&body.duplicate===false)||(response.status===200&&body.storage==='duplicate'&&body.duplicate===true)))throw Error('SCHEDULED_FAILURE_RECEIPT_INGEST_FAILED');
  return {persisted:true,duplicate:body.duplicate===true,storage:body.storage??null};
}
async function main(){
  const event=JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'));
  const classification=JSON.parse(readFileSync(process.env.CLASSIFICATION_RECEIPT_PATH,'utf8'));
  const result=await publishScheduledFailureReceipt({eventRun:event.workflow_run,classification,classifierSha:process.env.GITHUB_SHA,requestUrl:process.env.ACTIONS_ID_TOKEN_REQUEST_URL,requestToken:process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN});
  if(!result.persisted)console.log('SCHEDULED_FAILURE_RECEIPT_SKIPPED');
  else if(result.duplicate)console.log('SCHEDULED_FAILURE_RECEIPT_DUPLICATE');
  else console.log('SCHEDULED_FAILURE_RECEIPT_STORED');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){main().catch(()=>{console.error('SCHEDULED_FAILURE_RECEIPT_PUBLISH_FAILED');process.exitCode=1;});}
