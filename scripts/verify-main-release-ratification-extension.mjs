import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ANCHOR_COMMIT = '1143b2757ddb257019b62db7c31e6e19bc32c61a';
const ANCHOR_TREE = '82e370ec22cedbb941288af593393ee502fb4a58';
const LEGACY_INCIDENT_TIP = 'cad41a5880b213d31242812906a24203e6131929';
const LEGACY_INCIDENT_TREE = '3e227bc2c51cd75c66a0aa20ecfbb17ed97438a0';

// Current direct-main incident after reviewed PR #799. Keep this constant name
// aligned with verify-production-migration-ledger.mjs; the contract test binds
// Deploy's production boundary to this exact terminal ratified tip.
const PRIOR_INCIDENT_TIP = '0f8e2efec63eee9f31db6e64c1d9ca1ff6b3c2f8';
// Only this exact historical single-commit incident is proposed for ratification.
const VISUAL_WONDER_INCIDENT_TIP = '9324ec906dd3294740983555c2a6071572e40cb1';
const INCIDENT_TIP = 'f12ac6025f534c65cabaf612d4ceaa284d796b0d';
const BRIEF_IDENTITY_INCIDENT_TREE = '960fb385619c89acc1879547a76c6b70c1b8a877';
const BRIEF_IDENTITY_AFFECTED_FILES = [
  'src/lib/__tests__/founderContentVisualWonder.briefIdentity.contract.test.ts',
  'tools/founder-content-contracts/visual-wonder-contract.cjs',
];
const VISUAL_WONDER_INCIDENT_TREE = '2019d58fab5d7f1ed27aef43ee2aa0d4066b3385';
const VISUAL_WONDER_AFFECTED_FILES = [
  'src/lib/__tests__/founderContentVisualWonder.contract.test.ts',
  'tools/founder-content-contracts/visual-wonder-contract.cjs',
];
const INCIDENT_TREE = 'bda054422816188a6d0773018b4d42b1bb2ed311';
// Founder-approved baseline (2026-12-22). Exact lists live in the JSON file below;
// this constant is the terminal ratified tip bound by the provenance contract test.
const BASELINE_INCIDENT_TIP = '772e674f41371bc803fc17c42a2cbe6e25128fb3';
const BASELINE_INCIDENT_TREE = 'fb7bc5f323939a279637d8e7ff06ca7adc78e77e';
const BASELINE_RATIFICATION_PATH = 'config/main-release-baseline-ratification.json';

// Exact identity-only exception for one historical direct-main successor.
// Its trusted CI receipt is missing; no later candidate's CI is reused.
const NON_AUTHORIZING_HISTORICAL_DIRECT_MAIN_EXCEPTION = Object.freeze({
  "id": "welcome-glass-historical-direct-main-fefc246f",
  "anchorCommit": "b7e8fb708d319256a8bec950801b92e3f739ca73",
  "anchorTree": "e8d1fcbc48b9666c99530e270d0499bc8ae7afcd",
  "incidentTip": "fefc246f5c0fd17d57a8cecaa0ea6015ea0f0c8b",
  "incidentTree": "74882c2aab0a54a64c77ea7e20dd3bf345d16ae6",
  "affectedFiles": [
    "public/assets/fcr-atmosphere.css",
    "public/assets/welcome-door.js",
    "public/welcome.html",
    "scripts/welcome-door-session-evidence.node-test.mjs",
    "tests/fcr-welcome-glass-contract.test.mjs"
  ]
});
const CURRENT_INCIDENT_ANCHOR = '6ab517a381cd3068a1b5f39f386a8b5cd3e5d5f7';
const CURRENT_INCIDENT_ANCHOR_TREE = '48225f9fd075911c0de4df6fd43de3445a9d201d';

