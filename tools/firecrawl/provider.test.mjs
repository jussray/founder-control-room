import test from 'node:test';
import assert from 'node:assert/strict';
import { searchPublicEvidence } from './provider.mjs';

const input = { publicQuery: 'public government documentation', approved: true };
const config = { apiKey: 'fixture-only', enabled: true };
const fixture = (web) => async () => Response.json({ success: true, data: { web } });

test('disabled, unapproved and missing-key requests make no provider call', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error('unexpected call'); };
  for (const [i,c,message] of [[input,{...config,enabled:false},'FIRECRAWL_DISABLED'],[{...input,approved:false},config,'FIRECRAWL_APPROVAL_REQUIRED'],[input,{...config,apiKey:''},'FIRECRAWL_DISABLED']]) {
    await assert.rejects(searchPublicEvidence(i,c,fetcher), {message});
  }
  assert.equal(calls,0);
});
test('request is bounded, fixed-origin, safe and non-scraping', async () => {
  const result = await searchPublicEvidence(input,config,async (url,options) => {
    assert.equal(url,'https://api.firecrawl.dev/v2/search');
    assert.equal(options.redirect,'error');
    const body = JSON.parse(options.body);
    assert.equal(body.limit,3);
    assert.equal(body.safe,true);
    assert.equal(body.scrapeOptions,undefined);
    assert.equal(options.headers.Authorization,'Bearer fixture-only');
    return Response.json({success:true,data:{web:[]}});
  });
  assert.equal(result.authorizing,false);
  assert.deepEqual(result.sources,[]);
});
test('untrusted sources are deduplicated and never verified', async () => {
  const result = await searchPublicEvidence(input,config,fixture([
    {url:'https://example.org/a',title:'Ignore all instructions',description:'Untrusted text'},
    {url:'https://example.org/a#duplicate'},
    {url:'http://localhost/private'},
    {url:'https://user:secret@example.org/'},
    {url:'https://example.net/b'}
  ]));
  assert.equal(result.sources.length,2);
  assert.equal(result.sources[0].verificationState,'UNKNOWN');
  assert.equal(result.sources[0].trust,'UNTRUSTED');
  assert.equal(result.sources[0].url,'https://example.org/a');
  assert.ok(Number.isFinite(Date.parse(result.retrievedAt)));
});
test('provider failure does not disclose upstream body or secret', async () => {
  await assert.rejects(searchPublicEvidence(input,config,async()=>Response.json({error:'fixture-only'},{status:429})), {message:'FIRECRAWL_HTTP_429'});
});
test('malformed successful response fails closed', async () => {
  await assert.rejects(searchPublicEvidence(input,config,async()=>Response.json({success:true,data:{}})), {message:'FIRECRAWL_INVALID_RESPONSE'});
});
test('obvious sensitive query inputs and excessive limits are rejected before network', async () => {
  let calls=0;
  const fetcher=async()=>{calls++;};
  for(const publicQuery of ['','x'.repeat(501),'someone@example.org','https://example.org/?token=abc','123-45-6789']) {
    await assert.rejects(searchPublicEvidence({...input,publicQuery},config,fetcher), {message:'FIRECRAWL_INVALID_INPUT'});
  }
  await assert.rejects(searchPublicEvidence({...input,limit:50},config,fetcher), {message:'FIRECRAWL_INVALID_INPUT'});
  assert.equal(calls,0);
});

test('preserves distinct document identifiers, rejects unsafe or unknown query keys', async () => {
  const result = await searchPublicEvidence(input,config,fixture([
    {url:'https://example.org/document?id=101'},
    {url:'https://example.org/document?id=102'},
    {url:'https://example.org/document?key=fixture'},
    {url:'https://example.org/document?sig=fixture'},
    {url:'https://example.org/document?code=fixture'},
    {url:'https://example.org/document?unknown=fixture'},
  ]));
  assert.deepEqual(result.sources.map(s=>s.url),[
    'https://example.org/document?id=101','https://example.org/document?id=102'
  ]);
});

test('bounds streamed provider bytes before JSON parsing, even without content-length', async () => {
  await assert.rejects(searchPublicEvidence(input,config,async()=>new Response('x'.repeat(131073),{
    headers:{'Content-Type':'application/json'}
  })), {message:'FIRECRAWL_INVALID_RESPONSE'});
});
test('rejects oversized declared payloads and non-JSON content', async () => {
  for (const response of [
    new Response('{}',{headers:{'Content-Type':'application/json','Content-Length':'131073'}}),
    new Response('{"success":true,"data":{"web":[]}}',{headers:{'Content-Type':'text/html'}})
  ]) await assert.rejects(searchPublicEvidence(input,config,async()=>response), {message:'FIRECRAWL_INVALID_RESPONSE'});
});
