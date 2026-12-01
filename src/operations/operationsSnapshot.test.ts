import { describe, it, expect } from 'vitest';
import { collectOperations, makeReaders } from './operationsSnapshot.js';

const env = { FCR_OPERATIONS_LINEAR_KEY:'test-key', FCR_OPERATIONS_LINEAR_USER_ID:'user-1', FCR_OPERATIONS_LINEAR_PROJECT_ID:'project-1', FCR_OPERATIONS_VERCEL_TOKEN:'test-token', FCR_OPERATIONS_VERCEL_PROJECT_ID:'prj_test', FCR_OPERATIONS_VERCEL_TEAM_ID:'team_test', FCR_OPERATIONS_CLOUDFLARE_TOKEN:'test-token', FCR_OPERATIONS_CLOUDFLARE_ACCOUNT_ID:'a'.repeat(32), FCR_OPERATIONS_CLOUDFLARE_WORKERS:'founder-control-room,truth-weaver' };
const clock = () => new Date('2026-12-01T17:09:00Z');
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
describe('operations snapshot', () => {
  it('does not perform reads or fabricate zeros without configuration', async () => {
    const r = await collectOperations(makeReaders({}, async () => { throw new Error('unexpected request'); }), clock);
    for (const section of Object.values(r.sections)) expect(section).toEqual({ status:'not_configured', data:null, observedAt:null });
  });
  it('separates ready, failed and canceled deployments, and scopes provider reads', async () => {
    const r = await collectOperations(makeReaders(env, async (url, init) => {
      expect(init.redirect).toBe('error');
      if (url.includes('linear.app')) { const body = JSON.parse(String(init.body)); expect(body.variables).toEqual({assignee:'user-1',project:'project-1'}); return reply({ data:{ issues:{ nodes:[{identifier:'ENG-1',title:'Adapter',priority:2,state:{name:'Backlog',type:'backlog'},project:{name:'Fabric'}}],pageInfo:{hasNextPage:false} } } }); }
      if (url.includes('vercel.com')) { const q = new URL(url).searchParams; expect(q.get('projectId')).toBe('prj_test'); expect(q.get('teamId')).toBe('team_test'); return reply({deployments:[{uid:'a',name:'test',state:'READY'},{uid:'b',name:'test',state:'ERROR'},{uid:'c',name:'test',state:'CANCELED'}]}); }
      if (url.includes('cloudflare.com')) return reply({success:true,result:[{id:'founder-control-room',modified_on:'2026-12-01T00:00:00Z'},{id:'unrelated-private'}]});
      throw new Error('unexpected request');
    }),clock);
    expect(r.sections.linear.data?.openCount).toBe(1);
    expect(r.sections.vercel.data?.counts).toEqual({ready:1,failed:1,canceled:1,other:0});
    expect(r.sections.cloudflare.status).toBe('partial');
    expect(r.sections.cloudflare.data?.workers).toEqual([{name:'founder-control-room',modifiedAt:'2026-12-01T00:00:00Z',createdAt:null}]);
    expect(r.sections.cloudflare.data?.missingWorkers).toEqual(['truth-weaver']);
    expect(r.sections.runtimeErrors.data).toBeNull();
  });
  it('does not expose provider error details or report malformed data as observed', async () => {
    const r = await collectOperations(makeReaders(env, async url => url.includes('linear.app') ? reply({errors:[{message:'secret-token'}]}) : url.includes('vercel.com') ? reply({deployments:[{name:'test'}]}) : reply({success:false},403)),clock);
    for (const key of ['linear','vercel','cloudflare'] as const) expect(r.sections[key]).toEqual({status:'unavailable',data:null,observedAt:null});
    expect(JSON.stringify(r)).not.toContain('secret-token');
  });
  it('labels a truncated Linear result partial instead of returning a total',async()=>{
    const r=await collectOperations(makeReaders(env,async url=>url.includes('linear.app')?reply({data:{issues:{nodes:[],pageInfo:{hasNextPage:true}}}}):reply({},503)),clock);
    expect(r.sections.linear.status).toBe('partial');
    expect(r.sections.linear.data?.openCount).toBeNull();
  });
  it('never reports unimplemented integrations as observed',async()=>{
    const r=await collectOperations(makeReaders({},async()=>reply({})),clock);
    for(const key of ['runtimeErrors','github','stripe','growth','calendar','granola'] as const) expect(r.sections[key].status).toBe('not_configured');
  });
});
