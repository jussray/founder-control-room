import { getPortfolioProject } from '../config/portfolio.js';
import type {
  FounderOsLabAction,
  FounderOsLabAdapterId,
  FounderOsLabCapabilityId,
  FounderOsLabCommandId,
  FounderOsLabProjectAdapterId,
  FounderOsLabProjectAudience,
  FounderOsLabProjectRoute,
  FounderOsLabProviderId,
  FounderOsLabRequest,
} from './contracts.js';

interface FounderOsLabProjectAdapterDescriptor {
  id: FounderOsLabProjectAdapterId;
  adapterId: FounderOsLabAdapterId;
  name: string;
  repository: string;
  auditedSourceHead: string;
  auditedContractBlobs: Readonly<Record<string, string>>;
  authorityOwner: 'founder-control-room';
  mode: 'preview';
  executionAllowed: false;
  allowedActions: readonly FounderOsLabAction[];
  allowedProviders: readonly FounderOsLabProviderId[];
  allowedAudiences: readonly FounderOsLabProjectAudience[];
  capabilities: readonly FounderOsLabCapabilityId[];
  requiredContractPaths: readonly string[];
  rules: readonly string[];
  canonicalDisplayNames: readonly string[];
  forbiddenDisplayNames: readonly string[];
  legacyInternalIdsPreserved: boolean;
  editableOutputRequired: boolean;
  sourceTraceRequired: boolean;
  factualAiIdentityRequired: boolean;
  rollback: string;
}

export interface FounderOsLabProjectResolution {
  route: FounderOsLabProjectRoute | null;
  errors: string[];
  capabilities: FounderOsLabCapabilityId[];
  adapters: FounderOsLabAdapterId[];
}

interface NormalizedContractUrls {
  values: string[];
  validShape: boolean;
}

const EXACT_COMMIT_SHA = /^[0-9a-f]{40}$/i;
const SEKRET_BIP_REPOSITORY = 'jussray/Sekret-Bip';
const SEKRET_BIP_AUDITED_HEAD = '183d6603c6f59e1f42885cc35c88a08ae0b73bc3';
const SEKRET_BIP_AUDITED_CONTRACT_BLOBS = {
  'app/index.tsx': '33821c2bd69a02086c3f42c2d5ae421589d6d318',
  'screens/WebWelcomeScreen.tsx': '3e040344ea9dc1f96f4d041ea06572c859a0fef5',
  'constants/frontDoorTheme.ts': '8e296dc2a546766c1a4fbefafdd4e11e7ad73dc2',
  'docs/COMPANION_NAME_CANON.md': '72452ab9634cb84d4ea4d809b4a22342901bd864',
  'docs/FRONT_DOOR_VARIANTS.md': '06fbb31f88d7f64a965a19f60d4fc480326eae78',
  'implementation-ledger.extensions/human-ai-identity-contract.json': '2266fb7f8bf51506011d976f5907e9656da5a67b',
  'test/dual-front-door-contract.test.mjs': '877c14583f63dcabcc2ca332615c403b6f60cfd8',
} as const;
const CHIEF_AI_REPOSITORY = 'jussray/chief-ai-machine';
const CHIEF_AI_AUDITED_HEAD = 'f3e66f60e12804e616b4b0cd718194792b741725';
const CHIEF_AI_AUDITED_CONTRACT_BLOBS = {
  'src/domain/capability-plan.js': '7b0c2e8d2bbbfce6a0b053134cc79ee3e0a17ec5',
  'src/domain/capability-registry.js': '5b1c6e39a9ec675e03032a480ff00c2967479f22',
  'src/domain/merge-intent.js': 'ba7b3d1ff4dbc846d79489ec9ffb0c346597b559',
  'config/founder-chief-pair.contract.json': 'dd008420e1a91e78516b45d9e27de89344abf432',
  'e2e/chief-capability-plan.pw.mjs': '4b8046510ad67643972fc51bc5c703e076dc4e80',
} as const;
const TRUTH_WEAVER_REPOSITORY = 'jussray/truth-weaver';
const TRUTH_WEAVER_AUDITED_HEAD = '7827ac639065ababb5db6c08b5579729f627ee7b';
const TRUTH_WEAVER_AUDITED_CONTRACT_BLOBS = {
  'AGENTS_FOUNDER_INTELLIGENCE.md': '6ea8d49ec2923f87f0a4d47f3f85916f5f8b4435',
  'src/lib/notice-analyzer.server.ts': '01a314cffc923f42fdf6f2a48083bd1532f2add3',
  'src/lib/notice-offers.ts': '3d300d28c8bcaa45285dba9dc5cd76feb6931bbd',
  'src/lib/commerce/report-catalog.ts': '42e503d3a1a02724359980ed7447ca2249a55a60',
} as const;

