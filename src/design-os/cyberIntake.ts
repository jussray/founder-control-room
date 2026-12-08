const catalog = [
  ['aegis', 'Aegis', 'Defensive security review and assurance'],
  ['medusa', 'Medusa / Athena', 'Decision scrutiny and assurance'],
  ['sarissa', 'Sarissa', 'Security review and governance'],
  ['juss-protect-me', 'Protect Me — Model One', 'Personal cyber defense; proposed gold direction'],
  ['juss-protect-me-2', 'Protect Me — Model Two', 'Repository and agent governance; proposed purple direction'],
] as const;

export const CYBER_DESIGN_INTAKE = Object.freeze(catalog.map(([slug, name, direction]) => Object.freeze({
  slug, name, direction, repoIdentifier: `jussray/${slug}`,
  source: `https://github.com/jussray/${slug}/blob/main/README.md`,
  designState: 'unregistered', implementationState: 'not_started',
  runtimeState: 'unverified', capabilityPrUrl: null,
  executionAllowed: false, deploymentAllowed: false,
} as const)));

export function buildCyberDesignIntake(registered: readonly { repoIdentifier: string; slug: string }[]) {
  // Once a project has a real registration, its existing canonical record wins.
  const repos = new Set(registered.map(project => project.repoIdentifier.toLowerCase()));
  const slugs = new Set(registered.map(project => project.slug.toLowerCase()));
  const projects = CYBER_DESIGN_INTAKE.filter(project =>
    !repos.has(project.repoIdentifier.toLowerCase()) && !slugs.has(project.slug.toLowerCase()));
  return { contract: 'juss/cyber-design-intake@v1', status: 'source_only',
    totalProjects: projects.length, projects,
    executionAllowed: false, deploymentAllowed: false } as const;
}
