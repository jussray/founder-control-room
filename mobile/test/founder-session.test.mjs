import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyFounderSession, completeAppleSignIn } from '../src/apple-flow.mjs';
const session = {access_token:'test-token'};
test('absent session returns null without network or cleanup', async()=>{
  assert.equal(await verifyFounderSession(null,{confirm:()=>assert.fail(),clear:()=>assert.fail()}),null);
});
test('session is released only after confirming that exact session',async()=>{
  let confirmed=false;
  const actual=await verifyFounderSession(session,{confirm:async s=>{assert.equal(s,session);confirmed=true;},clear:()=>assert.fail()});
  assert.equal(confirmed,true);assert.equal(actual,session);
});
test('denied session is not returned and local session is cleared',async()=>{
  let cleared=false;
  await assert.rejects(verifyFounderSession(session,{confirm:async()=>{throw Error('denied');},clear:async()=>{cleared=true;}}),/FOUNDER_ACCESS_UNCONFIRMED/);
  assert.equal(cleared,true);
});
test('cleanup failure still rejects session with fixed error',async()=>{
  await assert.rejects(verifyFounderSession(session,{confirm:async()=>{throw Error('provider details');},clear:async()=>{throw Error('private cleanup details');}}),/FOUNDER_SESSION_CLEANUP_FAILED/);
});
test('missing access token does not call the server',async()=>{
  let cleared=false;
  await assert.rejects(verifyFounderSession({}, {confirm:()=>assert.fail(),clear:async()=>{cleared=true;}}),/FOUNDER_ACCESS_UNCONFIRMED/);
  assert.equal(cleared,true);
});
test('Apple verification receives the exact exchanged session',async()=>{
  const nonce='a'.repeat(64);
  const actual=await completeAppleSignIn({available:async()=>true,nonce:async()=>nonce,hash:async()=>nonce,credential:async()=>({identityToken:'fixture'}),exchange:async()=>session,confirm:async s=>assert.equal(s,session),clear:()=>assert.fail()});
  assert.equal(actual,session);
});
