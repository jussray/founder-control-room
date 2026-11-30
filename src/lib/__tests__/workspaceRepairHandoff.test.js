import { describe, it, expect } from 'vitest';
import { scanAndReserveRepair } from '../../../public/control-room/repair-handoff.mjs';
const P = '10000000-0000-4000-8000-000000000001';
const R = '20000000-0000-4000-8000-000000000001';
const F = '30000000-0000-4000-8000-000000000001';
const M = '40000000-0000-4000-8000-000000000001';
const HEAD = 'a'.repeat(40);
function fixture(status = 'failed') {
  return {
    scan: { project:'sample', runId:R, inspection:{ commitSha:HEAD, overallStatus:status } },
    detail: { project:{ slug:'sample', id:P }, latestRun:{ id:R, commit_sha:HEAD, signature_verified:true, overall_status:status }, findings:[{ id:F, project_id:P, verification_run_id:R, status:'open', mission_id:null }] },
    receipt: { authority:'proposal_only', mutationAuthorized:false, created:true, mission:{ id:M, project_id:P }, findings:[{ id:F, mission_id:M }] },
  };
}
function mockRequest(f, calls) {
  return async (path, options) => {
    calls.push({path, options});
    if (path.endsWith('/scan')) return f.scan;
    if (path.endsWith('/propose-mission')) return f.receipt;
    return f.detail;
  };
}
describe('verified repair mission handoff', () => {
  it('scans, reads back the exact run, and reserves only its open findings', async () => {
    const f=fixture(); const calls=[];
    const result=await scanAndReserveRepair(mockRequest(f,calls),'sample');
    expect(result).toMatchObject({ state:'proposal_reserved', missionId:M, runId:R, commitSha:HEAD, mutationAuthorized:false });
    expect(calls.map(x=>x.path)).toEqual(['/projects/sample/verification/scan','/projects/sample/verification','/projects/sample/verification/propose-mission']);
    expect(JSON.parse(calls[2].options.body)).toEqual({findingIds:[F]});
  });
  it('does not propose a repair for a passing inspection', async () => {
    const calls=[]; expect((await scanAndReserveRepair(mockRequest(fixture('passed'),calls),'sample')).state).toBe('no_repair_required'); expect(calls).toHaveLength(2);
  });
  it('rejects stale and unsigned evidence before reservation', async () => {
    for (const change of [r=>{r.id=M},r=>{r.signature_verified=false},r=>{r.commit_sha='b'.repeat(40)}]) {
      const f=fixture(), calls=[]; change(f.detail.latestRun);
      await expect(scanAndReserveRepair(mockRequest(f,calls),'sample')).rejects.toThrow(/does not match/);
      expect(calls).toHaveLength(2);
    }
  });
  it('rejects findings from another project', async () => {
    const f=fixture(), calls=[]; f.detail.findings[0].project_id=M;
    await expect(scanAndReserveRepair(mockRequest(f,calls),'sample')).rejects.toThrow(/bounded/); expect(calls).toHaveLength(2);
  });
  it('ignores assigned or older-run findings without creating a proposal', async () => {
    const f=fixture(), calls=[]; f.detail.findings[0].mission_id=M; f.detail.findings.push({...f.detail.findings[0],mission_id:null,verification_run_id:M});
    expect((await scanAndReserveRepair(mockRequest(f,calls),'sample')).state).toBe('no_unassigned_findings'); expect(calls).toHaveLength(2);
  });
  it('rejects a selection change before reservation', async () => {
    const f=fixture(), calls=[]; await expect(scanAndReserveRepair(mockRequest(f,calls),'sample',()=>calls.length===0)).rejects.toThrow(/selection changed/); expect(calls).toHaveLength(2);
  });
  it('does not accept a false execution grant or invalid receipt', async () => {
    const f=fixture(), calls=[]; f.receipt.mutationAuthorized=true;
    await expect(scanAndReserveRepair(mockRequest(f,calls),'sample')).rejects.toThrow(/not verified/); expect(calls).toHaveLength(3);
  });
  it('does not invent success after server denial', async () => {
    await expect(scanAndReserveRepair(async()=>{throw new Error('Unauthorized')},'sample')).rejects.toThrow('Unauthorized');
  });
});
