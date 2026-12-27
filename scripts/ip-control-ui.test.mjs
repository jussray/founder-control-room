import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/control-room/ip-control.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/control-room/ip-control.html',import.meta.url),'utf8');
const ids=['workspace','login-gate','results','status','project','login-status','sign-in','refresh','lookup','total','controlled','copies','active','suspended','revoked','pending','tracker-status','tracker-refresh','tracker-results','tracker-total','tracker-configured','tracker-eligible','tracker-completed','tracker-excluded','tracker-unresolved','tracker-receipt'];
const trackerData={total:0,discoveryCoverage:{state:'unverified',deliveryState:'suppressed',scanCompletedAt:null,scope:null,sourceMatchesRuntime:false,portfolioComplete:false,licensesVerified:false}};
const data={project:'p1',total:3,breakdownSampleSize:2,breakdownComplete:false,breakdown:{controlled:1,independentCopies:1,active:0,suspended:0,revoked:0,pending:1},executionEnabled:false,providerOutcome:'unverified'};
async function fixture(responses,query='?project=p1'){
 const nodes=Object.fromEntries(ids.map(id=>[id,{hidden: id==='workspace'||id==='results'||id==='sign-in'||id==='tracker-results',textContent:'',value:'',disabled:false,addEventListener(){}}]));
 const calls=[];const context={document:{getElementById:id=>nodes[id]},location:{search:query},URLSearchParams,Number,Object,String,Error,fetch:async (url,options)=>{calls.push({url,options});const r=responses.shift();if(!r)throw Error('unexpected_fetch');return{ok:r.status===200,status:r.status,json:async()=>r.data};}};
 await vm.runInNewContext(source.replace('void authenticate();','authenticate();'),context);return{nodes,calls};
}
test('unauthenticated UI does not read project grant data',async()=>{const f=await fixture([{status:401}]);assert.equal(f.calls.length,1);assert.equal(f.nodes.workspace.hidden,true);assert.equal(f.nodes.results.hidden,true);});
test('project view uses same-origin session, exact slug, partial evidence and no live control',async()=>{const f=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}},{status:200,data:trackerData},{status:200,data}]);assert.equal(f.calls[2].url,'/external-use/ip-control/summary?project=p1');assert.equal(f.calls[2].options.credentials,'same-origin');assert.equal(f.nodes.pending.textContent,'1');assert.equal(f.nodes.active.textContent,'0');assert.match(f.nodes.status.textContent,/Partial breakdown/);assert.equal(f.nodes.results.hidden,false);});
test('missing storage or invalid project cannot show a fake zero or stale data',async()=>{const f=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}},{status:200,data:trackerData},{status:503}]);assert.equal(f.nodes.results.hidden,true);assert.match(f.nodes.status.textContent,/No zero count/);const z=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}},{status:200,data:trackerData}],'?project=..%2Fprivate');assert.equal(z.calls.length,2);assert.match(html,/noindex,nofollow/);});

test('founder-only tracker distinguishes legacy zero from scoped completion and real email state',async()=>{
 const auth={status:200,data:{founder:{email:'fixture@example.test'}}};
 const unknown=await fixture([auth,{status:200,data:trackerData}],'');
 assert.equal(unknown.calls[1].url,'/external-use/summary');
 assert.equal(unknown.nodes['tracker-total'].textContent,'0');assert.match(unknown.nodes['tracker-status'].textContent,/unverified/);
 assert.equal(unknown.nodes['tracker-eligible'].textContent,'Unknown');
 const scoped={total:2,discoveryCoverage:{...trackerData.discoveryCoverage,state:'incomplete',scope:{configured:10,eligible:7,completed:3,excluded:2,unresolved:1}}};
 const f=await fixture([auth,{status:200,data:scoped}],'');
 assert.equal(f.nodes['tracker-completed'].textContent,'3');assert.match(f.nodes['tracker-status'].textContent,/incomplete/);
 assert.match(f.nodes['tracker-receipt'].textContent,/Email outcome: suppressed/);
 const denied=await fixture([auth,{status:403}],'?project=p1');
 assert.equal(denied.nodes.workspace.hidden,true);assert.equal(denied.nodes['tracker-results'].hidden,true);assert.equal(denied.calls.length,2);
});


