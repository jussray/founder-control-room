import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assess, observe, summarize} from '../scripts/access-policy-readback.mjs';
const subject={repository:'jussray/founder-control-room',sha:'a'.repeat(40),runId:'2',attempt:'1'};
const stamp=data=>{const receipt={...data,subject:{...subject},observedAt:'2026-12-04T21:00:00.000Z'};return {...receipt,digest:'sha256:'+createHash('sha256').update(JSON.stringify(receipt)).digest('hex')};};
const policy=(id,decision,include,app_count=1)=>({id,decision,include,app_count});
const everyone={everyone:{}};
const app=(id,policies)=>({id,policies});
const snapshot=(apps=[],reusable=[])=>({apps,reusable});
test('public bypass remains open even with an Allow policy',()=>{
 const r=assess(snapshot([app('a',[policy('p','allow',[{email_domain:{domain:'example.org'}}]),policy('b','bypass',[everyone])])]));
 assert.equal(r.status,'review_required');assert.equal(r.findings[0].kind,'unrestricted_bypass');assert.equal(r.canClose,false);
});
test('Everyone allow is flagged',()=>assert.equal(assess(snapshot([app('a',[policy('p','allow',[everyone])])])).findings[0].kind,'unrestricted_allow'));
test('malformed email selectors are flagged without exposing addresses',()=>{const r=assess(snapshot([],[policy('p','allow',[{email:{email:'a@example.org b@example.org'}}])]));assert.equal(r.findings[0].kind,'malformed_email');assert.ok(!JSON.stringify(r).includes('example.org'));});
test('unused broad domain is review only',()=>assert.equal(assess(snapshot([],[policy('p','allow',[{email_domain:{domain:'gmail.com'}}],0)])).findings[0].kind,'unused_consumer_domain'));
test('clean inventory is not closure authorization',()=>{const r=assess(snapshot([app('a',[policy('p','allow',[{email:{email:'a@example.org'}}])])]));assert.equal(r.status,'no_listed_conditions');assert.equal(r.canClose,false);});
test('missing policy data fails closed',()=>assert.throws(()=>assess(snapshot([{id:'a'}]))));
const appList = 'apps';
const reusableList = 'policies';
const appPolicies = id => `apps/${id}/policies`;
const respond = (page, result, totalPages = 1, totalCount = result.length) => ({
 ok: true,
 json: async () => ({
  success: true, result,
  result_info: {page, count: result.length, total_pages: totalPages, total_count: totalCount},
 }),
});
function providerFixture(pages) {
 const seen = [];
 const fetcher = async (url, {method}) => {
  assert.equal(method, 'GET');
  const parsed = new URL(url);
  assert.equal(parsed.origin, 'https://api.cloudflare.com');
  const path = parsed.pathname.split('/access/')[1];
  const key = `${path}:${parsed.searchParams.get('page')}`;
  assert.ok(pages.has(key), `Unexpected readback: ${key}`);
  assert.ok(!seen.includes(key), `Duplicate readback: ${key}`);
  seen.push(key);
  return pages.get(key);
 };
 return {seen, fetcher};
}
const readbackOptions = {account: 'a'.repeat(32), token: 'test-token', subject};
test('follows all app and policy pages using only GET', async () => {
 const pages = new Map([
  [`${appList}:1`, respond(1, [{id: 'a'}], 2, 2)],
  [`${appList}:2`, respond(2, [{id: 'b'}], 2, 2)],
  [`${reusableList}:1`, respond(1, [])],
  [`${appPolicies('a')}:1`, respond(1, [])],
  [`${appPolicies('b')}:1`, respond(1, [policy('p1','allow',[{email_domain:{domain:'example.org'}}])], 2, 2)],
  [`${appPolicies('b')}:2`, respond(2, [policy('p2','bypass',[everyone])], 2, 2)],
 ]);
 const {seen, fetcher} = providerFixture(pages);
 const result = await observe({...readbackOptions, fetcher});
 assert.deepEqual(seen.slice().sort(), Array.from(pages.keys()).sort());
 assert.equal(result.appCount, 2);
 assert.equal(result.status, 'review_required');
 assert.deepEqual(result.findings, [{appId: 'b', policyId: 'p2', kind: 'unrestricted_bypass'}]);
 assert.equal(result.canClose, false);
 assert.equal(result.canAuthorizeMutation, false);
});

test('rejects a policy inventory whose total count changes between pages', async () => {
 const {fetcher} = providerFixture(new Map([
  [`${appList}:1`, respond(1, [])],
  [`${reusableList}:1`, respond(1, [policy('p1','deny',[everyone])], 2, 2)],
  [`${reusableList}:2`, respond(2, [policy('p2','deny',[everyone])], 2, 3)],
 ]));
 await assert.rejects(observe({...readbackOptions, fetcher}), /READBACK_CHANGED/);
});

