import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  TARGETS, buildRulesetPlan, normalizeRulesetPayload, verifyApproval, reconcileProvider, parseFcrRulesetPreviewCommand, dispatchFcrRulesetPreview,
} from './reconcile-handshake-rulesets.mjs';

const SHA = 'a'.repeat(40);
const rule = (type, parameters) => ({ type, ...(parameters ? { parameters } : {}) });
const checks = (repo) => TARGETS[repo].requiredChecks.map((name, index) => ({
  id: index + 1, head_sha: 'b'.repeat(40), name,
  app: { id: name === 'GitGuardian Security Checks' ? 46505 : name === 'CodeQL' || name === 'Bearer' ? 57789 : 15368, slug: name === 'GitGuardian Security Checks' ? 'gitguardian' : name === 'CodeQL' || name === 'Bearer' ? 'github-advanced-security' : 'github-actions' },
  status: 'completed', conclusion: 'success',
}));
function fixture(repo) {
  const target = TARGETS[repo];
  const rulesets = target.rulesetIds.map((id) => ({
    id, name: 'Existing rule ' + id, target: 'branch', enforcement: 'active',
    conditions: { ref_name: { include: ['~DEFAULT_BRANCH'], exclude: [] } },
    bypass_actors: [{ actor_id: 5, actor_type: 'RepositoryRole', bypass_mode: 'always' }],
    rules: [
      rule('deletion'), rule('non_fast_forward'), rule('required_signatures'),
      rule('required_linear_history'),
      rule('pull_request', { required_approving_review_count: repo === 'jussray/Sekret-Bip' ? 1 : 0, require_code_owner_review: true, require_last_push_approval: true, dismiss_stale_reviews_on_push: true, required_review_thread_resolution: true }),
      rule('code_scanning', { code_scanning_tools: [{ tool: 'CodeQL', security_alerts_threshold: 'high_or_higher', alerts_threshold: 'all' }] }),
      rule('required_status_checks', { strict_required_status_checks_policy: true, required_status_checks: [{ context: 'impossible-post-main-check', integration_id: 15368 }, { context: target.requiredChecks[0], integration_id: 15368 }] }),
      rule('required_deployments', { required_deployment_environments: target.releaseEnvironments }),
    ],
  }));
  const releaseWorkflow = repo === 'jussray/founder-control-room'
    ? 'on: workflow_call\njobs:\n  release:\n    environment: production\n    run: test "$current_main" = "$EXPECTED_HEAD_SHA"\n'
    : 'on:\n  push:\n    branches: [main]\njobs:\n  deploy:\n    environment: Production\n    run: test "$TARGET_SHA" = "$current_main"\n';
  return {
    repository: repo, expectedMainSha: SHA, observedMainSha: SHA, expectedHeadSha: 'b'.repeat(40),
    pullRequest: { state: 'open', draft: false, base: { sha: SHA }, head: { sha: 'b'.repeat(40) } },
    rulesets, checkRuns: checks(repo),
    releaseWorkflow,
    environments: target.releaseEnvironments.map((name) => ({
      name, protection_rules: name.toLowerCase() === 'production' ? [{ type: 'required_reviewers' }] : [],
      deployment_branch_policy: name.toLowerCase() === 'production' ? { protected_branches: true } : null,
    })),
    founderOnlyPolicy: 'Current phase: founder-only\nrequire_code_owner_review: false\nrequire_last_push_approval: false',
  };
}

function transportFor(input, { rejectSecondWrite = false, reportedCheckCount = input.checkRuns.length } = {}) {
  const base = '/repos/' + input.repository;
  const live = new Map(input.rulesets.map((r) => [r.id, structuredClone(r)]));
  let writes = 0;
  let rejectedOnce = false;
  const request = async (path, token, method = 'GET', body) => {
    assert.equal(token, 'synthetic-scoped-token');
    if (path === base + '/branches/main') return { commit: { sha: input.observedMainSha } };
    if (path.startsWith(base + '/pulls/')) return structuredClone(input.pullRequest);
    if (path.includes('/check-runs?')) return { total_count: reportedCheckCount, check_runs: structuredClone(input.checkRuns) };
    if (path === base + '/environments?per_page=100') return {
      total_count: input.environments.length, environments: structuredClone(input.environments),
    };
    if (path.includes('/contents/' + TARGETS[input.repository].releaseWorkflowPath)) {
      return { encoding: 'base64', content: Buffer.from(input.releaseWorkflow, 'utf8').toString('base64') };
    }
    if (path.includes('/contents/docs/governance/main-governance-acceptance-probe.md')) {
      return { encoding: 'base64', content: Buffer.from(input.founderOnlyPolicy, 'utf8').toString('base64') };
    }
    const match = path.match(/\/rulesets\/(\d+)$/);
    if (!match) throw new Error('unexpected provider path ' + path);
    const id = Number(match[1]);
    assert.equal(live.has(id), true);
    if (method === 'GET') return structuredClone(live.get(id));
    assert.equal(method, 'PUT');
    writes++;
    if (rejectSecondWrite && writes === 2 && !rejectedOnce) {
      rejectedOnce = true;
      throw new Error('synthetic second-ruleset provider failure');
    }
    live.set(id, { ...structuredClone(live.get(id)), ...structuredClone(body) });
    return structuredClone(live.get(id));
  };
  return { request, live, original: structuredClone(input.rulesets), getWrites: () => writes };
}

