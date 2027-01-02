import { describe, expect, it } from 'vitest';

import {
  V10_CAPABILITY_PLAN_CONTRACT,
  V10_CAPABILITY_SELECTOR,
  v10CapabilityPlanHash,
  type V10CapabilityPlan,
} from '../../founder-os-lab/capabilityKernel.js';
import {
  FCR_AUTOMATIC_COUNCIL_LENSES,
  FCR_REQUIRED_PARALLEL_LENSES,
  FCR_SKILL_ROUTER_CONTRACT,
  routeFcrSkills,
  type FcrSkillRouterAction,
} from '../fcrSkillRouter.js';

const HEAD = 'a'.repeat(40);
const REGISTRY_HASH = 'b'.repeat(64);

function capability(id: string): V10CapabilityPlan['capabilities'][number] {
  return {
    id,
    version: '1.0.0',
    origin: 'founder-native',
    owner: 'juss',
    sourceHash: 'c'.repeat(64),
    authorityCeiling: 'privileged',
  };
}

function plan(goal: string, capabilityIds: string[], overrides: Partial<V10CapabilityPlan> = {}): V10CapabilityPlan {
  const base: Omit<V10CapabilityPlan, 'planHash'> = {
    contract: V10_CAPABILITY_PLAN_CONTRACT,
    selectedBy: V10_CAPABILITY_SELECTOR,
    goal,
    projectSlug: 'founder-control-room',
    expectedHeadSha: HEAD,
    registryHash: REGISTRY_HASH,
    requestedAuthority: 'draft',
    strategicLenses: ['futureyou', 'truthmode', 'redteam', ...FCR_REQUIRED_PARALLEL_LENSES],
    routingReason: 'Chief AI selected the smallest bounded capability plan.',
    capabilities: capabilityIds.map(capability),
    proofRequirements: ['exact-head evidence'],
    outcomeSignals: ['verification-pass'],
    rollback: 'Revert the focused change.',
  };
  const merged = { ...base, ...overrides } as Omit<V10CapabilityPlan, 'planHash'>;
  return { ...merged, planHash: v10CapabilityPlanHash(merged) };
}

function route(goal: string, action: FcrSkillRouterAction, capabilityIds: string[], extras: Partial<Parameters<typeof routeFcrSkills>[0]> = {}) {
  return routeFcrSkills({
    goal,
    action,
    projectSlug: 'founder-control-room',
    expectedHeadSha: HEAD,
    expectedRegistryHash: REGISTRY_HASH,
    capabilityPlan: plan(goal, capabilityIds),
    ...extras,
  });
}

