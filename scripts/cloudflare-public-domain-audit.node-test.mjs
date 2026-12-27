import test from 'node:test';
import assert from 'node:assert/strict';
import { TARGETS, normalizeTarget, selectTargets, validateInventory, classify, probePublicHost, auditPublicDomains } from './cloudflare-public-domain-audit.mjs';

const F = 'foundercontrolroom.org', J = 'jussco.company';
const Z = 'zeus.' + F, S = 'sarissa.' + J, A = 'aegis.' + J;
const now = new Date('2026-12-26T01:40:00Z');
const main = 'a'.repeat(40), older = 'b'.repeat(40);
const baseRow = {hostname: S, binding: 'bound', coverage: 'complete', surface:'pages', target:'sarissa', activeId:'12345678-1234-1234-1234-123456789abc', mainSha:main,deployedSha:main,sourceEvidence:'provider-native',ancestry:'unknown'};
const unbound = {hostname: Z, binding:'unbound', coverage:'complete',surface:'none',target:null,activeId:null,mainSha:null,deployedSha:null,sourceEvidence:'none',ancestry:'unknown'};
const receipt = (rows, observedAt = '2026-12-26T01:39:00Z') => ({schema:'fcr/public-domain-provider-observation@v1',scope:'public-hostnames-only',observedAt,rows});
const pick = host => TARGETS.find(row => row.hostname === host);
const status = (status, transport) => ({status,transport,bodyBytesRead:0});
const classifyWith = (row, evidence, http, timestamp) => classify(pick(row), http, validateInventory(receipt([evidence], timestamp), now));

test('all eleven submitted FCR hosts plus comparator scope', () => {
  assert.equal(TARGETS.slice(0,11).length,11);
  assert.equal(new Set(TARGETS.map(x=>x.hostname)).size,TARGETS.length);
  assert.equal(normalizeTarget('[Zeus.FounderControlRoom.org](https://zeus.foundercontrolroom.org/)'),Z);
  assert.equal(normalizeTarget('https://ZEUS.FOUNDERCONTROLROOM.ORG./'),Z);
  assert.throws(()=>selectTargets([Z,'https://'+Z+'/']),/DUPLICATE/);
  for (const value of ['http://'+Z, 'https://'+Z+':443/', 'https://foo@'+Z, 'https://'+Z+'/?x=1', 'https://'+Z+'/#x', 'https://'+Z+'/dashboard', 'https://127.0.0.1', 'https://%7aeus.'+F, 'https://'+Z+'\\evil', '[https://'+Z+'](https://'+S+')','https://api.'+F,'https://private-example.'+J]) assert.throws(()=>normalizeTarget(value),/INVALID|ALLOWLISTED|MISMATCHED/);
});

test('503 is not stale; complete independent missing binding is unbound', () => {
  const result = classifyWith(Z,unbound,status(503,'HTTP_503_UNCLASSIFIED_CAUSE'));
  assert.equal(result.binding,'unbound');
  assert.equal(result.source,'UNVERIFIED');
  assert.notEqual(result.runtimeIdentityVerified,true);
  assert.match(result.nextGate,/approved public artifact/);
  const absent = classify(pick(Z),status(503,'HTTP_503_UNCLASSIFIED_CAUSE'),validateInventory(null,now));
  assert.equal(absent.binding,'unknown');
});

test('HTTP200 no source inference; exact provider SHA does not prove user journey', () => {
  const result=classifyWith(S,baseRow,status(200,'HTTP_200_UNVERIFIED_IDENTITY'));
  assert.equal(result.source,'REPORTED_EXACT_PROVIDER_SOURCE');
  assert.equal(result.userJourneyVerified,false);
  const unmapped={...baseRow,hostname:A,surface:'worker',target:'aegis-public',deployedSha:null,sourceEvidence:'unknown'};
  assert.equal(classifyWith(A,unmapped,status(200,'HTTP_200_UNVERIFIED_IDENTITY')).source,'UNVERIFIED');
});

test('different provider SHA vs proven stale ancestry separately', () => {
  const diff={...baseRow,deployedSha:older};
  assert.equal(classifyWith(S,diff,status(200,'HTTP_200_UNVERIFIED_IDENTITY')).source,'REPORTED_DIFFERENT_SOURCE');
  assert.equal(classifyWith(S,{...diff,ancestry:'ancestor'},status(503,'HTTP_503_UNCLASSIFIED_CAUSE')).source,'REPORTED_STALE_ANCESTOR');
});

test('historical, incomplete, conflicting and missing receipt cannot prove current state', () => {
  assert.equal(classifyWith(S,baseRow,status(200,'HTTP_200_UNVERIFIED_IDENTITY'),'2026-12-25T00:00:00Z').binding,'unknown');
  assert.equal(classifyWith(S,{...baseRow,coverage:'incomplete'},status(200,'HTTP_200_UNVERIFIED_IDENTITY')).source,'UNVERIFIED');
  for (const row of [{...unbound,coverage:'incomplete'}, {...baseRow,mainSha:[main]}, {...baseRow,surface:'worker-route-and-pages'}, {...baseRow,ancestry:'ancestor'}, {...baseRow,target:'private key/value'}]) assert.throws(()=>validateInventory(receipt([row]),now));
  assert.throws(()=>validateInventory(receipt([baseRow,baseRow]),now));
  assert.throws(()=>validateInventory(receipt([baseRow],'2026-12-26T01:41:00Z'),now));
});