export const FOUNDER_OS_LAB_PROJECT_ADAPTERS: readonly FounderOsLabProjectAdapterDescriptor[] = [
  {
    id: 'sekret-bip',
    adapterId: 'sekret-bip-project-preview',
    name: 'Se’kret Bip',
    repository: SEKRET_BIP_REPOSITORY,
    auditedSourceHead: SEKRET_BIP_AUDITED_HEAD,
    auditedContractBlobs: SEKRET_BIP_AUDITED_CONTRACT_BLOBS,
    authorityOwner: 'founder-control-room',
    mode: 'preview',
    executionAllowed: false,
    allowedActions: ['inspect', 'plan'],
    allowedProviders: ['chatgpt', 'claude', 'codex', 'github', 'figma'],
    allowedAudiences: ['teen', 'bip-jr'],
    capabilities: ['project-canon-validation', 'editable-design-preview'],
    requiredContractPaths: Object.keys(SEKRET_BIP_AUDITED_CONTRACT_BLOBS),
    rules: [
      'Display canon is Night, Suhana, Sy, Cloud, and Jah; Suhanna is forbidden.',
      'Jah is the canonical display spelling of the existing ja visual/lore identity; the legacy ja identifier stays intact.',
      'Se’kret remains the distinct visible continuity identity; internal reasoning identity remains separate and non-public.',
      'Teen and Bip Jr are presentation audiences, not account roles.',
      'Legacy internal companion identifiers remain preserved unless separately migrated; legacy display names are compatibility aliases only.',
      'Editable output, source trace, and factual AI identity boundaries remain required.',
    ],
    canonicalDisplayNames: ['Night', 'Suhana', 'Sy', 'Cloud', 'Jah'],
    forbiddenDisplayNames: ['Suhanna'],
    legacyInternalIdsPreserved: true,
    editableOutputRequired: true,
    sourceTraceRequired: true,
    factualAiIdentityRequired: true,
    rollback: 'Discard the project preview; no Se’kret Bip repository, design, provider, account, or runtime state changes.',
  },
  {
    id: 'chief-ai-machine',
    adapterId: 'chief-ai-machine-project-preview',
    name: 'Chief AI Prompt Machine',
    repository: CHIEF_AI_REPOSITORY,
    auditedSourceHead: CHIEF_AI_AUDITED_HEAD,
    auditedContractBlobs: CHIEF_AI_AUDITED_CONTRACT_BLOBS,
    authorityOwner: 'founder-control-room',
    mode: 'preview',
    executionAllowed: false,
    allowedActions: ['inspect', 'plan'],
    allowedProviders: ['chatgpt', 'claude', 'codex', 'github'],
    allowedAudiences: [],
    capabilities: [
      'project-contract-validation',
      'capability-plan-validation',
      'authority-boundary-validation',
    ],
    requiredContractPaths: Object.keys(CHIEF_AI_AUDITED_CONTRACT_BLOBS),
    rules: [
      'Chief AI owns reasoning, synthesis, capability composition, recommendations, and executive judgment; Founder Control Room owns governance, evidence, coordination, and execution authority.',
      'Capability plans must remain exact-head, registry-hash, provenance, and authority-ceiling bound.',
      'Merge intent may block a candidate but never authorize merge by itself.',
      'Chief AI proposals remain non-executing until Founder Control Room validates evidence and founder authority.',
    ],
    canonicalDisplayNames: [],
    forbiddenDisplayNames: [],
    legacyInternalIdsPreserved: false,
    editableOutputRequired: false,
    sourceTraceRequired: true,
    factualAiIdentityRequired: false,
    rollback: 'Discard the Chief AI project preview; no Chief AI repository, provider, capability registry, merge intent, or runtime state changes.',
  },
  {
    id: 'truth-weaver',
    adapterId: 'truth-weaver-project-preview',
    name: 'Truth Weaver Counsel',
    repository: TRUTH_WEAVER_REPOSITORY,
    auditedSourceHead: TRUTH_WEAVER_AUDITED_HEAD,
    auditedContractBlobs: TRUTH_WEAVER_AUDITED_CONTRACT_BLOBS,
    authorityOwner: 'founder-control-room',
    mode: 'preview',
    executionAllowed: false,
    allowedActions: ['inspect', 'plan'],
    allowedProviders: ['chatgpt', 'claude', 'codex', 'github'],
    allowedAudiences: [],
    capabilities: [
      'project-contract-validation',
      'proof-validation',
      'authority-boundary-validation',
    ],
    requiredContractPaths: Object.keys(TRUTH_WEAVER_AUDITED_CONTRACT_BLOBS),
    rules: [
      'The product is the Notice Analyzer output: a user uploads a paper and receives a plain-words explanation of that upload plus next steps; Notice Snapshot, Notice Deep Dive, and Notice Premium are the deep reports of that same flow, never standalone shelf products.',
      'Public framing remains IN DEVELOPMENT · NOT FOR SALE: every tier stays readyForSale false with named blockers until its delivery path is proven end to end.',
      'Upload and text extraction run on-device and are anonymous; AI analysis is server-side and requires a signed-in session. Never claim no-account analysis.',
      'Analyzer output leads with a required plain-words explanation and next-steps section, followed by source-bound structured extraction — deadlines, obligations, questions for counsel, uncertainties — with every date and duty flagged needs-verification; it is not legal advice.',
    ],
    canonicalDisplayNames: ['Truth Weaver Counsel'],
    forbiddenDisplayNames: [],
    legacyInternalIdsPreserved: false,
    editableOutputRequired: false,
    sourceTraceRequired: true,
    factualAiIdentityRequired: false,
    rollback: 'Discard the Truth Weaver project preview; no Truth Weaver repository, storefront, provider, or runtime state changes.',
  },
] as const;

