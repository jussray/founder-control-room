import {readFile} from 'node:fs/promises';
import { Script } from 'node:vm';
import { extractSingleInlineScript } from './extract-single-inline-script.mjs';

const files = {
  claudeSettings: await readFile(new URL('../.claude/settings.json', import.meta.url), 'utf8'),
  claudeTemporaryPermissions: await readFile(new URL('../.claude/temporary-permissions.json', import.meta.url), 'utf8'),
  mission: await readFile(new URL('../src/controllers/MissionController.ts', import.meta.url), 'utf8'),
  approvals: await readFile(new URL('../src/http/routes/approvals.ts', import.meta.url), 'utf8'),
  terminalRoute: await readFile(new URL('../src/http/routes/terminal.ts', import.meta.url), 'utf8'),
  workspaceUi: await readFile(new URL('../public/control-room/github-workspace.html', import.meta.url), 'utf8'),
  mainUi: await readFile(new URL('../public/control-room/app.js', import.meta.url), 'utf8'),
  runner: await readFile(new URL('../src/terminal/runner.ts', import.meta.url), 'utf8'),
  registry: await readFile(new URL('../src/terminal/registry.ts', import.meta.url), 'utf8'),
  githubProvider: await readFile(new URL('../src/providers/GitHubProvider.ts', import.meta.url), 'utf8'),
  evidenceTypes: await readFile(new URL('../src/reconciliation/types.ts', import.meta.url), 'utf8'),
  packageJson: await readFile(new URL('../package.json', import.meta.url), 'utf8'),
  localWorkspace: await readFile(new URL('../scripts/verify-local-workspace.mjs', import.meta.url), 'utf8'),
  localWorkspaceDocs: await readFile(new URL('../docs/LOCAL_WORKSPACE.md', import.meta.url), 'utf8'),
  localWorkspaceUx: await readFile(new URL('../docs/product-design/LOCAL_WORKSPACE_MISSION_UX.md', import.meta.url), 'utf8'),
  migration: await readFile(
    new URL('../supabase/migrations/20260718032552_guarded_terminal_and_schema_reconciliation.sql', import.meta.url),
    'utf8',
  ),
};

const failures = [];

function requireText(label, source, expected) {
  if (!source.includes(expected)) {
    failures.push(`${label}: missing required contract text ${JSON.stringify(expected)}`);
  }
}

function requireCount(label, source, expected, minimum) {
  const count = source.split(expected).length - 1;
  if (count < minimum) {
    failures.push(
      `${label}: expected at least ${minimum} occurrences of ${JSON.stringify(expected)}, found ${count}`,
    );
  }
}

function forbidText(label, source, forbidden) {
  if (source.includes(forbidden)) {
    failures.push(`${label}: forbidden stale or unsafe text ${JSON.stringify(forbidden)}`);
  }
}

function checkClaudePermissionExpiry(settings, ledger, now) {
  const problems = [];
  const {allow, deny} = settings?.permissions ?? {};
  const isRuleList = (value) => Array.isArray(value) && value.every((rule) => typeof rule === 'string' && rule.trim());
  if (!isRuleList(allow) || !isRuleList(deny)) {
    return ['Claude settings: malformed allow or deny rule list'];
  }
  const directMainPush = 'Bash(git push origin main)';
  if (allow.includes(directMainPush) || !deny.includes(directMainPush)) {
    problems.push('Claude settings: direct push to main must be denied and never allowed');
  }
  if (!Array.isArray(ledger?.temporaryPermissions)) {
    return [...problems, 'Claude temporary permissions: missing or malformed ledger'];
  }
  for (const [index, permission] of ledger.temporaryPermissions.entries()) {
    const {toolRule, expiresAt} = permission ?? {};
    const expiresMs = typeof expiresAt === 'string' ? Date.parse(expiresAt) : NaN;
    if (typeof toolRule !== 'string' || !toolRule.trim() ||
        !Number.isFinite(expiresMs) || new Date(expiresMs).toISOString().replace('.000Z', 'Z') !== expiresAt.replace('.000Z', 'Z')) {
      problems.push('Claude temporary permissions: malformed rule or noncanonical UTC expiry');
      continue;
    }
    if (expiresMs <= now && allow.includes(toolRule)) {
      problems.push(`Claude settings: expired temporary permission remains allowed at ledger entry ${index + 1}`);
    }
  }
  return problems;
}