describe('FCR skill router trust gate', () => {
  it('fails closed without a Chief plan while keeping the Founder Council automatic', () => {
    const decision = routeFcrSkills({
      goal: 'Repair the repository.',
      action: 'write',
      projectSlug: 'founder-control-room',
      expectedHeadSha: HEAD,
      expectedRegistryHash: REGISTRY_HASH,
      repository: { projectId: 'founder-control-room', provider: 'github' },
    });

    expect(decision.contract).toBe(FCR_SKILL_ROUTER_CONTRACT);
    expect(decision.status).toBe('blocked');
    expect(decision.plannedCapabilityIds).toEqual([]);
    expect(decision.automaticCouncilLenses).toEqual([...FCR_AUTOMATIC_COUNCIL_LENSES]);
    expect(decision.requiredParallelLenses).toEqual([...FCR_REQUIRED_PARALLEL_LENSES]);
    expect(decision.missingParallelLenses).toEqual([]);
    expect(decision.errors).toContain('Chief AI capability plan is required before FCR may accept a skill route');
    expect(decision.executionAllowed).toBe(false);
  });

  it('applies the Founder Council even when Chief does not repeat the lenses or the user invokes no slash commands', () => {
    const goal = 'Plan the next smallest build.';
    const decision = routeFcrSkills({
      goal,
      action: 'plan',
      projectSlug: 'founder-control-room',
      expectedHeadSha: HEAD,
      expectedRegistryHash: REGISTRY_HASH,
      capabilityPlan: plan(goal, ['juss-chief-ai'], { strategicLenses: ['truthmode'] }),
    });

    expect(decision.status).toBe('ready_for_runtime_discovery');
    expect(decision.automaticCouncilLenses).toEqual([
      'human',
      'futureyou',
      'truthmode',
      'confess',
      'ultrathink',
      'steal',
      'redteam',
      'lindymode',
      'l99',
      'ooda',
      'hormozi',
      'billgates',
      'elonmusk',
      'firstprinciples',
      'socrates',
      'antiadvice',
      'unlearn',
      'loop',
      'product-design',
      'data-analytics',
      'deep-research',
    ]);
    expect(decision.requiredParallelLenses).toEqual([...FCR_REQUIRED_PARALLEL_LENSES]);
    expect(decision.missingParallelLenses).toEqual([]);
    expect(decision.errors).not.toEqual(expect.arrayContaining([
      expect.stringMatching(/missing required RayOS lens/),
    ]));
    expect(decision.requiredProof.join(' ')).toMatch(/Founder Council is applied automatically in code/);
    expect(decision.requiredProof.join(' ')).toMatch(/two separate passes/);
    expect(decision.requiredProof.join(' ')).toMatch(/Steal adapts principles/);
  });

  it('accepts Chief AI capability selection without reconstructing the stack from prompt keywords', () => {
    const goal = 'Audit the repository and prepare the smallest safe repair.';
    const decision = route(goal, 'write', ['goalfix', 'repo-truth'], {
      repository: { projectId: 'founder-control-room', provider: 'forgejo' },
    });

    expect(decision.status).toBe('ready_for_runtime_discovery');
    expect(decision.plannedCapabilityIds).toEqual(['goalfix', 'repo-truth']);
    expect(decision.missingParallelLenses).toEqual([]);
    expect(decision.requiredTools).toContain('forgejo');
    expect(decision.requiredTools).not.toContain('github');
    expect(decision.requiredProof).toContain('repository evidence resolved through RepositoryProvider:forgejo');
    expect(decision.requiredProof.join(' ')).toMatch(/Product Design/);
    expect(decision.requiredProof.join(' ')).toMatch(/Data Analytics/);
    expect(decision.requiredProof.join(' ')).toMatch(/Deep Research/);
    expect(decision.runtimeDiscoveryRequired).toBe(true);
  });

  it('rejects a plan bound to the wrong capability registry', () => {
    const goal = 'Plan the next move.';
    const decision = routeFcrSkills({
      goal,
      action: 'plan',
      projectSlug: 'founder-control-room',
      expectedHeadSha: HEAD,
      expectedRegistryHash: 'd'.repeat(64),
      capabilityPlan: plan(goal, ['juss-chief-ai']),
    });

    expect(decision.status).toBe('blocked');
    expect(decision.errors).toContain('capability plan registry hash does not match the authoritative registry');
  });

  it('preserves explicit /sales /devil requirements and blocks an incomplete commercial plan', () => {
    const goal = '/sales /devil construct the strongest truthful offer.';
    const incomplete = route(goal, 'draft', ['sales']);

    expect(incomplete.policyRequiredCapabilityIds).toEqual(expect.arrayContaining(['sales', 'devil']));
    expect(incomplete.missingPolicyCapabilityIds).toContain('devil');
    expect(incomplete.status).toBe('blocked');

    const complete = route(goal, 'draft', ['sales', 'devil']);
    expect(complete.status).toBe('ready_for_runtime_discovery');
  });

  it('routes messaging through the unified-growth-inbox policy gate without authorizing send', () => {
    const goal = 'Draft an email reply for this lead.';
    const blocked = route(goal, 'draft', ['juss-chief-ai']);

    expect(blocked.policyRequiredCapabilityIds).toContain('unified-growth-inbox');
    expect(blocked.status).toBe('blocked');

    const ready = route(goal, 'draft', ['unified-growth-inbox']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.requiredProof.join(' ')).toMatch(/draft_only/);
    expect(ready.executionAllowed).toBe(false);
  });

  it.each(['migrate', 'rollback'] as const)('classifies %s as a privileged mutation action', (action) => {
    const goal = action === 'migrate' ? 'Migrate the Supabase schema.' : 'Roll back the deployment.';
    const decision = route(goal, action, ['goalfix']);

    expect(decision.mutationRequested).toBe(true);
    expect(decision.requiredProof).toContain('action-specific authority, approval, rollback, and execution receipt');
    expect(decision.executionAllowed).toBe(false);
  });

  it('routes every explicit project design command through one shared bounded capability', () => {
    const goal = '/layout tighten the project control room.';
    const blocked = route(goal, 'write', ['juss-chief-ai']);

    expect(blocked.designCommandIds).toEqual(['layout']);
    expect(blocked.policyRequiredCapabilityIds).toContain('control-room-design-implementation');
    expect(blocked.missingPolicyCapabilityIds).toContain('control-room-design-implementation');
    expect(blocked.requiredTools).toContain('playwright');
    expect(blocked.requiredProof.join(' ')).toContain('/layout');
    expect(blocked.status).toBe('blocked');

    const ready = route(goal, 'write', ['control-room-design-implementation']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.designCommandIds).toEqual(['layout']);
    expect(ready.requiredProof).toContain('exact-head Playwright evidence for UI/runtime claims');
    expect(ready.executionAllowed).toBe(false);
  });

  it('deduplicates the shared capability while preserving the ordered design command chain', () => {
    const goal = '/typeset /spacing tune the control room.';
    const decision = route(goal, 'write', ['control-room-design-implementation']);

    expect(decision.designCommandIds).toEqual(['typeset', 'spacing']);
    expect(decision.policyRequiredCapabilityIds.filter((id) => id === 'control-room-design-implementation')).toHaveLength(1);
    expect(decision.requiredTools).toContain('playwright');
    expect(decision.status).toBe('ready_for_runtime_discovery');
  });

  it('does not add merge-review gates to ordinary UI review language', () => {
    const goal = 'Review the mobile UI in Playwright.';
    const decision = route(goal, 'review', ['control-room-design-implementation']);

    expect(decision.status).toBe('ready_for_runtime_discovery');
    expect(decision.requiredTools).toContain('playwright');
    expect(decision.requiredProof).toContain('exact-head Playwright evidence for UI/runtime claims');
    expect(decision.requiredProof).not.toContain('exact-head checks and unresolved review-thread state');
  });

  it('adds merge-review proof only when repository context and merge/review action are both present', () => {
    const goal = 'Review this pull request before merge.';
    const decision = route(goal, 'review', ['review-verify-merge'], {
      repository: { projectId: 'founder-control-room', provider: 'github' },
    });

    expect(decision.requiredProof).toContain('exact-head checks and unresolved review-thread state');
    expect(decision.requiredTools).toContain('github');
  });


  it('binds explicit Attack/godmode to the non-authorizing companion skill', () => {
    const goal = 'Attack/godmode repair this repository and prove the exact result.';
    const repository = { projectId: 'founder-control-room', provider: 'github' };

    const blocked = route(goal, 'write', ['goalfix'], { repository });
    expect(blocked.policyRequiredCapabilityIds).toContain('ultrathink-attack-godmode');
    expect(blocked.missingPolicyCapabilityIds).toContain('ultrathink-attack-godmode');
    expect(blocked.status).toBe('blocked');

    const ready = route(goal, 'write', ['ultrathink-attack-godmode'], { repository });
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.policyRequiredCapabilityIds).toContain('ultrathink-attack-godmode');
    expect(ready.requiredProof).toContain('action-specific authority, approval, rollback, and execution receipt');
    expect(ready.executionAllowed).toBe(false);
  });


  it('makes natural-language URL repair intent policy-required before Chief plan validation', () => {
    const goal = 'Test this website URL in the browser, find issues, and repair verified defects.';
    const repository = { projectId: 'founder-control-room', provider: 'github' };

    const blocked = route(goal, 'write', ['goalfix'], { repository });
    expect(blocked.policyRequiredCapabilityIds).toContain('urlfix');
    expect(blocked.missingPolicyCapabilityIds).toContain('urlfix');
    expect(blocked.status).toBe('blocked');

    const ready = route(goal, 'write', ['urlfix'], { repository });
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.requiredTools).toEqual(expect.arrayContaining(['github', 'playwright']));
    expect(ready.requiredProof.join(' ')).toMatch(/ownership and live runtime identity/);
    expect(ready.requiredProof.join(' ')).toMatch(/same failing browser path/);
    expect(ready.executionAllowed).toBe(false);
  });

  it('requires repository context before a mutating GODMODE repair can reach runtime discovery', () => {
    const goal = '/godmode fix this';

    const withoutRepository = route(goal, 'write', ['ultrathink-attack-godmode']);
    expect(withoutRepository.status).not.toBe('ready_for_runtime_discovery');
    expect(withoutRepository.executionAllowed).toBe(false);

    const repository = { projectId: 'founder-control-room', provider: 'github' };
    const withRepository = route(goal, 'write', ['ultrathink-attack-godmode'], { repository });
    expect(withRepository.executionAllowed).toBe(false);
  });

  it('routes /urlfix through Playwright, ownership proof, and same-path regression proof', () => {
    const goal = '/urlfix https://foundercontrolroom.org repair verified browser defects.';
    const repository = { projectId: 'founder-control-room', provider: 'github' };

    const blocked = route(goal, 'write', ['goalfix'], { repository });
    expect(blocked.policyRequiredCapabilityIds).toContain('urlfix');
    expect(blocked.missingPolicyCapabilityIds).toContain('urlfix');
    expect(blocked.requiredTools).toEqual(expect.arrayContaining(['github', 'playwright']));
    expect(blocked.status).toBe('blocked');

    const ready = route(goal, 'write', ['urlfix'], { repository });
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.requiredTools).toEqual(expect.arrayContaining(['github', 'playwright']));
    expect(ready.requiredProof.join(' ')).toMatch(/ownership and live runtime identity/);
    expect(ready.requiredProof.join(' ')).toMatch(/same failing browser path/);
    expect(ready.executionAllowed).toBe(false);
  });

  it('does not read command aliases inside URL path segments', () => {
    const decision = route('Test https://example.com/receipt in the browser and repair verified defects.', 'write', ['urlfix'], {
      repository: { projectId: 'founder-control-room', provider: 'github' },
    });
    expect(decision.policyRequiredCapabilityIds).not.toContain('continuity-proof-ledger');
  });

  it('ignores GODMODE and other markers that appear only inside URLs', () => {
    const decision = route('Test https://example.com/godmode and repair the issue in the browser.', 'write', ['urlfix'], {
      repository: { projectId: 'founder-control-room', provider: 'github' },
    });
    expect(decision.policyRequiredCapabilityIds).not.toContain('ultrathink-attack-godmode');
  });

  it('requires repository context for GODMODE regardless of action', () => {
    const review = route('/godmode audit this implementation.', 'review', ['ultrathink-attack-godmode']);
    expect(review.status).not.toBe('ready_for_runtime_discovery');
    expect(review.executionAllowed).toBe(false);
  });

  it('requires repository context for repair-to-proof regardless of action', () => {
    const review = route('/repair-to-proof release proof.', 'review', ['repair-to-proof']);
    expect(review.status).not.toBe('ready_for_runtime_discovery');
    expect(review.executionAllowed).toBe(false);
  });

  it('requires repository context before a mutating repair-to-proof route is accepted', () => {
    const ready = route('repair-to-proof confirm the exact head.', 'write', ['repair-to-proof']);
    expect(ready.status).not.toBe('ready_for_runtime_discovery');
    expect(ready.executionAllowed).toBe(false);
  });

  it('requires the proof and continuity companions when they are explicitly named', () => {
    for (const [goal, skill] of [
      ['/repair-to-proof confirm the exact head.', 'repair-to-proof'],
      ['/continuity record the handoff state.', 'continuity-proof-ledger'],
      ['/receipt record the handoff state.', 'continuity-proof-ledger'],
    ] as const) {
      const decision = route(goal, 'write', ['juss-chief-ai']);
      expect(decision.policyRequiredCapabilityIds).toContain(skill);
      expect(decision.missingPolicyCapabilityIds).toContain(skill);
      expect(decision.status).toBe('blocked');
    }
  });

  it('honors a leading unprefixed repair-to-proof but not prose mentions', () => {
    const blocked = route('repair-to-proof confirm the exact head.', 'write', ['juss-chief-ai']);
    expect(blocked.policyRequiredCapabilityIds).toContain('repair-to-proof');
    expect(blocked.status).toBe('blocked');

    const prose = route('Yesterday the repair-to-proof run was discussed in the review notes.', 'write', ['juss-chief-ai']);
    expect(prose.policyRequiredCapabilityIds).not.toContain('repair-to-proof');
  });

  it.each(['remember this approved decision.', '/remember record the approved decision.', 'Please remember this.', '/aware /5w1h /remember this.', 'And remember this too.', 'Btw remember this.', 'Btw, remember this.', 'Begin and remember this.', 'Also remember this.', 'Continue and remember this.', 'By the way, please remember this.'])('routes an explicit remember request through the existing non-authorizing continuity skill: %s', (goal) => {
    const blocked = route(goal, 'plan', ['juss-chief-ai']);
    expect(blocked.explicitCommandIds).toContain('continuity');
    expect(blocked.missingPolicyCapabilityIds).toContain('continuity-proof-ledger');
    expect(blocked.status).toBe('blocked');
    const ready = route(goal, 'plan', ['continuity-proof-ledger']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.requiredProof.join(' ')).toMatch(/5W1H/);
    expect(ready.requiredProof.join(' ')).toMatch(/NOT_PERSISTED/);
    expect(ready.executionAllowed).toBe(false);
  });

  it.each(['Review the word remember.', 'Explain "/remember".', '"/remember this"', '> /remember this', 'Read https://example.com/remember', 'Do not remember this.', 'Remember when we discussed this?', 'Remembered state is historical.', 'Review the quoted command: /remember this.', 'Begin and do not remember this.', 'Btw, the quoted command is /remember this.', 'And remember when we discussed this?', 'Also explain /remember.'])('does not infer memory permission from non-command text: %s', (goal) => {
    const decision = route(goal, 'plan', ['juss-chief-ai']);
    expect(decision.policyRequiredCapabilityIds).not.toContain('continuity-proof-ledger');
    expect(decision.explicitCommandIds).not.toContain('continuity');
    expect(decision.executionAllowed).toBe(false);
  });

  it('requires explicitly named skills to be present in the Chief AI plan', () => {
    const goal = '/goalfix repair this regression.';
    const decision = route(goal, 'write', ['juss-chief-ai']);

    expect(decision.policyRequiredCapabilityIds).toContain('goalfix');
    expect(decision.missingPolicyCapabilityIds).toContain('goalfix');
    expect(decision.status).toBe('blocked');
  });
});