const FIRST_PARENT_COMMITS = [
  '88ca9b7a70bbea278493d32635a2a821c120d282',
  'b9060f81999f19ed4d8413375bebe9634e22afe8',
  '0500331d7ff2694bbf6a55c03eefb959027143fa',
  '46b1908e89ee50c9c1da0f67d04200df8982d269',
  'e2a92c0377af61c400faf46bdaf2ab89bd95dbd1',
  'eedcb45d03ebd2b53428860bd7ef0210af602072',
  '1592fa9a2658e6e32a06fb6d0cf8d775632e061d',
  '603e2bdef67e5e3fe0ef37ec122b8a2893283bb5',
  '2a2391965341151e998c74024a878361679dc02d',
  '4d8f7cb715f837fd82cd6d3e32fced2ab9e498ad',
  'd0eb36bf891d44fbf6dee4a3b0dd8ace8dbb7fc1',
  'c90aedacf4263acc0c4e02147ed19c48c95c5306',
  '8de3600f273c7c427cfd908bbf42a756bd912463',
  '23a076f8abc1cfa53cfae29f90c64bef14cb5f42',
  'd23f28760c3de5fe53ba002aaf370334a8827f1f',
  '0436eff8d91ae4c1676d8905bf0609fb2301343c',
  '1ac8fde03827f9fc8b22c9c04d46a5fa27ff2866',
  '4d3fc1efad9b0b01a3743ffd234c4d5796fe874a',
  '607465d4b4d0f1fb71995ee1a5488d9480a70343',
  'de3d236702aca0448737395398f7043267ef18ac',
  '0d4e62c99253079439b88d9478fb3cd3ebec3015',
  'ca630780bfa90555e911ef338d8db2ef40fbc98d',
  '6f2495e8def6f76f4d55bc46827fbd6eebaf78d8',
  'f78cac4ac16fe74bd30351efb54543b07bd6a4e8',
  '0d36d9dcd5fb3055557f7ca9c5b7e0959bb60072',
  'a344950da92620226ba5dd939446ace7f3c1cc1c',
  '531858f6c6a0922c971649dd9f39d1a8f50a5f03',
  'f78e209fa07ea6630a92a3cd7ea0d6526a8b61ff',
  '2ca0420477ea4a7df9f35a74214124f13a972cd9',
  '0e69422b1a0e02413202118357025a6448169a55',
  'c63863fa0e981712f9589381c3dfc4f9206040e8',
  'f58def72c63c243512caef2b4d9032ca6c57d6de',
  '8ec21bdeb8ad76095d3caca6a557fc06e5ca2515',
  '321d22407a1f5e190aea433f134704a5337f9d44',
  '228267e21e075f0060ecc641d639123137a263e8',
  '1fe421b533f8ef0bfc3ab132d86d6e8dcd8ae52c',
  'c0b6f229a0bd8559ee1a2aa630488b93a421b53e',
  '5deb8391814740dc2832a103bc7a1be568fa4749',
  '28409ad114a6fe059f3856e43a1f569fb2394677',
  'c33a05f31bc8112396448d12faec84e0bcceb2e0',
  'cad41a5880b213d31242812906a24203e6131929',
];

