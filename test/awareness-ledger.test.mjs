import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { canonicalIntent, ZERO_HASH } from '../src/awareness/envelope.mjs';
import { createAwarenessLedger } from '../src/awareness/ledger.mjs';
const now='2026-12-05T08:00:00.000Z';
const agent=generateKeyPairSync('ed25519'), fcr=generateKeyPairSync('ed25519');
const scope={project:'project-a',repository:'owner/repo',environment:'test'};
const publicKey=agent.publicKey.export({type:'spki',format:'pem'});
const keyFingerprint=createHash('sha256').update(agent.publicKey.export({type:'spki',format:'der'})).digest('hex');
function fixture(){
  const rows=[]; let appendCalls=0; let mode='normal';
  const key={agent:'agent-a',keyId:'key-a',...scope,state:'active',publicKey,keyFingerprint,eventTypes:['github.push'],validFrom:now,validUntil:null};
  const rpc=async(name,args)=>{
    if(name==='fcr_awareness_key_v1')return {data:key,error:null};
    if(name==='fcr_awareness_head_v1')return {data:rows.length?{sequence:rows.at(-1).sequence,hash:rows.at(-1).hash}:{sequence:'0',hash:ZERO_HASH},error:null};
    if(name==='fcr_awareness_append_v1'){
      appendCalls++;
      if(mode==='ambiguous')return {data:null,error:{message:'timeout'}};
      if(mode==='stale-once'){mode='normal';return {data:{status:'stale'},error:null};}
      const e=args.p_entry, old=rows.find(r=>r.intent.deliveryId===e.intent.deliveryId);
      if(old)return {data:{status:'duplicate',entry:old},error:null};
      rows.push(e);return {data:{status:'stored',entry:e},error:null};
    }
    if(name==='fcr_awareness_delta_v1')return {data:rows.filter(r=>BigInt(r.sequence)>BigInt(args.p_since)&&BigInt(r.sequence)<=BigInt(args.p_through)),error:null};
    throw Error('unexpected RPC');
  };
  const service=createAwarenessLedger({rpc,ledgerKeyId:'fcr-key',ledgerPrivateKey:fcr.privateKey,ledgerPublicKey:fcr.publicKey,clock:()=>now});
  return {service,key,rows,setMode:value=>{mode=value},appendCalls:()=>appendCalls};
}
function packet(overrides={}){const intent={contract:'fcr/awareness-intent@1',agent:'agent-a',keyId:'key-a',...scope,deliveryId:'delivery-1',eventType:'github.push',payloadHash:'a'.repeat(64),sourceObservedAt:now,issuedAt:now,...overrides};return {intent,signature:sign(null,canonicalIntent(intent),agent.privateKey).toString('base64url')};}
test('signed append, exact duplicate and fixed window preserve receipt identity',async()=>{const {service,rows}=fixture();const p=packet();const a=await service.append(p);const b=await service.append(p);assert.equal(a.status,'stored');assert.equal(b.status,'duplicate');assert.deepEqual(a.entry,b.entry);assert.equal(rows.length,1);const w=await service.delta({scope,anchor:{sequence:'0',hash:ZERO_HASH},through:'1'});assert.equal(w.end.sequence,'1');assert.equal(w.end.hash,a.entry.hash);assert.deepEqual(w.bytes, (await service.delta({scope,anchor:{sequence:'0',hash:ZERO_HASH},through:'1'})).bytes);});
test('conflicting duplicate never returns success',async()=>{const {service,rows}=fixture();await service.append(packet());await assert.rejects(service.append(packet({payloadHash:'b'.repeat(64)})),/different intent/);assert.equal(rows.length,1);});
test('key scope and event type checked before append',async()=>{const f=fixture();await assert.rejects(f.service.append(packet({eventType:'github.delete'})),/event type/);assert.equal(f.appendCalls(),0);f.key.state='revoked';await assert.rejects(f.service.append(packet()));assert.equal(f.appendCalls(),0);});
test('explicit stale CAS retries; unknown outcome is never automatically retried',async()=>{const f=fixture();f.setMode('stale-once');assert.equal((await f.service.append(packet())).status,'stored');assert.equal(f.appendCalls(),2);f.setMode('ambiguous');await assert.rejects(f.service.append(packet({deliveryId:'delivery-2'})),/append outcome unknown/);assert.equal(f.appendCalls(),3);});
test('incomplete window and wrong anchor fail closed',async()=>{const {service}=fixture();await service.append(packet());await assert.rejects(service.delta({scope,anchor:{sequence:'0',hash:ZERO_HASH},through:'2'}),/incomplete/);await assert.rejects(service.delta({scope,anchor:{sequence:'0',hash:'b'.repeat(64)},through:'1'}));});
test('invalid scope primitives and missing fields never reach the database',async()=>{
  const calls=[];
  const ledger=createAwarenessLedger({rpc:async(name,args)=>{calls.push({name,args});return {data:[],error:null}},ledgerKeyId:'fcr-key',ledgerPrivateKey:fcr.privateKey,ledgerPublicKey:fcr.publicKey});
  for(const invalid of [{repository:'owner/repo',environment:'test'},{...scope,project:null},{...scope,project:123},{...scope,repository:['owner/repo']},{...scope,environment:undefined}]){
    await assert.rejects(ledger.delta({scope:invalid,anchor:{sequence:'0',hash:ZERO_HASH},through:'0'}),/invalid scope/);
  }
  assert.equal(calls.length,0);
});
test('append rejects unknown outer packet fields before RPC',async()=>{
  const f=fixture(); await assert.rejects(f.service.append({...packet(),unexpected:'unbound'}),/invalid signed packet/);assert.equal(f.appendCalls(),0);
});
test('delta snapshots request before asynchronous database read',async()=>{
  const f=fixture(); const saved=await f.service.append(packet());
  const request={scope:{...scope},anchor:{sequence:'0',hash:ZERO_HASH},through:'1'};
  let release;const gate=new Promise(resolve=>{release=resolve});
  const ledger=createAwarenessLedger({rpc:async()=>{await gate;return {data:[saved.entry],error:null}},ledgerKeyId:'fcr-key',ledgerPrivateKey:fcr.privateKey,ledgerPublicKey:fcr.publicKey});
  const pending=ledger.delta(request); request.scope.project='other'; request.anchor.sequence='1'; request.anchor.hash=saved.entry.hash; release();
  const result=await pending;assert.equal(JSON.parse(result.bytes).scope.project,scope.project);assert.equal(JSON.parse(result.bytes).anchor.sequence,'0');assert.equal(result.end.sequence,'1');
});