describe('builder-first task-scoped plugin discovery', () => {
  it('requires repository context for explicit build writes and never grants execution', () => {
    const blocked = route('/build improve the implementation', 'write', ['juss-chief-ai']);
    expect(blocked.status).toBe('blocked');
    expect(blocked.errors).toContain('authoritative repository context is required for repository work');
    expect(blocked.executionAllowed).toBe(false);
  });

  it('routes game implementation to actual scene, license and capture proof', () => {
    const decision = route('/build improve WebGL game lighting and materials', 'write', ['juss-chief-ai'], {
      repository: { projectId: 'iminyocity', provider: 'github' },
    });
    expect(decision.suggestedToolIds).toEqual(expect.arrayContaining(['github', 'game-development-studio', 'product-design', 'font-pairing']));
    expect(decision.requiredProof.join(' ')).toMatch(/license-verified/);
    expect(decision.requiredProof.join(' ')).toMatch(/actual playable renderer/);
    expect(decision.executionAllowed).toBe(false);
  });

  it('routes typography to design and font discovery without claiming availability', () => {
    const decision = route('Review the dashboard typography and font hierarchy', 'review', ['juss-chief-ai']);
    expect(decision.suggestedToolIds).toEqual(expect.arrayContaining(['product-design', 'font-pairing']));
    expect(decision.suggestedToolIds).not.toContain('game-development-studio');
    expect(decision.requiredProof.join(' ')).toMatch(/approved product brand/);
    expect(decision.executionAllowed).toBe(false);
  });

  it('does not attach unrelated plugins to a backend-only repair', () => {
    const decision = route('Repair repository CI tests', 'write', ['goalfix'], {
      repository: { projectId: 'founder-control-room', provider: 'forgejo' },
    });
    expect(decision.suggestedToolIds).toEqual(['forgejo']);
    expect(decision.suggestedToolIds).not.toContain('github');
    expect(decision.executionAllowed).toBe(false);
  });

  it('does not infer game or font intent from URL paths alone', () => {
    const decision = route('Inspect https://example.com/game/font', 'inspect', ['juss-chief-ai']);
    expect(decision.suggestedToolIds).not.toContain('game-development-studio');
    expect(decision.suggestedToolIds).not.toContain('font-pairing');
  });
});

