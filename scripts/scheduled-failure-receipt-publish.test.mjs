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
