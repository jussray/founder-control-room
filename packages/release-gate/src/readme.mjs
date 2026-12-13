// Fix 7 — published counts derive from the registry itself.
//
// The R4 README carried stale mapping counts (10 and 17) while the registry
// held 24. Counts are now rendered from the registry by this module, and the
// guard test (test/readme-counts.test.mjs) re-derives them and fails if any
// published number disagrees — the drift class cannot recur silently.

import { mappingStatus } from "./mappings.mjs";

export function deriveCounts(registry, live) {
  const repos = registry.repositories ?? [];
  const partial = repos.filter((r) => !mappingStatus(r, live).complete);
  return {
    repositoriesInventoried: Array.isArray(live?.inventory) ? live.inventory.length : null,
    repositoriesInRegistry: repos.length,
    providerMappingsPartial: partial.length,
    providerMappingsComplete: repos.length - partial.length,
  };
}

export function renderCountsMarkdown(registry, live) {
  const c = deriveCounts(registry, live);
  return [
    "| Metric | Count |",
    "|---|---|",
    `| Repositories inventoried (live) | ${c.repositoriesInventoried ?? "unknown"} |`,
    `| Repositories in registry | ${c.repositoriesInRegistry} |`,
    `| Provider mappings complete | ${c.providerMappingsComplete} |`,
    `| Provider mappings partial | ${c.providerMappingsPartial} |`,
  ].join("\n");
}

// Extracts the counts table from a README and returns the numbers, so the
// guard can compare published vs derived.
export function parsePublishedCounts(readmeText) {
  const grab = (label) => {
    const m = readmeText.match(new RegExp(`\\| ${label} \\| (\\d+) \\|`));
    return m ? Number(m[1]) : null;
  };
  return {
    repositoriesInventoried: grab("Repositories inventoried \\(live\\)"),
    repositoriesInRegistry: grab("Repositories in registry"),
    providerMappingsComplete: grab("Provider mappings complete"),
    providerMappingsPartial: grab("Provider mappings partial"),
  };
}
