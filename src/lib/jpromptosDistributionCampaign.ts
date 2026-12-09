import { createHash } from 'node:crypto';
import { reviewJPromptOSSemanticFreshness } from './jpromptosSemanticFreshness.js';
import { planFounderSignalCampaign } from './founderSignalCampaignPlanner.js';

export const JPROMPTOS_DEMO = 'https://tpromptos.foundercontrolroom.org/?utm_source=chatgpt.com';

/** Public-safe, review-only campaign. No contacts, provider calls or publishing rights.
 * Source and recent post records must be supplied by the authorized caller.
 */
export function planJPromptOSDistribution(source: unknown, recentPosts: unknown = [], semanticEvidence?: unknown) {
  const campaign = planFounderSignalCampaign({
    source,
    recentPosts,
    strategy: {
      intent: 'offer',
      audience: 'AI builders, educators, and software distribution teams',
      observation: 'Reusable AI instructions can reduce repeated prompt-writing work.',
      fact: 'JPromptOS is a free starter experience for PromptOS with optional anonymous metadata sharing off by default.',
      audienceValue: 'Explore the preview and evaluate fit for structured AI instruction workflows.',
      truthBoundary: 'Preview availability does not prove adoption, integration readiness or commercial outcomes.',
      callToAction: 'Explore the free preview: ' + JPROMPTOS_DEMO,
      thesis: 'Explore reusable AI instructions through a free preview',
    },
    topics: ['PromptOS', 'AIWorkflows', 'PromptEngineering'],
    platforms: ['linkedin', 'facebook'],
    mediaPreference: 'none',
  });
  const channels = [
    { channel: 'linkedin', purpose: 'Technical evaluation and distribution conversations' },
    { channel: 'facebook', purpose: 'Public preview feedback' },
    { channel: 'product-hunt', purpose: 'Product discovery; verify submission requirements' },
    { channel: 'indie-hackers', purpose: 'Builder feedback; verify community rules' },
    { channel: 'ai-tinkerers', purpose: 'Demo feedback; verify local event requirements' },
  ];
  const draft = (purpose: string) => 'As promised: ' + JPROMPTOS_DEMO + '\n\nJPromptOS is a free starter experience for PromptOS. ' + purpose;
  const semanticReview = reviewJPromptOSSemanticFreshness(campaign.thesis,recentPosts,semanticEvidence);
  const partnerDrafts = [
    { audience: 'technical-evaluator', copy: draft('I would value your technical feedback on reusable AI instruction workflows.') },
    { audience: 'distribution-partner', copy: draft('I would like to explore product fit and distribution opportunities. Commercial terms are not established.') },
    { audience: 'educator', copy: draft('I would value feedback on whether this preview is useful for teaching structured AI instructions.') },
  ];
  const state = campaign.operationalState !== 'FOUNDER_REVIEW_ONLY' ? campaign.operationalState
    : semanticReview.status === 'ADVISORY_MATCH' ? 'HOLD_SEMANTIC_CANDIDATE' : 'HOLD_PENDING_HISTORY_AND_APPROVAL';
  const identity = {
    contract: 'fcr/jpromptos-distribution-review@v1',
    source: campaign.source,
    state,
    semanticStatus: semanticReview.status,
    authorizing: false,
    canPublish: false,
    campaignHash: createHash('sha256').update(JSON.stringify(campaign)).digest('hex'),
    packageHash: createHash('sha256').update(JSON.stringify({campaign,channels,partnerDrafts,semanticReview})).digest('hex'),
  } as const;
  const receipt = { ...identity, reviewHash: createHash('sha256').update(JSON.stringify(identity)).digest('hex') };
  return {
    campaign,
    receipt,
    channels,
    partnerDrafts,
    semanticReview,
    state,
    requires: ['Check authorized contact and publication history', 'Verify source and live preview', 'Review each final draft and destination', 'Obtain explicit current founder approval', 'Record native delivery proof only after authorized publication'],
    authority: campaign.authority,
  } as const;
}