const AFFECTED_FILES = [
  '.ai/skills/juss-flow-launch-loop/SKILL.md',
  '.control-room/plugin-management.json',
  '.cursor/mcp.json',
  '.env.example',
  '.github/workflows/capability-contract.yml',
  '.github/workflows/ci.yml',
  '.mcp.example.json',
  '.mcp.json',
  '.vscode/mcp.json',
  'GLOBAL_AI.md',
  'README.md',
  'config/agent-fleet/opencode.jsonc',
  'config/agent-fleet/windsurf-mcp_config.json',
  'config/mcp-skill-routing.json',
  'docs/CLOUDFLARE_REASONING.md',
  'docs/DOCUMENTATION_TRUTH_RECEIPT.json',
  'docs/FOUNDER_MERGE_AUTHORITY.md',
  'docs/MCP_STACK.md',
  'docs/PR_CONTINUITY.md',
  'docs/SECRETS.md',
  'docs/TINYFISH_READONLY_CAPABILITY.md',
  'docs/deployment/CLOUDFLARE_WORKER_TARGETS.md',
  'scripts/linkedin_analytics_continuity.py',
  'scripts/pr-continuity.mjs',
  'scripts/test_linkedin_analytics_continuity.py',
  'scripts/verify-mcp-config.mjs',
  'scripts/verify-production-deploy-authority.mjs',
  'security/portfolio-worker-security.json',
  'src/capabilities/__tests__/bubbleLabShadow.test.ts',
  'src/capabilities/__tests__/tinyFishWebObservation.test.ts',
  'src/capabilities/bubbleLabShadow.ts',
  'src/capabilities/freeFirstCapabilityPolicy.ts',
  'src/capabilities/tinyFishWebObservation.ts',
  'src/founder-os-lab/__tests__/socialAnalyticsIdentity.contract.test.ts',
  'src/founder-os-lab/federatedRelayV3.ts',
  'src/http/routes/__tests__/tinyFishObservation.integration.test.ts',
  'src/http/routes/capabilities.ts',
  'src/http/routes/federatedRelayV3.ts',
  'src/http/server.ts',
  'src/lib/__tests__/founderDeployCommand.contract.test.ts',
  'src/quickscan/__tests__/chiefOpenaiClient.test.ts',
  'src/quickscan/chiefOpenaiClient.ts',
  'supabase/migrations/20260913180000_federated_relay_v3.sql',
  'supabase/migrations/20260913180110_federated_relay_v3.sql',
  'supabase/migrations/20260913180339_federated_relay_v3_fk_indexes.sql',
  'test/pr-continuity.attack20.test.mjs',
  'wrangler.worker.toml',
];

const CURRENT_DIRECT_COMMITS = [
  '164add06aa903af030bd73ba2a25b6f424aba320',
  '4bed35282496f83434a750c9631496163af34f02',
  '5b5da9af6d23d77b442ee8b5942c65329d6444cd',
  'd60b5cde57c8777a6d6035dd1227f38929716b5f',
  '035c849b59a89a53f2e07f4de6494068696bf9e7',
  '0f8e2efec63eee9f31db6e64c1d9ca1ff6b3c2f8',
];

const CURRENT_AFFECTED_FILES = [
  'config/mom8-public-challenge-v1.json',
  'public/mom8/index.html',
  'scripts/build-pages.mjs',
  'src/lib/__tests__/fcrSkillRouter.test.ts',
  'src/lib/__tests__/mom8PublicChallenge.test.ts',
  'src/lib/fcrSkillRouter.ts',
];

