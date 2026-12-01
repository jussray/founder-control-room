import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRuntime} from '../server.mjs';
import {runStagingSmoke} from '../staging-smoke.mjs';
const revision='a'.repeat(40);
const secret='test-only-staging-secret-at-least-32-bytes';
async function withServer(options,fn){const s=createRuntime({secret,sourceSha:revision,...options});await new Promise(r=>s.listen(0,'127.0.0.1',r));try{return await fn(`http://127.0.0.1:${s.address().port}`);}finally{await new Promise(r=>s.close(r));}}
test('staging status is authenticated and discloses no secret',()=>withServer({},async base=>{assert.equal((await fetch(base+'/staging')).status,401);const r=await fetch(base+'/staging',{headers:{authorization:`Bearer ${secret}`}});assert.equal(r.status,200);assert.deepEqual(await r.json(),{runtime:'render',aiEnabled:false,mediaEnabled:false,sourceSha:revision});}));
test('smoke checks real local runtime with no provider or media invocation',()=>withServer({},async base=>{const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision},{allowLoopback:true});assert.equal(r.ready,true);assert.equal(r.scope,'runtime-http-only');assert.equal(r.healthStatus,200);assert.equal(r.unauthorizedStatus,401);assert.equal(r.fingerprintVerified,true);assert.equal(r.aiEnabled,false);assert.equal(r.mediaEnabled,false);assert.ok(!JSON.stringify(r).includes(secret));}));
test('smoke fails if either execution lane is enabled without invoking it',()=>withServer({draftProvider:()=>{assert.fail('provider invoked')},draftGuard:{},mediaEnabled:true},async base=>{const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision},{allowLoopback:true});assert.equal(r.ready,false);assert.equal(r.aiEnabled,true);assert.equal(r.mediaEnabled,true);assert.equal(r.fingerprintVerified,false);}));
test('smoke fails closed on invalid URL or credentials',async()=>{await assert.rejects(runStagingSmoke({RENDER_RUNTIME_URL:'http://example.com',RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision}),/HTTPS/);await assert.rejects(runStagingSmoke({RENDER_RUNTIME_URL:'https://example.com',RUNTIME_SECRET:'short',EXPECTED_SOURCE_SHA:revision}),/secret/);});
test('redirect is not followed and malformed readiness never passes',async()=>{let n=0;const env={RENDER_RUNTIME_URL:'https://runtime.example',RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision};const r=await runStagingSmoke(env,{fetcher:async(url,opts)=>{assert.equal(opts.redirect,'manual');n++;return new Response(null,{status:302});}});assert.equal(r.ready,false);assert.equal(n,1);const bad=await runStagingSmoke(env,{fetcher:async(url)=>{if(url.pathname==='/health')return Response.json({status:'healthy',runtime:'render'});if(url.pathname==='/fingerprint')return new Response(null,{status:401});return Response.json({runtime:'render',aiEnabled:'false',mediaEnabled:false});}});assert.equal(bad.ready,false);});

test('staging refuses healthy runtime on a different revision',()=>withServer({sourceSha:'b'.repeat(40)},async base=>{const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision},{allowLoopback:true});assert.equal(r.ready,false);assert.equal(r.sourceSha,'b'.repeat(40));assert.ok(r.blockers.includes('source revision mismatch'));assert.equal(r.fingerprintVerified,false);}));
test('staging refuses a missing runtime revision',()=>withServer({sourceSha:undefined},async base=>{const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision},{allowLoopback:true});assert.equal(r.ready,false);assert.ok(r.blockers.includes('source revision mismatch'));}));
test('smoke requires a valid expected SHA before making requests',async()=>{await assert.rejects(runStagingSmoke({RENDER_RUNTIME_URL:'https://runtime.example',RUNTIME_SECRET:secret},{fetcher:()=>assert.fail('unexpected request')}),/expected source SHA/i);});

test('authenticated guard probe crosses runtime and worker boundaries without reserving or invoking AI',async()=>{
 const {createGuard,createGuardWorker}=await import('../runtime-guard.mjs');
 const {DatabaseSync}=await import('node:sqlite');
 const {readFileSync}=await import('node:fs');
 const sql=new DatabaseSync(':memory:');
 try{
  sql.exec(readFileSync(new URL('../migrations/0003_render_ai_attempts.sql',import.meta.url),'utf8'));
  const db={prepare(q){return {bind(...a){return {first:async()=>sql.prepare(q).get(...a)??null}}}}};
  const guardSecret='synthetic-guard-secret-for-staging-test';
  const worker=createGuardWorker({secret:guardSecret,db,limit:'1'});
  const draftGuard=createGuard({url:'https://guard.example',secret:guardSecret,fetcher:(url,opts)=>worker(new Request(url,opts))});
  await withServer({draftGuard},async base=>{
   assert.equal((await fetch(base+'/guard-ready')).status,401);
   assert.equal((await fetch(base+'/guard-ready',{method:'POST',headers:{authorization:`Bearer ${secret}`}})).status,405);
   const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision,REQUIRE_GUARD_READY:'true'},{allowLoopback:true});
   assert.equal(r.ready,true);assert.equal(r.guardVerified,true);assert.equal(r.scope,'runtime-and-guard-read-only');assert.equal(r.aiEnabled,false);
   assert.equal(sql.prepare('SELECT count(*) AS n FROM render_ai_attempts').get().n,0);
   assert.ok(!JSON.stringify(r).includes(guardSecret));
  });
 }finally{sql.close();}
});
test('required guard readiness fails closed if missing or unreachable',async()=>{
 for(const draftGuard of [undefined,{ready:async()=>{throw Error('offline')}},{ready:async()=>false}]){
  await withServer({draftGuard},async base=>{
   const r=await runStagingSmoke({RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision,REQUIRE_GUARD_READY:'true'},{allowLoopback:true});
   assert.equal(r.ready,false);assert.equal(r.guardVerified,false);assert.equal(r.fingerprintVerified,false);
  });
 }
});
test('ordinary staging probe does not call guard; invalid requirement fails before requests',async()=>{
 await withServer({draftGuard:{ready:async()=>assert.fail('unexpected guard call')}},async base=>{
  const env={RENDER_RUNTIME_URL:base,RUNTIME_SECRET:secret,EXPECTED_SOURCE_SHA:revision};
  const r=await runStagingSmoke(env,{allowLoopback:true});assert.equal(r.ready,true);assert.equal(r.guardVerified,null);
  await assert.rejects(runStagingSmoke({...env,REQUIRE_GUARD_READY:'yes'},{allowLoopback:true,fetcher:()=>assert.fail('unexpected network request')}),/guard readiness requirement/i);
 });
});
