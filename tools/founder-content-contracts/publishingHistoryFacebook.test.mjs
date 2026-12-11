import {test} from 'node:test';
import assert from 'node:assert/strict';
import {scanFacebookPageHistory} from './publishingHistoryFacebook.mjs';
const binding={owner:'fixture-owner',pageId:'123',apiVersion:'v99.0',accessToken:'fixture-token'};
const scope={owner:binding.owner,provider:'facebook',platform:'facebook',account:'123'};
const row=(id='123_1',overrides={})=>({id,from:{id:'123'},created_time:'2026-01-10T00:00:00+0000',message:'synthetic confidential text',...overrides});
const response=(body,ok=true)=>({ok,json:async()=>body});
const run=(pages,opts={})=>{
 const calls=[];
 const promise=scanFacebookPageHistory({binding,scope,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',now:()=>new Date('2026-02-02T00:00:00Z'),fetchImpl:async(url,options)=>{calls.push({url,options});const p=pages.shift();if(p instanceof Error)throw p;return p;},...opts});
 return {calls,promise};
};
test('checks actor then reads only the bound Page using cursor pagination and no raw text',async()=>{
 const x=run([response({id:'123'}),response({data:[row()],paging:{next:'https://untrusted.invalid/?token=secret',cursors:{after:'cursor-a'}}}),response({data:[row(),row('123_2',{message:undefined})]})]);
 const r=await x.promise;assert.equal(r.state,'EXHAUSTED');assert.equal(r.records.length,2);assert.equal(r.records[1].textHash,null);assert.equal(r.providerCompleteness,'UNKNOWN');
 assert.equal(x.calls.length,3);assert.match(x.calls[0].url,/\/me\?/);
 for(const c of x.calls){assert.equal(new URL(c.url).origin,'https://graph.facebook.com');assert.equal(c.options.method,'GET');assert.equal(c.options.redirect,'error');assert.ok(!c.url.includes('fixture-token'));}
 assert.match(x.calls[2].url,/after=cursor-a/);assert.ok(!JSON.stringify(r).includes('synthetic confidential text'));assert.ok(!JSON.stringify(r).includes('secret'));
});
test('unauthorized scope is rejected before any request',async()=>{
 const x=run([],{scope:{...scope,account:'999'}});await assert.rejects(x.promise,/not authorized/);assert.equal(x.calls.length,0);
});
test('wrong actor cannot read Page history',async()=>{
 const x=run([response({id:'999'})]);const r=await x.promise;assert.equal(r.state,'UNKNOWN');assert.equal(x.calls.length,1);assert.equal(r.records.length,0);
});
test('foreign rows invalidate the entire page instead of being attributed to the Page',async()=>{
 const x=run([response({id:'123'}),response({data:[row(),row('999_2',{from:{id:'999'}})]})]);const r=await x.promise;assert.equal(r.state,'UNKNOWN');assert.equal(r.records.length,0);
});
test('later provider error preserves observed partial history without leaking response',async()=>{
 const x=run([response({id:'123'}),response({data:[row()],paging:{next:'next',cursors:{after:'cursor'}}}),response({error:{message:'secret'}},false)]);const r=await x.promise;assert.equal(r.state,'PARTIAL');assert.equal(r.records.length,1);assert.ok(!JSON.stringify(r).includes('secret'));
});
test('missing continuation cursor is unknown, never a complete history',async()=>{
 const x=run([response({id:'123'}),response({data:[],paging:{next:'next'}})]);assert.equal((await x.promise).state,'UNKNOWN');
});
test('filters second-granularity boundary spillover and caps continuation',async()=>{
 const x=run([response({id:'123'}),response({data:[row(),row('123_2',{created_time:'2026-02-01T00:00:00Z'})],paging:{next:'next',cursors:{after:'cursor'}}})],{maxPages:1});const r=await x.promise;assert.equal(r.state,'PARTIAL');assert.equal(r.records.length,1);
});

test('Page binding remains fixed when the caller mutates it during actor readback',async()=>{
 const mutable={...binding},calls=[];
 const r=await scanFacebookPageHistory({binding:mutable,scope,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',now:()=>new Date('2026-02-02T00:00:00Z'),fetchImpl:async(url,opts)=>{
  calls.push(new URL(url).pathname);
  if(calls.length===1){mutable.pageId='999';mutable.owner='other-owner';mutable.accessToken='other-token';return response({id:'123'});}
  assert.equal(opts.headers.Authorization,'Bearer fixture-token');
  return response({data:[row()]});
 }});
 assert.deepEqual(calls,['/v99.0/me','/v99.0/123/published_posts']);
 assert.equal(r.state,'EXHAUSTED');assert.equal(r.records.length,1);assert.deepEqual(r.scope,scope);
});
