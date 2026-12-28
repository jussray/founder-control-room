import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SCHEDULED_FAILURE_INGEST_URL,buildScheduledFailureReceiptEnvelope,publishScheduledFailureReceipt,scheduledReceiptFailureStage} from './scheduled-failure-receipt-publish.mjs';
const sha='a'.repeat(40);
const run={id:73,workflow_id:12,run_attempt:2,head_repository:{full_name:'jussray/founder-control-room'},head_branch:'main',head_sha:sha,name:'CI',event:'push',status:'completed',conclusion:'failure'};
const classification={disposition:'executed-failure-review',recommendedOwner:'Chief / PromptOS'};
test('builds a non-authorizing exact-attempt receipt',()=>{const r=buildScheduledFailureReceiptEnvelope(run,classification,'b'.repeat(40));assert.equal(r.contract,'fcr/scheduled-failure-receipt@v2');assert.equal(r.headSha,sha);assert.equal(r.classifierSha,'b'.repeat(40));assert.equal(Object.hasOwn(r,'mutationAuthorized'),false);});
test('does not persist blocked classifications',()=>{assert.equal(buildScheduledFailureReceiptEnvelope(run,{disposition:'evidence-missing'},'b'.repeat(40)),null);assert.equal(buildScheduledFailureReceiptEnvelope(run,{disposition:'unsupported-subject'},'b'.repeat(40)),null);});
test('keeps historical and superseded attempts as evidence',()=>{assert.equal(buildScheduledFailureReceiptEnvelope(run,{disposition:'historical-head',recommendedOwner:'SOL'},'b'.repeat(40))?.disposition,'historical-head');assert.equal(buildScheduledFailureReceiptEnvelope(run,{disposition:'superseded-attempt',recommendedOwner:'SOL'},'b'.repeat(40))?.disposition,'superseded-attempt');});
test('invalid identity fails closed',()=>{assert.throws(()=>buildScheduledFailureReceiptEnvelope({...run,id:0},classification,'b'.repeat(40)),/INVALID_EVENT_IDENTITY/);assert.throws(()=>buildScheduledFailureReceiptEnvelope({...run,conclusion:'success'},classification,'b'.repeat(40)),/INVALID_RUN_CONCLUSION/);});
test('publishes through GitHub OIDC and fixed FCR ingress',async()=>{const calls=[];const fetchImpl=async(url,options={})=>{calls.push({url:String(url),options});if(calls.length===1)return new Response(JSON.stringify({value:'oidc-token'}),{status:200,headers:{'content-type':'application/json'}});return new Response(JSON.stringify({accepted:true,duplicate:false,storage:'stored',contract:'fcr/scheduled-failure-receipt@v2',mutationAuthorized:false,mergeAuthorized:false,deployAuthorized:false}),{status:201,headers:{'content-type':'application/json'}});};const result=await publishScheduledFailureReceipt({eventRun:run,classification,classifierSha:'b'.repeat(40),requestUrl:'https://actions.example/token?x=1',requestToken:'request-token',fetchImpl});assert.deepEqual(result,{persisted:true,duplicate:false,storage:'stored'});assert.match(calls[0].url,/audience=https%3A%2F%2Fapi\.foundercontrolroom\.org%2Fingest%2Fscheduled-failure-receipts/);assert.equal(calls[0].options.headers.authorization,'Bearer request-token');assert.equal(calls[1].url,SCHEDULED_FAILURE_INGEST_URL);assert.equal(calls[1].options.headers.authorization,'Bearer oidc-token');});
test('publisher requires a consistent non-authorizing persistence acknowledgement',async()=>{
  const stored={accepted:true,duplicate:false,storage:'stored',contract:'fcr/scheduled-failure-receipt@v2',mutationAuthorized:false,mergeAuthorized:false,deployAuthorized:false};
  const duplicate={...stored,duplicate:true,storage:'duplicate'};
  const publish=(status,body)=>publishScheduledFailureReceipt({eventRun:run,classification,classifierSha:'b'.repeat(40),requestUrl:'https://actions.example/token',requestToken:'request-token',fetchImpl:async(url)=>String(url)===SCHEDULED_FAILURE_INGEST_URL?new Response(JSON.stringify(body),{status}):new Response(JSON.stringify({value:'oidc-token'}),{status:200})});
  assert.deepEqual(await publish(201,stored),{persisted:true,duplicate:false,storage:'stored'});
  assert.deepEqual(await publish(200,duplicate),{persisted:true,duplicate:true,storage:'duplicate'});
  for(const [status,body] of [[200,{accepted:true}],[201,{...stored,contract:'other'}],[200,stored],[201,{...stored,deployAuthorized:true}],[201,{...stored,mergeAuthorized:undefined}]]){
    await assert.rejects(publish(status,body),/SCHEDULED_FAILURE_RECEIPT_INGEST_FAILED/);
  }
});
test('workflow scopes OIDC to the trusted persistence job and never exposes database credentials',()=>{
  const workflow=readFileSync(new URL('../.github/workflows/scheduled-failure-classification.yml',import.meta.url),'utf8');
  const classify=workflow.slice(workflow.indexOf('  classify:'),workflow.indexOf('  persist-receipt:'));
  const persist=workflow.slice(workflow.indexOf('  persist-receipt:'),workflow.indexOf('  observe-portfolio-retry:'));
  assert.doesNotMatch(classify,/id-token:\s*write/);
  assert.match(persist,/id-token:\s*write/);
  assert.match(persist,/needs:\s*classify/);
  assert.match(persist,/github\.event_name == 'workflow_run'/);
  assert.match(persist,/scheduled-failure-receipt-publish\.mjs/);
  assert.doesNotMatch(persist,/upload-artifact|GITHUB_STEP_SUMMARY/);
  assert.doesNotMatch(workflow,/scheduled-failure-ingress-observation\.json/);
  assert.doesNotMatch(workflow,/SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL|SUPABASE_DB_URL/);
});
test('blocked disposition does not request OIDC or call FCR',async()=>{
  let calls=0;
  const result=await publishScheduledFailureReceipt({
    eventRun:run,
    classification:{disposition:'evidence-missing'},
    classifierSha:'b'.repeat(40),
    requestUrl:'https://actions.example/token',
    requestToken:'request-token',
    fetchImpl:async()=>{calls+=1;throw new Error('network must not be called');},
  });
  assert.deepEqual(result,{persisted:false,reason:'non_persistable_disposition'});
  assert.equal(calls,0);
});
test('Worker persistence uses explicit Supabase bindings instead of ambient Node env',()=>{
  const worker=readFileSync(new URL('../src/worker/cf-entry.ts',import.meta.url),'utf8');
  const server=readFileSync(new URL('../src/http/server.ts',import.meta.url),'utf8');
  const store=readFileSync(new URL('../src/lib/scheduledFailureReceiptStore.ts',import.meta.url),'utf8');
  assert.match(worker,/createScheduledFailureReceiptStore/);
  assert.match(worker,/makeSupabaseClient\(\{[\s\S]*SUPABASE_URL:\s*env\.SUPABASE_URL[\s\S]*SUPABASE_SERVICE_ROLE_KEY:\s*env\.SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(worker,/scheduledFailureReceiptStore,/);
  assert.match(server,/scheduledFailureReceiptStore\?: ScheduledFailureReceiptStore/);
  assert.match(server,/createScheduledFailureReceiptIngestHandler\(\{[\s\S]*store:\s*options\.scheduledFailureReceiptStore/);
  assert.match(store,/export function createScheduledFailureReceiptStore/);
});

test('publisher failure path emits only a fixed event and allowlisted stage code',()=>{
  const source=readFileSync(new URL('./scheduled-failure-receipt-publish.mjs',import.meta.url),'utf8');
  assert.match(source,/console\.error\('SCHEDULED_FAILURE_RECEIPT_PUBLISH_FAILED'\)/);
  assert.doesNotMatch(source,/console\.error\(error|error\.message|String\(error\)/);
});
test('server preserves action-cost ingress and explicitly rate-limits scheduled receipt ingress',()=>{
  const server=readFileSync(new URL('../src/http/server.ts',import.meta.url),'utf8');
  assert.match(server,/\/ingest\/action-cost-receipts\/:slug[\s\S]*?handleActionCostReceiptIngest/);
  assert.match(server,/const rateLimitScheduledFailureReceiptIngress = rateLimit\(/);
  assert.match(server,/\/ingest\/scheduled-failure-receipts[\s\S]*?rateLimitScheduledFailureReceiptIngress[\s\S]*?scheduledFailureReceiptIngest/);
});

test('publisher success path emits only fixed receipt-state event codes',()=>{
  const source=readFileSync(new URL('./scheduled-failure-receipt-publish.mjs',import.meta.url),'utf8');
  assert.match(source,/console\.log\('SCHEDULED_FAILURE_RECEIPT_SKIPPED'\)/);
  assert.match(source,/console\.log\('SCHEDULED_FAILURE_RECEIPT_DUPLICATE'\)/);
  assert.match(source,/console\.log\('SCHEDULED_FAILURE_RECEIPT_STORED'\)/);
  assert.doesNotMatch(source,/console\.log\(JSON\.stringify/);
});

test('failure diagnostics distinguish provider stages without returning raw error details', async () => {
  const fixture = (steps) => publishScheduledFailureReceipt({
    eventRun: run, classification, classifierSha: 'b'.repeat(40),
    requestUrl: 'https://actions.example/token', requestToken: 'fixture-credential',
    fetchImpl: async () => steps.shift()(),
  });
  const tokenResponse = () => Response.json({ value: 'fixture-token' });
  const transportFailure = () => { throw new Error('private transport details'); };
  const denied = () => new Response('private response content', { status: 403 });
  for (const [stages, expected] of [
    [[transportFailure], 'OIDC_TRANSPORT'],
    [[denied], 'OIDC_RESPONSE'],
    [[tokenResponse, transportFailure], 'INGRESS_TRANSPORT'],
    [[tokenResponse, denied], 'INGRESS_RESPONSE'],
    [[tokenResponse, () => Response.json({ accepted: false })], 'INGRESS_RECEIPT'],
  ]) {
    await assert.rejects(fixture(stages), error => {
      assert.equal(scheduledReceiptFailureStage(error), expected);
      assert.doesNotMatch(String(error), /private|fixture/);
      return true;
    });
  }
  assert.equal(scheduledReceiptFailureStage({ stage: 'INGRESS_RECEIPT' }), 'UNCLASSIFIED');
});

test('ingress rejection retains an HTTP status without reading response content', async () => {
  for (const status of [400, 401, 404, 409, 429, 503]) {
    const fetchImpl = async (url) => String(url) === SCHEDULED_FAILURE_INGEST_URL
      ? { ok: false, status, json: () => assert.fail('must not read a rejected response body') }
      : new Response(JSON.stringify({value:'fixture-token'}));
    await assert.rejects(publishScheduledFailureReceipt({
      eventRun:run, classification, classifierSha:'b'.repeat(40),
      requestUrl:'https://actions.example/token', requestToken:'fixture-request', fetchImpl,
    }), failure => {
      assert.equal(scheduledReceiptFailureStage(failure),'INGRESS_RESPONSE');
      assert.equal(failure.httpStatus,status);
      assert.equal(failure.message,'SCHEDULED_FAILURE_RECEIPT_INGEST_FAILED');
      return true;
    });
  }
});

test('publisher CLI logs fixed ingress diagnostics and exits nonzero', async () => {
  const {spawnSync}=await import('node:child_process');
  const {mkdtempSync,rmSync,writeFileSync,statSync,existsSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {fileURLToPath}=await import('node:url');
  const temp=mkdtempSync(join(tmpdir(),'fcr-receipt-fixture-'));
  try {
    const eventPath=join(temp,'event.json'), classificationPath=join(temp,'classification.json');
    writeFileSync(eventPath,JSON.stringify({workflow_run:run}));
    writeFileSync(classificationPath,JSON.stringify(classification));
    const preload='globalThis.fetch=async(u)=>String(u).includes("actions.example")?new Response(JSON.stringify({value:"fixture-oidc-token"})):new Response("private-fixture-body",{status:503,headers:{"cf-ray":"7a1b2c3d4e5f6789-ORD"}});';
    const result=spawnSync(process.execPath,[
      '--import','data:text/javascript,'+encodeURIComponent(preload),
      fileURLToPath(new URL('./scheduled-failure-receipt-publish.mjs',import.meta.url)),
    ],{encoding:'utf8',env:{
      GITHUB_EVENT_PATH:eventPath, CLASSIFICATION_RECEIPT_PATH:classificationPath, RUNNER_TEMP:temp,
      GITHUB_SHA:'b'.repeat(40), ACTIONS_ID_TOKEN_REQUEST_URL:'https://actions.example/token',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-request-token',
    }});
    assert.equal(result.error,undefined);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.deepEqual(result.stderr.trim().split(/\r?\n/),[
      'SCHEDULED_FAILURE_RECEIPT_PUBLISH_FAILED',
      'SCHEDULED_FAILURE_RECEIPT_STAGE_INGRESS_RESPONSE',
      'SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_503',
      'SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED',
      'SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_LOCAL',
    ]);
    assert.match(result.stderr,/SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED/);
    assert.doesNotMatch(result.stderr,/fixture-oidc-token|private-fixture-body|fixture-request-token|7a1b2c3d4e5f6789|9f8e7d6c5b4a3210/);
    const diagnostic=join(temp,'scheduled-failure-ingress-observation.json');
    assert.equal(existsSync(diagnostic),true);
    assert.deepEqual(JSON.parse(readFileSync(diagnostic,'utf8')),
      {schema:'fcr/scheduled-failure-ingress-observation@v1',cfRay:'7a1b2c3d4e5f6789-ORD',httpStatus:503});
    assert.equal(statSync(diagnostic).mode&0o777,0o600);
  } finally {
    rmSync(temp,{recursive:true,force:true});
  }
});

test('403 diagnosis retains only fixed header observations and never reads denial body', async () => {
  for (const [headers,expected] of [
    [{},'NO_RECOGNIZED_HEADERS'],
    [{'cf-mitigated':'challenge'},'CHALLENGE_HEADER_OBSERVED'],
    [{'x-founder-control-room-service':'founder-control-room'},'SERVICE_HEADER_OBSERVED'],
    [{'cf-mitigated':'challenge','x-founder-control-room-service':'founder-control-room'},'CONFLICTING_HEADERS_OBSERVED'],
    [{'cf-mitigated':'private arbitrary value','x-founder-control-room-service':'unknown service'},'NO_RECOGNIZED_HEADERS'],
  ]) {
    const fetchImpl=async(url) => String(url)===SCHEDULED_FAILURE_INGEST_URL
      ? {ok:false,status:403,headers:new Headers(headers),json:()=>assert.fail('do not read denial body')}
      : Response.json({value:'fixture-token'});
    await assert.rejects(publishScheduledFailureReceipt({
      eventRun:run,classification,classifierSha:'b'.repeat(40),requestUrl:'https://actions.example/token',
      requestToken:'fixture-request',fetchImpl,
    }), failure=>{
      assert.equal(failure.httpStatus,403);
      assert.equal(failure.forbiddenObservation,expected);
      assert.equal(scheduledReceiptFailureStage(failure),'INGRESS_RESPONSE');
      assert.doesNotMatch(JSON.stringify(failure),/private arbitrary|unknown service|fixture-token/);
      return true;
    });
  }
});

test('403 CLI emits fixed observations without converting denial to success', async () => {
  const {spawnSync}=await import('node:child_process');
  const {mkdtempSync,rmSync,writeFileSync,statSync,existsSync}=await import('node:fs');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {fileURLToPath}=await import('node:url');
  const temp=mkdtempSync(join(tmpdir(),'fcr-receipt-observation-'));
  try {
    const eventPath=join(temp,'event.json'), classificationPath=join(temp,'classification.json');
    writeFileSync(eventPath,JSON.stringify({workflow_run:run}));
    writeFileSync(classificationPath,JSON.stringify(classification));
    const preload='globalThis.fetch=async(u)=>String(u).includes("actions.example")?Response.json({value:"fixture-oidc-token"}):new Response("private-fixture-body",{status:403,headers:{"cf-mitigated":"challenge","cf-ray":"9f8e7d6c5b4a3210-ORD"}});';
    const result=spawnSync(process.execPath,[
      '--import','data:text/javascript,'+encodeURIComponent(preload),
      fileURLToPath(new URL('./scheduled-failure-receipt-publish.mjs',import.meta.url)),
    ],{encoding:'utf8',env:{
      GITHUB_EVENT_PATH:eventPath, CLASSIFICATION_RECEIPT_PATH:classificationPath, RUNNER_TEMP:temp,
      GITHUB_SHA:'b'.repeat(40), ACTIONS_ID_TOKEN_REQUEST_URL:'https://actions.example/token',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-request-token',
    }});
    assert.equal(result.error,undefined);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.deepEqual(result.stderr.trim().split(/\r?\n/),[
      'SCHEDULED_FAILURE_RECEIPT_PUBLISH_FAILED',
      'SCHEDULED_FAILURE_RECEIPT_STAGE_INGRESS_RESPONSE',
      'SCHEDULED_FAILURE_RECEIPT_INGRESS_HTTP_403',
      'SCHEDULED_FAILURE_RECEIPT_403_CHALLENGE_HEADER_OBSERVED',
      'SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED',
      'SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_LOCAL',
    ]);
    assert.match(result.stderr,/SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED/);
    assert.doesNotMatch(result.stderr,/fixture-oidc-token|private-fixture-body|fixture-request-token|7a1b2c3d4e5f6789|9f8e7d6c5b4a3210/);
    const diagnostic=join(temp,'scheduled-failure-ingress-observation.json');
    assert.deepEqual(JSON.parse(readFileSync(diagnostic,'utf8')),
      {schema:'fcr/scheduled-failure-ingress-observation@v1',cfRay:'9f8e7d6c5b4a3210-ORD',httpStatus:403});
    assert.equal(statSync(diagnostic).mode&0o777,0o600);
  } finally {
    rmSync(temp,{recursive:true,force:true});
  }
});

test('CF-Ray diagnostics reject unsafe header values', async () => {
  const fetchImpl=async(url) => String(url)===SCHEDULED_FAILURE_INGEST_URL
    ? {ok:false,status:503,headers:new Headers({'cf-ray':'bad\\nINJECTED'})}
    : Response.json({value:'fixture-token'});
  await assert.rejects(publishScheduledFailureReceipt({eventRun:run,classification,classifierSha:'b'.repeat(40),requestUrl:'https://actions.example/token',requestToken:'fixture-request',fetchImpl}), failure=>{
    assert.equal(failure.cfRay,undefined);
    assert.equal(failure.httpStatus,503);
    return true;
  });
});


test('sanitized CF-Ray IDs are logged while runner-local capture stays bounded',async()=>{
 const {spawnSync}=await import('node:child_process');
 const {mkdtempSync,rmSync,writeFileSync,existsSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const {fileURLToPath}=await import('node:url');
 const temp=mkdtempSync(join(tmpdir(),'fcr-receipt-local-only-'));
 try {
  const eventPath=join(temp,'event.json'),classificationPath=join(temp,'classification.json');
  writeFileSync(eventPath,JSON.stringify({workflow_run:run}));
  writeFileSync(classificationPath,JSON.stringify(classification));
  const diagnostic=join(temp,'scheduled-failure-ingress-observation.json');
  const launch=(ray,runnerTemp)=>{
   const preload='globalThis.fetch=async(u)=>String(u).includes("actions.example")?Response.json({value:"fixture-oidc-token"}):new Response("private-fixture-body",{status:503,headers:{"cf-ray":'+JSON.stringify(ray)+'}});';
   return spawnSync(process.execPath,['--import','data:text/javascript,'+encodeURIComponent(preload),
    fileURLToPath(new URL('./scheduled-failure-receipt-publish.mjs',import.meta.url))],
    {encoding:'utf8',env:{GITHUB_EVENT_PATH:eventPath,CLASSIFICATION_RECEIPT_PATH:classificationPath,
      GITHUB_SHA:'b'.repeat(40),ACTIONS_ID_TOKEN_REQUEST_URL:'https://actions.example/token',
      ACTIONS_ID_TOKEN_REQUEST_TOKEN:'fixture-request-token',...(runnerTemp?{RUNNER_TEMP:runnerTemp}:{})}});
  };
  const invalid=launch('fixture-oidc-token',temp);
  assert.equal(invalid.status,1);
  assert.doesNotMatch(invalid.stderr,/fixture-oidc-token|OBSERVATION_LOCAL|OBSERVATION_NOT_RETAINED/);
  assert.equal(existsSync(diagnostic),false);
  const absent=launch('7a1b2c3d4e5f6789-ORD',undefined);
  assert.equal(absent.status,1);
  assert.match(absent.stderr,/SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED/);
  assert.match(absent.stderr,/SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_NOT_RETAINED/);
  assert.doesNotMatch(absent.stderr,/fixture-oidc-token|private-fixture-body|fixture-request-token|7a1b2c3d4e5f6789/);
  assert.equal(existsSync(diagnostic),false);
  writeFileSync(diagnostic,'prior-run-local-fixture');
  const occupied=launch('7a1b2c3d4e5f6789-ORD',temp);
  assert.equal(occupied.status,1);
  assert.match(occupied.stderr,/SCHEDULED_FAILURE_RECEIPT_CF_RAY_OBSERVED/);
  assert.match(occupied.stderr,/SCHEDULED_FAILURE_RECEIPT_INGRESS_OBSERVATION_NOT_RETAINED/);
  assert.doesNotMatch(occupied.stderr,/fixture-oidc-token|private-fixture-body|fixture-request-token|7a1b2c3d4e5f6789/);
  assert.equal(readFileSync(diagnostic,'utf8'),'prior-run-local-fixture');
 } finally { rmSync(temp,{recursive:true,force:true}); }
});
