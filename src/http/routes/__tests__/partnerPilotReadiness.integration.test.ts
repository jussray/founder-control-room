import { boundFounderRow } from './founderAuthFixture.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const { getUser, from } = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn() }));
vi.mock('../../../lib/supabaseAuthClient.js', () => ({ supabaseAuth: { auth: { getUser } } }));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { from } }));
import express from 'express';
import request from 'supertest';
import { truthConsoleRouter } from '../truthConsole.js';

function app(parsedByHost?: unknown) {
  const server = express();
  server.use(express.json());
  if (parsedByHost !== undefined) server.use((req, _res, next) => {
    req.body = parsedByHost;
    next();
  });
  server.use('/dashboard/truth', truthConsoleRouter);
  return server;
}
const path = '/dashboard/truth/partner-readiness';
const auth = 'Bearer synthetic-founder-token';
beforeEach(() => {
  vi.clearAllMocks();
  getUser.mockResolvedValue({ data: { user: { id:'founder-1', email:'founder@example.org',
    email_confirmed_at:'2026-11-01T00:00:00.000Z' } }, error:null });
  from.mockImplementation(table => {
    if(table==='founder_users') return boundFounderRow('founder@example.org','founder-1');
    throw new Error('Unexpected data source');
  });
});
describe('mounted partner pilot readiness', () => {
  it('denies guest and unbound user without reading any delivery record', async () => {
    expect((await request(app()).get(path)).status).toBe(401);
    getUser.mockResolvedValue({data:{user:{id:'other',email:'founder@example.org',
      email_confirmed_at:'2026-11-01T00:00:00.000Z'}},error:null});
    expect((await request(app()).get(path).set('Authorization',auth)).status).toBe(403);
    expect(from.mock.calls.every(([table])=>table==='founder_users')).toBe(true);
  });
  it('returns current hold and exact missing gates without claiming a verified customer count', async () => {
    const res=await request(app()).get(path).set('Authorization',auth);
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body).toMatchObject({state:'hold',evidenceState:'unverified',adapterState:'not_mounted',
      customerEvidenceCount:null,draftOnly:true,canAuthorize:false,canSubmit:false});
    expect(res.body.missing).toEqual(expect.arrayContaining(['agreement','tenantIsolation','billing','support','recovery',
      'current_customer_evidence','operating_15_day_window','external_customer_authorization',
      'accountable_delivery_owner','production_operation_each_day','task_quality_evaluation','customer_accepted_outcome']));
    expect(from.mock.calls.every(([table])=>table==='founder_users')).toBe(true);
  });
  it('rejects query/body receipt substitution and does not accept submissions', async () => {
    const query=await request(app()).get(path).query({state:'review',receipt:'private@example.invalid'}).set('Authorization',auth);
    expect(query.status).toBe(400); expect(JSON.stringify(query.body)).not.toContain('private@example.invalid');
    const body=await request(app()).get(path).set('Authorization',auth).send({state:'review',receipt:'private@example.invalid'});
    expect(body.status).toBe(400); expect(JSON.stringify(body.body)).not.toContain('private@example.invalid');
    expect((await request(app()).post(path).set('Authorization',auth).send({state:'review'})).status).toBe(404);
    expect(from.mock.calls.every(([table])=>table==='founder_users')).toBe(true);
  });
});

describe('partner readiness body framing',()=>{
  it('rejects raw non-JSON body without echoing it', async()=>{
    const res=await request(app()).get(path).set('Authorization',auth)
      .set('Content-Type','text/plain').send('private@example.invalid');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('private@example.invalid');
  });
  it('rejects even an empty JSON object sent in the request body',async()=>{
    const res=await request(app()).get(path).set('Authorization',auth).send({});
    expect(res.status).toBe(400);
  });
  it('accepts genuine no-body and explicit zero-length GET',async()=>{
    expect((await request(app()).get(path).set('Authorization',auth)).status).toBe(200);
    expect((await request(app()).get(path).set('Authorization',auth).set('Content-Length','0')).status).toBe(200);
  });
  it('rejects a non-default parsed body even without transport framing',async()=>{
    const res=await request(app({receipt:'private@example.invalid'})).get(path).set('Authorization',auth);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('private@example.invalid');
  });
  it('rejects transfer-encoded request framing even without receipt data',async()=>{
    const res=await request(app()).get(path).set('Authorization',auth).set('Transfer-Encoding','chunked');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('This readiness read does not accept evidence input.');
  });
});