test('manual GET, no credentials, no response body, cleanup rejects without losing 403', async () => {
  const url='https://'+Z+'/';
  let bodyRead=false, cancelled=0;
  const result = await probePublicHost(Z,async (u,opts)=>{
    assert.equal(u,url);assert.equal(opts.redirect,'manual');assert.equal(opts.credentials,'omit');assert.equal(opts.method,'GET');assert.ok(opts.signal);
    return {status:403,url,headers:new Headers({'cf-mitigated':'challenge','content-type':'text/html','set-cookie':'PRIVATE_SYNTHETIC','cf-ray':'PRIVATE_SYNTHETIC'}),body:{cancel(){cancelled++;return Promise.reject(Error('PRIVATE_SYNTHETIC'));}},text(){bodyRead=true;throw Error('PRIVATE_SYNTHETIC');}};
  });
  assert.equal(result.transport,'EDGE_CHALLENGE');assert.equal(result.status,403);assert.equal(cancelled,1);assert.equal(bodyRead,false);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_SYNTHETIC/);
});

test('redirect target redacted; no redirect follow, identity mismatch is explicit', async () => {
  let n=0;
  const r=await probePublicHost(Z,async(url)=>{n++;return{status:302,url,headers:new Headers({location:'https://some.cloudflareaccess.com/private-secret?code=PRIVATE_SYNTHETIC'}),body:null};});
  assert.equal(n,1);assert.equal(r.transport,'REDIRECT_NOT_FOLLOWED');assert.equal(r.redirect,'access_login_host');assert.doesNotMatch(JSON.stringify(r),/private-secret|PRIVATE_SYNTHETIC/);
  const unknown=await probePublicHost(Z,async()=>({status:200,url:'https://'+S+'/',headers:new Headers(),body:null}));
  assert.equal(unknown.transport,'UNEXPECTED_FINAL_URL');
});

test('network errors redacted and 200 transport remains unverified identity', async () => {
  const error=await probePublicHost(Z,async()=>{throw Error('PRIVATE_SYNTHETIC');});
  assert.deepEqual(error,{status:null,transport:'TRANSPORT_UNVERIFIED',bodyBytesRead:0});
  const r=await probePublicHost(Z,async(url)=>({status:200,url,headers:new Headers(),body:null}));
  assert.equal(r.transport,'HTTP_200_UNVERIFIED_IDENTITY');
});

test('bounded concurrency, no retry or authority, sanitized stable receipt', async () => {
  let active=0,max=0,calls=0;
  const result=await auditPublicDomains({now, suppliedInventory:receipt([{...unbound,raw:'PRIVATE_SYNTHETIC'},baseRow]),fetcher:async(url)=>{active++;calls++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,1));active--;return{status:503,url,headers:new Headers(),body:null};}});
  assert.equal(calls,TARGETS.length);assert.ok(max<=4);
  assert.equal(result.providerMutationAuthorized,false);assert.equal(result.deploymentAuthorized,false);assert.equal(result.runtimeVerified,false);assert.equal(result.providerEvidenceIndependentlyVerifiedByScript,false);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_SYNTHETIC/);
  assert.match(result.receiptSha256,/^[a-f0-9]{64}$/);
});

test('calendar-invalid or rolled dates never establish recent evidence', () => {
  for (const date of ['2026-11-31T01:39:00Z','2026-02-29T01:39:00Z','2026-12-25T24:00:00Z','2026-12-25T00:00:60Z']) assert.throws(()=>validateInventory(receipt([baseRow],date),now),/INVALID_PROVIDER_INVENTORY/);
  for (const date of ['2026-12-26T01:39:00Z','2026-12-26T01:39:00.1Z','2026-12-26T01:39:00.100Z']) assert.equal(validateInventory(receipt([baseRow],date),now).state,'recent-supplied');
});

test('wrong target or surface cannot certify product source even with same SHA', () => {
  for (const evidence of [
    {...baseRow,target:'olympus-public'},
    {...baseRow,surface:'worker'},
    {...baseRow,hostname:Z,target:'olympus-public',surface:'worker'},
  ]) {
    const result=classifyWith(evidence.hostname,evidence,status(200,'HTTP_200_UNVERIFIED_IDENTITY'));
    assert.equal(result.binding,'mismatch');
    assert.equal(result.source,'UNVERIFIED');
    assert.equal(result.runtimeIdentityVerified,false);
    assert.match(result.nextGate,/Reconcile observed public target/);
  }
});

test('browser opaque, opaque redirect, image events and fake status cannot become HTTP or SSL proof', async () => {
  const fake=[
    {type:'opaque',status:0},
    {type:'opaque',status:200,headers:new Headers(),url:'https://'+Z+'/'},
    {type:'opaqueredirect',status:302,headers:new Headers(),url:'https://'+Z+'/'},
    {type:'error',status:503,headers:new Headers(),url:'https://'+Z+'/'},
    {type:'load',status:200}, {type:'error',status:503}, {status:'200'}, {status:200,headers:new Headers(),url:''},
  ];
  for(const input of fake) {
    const result=await probePublicHost(Z,async()=>input);
    assert.equal(result.status,null);assert.equal(result.transport,'TRANSPORT_UNVERIFIED');
  }
  const result=classifyWith(Z,unbound,status(200,'HTTP_200_UNVERIFIED_IDENTITY'));
  assert.equal(result.tlsCertificateVerified,false);
  assert.equal(result.runtimeIdentityVerified,false);
});

test('managed ChatGPT Sites are a separate evidence system and never guessed public hosts', () => {
  for (const slug of ['chief-ai','chief','jusspay','promptos','fcr','founder-control-room','truthweaver','sekret-bip','sekret-bip-audit','private-example']) {
    assert.throws(()=>normalizeTarget('https://'+slug+'.jussco.chatgpt.site'),/PUBLIC_TARGET_NOT_ALLOWLISTED/);
  }
});
