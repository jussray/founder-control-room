import express, { type Request, type Response, type NextFunction } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildCodexProposal } from '../../../review/codexRepairProposal.js';

const { from, providerForProject, readFinding, readArtifact, reserve, insert, insertEvent, readEvent } = vi.hoisted(() => ({
  from: vi.fn(), providerForProject: vi.fn(), readFinding: vi.fn(), readArtifact: vi.fn(), reserve: vi.fn(), insert: vi.fn(), insertEvent: vi.fn(), readEvent: vi.fn(),
}));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { from, rpc: reserve } }));
vi.mock('../../../providers/providerFactory.js', () => ({ providerForProject }));
vi.mock('../../../services/repositoryEvidenceStore.js', () => ({
  persistActiveInspection: vi.fn(), persistRepositoryPacket: vi.fn(),
}));
vi.mock('../../../services/repositoryVerification.js', () => ({ inspectRepositoryManifest: vi.fn() }));
vi.mock('../../middleware/requireFounder.js', () => ({
  requireFounder: (req: Request & { founder?: { email: string; userId: string } }, _res: Response, next: NextFunction) => {
    req.founder = { email: 'founder@example.invalid', userId: 'fixture-founder' };
    next();
  },
}));
import { repositoryVerificationRouter } from '../repositoryVerification.js';

