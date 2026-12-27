import {boundFounderRow} from './founderAuthFixture.js';
import {beforeEach,describe,it,expect,vi} from 'vitest';
const {getUser,from} = vi.hoisted(()=>({getUser:vi.fn(),from:vi.fn()}));
vi.mock('../../../lib/supabaseAuthClient.js',()=>({supabaseAuth:{auth:{getUser}}}));
vi.mock('../../../lib/supabaseClient.js',()=>({supabase:{from}}));
vi.mock('../../../controllers/ProjectController.js',()=>({ProjectController:class{}}));
import express from 'express';
import request from 'supertest';
import {dashboardRouter} from '../dashboard.js';
const app=express().use('/dashboard',dashboardRouter);
const now=new Date().toISOString();
const projects=[{id:'one',repo_provider:'github',repo_identifier:'jussray/alpha',verification_cadence_minutes:15},{id:'restricted',repo_provider:'github',repo_identifier:'jussray/jbh-private',verification_cadence_minutes:15}];
const receipts=[{project_id:'one',repository_provider:'github',repository_identifier:'jussray/alpha',source:'active_scan',branch:'main',commit_sha:'a'.repeat(40),manifest_hash:'b'.repeat(64),overall_status:'passed',signature_verified:true,runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:true,effective_status:'passed',unresolved_finding_count:0},scanned_at:now,received_at:now}];
const auth=()=>getUser.mockResolvedValue({data:{user:{id:'owner-id',email:'founder@example.com',email_confirmed_at:now}},error:null});
function mockReads(projectCount=2,receiptError=false){
 from.mockImplementation((table:string)=>{
  if(table==='founder_users')return boundFounderRow('founder@example.com','owner-id');
  if(table==='projects'){const chain={select:vi.fn(()=>chain),eq:vi.fn(()=>chain),limit:vi.fn(async()=>({data:projects,count:projectCount,error:null}))};return chain;}
  if(table==='repository_verification_runs'){const chain={select:vi.fn(()=>chain),in:vi.fn((field,ids)=>{expect(field).toBe('project_id');expect(ids).toEqual(['one']);return chain;}),order:vi.fn(()=>chain),limit:vi.fn(async()=>({data:receipts,count:1,error:receiptError?new Error('private token detail'):null}))};return chain;}
  throw Error('unexpected table');
 });
}
beforeEach(()=>vi.clearAllMocks());
describe('authenticated portfolio progress aggregate',()=>{
 it('rejects signed-out callers without portfolio reads',async()=>{expect((await request(app).get('/dashboard/portfolio-progress')).status).toBe(401);expect(from).not.toHaveBeenCalled();});
 it('returns scoped aggregate only, explicitly unknown launch dimensions',async()=>{auth();mockReads();const r=await request(app).get('/dashboard/portfolio-progress').set('Authorization','Bearer test-token');expect(r.status).toBe(200);expect(r.headers['cache-control']).toMatch(/no-store/);expect(r.body.audit.freshRecorded).toBe(1);expect(r.body.registered).toBe(1);expect(r.body.exactMainCi.state).toBe('unknown');expect(r.body.runtime.verified).toBeNull();expect(JSON.stringify(r.body)).not.toMatch(/jussray|restricted|alpha|aaaa/);});
 it('incomplete inventory and provider failure never return fabricated numbers or raw errors',async()=>{auth();mockReads(3);let r=await request(app).get('/dashboard/portfolio-progress').set('Authorization','Bearer test-token');expect(r.status).toBe(503);expect(r.body.registered).toBeUndefined();mockReads(2,true);r=await request(app).get('/dashboard/portfolio-progress').set('Authorization','Bearer test-token');expect(r.status).toBe(503);expect(JSON.stringify(r.body)).not.toContain('private token detail');});
});
