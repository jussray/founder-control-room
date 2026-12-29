import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');
const pricing = JSON.parse(readFileSync(new URL('../../../config/portfolio-projects-pricing.json', import.meta.url), 'utf8'));

describe('FCR and JussPay public payment policy consistency', () => {
  it('does not claim a $1 introductory offer is approved while JussPay blocks it', () => {
    expect(pricing.pricingPolicy.introductoryOffers).toBe('public-disabled');
    expect(pricing.projects.every((project: { sellableInApp: boolean }) => project.sellableInApp === false)).toBe(true);
    expect(pricing.view.public).toContain('No app subscriptions, first-month trials, sandbox prices');
    expect(readme).not.toMatch(/\$1 (?:first-month|introductory|trial)/i);
    expect(readme).not.toContain('subscriptions follow the JussPay approved $1 introductory policy');
  });
});
