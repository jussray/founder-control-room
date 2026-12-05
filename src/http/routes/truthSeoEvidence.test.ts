import express from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ review: vi.fn(), research: vi.fn() }));
const dbMocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn() }));
vi.mock('../middleware/requireFounder.js', () => ({
  requireFounder: (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock('../../lib/evidenceGatewayReview.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../lib/evidenceGatewayReview.js')>();
  return { ...actual, reviewEvidence: mocks.review };
});

const gscMocks=vi.hoisted(()=>({token:vi.fn(),snapshot:vi.fn()}));
vi.mock('../../lib/searchConsoleRead.js',async(importOriginal)=>{
  const original=await importOriginal<typeof import('../../lib/searchConsoleRead.js')>();
  return {...original,getGscAccessToken:gscMocks.token,readGscSnapshot:gscMocks.snapshot};
});
vi.mock('../../lib/supabaseClient.js',()=>({supabase:dbMocks}));
vi.mock('../../lib/truthWeaverSpecialist.js',()=>({requestTruthWeaverResearch:mocks.research}));

let intelligenceRouter: typeof import('./truthSeoEvidence.js').intelligenceRouter;
function createApp(serviceToken = process.env.TRUTHWEAVER_FCR_SERVICE_TOKEN) {
  const app = express();
  app.locals.truthWeaverServiceToken = serviceToken;
  app.use(express.json());
  app.use('/dashboard/truth/intelligence', intelligenceRouter);
  return app;
}
const input = {
  claim: 'Our public site has five sampled pages that Google has indexed',
  evidence: [{ id: 'one', source: 'Search Console inspection', text: 'Five URLs were inspected in a bounded read' }],
};

beforeEach(async () => {
  // Each scenario needs its own router, cache and in-memory rate-limit store.
  // Production rate limiting remains enabled and is exercised below.
  vi.resetModules();
  vi.clearAllMocks();
  gscMocks.token.mockReset();
  gscMocks.snapshot.mockReset();
  dbMocks.from.mockReset();
  dbMocks.rpc.mockReset();
  mocks.research.mockReset();
  vi.stubEnv('CF_ACCOUNT_ID', 'a'.repeat(32));
  vi.stubEnv('FCR_EVIDENCE_GATEWAY_ID', 'fcr-evidence');
  vi.stubEnv('TRUTHWEAVER_FCR_SERVICE_TOKEN', 'test-truthweaver-service-token');
  vi.stubEnv('FCR_EVIDENCE_GATEWAY_TOKEN', 'test-only-gateway-token');
  vi.stubEnv('OPENAI_API_KEY', 'test-only-provider-key');
  mocks.review.mockResolvedValue({
    contract: 'fcr/evidence-gaps@v1',
    basis: 'MODEL_ANALYSIS_NOT_VERIFIED',
    authorityGranted: false,
    gaps: [], attackQuestions: [],
    nextGate: { gate: 'COLLECT_EVIDENCE', reason: 'More evidence is required', requiredEvidence: [] },
  });
  ({ intelligenceRouter } = await import('./truthSeoEvidence.js'));
});
afterEach(() => vi.unstubAllEnvs());

describe('canonical Truth Console AI review', () => {
  it('rejects missing or false evidence transfer consent before model access', async () => {
    const absent = await request(createApp()).post('/dashboard/truth/intelligence/review').send(input);
    const denied = await request(createApp()).post('/dashboard/truth/intelligence/review')
      .send({ ...input, shareEvidenceWithModel: false });
    expect(absent.status).toBe(400);
    expect(denied.status).toBe(400);
    expect(absent.body.error).toBe('explicit_model_consent_required');
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it('keeps founder-authenticated review advisory and strips consent from model evidence schema', async () => {
    const response = await request(createApp()).post('/dashboard/truth/intelligence/review')
      .send({ ...input, shareEvidenceWithModel: true });
    expect(response.status).toBe(200);
    expect(response.body.authorityGranted).toBe(false);
    expect(response.body.basis).toBe('MODEL_ANALYSIS_NOT_VERIFIED');
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.review.mock.calls[0]?.[0]).toEqual(input);
  });
  it('blocks unconfigured gateway access without invoking the model', async () => {
    vi.stubEnv('FCR_EVIDENCE_GATEWAY_TOKEN', '');
    const response = await request(createApp()).post('/dashboard/truth/intelligence/review')
      .send({ ...input, shareEvidenceWithModel: true });
    expect(response.status).toBe(503);
    expect(response.body.error).toBe('fcr_gateway_not_configured');
    expect(mocks.review).not.toHaveBeenCalled();
  });
});


describe('Search Console multi-site allowlist and isolated cache',()=>{
  it('rejects untrusted site selectors before asking Google for credentials',async()=>{
    const denied=await request(createApp()).get('/dashboard/truth/intelligence/seo?site=https://outside.example');
    expect(denied.status).toBe(400);
    expect(denied.body.error).toBe('invalid_site_selection');
    expect(gscMocks.token).not.toHaveBeenCalled();
    expect(gscMocks.snapshot).not.toHaveBeenCalled();
  });
  it('reads Juss & Co from its own property without returning the cached FCR result',async()=>{
    vi.stubEnv('FCR_GSC_OAUTH_JSON','test-bounded-auth-secret');
    gscMocks.token.mockResolvedValue('test-token-with-length');
    gscMocks.snapshot.mockImplementation(async (input:{site:string})=>({
      property:input.site==='jussco'?'sc-domain:jussco.company':'https://www.foundercontrolroom.org/',
      checkedAt:'2026-11-26T00:00:00Z',sitemaps:[],pages:[],indexedCount:null
    }));
    const jussco=await request(createApp()).get('/dashboard/truth/intelligence/seo?site=jussco');
    const fcr=await request(createApp()).get('/dashboard/truth/intelligence/seo?site=fcr');
    expect(jussco.status).toBe(200);
    expect(fcr.status).toBe(200);
    expect(jussco.body.property).toBe('sc-domain:jussco.company');
    expect(fcr.body.property).toBe('https://www.foundercontrolroom.org/');
    expect(gscMocks.snapshot).toHaveBeenCalledWith({token:'test-token-with-length',site:'jussco'});
    expect(gscMocks.snapshot).toHaveBeenCalledWith({token:'test-token-with-length',site:'fcr'});
  });
});

const LEGAL_CLAIM_ID='11111111-1111-4111-8111-111111111111';
const LEGAL_FINGERPRINT='a'.repeat(64);
const LEGAL_OBSERVED_AT='2026-12-04T00:00:00.000Z';
function mockLegalScope(projectId='project-1',claimProjectId=projectId){
  dbMocks.from.mockImplementation((table:string)=>{
    const query:any={};
    query.select=vi.fn(()=>query);
    query.eq=vi.fn(()=>query);
    query.maybeSingle=vi.fn().mockResolvedValue({
      data:table==='projects'?{id:projectId,slug:'example'}:
        table==='truth_claims'?{id:LEGAL_CLAIM_ID,project_id:claimProjectId,revision:2}:null,
      error:null,
    });
    return query;
  });
}
const legalPayload={
  project:'example',claimId:LEGAL_CLAIM_ID,
  question:'What rules apply?',place:'Pennsylvania',shareWithModel:true,
};
const legalResult={
  schema:'juss/truthweaver-research-response@v1',
  project:'example',authority:'advisory-only',mutationAuthorized:false,
  research:{researchStatus:'PARTIAL'},
  evidenceReceipt:{
    schema:'juss/legal-evidence-receipt@v1',project:'example',
    fingerprint:LEGAL_FINGERPRINT,researchStatus:'PARTIAL',freshness:'FRESH',observedAt:LEGAL_OBSERVED_AT,
    authorizing:false,complianceVerified:false,
  },
};
describe('TruthWeaver specialist route',()=>{
  it('enforces the five-request legal research budget within one test session',async()=>{
    mockLegalScope();
    mocks.research.mockResolvedValue({status:503,body:{error:'truthweaver_not_configured'}});
    const app=createApp();
    for(let attempt=0;attempt<5;attempt++){
      const response=await request(app).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
      expect(response.status).toBe(503);
    }
    const limited=await request(app).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(limited.status).toBe(429);
    expect(limited.body.error).toBe('legal_research_rate_limited');
    expect(mocks.research).toHaveBeenCalledTimes(5);
    expect(dbMocks.rpc).not.toHaveBeenCalled();
  });
  it('blocks missing consent and missing service credential before any receipt write',async()=>{
    mockLegalScope();
    vi.stubEnv('TRUTHWEAVER_FCR_SERVICE_TOKEN','');
    mocks.research.mockResolvedValue({status:503,body:{error:'truthweaver_not_configured'}});
    const app=createApp();
    const absent=await request(app).post('/dashboard/truth/intelligence/legal-research')
      .send({...legalPayload,shareWithModel:undefined});
    const unconfigured=await request(app).post('/dashboard/truth/intelligence/legal-research')
      .send(legalPayload);
    expect(absent.status).toBe(400);
    expect(absent.body.error).toBe('explicit_model_consent_required');
    expect(unconfigured.status).toBe(503);
    expect(unconfigured.body.error).toBe('truthweaver_not_configured');
    expect(dbMocks.rpc).not.toHaveBeenCalled();
    vi.stubEnv('TRUTHWEAVER_FCR_SERVICE_TOKEN','valid-env-fallback-token');
    const darkBinding=await request(createApp('')).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(darkBinding.status).toBe(503);
    expect(mocks.research).toHaveBeenLastCalledWith(expect.objectContaining({project:'example'}),'');
    expect(dbMocks.rpc).not.toHaveBeenCalled();
  });
  it('rejects a claim that is not owned by the selected project before specialist access',async()=>{
    mockLegalScope('project-1','project-2');
    const response=await request(createApp()).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(response.status).toBe(404);
    expect(response.body.error).toBe('claim_project_scope_mismatch');
    expect(mocks.research).not.toHaveBeenCalled();
    expect(dbMocks.rpc).not.toHaveBeenCalled();
  });
  it('persists only a pending, minimized legal receipt and returns the atomic continuity result',async()=>{
    mockLegalScope();
    mocks.research.mockResolvedValue({status:200,body:legalResult});
    dbMocks.rpc.mockResolvedValue({data:{
      evidence:{id:'evidence-1',provider:'legal',status:'pending'},
      claim:{revision:3},
      invalidatedContinuity:[{id:'old-cookie'}],
      authorityEffect:'none',
    },error:null});
    const response=await request(createApp('worker-injected-test-token')).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(response.status).toBe(200);
    expect(response.body.persistenceReceipt).toMatchObject({
      schema:'fcr/legal-research-persistence@v1',state:'persisted',
      project:'example',claimId:LEGAL_CLAIM_ID,evidenceId:'evidence-1',
      evidenceProvider:'legal',evidenceStatus:'pending',claimRevision:3,
      invalidatedContinuityCount:1,authorityEffect:'none',
    });
    expect(mocks.research).toHaveBeenCalledWith({
      project:'example',question:'What rules apply?',place:'Pennsylvania',shareWithModel:true,
    },'worker-injected-test-token');
    expect(dbMocks.rpc).toHaveBeenCalledWith('truth_console_attach_evidence_if_revision',{
      p_claim_id:LEGAL_CLAIM_ID,p_expected_revision:2,p_kind:'legal_research_receipt',p_status:'pending',
      p_relation:'context',p_provider:'legal',
      p_details_ref:'truthweaver://sha256/'+LEGAL_FINGERPRINT+'?status=PARTIAL&freshness=FRESH&observedAt='+encodeURIComponent(LEGAL_OBSERVED_AT)+'&claimRevision=3',
    });
  });
  it('rejects a claim revision changed while the specialist was researching',async()=>{
    mockLegalScope();
    mocks.research.mockResolvedValue({status:200,body:legalResult});
    dbMocks.rpc.mockResolvedValue({data:null,error:{message:'truth_claim_revision_mismatch'}});
    const response=await request(createApp()).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      state:'blocked',error:'claim_changed_during_research',authorityEffect:'none',
    });
    expect(dbMocks.rpc).toHaveBeenCalledWith('truth_console_attach_evidence_if_revision',expect.objectContaining({
      p_claim_id:LEGAL_CLAIM_ID,p_expected_revision:2,
    }));
  });
  it('reports persistence failure as blocked instead of claiming a durable receipt',async()=>{
    mockLegalScope();
    mocks.research.mockResolvedValue({status:200,body:legalResult});
    dbMocks.rpc.mockResolvedValue({data:null,error:new Error('database unavailable')});
    const response=await request(createApp()).post('/dashboard/truth/intelligence/legal-research').send(legalPayload);
    expect(response.status).toBe(200);
    expect(response.body.persistenceReceipt).toMatchObject({
      schema:'fcr/legal-research-persistence@v1',state:'blocked',
      error:'legal_evidence_persistence_unavailable',authorityEffect:'none',
    });
  });
});
