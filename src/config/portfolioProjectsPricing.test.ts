import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { projectPublicPortfolioPricing, type PortfolioPricingFeed as Feed } from './portfolioProjectsPricing.js';

const feedPath = fileURLToPath(new URL('../../config/portfolio-projects-pricing.json', import.meta.url));

async function readFeed(): Promise<Feed> {
  return JSON.parse(await readFile(feedPath, 'utf8')) as Feed;
}

describe('portfolio projects/pricing feed (FCR)', () => {
  it('feeds founder projects with honest price tags under activation HOLD', async () => {
    const feed = await readFeed();
    expect(feed.schema).toBe('juss/portfolio-projects-pricing@v1');
    expect(feed.activationHold).toBe(true);
    expect(feed.projects.length).toBeGreaterThanOrEqual(15);
    const slugs = feed.projects.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const project of feed.projects) {
      expect(project.gate.length, project.slug).toBeGreaterThan(0);
      expect(project.sellableInApp, project.slug).toBe(false);
      for (const price of project.pricing) {
        expect(feed.priceTags, `${project.slug} tag`).toContain(price.tag);
      }
    }
    expect(feed.servicesSpine.offers.map((o) => o.amountUsd)).toEqual([49, 149, 399]);
    expect(feed.servicesSpine.sellableInApp).toBe(false);
  });

  it('keeps non-canon prices non-live and founder/public views separated', async () => {
    const feed = await readFeed();
    const bySlug = (slug: string) => feed.projects.find((p) => p.slug === slug);
    expect(bySlug('founder-control-room')?.status).toBe('activation-hold');
    expect(bySlug('think-tank')?.pricing[0].tag).toBe('UNAPPROVED');
    expect(bySlug('promptos')?.pricing.find((p) => p.tag === 'UNDECIDED')?.amountUsd).toBeNull();
    expect(bySlug('truth-weaver')?.pricing[0].tag).toBe('NOT-FOR-SALE');
    expect(bySlug('juss-protect-me')?.status).toBe('enrollment-closed');
    expect(bySlug('juss-beautiful-hair')?.status).toBe('store-not-armed');
    expect(bySlug('talk2me')?.visibility).toBe('private');
    const pub = feed.projects.filter((p) => p.visibility === 'public');
    expect(pub.map((p) => p.slug)).not.toContain('talk2me');
    expect(pub.map((p) => p.slug)).not.toContain('jusspay');
    expect(feed.view.separation).toContain('Founder view never reaches public users');
  });
});

describe('merged #1409 review corrections', () => {
  it('requires separately verified family merchant isolation and founder-approved family offer', async () => {
    const feed = await readFeed();
    const bip = feed.projects.find(p => p.slug === 'sekret-bip')!;
    expect(bip.gate).toContain('Never charge teens for safety');
    expect(bip.gate).toContain('family merchant identity and isolation');
    expect(bip.gate).toContain('paid parent/family offer');
    expect(bip.gate).toContain('explicit founder approval');
    expect(bip.gate).toContain('no separate merchant is presumed verified');
    expect(bip.sellableInApp).toBe(false);
    expect(bip.pricing.find(p => p.amountUsd === 6.99)?.tag).toBe('SUGGESTED-NEW');
  });

  it('keeps the three SYNC experiences as distinct product records', async () => {
    const feed = await readFeed();
    for (const slug of ['sync-party', 'chat-sync', 'lovable-sync']) {
      const game = feed.projects.find(p => p.slug === slug)!;
      expect(game.commercialParent).toBeUndefined();
      expect(game.pricing.some(p => p.amountUsd === 2.99)).toBe(true);
      expect(game.sellableInApp).toBe(false);
    }
  });

  it('preserves founder-feed first-month canon while public live pricing stays manual-only', async () => {
    const feed = await readFeed();
    expect(feed.pricingPolicy.introductoryOffers).toBe('founder-approved-paid-first-month-planned');
    expect(feed.pricingPolicy.liveCheckoutEnabled).toBe(false);
    expect(feed.projects.find(p => p.slug === 'chief-ai')?.pricing.some(p => p.period === 'first-month' && p.amountUsd === 1)).toBe(true);
    expect(feed.projects.find(p => p.slug === 'founder-control-room')?.pricing.some(p => p.period === 'first-month' && p.amountUsd === 1)).toBe(true);
    expect(feed.projects.find(p => p.slug === 'promptos')?.pricing.some(p => p.period === 'first-month' && p.amountUsd === 1)).toBe(true);
    expect(feed.projects.find(p => p.slug === 'storyengine')?.pricing[0].offer).toContain('after $1 first month');
    const pub = projectPublicPortfolioPricing(feed);
    const prices = pub.flatMap(p => p.pricing);
    expect(prices.map(p => p.amountUsd)).toEqual([49, 149, 399]);
    expect(prices.every(p => p.manualQuoteOnly)).toBe(true);
    expect(pub.every(p => !('gate' in p) && !('status' in p) && !('sellableInApp' in p))).toBe(true);
    expect(pub.find(p => p.slug === 'juss-protect-me')?.pricing).toEqual([]);
    expect(pub.some(p => p.slug === 'talk2me')).toBe(false);
  });

  it('records the witnessed inquiry-only lead capture path without enabling checkout', async () => {
    const feed = await readFeed();
    expect(feed.servicesSpine.leadCapture).toMatchObject({
      verifiedAt: '2026-12-23',
      route: 'www.jussco.company/api/leads',
      worker: 'jussco-lead-receiver',
      database: 'jussco-leads',
      reviewStatus: 'pending_review',
      bookingsOrCharges: false,
    });
    expect(feed.projects.find(p => p.slug === 'juss-and-co-services')?.gate).toContain('nothing is booked or charged');
  });

  it('does not promote a malicious or stale EXISTING-CANON intro row into a public offer', async () => {
    const feed = await readFeed();
    feed.projects.find(p => p.slug === 'chief-ai')!.pricing.push({ offer: 'Chief first month', period: 'first-month', amountUsd: 1, tag: 'EXISTING-CANON' });
    feed.servicesSpine.offers.push({ offer: 'Quick Audit', period: 'one-time', amountUsd: 1, tag: 'EXISTING-CANON' });
    feed.servicesSpine.offers.push({ offer: 'Trial', period: 'first-month', amountUsd: 1, tag: 'EXISTING-CANON' });
    expect(projectPublicPortfolioPricing(feed).flatMap(p => p.pricing).map(p => p.amountUsd)).toEqual([49, 149, 399]);
    feed.pricingPolicy.introductoryOffers = 'unknown';
    expect(projectPublicPortfolioPricing(feed).flatMap(p => p.pricing)).toEqual([]);
  });
});

