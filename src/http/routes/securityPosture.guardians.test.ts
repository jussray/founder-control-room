import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { boundFounderRow } from './__tests__/founderAuthFixture.js';
const { mockGetUser, supabaseMock }=vi.hoisted(()=>({mockGetUser:vi.fn(),supabaseMock:{from:vi.fn()}}));
vi.mock('../../lib/supabaseAuthClient.js',()=>({supabaseAuth:{auth:{getUser:mockGetUser}},createSupabaseAuthClient:vi.fn()}));
vi.mock('../../lib/supabaseClient.js',()=>({supabase:supabaseMock}));
import { securityPostureRouter } from './securityPosture.js';
function app(){const a=express();a.use(express.json());a.use('/security-posture',securityPostureRouter);return a;}
describe('guardian directory preserves actual founder route boundary',()=>{
 beforeEach(()=>{mockGetUser.mockReset();supabaseMock.from.mockReset();supabaseMock.from.mockImplementation(()=>boundFounderRow('founder@example.com','founder-1'));});
 it('rejects absent or unbound identity and allows scoped founder only',async()=>{
  const a=app();const missing=await request(a).get('/security-posture');expect(missing.status).toBe(401);expect(missing.body.guardians).toBeUndefined();
  mockGetUser.mockResolvedValue({data:{user:{id:'different',email:'founder@example.com',email_confirmed_at:'2026-12-24T00:00:00Z'}},error:null});
  const denied=await request(a).get('/security-posture').set('Authorization','Bearer fixture');expect(denied.status).toBe(403);expect(denied.body.guardians).toBeUndefined();
  mockGetUser.mockResolvedValue({data:{user:{id:'founder-1',email:'founder@example.com',email_confirmed_at:'2026-12-24T00:00:00Z'}},error:null});
  const allowed=await request(a).get('/security-posture').set('Authorization','Bearer fixture');expect(allowed.status).toBe(200);expect(allowed.headers['cache-control']).toBe('no-store');expect(allowed.body.summary.totalProjects).toBe(10);expect(allowed.body.summary.provenProjects).toBe(0);expect(allowed.body.guardians.entries).toHaveLength(6);expect(allowed.body.guardians.entries.every((x:{runtimeEvidence:string,executionAuthorized:boolean,providerWritesAllowed:boolean})=>x.runtimeEvidence==='unknown'&&!x.executionAuthorized&&!x.providerWritesAllowed)).toBe(true);
  expect((await request(a).post('/security-posture').set('Authorization','Bearer fixture').send({action:'recover'})).status).toBe(404);
 });
});