describe('provider write boundary', () => {
  it('preview performs no PUTs and returns exact provider-bound plan digest', async () => {
    const source = fixture('jussray/founder-control-room');
    const fake = transportFor(source);
    const preview = await reconcileProvider({
      repository: source.repository, prNumber: 1194,
      expectedMainSha: source.expectedMainSha, expectedHeadSha: source.expectedHeadSha,
      token: 'synthetic-scoped-token', apply: false, transport: fake.request,
    });
    assert.equal(preview.applied, false);
    assert.equal(preview.digest, buildRulesetPlan(source).digest);
    assert.equal(fake.getWrites(), 0);
  });
  it('rechecks and reads back every exact founder-approved PUT before reporting applied', async () => {
    const source = fixture('jussray/founder-control-room');
    const fake = transportFor(source);
    const digest = buildRulesetPlan(source).digest;
    const receipts = [];
    const applied = await reconcileProvider({
      repository: source.repository, prNumber: 1194,
      expectedMainSha: source.expectedMainSha, expectedHeadSha: source.expectedHeadSha,
      approvedPlanDigest: digest, approvedHeadSha: source.expectedHeadSha,
      token: 'synthetic-scoped-token', apply: true, transport: fake.request,
      backupWriter: (receipt) => receipts.push(receipt),
    });
    assert.equal(applied.applied, true);
    assert.deepEqual(applied.updatedRulesetIds, TARGETS[source.repository].rulesetIds);
    assert.equal(fake.getWrites(), 2);
    assert.equal(receipts.length, 1);
    assert.equal(receipts[0].beforePayloads.length, 2);
  });
  it('rolls back the first rule if the second provider update fails', async () => {
    const source = fixture('jussray/founder-control-room');
    const fake = transportFor(source, { rejectSecondWrite: true });
    const digest = buildRulesetPlan(source).digest;
    await assert.rejects(reconcileProvider({
      repository: source.repository, prNumber: 1194,
      expectedMainSha: source.expectedMainSha, expectedHeadSha: source.expectedHeadSha,
      approvedPlanDigest: digest, approvedHeadSha: source.expectedHeadSha,
      token: 'synthetic-scoped-token', apply: true, transport: fake.request,
      backupWriter: () => {},
    }), /rollback=verified for completed writes/);
    for (const entry of fake.original) assert.deepEqual(fake.live.get(entry.id), entry);
    assert.equal(fake.getWrites(), 3);
  });
});