test('contradictory grant counts and purported live provider outcome remain hidden',async()=>{
 const auth={status:200,data:{founder:{email:'fixture@example.test'}}};
 for(const bad of [{...data,providerOutcome:'verified'},{...data,breakdownComplete:true},{...data,breakdown:{...data.breakdown,active:99}},{...data,breakdown:{...data.breakdown,independentCopies:99}}]){
  const f=await fixture([auth,{status:200,data:trackerData},{status:200,data:bad}]);
  assert.equal(f.nodes.results.hidden,true);assert.match(f.nodes.status.textContent,/no zero count/);
 }
});

test('late project response cannot replace the more recent project view',async()=>{
 const nodes=Object.fromEntries(ids.map(id=>[id,{hidden:true,textContent:'',value:'',disabled:false,addEventListener(){}}]));
 const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
 const a=deferred(),b=deferred();let requests=0;
 const ok=data=>({ok:true,status:200,json:async()=>data});
 const context={document:{getElementById:id=>nodes[id]},location:{search:''},URLSearchParams,Number,Object,String,Error,fetch:async()=>{requests++;return requests===1?ok({founder:{email:'fixture@example.test'}}):requests===2?ok(trackerData):requests===3?a.promise:b.promise;}};
 const refresh=await vm.runInNewContext(source.replace('void authenticate();','authenticate().then(()=>refresh);'),context);
 const old=refresh('p1'),current=refresh('p2');
 b.resolve(ok({...data,project:'p2',total:1,breakdownSampleSize:1,breakdownComplete:true,breakdown:{controlled:1,independentCopies:0,active:1,suspended:0,revoked:0,pending:0}}));await current;
 a.resolve(ok(data));await old;assert.equal(nodes.total.textContent,'1');assert.equal(nodes.results.hidden,false);
});

test('completed discovery label requires a consistent projected scope and verified receipt fields',async()=>{
 const auth={status:200,data:{founder:{email:'fixture@example.test'}}};
 const observedAt='2026-12-26T09:00:00.000Z';
 const scope={version:1,sourceSha:'a'.repeat(40),observedAt,configured:9,eligible:7,completed:7,excluded:2,restricted:1,nonPublic:1,unresolved:0,visibilityUnverified:0,registrationUnverified:0,registryPersistenceAtomic:false};
 const coverage={...trackerData.discoveryCoverage,state:'configured_public_scope_complete',scope,sourceMatchesRuntime:true,scanCompletedAt:observedAt};
 for(const deliveryState of ['sent','failed','suppressed']){
  const f=await fixture([auth,{status:200,data:{total:2,discoveryCoverage:{...coverage,deliveryState}}}],'');
  assert.equal(f.nodes['tracker-results'].hidden,false);assert.match(f.nodes['tracker-status'].textContent,/Configured public discovery scope completed/);
  assert.equal(f.nodes['tracker-completed'].textContent,'7');assert.match(f.nodes['tracker-receipt'].textContent,new RegExp('Email outcome: '+deliveryState));
 }
 for(const bad of [{...coverage,scope:null},
  {...coverage,scope:{...scope,configured:10,completed:3,unresolved:1,registrationUnverified:1}},
  {...coverage,scope:{...scope,completed:6}},
  {...coverage,scope:{...scope,configured:2,eligible:0,completed:0}},
  {...coverage,scope:{...scope,restricted:2}},
  {...coverage,scope:{...scope,registrationUnverified:1}},
  {...coverage,scope:{...scope,sourceSha:'invalid'}},
  {...coverage,sourceMatchesRuntime:false},{...coverage,deliveryState:'running'},
  {...coverage,scanCompletedAt:'2026-02-30T09:00:00.000Z'},
  {...coverage,scanCompletedAt:'2026-12-26T09:00:01.000Z'},{...coverage,scanCompletedAt:null},
 ]){
  const f=await fixture([auth,{status:200,data:{total:2,discoveryCoverage:bad}}],'');
  assert.equal(f.nodes['tracker-results'].hidden,true);assert.match(f.nodes['tracker-status'].textContent,/No zero or completed scan is inferred/);
  assert.equal(f.nodes['tracker-total'].textContent,'Unknown');
 }
});
