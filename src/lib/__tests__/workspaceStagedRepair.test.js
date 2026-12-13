import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { exactRepair, stageExactRepair, verifyRepairCommit } from '../../../public/control-room/staged-repair.mjs';
const sample = {repository:'owner/repo',branch:'mission/repair',sourceSha:'a'.repeat(40),path:'src/example.ts',content:'const value = false;',find:'false',replacement:'true'};
describe('local exact repair staging', () => {
  it('creates edited bytes and exact fingerprints with no write authority', async () => {
    const result = await stageExactRepair(sample);
    const hash = s => createHash('sha256').update(s).digest('hex');
    expect(result.changes).toEqual([{path:sample.path,content:'const value = true;'}]);
    expect(result.stagedWorkspaceReceipt).toMatchObject({repository:sample.repository,branch:sample.branch,sourceSha:sample.sourceSha,externalExecutionAllowed:false,sourceBranchWrites:false,changes:[{path:sample.path,beforeSha256:hash(sample.content),afterSha256:hash('const value = true;')}]});
  });
  it('rejects stale or ambiguous source matches, unsafe paths and default branches', () => {
    for (const change of [{find:'missing'},{content:'false false'},{replacement:'false'},{replacement:''},{branch:'main'},{path:'src/.env'},{path:'src/../a.ts'},{sourceSha:'0'.repeat(40)}]) expect(() => exactRepair({...sample,...change})).toThrow();
  });
  it('preserves replacement metacharacters literally', () => {
    expect(exactRepair({...sample,replacement:'$&'}).edited).toBe('const value = $&;');
  });
});
describe('independent repair commit readback', () => {
  const selection = {slug:'sample',branch:'mission/repair',sourceSha:'a'.repeat(40)};
  const candidate = {changes:[{path:'src/example.ts',content:'corrected'}]};
  const commitSha='b'.repeat(40);
  const response={ok:true,branch:selection.branch,commitSha};
  const file={ref:commitSha,path:'src/example.ts',content:'corrected'};
  it('reads immutable committed bytes and does not claim tests or deployment',async()=>{
    const calls=[];
    const proof=await verifyRepairCommit(async path=>{calls.push(path);return file},selection,candidate,response);
    expect(calls).toEqual(['/projects/sample/file?path=src%2Fexample.ts&ref='+commitSha]);
    expect(proof).toMatchObject({sourceReadback:'verified_exact_commit',tests:'not_verified',deployment:'not_verified'});
  });
  it('rejects wrong branch, stale SHA, failed receipt, and mismatched file content',async()=>{
    for(const r of [{...response,branch:'main'},{...response,commitSha:selection.sourceSha},{...response,commitSha:'0'.repeat(40)},{...response,ok:false}]) await expect(verifyRepairCommit(async()=>file,selection,candidate,r)).rejects.toThrow();
    for(const d of [{...file,ref:selection.sourceSha},{...file,path:'src/other.ts'},{...file,content:'wrong'}]) await expect(verifyRepairCommit(async()=>d,selection,candidate,response)).rejects.toThrow();
  });
  it('accepts a valid idempotent replay and retains the pin warning',async()=>{
    const proof=await verifyRepairCommit(async()=>file,selection,candidate,{idempotent:true,result:{branch:selection.branch,commitSha},warning:'pin failed'});
    expect(proof.missionPin).toBe('warning');
  });
});
