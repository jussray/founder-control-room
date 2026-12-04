import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { JPROMPTOS_DEMO, planJPromptOSDistribution } from '../jpromptosDistributionCampaign.js';
const sha = 'a'.repeat(40);
const source = {repository:'jussray/promptos',commitSha:sha,proofUrl:'https://github.com/jussray/promptos/commit/'+sha,visibility:'public'};
describe('JPromptOS distribution review adapter', () => {
  it('uses the public demo for all draft outreach and blocks publishing', () => {
    const x = planJPromptOSDistribution(source);
    expect(x.campaign.variants.map(v=>v.platform)).toEqual(['linkedin','facebook']);
    expect(x.campaign.variants.every(v=>v.copy.includes(JPROMPTOS_DEMO))).toBe(true);
    expect(x.partnerDrafts.every(d=>d.copy.startsWith('As promised: '+JPROMPTOS_DEMO))).toBe(true);
    expect(x.channels).toHaveLength(5);
    expect(x.state).toBe('HOLD_PENDING_HISTORY_AND_APPROVAL');
    expect(x.authority.canPublish).toBe(false);
    expect(x.authority.canSchedule).toBe(false);
    expect(x.authority.canMutateHubSpot).toBe(false);
    expect(x.receipt.contract).toBe('fcr/jpromptos-distribution-review@v1');
    expect(x.receipt.semanticStatus).toBe('UNVERIFIED');
    expect(x.receipt.reviewHash).toMatch(/^[a-f0-9]{64}$/);
    expect(x.receipt.authorizing).toBe(false);
    expect(x.receipt.reviewHash).toBe(planJPromptOSDistribution(source).receipt.reviewHash);
    expect(x.receipt.reviewHash).not.toBe(planJPromptOSDistribution({...source,commitSha:'b'.repeat(40),proofUrl:'https://github.com/jussray/promptos/commit/'+'b'.repeat(40)}).receipt.reviewHash);
  });
  it('inherits the repeat-post hold', () => {
    const x = planJPromptOSDistribution(source,[{thesis:'Explore reusable AI instructions through a free preview',publicPostUrl:'https://www.linkedin.com/posts/synthetic'}]);
    expect(x.state).toBe('HOLD_REPETITIVE_ANGLE');
    expect(x.authority.canPublish).toBe(false);
  });
  it('holds caller-supplied semantic candidates without release authority', () => {
    const history=[{thesis:'Try repeatable AI workflows at no cost',publicPostUrl:'https://example.org/post/1'}];
    const hash=(v:string)=>createHash('sha256').update(v).digest('hex');
    const x=planJPromptOSDistribution(source,history,{
      model:'synthetic-test',candidate:{thesisSha256:hash('Explore reusable AI instructions through a free preview'),vector:[1,0]},
      prior:[{publicPostUrl:history[0].publicPostUrl,thesisSha256:hash(history[0].thesis),vector:[1,0]}],
    });
    expect(x.state).toBe('HOLD_SEMANTIC_CANDIDATE');
    expect(x.receipt.semanticStatus).toBe('ADVISORY_MATCH');
    expect(x.receipt.packageHash).toMatch(/^[a-f0-9]{64}$/);
    expect(x.authority.canPublish).toBe(false);
  });
  it('rejects private source evidence', () => {
    expect(()=>planJPromptOSDistribution({...source,visibility:'private'})).toThrow(/public source/);
  });
});
