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

  it('preserves founder-feed first-month canon while public pricing stays manual-only', async () => {
    const feed = await readFeed();
    expect(feed.pricingPolicy.introductoryOffers).toBe('public-disabled');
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
