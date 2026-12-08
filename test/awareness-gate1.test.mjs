import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { canonicalIntent, verifyIntent, createReceipt, ZERO_HASH } from '../src/awareness/envelope.mjs';
import { createWindowReader } from '../src/awareness/read-window.mjs';
import { compareWindows } from '../scripts/awareness/gate1-compare.mjs';
const now='2026-12-05T08:00:00.000Z', agent=generateKeyPairSync('ed25519'), fcr=generateKeyPairSync('ed25519');
const scope={project:'founder-control-room',repository:'jussray/founder-control-room',environment:'test'};
const key={agent:'agent-a',keyId:'key-a',...scope,state:'active',publicKey:agent.publicKey,validFrom:now,validUntil:null};
const keys={ledgerKeyId:'ledger-a',ledgerPublicKey:fcr.publicKey};
const entries=[];
for(let n=1;n<=3;n++){
  const intent={contract:'fcr/awareness-intent@1',agent:key.agent,keyId:key.keyId,...scope,deliveryId:'event-'+n,eventType:'github.push',payloadHash:'a'.repeat(64),sourceObservedAt:now,issuedAt:now};
  const signature=sign(null,canonicalIntent(intent),agent.privateKey).toString('base64url');
  entries.push(createReceipt({verified:verifyIntent({intent,signature},key,now),sequence:String(n),previousHash:entries.at(-1)?.hash??ZERO_HASH,receivedAt:now,ledgerKeyId:keys.ledgerKeyId,ledgerPrivateKey:fcr.privateKey}));
}
const request={since:'0',through:'3',limit:100};
function reader(){let reads=0;return {reads:()=>reads,read:createWindowReader({scope,...keys,rpc:async(name,args)=>{reads++;assert.equal(name,'fcr_awareness_delta_v1');assert.equal(args.p_project,scope.project);return {data:entries.filter(e=>BigInt(e.sequence)>BigInt(args.p_since)&&BigInt(e.sequence)<=BigInt(args.p_through)),error:null}}})};}
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort((a,b)=>a.localeCompare(b)).map(k=>[k,stable(v[k])])):v;
const hash=v=>createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const response=(data,id)=>({data,receipt:{id,contract:'founder-control-room/external-mcp-receipt@v1',projectSlug:scope.project,toolName:'fcr_events',requestHash:hash({projectId:scope.project,...request}),resultHash:hash(data)},governanceBoundary:{executionAllowed:false,mutationAuthority:false,founderApprovalGranted:false}});
test('fixed window bytes identical on repeated reads',async()=>{const r=reader();const a=await r.read(request),b=await r.read(request);assert.equal(a.windowBase64,b.windowBase64);assert.equal(a.windowSha256,b.windowSha256);assert.equal(a.count,3);assert.equal(a.authorizesExecution,false);});
test('non-genesis window anchors to signed database receipt',async()=>{const r=reader();const x=await r.read({since:'1',through:'3',limit:2});const window=JSON.parse(Buffer.from(x.windowBase64,'base64'));assert.equal(window.anchor.hash,entries[0].hash);assert.equal(window.entries.length,2);assert.equal(r.reads(),2);});
test('invalid cursors, extra arguments and excessive windows reject before IO',async()=>{const r=reader();for(const q of [{...request,since:0},{...request,since:'01'},{...request,through:'0'},{...request,limit:2},{...request,limit:101},{...request,scope}])await assert.rejects(r.read(q));assert.equal(r.reads(),0);});
test('comparison validates signed nonempty window and exact canonical bytes',async()=>{const a=await reader().read(request);const r=compareWindows({a:response(a,'r1'),b:response(a,'r2'),scope,request,...keys});assert.equal(r.status,'COMPARISON_PASS');assert.equal(r.gate1Passed,false);assert.equal(r.providerIndependence,'NOT_VERIFIED');assert.equal(r.windowSha256,a.windowSha256);});
test('reject duplicate receipt, altered bytes, wrong scope or different window',async()=>{const a=await reader().read(request);const b=await reader().read({since:'0',through:'2',limit:100});for(const pair of [[response(a,'r1'),response(a,'r1')],[response(a,'r1'),response({...a,windowBase64:a.windowBase64.slice(0,-4)+'AAAA'},'r2')],[response(a,'r1'),response(b,'r2')]])assert.throws(()=>compareWindows({a:pair[0],b:pair[1],scope,request,...keys}));assert.throws(()=>compareWindows({a:response(a,'r1'),b:response(a,'r2'),scope:{...scope,environment:'production'},request,...keys}));});
test('reject unsigned bytes even when both files and their hashes match',async()=>{const a=await reader().read(request);const w=JSON.parse(Buffer.from(a.windowBase64,'base64'));w.entries[0].ledgerSignature='A'.repeat(86);const bytes=Buffer.from(JSON.stringify(w));const fake={...a,windowBase64:bytes.toString('base64'),windowSha256:createHash('sha256').update(bytes).digest('hex')};assert.throws(()=>compareWindows({a:response(fake,'r1'),b:response(fake,'r2'),scope,request,...keys}));});
