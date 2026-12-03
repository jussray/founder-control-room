import test from 'node:test';
import assert from 'node:assert/strict';
import { completeAppleSignIn } from '../src/apple-flow.mjs';
const raw = 'a'.repeat(64), hashed = 'b'.repeat(64), session = { id: 'fixture' };
function fixture(overrides={}) {
  const calls=[];
  const deps={available:async()=>true,nonce:async()=>raw,hash:async n=>{assert.equal(n,raw);return hashed},credential:async n=>{assert.equal(n,hashed);return {identityToken:'fixture-token'}},exchange:async input=>{calls.push('exchange');assert.deepEqual(input,{provider:'apple',token:'fixture-token',nonce:raw});return session},confirm:async()=>{calls.push('confirm')},clear:async()=>{calls.push('clear')},...overrides};
  return {deps,calls};
}
test('hash challenge before Apple and send raw nonce only to Supabase exchange',async()=>{const f=fixture();assert.equal(await completeAppleSignIn(f.deps),session);assert.deepEqual(f.calls,['exchange','confirm']);});
test('unavailable Apple UI or missing identity token never exchanges',async()=>{for(const overrides of [{available:async()=>false},{credential:async()=>({identityToken:null})}]){const f=fixture(overrides);await assert.rejects(completeAppleSignIn(f.deps));assert.deepEqual(f.calls,[]);}});
test('founder denial clears the newly established session',async()=>{const f=fixture({confirm:async()=>{throw Error('denied')}});await assert.rejects(completeAppleSignIn(f.deps),/denied/);assert.deepEqual(f.calls,['exchange','clear']);});
test('invalid nonce never reaches credential exchange',async()=>{const f=fixture({nonce:async()=>''});await assert.rejects(completeAppleSignIn(f.deps));assert.deepEqual(f.calls,[]);});
