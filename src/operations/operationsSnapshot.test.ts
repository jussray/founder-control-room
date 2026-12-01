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

describe('additional scoped providers', () => {
  it('reads only FCR GitHub PRs and main Actions, and does not equate latest runs with release proof', async () => {
    const response = await collectOperations(makeReaders({FCR_OPERATIONS_GITHUB_READ_TOKEN:'fixture'}, async (url) => {
      expect(url).toMatch(/^https:\/\/api\.github\.com\/repos\/jussray\/founder-control-room\//);
      if (url.includes('/pulls?')) return new Response(JSON.stringify([{number:3,title:'Review',draft:false,body:'private body'}]), {headers:{link:'<https://api.github.com/example>; rel="next"'}});
      return reply({workflow_runs:[{name:'CI',head_sha:'a'.repeat(40),status:'completed',conclusion:'success'}]});
    }),clock);
    expect(response.sections.github.status).toBe('partial');
    expect(response.sections.github.data?.openCount).toBeNull();
    expect(JSON.stringify(response)).not.toContain('private body');
    expect(response.sections.github.data?.runs).toEqual([{name:'CI',headSha:'a'.repeat(40),status:'completed',conclusion:'success'}]);
  });
  it('requires Granola opt-in and uses only minimized folder metadata', async () => {
    const config = {GRANOLA_READ_ENABLED:'true',GRANOLA_API_KEY:'fixture',GRANOLA_ALLOWED_FOLDER_ID:'fol_4y6LduVdwSKC27'};
    const off = await collectOperations(makeReaders(config,async()=>{throw Error('unexpected read');}),clock);
    expect(off.sections.granola.status).toBe('not_configured');
    const on = await collectOperations(makeReaders({...config,FCR_OPERATIONS_GRANOLA_ENABLED:'true'},async(url)=>{
      expect(url).toBe('https://public-api.granola.ai/v1/notes?folder_id=fol_4y6LduVdwSKC27&page_size=10');
      return new Response(JSON.stringify({notes:[{id:'not_1d3tmYTlCICgjy',title:'private title',summary_text:'private summary'}],hasMore:false,cursor:null}),{headers:{'content-type':'application/json'}});
    }),clock);
    expect(on.sections.granola.status).toBe('observed');
    expect(on.sections.granola.data?.notesInWindow).toBe(1);
    expect(JSON.stringify(on)).not.toMatch(/private title|private summary/);
  });
});

describe('remaining provider boundaries', () => {
  it('reports missing runtime analytics as partial, not zero errors', async () => {
    const config={...env,FCR_OPERATIONS_CLOUDFLARE_ANALYTICS_TOKEN:'fixture'};
    const result=await collectOperations(makeReaders(config,async(url,init)=>{
      if(!url.endsWith('/graphql')||!url.includes('cloudflare.com'))return reply({},503);
      const worker=JSON.parse(String(init.body)).variables.worker;
      return reply({errors:null,data:{viewer:{accounts:[{workersInvocationsAdaptive:worker==='founder-control-room'?[{dimensions:{scriptName:worker},sum:{requests:12,errors:2}}]:[]}]}}});
    },undefined,clock),clock);
    expect(result.sections.runtimeErrors.status).toBe('partial');
    expect(result.sections.runtimeErrors.data?.workers).toEqual([{worker:'founder-control-room',requests:12,errors:2}]);
    expect(result.sections.runtimeErrors.data?.missingWorkers).toEqual(['truth-weaver']);
  });
  it('only exposes sanitized sync proof and marks incomplete reconciliation partial',async()=>{
    const result=await collectOperations(makeReaders({FCR_OPERATIONS_STRIPE_WITNESS_ENABLED:'true'},async()=>reply({},503),async()=>({available:true,proof_scope:'latest_full_sync_run',run_present:true,reconciliation_proven:false,status:'running',triggered_by:'private',revenue:999})),clock);
    expect(result.sections.stripe.status).toBe('partial');
    expect(JSON.stringify(result.sections.stripe.data)).not.toMatch(/private|999/);
  });
  it('reads only aggregate GA4 metrics and approved calendar free/busy, not event content',async()=>{
    const secret=JSON.stringify({client_id:'fixture',client_secret:'fixture',refresh_token:'fixture'});
    const config={FCR_OPERATIONS_GA4_OAUTH_JSON:secret,FCR_OPERATIONS_GA4_PROPERTY_ID:'12345',FCR_OPERATIONS_CALENDAR_OAUTH_JSON:secret,FCR_OPERATIONS_CALENDAR_ID:'approved-calendar'};
    const result=await collectOperations(makeReaders(config,async(url,init)=>{
      if(url.includes('oauth2.googleapis.com'))return reply({access_token:'fixture-access',scope:'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/calendar.freebusy'});
      if(url.includes('analyticsdata.googleapis.com')){expect(url).toContain('/properties/12345:runReport');return reply({rowCount:1,metricHeaders:[{name:'activeUsers'},{name:'sessions'}],rows:[{metricValues:[{value:'12'},{value:'15'}]}]});}
      expect(JSON.parse(String(init.body)).items).toEqual([{id:'approved-calendar'}]);
      return reply({calendars:{'approved-calendar':{busy:[{start:'2026-12-02T10:00:00Z',end:'2026-12-02T11:00:00Z',summary:'private'}]}}});
    },undefined,clock),clock);
    expect(result.sections.growth.data?.activeUsers).toBe(12);
    expect(result.sections.calendar.data?.busyIntervals).toBe(1);
    expect(JSON.stringify(result.sections.calendar.data)).not.toMatch(/private|approved-calendar|2026-12-02T10:00/);
  });
  it('fails closed if read-only OAuth scope is not evidenced',async()=>{
    const result=await collectOperations(makeReaders({FCR_OPERATIONS_GA4_OAUTH_JSON:JSON.stringify({client_id:'x',client_secret:'y',refresh_token:'z'}),FCR_OPERATIONS_GA4_PROPERTY_ID:'123'},async url=>{expect(url).toBe('https://oauth2.googleapis.com/token');return reply({access_token:'fixture',scope:'wrong-scope'});}),clock);
    expect(result.sections.growth.status).toBe('unavailable');
    expect(result.sections.growth.data).toBeNull();
  });
});

describe('completion boundary and OAuth credentials', () => {
  it('does not claim full integration even if every bounded reader succeeds', async () => {
    const readers = makeReaders({});
    for (const key of Object.keys(readers) as Array<keyof typeof readers>) readers[key] = async () => ({data:{}});
    const result = await collectOperations(readers, clock);
    expect(result.providerReadsComplete).toBe(true);
    expect(result.fullyIntegrated).toBe(false);
    expect(result.coverageGaps).toContain('stripe_revenue_payouts_settlement');
  });
  it('preserves full-length OAuth credentials rather than truncating them', async () => {
    const refreshToken='r'.repeat(800), accessToken='a'.repeat(900);
    const config={FCR_OPERATIONS_GA4_OAUTH_JSON:JSON.stringify({client_id:'fixture',client_secret:'fixture',refresh_token:refreshToken}),FCR_OPERATIONS_GA4_PROPERTY_ID:'123'};
    const result=await collectOperations(makeReaders(config,async(url,init)=>{
      if(url.includes('oauth2.googleapis.com')){
        expect(new URLSearchParams(String(init.body)).get('refresh_token')).toBe(refreshToken);
        return reply({access_token:accessToken,scope:'https://www.googleapis.com/auth/analytics.readonly'});
      }
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer '+accessToken);
      return reply({rowCount:1,metricHeaders:[{name:'activeUsers'},{name:'sessions'}],rows:[{metricValues:[{value:'12'},{value:'15'}]}]});
    }),clock);
    expect(result.sections.growth.status).toBe('observed');
    expect(JSON.stringify(result)).not.toContain(accessToken);
  });
});