describe('product designer team scope', () => {
  it('selects the game specialist only for a game build and leaves execution disabled', () => {
    const result = route('/build improve game WebGL materials', 'write', ['juss-chief-ai'], {
      repository: { projectId: 'iminyocity', provider: 'github' },
    });
    expect(result.productDesignerRoleIds).toContain('game-visual-specialist');
    expect(result.executionAllowed).toBe(false);
    expect(route('Repair repository CI', 'write', ['goalfix'], {
      repository: { projectId: 'founder-control-room', provider: 'github' },
    }).productDesignerRoleIds).toEqual([]);
  });
});

  it('returns a deterministic economy budget without suppressing required proof or authorizing execution', () => {
    const goal = '/brokefounder/ultrathink/devil/godmode repair the repository';
    const result = route(goal, 'write', ['ultrathink-attack-godmode','devil'], {repository:{projectId:'founder-control-room',provider:'github'}});
    expect(result.executionBudget).toMatchObject({mode:'economy',depth:'deep',recommendedNewModelPasses:0,preserveRequiredVerification:true,executionAuthorized:false});
    expect(result.requiredProof.join(' ')).toContain('Usage audit:');
    expect(result.executionAllowed).toBe(false);
  });


describe('/superthink and /superspeed command routing', () => {
  it('requires the named founder-native capabilities without granting execution', () => {
    const goal = '/superthink /superspeed';
    const blocked = route(goal, 'write', ['goalfix']);
    expect(blocked.policyRequiredCapabilityIds).toEqual(expect.arrayContaining(['superthink', 'superspeed']));
    expect(blocked.missingPolicyCapabilityIds).toEqual(expect.arrayContaining(['superthink', 'superspeed']));
    expect(blocked.status).toBe('blocked');
    const ready = route(goal, 'write', ['superthink', 'superspeed']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.executionAllowed).toBe(false);
    expect(ready.requiredProof.join(' ')).toMatch(/action-specific authority/);
  });
});

