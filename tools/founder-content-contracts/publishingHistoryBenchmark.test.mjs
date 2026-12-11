import { test } from 'node:test';
import assert from 'node:assert/strict';
import { benchmarkHistoryExport } from './publishingHistoryBenchmark.mjs';
const scope={owner:'fixture-owner',provider:'export',platform:'linkedin',account:'personal'};
const other={...scope,platform:'facebook',account:'page'};
const phrase='Our team builds reliable publishing history for independent founders and preserves useful evidence across every account.';
const post=(externalId,text)=>({externalId,text,publishedAt:'2026-01-10T00:00:00Z',observedAt:'2026-02-02T00:00:00Z',evidenceRef:'fixture/'+externalId});
const dataset=(s,records,exhausted=true)=>({scope:s,from:'2026-01-01T00:00:00Z',to:'2026-02-01T00:00:00Z',exhausted,records});
const left=[post('a',phrase),post('b','The spring garden will offer fresh vegetables and native flowers to visitors during the annual community festival.'),post('c','We finished the software release and archived the build evidence.'),post('d','The local library opens at nine in the morning.')];
const right=[post('a',phrase),post('b',left[1].text+' Today.'),post('c','The application shipped; supporting logs have been retained.'),post('d','A new recipe uses potatoes and carrots.')];
const bundle={contract:'fcr/publishing-history-export@v1',datasets:[dataset(scope,left),dataset(other,right)]};
const pair=(externalId,label)=>({left:{scope,externalId},right:{scope:other,externalId},label});
const labels=[pair('a','MATCH'),pair('b','DISTINCT'),pair('c','MATCH'),pair('d','DISTINCT')];
const run=(b=bundle,l=labels)=>benchmarkHistoryExport({bundle:b,labels:l,owner:scope.owner,authorizedScopes:[scope,other]});
test('measures labeled exact and lexical candidate errors without leaking identities or text',async()=>{
 const r=await run();
 assert.equal(r.status,'EVALUATED');assert.deepEqual(r.counts,{truePositive:1,falsePositive:1,falseNegative:1,trueNegative:1});
 assert.equal(r.precision,0.5);assert.equal(r.recall,0.5);assert.equal(r.f1,0.5);
 assert.equal(r.labelProvenance,'CALLER_SUPPLIED_NOT_INDEPENDENTLY_VERIFIED');
 assert.equal(r.providerCompleteness,'UNKNOWN');assert.equal(r.productionAccuracy,'UNKNOWN');
 assert.equal(r.evaluationScope,'LABELED_PAIRS_ONLY');assert.equal(r.authorizesPublication,false);
 assert.ok(!JSON.stringify(r).includes(phrase));assert.ok(!JSON.stringify(r).includes('fixture-owner'));
});
test('rejects reversed duplicate labels rather than counting a pair twice',async()=>{
 await assert.rejects(run(bundle,[labels[0],{left:labels[0].right,right:labels[0].left,label:'DISTINCT'}]),/duplicate label/);
});
test('missing labeled record is not a negative prediction',async()=>{
 await assert.rejects(run(bundle,[pair('not-observed','MATCH')]),/unknown labeled record/);
});
test('partial and conflicting records cannot produce a benchmark score',async()=>{
 const partial={...bundle,datasets:[dataset(scope,left,false),bundle.datasets[1]]};
 const r=await run(partial);assert.equal(r.status,'BLOCKED_INCOMPLETE_INPUT');assert.equal(r.precision,null);assert.equal(r.recall,null);
 const conflict={...bundle,datasets:[dataset(scope,[...left,post('a','changed')]),bundle.datasets[1]]};
 assert.equal((await run(conflict)).status,'BLOCKED_INCOMPLETE_INPUT');
});
test('undefined ratios remain null, not invented zero or perfect accuracy',async()=>{
 const r=await run(bundle,[labels[3]]);assert.equal(r.counts.trueNegative,1);assert.equal(r.precision,null);assert.equal(r.recall,null);assert.equal(r.f1,null);
});
test('rejects cross-owner authorization, self-pairs and invalid labels',async()=>{
 await assert.rejects(benchmarkHistoryExport({bundle,labels,owner:scope.owner,authorizedScopes:[scope,{...other,owner:'foreign'}]}),/owner scope/);
 await assert.rejects(run(bundle,[{left:labels[0].left,right:labels[0].left,label:'MATCH'}]),/distinct records/);
 await assert.rejects(run(bundle,[pair('a','UNKNOWN')]),/invalid label/);
});
