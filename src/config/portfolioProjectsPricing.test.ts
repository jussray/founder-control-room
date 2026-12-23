import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

type Price = { offer: string; amountUsd: number | number[] | null; period: string; tag: string; optionsUsd?: number[] };
type Project = { slug: string; name: string; status: string; visibility: string; sellableInApp: boolean; pricing: Price[]; gate: string };
type Feed = {
  schema: string;
  activationHold: boolean;
  priceTags: string[];
  view: { founder: string; public: string; separation: string };
  servicesSpine: { sellableManual: boolean; sellableInApp: boolean; offers: Price[] };
  projects: Project[];
};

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