describe('/makeover command routing', () => {
  it('requires the project modernization skill without granting execution', () => {
    const goal = '/makeover';
    const blocked = route(goal, 'write', ['goalfix']);
    expect(blocked.policyRequiredCapabilityIds).toContain('makeover');
    expect(blocked.missingPolicyCapabilityIds).toContain('makeover');
    expect(blocked.status).toBe('blocked');
    const ready = route(goal, 'write', ['makeover']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.executionAllowed).toBe(false);
  });
});

describe('/compete command routing', () => {
  it('requires a hash-bound Chief plan containing the compete capability', () => {
    const goal = '/compete';
    const blocked = route(goal, 'plan', ['juss-chief-ai']);
    expect(blocked.explicitCommandIds).toContain('compete');
    expect(blocked.missingPolicyCapabilityIds).toContain('compete');
    expect(blocked.status).toBe('blocked');
    const ready = route(goal, 'plan', ['compete']);
    expect(ready.status).toBe('ready_for_runtime_discovery');
    expect(ready.requiredProof.join(' ')).toMatch(/identical workload/);
    expect(ready.requiredProof.join(' ')).toMatch(/spending authority/);
    expect(ready.executionAllowed).toBe(false);
  });
  it('deduplicates composed commands without inferring execution authority', () => {
    const decision = route('/compete/compete', 'plan', ['compete']);
    expect(decision.policyRequiredCapabilityIds.filter(id => id === 'compete')).toHaveLength(1);
    expect(decision.explicitCommandIds.filter(id => id === 'compete')).toHaveLength(1);
    expect(decision.executionAllowed).toBe(false);
  });
  it('does not interpret a URL path or ordinary prose as an explicit compete command', () => {
    for (const goal of ['Compare https://example.com/compete', 'How can we compete?']) {
      const decision = route(goal, 'plan', ['juss-chief-ai']);
      expect(decision.policyRequiredCapabilityIds).not.toContain('compete');
      expect(decision.explicitCommandIds).not.toContain('compete');
    }
  });
});
