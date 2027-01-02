import {
  validateV10CapabilityPlanContext,
  type V10CapabilityPlan,
} from '../founder-os-lab/capabilityKernel.js';
import { selectProductDesignerRoles } from '../design-os/team.js';
import {
  DESIGN_COMMANDS,
  DESIGN_COMMAND_SHARED_CAPABILITY,
} from '../design-os/commands.js';
import {
  routeContentFoundryCouncil,
  type ContentFoundryCouncilDecision,
} from './contentFoundryCouncil.js';
import {
  FCR_ALWAYS_ON_STANDING_COMMAND_IDS,
  isExplicitRememberGoal,
  routeFcrStandingCommands,
} from './fcrStandingCommandRegistry.js';

import { planFounderExecutionBudget, type FounderExecutionBudget } from './founderExecutionBudget.js';

export const FCR_SKILL_ROUTER_CONTRACT = 'juss/fcr-skill-router@v1' as const;

/**
 * Founder Council lenses are code-owned defaults, not slash-command activation gates.
 * Chief AI may add task-specific lenses, but callers do not need to repeat these names
 * in every goal or capability plan for FCR to apply them.
 */
export const FCR_AUTOMATIC_COUNCIL_LENSES = [
  ...FCR_ALWAYS_ON_STANDING_COMMAND_IDS,
  'product-design',
  'data-analytics',
  'deep-research',
] as const;

export const FCR_REQUIRED_PARALLEL_LENSES = FCR_AUTOMATIC_COUNCIL_LENSES;

export type FcrSkillRouterAction =
  | 'inspect'
  | 'plan'
  | 'review'
  | 'draft'
  | 'write'
  | 'merge'
  | 'deploy'
  | 'migrate'
  | 'rollback'
  | 'publish'
  | 'send'
  | 'delete';

export interface FcrSkillRouterRepositoryContext {
  projectId: string;
  provider: string;
}

export interface RouteFcrSkillsInput {
  goal: string;
  action: FcrSkillRouterAction;
  projectSlug: string;
  expectedHeadSha: string;
  expectedRegistryHash: string;
  capabilityPlan?: V10CapabilityPlan;
  repository?: FcrSkillRouterRepositoryContext;
}

export interface FcrSkillRoutingDecision {
  contract: typeof FCR_SKILL_ROUTER_CONTRACT;
  status: 'blocked' | 'ready_for_runtime_discovery';
  goal: string;
  action: FcrSkillRouterAction;
  planHash: string | null;
  plannedCapabilityIds: string[];
  policyRequiredCapabilityIds: string[];
  missingPolicyCapabilityIds: string[];
  designCommandIds: string[];
  automaticCouncilLenses: string[];
  requiredParallelLenses: string[];
  missingParallelLenses: string[];
  explicitCommandIds: string[];
  autoRoutedCommandIds: string[];
  standingCommandIds: string[];
  operatingSystemIds: string[];
  attackIntensity: number | null;
  executionBudget: FounderExecutionBudget;
  contentFoundry: ContentFoundryCouncilDecision;
  requiredTools: string[];
  /** Advisory discovery only; never evidence that a plugin is connected or executable. */
  suggestedToolIds: string[];
  productDesignerRoleIds: string[];
  requiredProof: string[];
  mutationRequested: boolean;
  runtimeDiscoveryRequired: true;
  executionAllowed: false;
  errors: string[];
  nextGate: string;
}

const MUTATING_ACTIONS = new Set<FcrSkillRouterAction>([
  'write',
  'merge',
  'deploy',
  'migrate',
  'rollback',
  'publish',
  'send',
  'delete',
]);

const DESIGN_COMMAND_IDS: ReadonlySet<string> = new Set(DESIGN_COMMANDS.map((entry) => entry.id));
const DESIGN_COMMAND_ALIASES: Readonly<Record<string, string>> = Object.fromEntries(
  DESIGN_COMMANDS.map((entry) => [entry.id, DESIGN_COMMAND_SHARED_CAPABILITY]),
);

