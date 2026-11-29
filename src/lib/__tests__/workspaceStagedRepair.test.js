import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { exactRepair, stageExactRepair } from '../../../public/control-room/staged-repair.mjs';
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