import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectPublishingHistory,reconcilePublishingHistory} from './publishingHistory.mjs';
const from='2026-01-01T00:00:00Z',to='2026-02-01T00:00:00Z',publishedAt='2026-01-05T00:00:00Z',observedAt='2026-02-02T00:00:00Z';
const scope={owner:'synthetic-owner',provider:'export',platform:'linkedin',account:'personal'};
const row=(s=scope,externalId='one',text='A post')=>({scope:s,externalId,text,publishedAt,observedAt,evidenceRef:'fixture/'+externalId});
const page=(s,records,nextCursor=null)=>({scope:s,from,to,records,nextCursor});
const scan=(s,pages,maxPages=10)=>collectPublishingHistory({scope:s,from,to,maxPages,readPage:async()=>{const p=pages.shift();if(p instanceof Error)throw p;return p;}});
test('walks pages, deduplicates overlap, retains evidence and does not claim full coverage',async()=>{
 const r=await scan(scope,[page(scope,[row()],'next'),page(scope,[row(),row(scope,'two')])]);
 assert.equal(r.state,'EXHAUSTED');assert.equal(r.providerCompleteness,'UNKNOWN');assert.equal(r.pages,2);assert.equal(r.records.length,2);assert.equal(r.records[0].evidenceRef,'fixture/one');assert.equal('text' in r.records[0],false);assert.equal(r.authorizesPublication,false);
});
test('preserves partial records after provider failure without exposing error or cursor',async()=>{
 const r=await scan(scope,[page(scope,[row()],'secret-cursor'),new Error('secret')]);assert.equal(r.state,'PARTIAL');assert.equal(r.records.length,1);assert.ok(!JSON.stringify(r).includes('secret'));
});
test('cursor cycles and page limits remain partial',async()=>{
 const cycle=await scan(scope,[page(scope,[],'x'),page(scope,[],'x')]);assert.equal(cycle.reason,'cursor_cycle');assert.equal(cycle.state,'PARTIAL');
 const limit=await scan(scope,[page(scope,[],'x')],1);assert.equal(limit.reason,'page_limit');
});
test('rejects mismatched account and out-of-range records atomically',async()=>{
 const other={...scope,account:'company'};
 const bad=await scan(scope,[page(scope,[row(),row(other,'two')])]);assert.equal(bad.state,'UNKNOWN');assert.equal(bad.records.length,0);
 const out=await scan(scope,[page(scope,[{...row(),publishedAt:to}])]);assert.equal(out.state,'UNKNOWN');
});
test('conflicting identities are quarantined, not silently overwritten',async()=>{
 const r=await scan(scope,[page(scope,[row(),row(scope,'one','edited')])]);assert.deepEqual(r.conflicts,['one']);assert.equal(r.records.length,0);
});
test('cross-platform text matches are candidates within the same owner only',async()=>{
 const b={...scope,platform:'facebook',account:'company'},c={...b,owner:'different-owner'};
 const result=reconcilePublishingHistory([await scan(scope,[page(scope,[row()])]),await scan(b,[page(b,[row(b,'two',' A   post ')])]),await scan(c,[page(c,[row(c,'three')])])]);
 assert.equal(result.candidateGroups.length,1);assert.equal(result.candidateGroups[0].records.length,2);assert.equal(result.candidateGroups[0].originalAuthor,'UNKNOWN');assert.equal(result.authorizesDeletion,false);
});
test('same external identity across overlapping scans does not create a duplicate candidate',async()=>{
 const a=await scan(scope,[page(scope,[row()])]);assert.equal(reconcilePublishingHistory([a,a]).candidateGroups.length,0);
});
test('missing terminal cursor is not empty-history proof',async()=>{
 const r=await scan(scope,[{scope,from,to,records:[]}]);assert.equal(r.state,'UNKNOWN');assert.equal(r.providerCompleteness,'UNKNOWN');
});

test('snapshots authorized scope before async reader can mutate caller identity',async()=>{
 const input={...scope},original={...scope};
 const result=await collectPublishingHistory({scope:input,from,to,readPage:async request=>{
  input.account='foreign-account';
  assert.equal(request.scope.account,original.account);
  return page(original,[row(original)]);
 }});
 assert.equal(result.state,'EXHAUSTED');
 assert.deepEqual(result.scope,original);
 assert.deepEqual(result.records[0].scope,original);
});
test('deadline aborts hung first page and never claims empty history',async()=>{
 let signal;
 const result=await collectPublishingHistory({scope,from,to,pageTimeoutMs:25,readPage:async request=>{
  signal=request.signal;
  return new Promise(()=>{});
 }});
 assert.equal(result.state,'UNKNOWN');
 assert.equal(result.reason,'reader_timeout');
 assert.equal(result.pages,0);
 assert.equal(signal.aborted,true);
});
test('deadline retains validated pages without admitting late records',async()=>{
 let calls=0,signal,finish;
 const result=await collectPublishingHistory({scope,from,to,pageTimeoutMs:25,readPage:async request=>{
  if(calls++===0)return page(scope,[row()],'next');
  signal=request.signal;
  return new Promise(resolve=>{finish=resolve;});
 }});
 assert.equal(result.state,'PARTIAL');assert.equal(result.reason,'reader_timeout');assert.equal(result.pages,1);
 assert.equal(signal.aborted,true);
 finish(page(scope,[row(scope,'late')]));
 await Promise.resolve();
 assert.equal(result.records.length,1);
 assert.equal(result.records[0].externalId,'one');
});
test('invalid reader deadline rejects before any provider call',async()=>{
 let calls=0;
 await assert.rejects(collectPublishingHistory({scope,from,to,pageTimeoutMs:0,readPage:async()=>{calls++;return page(scope,[]);}}),/invalid scan bounds/);
 assert.equal(calls,0);
});

test('reconciliation validates stored observation metadata and record windows before matching',async()=>{
 const a=await scan(scope,[page(scope,[row()])]);
 for(const broken of [
  {...a,state:'VERIFIED'},
  {...a,providerCompleteness:'COMPLETE'},
  {...a,pages:0},
  {...a,reason:'arbitrary untrusted metadata'},
  {...a,from:a.to},
  {...a,records:[{...a.records[0],publishedAt:a.to}]},
  {...a,records:[{...a.records[0],observedAt:a.from}]},
  {...a,records:[{...a.records[0],evidenceRef:'https://example.invalid/?private=fixture'}]},
  {...a,records:[{...a.records[0],textHash:''}]},
  {...a,records:[{...a.records[0],textHash:123}],conflicts:['one']},
 ]) assert.throws(()=>reconcilePublishingHistory([broken]),/invalid|boundary/);
});
test('reconciliation outputs only normalized scope fields rather than extra receipt metadata',async()=>{
 const b={...scope,account:'second'};
 const a=await scan(scope,[page(scope,[row()])]);
 const other=await scan(b,[page(b,[row(b,'two')])]);
 a.scope.extra='private fixture';
 a.records[0].scope.extra='private fixture';
 const r=reconcilePublishingHistory([a,other]);
 assert.equal(r.candidateGroups.length,1);
 assert.ok(!JSON.stringify(r).includes('private fixture'));
 assert.deepEqual(r.coverage[0].scope,scope);
});
test('unknown zero-page receipt cannot supply match evidence',async()=>{
 const a=await scan(scope,[page(scope,[row()])]);
 assert.throws(()=>reconcilePublishingHistory([{...a,state:'UNKNOWN',pages:0,reason:'reader_or_validation_failure'}]),/invalid/);
});
