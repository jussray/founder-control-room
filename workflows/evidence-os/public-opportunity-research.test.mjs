import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createPublicOpportunityResearch, PUBLIC_RESEARCH_ENDPOINT as endpoint,
  PUBLIC_RESEARCH_ORIGIN as origin} from '../../src/growth/publicOpportunityResearch.mjs';
const hash = text => createHash('sha256').update(text).digest('hex');
const make = () => ({contract:'jussco/public-opportunity-publication@v1',
  reviewedAt:new Date(Date.now()-60_000).toISOString(),
  expiresAt:new Date(Date.now()+60_000).toISOString(),
  opportunities:[{title:'Synthetic topic',sources:[{title:'Synthetic link fixture',
    url:'https://openai.com/index/synthetic-link-fixture/',
    publishedAt:'2025-01-01'}]}]});
const bind = obj => {const publicationJson=JSON.stringify(obj);
  return createPublicOpportunityResearch({publicationJson,reviewedSha256:hash(publicationJson)})};
const request = (url=endpoint,options={}) => new Request(url,{
  ...options,headers:{origin,...options.headers}});
test('no artifact, wrong digest, draft/missing/empty fields fail closed', async()=>{
  const raw=JSON.stringify(make());
  for (const fn of [createPublicOpportunityResearch(),
    createPublicOpportunityResearch({publicationJson:raw,reviewedSha256:'a'.repeat(64)}),
    bind({...make(),approved:true}),bind({...make(),opportunities:[]})]) {
    const r=fn(request());assert.equal(r.status,503);
    assert.equal(r.headers.get('Cache-Control'),'no-store');
    assert.deepEqual(await r.json(),{error:'RESEARCH_PUBLICATION_UNAVAILABLE'});
  }
});
test('exact GET returns only reviewed public links tagged unverified',async()=>{
  const obj=make(),fn=bind(obj);obj.opportunities[0].title='Later mutation';
  const r=fn(request());
  assert.equal(r.status,200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);
  assert.equal(r.headers.get('Access-Control-Allow-Credentials'),null);
  assert.equal(r.headers.get('Vary'),'Origin');
  assert.deepEqual(await r.json(),{contract:'jussco/public-opportunity-signals@v1',
    opportunities:[{title:'Synthetic topic',sources:[{...make().opportunities[0].sources[0],evidenceState:'unverified'}]}]});
});
test('strict origin, route, method and no credentials/body or query',()=>{
  const fn=bind(make());
  for(const bad of ['null','https://jussco.company','https://www.jussco.company.evil.invalid','https://www.jussco.company/','https://www.jussco.company, https://evil.invalid']){
    const r=fn(request(endpoint,{headers:{origin:bad}}));assert.equal(r.status,403);
    assert.equal(r.headers.has('Access-Control-Allow-Origin'),false);
  }
  assert.equal(fn(new Request(endpoint)).status,403);
  for(const url of [endpoint+'?q=secret', endpoint+'/',endpoint.replace('api.','other.')])
    assert.equal(fn(request(url)).status,404);
  for(const method of ['POST','HEAD','OPTIONS','PUT'])
    assert.equal(fn(request(endpoint,{method})).status,405);
  for(const headers of [{authorization:'Bearer synthetic'}, {cookie:'synthetic=x'},
    {'content-length':'1'},{'transfer-encoding':'chunked'}])
    assert.equal(fn(request(endpoint,{headers})).status,400);
  assert.equal(fn(request(endpoint,{headers:{'content-length':'0'}})).status,200);
});
test('strict dates and freshness rechecked at serving time', t=>{
  const actual=Date.now(); t.mock.method(Date,'now',()=>actual);
  const now=Date.now(), obj=make(), fn=bind(obj);
  t.mock.method(Date,'now',()=>now+61_000);assert.equal(fn(request()).status,503);
  const future=make();future.reviewedAt=new Date(now+1_000_000).toISOString();
  future.expiresAt=new Date(now+2_000_000).toISOString();
  assert.equal(bind(future)(request()).status,503);
  const tooLong=make();tooLong.expiresAt=new Date(now+8*86400000).toISOString();
  assert.equal(bind(tooLong)(request()).status,503);
  const invalid=make();invalid.opportunities[0].sources[0].publishedAt='2026-02-30';
  assert.equal(bind(invalid)(request()).status,503);
});
test('rejects unapproved origins/paths, credentials, query, fragments and encoded URLs',()=>{
  for(const url of ['http://openai.com/index/synthetic/','https://openai.com.evil.invalid/index/synthetic/',
    'https://admin:secret@openai.com/index/synthetic/','https://openai.com/index/synthetic/?token=x',
    'https://openai.com/index/synthetic/#secret','https://openai.com/account/private/',
    'https://openai.com/index/synthetic/?','https://openai.com/index/synthetic/#',
    'https://developers.google.com/search/blog/2025/01/synthetic?',
    'https://developers.google.com/search/blog/2025/01/synthetic#',
    'https://openai.com/index/%73ynthetic/','https://openai.com:443/index/synthetic/',
    'https://developers.google.com/search/blog/2026/13/synthetic','https://127.0.0.1/index/synthetic/']){
    const data=make();data.opportunities[0].sources[0].url=url;
    assert.equal(bind(data)(request()).status,503,url);
  }
});
test('empty query/fragment aliases cannot duplicate the same reviewed article',()=>{
  for(const suffix of ['?','#','?#']){
    const data=make();const source=data.opportunities[0].sources[0];
    data.opportunities[0].sources.push({...source,url:source.url+suffix});
    assert.equal(bind(data)(request()).status,503);
  }
});
test('rejects noncanonical/duplicate keys, extra private fields, duplicate links, size and empty topics',()=>{
  const raw=JSON.stringify(make()),duplicate=raw.replace('"title":"Synthetic topic"','"title":"Private marker","title":"Synthetic topic"');
  for(const text of [duplicate,raw+' ',JSON.stringify({...make(),notes:'X'.repeat(17_000)})])
    assert.equal(createPublicOpportunityResearch({publicationJson:text,reviewedSha256:hash(text)})(request()).status,503);
  for(const modify of [m=>{m.opportunities[0].sources[0].score=99},
    m=>{m.opportunities[0].sources[0].title='secret@example.invalid'},
    m=>{m.opportunities[0].sources.push({...m.opportunities[0].sources[0]})},
    m=>{m.opportunities[0].sources=[]},
    m=>{m.opportunities.push(...Array(3).fill(m.opportunities[0]))}]){
    const data=make();modify(data);assert.equal(bind(data)(request()).status,503);
  }
});
test('no provider or network calls even with valid publication',t=>{
  const spy=t.mock.method(globalThis,'fetch',()=>{throw Error('network forbidden')});
  assert.equal(bind(make())(request()).status,200);
  assert.equal(createPublicOpportunityResearch()(request()).status,503);
  assert.equal(spy.mock.callCount(),0);
});
