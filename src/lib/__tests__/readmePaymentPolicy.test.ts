import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');
const truthAudit = readFileSync(new URL('../../../docs/TRUTH_DECAY_AUDIT.md', import.meta.url), 'utf8');
const pricing = JSON.parse(readFileSync(new URL('../../../config/portfolio-projects-pricing.json', import.meta.url), 'utf8'));

describe('FCR and JussPay public payment policy consistency', () => {
  it('separates the approved paid first-month plan from live FCR payment authority', () => {
    expect(pricing.pricingPolicy.introductoryOffers).toBe('founder-approved-paid-first-month-planned');
    expect(pricing.pricingPolicy.liveCheckoutEnabled).toBe(false);
    expect(pricing.projects.every((project: { sellableInApp: boolean }) => project.sellableInApp === false)).toBe(true);
    expect(pricing.view.public).toContain('paid first-month terms may appear separately as planned');
    expect(pricing.view.public).toContain('never as a live price');
    expect(truthAudit).toContain('founder-approved-paid-first-month-planned');
    expect(truthAudit).toContain('planned terms are not live checkout authority');
    expect(truthAudit).not.toContain('requires introductory offers to remain public-disabled');
    expect(readme).not.toMatch(/\$1 (?:first-month|introductory|trial)/i);
    expect(readme).not.toContain('subscriptions follow the JussPay approved $1 introductory policy');
  });
});
