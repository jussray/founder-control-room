import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileHistoryExport } from './publishingHistoryExport.mjs';

const from='2026-01-01T00:00:00Z',to='2026-02-01T00:00:00Z';
const a={owner:'fixture-owner',provider:'export',platform:'linkedin',account:'a'};
const b={...a,platform:'facebook',account:'b'};
const c={...b,owner:'another-owner'};
const record=(externalId,text)=>({externalId,text,publishedAt:'2026-01-10T00:00:00Z',observedAt:'2026-02-02T00:00:00Z',evidenceRef:'fixture/'+externalId});
const dataset=(scope,records,exhausted=true)=>({scope,from,to,exhausted,records});
const bundle=(...datasets)=>({contract:'fcr/publishing-history-export@v1',datasets});
const phrase='Our team builds reliable publishing history for independent founders and preserves useful evidence across every account.';
test('imports a bounded normalized export with exact and near candidates without raw text',async()=>{
 const report=await reconcileHistoryExport(bundle(dataset(a,[record('1',phrase),record('2','Unrelated weather forecast for tomorrow morning')]),dataset(b,[record('3',phrase),record('4',phrase+' Today.')])),{authorizedScopes:[a,b]});
 assert.equal(report.reconciliation.candidateGroups.length,1);
 assert.equal(report.nearMatch.candidates.length,2);
 assert.equal(report.nearMatch.candidates[0].originalAuthor,'UNKNOWN');
 assert.equal(report.reconciliation.coverage[0].providerCompleteness,'UNKNOWN');
 assert.ok(!JSON.stringify(report).includes(phrase));
 assert.equal(report.authorizesPublication,false);
});
test('rejects any unauthorized scope before processing the bundle',async()=>{
 await assert.rejects(reconcileHistoryExport(bundle(dataset(a,[]),dataset(c,[])),{authorizedScopes:[a,b]}),/not authorized/);
});
test('reports incomplete export rather than claiming exhausted provider history',async()=>{
 const report=await reconcileHistoryExport(bundle(dataset(a,[record('1',phrase)],false)),{authorizedScopes:[a]});
 assert.equal(report.reconciliation.coverage[0].state,'PARTIAL');
 assert.equal(report.reconciliation.coverage[0].providerCompleteness,'UNKNOWN');
});
test('does not compare different owners or identical external identity across repeated scans',async()=>{
 const report=await reconcileHistoryExport(bundle(dataset(a,[record('1',phrase)]),dataset(a,[record('1',phrase)]),dataset(c,[record('2',phrase+' Today.')])),{authorizedScopes:[a,c]});
 assert.equal(report.nearMatch.candidates.length,0);
});
test('quarantines conflicting records across scans before near matching',async()=>{
 const report=await reconcileHistoryExport(bundle(dataset(a,[record('1',phrase)]),dataset(a,[record('1','changed text')]),dataset(b,[record('3',phrase+' Today.')])),{authorizedScopes:[a,b]});
 assert.equal(report.reconciliation.conflictCount,1);assert.equal(report.nearMatch.candidates.length,0);
});
test('invalid record fields do not contribute near candidates',async()=>{
 const report=await reconcileHistoryExport(bundle(dataset(a,[{...record('1',phrase),publishedAt:to}]),dataset(b,[record('2',phrase+' Today.')])),{authorizedScopes:[a,b]});
 assert.equal(report.reconciliation.coverage[0].state,'UNKNOWN');assert.equal(report.nearMatch.candidates.length,0);
});
test('near matching is bounded and reports a skipped comparison explicitly',async()=>{
 const rows=Array.from({length:501},(_,i)=>record('id'+i,phrase+' '+i));
 const report=await reconcileHistoryExport(bundle(dataset(a,rows)),{authorizedScopes:[a]});
 assert.equal(report.nearMatch.state,'BLOCKED_RECORD_LIMIT');assert.equal(report.nearMatch.candidates.length,0);
});
test('rejects malformed authorization and oversized input',async()=>{
 await assert.rejects(reconcileHistoryExport(bundle(dataset(a,[])),{}),/authorization/);
 await assert.rejects(reconcileHistoryExport(bundle(dataset(a,Array.from({length:10001},(_,i)=>record('x'+i,phrase)))),{authorizedScopes:[a]}),/record limit/);
});
