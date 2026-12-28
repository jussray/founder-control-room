import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import worker from '../public/_worker.js';

const origin = 'https://www.foundercontrolroom.org';
function fixture(){
 const calls={assets:[],api:[]};
 const env={
  ASSETS:{async fetch(request){
   calls.assets.push({path:new URL(request.url).pathname,method:request.method,cookie:request.headers.has('cookie'),auth:request.headers.has('authorization'),query:new URL(request.url).search});
   if(new URL(request.url).pathname!=='/terms')return new Response('missing',{status:404});
   return new Response(request.method==='HEAD'?null:'terms document',{headers:{'content-type':'text/html'}});
  }},
  FCR_API:{async fetch(request){calls.api.push(new URL(request.url).pathname);return new Response('not public',{status:403,headers:{'x-founder-control-room-service':'founder-control-room'}});}}
 };
 return {calls,env};
}
test('anonymous canonical terms and aliases are served as one public static document without identity forwarding',async()=>{
 for(const path of ['/terms','/terms/','/terms.html']){
  const {calls,env}=fixture();
  const response=await worker.fetch(new Request(origin+path+'?ignored=1',{headers:{cookie:'fixture-cookie',authorization:'Bearer fixture'}}),env);
  assert.equal(response.status,200);assert.equal(await response.text(),'terms document');
  assert.deepEqual(calls.assets,[{path:'/terms',method:'GET',cookie:false,auth:false,query:''}]); assert.deepEqual(calls.api,[]);
  assert.match(response.headers.get('cache-control')||'',/no-store/);
 }
});
test('anonymous HEAD serves no body; mutation methods cannot reach billing or API',async()=>{
 const {calls,env}=fixture();
 const head=await worker.fetch(new Request(origin+'/terms',{method:'HEAD'}),env);
 assert.equal(head.status,200);assert.equal(await head.text(),'');
 for(const method of ['POST','PUT','DELETE']){
  const r=await worker.fetch(new Request(origin+'/terms',{method}),env);
  assert.equal(r.status,405);assert.match(r.headers.get('allow')||'',/GET, HEAD/);
 }
 assert.equal(calls.api.length,0);
});
test('existing private control-room boundary remains protected',async()=>{
 const {calls,env}=fixture();
 const r=await worker.fetch(new Request(origin+'/control-room/index.html'),env);
 assert.notEqual(r.status,200);assert.equal(calls.assets.length,0);
});
test('terms include exact proposed prices, consent, cancellation, support, safety and packaging',async()=>{
 const html=await readFile(new URL('../public/terms.html',import.meta.url),'utf8');
 for(const phrase of ['$1.00 USD','$15.00 USD','applicable tax','before your next renewal','explicit consent','refund','/support.html','not yet available for purchase'])assert.ok(html.includes(phrase),phrase);
 assert.doesNotMatch(html,/<form|<script|payment[_-]link|checkout\.stripe\.com/i);
 assert.match(html,/<link rel="canonical" href="https:\/\/www\.foundercontrolroom\.org\/terms">/);
 const builder=await readFile(new URL('../scripts/build-pages.mjs',import.meta.url),'utf8');
 assert.match(builder,/'terms.html'/);
});


test('encoded and repeated-slash document aliases never forward auth, cookies, query or mutations',async()=>{
  for(const path of ['/%74erms.html','//terms.html','/%2Fterms%2F','/terms.html//','/TeRMS.HTML']){
    const {calls,env}=fixture();
    const r=await worker.fetch(new Request(origin+path+'?ignored=1',{headers:{cookie:'fixture-cookie',authorization:'Bearer fixture'}}),env);
    assert.equal(r.status,200,path);
    assert.deepEqual(calls.assets,[{path:'/terms',method:'GET',cookie:false,auth:false,query:''}],path);
    assert.deepEqual(calls.api,[],path);
    for(const method of ['POST','PUT','PATCH','DELETE','OPTIONS']){
      const response=await worker.fetch(new Request(origin+path,{method,headers:{cookie:'fixture-cookie',authorization:'Bearer fixture'}}),env);
      assert.equal(response.status,405,path+' '+method);
    }
    assert.equal(calls.api.length,0,path);
    assert.equal(calls.assets.length,1,path);
  }
});
test('terms response never forwards cookies, redirects, auth challenges or non-document body',async()=>{
  const {calls,env}=fixture();
  env.ASSETS.fetch=async()=>new Response('terms document',{headers:{'content-type':'text/html','set-cookie':'fixture_response=1; Secure; HttpOnly','www-authenticate':'fixture','x-identity':'fixture'}});
  const r=await worker.fetch(new Request(origin+'/terms'),env);
  assert.equal(r.status,200);assert.equal(await r.text(),'terms document');
  for(const name of ['set-cookie','www-authenticate','x-identity','location'])assert.equal(r.headers.has(name),false,name);
  assert.match(r.headers.get('content-security-policy')||'',/form-action 'none'/);
  for(const response of [new Response(null,{status:302,headers:{location:'https://example.invalid/'} }),new Response('not html',{headers:{'content-type':'application/json'}}),new Response('missing',{status:404})]){
    env.ASSETS.fetch=async()=>response;
    const fail=await worker.fetch(new Request(origin+'/terms'),env);
    assert.equal(fail.status,503);assert.equal(fail.headers.has('location'),false);
    assert.doesNotMatch(await fail.text(),/not html|missing|example.invalid/);
  }
  env.ASSETS.fetch=async()=>{throw new Error('private diagnostic')};
  const fail=await worker.fetch(new Request(origin+'/terms'),env);
  assert.equal(fail.status,503);assert.doesNotMatch(await fail.text(),/private diagnostic/);
  assert.deepEqual(calls.api,[]);
});
test('narrow document alias handling does not expose nested, private or unrelated API paths',async()=>{
  for(const path of ['/terms-of-service','/terms/extra','/api/terms','/control-room/terms.html','/control-room/%74erms.html','/terms%252F','/terms%2F..%2Fcontrol-room']){
    const {calls,env}=fixture();
    const r=await worker.fetch(new Request(origin+path),env);
    assert.notEqual(r.status,200,path);
    assert.ok(!calls.assets.some(x=>x.path==='/terms'),path);
  }
});
