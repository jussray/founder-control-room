/** Portfolio discovery: paginate every authorized owner, never a selected subset. */
export type RepoClass = 'launch-critical' | 'dependency' | 'experimental' | 'retired';

export interface RepoRecord {
  owner: string;
  name: string;
  archived: boolean;
  classification: RepoClass;
  defaultBranch: string;
}

export interface InventoryPage { repos: RepoRecord[]; nextPage: number | null }
export type InventoryFetcher = (owner: string, page: number) => Promise<InventoryPage>;

export interface Inventory {
  repos: RepoRecord[];
  owners: string[];
  complete: boolean;
  blockers: string[];
}

const MAX_PAGES = 100;

export async function discoverInventory(owners: string[], fetchPage: InventoryFetcher): Promise<Inventory> {
  const blockers: string[] = [];
  const byKey = new Map<string, RepoRecord>();
  if (owners.length === 0) blockers.push('inventory: no authorized owners supplied — discovery is UNKNOWN');
  for (const owner of owners) {
    let page: number | null = 1;
    let guard = 0;
    while (page !== null) {
      if (++guard > MAX_PAGES) { blockers.push(`inventory: ${owner} pagination did not terminate`); break; }
      let result: InventoryPage;
      try {
        result = await fetchPage(owner, page);
      } catch {
        blockers.push(`inventory: ${owner} page ${page} unreadable — inventory incomplete`);
        break;
      }
      for (const repo of result.repos) {
        const key = `${repo.owner.toLowerCase()}/${repo.name.toLowerCase()}`;
        const prior = byKey.get(key);
        if (prior && JSON.stringify(prior) !== JSON.stringify(repo)) {
          blockers.push(`inventory: conflicting records for ${key}`);
        } else byKey.set(key, repo);
      }
      page = result.nextPage;
    }
  }
  const repos = [...byKey.values()].sort((a, b) =>
    `${a.owner}/${a.name}`.localeCompare(`${b.owner}/${b.name}`));
  return { repos, owners: [...owners], complete: blockers.length === 0, blockers };
}

export function launchScope(inventory: Inventory): RepoRecord[] {
  return inventory.repos.filter((r) => !r.archived && r.classification !== 'retired' && r.classification !== 'experimental');
}
