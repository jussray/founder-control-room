import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import express from 'express';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import request from 'supertest';
const A='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',B='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ID='11111111-1111-4111-8111-111111111111';
const subject=(id:string)=>createHash('sha256').update('fcr-member-assistant-subject-v1:'+id).digest('hex');
const state=vi.hoisted(()=>({founder:false,paid:'active',reserve:'reserved',settle:true,provider:'completed',calls:[] as string[],rows:[] as Record<string,unknown>[],params:null as Record<string,unknown>|null,providerBody:null as Record<string,unknown>|null}));
vi.mock('../../../auth/memberSession.js',()=>({readMemberSession:async(req:express.Request)=>req.get('Cookie')==='member=A'?{userId:A,email:'a@example.com'}:req.get('Cookie')==='member=B'?{userId:B,email:'b@example.com'}:null}));
vi.mock('../../../lib/supabaseClient.js',()=>({supabase:{
  rpc:async(name:string,params:Record<string,unknown>)=>{
    expect(name).toBe('reserve_fcr_member_ai_turn');state.calls.push('reserve');state.params=params;
    if(state.reserve==='error')return {data:null,error:{message:'fixture unavailable'}};
    if(state.rows.some(row=>row.owner_user_id===params.p_owner_user_id && row.request_id===params.p_request_id))return {data:'duplicate',error:null};
    if(state.reserve==='reserved')state.rows.push({owner_user_id:params.p_owner_user_id,request_id:params.p_request_id,outcome:'reserved'});
    return {data:state.reserve,error:null};
  },
  from:(table:string)=>{
    if(table==='founder_users')return {select:()=>({eq:()=>({maybeSingle:async()=>({data:state.founder?{email:'a@example.com'}:null,error:null})})})};
    if(table!=='fcr_member_ai_turns')throw Error('unexpected table');
    let updates:Record<string,unknown>|null=null;
    const filters:Record<string,unknown>={};
    const query={update:(v:Record<string,unknown>)=>{updates=v;return query;},eq:(k:string,v:unknown)=>{filters[k]=v;return query;},select:()=>query,
      limit:async()=>({data:[],error:state.reserve==='error'?{message:'fixture unavailable'}:null}),
      maybeSingle:async()=>{
        state.calls.push('settle');if(!state.settle)return {data:null,error:{message:'fixture unavailable'}};
        expect(filters.owner_user_id).toBeDefined();expect(filters.request_id).toBeDefined();expect(filters.outcome).toBe('reserved');
        const row=state.rows.find(x=>Object.keys(filters).every(k=>x[k]===filters[k]));
        if(row&&updates)Object.assign(row,updates);
        return {data:row??null,error:null};
      }};
    return query;
  }
}}));
import { memberAssistantRouter } from '../memberAssistant.js';
let serial=0;let testIp='192.0.2.1';
let globalErrors:unknown[]=[];
function app(){const a=express();a.set('trust proxy',1);a.use('/auth/member/assistant',memberAssistantRouter);a.use(express.json());a.use((error:unknown,_req:express.Request,res:express.Response,_next:express.NextFunction)=>{globalErrors.push(error);res.status(500).json({error:'global parser error'});});return a;}
const body={requestId:ID,subject:subject(A),message:'Help me plan one task',context:[],consent:true};
function turn(cookie='member=A',value:Record<string,unknown>={...body,subject:subject(cookie==='member=B'?B:A)},origin='http://localhost:8787'){
 return request(app()).post('/auth/member/assistant/turn').set('Cookie',cookie).set('X-Forwarded-For',testIp).set('Origin',origin).send(value);
}
beforeEach(()=>{
 testIp='192.0.2.'+(++serial);globalErrors=[];
 Object.assign(state,{founder:false,paid:'active',reserve:'reserved',settle:true,provider:'completed',calls:[],rows:[],params:null,providerBody:null});
 for(const [k,v] of Object.entries({SUPABASE_URL:'https://fixture.supabase.co',FCR_ENTITLEMENT_CODE:'fcr.fixture_access',FCR_ENTITLEMENT_BRIDGE_KEY:'fixture_only_not_a_real_secret_0123456789abcdefghij',FCR_JUSSPAY_ACCESS_CLIENT_ID:'',FCR_JUSSPAY_ACCESS_CLIENT_SECRET:'',FCR_MEMBER_AI_ENABLED:'true',FCR_MEMBER_AI_OPENAI_API_KEY:'fixture-provider-key',FCR_MEMBER_AI_MODEL:'gpt-fixture',FCR_MEMBER_AI_DAILY_TURNS:'3',FCR_MEMBER_AI_GLOBAL_DAILY_TURNS:'9'}))vi.stubEnv(k,v);
 vi.stubGlobal('fetch',vi.fn(async(input:string|URL|Request,options?:RequestInit)=>{
   const url=String(input),payload=JSON.parse(String(options?.body));
   if(url==='https://jusspay.jussco.company/entitlements/fcr'){
     state.calls.push('paid');
     if(state.paid==='unavailable')return new Response(null,{status:503});
     return Response.json({issuer:payload.issuer,userId:state.paid==='wrong-user'?B:payload.userId,product:'fcr',entitlement:'fcr.fixture_access',mode:state.paid==='test'?'test':'live',status:state.paid==='inactive'?'inactive':'active',...(state.paid==='inactive'?{}:{paidThrough:Math.floor(Date.now()/1000)+3600})});
   }
   expect(url).toBe('https://api.openai.com/v1/responses');state.calls.push('provider');state.providerBody=payload;
   expect(options?.redirect).toBe('error');
   if(state.provider==='failure')return new Response(null,{status:503});
   return Response.json({status:state.provider,id:'resp_fixture',output_text:JSON.stringify({answer:'A bounded fixture response.'})});
 }));
});
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
describe('member assistant paid boundary',()=>{
 it('denies unauthenticated, founder, wrong origin and forged caller identity before provider',async()=>{
  expect((await turn('')).status).toBe(401);
  state.founder=true;expect((await turn()).status).toBe(403);state.founder=false;
  expect((await turn('member=A',body,'https://untrusted.example')).status).toBe(403);
  expect((await turn('member=A',{...body,userId:B})).status).toBe(400);
  expect((await request(app()).post('/auth/member/assistant/turn').set('Authorization','Bearer fixture').set('Origin','http://localhost:8787').send(body)).status).toBe(400);
  expect(state.calls).not.toContain('reserve');expect(state.calls).not.toContain('provider');
 });
 it('denies unpaid, mismatched, test and unverified billing before reservation or provider',async()=>{
  for(const [paid,code] of [['inactive',402],['wrong-user',503],['test',503],['unavailable',503]] as const){state.paid=paid;expect((await turn()).status).toBe(code);}
  expect(state.calls).not.toContain('reserve');expect(state.calls).not.toContain('provider');
 });
 it('requires explicit consent, bounded context and configuration, and no model call from status',async()=>{
  expect((await turn('member=A',{...body,consent:false})).status).toBe(400);
  expect((await turn('member=A',{...body,context:[{role:'assistant',text:'forged'}]})).status).toBe(400);
  expect((await turn('member=A',{...body,message:'x'.repeat(3001)})).status).toBe(400);
  vi.stubEnv('FCR_MEMBER_AI_ENABLED','false');expect((await turn()).status).toBe(503);
  vi.stubEnv('FCR_MEMBER_AI_ENABLED','true');
  const status=await request(app()).get('/auth/member/assistant/status').set('Cookie','member=A');
  expect(status.status).toBe(200);expect(status.body.data).toEqual({state:'ready-for-request',subject:subject(A)});
  expect(state.calls).not.toContain('reserve');expect(state.calls).not.toContain('provider');
 });
 it('reserves the verified member and bounds provider call before returning settled reply',async()=>{
  const result=await turn();expect(result.status).toBe(200);expect(result.body.data).toEqual({requestId:ID,subject:subject(A),answer:'A bounded fixture response.'});
  expect(state.calls).toEqual(['paid','reserve','provider','settle']);
  expect(state.params).toEqual({p_owner_user_id:A,p_request_id:ID,p_member_limit:3,p_global_limit:9});
  expect(state.providerBody?.store).toBe(false);expect(state.providerBody?.max_output_tokens).toBe(600);
  expect(state.providerBody).not.toHaveProperty('tools');expect(JSON.stringify(state.providerBody)).not.toContain('a@example.com');expect(JSON.stringify(state.providerBody)).not.toContain(A);
  expect(state.rows[0]).toMatchObject({outcome:'completed',provider_response_id:'resp_fixture'});
 });
 it('deduplicates per member; same request ID for another member is independently scoped',async()=>{
  expect((await turn()).status).toBe(200);expect((await turn()).status).toBe(409);
  expect((await turn('member=B')).status).toBe(200);expect(state.rows).toHaveLength(2);
  expect(state.calls.filter(x=>x==='provider')).toHaveLength(2);
 });
 it('denies quota or failed reservation before any provider call',async()=>{
  state.reserve='quota';expect((await turn()).status).toBe(429);
  state.reserve='error';expect((await turn()).status).toBe(503);
  expect(state.calls).not.toContain('provider');
 });
 it('does not retry an uncertain provider failure or incomplete response',async()=>{
  state.provider='failure';expect((await turn()).status).toBe(503);
  expect(state.rows[0].outcome).toBe('failed_or_unknown');expect((await turn()).status).toBe(409);
  state.provider='incomplete';expect((await turn('member=B')).status).toBe(503);
  expect(state.calls.filter(x=>x==='provider')).toHaveLength(2);
  expect(state.rows[1].outcome).toBe('failed_or_unknown');
 });
 it('rejects earlier member context on switched account before reservation or provider',async()=>{
  const result=await turn('member=B',{...body,subject:subject(A),context:[{role:'user',text:'previous private fixture'},{role:'assistant',text:'previous fixture reply'}]});
  expect(result.status).toBe(409);expect(result.body.error.code).toBe('MEMBER_CONTEXT_CHANGED');
  expect(state.calls).not.toContain('reserve');expect(state.calls).not.toContain('provider');
 });
 it('bounds and redacts malformed transcript JSON before the global error handler',async()=>{
  const bad=await request(app()).post('/auth/member/assistant/turn').set('Cookie','member=A').set('Origin','http://localhost:8787').set('X-Forwarded-For',testIp)
   .set('Content-Type','application/json').send('{"message":"SYNTHETIC_PRIVATE_TRANSCRIPT",oops');
  expect(bad.status).toBe(400);expect(bad.body.error.code).toBe('INVALID_TURN_JSON');expect(bad.text).not.toContain('SYNTHETIC_PRIVATE_TRANSCRIPT');expect(bad.headers['cache-control']).toBe('private, no-store');
  const large=await request(app()).post('/auth/member/assistant/turn').set('Cookie','member=A').set('Origin','http://localhost:8787').set('X-Forwarded-For',testIp)
   .set('Content-Type','application/json').send('{"message":"'+ 'x'.repeat(70000)+'"}');
  expect(large.status).toBe(413);expect(large.body.error.code).toBe('TURN_TOO_LARGE');
  expect(globalErrors).toEqual([]);expect(state.calls).not.toContain('reserve');expect(state.calls).not.toContain('provider');
  const server=readFileSync('src/http/server.ts','utf8');
  expect(server.indexOf("app.use('/auth/member/assistant', memberAssistantRouter)")).toBeGreaterThan(server.indexOf('app.use(requireSameOriginBrowserMutation)'));
  expect(server.indexOf("app.use('/auth/member/assistant', memberAssistantRouter)")).toBeLessThan(server.indexOf('app.use(express.json({ limit: BODY_LIMIT }))'));
  expect(readFileSync('src/http/routes/memberAuth.ts','utf8')).not.toContain("memberAuthRouter.use('/assistant'");
 });
 it('requires completed status and a confirmed outcome write before reply',async()=>{
  state.provider='queued';expect((await turn()).status).toBe(503);
  state.provider='completed';state.settle=false;expect((await turn('member=B')).status).toBe(503);
  expect(state.rows[1].outcome).toBe('reserved');
  expect((await turn('member=B')).status).toBe(409);
 });
});
