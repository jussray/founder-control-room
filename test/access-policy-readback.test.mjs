import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assess, observe, summarize} from '../scripts/access-policy-readback.mjs';
const stamp=data=>{const receipt={...data,observedAt:'2026-12-04T21:00:00.000Z'};return {...receipt,digest:'sha256:'+createHash('sha256').update(JSON.stringify(receipt)).digest('hex')};};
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
test('provider pagination and individual policy readbacks are GET only',async()=>{const calls=[];const fake=async(url,opts)=>{calls.push([url,opts.method]);const u=new URL(url);let result;if(u.pathname.endsWith('/apps')) result=[{id:'a'}];else if(u.pathname.endsWith('/apps/a/policies')) result=[policy('p','bypass',[everyone])];else result=[];return {ok:true,json:async()=>({success:true,result,result_info:{page:1,total_pages:1,total_count:result.length}})}};const r=await observe({account:'a'.repeat(32),token:'test-token',fetcher:fake});assert.equal(r.status,'review_required');assert.ok(calls.every(c=>c[1]==='GET'));});
test('unavailable provider evidence does not pass',async()=>{await assert.rejects(observe({account:'a'.repeat(32),token:'test-token',fetcher:async()=>({ok:false,status:403})}),/HTTP_403/)});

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

const subject={repository:'jussray/founder-control-room',sha:'a'.repeat(40),runId:'2',attempt:'1'};
const good=()=>stamp(assess({apps:[],reusable:[]}));
test('rejects unstamped observation',()=>assert.throws(()=>summarize({findings:[]},subject),/RECEIPT_INVALID/));
test('rejects changed observation',()=>assert.throws(()=>summarize({...good(),appCount:1},subject),/RECEIPT_INVALID/));
test('rejects zero SHA',()=>assert.throws(()=>summarize(good(),{...subject,sha:'0'.repeat(40)}),/SUBJECT_INVALID/));
test('rejects arbitrary finding kind even when digest matches',()=>assert.throws(()=>summarize(stamp({...assess({apps:[],reusable:[]}),status:'review_required',findings:[{appId:null,policyId:'p',kind:'private-unapproved-value'}]}),subject),/RECEIPT_INVALID/));
test('rejects invalid observation time',()=>assert.throws(()=>summarize({...good(),observedAt:'not-a-date'},subject),/RECEIPT_INVALID/));
test('valid provider observation remains non-authorizing',async()=>{const r=await observe({account:'a'.repeat(32),token:'test-token',fetcher:async()=>({ok:true,json:async()=>({success:true,result:[],result_info:{page:1,total_pages:0,total_count:0}})})});const result=summarize(r,subject);assert.equal(result.status,'no_listed_conditions');assert.equal(result.canClose,false);assert.equal(result.canAuthorizeMutation,false);assert.match(result.observationDigest,/^sha256:[a-f0-9]{64}$/);});
test('rejects changed observation timestamp even when valid ISO',()=>assert.throws(()=>summarize({...good(),observedAt:'2026-12-04T22:00:00.000Z'},subject),/RECEIPT_INVALID/));
