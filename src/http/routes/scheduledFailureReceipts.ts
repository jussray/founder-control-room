import type { Request, RequestHandler, Response } from 'express';
import {SCHEDULED_FAILURE_RECEIPT_DISPOSITIONS,scheduledFailureReceiptStore,type ScheduledFailureReceipt,type ScheduledFailureReceiptDisposition,type ScheduledFailureReceiptStore} from '../../lib/scheduledFailureReceiptStore.js';
import {verifyGitHubActionsOidcToken} from '../../security/githubActionsOidc.js';
export const SCHEDULED_FAILURE_RECEIPT_CONTRACT='fcr/scheduled-failure-receipt@v2' as const;
export const SCHEDULED_FAILURE_RECEIPT_PATH='/ingest/scheduled-failure-receipts' as const;
export const SCHEDULED_FAILURE_OIDC_AUDIENCE='https://api.foundercontrolroom.org/ingest/scheduled-failure-receipts' as const;
export const SCHEDULED_FAILURE_WORKFLOW_REF='jussray/founder-control-room/.github/workflows/scheduled-failure-classification.yml@refs/heads/main' as const;
// Exact OIDC subject for this repository on main, in both GitHub formats:
// legacy name-only and immutable owner/repo-id. Either reinforces the same
// repository+ref restriction checked below; no other subject is accepted.
export const SCHEDULED_FAILURE_OIDC_SUBJECTS=[
  'repo:jussray/founder-control-room:ref:refs/heads/main',
  'repo:jussray@286642846/founder-control-room@1297073630:ref:refs/heads/main',
] as const;
const REPOSITORY='jussray/founder-control-room' as const, REF='refs/heads/main' as const, FULL_SHA=/^[a-f0-9]{40}$/;
const RUN_CONCLUSIONS=new Set(["failure","cancelled","timed_out","action_required","stale","startup_failure","skipped","neutral"]), DISPOSITIONS=new Set<string>(SCHEDULED_FAILURE_RECEIPT_DISPOSITIONS);
const BODY_KEYS=new Set(['contract','repository','classifierSha','runId','runAttempt','headSha','workflowId','workflowName','runConclusion','disposition','recommendedOwner']);
export interface ScheduledFailureReceiptIngressDependencies {
  store?:ScheduledFailureReceiptStore; verifyOidc?:(token:string,classifierSha:string,now:Date)=>Promise<void>; now?:()=>Date;
}
function headers(res:Response){res.set({'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});}
function positiveInteger(value:unknown):value is number{return Number.isSafeInteger(value)&&Number(value)>0;}
function parseBody(value:unknown):ScheduledFailureReceipt|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null; const body=value as Record<string,unknown>;
  if(Object.keys(body).some(key=>!BODY_KEYS.has(key)))return null;
  if(body.contract!==SCHEDULED_FAILURE_RECEIPT_CONTRACT||body.repository!==REPOSITORY)return null;
  if(typeof body.classifierSha!=='string'||!FULL_SHA.test(body.classifierSha)||typeof body.headSha!=='string'||!FULL_SHA.test(body.headSha))return null;
  if(!positiveInteger(body.runId)||!positiveInteger(body.runAttempt)||!positiveInteger(body.workflowId))return null;
  if(typeof body.workflowName!=='string'||!body.workflowName.trim()||body.workflowName.length>200)return null;
  if(typeof body.runConclusion!=='string'||!RUN_CONCLUSIONS.has(body.runConclusion))return null;
  if(typeof body.disposition!=='string'||!DISPOSITIONS.has(body.disposition))return null;
  if(body.recommendedOwner!==null&&(typeof body.recommendedOwner!=='string'||!body.recommendedOwner.trim()||body.recommendedOwner.length>200))return null;
  return {repository:REPOSITORY,classifierSha:body.classifierSha,runId:body.runId,runAttempt:body.runAttempt,headSha:body.headSha,
    workflowId:body.workflowId,workflowName:body.workflowName,runConclusion:body.runConclusion,
    disposition:body.disposition as ScheduledFailureReceiptDisposition,recommendedOwner:body.recommendedOwner as string|null};
}
function bearerToken(req:Request):string|null{const value=req.get('authorization')??'';if(!value.startsWith('Bearer '))return null;return value.slice(7).trim()||null;}
export function createScheduledFailureReceiptIngestHandler(dependencies:ScheduledFailureReceiptIngressDependencies={}):RequestHandler{
  const store=dependencies.store??scheduledFailureReceiptStore;
  const verifyOidc=dependencies.verifyOidc??(async(token,classifierSha,now)=>{await verifyGitHubActionsOidcToken(token,{audience:SCHEDULED_FAILURE_OIDC_AUDIENCE,repository:REPOSITORY,ref:REF,sha:classifierSha,eventName:'workflow_run',workflowRef:SCHEDULED_FAILURE_WORKFLOW_REF,subject:SCHEDULED_FAILURE_OIDC_SUBJECTS},{now});});
  const now=dependencies.now??(()=>new Date());
  return async function handle(req,res){
    headers(res);const receipt=parseBody(req.body);if(!receipt)return res.status(400).json({accepted:false,error:'invalid_scheduled_failure_receipt'});
    const token=bearerToken(req);if(!token)return res.status(401).json({accepted:false,error:'github_oidc_required'});
    try{await verifyOidc(token,receipt.classifierSha,now());}catch{return res.status(401).json({accepted:false,error:'github_oidc_rejected'});}
    try{
      const storage=await store.insertOnce(receipt);
      return res.status(storage==='stored'?201:200).json({accepted:true,duplicate:storage==='duplicate',storage,contract:SCHEDULED_FAILURE_RECEIPT_CONTRACT,mutationAuthorized:false,mergeAuthorized:false,deployAuthorized:false});
    }catch(error){
      if(error instanceof Error&&error.message==='scheduled_failure_receipt_conflict')return res.status(409).json({accepted:false,error:'scheduled_failure_receipt_conflict'});
      return res.status(503).json({accepted:false,error:'scheduled_failure_receipt_store_unavailable'});
    }
  };
}
export const handleScheduledFailureReceiptIngest=createScheduledFailureReceiptIngestHandler();
