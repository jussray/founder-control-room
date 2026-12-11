import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizeFounderHistoryCoverage} from '../../src/lib/founderContentHistoryCoverage.ts';
const row=(overrides={})=>({founderUserId:'fixture-owner',provider:'linkedin',platform:'linkedin',accountId:'private-account',externalPostId:'private-post',status:'posted',providerWriteState:'verified_published',postedAt:'2026-01-10T00:00:00Z',permalink:'https://example.com/private-post',contentHash:'a'.repeat(64),publicPayload:{draft_text:'private fixture text'},...overrides});
test('summarizes distinct receipt-backed ledger rows without exposing account, post or content identifiers',()=>{
 const a=row(),b=row({provider:'facebook',platform:'facebook',accountId:'other-account',externalPostId:'other-post'});
 const r=summarizeFounderHistoryCoverage('fixture-owner',[a,a,b],200);
 assert.equal(r.uniqueReceiptIdentities,2);assert.equal(r.repeatedReceiptRows,1);assert.equal(r.payloadHashMatchCandidateGroups,1);
 assert.equal(r.providerCompleteness,'UNKNOWN');assert.equal(r.externalPublicationVerification,'UNKNOWN');assert.equal(r.authorizesPublication,false);
 assert.ok(!JSON.stringify(r).includes('private-post'));assert.ok(!JSON.stringify(r).includes('private-account'));assert.ok(!JSON.stringify(r).includes('private fixture'));
});
test('rejects an unexpected owner rather than counting or leaking foreign rows',()=>{
 assert.throws(()=>summarizeFounderHistoryCoverage('fixture-owner',[row({founderUserId:'foreign-owner'})],200),/owner boundary/);
});
test('quarantines contradictory identity observations and invalid receipts',()=>{
 const r=summarizeFounderHistoryCoverage('fixture-owner',[row(),row({contentHash:'b'.repeat(64)}),row({externalPostId:'invalid',permalink:'http://example.com'}),row({externalPostId:'unknown',providerWriteState:'unknown'})],200);
 assert.equal(r.conflictingReceiptIdentities,1);assert.equal(r.uniqueReceiptIdentities,0);assert.equal(r.ineligibleRows,2);
});
test('empty and capped ledger samples never imply provider coverage',()=>{
 const empty=summarizeFounderHistoryCoverage('fixture-owner',[],200);assert.equal(empty.sampleState,'BELOW_LIMIT');assert.equal(empty.providerCompleteness,'UNKNOWN');
 const capped=summarizeFounderHistoryCoverage('fixture-owner',[row()],1);assert.equal(capped.sampleState,'AT_LIMIT');assert.equal(capped.providerCompleteness,'UNKNOWN');
 assert.throws(()=>summarizeFounderHistoryCoverage('fixture-owner',[row(),row()],1),/sample limit/);
});