const EXPLICIT_SKILL_ALIASES: Readonly<Record<string, string>> = {
  goalfix: 'goalfix',
  superthink: 'superthink',
  superspeed: 'superspeed',
  makeover: 'makeover',
  godmode: 'ultrathink-attack-godmode',
  'attack-godmode': 'ultrathink-attack-godmode',
  urlfix: 'urlfix',
  'repair-to-proof': 'repair-to-proof',
  continuity: 'continuity-proof-ledger',
  receipt: 'continuity-proof-ledger',
  fixfast: 'goalfix',
  'repair-verify-merge': 'goalfix',
  goal: 'goalfix',
  'repo-truth': 'repo-truth',
  'truth-decay': 'truth-decay-audit',
  'truth-decay-audit': 'truth-decay-audit',
  truthdecay: 'truth-decay-audit',
  'review-verify-merge': 'review-verify-merge',
  'proof-led-publishing': 'proof-led-publishing',
  'juss-chief-ai': 'juss-chief-ai',
  'control-room-agent-router': 'control-room-agent-router',
  'control-room-proof-ladder': 'control-room-proof-ladder',
  'control-room-incident-triage': 'control-room-incident-triage',
  'control-room-design-implementation': 'control-room-design-implementation',
  'control-room-skill-router': 'control-room-skill-router',
  sales: 'sales',
  devil: 'devil',
  compete: 'compete',
  ...DESIGN_COMMAND_ALIASES,
};

// URL path segments are not commands; composed commands such as /truthmode/confess stay parseable.
function withoutUrls(goal: string): string {
  return goal.replace(/https?:\/\/\S+/gi, ' ');
}

function normalize(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');
}

function pushUnique(values: string[], value: string): void {
  if (value && !values.includes(value)) values.push(value);
}

function canonicalCapabilityId(value: string): string {
  return normalize(value).replace(/^(skill|command):/, '');
}

function explicitSkillsFromGoal(goal: string): string[] {
  const required: string[] = [];
  for (const match of withoutUrls(goal).matchAll(/\/([a-z0-9-]+)/g)) {
    const skill = EXPLICIT_SKILL_ALIASES[match[1]];
    if (skill) pushUnique(required, skill);
  }
  // Unprefixed invocation is honored only when the request starts with it; prose mentions do not bind a companion.
  if (/^repair-to-proof\b/.test(goal.trim())) pushUnique(required, 'repair-to-proof');
  return required;
}

function explicitDesignCommandsFromGoal(goal: string): string[] {
  const commands: string[] = [];
  for (const match of withoutUrls(goal).matchAll(/\/([a-z0-9-]+)/g)) {
    if (DESIGN_COMMAND_IDS.has(match[1])) pushUnique(commands, match[1]);
  }
  return commands;
}

function isRepositoryGoal(goal: string): boolean {
  return /\b(repo|repository|github|git|branch|commit|pull request|\bpr\b|main|code|test|tests|ci|actions|workflow|merge)\b/.test(goal);
}

function isUiGoal(goal: string): boolean {
  return /\b(ui|screen|screenshot|screen recording|product demo|design|figma|layout|responsive|mobile|browser|playwright|frontend|visual|makeover|redesign)\b/.test(goal);
}

function isMessagingGoal(goal: string): boolean {
  return /\b(email|sms|call|calls|webchat|instagram|facebook|whatsapp|telegram|viber|message|messaging|outreach|unified inbox)\b/.test(goal);
}

function isCommercialGoal(goal: string): boolean {
  return /\b(sales|offer|pricing|discount|revenue|conversion|retention|checkout|commercial)\b/.test(goal);
}