function git(...args) {
  return execFileSync('git', args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function lines(value) {
  return value ? value.split(/\r?\n/).filter(Boolean) : [];
}

function equalList(actual, expected, label) {
  if (actual.length !== expected.length || actual.some((value, index) => value !== expected[index])) {
    throw new Error(`${label} mismatch\nexpected=${JSON.stringify(expected)}\nactual=${JSON.stringify(actual)}`);
  }
}

if (git('rev-parse', '--is-shallow-repository') !== 'false') {
  throw new Error('Historical ratification extension requires full Git history');
}

const predecessor = JSON.parse(execFileSync(
  process.execPath,
  ['scripts/verify-main-release-historical-ratification.mjs'],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
));

if (!predecessor.ok) {
  throw new Error('Predecessor historical ratification is not valid');
}

const predecessorTip = predecessor.incidents?.at(-1)?.incidentTip;
if (predecessorTip !== ANCHOR_COMMIT) {
  throw new Error(`Unexpected predecessor ratification tip: ${predecessorTip || 'missing'}`);
}

if (git('show', '-s', '--format=%T', ANCHOR_COMMIT) !== ANCHOR_TREE) {
  throw new Error('Ratification extension anchor tree mismatch');
}
if (git('show', '-s', '--format=%T', LEGACY_INCIDENT_TIP) !== LEGACY_INCIDENT_TREE) {
  throw new Error('Ratification extension historical tip tree mismatch');
}

const commits = lines(git('rev-list', '--reverse', '--first-parent', `${ANCHOR_COMMIT}..${LEGACY_INCIDENT_TIP}`));
equalList(commits, FIRST_PARENT_COMMITS, 'main successor first-parent sequence');

const files = lines(git('diff', '--name-only', ANCHOR_COMMIT, LEGACY_INCIDENT_TIP)).sort();
equalList(files, AFFECTED_FILES, 'main successor affected file set');

execFileSync('git', ['merge-base', '--is-ancestor', ANCHOR_COMMIT, LEGACY_INCIDENT_TIP], { stdio: 'ignore' });

if (git('show', '-s', '--format=%T', CURRENT_INCIDENT_ANCHOR) !== CURRENT_INCIDENT_ANCHOR_TREE) {
  throw new Error('Current direct-main incident anchor tree mismatch');
}
if (git('show', '-s', '--format=%T', PRIOR_INCIDENT_TIP) !== INCIDENT_TREE) {
  throw new Error('Current direct-main incident tip tree mismatch');
}

const currentCommits = lines(git('rev-list', '--reverse', '--first-parent', `${CURRENT_INCIDENT_ANCHOR}..${PRIOR_INCIDENT_TIP}`));
equalList(currentCommits, CURRENT_DIRECT_COMMITS, 'current direct-main first-parent sequence');

const currentFiles = lines(git('diff', '--name-only', CURRENT_INCIDENT_ANCHOR, PRIOR_INCIDENT_TIP)).sort();
equalList(currentFiles, CURRENT_AFFECTED_FILES, 'current direct-main affected file set');

execFileSync('git', ['merge-base', '--is-ancestor', LEGACY_INCIDENT_TIP, CURRENT_INCIDENT_ANCHOR], { stdio: 'ignore' });
execFileSync('git', ['merge-base', '--is-ancestor', CURRENT_INCIDENT_ANCHOR, PRIOR_INCIDENT_TIP], { stdio: 'ignore' });
execFileSync('git', ['merge-base', '--is-ancestor', INCIDENT_TIP, 'HEAD'], { stdio: 'ignore' });

const extensionIncident = {
  id: 'main-first-parent-after-browser-recovery',
  anchorCommit: ANCHOR_COMMIT,
  anchorTree: ANCHOR_TREE,
  incidentTip: LEGACY_INCIDENT_TIP,
  incidentTree: LEGACY_INCIDENT_TREE,
  firstParentCommitCount: FIRST_PARENT_COMMITS.length,
  affectedFileCount: AFFECTED_FILES.length,
};

const currentDirectIncident = {
  id: 'direct-main-after-pr-799-through-watertruth-revert',
  anchorCommit: CURRENT_INCIDENT_ANCHOR,
  anchorTree: CURRENT_INCIDENT_ANCHOR_TREE,
  incidentTip: PRIOR_INCIDENT_TIP,
  incidentTree: INCIDENT_TREE,
  directCommits: CURRENT_DIRECT_COMMITS,
  directCommitCount: CURRENT_DIRECT_COMMITS.length,
  affectedFiles: CURRENT_AFFECTED_FILES,
  affectedFileCount: CURRENT_AFFECTED_FILES.length,
};

// The former terminal tip has already been checked against INCIDENT_TREE above.
// Reject a widened range, altered tree, path set, or non-first-parent recovery.
if (git('show', '-s', '--format=%T', VISUAL_WONDER_INCIDENT_TIP) !== VISUAL_WONDER_INCIDENT_TREE) {
  throw new Error('Visual Wonder historical incident tree mismatch');
}
const visualWonderCommits = lines(git('rev-list', '--reverse', '--first-parent', `${PRIOR_INCIDENT_TIP}..${VISUAL_WONDER_INCIDENT_TIP}`));
equalList(visualWonderCommits, [VISUAL_WONDER_INCIDENT_TIP], 'Visual Wonder historical first-parent sequence');
const visualWonderFiles = lines(git('diff', '--name-only', PRIOR_INCIDENT_TIP, VISUAL_WONDER_INCIDENT_TIP)).sort();
equalList(visualWonderFiles, VISUAL_WONDER_AFFECTED_FILES, 'Visual Wonder historical affected paths');
execFileSync('git', ['merge-base', '--is-ancestor', PRIOR_INCIDENT_TIP, VISUAL_WONDER_INCIDENT_TIP], { stdio: 'ignore' });

const visualWonderIncident = {
  id: 'direct-main-visual-wonder-9324ec90',
  anchorCommit: PRIOR_INCIDENT_TIP,
  anchorTree: INCIDENT_TREE,
  incidentTip: VISUAL_WONDER_INCIDENT_TIP,
  incidentTree: VISUAL_WONDER_INCIDENT_TREE,
  directCommits: [VISUAL_WONDER_INCIDENT_TIP],
  directCommitCount: 1,
  affectedFiles: VISUAL_WONDER_AFFECTED_FILES,
  affectedFileCount: VISUAL_WONDER_AFFECTED_FILES.length,
};

// Append the exact brief-identity correction; no later successor is ratified.
if (git('show', '-s', '--format=%T', INCIDENT_TIP) !== BRIEF_IDENTITY_INCIDENT_TREE) {
  throw new Error('Brief identity historical incident tree mismatch');
}
const briefIdentityCommits = lines(git('rev-list', '--reverse', '--first-parent', `${VISUAL_WONDER_INCIDENT_TIP}..${INCIDENT_TIP}`));
equalList(briefIdentityCommits, [INCIDENT_TIP], 'Brief identity historical first-parent sequence');
const briefIdentityFiles = lines(git('diff', '--name-only', VISUAL_WONDER_INCIDENT_TIP, INCIDENT_TIP)).sort();
equalList(briefIdentityFiles, BRIEF_IDENTITY_AFFECTED_FILES, 'Brief identity historical affected paths');
execFileSync('git', ['merge-base', '--is-ancestor', VISUAL_WONDER_INCIDENT_TIP, INCIDENT_TIP], { stdio: 'ignore' });

const briefIdentityIncident = {
  id: 'direct-main-visual-wonder-brief-identity-f12ac602',
  anchorCommit: VISUAL_WONDER_INCIDENT_TIP,
  anchorTree: VISUAL_WONDER_INCIDENT_TREE,
  incidentTip: INCIDENT_TIP,
  incidentTree: BRIEF_IDENTITY_INCIDENT_TREE,
  directCommits: [INCIDENT_TIP],
  directCommitCount: 1,
  affectedFiles: BRIEF_IDENTITY_AFFECTED_FILES,
  affectedFileCount: BRIEF_IDENTITY_AFFECTED_FILES.length,
};

// Append the founder-approved baseline; no later successor is ratified.
const baseline = JSON.parse(readFileSync(BASELINE_RATIFICATION_PATH, 'utf8'));
if (baseline.kind !== 'fcr/main-release-baseline-ratification@v1'
  || baseline.anchorCommit !== INCIDENT_TIP
  || baseline.anchorTree !== BRIEF_IDENTITY_INCIDENT_TREE
  || baseline.incidentTip !== BASELINE_INCIDENT_TIP
  || baseline.incidentTree !== BASELINE_INCIDENT_TREE
  || baseline.historicalProvenanceRelabeled !== false
  || baseline.mergeAuthorityGranted !== false
  || baseline.deployAuthorityGranted !== false) {
  throw new Error('Baseline ratification record does not match the bound baseline constants');
}
if (git('show', '-s', '--format=%T', BASELINE_INCIDENT_TIP) !== BASELINE_INCIDENT_TREE) {
  throw new Error('Baseline ratification tip tree mismatch');
}
const baselineCommits = lines(git('rev-list', '--reverse', '--first-parent', `${INCIDENT_TIP}..${BASELINE_INCIDENT_TIP}`));
equalList(baselineCommits, baseline.firstParentCommits, 'baseline first-parent sequence');
if (baseline.firstParentCommitCount !== baselineCommits.length) throw new Error('Baseline first-parent count mismatch');
const baselineFiles = lines(git('-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', INCIDENT_TIP, BASELINE_INCIDENT_TIP)).sort();
equalList(baselineFiles, baseline.affectedFiles, 'baseline affected paths');
if (baseline.affectedFileCount !== baselineFiles.length) throw new Error('Baseline affected path count mismatch');
execFileSync('git', ['merge-base', '--is-ancestor', INCIDENT_TIP, BASELINE_INCIDENT_TIP], { stdio: 'ignore' });
execFileSync('git', ['merge-base', '--is-ancestor', BASELINE_INCIDENT_TIP, 'HEAD'], { stdio: 'ignore' });

const baselineIncident = {
  id: baseline.id,
  anchorCommit: INCIDENT_TIP,
  anchorTree: BRIEF_IDENTITY_INCIDENT_TREE,
  incidentTip: BASELINE_INCIDENT_TIP,
  incidentTree: BASELINE_INCIDENT_TREE,
  firstParentCommitCount: baselineCommits.length,
  affectedFileCount: baselineFiles.length,
};


const exception = NON_AUTHORIZING_HISTORICAL_DIRECT_MAIN_EXCEPTION;
if (git('show', '-s', '--format=%T', exception.anchorCommit) !== exception.anchorTree) {
  throw new Error('Historical direct-main exception anchor tree mismatch');
}
if (git('show', '-s', '--format=%T', exception.incidentTip) !== exception.incidentTree) {
  throw new Error('Historical direct-main exception incident tree mismatch');
}
equalList(
  lines(git('show', '-s', '--format=%P', exception.incidentTip)),
  [exception.anchorCommit],
  'historical direct-main exception exact parent',
);
const exceptionCommits = lines(git('rev-list', '--reverse', '--first-parent', `${exception.anchorCommit}..${exception.incidentTip}`));
equalList(exceptionCommits, [exception.incidentTip], 'historical direct-main exception first-parent sequence');
const exceptionFiles = lines(git('-c', 'core.quotePath=false', 'diff', '--no-renames', '--name-only', exception.anchorCommit, exception.incidentTip)).sort();
equalList(exceptionFiles, [...exception.affectedFiles].sort(), 'historical direct-main exception affected paths');
execFileSync('git', ['merge-base', '--is-ancestor', BASELINE_INCIDENT_TIP, exception.anchorCommit], { stdio: 'ignore' });
execFileSync('git', ['merge-base', '--is-ancestor', exception.incidentTip, 'HEAD'], { stdio: 'ignore' });

const ratifiedDirectMainSuccessor = {
  kind: 'fcr/non-authorizing-historical-direct-main@v1',
  ...exception,
  directParentCommit: exception.anchorCommit,
  firstParentCommits: [exception.incidentTip],
  verificationScope: 'exact-single-first-parent-tree-and-path-set',
  historicalCiReceiptAvailable: false,
  historicalCiClassification: 'historical_ci_missing',
  historicalProvenanceRelabeled: false,
  mergeAuthorityGranted: false,
  deployAuthorityGranted: false,
};

const receipt = {
  kind: 'fcr/main-release-historical-ratification@v3',
  ok: true,
  incidentCount: predecessor.incidentCount + 5,
  incidents: [...predecessor.incidents, extensionIncident, currentDirectIncident, visualWonderIncident, briefIdentityIncident, baselineIncident],
  ratifiedDirectMainSuccessors: [ratifiedDirectMainSuccessor],
  predecessorKind: predecessor.kind,
  directCommitCount: predecessor.directCommitCount + CURRENT_DIRECT_COMMITS.length + 2,
  firstParentSuccessorCommitCount: FIRST_PARENT_COMMITS.length,
  affectedPathInstances: predecessor.affectedPathInstances + AFFECTED_FILES.length + CURRENT_AFFECTED_FILES.length + VISUAL_WONDER_AFFECTED_FILES.length + BRIEF_IDENTITY_AFFECTED_FILES.length,
  extensionAffectedPathCount: AFFECTED_FILES.length + CURRENT_AFFECTED_FILES.length + VISUAL_WONDER_AFFECTED_FILES.length + BRIEF_IDENTITY_AFFECTED_FILES.length,
  baselineFirstParentCommitCount: baselineCommits.length,
  candidateHead: git('rev-parse', 'HEAD'),
  historicalProvenanceRelabeled: false,
  mergeAuthorityGranted: false,
  deployAuthorityGranted: false,
};

process.stdout.write(`${JSON.stringify(receipt)}\n`);