describe('governed Handshake ruleset reconciliation', () => {
  for (const repo of Object.keys(TARGETS)) {
    it('retains code scanning, history, signatures, bypass, conditions and review-thread protections for ' + repo, () => {
      const input = fixture(repo), before = structuredClone(input.rulesets);
      const plan = buildRulesetPlan(input);
      assert.equal(plan.updates.length, input.rulesets.length);
      assert.equal(input.rulesets[0].rules.at(-1).type, 'required_deployments');
      assert.deepEqual(input.rulesets, before, 'planning never mutates provider evidence');
      for (const update of plan.updates) {
        assert.deepEqual(update.after.bypass_actors, update.before.bypass_actors);
        assert.deepEqual(update.after.conditions, update.before.conditions);
        for (const preserved of ['code_scanning', 'required_linear_history', 'required_signatures', 'non_fast_forward', 'deletion']) {
          assert.deepEqual(update.after.rules.find(r => r.type === preserved), update.before.rules.find(r => r.type === preserved));
        }
        assert.equal(update.after.rules.some(r => r.type === 'required_deployments'), false);
        assert.equal(update.after.rules.find(r => r.type === 'pull_request').parameters.required_review_thread_resolution, true);
        assert.deepEqual(update.after.rules.find(r => r.type === 'required_status_checks').parameters.required_status_checks.map(x => x.context), TARGETS[repo].requiredChecks);
        assert.equal(normalizeRulesetPayload(update.after).name, update.before.name);
      }
      assert.match(plan.digest, /^[a-f0-9]{64}$/);
    });
  }
  it('preserves aggregate deletion protection when the secondary Bip ruleset does not own deletion', () => {
    const x = fixture('jussray/Sekret-Bip');
    x.rulesets[1].rules = x.rulesets[1].rules.filter((r) =>
      r.type !== 'deletion' && r.type !== 'non_fast_forward' && r.type !== 'required_signatures');
    const plan = buildRulesetPlan(x);
    assert.equal(plan.updates.length, 2);
    assert.equal(plan.updates[0].after.rules.some((r) => r.type === 'deletion'), true);
    assert.equal(plan.updates[1].after.rules.some((r) => r.type === 'deletion'), false);
    assert.deepEqual(plan.updates[1].after.bypass_actors, x.rulesets[1].bypass_actors);
  });
  it('fails closed if every ruleset has lost deletion or force-push protection', () => {
    const x = fixture('jussray/founder-control-room');
    for (const ruleset of x.rulesets) ruleset.rules = ruleset.rules.filter((r) =>
      r.type !== 'deletion' && r.type !== 'non_fast_forward');
    assert.throws(() => buildRulesetPlan(x), /aggregate deletion.*force-push/i);
  });
  it('preserves previously required security scanners as load-bearing PR checks', () => {
    for (const repo of Object.keys(TARGETS)) {
      for (const context of ['CodeQL', 'GitGuardian Security Checks',
        'Analyze (actions)', 'Analyze (javascript-typescript)', 'Analyze (python)']) {
        assert.equal(TARGETS[repo].requiredChecks.includes(context), true, repo + ': ' + context);
      }
    }
  });
  it('does not change FCR review count or bypass behavior', () => {
    const plan = buildRulesetPlan(fixture('jussray/founder-control-room'));
    assert.equal(plan.updates[0].after.rules.find(r => r.type === 'pull_request').parameters.required_approving_review_count, 0);
    assert.equal(plan.updates[0].after.rules.find(r => r.type === 'pull_request').parameters.dismiss_stale_reviews_on_push, true);
  });
  it('applies documented founder-only review phase to both Bip rulesets only', () => {
    const plan = buildRulesetPlan(fixture('jussray/Sekret-Bip'));
    for (const u of plan.updates) {
      assert.equal(u.after.rules.find(r => r.type === 'pull_request').parameters.required_approving_review_count, 0);
      assert.equal(u.after.rules.find(r => r.type === 'pull_request').parameters.require_code_owner_review, false);
      assert.equal(u.after.rules.find(r => r.type === 'pull_request').parameters.require_last_push_approval, false);
    }
  });
  it('fails closed if release environment proof is absent', () => {
    const x=fixture('jussray/founder-control-room'); x.environments=[];
    assert.throws(()=>buildRulesetPlan(x), /release environment/i);
  });
  it('fails closed if workflow does not require exact current main', () => {
    const x=fixture('jussray/Sekret-Bip');x.releaseWorkflow='on: push';
    assert.throws(()=>buildRulesetPlan(x), /release workflow/i);
  });
  it('fails closed if exact PR head/base has moved', () => {
    const x=fixture('jussray/Sekret-Bip');x.pullRequest.head.sha='c'.repeat(40);
    assert.throws(()=>buildRulesetPlan(x), /head mismatch/i);
  });
  it('fails closed if required CI check missing or untrusted', () => {
    const x=fixture('jussray/founder-control-room'); x.checkRuns=x.checkRuns.filter(x=>x.name!=='CodeQL');
    assert.throws(()=>buildRulesetPlan(x), /required check/i);
  });
  it('rejects a newer failed attempt even when an earlier successful duplicate check exists', () => {
    const x=fixture('jussray/founder-control-room');
    x.checkRuns.push({ id: 999, head_sha: x.expectedHeadSha, name: 'Required Gate', app: { id: 15368, slug: 'github-actions' },
      status: 'completed', conclusion: 'failure' });
    assert.throws(() => buildRulesetPlan(x), /failing or incomplete.*check/i);
  });
  it('rejects a red unrelated current-head CI check before governance mutation', () => {
    const x=fixture('jussray/Sekret-Bip');
    x.checkRuns.push({ id: 999, head_sha: x.expectedHeadSha, name: 'production browser security proof',
      app: { id: 15368, slug: 'github-actions' }, status: 'completed', conclusion: 'failure' });
    assert.throws(() => buildRulesetPlan(x), /failing or incomplete.*check/i);
  });
  it('rejects mixed-head and unbound check evidence', () => {
    for (const head of ['c'.repeat(40), undefined]) {
      const x = fixture('jussray/founder-control-room');
      x.checkRuns[0].head_sha = head;
      assert.throws(() => buildRulesetPlan(x), /failing or incomplete current-head/);
    }
  });
  it('rejects unknown conclusions, duplicate IDs, and ambiguous required check names', () => {
    const unknown = fixture('jussray/founder-control-room');
    unknown.checkRuns.push({ ...unknown.checkRuns[0], id: 999, name: 'Other', conclusion: 'unexpected' });
    assert.throws(() => buildRulesetPlan(unknown), /failing or incomplete current-head/);
    const duplicateId = fixture('jussray/founder-control-room');
    duplicateId.checkRuns.push({ ...duplicateId.checkRuns[0], name: 'Other' });
    assert.throws(() => buildRulesetPlan(duplicateId), /failing or incomplete current-head/);
    const duplicateName = fixture('jussray/founder-control-room');
    duplicateName.checkRuns.push({ ...duplicateName.checkRuns[0], id: 999 });
    assert.throws(() => buildRulesetPlan(duplicateName), /not uniquely successful/);
  });
  it('permits nonrequired skipped lanes but never substitutes them for required execution', () => {
    const x = fixture('jussray/founder-control-room');
    x.checkRuns.push({ ...x.checkRuns[0], id: 999, name: 'Nonrequired', conclusion: 'skipped' });
    assert.equal(buildRulesetPlan(x).applied, false);
    x.checkRuns[0].conclusion = 'skipped';
    assert.throws(() => buildRulesetPlan(x), /not uniquely successful/);
  });
  it('rejects incomplete provider check lists before producing a plan or writing', async () => {
    const x = fixture('jussray/founder-control-room');
    const fake = transportFor(x, { reportedCheckCount: x.checkRuns.length + 1 });
    await assert.rejects(reconcileProvider({
      repository: x.repository, prNumber: 1254,
      expectedMainSha: x.expectedMainSha, expectedHeadSha: x.expectedHeadSha,
      token: 'synthetic-scoped-token', transport: fake.request,
    }), /check-run result paginated or incomplete/);
    assert.equal(fake.getWrites(), 0);
  });
  it('requires a matching founder-bound immutable digest before applying', () => {
    const plan=buildRulesetPlan(fixture('jussray/Sekret-Bip'));
    assert.throws(()=>verifyApproval(plan,{ planDigest:'0'.repeat(64), headSha:plan.expectedHeadSha}),/approval/i);
    assert.throws(()=>verifyApproval(plan,{ planDigest:plan.digest, headSha:'c'.repeat(40)}),/approval/i);
    assert.equal(verifyApproval(plan,{planDigest:plan.digest,headSha:plan.expectedHeadSha}),true);
  });
});

