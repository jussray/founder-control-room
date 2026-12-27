import { describe, expect, it } from 'vitest';
import { planFounderOsLab } from '../engine.js';
import { FOUNDER_OS_LAB_PROJECT_ADAPTERS } from '../projectAdapters.js';

const foundAdapter = FOUNDER_OS_LAB_PROJECT_ADAPTERS.find(
  (candidate) => candidate.id === 'sekret-bip',
);
if (!foundAdapter) throw new Error('sekret-bip adapter missing');
const ADAPTER = foundAdapter;

function contractUrls(paths: readonly string[] = ADAPTER.requiredContractPaths) {
  return paths.map(
    (path) => `https://github.com/jussray/Sekret-Bip/blob/${ADAPTER.auditedSourceHead}/${path}`,
  );
}

function project(overrides: Record<string, unknown> = {}) {
  return {
    id: 'sekret-bip' as const,
    sourceRepository: ADAPTER.repository,
    sourceCommitSha: ADAPTER.auditedSourceHead,
    contractUrls: contractUrls(),
    ...overrides,
  };
}

describe('Se’kret Bip Founder OS project adapter', () => {
  it('binds one portfolio identity to the audited repository and exact source head', () => {
    expect(FOUNDER_OS_LAB_PROJECT_ADAPTERS).toHaveLength(3);
    expect(ADAPTER).toMatchObject({
      id: 'sekret-bip',
      adapterId: 'sekret-bip-project-preview',
      name: 'Se’kret Bip',
      repository: 'jussray/Sekret-Bip',
      auditedSourceHead: '183d6603c6f59e1f42885cc35c88a08ae0b73bc3',
      authorityOwner: 'founder-control-room',
      mode: 'preview',
      executionAllowed: false,
      allowedActions: ['inspect', 'plan'],
      legacyInternalIdsPreserved: true,
      editableOutputRequired: true,
      sourceTraceRequired: true,
      factualAiIdentityRequired: true,
    });
    expect(ADAPTER.canonicalDisplayNames).toEqual(['Night', 'Suhana', 'Sy', 'Cloud', 'Jah']);
    expect(ADAPTER.forbiddenDisplayNames).toEqual(['Suhanna']);
    expect(ADAPTER.rules).toContain('Jah is the canonical display spelling of the existing ja visual/lore identity; the legacy ja identifier stays intact.');
    expect(ADAPTER.rules).toContain('Se’kret remains the distinct visible continuity identity; internal reasoning identity remains separate and non-public.');
    expect(ADAPTER.rules).toContain('Legacy internal companion identifiers remain preserved unless separately migrated; legacy display names are compatibility aliases only.');
    expect(ADAPTER.requiredContractPaths).toEqual([
      'app/index.tsx',
      'screens/WebWelcomeScreen.tsx',
      'constants/frontDoorTheme.ts',
      'docs/COMPANION_NAME_CANON.md',
      'docs/FRONT_DOOR_VARIANTS.md',
      'implementation-ledger.extensions/human-ai-identity-contract.json',
      'test/dual-front-door-contract.test.mjs',
    ]);
    expect(ADAPTER.auditedContractBlobs).toMatchObject({
      'app/index.tsx': '33821c2bd69a02086c3f42c2d5ae421589d6d318',
      'screens/WebWelcomeScreen.tsx': '3e040344ea9dc1f96f4d041ea06572c859a0fef5',
      'constants/frontDoorTheme.ts': '8e296dc2a546766c1a4fbefafdd4e11e7ad73dc2',
      'docs/COMPANION_NAME_CANON.md': '72452ab9634cb84d4ea4d809b4a22342901bd864',
      'test/dual-front-door-contract.test.mjs': '877c14583f63dcabcc2ca332615c403b6f60cfd8',
    });
  });

  it('produces a source-bound read-only repository inspection preview', () => {
    const plan = planFounderOsLab({
      goal: 'Inspect Se’kret Bip canon before proposing a change.',
      action: 'inspect',
      command: 'truthmode',
      provider: 'github',
      project: project(),
    });

    expect(plan.readiness).toBe('ready_for_review');
    expect(plan.route.project).toMatchObject({
      id: 'sekret-bip',
      repository: 'jussray/Sekret-Bip',
      sourceCommitSha: ADAPTER.auditedSourceHead,
      auditedSourceHead: ADAPTER.auditedSourceHead,
      audience: null,
      supported: true,
      executionAllowed: false,
      contractPathsObserved: ADAPTER.requiredContractPaths,
      contractPathsMissing: [],
      legacyInternalIdsPreserved: true,
      factualAiIdentityRequired: true,
    });
    expect(plan.route.project?.rules).toEqual(expect.arrayContaining([
      'Jah is the canonical display spelling of the existing ja visual/lore identity; the legacy ja identifier stays intact.',
      'Se’kret remains the distinct visible continuity identity; internal reasoning identity remains separate and non-public.',
    ]));
    expect(plan.route.capabilities).toEqual(expect.arrayContaining([
      'project-canon-validation',
      'editable-design-preview',
    ]));
    expect(plan.route.adapters).toContain('sekret-bip-project-preview');
    expect(plan.authority.executionAllowed).toBe(false);
    expect(plan.isolation.providerCalls).toBe(false);
    expect(plan.nextGate).toContain('authoritative project repository');
  });

  it('requires explicit audience and editable source-traced rules for Figma previews', () => {
    const plan = planFounderOsLab({
      goal: 'Visualize the teen front door as editable layers.',
      action: 'plan',
      command: 'visualize',
      provider: 'figma',
      project: project({ audience: 'teen' }),
    });

    expect(plan.readiness).toBe('ready_for_review');
    expect(plan.route.project).toMatchObject({
      audience: 'teen',
      editableOutputRequired: true,
      sourceTraceRequired: true,
      canonicalDisplayNames: ['Night', 'Suhana', 'Sy', 'Cloud', 'Jah'],
      forbiddenDisplayNames: ['Suhanna'],
      executionAllowed: false,
    });
    expect(plan.truth.verified.join(' ')).toContain('audience');
    expect(plan.authority.executionAllowed).toBe(false);
  });

  it('blocks Figma previews without an audience or approved design lens', () => {
    const missingAudience = planFounderOsLab({
      goal: 'Visualize the front door.',
      action: 'plan',
      command: 'visualize',
      provider: 'figma',
      project: project(),
    });
    expect(missingAudience.readiness).toBe('blocked');
    expect(missingAudience.truth.blocked.join(' ')).toContain(
      'require an explicit teen or bip-jr presentation audience',
    );

    const wrongLens = planFounderOsLab({
      goal: 'Visualize the front door.',
      action: 'plan',
      command: 'truthmode',
      provider: 'figma',
      project: project({ audience: 'bip-jr' }),
    });
    expect(wrongLens.readiness).toBe('blocked');
    expect(wrongLens.truth.blocked.join(' ')).toContain(
      'require the visualize or build command lens',
    );
  });

  it('fails closed for repository, source-head, and project-contract drift', () => {
    const wrongRepository = planFounderOsLab({
      goal: 'Inspect a project copy.',
      action: 'inspect',
      provider: 'github',
      project: project({ sourceRepository: 'another-owner/Sekret-Bip' }),
    });
    expect(wrongRepository.readiness).toBe('blocked');
    expect(wrongRepository.truth.blocked.join(' ')).toContain(
      'sourceRepository must be exactly jussray/Sekret-Bip',
    );

    const staleHead = planFounderOsLab({
      goal: 'Inspect an unaudited head.',
      action: 'inspect',
      provider: 'github',
      project: project({ sourceCommitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }),
    });
    expect(staleHead.readiness).toBe('blocked');
    expect(staleHead.truth.blocked.join(' ')).toContain('has not been audited');

    const missingContract = planFounderOsLab({
      goal: 'Inspect incomplete project evidence.',
      action: 'inspect',
      provider: 'github',
      project: project({
        contractUrls: contractUrls(ADAPTER.requiredContractPaths.slice(0, -1)),
      }),
    });
    expect(missingContract.readiness).toBe('blocked');
    expect(missingContract.route.project?.contractPathsMissing).toEqual([
      'test/dual-front-door-contract.test.mjs',
    ]);
    expect(missingContract.truth.blocked.join(' ')).toContain(
      'is missing exact-head project contract URLs',
    );
  });

  it('rejects lookalike, wrong-ref, and noncanonical contract URLs', () => {
    const badUrls = [
      `https://example.com/jussray/Sekret-Bip/blob/${ADAPTER.auditedSourceHead}/docs/COMPANION_NAME_CANON.md`,
      `https://github.com/jussray/Sekret-Bip/blob/main/docs/COMPANION_NAME_CANON.md`,
      `https://github.com/jussray//Sekret-Bip/blob/${ADAPTER.auditedSourceHead}/docs/COMPANION_NAME_CANON.md`,
    ];

    for (const badUrl of badUrls) {
      const urls = contractUrls().filter((url) => !url.endsWith('/docs/COMPANION_NAME_CANON.md'));
      urls.push(badUrl);
      const plan = planFounderOsLab({
        goal: 'Inspect project canon.',
        action: 'inspect',
        provider: 'github',
        project: project({ contractUrls: urls }),
      });
      expect(plan.readiness).toBe('blocked');
      expect(plan.route.project?.contractPathsMissing).toContain('docs/COMPANION_NAME_CANON.md');
    }
  });

  it('refuses mutating actions and unrelated providers in V1', () => {
    const deploy = planFounderOsLab({
      goal: 'Deploy Se’kret Bip from Founder Control Room.',
      action: 'deploy-code',
      command: 'goalfix',
      provider: 'cloudflare',
      approval: {
        id: 'founder-approved:project-adapter-test',
        actions: ['deploy-code'],
      },
      project: project({ audience: 'teen' }),
    });
    expect(deploy.readiness).toBe('blocked');
    expect(deploy.truth.blocked.join(' ')).toContain(
      'adapter supports only inspect and plan previews in V1',
    );
    expect(deploy.authority.executionAllowed).toBe(false);

    const crm = planFounderOsLab({
      goal: 'Route Se’kret Bip canon into CRM.',
      action: 'plan',
      command: 'truthmode',
      provider: 'hubspot',
      project: project(),
    });
    expect(crm.readiness).toBe('blocked');
    expect(crm.truth.blocked.join(' ')).toContain(
      'hubspot is not an allowed sekret-bip preview provider',
    );
    expect(crm.authority.executionAllowed).toBe(false);
  });
  it('rejects the predecessor Bip source head after the reviewed front-door refresh', () => {
    for (const sourceCommitSha of [
      'b3e9db2e4e38a3542ce4d9b3991ac44a34d5b85c',
      'c10de5a10250c24843736d4f496b73f4e1367a8e',
    ]) {
      const plan = planFounderOsLab({
        goal: 'Inspect an outdated front-door snapshot.',
        action: 'inspect',
        provider: 'github',
        project: project({ sourceCommitSha }),
      });
      expect(plan.readiness).toBe('blocked');
      expect(plan.truth.blocked.join(' ')).toContain('has not been audited');
      expect(plan.authority.executionAllowed).toBe(false);
    }
  });

});
