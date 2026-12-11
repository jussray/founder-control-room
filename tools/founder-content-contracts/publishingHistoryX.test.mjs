import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanXHistory} from './publishingHistoryX.mjs';
const binding={owner:'fixture-owner',userId:'123',accessToken:'fixture-secret',readBudgetApproved:true};
const scope={owner:binding.owner,provider:'x',platform:'x',account:'123'};
const row=(id='1',overrides={})=>({id,author_id:'123',created_at:'2026-01-10T00:00:00Z',text:'private synthetic text',...overrides});
const actor={data:{id:'123'}};
const page=(data,next)=>({data,meta:{result_count:data.length,...(next===undefined?{}:{next_token:next})}});
function run(pages,overrides={}){
 const calls=[];
 const promise=scanXHistory({binding,scope,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',now:()=>new Date('2026-02-02T00:00:00Z'),fetchImpl:async(url,options)=>{calls.push({url,options});const p=pages.shift();if(p instanceof Error)throw p;return {ok:true,json:async()=>p};},...overrides});
 return {promise,calls};
}
test('identity-bound read-only timeline follows documented cursor, preserves hashes and unknown completeness',async()=>{
 const x=run([actor,page([row()],'cursor-a'),page([row(),row('2',{note_post:{text:'long text'}})])]);
 const r=await x.promise;assert.equal(r.state,'EXHAUSTED');assert.equal(r.records.length,2);assert.equal(r.providerCompleteness,'UNKNOWN');
 assert.equal(x.calls.length,3);assert.match(x.calls[0].url,/\/users\/me/);assert.match(x.calls[2].url,/pagination_token=cursor-a/);
 for(const c of x.calls){assert.equal(new URL(c.url).origin,'https://api.x.com');assert.equal(c.options.method,'GET');assert.equal(c.options.redirect,'error');assert.ok(!c.url.includes('fixture-secret'));}
 assert.ok(!JSON.stringify(r).includes('private synthetic text'));
});
test('scope or budget mismatch blocks all network calls',async()=>{
 for(const overrides of [{scope:{...scope,account:'999'}},{binding:{...binding,readBudgetApproved:false}}]){
  const x=run([],overrides);await assert.rejects(x.promise);assert.equal(x.calls.length,0);
 }
});
test('wrong account never reaches timeline',async()=>{
 const x=run([{data:{id:'999'}}]);assert.equal((await x.promise).state,'UNKNOWN');assert.equal(x.calls.length,1);
});
test('partial provider errors retain only prior validated observations',async()=>{
 const x=run([actor,page([row()],'next'),{data:[row('2')],meta:{result_count:1},errors:[{detail:'private error'}]}]);
 const r=await x.promise;assert.equal(r.state,'PARTIAL');assert.equal(r.records.length,1);assert.ok(!JSON.stringify(r).includes('private error'));
});
test('foreign authors or malformed count invalidate page',async()=>{
 for(const p of [page([row(),row('2',{author_id:'999'})]),{data:[row()],meta:{result_count:0}}]){
  const x=run([actor,p]);const r=await x.promise;assert.equal(r.state,'UNKNOWN');assert.equal(r.records.length,0);
 }
});
test('empty explicit count is an exhausted observation only; page limit stays partial',async()=>{
 const empty=await run([actor,{meta:{result_count:0}}]).promise;assert.equal(empty.state,'EXHAUSTED');assert.equal(empty.providerCompleteness,'UNKNOWN');
 const partial=await run([actor,page([row()],'next')],{maxPages:1}).promise;assert.equal(partial.state,'PARTIAL');
});

test('X binding remains fixed when the caller mutates it during identity readback',async()=>{
 const mutable={...binding},calls=[];
 const r=await scanXHistory({binding:mutable,scope,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',now:()=>new Date('2026-02-02T00:00:00Z'),fetchImpl:async(url,opts)=>{
  calls.push(new URL(url).pathname);
  if(calls.length===1){mutable.userId='999';mutable.owner='other-owner';mutable.accessToken='other-token';return {ok:true,json:async()=>actor};}
  assert.equal(opts.headers.Authorization,'Bearer fixture-secret');
  return {ok:true,json:async()=>page([row()])};
 }});
 assert.deepEqual(calls,['/2/users/me','/2/users/123/tweets']);
 assert.equal(r.state,'EXHAUSTED');assert.equal(r.records.length,1);assert.deepEqual(r.scope,scope);
});