describe('FCR check-identity-only repair', () => {
  const expression = "github.event_name == 'pull_request' && 'PR Continuity Exact-Head Gate' || 'PR Continuity Exact-Head Gate (pull_request_target copy, not gating)'";
  function identityFixture() {
    const f = fixture('jussray/founder-control-room');
    f.pullRequest.base.ref = 'main';
    f.checkRuns = f.checkRuns.map((r, i) => ({ ...r, id: i + 101, head_sha: f.expectedHeadSha }));
    const s = f.rulesets[0].rules.find(r => r.type === 'required_status_checks');
    s.parameters.required_status_checks.push(
      { context: expression, integration_id: 15368 },
      { context: 'Verify test-ledger contract', integration_id: 85455 });
    s.parameters.required_status_checks[1].integration_id = 34548;
    return f;
  }
  it('changes only three check entries in the named exact-head rule and keeps deployments and all other protections', () => {
    const f = identityFixture(), expected = structuredClone(f.rulesets[0]);
    const entries = expected.rules.find(r => r.type === 'required_status_checks').parameters.required_status_checks;
    entries[1].integration_id = 15368;
    entries[2].context = 'PR Continuity Exact-Head Gate';
    entries[3].integration_id = 15368;
    const plan = buildRulesetPlan(f, { checkIdentitiesOnly: true });
    assert.equal(plan.updates.length, 1);
    assert.equal(plan.updates[0].id, 20819094);
    assert.deepEqual(plan.updates[0].after, expected);
    assert.equal(plan.applied, false);
    assert.equal(plan.checkEvidence.length, 3);
  });
  it('does not use a predecessor success over a newer failure', () => {
    const f = identityFixture();
    const check = f.checkRuns.find(r => r.name === 'Required Gate');
    f.checkRuns.push({ ...check, id: 999, conclusion: 'failure' });
    assert.throws(() => buildRulesetPlan(f, { checkIdentitiesOnly: true }), /latest exact-head check/i);
  });
  it('refuses different SHA, spoofed source and a colliding continuity name', () => {
    for (const mutate of [
      (f) => { f.checkRuns.find(r => r.name === 'Required Gate').head_sha = 'c'.repeat(40); },
      (f) => { f.checkRuns.find(r => r.name === 'Required Gate').app = { id: 1, slug: 'github-actions' }; },
      (f) => { f.rulesets[0].rules.find(r => r.type === 'required_status_checks').parameters.required_status_checks.push({ context: 'PR Continuity Exact-Head Gate', integration_id: 15368 }); },
    ]) {
      const f = identityFixture();
      mutate(f);
      assert.throws(() => buildRulesetPlan(f, { checkIdentitiesOnly: true }), /GOVERNANCE_BLOCKED/);
    }
  });
  it('uses a newer successful attempt without deleting historical cancellation evidence', () => {
    const f = identityFixture();
    const check = f.checkRuns.find(r => r.name === 'PR Continuity Exact-Head Gate');
    f.checkRuns.push({ ...check, id: 1, conclusion: 'cancelled' });
    const plan = buildRulesetPlan(f, { checkIdentitiesOnly: true });
    assert.equal(f.checkRuns.find(r => r.id === 1).conclusion, 'cancelled');
    assert.equal(plan.checkEvidence.find(x => x.context === check.name).checkRunId, check.id);
  });
  it('requires exact approval and only writes the target ruleset', async () => {
    const f = identityFixture();
    const fake = transportFor(f);
    const common = { repository: f.repository, prNumber: 1303, checkIdentitiesOnly: true,
      expectedMainSha: f.expectedMainSha, expectedHeadSha: f.expectedHeadSha,
      token: 'synthetic-scoped-token', transport: fake.request, backupWriter: () => {} };
    const preview = await reconcileProvider(common);
    assert.equal(fake.getWrites(), 0);
    await assert.rejects(reconcileProvider({ ...common, apply: true }), /approval/i);
    assert.equal(fake.getWrites(), 0);
    const out = await reconcileProvider({ ...common, apply: true, approvedPlanDigest: preview.digest, approvedHeadSha: f.expectedHeadSha });
    assert.deepEqual(out.updatedRulesetIds, [20819094]);
    assert.equal(fake.getWrites(), 1);
  });
});