describe('latest owner pricing proposals remain separate from activation', () => {
  it('records the approved $15 monthly FCR proposal while preserving retired pricing history', async () => {
    const feed = await readFeed();
    const fcr = feed.projects.find(p => p.slug === 'founder-control-room')!;
    expect(fcr.pricing.filter(p => p.tag === 'OWNER-APPROVED-PROPOSAL')).toEqual([
      { amountUsd: 15, offer: 'FCR Pro monthly proposal (plus applicable tax)', period: 'month', tag: 'OWNER-APPROVED-PROPOSAL' },
    ]);
    for (const amount of [29, 79]) {
      expect(fcr.pricing.find(p => p.amountUsd === amount)?.tag).toBe('UNAPPROVED');
      expect(fcr.pricing.find(p => p.amountUsd === amount)?.offer).toContain('Historical');
    }
    expect(fcr.pricing.find(p => p.period === 'first-month' && p.amountUsd === 1)?.offer).toContain('Historical');
    expect(fcr.gate).toContain('Company paid first-month plan remains included');
    expect(fcr.gate).toContain('FCR Pro review terms document $1 first month then $15/month plus applicable tax');
    expect(fcr.gate).toContain('proposed terms are not final, purchase-ready or proof of payment');
    const terms = await readFile(new URL('../../public/terms.html', import.meta.url), 'utf8');
    expect(terms).toContain('First month: $1.00 USD plus applicable tax.');
    expect(terms).toContain('Then $15.00 USD per month');
    expect(terms).toContain('not yet available for purchase');
    expect(fcr.sellableInApp).toBe(false);
    expect(fcr.status).toBe('activation-hold');
    expect(feed.pricingPolicy.introductoryOffers).toBe('founder-approved-paid-first-month-planned');
    expect(feed.pricingPolicy.liveCheckoutEnabled).toBe(false);
    expect(projectPublicPortfolioPricing(feed).flatMap(p => p.pricing).map(p => p.amountUsd)).toEqual([49,149,399]);
  });

  it('retains historical premium suggestions without treating any game as a paid offer', async () => {
    const feed = await readFeed();
    for (const slug of ['sync-party', 'chat-sync', 'lovable-sync']) {
      const game = feed.projects.find(p => p.slug === slug)!;
      expect(game.pricing.find(p => p.amountUsd === 0 && p.period === 'free')?.tag).toBe('EXISTING-CANON');
      expect(game.pricing.find(p => p.amountUsd === 2.99)?.tag).toBe('UNAPPROVED');
      expect(game.pricing.find(p => p.amountUsd === 2.99)?.offer).toContain('Historical');
      expect(game.gate).toContain('Free to play; no paid game offers until explicit founder approval');
      expect(game.sellableInApp).toBe(false);
      expect(game.commercialParent).toBeUndefined();
    }
    expect(feed.projects.find(p => p.slug === 'jusspay')?.status).toBe('internal-rail');
    expect(feed.projects.every(p => p.sellableInApp === false)).toBe(true);
    expect(projectPublicPortfolioPricing(feed).flatMap(p => p.pricing).map(p => p.amountUsd)).toEqual([49,149,399]);
  });
});