const id = '10000000-0000-4000-8000-000000000001';
const subject = { pullRequest: 12, reviewId: 34, commentId: 56, baseSha: 'a'.repeat(40), headSha: 'b'.repeat(40) };
function app() {
  const server = express();
  server.use(express.json());
  server.use('/projects', repositoryVerificationRouter);
  return server;
}
function configure(slug: string, repository: string) {
  const project = { id, slug, repo_provider: 'github', repo_identifier: repository };
  const finding = { ...subject, repository, headRef: 'fix/fixture', recurrenceFingerprint: 'sha256:' + 'c'.repeat(64) };
  const proposal = buildCodexProposal(id, finding);
  providerForProject.mockReturnValue({ readCodexReviewFinding: readFinding, readCodexRepairArtifact: readArtifact });
  readFinding.mockImplementation(async (key: string) => {
    if (key !== slug) throw new Error('unmapped provider project');
    return finding;
  });
  reserve.mockResolvedValue({ data: { mission_id: proposal.id, created: true }, error: null });
  insert.mockResolvedValue({ error: null });
  insertEvent.mockResolvedValue({error:null});
  readEvent.mockImplementation(async ()=>({data:{id:'receipt-1',...insertEvent.mock.calls[0]?.[0]},error:null}));
  from.mockImplementation((table: string) => {
    const filters: Record<string, unknown> = {};
    const chain = {
      select: () => chain,
      eq: (key: string, value: unknown) => { filters[key] = value; return chain; },
      contains: () => chain,
      neq: () => chain,
      limit: async () => { expect(filters.project_id).toBe(id); return { data: [], error: null }; },
      insert: table==='project_events'?insertEvent:insert,
      maybeSingle: async () => {
        if (table === 'projects') {
          expect(filters.slug).toBe(slug);
          return { data: project, error: null };
        }
        if(table==='project_events'){
          expect(filters.project_id).toBe(id);
          expect(filters.source_event_id).toBe('codex-council-prepared:'+proposal.id+':123');
          return readEvent();
        }
        expect(table).toBe('missions');
        expect(filters.project_id).toBe(id);
        expect(filters.id).toBe(proposal.id);
        return { data: proposal, error: null };
      },
    };
    return chain;
  });
  return { finding, proposal };
}
beforeEach(() => vi.resetAllMocks());
describe('Codex project routing and proposal persistence', () => {
  it('uses a mapped non-FCR slug for provider reads and the database UUID for mission writes', async () => {
    const { proposal } = configure('story-fixture', 'fixture/story');
    const response = await request(app()).post('/projects/story-fixture/verification/codex-propose-mission').send(subject);
    expect(response.status).toBe(201);
    expect(readFinding).toHaveBeenCalledWith('story-fixture', subject);
    expect(reserve).toHaveBeenCalledWith('reserve_codex_review_proposal', { p_proposal: proposal, p_requested_by_user_id: 'fixture-founder' });
    expect(insert).not.toHaveBeenCalled();
    expect(response.body).toMatchObject({ missionId: proposal.id, authority: 'proposal_only', mutationAuthorized: false });
  });
  it('preserves the project UUID and exact proposal identity on an identical replay', async () => {
    const { proposal } = configure('story-fixture', 'fixture/story');
    reserve.mockResolvedValue({ data: { mission_id: proposal.id, created: false }, error: null });
    const response = await request(app()).post('/projects/story-fixture/verification/codex-propose-mission').send(subject);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ missionId: proposal.id, created: false, mutationAuthorized: false });
  });
  it('fails closed without the atomic reservation or receipt and does not fall back to inserts', async () => {
    configure('story-fixture', 'fixture/story');
    const submit = () => request(app()).post('/projects/story-fixture/verification/codex-propose-mission').send(subject);
    reserve.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } });
    expect((await submit()).status).toBe(503);
    reserve.mockResolvedValueOnce({ data: null, error: { code: '40001' } });
    expect((await submit()).status).toBe(409);
    reserve.mockResolvedValueOnce({ data: { mission_id: 'incorrect', created: true }, error: null });
    expect((await submit()).status).toBe(503);
    expect(insert).not.toHaveBeenCalled();
  });
  it('refuses an observation from a different repository before mission insertion', async () => {
    const { finding } = configure('story-fixture', 'fixture/story');
    readFinding.mockResolvedValue({ ...finding, repository: 'fixture/other' });
    const response = await request(app()).post('/projects/story-fixture/verification/codex-propose-mission').send(subject);
    expect(response.status).toBe(409);
    expect(reserve).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });
  it('uses the registered FCR slug for every Council read and does not execute Council', async () => {
    const { finding, proposal } = configure('founder-control-room', 'jussray/founder-control-room');
    const witness = { runId: 123, artifactId: 456, artifactDigest: 'sha256:' + 'd'.repeat(64), artifactName: ['codex-review-verified-handoff', subject.headSha, subject.pullRequest, subject.reviewId, subject.commentId, 123, 1].join('-'), runHeadSha: subject.baseSha, runAttempt: 1, source: 'github_actions_metadata', artifactBytesVerified: false, archiveVerificationJobPassed: true, focusedRegressionIndependentlyVerified: false, authorizesMerge: false, authorizesDeploy: false };
    readArtifact.mockImplementation(async (key: string) => {
      if (key !== 'founder-control-room') throw new Error('unmapped provider project');
      return witness;
    });
    const response = await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({ ...subject, runId: 123 });
    expect(response.status).toBe(200);
    expect(readFinding.mock.calls).toEqual([['founder-control-room', subject], ['founder-control-room', subject]]);
    expect(readArtifact).toHaveBeenCalledWith('founder-control-room', finding, 123);
    expect(response.body).toMatchObject({ missionId: proposal.id, executionState: 'PREPARED_NOT_SENT', authorizesMerge: false, authorizesDeploy: false,receiptId:'receipt-1',receiptPersisted:true,receiptCreated:true });
    expect(insert).not.toHaveBeenCalled();
    expect(insertEvent).toHaveBeenCalledWith(expect.objectContaining({event_type:'codex_council_prepared',decision:'HOLD',metadata:expect.objectContaining({artifactBytesVerified:false,councilApproved:false,executiveApproved:false})}));
    insertEvent.mockResolvedValue({error:{code:'23505'}});
    const replay=await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({...subject,runId:123});
    expect(replay.status).toBe(200);
    expect(replay.body).toMatchObject({receiptId:'receipt-1',receiptPersisted:true,receiptCreated:false});
    insertEvent.mockResolvedValue({error:{code:'50000'}});
    const failed=await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({...subject,runId:123});
    expect(failed.status).toBe(503);
    insertEvent.mockResolvedValue({error:{code:'23505'}});
    readEvent.mockResolvedValue({data:{id:'receipt-1',event_type:'codex_council_prepared',decision:'HOLD',metadata:{councilApproved:true}},error:null});
    const conflict=await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({...subject,runId:123});
    expect(conflict.status).toBe(409);
    readArtifact.mockResolvedValue({...witness,runId:124});
    insertEvent.mockClear();
    const wrongRun=await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({...subject,runId:123});
    expect(wrongRun.status).toBe(503);
    expect(insertEvent).not.toHaveBeenCalled();
  });
  it('blocks a mismatched repository before reading Council artifact evidence', async () => {
    const { finding } = configure('founder-control-room', 'jussray/founder-control-room');
    readFinding.mockResolvedValue({ ...finding, repository: 'fixture/other' });
    const response = await request(app()).post('/projects/founder-control-room/verification/codex-prepare-council').send({ ...subject, runId: 123 });
    expect(response.status).toBe(409);
    expect(readArtifact).not.toHaveBeenCalled();
  });
});