try {
  failures.push(...checkClaudePermissionExpiry(
    JSON.parse(files.claudeSettings),
    JSON.parse(files.claudeTemporaryPermissions),
    Date.now(),
  ));
} catch {
  failures.push('Claude permission settings or ledger is not parseable JSON');
}

// Exercise the same gate in this existing check, without adding a duplicate job.
const permissionFixture = {
  temporaryPermissions: [{toolRule: 'synthetic fixture rule', expiresAt: '2026-07-20T18:50:00Z'}],
};
const beforeFixtureExpiry = Date.parse('2026-07-20T18:49:59Z');
const atFixtureExpiry = beforeFixtureExpiry + 1000;
const fixtureSettings = {permissions: {allow: ['synthetic fixture rule'], deny: ['Bash(git push origin main)']}};
if (checkClaudePermissionExpiry(fixtureSettings, permissionFixture, beforeFixtureExpiry).length !== 0 ||
    !checkClaudePermissionExpiry(fixtureSettings, permissionFixture, atFixtureExpiry).some((problem) =>
      problem.includes('expired temporary permission remains allowed')) ||
    !checkClaudePermissionExpiry(fixtureSettings, {temporaryPermissions: [{toolRule: 'synthetic fixture rule', expiresAt: 'not a date'}]}, atFixtureExpiry).length ||
    !checkClaudePermissionExpiry(fixtureSettings, {}, atFixtureExpiry).length ||
    !checkClaudePermissionExpiry({permissions: {allow: [], deny: []}}, permissionFixture, atFixtureExpiry).length) {
  failures.push('Claude permission expiry regression fixtures did not enforce the contract');
}

requireText('MissionController', files.mission, 'branch_ref');
requireText('MissionController', files.mission, 'expectedHeadSha');
forbidText('MissionController', files.mission, 'branch_name');
forbidText('MissionController', files.mission, "'implementing'");
forbidText('MissionController', files.mission, "'awaiting_approval'");
forbidText('MissionController', files.mission, "'verifying'");

requireText('Approvals', files.approvals, 'verifyExactHeadEvidence');
requireText('Approvals', files.approvals, 'resolveRef');
requireText('Approvals', files.approvals, 'expectedHeadSha');
requireText('Approvals', files.approvals, "mission.status !== 'approved'");
requireText('Approvals', files.approvals, "status: 'pending'");
requireText('Approvals', files.approvals, "status: executionError ? 'failed' : 'succeeded'");
requireText('Approvals', files.approvals, 'ACTION_AUDIT_INCOMPLETE');
forbidText('Approvals', files.approvals, 'connection_config');
forbidText('Approvals', files.approvals, "eq('provider'");
forbidText('Approvals', files.approvals, 'branch_name');