function descriptorFor(id: unknown): FounderOsLabProjectAdapterDescriptor | null {
  return FOUNDER_OS_LAB_PROJECT_ADAPTERS.find((adapter) => adapter.id === id) ?? null;
}

function normalizedRepository(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().replace(/^\/+|\/+$/g, '');
  return normalized || null;
}

function normalizedSha(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toLowerCase();
  return EXACT_COMMIT_SHA.test(normalized) ? normalized : null;
}

function normalizedAudience(
  value: unknown,
  allowedAudiences: readonly FounderOsLabProjectAudience[],
): FounderOsLabProjectAudience | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'string'
    && allowedAudiences.includes(value as FounderOsLabProjectAudience)
    ? value as FounderOsLabProjectAudience
    : null;
}

function normalizedContractUrls(value: unknown): NormalizedContractUrls {
  if (!Array.isArray(value) || value.length === 0 || value.length > 20) {
    return { values: [], validShape: false };
  }

  const values: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') return { values: [], validShape: false };
    const normalized = item.trim();
    if (!normalized || normalized.length > 2_000) return { values: [], validShape: false };
    if (!values.includes(normalized)) values.push(normalized);
  }
  return { values, validShape: values.length === value.length };
}

function decodedSegments(parsed: URL): string[] | null {
  if (!parsed.pathname.startsWith('/') || parsed.pathname === '/' || parsed.pathname.endsWith('/')) {
    return null;
  }

  const rawSegments = parsed.pathname.slice(1).split('/');
  if (rawSegments.some((segment) => !segment)) return null;

  const segments: string[] = [];
  for (const segment of rawSegments) {
    try {
      const decoded = decodeURIComponent(segment);
      if (!decoded || decoded.includes('/') || decoded.includes('\\')) return null;
      segments.push(decoded);
    } catch {
      return null;
    }
  }
  return segments;
}

function contractPathFromUrl(
  value: string,
  repository: string,
  commitSha: string,
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  if (
    parsed.protocol !== 'https:'
    || parsed.hostname.toLowerCase() !== 'github.com'
    || parsed.username
    || parsed.password
    || parsed.search
    || parsed.hash
  ) {
    return null;
  }

  const segments = decodedSegments(parsed);
  if (!segments) return null;
  const [owner, repo] = repository.split('/');
  if (
    segments.length < 6
    || segments[0]?.toLowerCase() !== owner?.toLowerCase()
    || segments[1]?.toLowerCase() !== repo?.toLowerCase()
    || segments[2] !== 'blob'
    || segments[3]?.toLowerCase() !== commitSha.toLowerCase()
  ) {
    return null;
  }

  return segments.slice(4).join('/');
}

function observedContractPaths(
  contractUrls: readonly string[],
  repository: string,
  commitSha: string,
): string[] {
  const observed: string[] = [];
  for (const value of contractUrls) {
    const path = contractPathFromUrl(value, repository, commitSha);
    if (path && !observed.includes(path)) observed.push(path);
  }
  return observed;
}

