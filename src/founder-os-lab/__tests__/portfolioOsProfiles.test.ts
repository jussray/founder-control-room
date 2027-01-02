import { describe, expect, it } from 'vitest';
import {
  FOUNDER_OS_PORTFOLIO_SUMMARY,
  isFounderOsPortfolioSummaryReadOnly,
} from '../portfolioOsProfiles.js';

describe('Founder OS public portfolio summary', () => {
  it('exposes aggregate portfolio counts only', () => {
    expect(FOUNDER_OS_PORTFOLIO_SUMMARY).toMatchObject({
      observedRepositoryCount: 76,
      activeRepositoryCount: 75,
      archivedRepositoryCount: 1,
      profileCatalogVisibility: 'private',
      executionAllowed: false,
    });
  });

  it('keeps private project profiles and authority out of the public surface', () => {
    expect(isFounderOsPortfolioSummaryReadOnly(FOUNDER_OS_PORTFOLIO_SUMMARY)).toBe(true);
    const publicKeys = Object.keys(FOUNDER_OS_PORTFOLIO_SUMMARY);
    expect(publicKeys).not.toContain('repository');
    expect(publicKeys).not.toContain('specializedCommands');
    expect(publicKeys).not.toContain('superthinkLens');
    expect(publicKeys).not.toContain('superspeedLens');
    expect(publicKeys).not.toContain('makeoverLens');
    expect(publicKeys).not.toContain('hardGates');
  });
});
