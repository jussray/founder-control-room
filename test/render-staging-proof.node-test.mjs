import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyRenderStaging} from '../scripts/render-staging-proof.mjs';
const sha='a'.repeat(40),secret='synthetic-test-secret-not-for-production';
const env={url:'https://runtime.example',secret,expectedSha:sha};
function fixture(overrides={}){let calls=0;return {count:()=>calls,fetcher:async(url,opts)=>{calls++;assert.equal(opts.redirect,'manual');if(url.pathname==='/health')return Response.json({runtime:'render',status:'healthy'});if(!opts.headers)return new Response(null,{status:401});assert.equal(opts.headers.authorization,`Bearer ${secret}`);if(url.pathname==='/staging')return Response.json({runtime:'render',sourceSha:sha,aiEnabled:false,mediaEnabled:false,...overrides});return Response.json({runtime:'render',fingerprint:createHash('sha256').update(opts.body).digest('hex')});}};}
test('matching revision with disabled execution and correct fingerprint passes',async()=>{const f=fixture();const r=await verifyRenderStaging(env,f);assert.equal(r.ready,true);assert.equal(r.observedSha,sha);assert.equal(f.count(),4);assert.ok(!JSON.stringify(r).includes(secret));});
test('wrong or missing revision blocks fingerprint invocation',async()=>{for(const sourceSha of ['b'.repeat(40),null]){const f=fixture({sourceSha});const r=await verifyRenderStaging(env,f);assert.equal(r.ready,false);assert.equal(f.count(),3);assert.deepEqual(r.blockers,['source revision mismatch']);}});
test('enabled or malformed execution flags block readiness',async()=>{for(const overrides of [{aiEnabled:true},{mediaEnabled:true},{mediaEnabled:'false'}]){const f=fixture(overrides);const r=await verifyRenderStaging(env,f);assert.equal(r.ready,false);assert.equal(f.count(),3);}});
test('invalid target or revision cannot make requests',async()=>{const f=fixture();for(const e of [{...env,url:'http://runtime.example'},{...env,expectedSha:'bad'}])await assert.rejects(verifyRenderStaging(e,f));assert.equal(f.count(),0);});