function projectAdapterErrors(
  request: FounderOsLabRequest,
  descriptor: FounderOsLabProjectAdapterDescriptor,
  providerId: FounderOsLabProviderId,
  commandId: FounderOsLabCommandId,
  observedPaths: readonly string[],
  contractUrlsValidShape: boolean,
  audience: FounderOsLabProjectAudience | null,
): string[] {
  const project = request.project;
  if (!project) return [];

  const errors: string[] = [];
  const portfolioProject = getPortfolioProject(descriptor.id);
  const sourceRepository = normalizedRepository(project.sourceRepository);
  const sourceCommitSha = normalizedSha(project.sourceCommitSha);

  if (
    !portfolioProject
    || portfolioProject.status !== 'active'
    || portfolioProject.repository !== descriptor.repository
  ) {
    errors.push(
      `${descriptor.id} is not bound to one active canonical repository in the Founder Control Room portfolio registry.`,
    );
  }
  if (!sourceRepository || sourceRepository.toLowerCase() !== descriptor.repository.toLowerCase()) {
    errors.push(`${descriptor.id} sourceRepository must be exactly ${descriptor.repository}.`);
  }
  if (!sourceCommitSha) {
    errors.push(`${descriptor.id} sourceCommitSha must be an exact 40-character hexadecimal SHA.`);
  } else if (sourceCommitSha !== descriptor.auditedSourceHead) {
    errors.push(
      `${descriptor.id} source head ${sourceCommitSha} has not been audited; expected ${descriptor.auditedSourceHead}.`,
    );
  }
  if (!contractUrlsValidShape) {
    errors.push(`${descriptor.id} contractUrls must contain 1 to 20 unique bounded HTTPS URL strings.`);
  }
  if (project.audience !== undefined && audience === null) {
    errors.push(
      descriptor.allowedAudiences.length === 0
        ? `${descriptor.id} does not accept an audience context.`
        : `${descriptor.id} audience must be one of: ${descriptor.allowedAudiences.join(', ')}.`,
    );
  }
  if (!descriptor.allowedActions.includes(request.action)) {
    errors.push(`${descriptor.id} adapter supports only inspect and plan previews in V1.`);
  }
  if (!descriptor.allowedProviders.includes(providerId)) {
    errors.push(`${providerId} is not an allowed ${descriptor.id} preview provider.`);
  }
  if (descriptor.id === 'sekret-bip' && providerId === 'figma') {
    if (!audience) {
      errors.push('figma Se’kret Bip previews require an explicit teen or bip-jr presentation audience.');
    }
    if (commandId !== 'visualize' && commandId !== 'build') {
      errors.push('figma Se’kret Bip previews require the visualize or build command lens.');
    }
  }

  const missingPaths = descriptor.requiredContractPaths.filter((path) => !observedPaths.includes(path));
  if (missingPaths.length > 0) {
    errors.push(
      `${descriptor.id} is missing exact-head project contract URLs: ${missingPaths.join(', ')}.`,
    );
  }

  return errors;
}

export function resolveFounderOsLabProject(
  request: FounderOsLabRequest,
  providerId: FounderOsLabProviderId,
  commandId: FounderOsLabCommandId,
): FounderOsLabProjectResolution {
  const project = request.project;
  if (!project) {
    return { route: null, errors: [], capabilities: [], adapters: [] };
  }

  const descriptor = descriptorFor(project.id);
  if (!descriptor) {
    return {
      route: null,
      errors: [`Unknown Founder OS project adapter: ${String(project.id)}.`],
      capabilities: [],
      adapters: [],
    };
  }

  const sourceRepository = normalizedRepository(project.sourceRepository) ?? '';
  const sourceCommitSha = normalizedSha(project.sourceCommitSha) ?? '';
  const contractUrls = normalizedContractUrls(project.contractUrls);
  const audience = normalizedAudience(project.audience, descriptor.allowedAudiences);
  const observedPaths = observedContractPaths(
    contractUrls.values,
    descriptor.repository,
    descriptor.auditedSourceHead,
  );
  const missingPaths = descriptor.requiredContractPaths.filter((path) => !observedPaths.includes(path));
  const errors = projectAdapterErrors(
    request,
    descriptor,
    providerId,
    commandId,
    observedPaths,
    contractUrls.validShape,
    audience,
  );
  const supported = descriptor.allowedActions.includes(request.action)
    && descriptor.allowedProviders.includes(providerId);

  return {
    route: {
      id: descriptor.id,
      name: descriptor.name,
      mode: descriptor.mode,
      supported,
      executionAllowed: false,
      authorityOwner: descriptor.authorityOwner,
      repository: sourceRepository,
      sourceCommitSha,
      auditedSourceHead: descriptor.auditedSourceHead,
      audience,
      allowedActions: [...descriptor.allowedActions],
      allowedProviders: [...descriptor.allowedProviders],
      contractPathsRequired: [...descriptor.requiredContractPaths],
      contractPathsObserved: observedPaths,
      contractPathsMissing: missingPaths,
      rules: [...descriptor.rules],
      canonicalDisplayNames: [...descriptor.canonicalDisplayNames],
      forbiddenDisplayNames: [...descriptor.forbiddenDisplayNames],
      legacyInternalIdsPreserved: descriptor.legacyInternalIdsPreserved,
      editableOutputRequired: descriptor.editableOutputRequired,
      sourceTraceRequired: descriptor.sourceTraceRequired,
      factualAiIdentityRequired: descriptor.factualAiIdentityRequired,
      rollback: descriptor.rollback,
    },
    errors,
    capabilities: [...descriptor.capabilities],
    adapters: [descriptor.adapterId],
  };
}