test('unavailable provider evidence does not pass',async()=>{await assert.rejects(observe({account:'a'.repeat(32),token:'test-token',subject,fetcher:async()=>({ok:false,status:403})}),/HTTP_403/)});

test('conditional Everyone, deny, and Service Auth stay distinct',()=>{
 const r=assess(snapshot([app('a',[
   {...policy('b','bypass',[everyone]),require:[{device_posture:{}}]},
   policy('c','deny',[everyone]),policy('d','non_identity',[everyone]),
 ])]));
 assert.deepEqual(r.findings.map(f=>f.kind),['conditional_bypass_everyone_review','service_auth_everyone_review']);
});
test('malformed rules and repeated applications block rather than look green',()=>{
 assert.throws(()=>assess(snapshot([app('a',[policy('b','bypass',[null])])])),/INVALID_POLICY_RULES/);
 assert.throws(()=>assess(snapshot([app('a',[]),app('a',[])])),/INVALID_APPLICATION/);
});
test('published receipt is bound to exact FCR source but contains no policy or app identifiers',async()=>{
 const r=stamp(assess(snapshot([app('private-app-fixture',[policy('private-policy-fixture','bypass',[everyone])])])));
 const p={repository:'jussray/founder-control-room',sha:'a'.repeat(40),runId:'2',attempt:'1'};
 assert.equal(summarize(r,p).findingCounts.unrestricted_bypass,1);
 assert.doesNotMatch(JSON.stringify(summarize(r,p)),/private-.+-fixture/);
 assert.equal(summarize(r,p).canAuthorizeMutation,false);
 assert.throws(()=>summarize(r,{...p,sha:'main'}),/SUBJECT_INVALID/);
});

const good=()=>stamp(assess({apps:[],reusable:[]}));
test('rejects unstamped observation',()=>assert.throws(()=>summarize({findings:[]},subject),/RECEIPT_INVALID/));
test('rejects changed observation',()=>assert.throws(()=>summarize({...good(),appCount:1},subject),/RECEIPT_INVALID/));
test('rejects zero SHA',()=>assert.throws(()=>summarize(good(),{...subject,sha:'0'.repeat(40)}),/SUBJECT_INVALID/));
test('rejects arbitrary finding kind even when digest matches',()=>assert.throws(()=>summarize(stamp({...assess({apps:[],reusable:[]}),status:'review_required',findings:[{appId:null,policyId:'p',kind:'private-unapproved-value'}]}),subject),/RECEIPT_INVALID/));
test('rejects invalid observation time',()=>assert.throws(()=>summarize({...good(),observedAt:'not-a-date'},subject),/RECEIPT_INVALID/));
test('valid provider observation remains non-authorizing',async()=>{const r=await observe({account:'a'.repeat(32),token:'test-token',subject,fetcher:async()=>({ok:true,json:async()=>({success:true,result:[],result_info:{page:1,total_pages:0,total_count:0}})})});const result=summarize(r,subject);assert.equal(result.status,'no_listed_conditions');assert.equal(result.canClose,false);assert.equal(result.canAuthorizeMutation,false);assert.match(result.observationDigest,/^sha256:[a-f0-9]{64}$/);});
test('rejects changed observation timestamp even when valid ISO',()=>assert.throws(()=>summarize({...good(),observedAt:'2026-12-04T22:00:00.000Z'},subject),/RECEIPT_INVALID/));

test('rejects replay of a valid observation under another SHA, run or attempt',async()=>{
 const r=await observe({ ...readbackOptions, fetcher:async()=>respond(1,[]) });
 for(const patch of [{sha:'b'.repeat(40)},{runId:'3'},{attempt:'2'}])
  assert.throws(()=>summarize(r,{...subject,...patch}),/READBACK_SUBJECT_MISMATCH/);
});
test('rejects missing subject before provider requests',async()=>{
 let calls=0;
 await assert.rejects(observe({...readbackOptions,subject:undefined,fetcher:async()=>{calls++;return respond(1,[]);}}),/READBACK_SUBJECT_INVALID/);
 assert.equal(calls,0);
});

test('rejects contradictory zero-page metadata with a nonempty inventory',async()=>{
 const {fetcher}=providerFixture(new Map([
  [`${appList}:1`,respond(1,[],0,0)],
  [`${reusableList}:1`,respond(1,[policy('p1','deny',[everyone])],0,1)],
 ]));
 await assert.rejects(observe({...readbackOptions,fetcher}),/READBACK_INCOMPLETE/);
});
