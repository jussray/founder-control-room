import {readFileSync,writeFileSync} from 'node:fs';
import {isAbsolute,join} from 'node:path';
import {pathToFileURL} from 'node:url';
export const SCHEDULED_FAILURE_RECEIPT_CONTRACT='fcr/scheduled-failure-receipt@v2';
export const SCHEDULED_FAILURE_INGEST_URL='https://api.foundercontrolroom.org/ingest/scheduled-failure-receipts';
export const SCHEDULED_FAILURE_OIDC_AUDIENCE=SCHEDULED_FAILURE_INGEST_URL;
const REPOSITORY='jussray/founder-control-room',FULL_SHA=/^[a-f0-9]{40}$/;
const PERSISTABLE=new Set(["security-or-authority-review","payment-review","executed-failure-review","interrupted-review","conditional-job-review","zero-step-failure-review","workflow-no-jobs","historical-head","superseded-attempt"]),NON_SUCCESS=new Set(["failure","cancelled","timed_out","action_required","stale","startup_failure","skipped","neutral"]);
const FAILURE_STAGE = Object.freeze({
  oidcTransport: 'OIDC_TRANSPORT',
  oidcResponse: 'OIDC_RESPONSE',
  ingressTransport: 'INGRESS_TRANSPORT',
  ingressResponse: 'INGRESS_RESPONSE',
  ingressReceipt: 'INGRESS_RECEIPT',
});
const HTTP_403_OBSERVATION = Object.freeze({
  challenge: 'CHALLENGE_HEADER_OBSERVED',
  service: 'SERVICE_HEADER_OBSERVED',
  ambiguous: 'CONFLICTING_HEADERS_OBSERVED',
  unattributed: 'NO_RECOGNIZED_HEADERS',
});
function isCfRay(value) {
  return typeof value === 'string' && /^[0-9a-fA-F]{16}(?:-[A-Z]{3})?$/.test(value);
}
function safeCfRay(response) {
  const value = response?.headers?.get?.('cf-ray');
  return isCfRay(value) ? value : undefined;
}
// The full observation stays runner-local. Only the strictly validated CF-Ray
// correlation ID is emitted to the public job log. Never log the response body,
// URL, request, token, or an unvalidated header value.
function retainIngressObservation(failure) {
  if (!isCfRay(failure.cfRay) || !Number.isInteger(failure.httpStatus)
    || failure.httpStatus < 300 || failure.httpStatus > 599) return false;
  const runnerTemp = process.env.RUNNER_TEMP;
  if (!runnerTemp || !isAbsolute(runnerTemp)) return false;
  try {
    writeFileSync(join(runnerTemp, 'scheduled-failure-ingress-observation.json'),
      JSON.stringify({schema:'fcr/scheduled-failure-ingress-observation@v1',
        cfRay:failure.cfRay,httpStatus:failure.httpStatus})+'\n',
      {encoding:'utf8',mode:0o600,flag:'wx'});
    return true;
  } catch {
    return false;
  }
}
function observeForbiddenResponse(response) {
  if (response?.status !== 403) return undefined;
  const header = (name) => response.headers?.get?.(name);
  const challenge = header('cf-mitigated') === 'challenge';
  const service = header('x-founder-control-room-service') === 'founder-control-room';
  // These are observations, not authenticated provenance or permission to retry.
  if (challenge && service) return HTTP_403_OBSERVATION.ambiguous;
  if (challenge) return HTTP_403_OBSERVATION.challenge;
  if (service) return HTTP_403_OBSERVATION.service;
  return HTTP_403_OBSERVATION.unattributed;
}
class PublisherFailure extends Error {
  constructor(message, stage, httpStatus, forbiddenObservation, cfRay) {
    super(message);
    this.stage = stage;
    if (Number.isInteger(httpStatus) && httpStatus >= 300 && httpStatus <= 599) {
      this.httpStatus = httpStatus;
    }
    if (isCfRay(cfRay)) this.cfRay = cfRay;
    if (httpStatus === 403 && Object.values(HTTP_403_OBSERVATION).includes(forbiddenObservation)) {
      this.forbiddenObservation = forbiddenObservation;
    }
  }
}
export function scheduledReceiptFailureStage(failure) {
  return failure instanceof PublisherFailure && Object.values(FAILURE_STAGE).includes(failure.stage)
    ? failure.stage : 'UNCLASSIFIED';
}
async function requestAtStage(fetchImpl, url, options, stage) {
  try { return await fetchImpl(url, options); }
  catch { throw new PublisherFailure('SCHEDULED_FAILURE_RECEIPT_REQUEST_FAILED', stage); }
}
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
  const response=await requestAtStage(fetchImpl,url,{headers:{authorization:'Bearer '+requestToken,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)},FAILURE_STAGE.oidcTransport);
  if(!response.ok)throw new PublisherFailure('OIDC_REQUEST_FAILED',FAILURE_STAGE.oidcResponse);const payload=await response.json().catch(()=>null);if(typeof payload?.value!=='string'||!payload.value)throw new PublisherFailure('OIDC_TOKEN_MISSING',FAILURE_STAGE.oidcResponse);return payload.value;
}
export async function publishScheduledFailureReceipt({eventRun,classification,classifierSha,requestUrl,requestToken,fetchImpl=fetch}){
  const envelope=buildScheduledFailureReceiptEnvelope(eventRun,classification,classifierSha);
  if(!envelope)return {persisted:false,reason:'non_persistable_disposition'};
  const token=await requestGitHubOidcToken({requestUrl,requestToken,fetchImpl});
  const response=await requestAtStage(fetchImpl,SCHEDULED_FAILURE_INGEST_URL,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json','user-agent':'fcr-scheduled-failure-classification'},body:JSON.stringify(envelope),redirect:'error',signal:AbortSignal.timeout(15000)},FAILURE_STAGE.ingressTransport);
  if(!response.ok)throw new PublisherFailure('SCHEDULED_FAILURE_RECEIPT_INGEST_FAILED',FAILURE_STAGE.ingressResponse,response.status,observeForbiddenResponse(response),safeCfRay(response));
  const body=await response.json().catch(()=>null);if(body?.accepted!==true||body.contract!==SCHEDULED_FAILURE_RECEIPT_CONTRACT||body.mutationAuthorized!==false||body.mergeAuthorized!==false||body.deployAuthorized!==false||!((response.status===201&&body.storage==='stored'&&body.duplicate===false)||(response.status===200&&body.storage==='duplicate'&&body.duplicate===true)))throw new PublisherFailure('SCHEDULED_FAILURE_RECEIPT_INGEST_FAILED',FAILURE_STAGE.ingressReceipt);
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
function logPublishFailure(failure) {
  console.error('SCHEDULED_FAILURE_RECEIPT_PUBLISH_FAILED');
  switch (scheduledReceiptFailureStage(failure)) {
    case FAILURE_STAGE.oidcTransport: console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_OIDC_TRANSPORT'); break;
    case FAILURE_STAGE.oidcResponse: console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_OIDC_RESPONSE'); break;
    case FAILURE_STAGE.ingressTransport: console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_INGRESS_TRANSPORT'); break;
    case FAILURE_STAGE.ingressReceipt: console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_INGRESS_RECEIPT'); break;
    case FAILURE_STAGE.ingressResponse:
      console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_INGRESS_RESPONSE');
      switch (failure.httpStatus) {
        case 400: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_400'); break;
        case 401: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_401'); console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_OIDC_REJECTED_CHECK_DEPLOYED_WORKER_VERSION'); break;
        case 403:
          console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_403');
          switch (failure.forbiddenObservation) {
            case HTTP_403_OBSERVATION.challenge: console.error('SCHEDULED_FAILURE_RECEIPT_403_CHALLENGE_HEADER_OBSERVED'); break;
            case HTTP_403_OBSERVATION.service: console.error('SCHEDULED_FAILURE_RECEIPT_403_SERVICE_HEADER_OBSERVED'); break;
            case HTTP_403_OBSERVATION.ambiguous: console.error('SCHEDULED_FAILURE_RECEIPT_403_CONFLICTING_HEADERS_OBSERVED'); break;
            default: console.error('SCHEDULED_FAILURE_RECEIPT_403_NO_RECOGNIZED_HEADERS');
          }
          break;
        case 404: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_404'); break;
        case 409: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_409'); break;
        case 429: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_429'); break;
        case 503: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_503'); break;
        default: console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_OTHER');
      }
      if (isCfRay(failure.cfRay)) {
        console.error('SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED');
        if (retainIngressObservation(failure)) {
          console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_LOCAL');
        } else {
          console.error('SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_NOT_RETAINED');
        }
      }
      break;
    default: console.error('SCHEDULED_FAILURE_RECEIPT_STAGE_UNCLASSIFIED');
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(failure=>{logPublishFailure(failure);process.exitCode=1;});
}