// The founder's actual GitHub workbench must be reachable and mission-scoped.
// This verifies source wiring, not production browser/runtime success.
requireText('FCR sidebar workspace navigation', files.mainUi, "['Build · GitHub', '/control-room/github-workspace.html']");
requireText('Portfolio-specific workspace deep link', files.mainUi, '/control-room/github-workspace.html?project=${encodeURIComponent(p.slug)}');
requireText('Workspace mission-branch patch endpoint', files.workspaceUi, '/approvals/${encodeURIComponent(missionId)}/patch');
requireText('Workspace patch request idempotency', files.workspaceUi, 'body: JSON.stringify({ idempotencyKey, message, changes })');
requireText('Workspace patch UUID without guessing', files.workspaceUi, 'crypto.randomUUID()');
requireText('Workspace stable retry proposal', files.workspaceUi, 'pendingPatch?.signature !== signature');
requireText('Workspace idempotent readback', files.workspaceUi, "data.result && typeof data.result === 'object'");
requireText('Workspace concurrent double-click guard', files.workspaceUi, 'if (patchInFlight) return;');
requireText('Workspace project source read', files.workspaceUi, '/projects/${slug}/file?');
requireText('Workspace guarded command discovery', files.workspaceUi, '/terminal/${encodeURIComponent(slug)}/commands');
requireText('Workspace guarded command run', files.workspaceUi, '/terminal/${encodeURIComponent(slug)}/run');
requireText('Workspace exact-head input', files.workspaceUi, 'id="terminal-head"');
requireText('Workspace require read risk', files.workspaceUi, "cmd.risk === 'read'");
requireText('Workspace deny write confirmation', files.workspaceUi, 'confirmWrite: false');
requireText('Workspace project-slug validation', files.workspaceUi, "test(linkedProject)");
requireText('Workspace browser session', files.workspaceUi, "credentials: 'same-origin'");
requireText('Workspace command bridge link', files.workspaceUi, '/control-room/command-bridge.html');
requireText('Workspace L99 scope note', files.workspaceUi, 'separately approved L99 sandbox');
forbidText('Workspace unsafe shell', files.workspaceUi, 'shell: true');
forbidText('Workspace unsafe evaluation', files.workspaceUi, 'eval(');
const inlineScript = extractSingleInlineScript(files.workspaceUi);
if (!inlineScript) failures.push('GitHub workspace: missing inline interaction script');
else {
  try { new Script(inlineScript, { filename: 'public/control-room/github-workspace.html' }); }
  catch (error) { failures.push(`GitHub workspace: invalid inline JS: ${String(error)}`); }
}

requireText('Terminal route', files.terminalRoute, 'CONTROL_ROOM_TERMINAL_ENABLED');
requireText('Terminal route', files.terminalRoute, 'CONTROL_ROOM_TERMINAL_ALLOW_REMOTE');
requireText('Terminal route', files.terminalRoute, 'expectedCommitSha');
requireText('Terminal route', files.terminalRoute, 'missionExpectedHeadSha');
requireText('Terminal route', files.terminalRoute, 'MISSION_HEAD_MISMATCH');
requireText('Terminal route', files.terminalRoute, 'COMMAND_NOT_ALLOWED_IN_MISSION_STATE');
requireText('Terminal route', files.terminalRoute, 'outputTruncated');
requireText('Terminal route', files.terminalRoute, "status: proofEligible ? 'pass'");

requireText('Terminal runner', files.runner, 'shell: false');
requireText('Terminal runner', files.runner, 'realpath');
requireText('Terminal runner', files.runner, 'this.terminate');
forbidText('Terminal runner', files.runner, 'shell: true');
forbidText('Terminal runner', files.runner, "spawn('bash'");
forbidText('Terminal runner', files.runner, "spawn('sh'");

requireText('Terminal registry', files.registry, 'playwright@${PLAYWRIGHT_VERSION}');
requireText('Terminal registry', files.registry, "'deps.playwright-browser'");
requireText('Terminal registry', files.registry, "'verify.terminal-contract'");
requireCount('Terminal registry', files.registry, "'verify.ai-skills'", 4);
requireCount('Terminal registry', files.registry, "evidenceKind: 'artifact_provenance'", 4);
requireText('Terminal registry', files.registry, "['run', 'verify:ai-skills']");
requireText('Terminal registry', files.registry, "['run', 'verify:ai-skill-contract']");
requireText('Terminal registry', files.registry, "'verify.cookies'");
requireText('Terminal registry', files.registry, "['run', 'verify:cookies']");
requireText('Terminal registry', files.registry, "['runtime/promotion_gates_all.py']");
for (const project of [
  'founder-control-room',
  'sekret-bip',
  'l99',
  'chief-ai-machine',
  'signal-loop',
  'juss-beautiful-hair-private',
  'juss-beautiful-hair',
  'untold-stories',
]) {
  requireText('Terminal registry portfolio coverage', files.registry, `'${project}'`);
}
requireText('SignalLoop exact-head read commands', files.registry, "...gitReadCommands('signal-loop', 'signal-loop')");
forbidText('SignalLoop non-read execution', files.registry, "spec('signal-loop'");
forbidText('SignalLoop unverified script execution', files.registry, "...playwrightSetupCommands('signal-loop'");
forbidText('Terminal registry', files.registry, "'bash'");
forbidText('Terminal registry', files.registry, "'sh'");
forbidText('Terminal registry', files.registry, "'powershell'");

