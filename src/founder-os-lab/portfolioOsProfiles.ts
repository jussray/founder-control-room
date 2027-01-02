export interface FounderOsPortfolioPublicSummary {
  readonly observedRepositoryCount: number;
  readonly activeRepositoryCount: number;
  readonly archivedRepositoryCount: number;
  readonly profileCatalogVisibility: 'private';
  readonly authorityOwner: 'founder-control-room';
  readonly executionAllowed: false;
}

/**
 * Public-safe aggregate only. Repository names, detailed profiles, specialist
 * commands, prompts, lenses, and hard gates remain in the private founder-owned
 * profile registry. This summary is not a project allowlist or authority grant.
 */
export const FOUNDER_OS_PORTFOLIO_SUMMARY: FounderOsPortfolioPublicSummary = {
  observedRepositoryCount: 76,
  activeRepositoryCount: 75,
  archivedRepositoryCount: 1,
  profileCatalogVisibility: 'private',
  authorityOwner: 'founder-control-room',
  executionAllowed: false,
};

export function isFounderOsPortfolioSummaryReadOnly(
  summary: FounderOsPortfolioPublicSummary,
): boolean {
  return summary.authorityOwner === 'founder-control-room' && summary.executionAllowed === false;
}
