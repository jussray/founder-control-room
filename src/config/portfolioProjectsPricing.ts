// Source-only public projection. No route or deployment is authorized here.
export type PortfolioPrice = {
  offer: string;
  amountUsd: number | number[] | null;
  period: string;
  tag: string;
  optionsUsd?: number[];
  historicalOnly?: true;
};

export type PlannedIntroductoryOffer = {
  status: string;
  firstInvoiceUsd: number;
  term: string;
  firstTimeAccountOnly: boolean;
  oneTimePerCustomerPerProduct: boolean;
  renewalConsentRequired: boolean;
  renewalPriceAndDateDisclosureRequired: boolean;
  cancellationBeforeRenewalRequired: boolean;
  applicableTaxAtCheckout: boolean;
  renewalTiers: { name: string; amountUsd: number; eligibility?: string }[];
  enterprise: string;
  liveCheckoutEnabled: boolean;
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
  repository?: string;
  plannedIntroductoryOffer?: PlannedIntroductoryOffer;
};
export type PortfolioPricingFeed = {
  schema: string;
  activationHold: boolean;
  priceTags: string[];
  pricingPolicy: { introductoryOffers: string; liveCheckoutEnabled?: boolean; previousPolicy?: { introductoryOffers: string; effectiveDate: string } };
  view: { founder: string; public: string; separation: string };
  servicesSpine: { sellableManual: boolean; sellableInApp: boolean; offers: PortfolioPrice[]; leadCapture?: { verifiedAt: string; route: string; worker: string; database: string; reviewStatus: string; bookingsOrCharges: boolean } };
  projects: PortfolioPricingProject[];
};

const APPROVED_MANUAL_QUOTES: ReadonlyMap<string, number> = new Map([
  ['Quick Audit', 49], ['Fix Sprint', 149], ['Build Sprint', 399],
]);


const APPROVED_INTRO_PLAN_POLICY = 'founder-approved-paid-first-month-planned';
const APPROVED_PROMPTOS_RENEWALS = [
  { name: 'Everyday', amountUsd: 6.99 },
  { name: 'Pro', amountUsd: 12.99 },
  { name: 'Business', amountUsd: 29.99, eligibility: 'eligible-feature-supported-account-only' },
] as const;

function projectPublicPromptOSPlan(project: PortfolioPricingProject): PlannedIntroductoryOffer | undefined {
  const plan = project.plannedIntroductoryOffer;
  if (project.slug !== 'promptos' || project.repository !== 'jussray/promptos' ||
      project.sellableInApp !== false || !plan || plan.status !== 'founder-approved-plan' ||
      plan.firstInvoiceUsd !== 1 || plan.term !== 'one-monthly-billing-period' ||
      plan.firstTimeAccountOnly !== true || plan.oneTimePerCustomerPerProduct !== true ||
      plan.renewalConsentRequired !== true || plan.renewalPriceAndDateDisclosureRequired !== true ||
      plan.cancellationBeforeRenewalRequired !== true || plan.applicableTaxAtCheckout !== true ||
      plan.enterprise !== 'contact-for-custom-plan' || plan.liveCheckoutEnabled !== false ||
      !Array.isArray(plan.renewalTiers) || plan.renewalTiers.length !== APPROVED_PROMPTOS_RENEWALS.length ||
      !APPROVED_PROMPTOS_RENEWALS.every((expected, index) => {
        const actual = plan.renewalTiers[index];
        return actual?.name === expected.name && actual.amountUsd === expected.amountUsd &&
          actual.eligibility === ('eligibility' in expected ? expected.eligibility : undefined);
      })) {
    return undefined;
  }
  // Explicit planned terms, separate from the manual/live quote array. Never
  // spread founder records or derive checkout/entitlement authority from them.
  return {
    status: 'founder-approved-plan',
    firstInvoiceUsd: 1,
    term: 'one-monthly-billing-period',
    firstTimeAccountOnly: true,
    oneTimePerCustomerPerProduct: true,
    renewalConsentRequired: true,
    renewalPriceAndDateDisclosureRequired: true,
    cancellationBeforeRenewalRequired: true,
    applicableTaxAtCheckout: true,
    renewalTiers: APPROVED_PROMPTOS_RENEWALS.map(tier => ({ ...tier })),
    enterprise: 'contact-for-custom-plan',
    liveCheckoutEnabled: false,
  };
}
export function projectPublicPortfolioPricing(feed: PortfolioPricingFeed) {
  // Only exact manual quotes are in the public pricing array; an approved
  // paid first-month plan may be displayed separately, never as live checkout.
  const planned = feed.activationHold === true &&
    feed.pricingPolicy?.introductoryOffers === APPROVED_INTRO_PLAN_POLICY &&
    feed.pricingPolicy?.liveCheckoutEnabled === false;
  const manual = planned && feed.servicesSpine.sellableManual === true &&
    feed.servicesSpine.sellableInApp === false;
  return feed.projects
    .filter(p => p.visibility === 'public' && !p.commercialParent)
    .map(p => {
      const plannedIntroductoryOffer = planned ? projectPublicPromptOSPlan(p) : undefined;
      return {
        slug: p.slug,
        name: p.name,
        pricing: p.slug === 'juss-and-co-services' && manual
          ? feed.servicesSpine.offers
            .filter(o => o.historicalOnly === undefined && o.tag === 'EXISTING-CANON' && o.period === 'one-time' &&
              typeof o.amountUsd === 'number' && APPROVED_MANUAL_QUOTES.get(o.offer) === o.amountUsd)
            .map(o => ({ offer: o.offer, amountUsd: o.amountUsd, period: o.period, manualQuoteOnly: true as const }))
          : [],
        ...(plannedIntroductoryOffer ? { plannedIntroductoryOffer } : {}),
      };
    });
}