const APPROVED_PLAN_FIXTURE = {
  "status": "founder-approved-plan",
  "firstInvoiceUsd": 1,
  "term": "one-monthly-billing-period",
  "firstTimeAccountOnly": true,
  "oneTimePerCustomerPerProduct": true,
  "renewalConsentRequired": true,
  "renewalPriceAndDateDisclosureRequired": true,
  "cancellationBeforeRenewalRequired": true,
  "applicableTaxAtCheckout": true,
  "renewalTiers": [
    {
      "name": "Everyday",
      "amountUsd": 6.99
    },
    {
      "name": "Pro",
      "amountUsd": 12.99
    },
    {
      "name": "Business",
      "amountUsd": 29.99,
      "eligibility": "eligible-feature-supported-account-only"
    }
  ],
  "enterprise": "contact-for-custom-plan",
  "liveCheckoutEnabled": false
};

describe('founder-approved PromptOS paid first month remains planned, never live', () => {
  it('includes exact approved paid first month and renewal tiers without altering manual price display', async () => {
    const feed = await readFeed();
    const prompt = feed.projects.find(p => p.slug === 'promptos')!;
    const expected = APPROVED_PLAN_FIXTURE;
    expect(prompt.plannedIntroductoryOffer).toEqual(expected);
    expect(prompt.sellableInApp).toBe(false);
    expect(feed.activationHold).toBe(true);
    expect(feed.pricingPolicy.liveCheckoutEnabled).toBe(false);
    const pub = projectPublicPortfolioPricing(feed);
    expect(pub.find(p => p.slug === 'promptos')?.plannedIntroductoryOffer).toEqual(expected);
    expect(pub.find(p => p.slug === 'promptos')?.pricing).toEqual([]);
    expect(pub.flatMap(p => p.pricing).map(p => p.amountUsd)).toEqual([49,149,399]);
    expect(pub.filter(p => p.plannedIntroductoryOffer).map(p => p.slug)).toEqual(['promptos']);
  });

  it('retains superseded PromptOS renewal options rather than inventing or removing history', async () => {
    const feed = await readFeed();
    const prompt = feed.projects.find(p => p.slug === 'promptos')!;
    const old = prompt.pricing.find(p => p.tag === 'UNDECIDED')!;
    expect(old.amountUsd).toBeNull();
    expect(old.optionsUsd).toEqual([9,14,19]);
    expect(old.historicalOnly).toBe(true);
    expect(old.offer).toContain('Historical');
    expect(feed.pricingPolicy.previousPolicy).toMatchObject({
      introductoryOffers: 'public-disabled', effectiveDate: '2026-12-23',
    });
  });

  it.each([
    'policy', 'live-policy', 'live-plan', 'consent', 'renewal-disclosure',
    'one-time', 'first-time', 'cancellation', 'tax', 'price', 'business-eligibility',
    'enterprise', 'wrong-repository', 'sellable',
  ])('does not project a mismatched or unverified %s plan', async (defect) => {
    const feed = await readFeed();
    const prompt = feed.projects.find(p => p.slug === 'promptos')!;
    const plan = prompt.plannedIntroductoryOffer ?? structuredClone(APPROVED_PLAN_FIXTURE);
    prompt.plannedIntroductoryOffer = plan;
    if (defect === 'policy') feed.pricingPolicy.introductoryOffers = 'unknown';
    if (defect === 'live-policy') feed.pricingPolicy.liveCheckoutEnabled = true;
    if (defect === 'live-plan') plan.liveCheckoutEnabled = true;
    if (defect === 'consent') plan.renewalConsentRequired = false;
    if (defect === 'renewal-disclosure') plan.renewalPriceAndDateDisclosureRequired = false;
    if (defect === 'one-time') plan.oneTimePerCustomerPerProduct = false;
    if (defect === 'first-time') plan.firstTimeAccountOnly = false;
    if (defect === 'cancellation') plan.cancellationBeforeRenewalRequired = false;
    if (defect === 'tax') plan.applicableTaxAtCheckout = false;
    if (defect === 'price') plan.renewalTiers[0].amountUsd = 99;
    if (defect === 'business-eligibility') delete plan.renewalTiers[2].eligibility;
    if (defect === 'enterprise') plan.enterprise = 'automated-checkout';
    if (defect === 'wrong-repository') prompt.repository = 'jussray/another';
    if (defect === 'sellable') prompt.sellableInApp = true;
    expect(projectPublicPortfolioPricing(feed).find(p => p.slug === 'promptos')?.plannedIntroductoryOffer).toBeUndefined();
  });

  it('does not copy approved PromptOS terms to any unrelated product, including family and retail', async () => {
    const feed = await readFeed();
    const prompt = feed.projects.find(p => p.slug === 'promptos')!;
    for (const p of feed.projects.filter(p => p.slug !== 'promptos')) {
      p.visibility = 'public';
      p.plannedIntroductoryOffer = prompt.plannedIntroductoryOffer;
    }
    expect(projectPublicPortfolioPricing(feed).filter(p => p.plannedIntroductoryOffer).map(p => p.slug)).toEqual(['promptos']);
  });
});
