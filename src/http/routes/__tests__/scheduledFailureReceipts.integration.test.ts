import express from 'express';
import {rateLimit} from 'express-rate-limit';
import request from 'supertest';
import {describe,expect,it,vi} from 'vitest';
import {SCHEDULED_FAILURE_RECEIPT_CONTRACT,createScheduledFailureReceiptIngestHandler} from '../scheduledFailureReceipts.js';
import type {ScheduledFailureReceiptStore} from '../../../lib/scheduledFailureReceiptStore.js';

const classifierSha='b'.repeat(40),headSha='a'.repeat(40);
const body={contract:SCHEDULED_FAILURE_RECEIPT_CONTRACT,repository:'jussray/founder-control-room',classifierSha,runId:73,runAttempt:2,headSha,workflowId:12,workflowName:'CI',runConclusion:'failure',disposition:'executed-failure-review',recommendedOwner:'Chief / PromptOS'};

function appWith(result:'stored'|'duplicate'='stored',storeError?:Error){
  const insertOnce=vi.fn(async()=>{if(storeError)throw storeError;return result;});
  const store:ScheduledFailureReceiptStore={insertOnce};
  const verifyOidc=vi.fn(async()=>undefined);
  const app=express();
  const ingressRateLimit=rateLimit({windowMs:60_000,limit:60,standardHeaders:true,legacyHeaders:false});
  app.post('/ingest/scheduled-failure-receipts',ingressRateLimit,express.json(),createScheduledFailureReceiptIngestHandler({store,verifyOidc,now:()=>new Date('2026-12-05T02:30:00Z')}));
  return {app,insertOnce,verifyOidc};
}
function post(app:express.Express,payload:Record<string,unknown>=body,token='oidc-token'){
  return request(app).post('/ingest/scheduled-failure-receipts').set('authorization','Bearer '+token).send(payload);
}

describe('scheduled failure receipt ingress',()=>{
  it('stores one authenticated classification without granting mutation',async()=>{
    const h=appWith();const response=await post(h.app);
    expect(response.status).toBe(201);
    expect(response.body).toEqual({accepted:true,duplicate:false,storage:'stored',contract:SCHEDULED_FAILURE_RECEIPT_CONTRACT,mutationAuthorized:false,mergeAuthorized:false,deployAuthorized:false});
    expect(h.verifyOidc).toHaveBeenCalledWith('oidc-token',classifierSha,expect.any(Date));
    expect(h.insertOnce).toHaveBeenCalledTimes(1);
  });
  it('returns duplicate for an exact replay',async()=>{const h=appWith('duplicate');const response=await post(h.app);expect(response.status).toBe(200);expect(response.body.duplicate).toBe(true);expect(h.insertOnce).toHaveBeenCalledTimes(1);});
  it('rejects missing or invalid OIDC before storage',async()=>{
    const h=appWith();const missing=await request(h.app).post('/ingest/scheduled-failure-receipts').send(body);expect(missing.status).toBe(401);
    h.verifyOidc.mockRejectedValueOnce(new Error('github_oidc_workflow_invalid'));const invalid=await post(h.app);expect(invalid.status).toBe(401);expect(h.insertOnce).not.toHaveBeenCalled();
  });
  it('rejects authority-shaped or malformed payload fields',async()=>{const h=appWith();const response=await post(h.app,{...body,mutationAuthorized:true});expect(response.status).toBe(400);expect(h.insertOnce).not.toHaveBeenCalled();});
  it('surfaces conflicting replay separately from storage outage',async()=>{
    const conflict=appWith('stored',new Error('scheduled_failure_receipt_conflict'));expect((await post(conflict.app)).status).toBe(409);
    const outage=appWith('stored',new Error('unavailable'));expect((await post(outage.app)).status).toBe(503);
  });
});
