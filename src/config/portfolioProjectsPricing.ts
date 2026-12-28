// Source-only public projection. No route or deployment is authorized here.
export type PortfolioPrice = {
  offer: string;
  amountUsd: number | number[] | null;
  period: string;
  tag: string;
  optionsUsd?: number[];
};
export type PortfolioPricingProject = {
  slug: string;
  name: string;
  visibility: string;
  status: string;
  sellableInApp: boolean;
  pricing: PortfolioPrice[];
  gate: string;
  commercialParent?: string;
};
export type PortfolioPricingFeed = {
  schema: string;
  activationHold: boolean;
  priceTags: string[];
  pricingPolicy: { introductoryOffers: string };
  view: { founder: string; public: string; separation: string };
  servicesSpine: { sellableManual: boolean; sellableInApp: boolean; offers: PortfolioPrice[]; leadCapture?: { verifiedAt: string; route: string; worker: string; database: string; reviewStatus: string; bookingsOrCharges: boolean } };
  projects: PortfolioPricingProject[];
};

const APPROVED_MANUAL_QUOTES: ReadonlyMap<string, number> = new Map([
  ['Quick Audit', 49], ['Fix Sprint', 149], ['Build Sprint', 399],
]);

export function projectPublicPortfolioPricing(feed: PortfolioPricingFeed) {
  // Fail closed: only the exact approved manual service quotes can appear.
  // EXISTING-CANON alone is not proof a sandbox or unpublished app price is
  // public, live, or chargeable. Internal feed rows and gates never escape.
  const manual = feed.activationHold === true &&
    feed.pricingPolicy?.introductoryOffers === 'public-disabled' &&
    feed.servicesSpine.sellableManual === true &&
    feed.servicesSpine.sellableInApp === false;
  return feed.projects
    .filter(p => p.visibility === 'public' && !p.commercialParent)
    .map(p => ({
      slug: p.slug,
      name: p.name,
      pricing: p.slug === 'juss-and-co-services' && manual
        ? feed.servicesSpine.offers
          .filter(o => o.tag === 'EXISTING-CANON' && o.period === 'one-time' &&
            typeof o.amountUsd === 'number' && APPROVED_MANUAL_QUOTES.get(o.offer) === o.amountUsd)
          .map(o => ({ offer: o.offer, amountUsd: o.amountUsd, period: o.period, manualQuoteOnly: true as const }))
        : [],
    }));
}
