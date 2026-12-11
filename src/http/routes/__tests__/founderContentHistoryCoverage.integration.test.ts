import express from 'express';
import request from 'supertest';
import {describe,expect,it,vi} from 'vitest';
import {createFounderContentLifecycleRouter} from '../founderContentLifecycle.js';
import type {StoredFounderContentPost} from '../../../lib/founderContentLifecycleStore.js';
const receipt = {
 founderUserId:'fixture-owner',provider:'linkedin',platform:'linkedin',accountId:'private-account',externalPostId:'private-post',
 status:'posted',providerWriteState:'verified_published',postedAt:'2026-01-10T00:00:00Z',permalink:'https://example.com/post',contentHash:'a'.repeat(64),
} as StoredFounderContentPost;
function setup(authenticated=true,rows:StoredFounderContentPost[]=[receipt],fail=false){
 const listPosts=vi.fn(async()=>{if(fail)throw Error('private database error');return rows;});
 const app=express();
 if(authenticated)app.use((req,_res,next)=>{Object.assign(req,{founder:{userId:'fixture-owner',email:'fixture@example.com'}});next();});
 app.use('/lifecycle',createFounderContentLifecycleRouter({listPosts}));
 return {app,listPosts};
}
describe('private founder history coverage route',()=>{
 it('rejects an absent session before ledger access',async()=>{
  const {app,listPosts}=setup(false);
  const result=await request(app).get('/lifecycle/history/coverage');
  expect(result.status).toBe(401);expect(listPosts).not.toHaveBeenCalled();
 });
 it('uses authenticated owner, never caller-supplied identity, and returns a bounded aggregate',async()=>{
  const {app,listPosts}=setup();
  const result=await request(app).get('/lifecycle/history/coverage?owner=foreign-owner&limit=999');
  expect(result.status).toBe(200);expect(result.headers['cache-control']).toBe('private, no-store');
  expect(listPosts).toHaveBeenCalledWith({founderUserId:'fixture-owner',status:'posted',limit:200});
  expect(result.body).toMatchObject({ok:true,coverage:{uniqueReceiptIdentities:1,providerCompleteness:'UNKNOWN',externalPublicationVerification:'UNKNOWN'}});
  expect(JSON.stringify(result.body)).not.toContain('private-account');
 });
 it('fails closed on mismatched owner or unavailable store without echoing internal details',async()=>{
  for(const x of [setup(true,[{...receipt,founderUserId:'foreign-owner'}]),setup(true,[],true)]){
   const result=await request(x.app).get('/lifecycle/history/coverage');
   expect(result.status).toBe(503);expect(result.body).toMatchObject({ok:false,code:'HISTORY_COVERAGE_UNAVAILABLE'});
   expect(JSON.stringify(result.body)).not.toContain('private database error');
  }
 });
});