export function routeFcrSkills(input: RouteFcrSkillsInput): FcrSkillRoutingDecision {
  const goal = normalize(input.goal);
  const errors: string[] = [];
  const requiredTools: string[] = [];
  const suggestedToolIds: string[] = [];
  const requiredProof: string[] = [];
  const policyRequiredCapabilityIds = explicitSkillsFromGoal(goal);
  if (/\bgodmode\b/.test(withoutUrls(goal))) pushUnique(policyRequiredCapabilityIds, 'ultrathink-attack-godmode');
  const designCommandIds = explicitDesignCommandsFromGoal(goal);
  const standingCommands = routeFcrStandingCommands(input.goal, input.action);
  const executionBudget = planFounderExecutionBudget(standingCommands.explicitCommandIds, input.action);
  pushUnique(requiredProof, 'Usage audit: record provider-reported counters, distinguish missing telemetry from zero, and include retries in scope when observable.');
  if (executionBudget.mode === 'economy') pushUnique(requiredProof, 'BROKEFOUNDER: deterministic-first execution, no recommended new paid model passes without a separate budget decision; retain all mandatory verification and independent review.');
  const rememberGoal = isExplicitRememberGoal(input.goal);
  if (rememberGoal) {
    pushUnique(policyRequiredCapabilityIds, 'continuity-proof-ledger');
    pushUnique(requiredProof, '5W1H: resolve authorized subject and current source; capture evidence-bound fingerprint and non-authorizing proof cookie');
    pushUnique(requiredProof, 'Require explicit scope and authorized persistence with durable readback; otherwise NOT_PERSISTED. No browser/device tracking or new execution authority.');
  }
  if (standingCommands.standingCommandIds.includes('urlfix')) pushUnique(policyRequiredCapabilityIds, 'urlfix');
  const automaticCouncilLenses = [...FCR_AUTOMATIC_COUNCIL_LENSES];
  const requiredParallelLenses = [...FCR_REQUIRED_PARALLEL_LENSES];
  const mutationRequested = MUTATING_ACTIONS.has(input.action);
  const urlfixGoal = policyRequiredCapabilityIds.includes('urlfix');
  const godmodeGoal = policyRequiredCapabilityIds.includes('ultrathink-attack-godmode');
  const repairToProofGoal = policyRequiredCapabilityIds.includes('repair-to-proof');
  const scopedGoal = withoutUrls(goal);
  const gameProject = ['steelcity', 'iminyocity'].includes(normalize(input.projectSlug).replace(/[^a-z0-9]/g, ''));
  const gameGoal = gameProject || /\b(game|gameplay|webgl|shader|gta|game development studio)\b/.test(scopedGoal);
  const typographyGoal = /\b(typography|fonts?|font pairing|typeset)\b/.test(scopedGoal);
  const explicitBuild = /(?:^|\s)\/build\b/.test(scopedGoal);
  const explicitMakeover = /(?:^|\s)\/makeover\b/.test(scopedGoal);
  const repositoryGoal = isRepositoryGoal(goal) || Boolean(input.repository) || repairToProofGoal || godmodeGoal || (urlfixGoal && mutationRequested)
    || explicitMakeover || (input.action === 'write' && (explicitBuild || gameGoal));
  const uiGoal = isUiGoal(goal) || designCommandIds.length > 0 || typographyGoal || explicitMakeover;
  const designDiscoveryGoal = isUiGoal(scopedGoal) || designCommandIds.length > 0 || typographyGoal || gameGoal || explicitMakeover;
  const productDesignerRoleIds = designDiscoveryGoal ? selectProductDesignerRoles(designCommandIds, gameGoal) : [];
  const messagingGoal = isMessagingGoal(goal);
  const commercialGoal = isCommercialGoal(goal);
  const mergeReviewGoal = repositoryGoal && (input.action === 'merge' || input.action === 'review');
  const contentFoundry = routeContentFoundryCouncil(input.goal, input.action);

  pushUnique(requiredProof, 'Founder Council is applied automatically in code; slash commands are optional foreground aliases and never create authority');
  pushUnique(requiredProof, 'Standing command routing is inferred from founder intent and action; manual slash invocation is emphasis or override, not an activation requirement');
  pushUnique(requiredProof, `Operating-system identity remains separate from implementation/runtime proof: ${standingCommands.operatingSystemIds.join(', ')}`);
  pushUnique(requiredProof, 'Redteam remains two separate passes: premise before selection and solution after selection; distinct failures keep distinct receipts');
  pushUnique(requiredProof, 'Steal adapts principles, structures, and durable mechanisms only; protected expression, private implementation, credentials, branding, and proprietary assets stay out of scope');
  pushUnique(requiredProof, 'Product Design disposition recorded for the selected path; UI/runtime claims still require rendered browser evidence');
  pushUnique(requiredProof, 'Data Analytics outcome signals declared before execution and treated as observation-only evidence');
  pushUnique(requiredProof, 'Deep Research uses authoritative primary sources when research can change the decision; research never grants execution authority');
  if (standingCommands.attackIntensity !== null) {
    pushUnique(requiredProof, `Attack intensity ${standingCommands.attackIntensity} is an adversarial coverage hint only and never expands tool or mutation authority`);
  }

  for (const capabilityId of contentFoundry.policyRequiredCapabilityIds) {
    pushUnique(policyRequiredCapabilityIds, capabilityId);
  }
  for (const proof of contentFoundry.requiredProof) {
    pushUnique(requiredProof, proof);
  }

  if (designCommandIds.length > 0) {
    pushUnique(
      requiredProof,
      `design command scope bound to ${designCommandIds.map((id) => `/${id}`).join(', ')}; only command-owned dimensions may change without another explicit design command`,
    );
  }

  if (policyRequiredCapabilityIds.includes('compete')) {
    pushUnique(requiredProof, 'Compare identical workload hashes and case identities, counting failed attempts and incomplete runs; injected or supplied evidence is not independently verified');
    pushUnique(requiredProof, 'Require separate spending authority, provider identity, actual billing evidence and independently validated receipts before claiming competitive performance');
  }

  if (commercialGoal) {
    pushUnique(policyRequiredCapabilityIds, 'sales');
    pushUnique(policyRequiredCapabilityIds, 'devil');
    pushUnique(requiredProof, 'truthful commercial claims and adversarial plan review');
  }

  if (messagingGoal) {
    pushUnique(policyRequiredCapabilityIds, 'unified-growth-inbox');
    pushUnique(requiredProof, 'unified-growth-inbox consent/compliance gate with draft_only as the default mode');
  }

  if (repositoryGoal) {
    if (!input.repository?.projectId.trim() || !input.repository.provider.trim()) {
      errors.push('authoritative repository context is required for repository work');
    } else {
      pushUnique(requiredTools, input.repository.provider.trim());
      pushUnique(requiredProof, `repository evidence resolved through RepositoryProvider:${input.repository.provider.trim()}`);
    }
    pushUnique(requiredProof, 'authoritative project, branch/ref, and exact commit SHA');
  }

  // Discover only task-relevant integrations; actual availability and authority are separate.
  if (input.repository?.projectId.trim() && input.repository.provider.trim()) {
    pushUnique(suggestedToolIds, input.repository.provider.trim());
  }
  if (designDiscoveryGoal) {
    pushUnique(suggestedToolIds, 'product-design');
    pushUnique(suggestedToolIds, 'font-pairing');
    pushUnique(requiredProof, 'Preserve approved product brand, typography and assets; evaluate real desktop/mobile layouts, not font specimens alone');
  }
  if (gameGoal) {
    pushUnique(suggestedToolIds, 'game-development-studio');
    pushUnique(requiredProof, 'Use original or license-verified assets and inspect the actual playable renderer; capture gameplay, interaction and performance separately from concept art');
  }
  if (input.action === 'write' && repositoryGoal) {
    pushUnique(requiredProof, 'Builder-first: inspect existing implementation, apply a reversible change, run exact-candidate tests and preserve rollback evidence; a plan alone is not delivery');
  }
  if (mergeReviewGoal) {
    pushUnique(requiredProof, 'exact-head checks and unresolved review-thread state');
  }

  if (uiGoal) {
    pushUnique(requiredTools, 'playwright');
    pushUnique(requiredProof, 'exact-head Playwright evidence for UI/runtime claims');
  }

  if (urlfixGoal) {
    pushUnique(requiredTools, 'playwright');
    pushUnique(requiredProof, 'URLFIX ownership and live runtime identity must be resolved before source mutation');
    pushUnique(requiredProof, 'URLFIX repair proof must rerun the same failing browser path after the patch');
  }

  if (mutationRequested) {
    pushUnique(requiredProof, 'action-specific authority, approval, rollback, and execution receipt');
  }

  if (!input.capabilityPlan) {
    errors.push('Chief AI capability plan is required before FCR may accept a skill route');
  } else {
    errors.push(...validateV10CapabilityPlanContext(input.capabilityPlan, {
      goal: input.goal,
      projectSlug: input.projectSlug,
      expectedHeadSha: input.expectedHeadSha,
    }));

    if (input.capabilityPlan.registryHash.toLowerCase() !== input.expectedRegistryHash.trim().toLowerCase()) {
      errors.push('capability plan registry hash does not match the authoritative registry');
    }
  }

  const plannedCapabilityIds = input.capabilityPlan
    ? input.capabilityPlan.capabilities.map((capability) => canonicalCapabilityId(capability.id))
    : [];
  const planned = new Set(plannedCapabilityIds);
  const missingPolicyCapabilityIds = policyRequiredCapabilityIds.filter((id) => !planned.has(canonicalCapabilityId(id)));
  const plannedLenses = new Set([
    ...automaticCouncilLenses.map(normalize),
    ...(input.capabilityPlan?.strategicLenses ?? []).map(normalize),
  ]);
  const missingParallelLenses = requiredParallelLenses.filter((lens) => !plannedLenses.has(normalize(lens)));

  for (const missing of missingPolicyCapabilityIds) {
    errors.push(`Chief AI capability plan is missing repository-required capability: ${missing}`);
  }
  for (const missing of missingParallelLenses) {
    errors.push(`FCR automatic council is missing required RayOS lens: ${missing}`);
  }

  const status = errors.length === 0 ? 'ready_for_runtime_discovery' : 'blocked';
  const nextGate = status === 'blocked'
    ? 'Return the policy failures to Chief AI and require a corrected hash-bound capability plan before runtime discovery or mutation.'
    : 'Discover runtime availability only for capabilities in the validated Chief AI plan; standing commands and the automatic Founder Council remain advisory and preserve OS identity, Product Design, Data Analytics, Deep Research, Content Foundry, provider, proof, approval, rollback, and execution boundaries.';

  return {
    contract: FCR_SKILL_ROUTER_CONTRACT,
    status,
    goal: input.goal.trim(),
    action: input.action,
    planHash: input.capabilityPlan?.planHash ?? null,
    plannedCapabilityIds,
    policyRequiredCapabilityIds,
    missingPolicyCapabilityIds,
    designCommandIds,
    automaticCouncilLenses,
    requiredParallelLenses,
    missingParallelLenses,
    explicitCommandIds: standingCommands.explicitCommandIds,
    autoRoutedCommandIds: standingCommands.autoRoutedCommandIds,
    standingCommandIds: standingCommands.standingCommandIds,
    operatingSystemIds: standingCommands.operatingSystemIds,
    attackIntensity: standingCommands.attackIntensity,
    executionBudget,
    contentFoundry,
    requiredTools,
    suggestedToolIds,
    productDesignerRoleIds,
    requiredProof,
    mutationRequested,
    runtimeDiscoveryRequired: true,
    executionAllowed: false,
    errors,
    nextGate,
  };
}
