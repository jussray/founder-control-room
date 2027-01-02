import { describe, expect, it } from 'vitest';
import {
  FOUNDER_OS_PORTFOLIO_PROFILES,
  getFounderOsPortfolioProfile,
  isFounderOsPortfolioProfileReadOnly,
} from '../portfolioOsProfiles.js';

describe('Founder OS portfolio profiles', () => {
  it('covers all 76 observed repositories exactly once', () => {
    expect(FOUNDER_OS_PORTFOLIO_PROFILES).toHaveLength(76);
    expect(new Set(FOUNDER_OS_PORTFOLIO_PROFILES.map((profile) => profile.repository.toLowerCase())).size).toBe(76);
    expect(new Set(FOUNDER_OS_PORTFOLIO_PROFILES.map((profile) => profile.profileId)).size).toBe(76);
  });

  it('keeps profile discovery separate from the authority-bearing project allowlist', () => {
    expect(FOUNDER_OS_PORTFOLIO_PROFILES.every(isFounderOsPortfolioProfileReadOnly)).toBe(true);
    expect(FOUNDER_OS_PORTFOLIO_PROFILES.every((profile) => profile.profileBasis === 'repository-readme')).toBe(true);
  });

  it('marks the archived merchandise repository as blocked until unarchived', () => {
    const profile = getFounderOsPortfolioProfile('JUSSRAY/Juss-beautiful-hair-');
    expect(profile).toMatchObject({
      repository: 'jussray/Juss-beautiful-hair-',
      lifecycle: 'archived',
      identityRole: 'commerce',
      executionAllowed: false,
    });
  });

  it('keeps mirror, historical, demo and reserved projects distinct', () => {
    expect(getFounderOsPortfolioProfile('jussray/Loveable-Sync')?.identityRole).toBe('mirror');
    expect(getFounderOsPortfolioProfile('jussray/jussbeautifulhair1')?.identityRole).toBe('historical');
    expect(getFounderOsPortfolioProfile('jussray/sekret-bip-companions')?.identityRole).toBe('demo');
    expect(getFounderOsPortfolioProfile('jussray/exact-match-engine-')?.identityRole).toBe('reserved');
  });

  it('requires all three global OS lenses and at least one project-specific command lens', () => {
    for (const profile of FOUNDER_OS_PORTFOLIO_PROFILES) {
      expect(profile.superthinkLens.length).toBeGreaterThan(20);
      expect(profile.superspeedLens.length).toBeGreaterThan(20);
      expect(profile.makeoverLens.length).toBeGreaterThan(20);
      expect(profile.specializedCommands.length).toBeGreaterThan(0);
      expect(profile.hardGates.length).toBeGreaterThan(0);
    }
  });
});