describe('GitHub-native FCR identity preview command', () => {
  const head = 'b'.repeat(40);
  const command = '/ruleset-preview 1327 ' + SHA + ' ' + head;
  it('produces only the existing protected read-only identity preview dispatch', () => {
    assert.deepEqual(parseFcrRulesetPreviewCommand(command), {
      ref: 'main',
      inputs: {
        target_repository: 'jussray/founder-control-room', pr_number: '1327',
        expected_main_sha: SHA, expected_pr_head_sha: head,
        check_identities_only: 'true', apply: 'false',
      },
    });
  });
  it('rejects extra fields, apply requests, newlines, invalid identities and other commands', () => {
    for (const invalid of [
      command + ' --apply', command + '\n', command + ' ',
      '/ruleset-preview 0 ' + SHA + ' ' + head,
      '/ruleset-preview 1327 ' + SHA.toUpperCase() + ' ' + head,
      '/ruleset-preview 1327 ' + '0'.repeat(40) + ' ' + head,
      '/ruleset-apply 1327 ' + SHA + ' ' + head,
      '/ruleset-preview 1327 ' + SHA + ' ' + head.slice(1),
      null,
    ]) assert.throws(() => parseFcrRulesetPreviewCommand(invalid), /GOVERNANCE_BLOCKED/);
  });
  it('keeps the comment dispatch founder-bound and separate from protected apply', () => {
    const workflow = readFileSync(new URL('../.github/workflows/handshake-ruleset-reconciliation.yml', import.meta.url), 'utf8');
    const job = workflow.split('  dispatch-founder-preview:')[1]?.split('  founder-authorized-provider-reconciliation:')[0];
    assert.ok(job);
    assert.match(job, /github\.event\.issue\.number == 418/);
    assert.match(job, /github\.event\.comment\.user\.id == 286642846/);
    assert.match(job, /github\.event\.comment\.user\.login == 'jussray'/);
    assert.match(job, /github\.repository == 'jussray\/founder-control-room'/);
    assert.match(job, /--dispatch-preview-command/);
    assert.match(job, /GITHUB_EVENT_PATH|github\.event_path/);
    assert.match(job, /GITHUB_TOKEN: \$\{\{ github\.token \}\}/);
    assert.match(job, /actions: write/);
    assert.doesNotMatch(job, /secrets\.|--apply|approval_plan_sha256|environment: production/);
  });
});

