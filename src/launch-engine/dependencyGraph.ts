/** Dependency map: a product launches only when it AND every dependency verify. */
export interface DependencyEdge { from: string; to: string; kind: 'repo' | 'domain' | 'database' | 'service' }

export interface DependencyGraph {
  nodes: string[];
  edges: DependencyEdge[];
  blockers: string[];
}

export function buildDependencyGraph(nodes: string[], edges: DependencyEdge[]): DependencyGraph {
  const known = new Set(nodes);
  const blockers: string[] = [];
  for (const edge of edges) {
    if (!known.has(edge.from)) blockers.push(`dependency: unknown source ${edge.from}`);
    if (!known.has(edge.to)) blockers.push(`dependency: ${edge.from} depends on unmapped ${edge.to}`);
    if (edge.from === edge.to) blockers.push(`dependency: self-loop on ${edge.from}`);
  }
  const cycle = findCycle(nodes, edges);
  if (cycle) blockers.push(`dependency: cycle ${cycle.join(' -> ')}`);
  return { nodes: [...nodes], edges: [...edges], blockers };
}

function findCycle(nodes: string[], edges: DependencyEdge[]): string[] | null {
  const next = new Map<string, string[]>();
  for (const e of edges) next.set(e.from, [...(next.get(e.from) ?? []), e.to]);
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  const visit = (node: string): string[] | null => {
    if (state.get(node) === 'done') return null;
    if (state.get(node) === 'visiting') return [...stack.slice(stack.indexOf(node)), node];
    state.set(node, 'visiting');
    stack.push(node);
    for (const dep of next.get(node) ?? []) {
      const found = visit(dep);
      if (found) return found;
    }
    stack.pop();
    state.set(node, 'done');
    return null;
  };
  for (const node of nodes) {
    const found = visit(node);
    if (found) return found;
  }
  return null;
}

/** Transitive dependencies of a product, excluding the product itself. */
export function dependenciesOf(graph: DependencyGraph, product: string): string[] {
  const seen = new Set<string>();
  const queue = [product];
  while (queue.length) {
    const current = queue.shift() as string;
    for (const edge of graph.edges.filter((e) => e.from === current)) {
      if (!seen.has(edge.to)) { seen.add(edge.to); queue.push(edge.to); }
    }
  }
  seen.delete(product);
  return [...seen].sort();
}
