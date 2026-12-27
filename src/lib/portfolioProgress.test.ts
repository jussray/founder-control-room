import {describe,it,expect} from 'vitest';
import {readProgressScope,summarizePortfolioProgress} from './portfolioProgress.js';
const now=Date.parse('2026-12-26T05:00:00Z');
const project=(id='p1',repo_identifier='jussray/alpha')=>({id,repo_provider:'github',repo_identifier,verification_cadence_minutes:15});
const row=(overrides:Record<string,unknown>={})=>({project_id:'p1',repository_provider:'github',repository_identifier:'jussray/alpha',source:'active_scan',branch:'main',commit_sha:'a'.repeat(40),manifest_hash:'b'.repeat(64),overall_status:'passed',signature_verified:true,runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:true,effective_status:'passed',unresolved_finding_count:0},scanned_at:'2026-12-26T04:56:00Z',received_at:'2026-12-26T04:57:00Z',...overrides});
describe('portfolio progress observed scope',()=>{
 it('uses complete distinct registered scope, excludes restricted ops without exposing IDs',()=>{
  const scope=readProgressScope([project(),project('p2','jussray/beta'),project('restricted','JussRay/JBH-private')],3);
  const result=summarizePortfolioProgress(scope,[row()],1,now);
  expect(result.registered).toBe(2);expect(result.audit).toMatchObject({freshRecorded:1,activeScanObserved:1,activeScanPassed:1,activeScanAttention:0,authenticatedPackets:0,unknown:1,skipped:null});
  expect(result.completePortfolioInventory).toBe(false);expect(result.releaseAuthority).toBe(false);expect(result.exactMainCi).toEqual({state:'unknown',passed:null,failed:null,skipped:null,pending:null});
  expect(result.deployment.verified).toBeNull();expect(result.runtime.verified).toBeNull();expect(JSON.stringify(result)).not.toMatch(/jussray|p1|restricted|aaaa/);
 });
 it('rejects incomplete/ambiguous/malformed scope rather than inflate denominators',()=>{
  for(const [rows,count] of [[[project()],2],[[project(),project('p2','JussRay/Alpha')],2],[[project('p1','unbound')],1],[[project()],null]] as const)expect(()=>readProgressScope(rows,count)).toThrow();
 });
 it('unverified/stale/source mismatch/preview/malformed receipt never fills bar',()=>{
  const scope=readProgressScope([project()],1);
  for(const bad of [{signature_verified:'true'},{signature_verified:false},{scanned_at:'2026-12-25T04:00:00Z'},{received_at:'2026-12-26T05:01:00Z'},{repository_identifier:'jussray/other'},{runner:{mode:'preview_branch_manual'}},{commit_sha:'main'},{manifest_hash:'unknown'},{overall_status:'skipped'},{source:['runner']},{runner:null},{runner:{mode:['preview_branch_manual']}},{branch:' '}]){
    const result=summarizePortfolioProgress(scope,[row(bad)],1,now);
    expect(result.audit.freshRecorded).toBe(0);expect(result.audit.unknown).toBe(1);expect(result.audit.skipped).toBeNull();
  }
 });
 it('fresh failed audit is observed coverage, not green; latest blocks old receipt',()=>{
  const scope=readProgressScope([project()],1);
  const failed=summarizePortfolioProgress(scope,[row({overall_status:'failed',runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'failed',resolution_complete:true,effective_status:'failed',unresolved_finding_count:1}}),row({received_at:'2026-12-26T04:56:00Z'})],2,now);
  expect(failed.audit).toMatchObject({freshRecorded:1,activeScanPassed:0,activeScanAttention:1,unknown:0});
  const duplicate=summarizePortfolioProgress(scope,[row(),row({overall_status:'failed'})],2,now);
  expect(duplicate.audit.unknown).toBe(1);
 });
 it('distinguishes active provider scan from authenticated inbound packet and incomplete finalization',()=>{
  const scope=readProgressScope([project(),project('p2','jussray/beta'),project('p3','jussray/gamma')],3);
  const inbound=row({project_id:'p2',repository_identifier:'jussray/beta',source:'repo_ping',delivery_id:'fixture-delivery',overall_status:'warning',runner:{provider:'github-actions',runId:'fixture-run'}});
  const incomplete=row({project_id:'p3',repository_identifier:'jussray/gamma',overall_status:'warning',runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:false}});
  const result=summarizePortfolioProgress(scope,[row(),inbound,incomplete],3,now);
  expect(result.audit).toMatchObject({freshRecorded:3,activeScanObserved:2,activeScanPassed:1,activeScanAttention:1,activeScanPendingFinalization:1,authenticatedPackets:1,packetWarning:1,packetFailed:0,unknown:0});
  const one=readProgressScope([project()],1);
  for(const bad of [{source:'runner'},{source:'repo_ping',delivery_id:'valid',runner:{provider:'github-actions'},overall_status:'passed'},{source:'repo_ping',overall_status:'warning',runner:{provider:'github-actions'}},{source:'repo_ping',overall_status:'warning',delivery_id:'fixture',runner:{provider:'github',mode:'control-room-active-scan'}},{runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:false}},{runner:{provider:'github',mode:'control-room-active-scan',source_scan_status:'passed',resolution_complete:true,effective_status:'passed',unresolved_finding_count:2}}])expect(summarizePortfolioProgress(one,[row(bad)],1,now).audit.freshRecorded).toBe(0);
 });
 it('partial boundary, missing receipts, invalid order and out-of-scope rows fail closed',()=>{
  const scope=readProgressScope([project(),project('p2','jussray/beta')],2);
  expect(summarizePortfolioProgress(scope,[],0,now).audit).toMatchObject({freshRecorded:0,unknown:2});
  expect(summarizePortfolioProgress(scope,[row()],2,now).audit).toMatchObject({state:'partial',freshRecorded:0,unknown:2});
  expect(()=>summarizePortfolioProgress(scope,[row({project_id:'foreign'})],1,now)).toThrow();
  expect(()=>summarizePortfolioProgress(scope,[row({received_at:'2026-12-26T04:55:00Z'}),row()],2,now)).toThrow();
 });
});