requireText('GitHub provider', files.githubProvider, 'resolvedRefs');
requireText('GitHub provider', files.githubProvider, 'head: exactHeadSha');
requireText('GitHub provider', files.githubProvider, 'this.resolvedRefs.delete(headKey)');
requireText('GitHub provider', files.githubProvider, 'this.resolvedRefs.delete(baseKey)');
requireText('GitHub provider', files.githubProvider, 'this.pullRequestContextByProject.delete(projectId)');
requireText('GitHub provider', files.githubProvider, 'this.octokit.pulls.merge');
requireText('GitHub provider', files.githubProvider, 'this.octokit.repos.merge');
requireText('GitHub provider', files.githubProvider, 'requires resolveRef');

requireText('Evidence types', files.evidenceTypes, "'browser_test'");
requireText('Evidence types', files.evidenceTypes, "'artifact_provenance'");
requireText('Evidence types', files.evidenceTypes, "'security_scan'");

requireText('Package scripts', files.packageJson, 'verify:local-workspace');
requireText('Local workspace preflight', files.localWorkspace, 'CONTROL_ROOM_WORKSPACE_ROOT');
requireText('Local workspace preflight', files.localWorkspace, 'jbh-private');
requireText('Local workspace preflight', files.localWorkspace, 'jussbeautifulhair-site');
requireText('Local workspace preflight', files.localWorkspace, 'untold-stories-storefront');
requireText('Local workspace preflight', files.localWorkspace, 'a8a4c4fd892f78ba8d6f239598fbe93cef80b7ca');
requireText('Local workspace preflight', files.localWorkspace, '3a9f67c810fab470f4158b5f847b19a25a5b021f');
requireText('Local workspace preflight', files.localWorkspace, 'ce86a74d7d6e3bc8238d1131d79d5b57c3911518');
requireText('Local workspace preflight', files.localWorkspace, 'private checkout');
requireText('Local workspace preflight', files.localWorkspace, 'must not be nested inside the public Control Room repository');
requireText('Local workspace preflight', files.localWorkspace, "spawn('git'");
requireText('Local workspace preflight', files.localWorkspace, 'shell: false');
forbidText('Local workspace preflight', files.localWorkspace, "spawn('bash'");
forbidText('Local workspace preflight', files.localWorkspace, "spawn('sh'");

requireText('Local workspace docs', files.localWorkspaceDocs, 'Private repositories must never be copied or nested');
requireText('Local workspace docs', files.localWorkspaceDocs, 'A passing preflight is not mission evidence by itself');
requireText('Local workspace docs', files.localWorkspaceDocs, 'CONTROL_ROOM_TERMINAL_ALLOW_REMOTE=false');
requireText('Local workspace docs', files.localWorkspaceDocs, 'No approval carries forward');

requireText('Local workspace UX', files.localWorkspaceUx, 'Use a cockpit, not a wizard');
requireText('Local workspace UX', files.localWorkspaceUx, 'Never label `steps: null` as a code failure');
requireText('Local workspace UX', files.localWorkspaceUx, 'Workspace is ready. This is not mission proof');
requireText('Local workspace UX', files.localWorkspaceUx, 'Exact-head evidence is complete. Founder merge approval is still separate');

requireText('Migration', files.migration, 'create table if not exists approval_executions');
requireText('Migration', files.migration, "status in ('pending', 'succeeded', 'failed')");
requireText('Migration', files.migration, 'change_proposals_provider_pr_dedup');
requireText('Migration', files.migration, 'releases_provider_deployment_dedup');
requireText('Migration', files.migration, 'create table if not exists terminal_runs');
requireText('Migration', files.migration, 'terminal_runs_one_active_per_project');
requireText('Migration', files.migration, "'juss-beautiful-hair-private'");
requireText('Migration', files.migration, 'alter table terminal_runs enable row level security');

if (failures.length > 0) {
  console.error('Guarded terminal contract failed:');
  for (const failure of failures) console.error(` - ${failure}`);
  process.exit(1);
}

console.log('Guarded terminal contract passed.');
