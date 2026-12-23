import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../public/control-room/ip-control.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/control-room/ip-control.html',import.meta.url),'utf8');
const ids=['workspace','login-gate','results','status','project','login-status','sign-in','refresh','lookup','total','controlled','copies','active','suspended','revoked','pending'];
const data={project:'p1',total:3,breakdownSampleSize:2,breakdownComplete:false,breakdown:{controlled:1,independentCopies:1,active:0,suspended:0,revoked:0,pending:1},executionEnabled:false,providerOutcome:'unverified'};
async function fixture(responses,query='?project=p1'){
 const nodes=Object.fromEntries(ids.map(id=>[id,{hidden: id==='workspace'||id==='results'||id==='sign-in',textContent:'',value:'',disabled:false,addEventListener(){}}]));
 const calls=[];const context={document:{getElementById:id=>nodes[id]},location:{search:query},URLSearchParams,Number,Object,String,Error,fetch:async (url,options)=>{calls.push({url,options});const r=responses.shift();if(!r)throw Error('unexpected_fetch');return{ok:r.status===200,status:r.status,json:async()=>r.data};}};
 await vm.runInNewContext(source.replace('void authenticate();','authenticate();'),context);return{nodes,calls};
}
test('unauthenticated UI does not read project grant data',async()=>{const f=await fixture([{status:401}]);assert.equal(f.calls.length,1);assert.equal(f.nodes.workspace.hidden,true);assert.equal(f.nodes.results.hidden,true);});
test('project view uses same-origin session, exact slug, partial evidence and no live control',async()=>{const f=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}},{status:200,data}]);assert.equal(f.calls[1].url,'/external-use/ip-control/summary?project=p1');assert.equal(f.calls[1].options.credentials,'same-origin');assert.equal(f.nodes.pending.textContent,'1');assert.equal(f.nodes.active.textContent,'0');assert.match(f.nodes.status.textContent,/Partial breakdown/);assert.equal(f.nodes.results.hidden,false);});
test('missing storage or invalid project cannot show a fake zero or stale data',async()=>{const f=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}},{status:503}]);assert.equal(f.nodes.results.hidden,true);assert.match(f.nodes.status.textContent,/No zero count/);const z=await fixture([{status:200,data:{founder:{email:'fixture@example.test'}}}],'?project=..%2Fprivate');assert.equal(z.calls.length,1);assert.match(html,/noindex,nofollow/);});