describe('FCR preview dispatch execution (mocked provider, no live writes)', () => {
  const repository = 'jussray/founder-control-room';
  const head = 'b'.repeat(40);
  function input() {
    const calls = [];
    const event = {
      action: 'created', repository: { full_name: repository },
      issue: { number: 418 },
      comment: { id: 123, user: { id: 286642846, login: 'jussray' },
        body: '/ruleset-preview 1327 ' + SHA + ' ' + head },
    };
    const main = { commit: { sha: SHA } };
    const pr = { number: 1327, state: 'open', draft: false,
      base: { ref: 'main', sha: SHA, repo: { full_name: repository } },
      head: { sha: head, repo: { full_name: repository } } };
    const transport = async (path, token, method = 'GET', body) => {
      calls.push({ path, method, body });
      if (method === 'GET' && path.endsWith('/branches/main')) return main;
      if (method === 'GET' && path.endsWith('/pulls/1327')) return pr;
      if (method === 'POST' && path.endsWith('/handshake-ruleset-reconciliation.yml/dispatches')) return null;
      throw new Error('unexpected provider operation');
    };
    return { calls, main, pr, args: { event, repository, checkoutSha: SHA,
      ref: 'refs/heads/main', token: 'synthetic-test-token', transport } };
  }
  it('dispatches exactly one immutable read-only preview after live reads', async () => {
    const f = input();
    const result = await dispatchFcrRulesetPreview(f.args);
    assert.equal(result.dispatched, true);
    assert.equal(result.applied, false);
    assert.equal(result.commentId, 123);
    assert.deepEqual(f.calls.map(c => c.method), ['GET', 'GET', 'POST']);
    assert.deepEqual(f.calls.at(-1).body, parseFcrRulesetPreviewCommand(f.args.event.comment.body));
    assert.equal(f.calls.at(-1).path, '/repos/' + repository + '/actions/workflows/handshake-ruleset-reconciliation.yml/dispatches');
  });
  it('rejects unauthorized identity, stale checkout, moved main or PR, forks and drafts without dispatch', async () => {
    for (const mutate of [
      f => { f.args.event.comment.user.id = 1; },
      f => { f.args.event.comment.user.login = 'other'; },
      f => { f.args.event.issue.number = 247; },
      f => { f.args.event.issue.pull_request = {}; },
      f => { f.args.event.action = 'edited'; },
      f => { f.args.ref = 'refs/heads/other'; },
      f => { f.args.repository = 'other/repo'; },
      f => { f.args.checkoutSha = head; },
      f => { f.main.commit.sha = head; },
      f => { f.pr.base.sha = head; },
      f => { f.pr.head.sha = SHA; },
      f => { f.pr.head.repo.full_name = 'other/fork'; },
      f => { f.pr.draft = true; },
      f => { f.pr.state = 'closed'; },
    ]) {
      const f = input(); mutate(f);
      await assert.rejects(dispatchFcrRulesetPreview(f.args), /GOVERNANCE_BLOCKED/);
      assert.equal(f.calls.filter(c => c.method === 'POST').length, 0);
    }
  });
  it('does not report dispatched when the provider rejects the POST', async () => {
    const f = input(), original = f.args.transport;
    f.args.transport = async (...args) => {
      if (args[2] === 'POST') throw new Error('provider rejected dispatch');
      return original(...args);
    };
    await assert.rejects(dispatchFcrRulesetPreview(f.args), /provider rejected dispatch/);
  });
});
