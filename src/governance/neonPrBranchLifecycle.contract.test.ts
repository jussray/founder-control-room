import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync('.github/workflows/neon-pr-branches.yml', 'utf8');

describe('Neon pull-request branch lifecycle contract', () => {
  it('uses a stable PR-scoped branch identity and pinned Neon actions', () => {
    expect(workflow).toContain('types: [opened, reopened, synchronize, closed]');
    expect(workflow).toContain('group: neon-pr-${{ github.event.pull_request.number }}');
    expect(workflow).toContain('branch_name: preview/pr-${{ github.event.number }}');
    expect(workflow).toContain('branch: ${{ steps.neon_branch.outputs.branch_id }}');
    expect(workflow).toContain('github.event.pull_request.head.repo.full_name == github.repository');
    expect(workflow).toContain('neondatabase/create-branch-action@fb620d43d4c565abaf088b848a4e28e5c4ea4d9c');
    expect(workflow).toContain('neondatabase/delete-branch-action@4468d825d5a88ef4012f1705a82f02ec3072f776');
  });

  it('resolves create/migration scope against the live target branch instead of the historical PR file snapshot', () => {
    expect(workflow).toContain('BASE_REF: ${{ github.event.pull_request.base.ref }}');
    expect(workflow).toContain('EXPECTED_HEAD_SHA: ${{ github.event.pull_request.head.sha }}');
    expect(workflow).toContain('git ls-remote --heads origin "refs/heads/${BASE_REF}"');
    expect(workflow).toContain('git merge-base --is-ancestor "$live_base_sha" "$EXPECTED_HEAD_SHA"');
    expect(workflow).toContain('git diff --name-only "$live_base_sha" "$EXPECTED_HEAD_SHA"');
    expect(workflow).toContain(
      'git diff --name-status --no-renames "$LIVE_BASE_SHA" "$EXPECTED_HEAD_SHA" -- \'supabase/migrations/*.sql\'',
    );
    expect(workflow).toContain('live_base_sha=${live_base_sha}');
    expect(workflow).toContain('Stale PR ancestry');
    expect(workflow).toContain('PREVIEW_CONTRACT="supabase/preview-contracts/${migration##*/}"');
    expect(workflow).toContain('Running migration preview contract: $PREVIEW_CONTRACT');
    expect(workflow).toContain('Re-running migration preview contract on exact candidate: $PREVIEW_CONTRACT');
  });

  it('classifies a known merged head as superseded without granting database proof', () => {
    const start = workflow.indexOf('          if ! git merge-base --is-ancestor "$live_base_sha" "$EXPECTED_HEAD_SHA"; then');
    const end = workflow.indexOf('          mapfile -t CHANGED_FILES', start);
    const guard = workflow.slice(start, end);
    const directory = mkdtempSync(join(tmpdir(), 'fcr-neon-superseded-'));
    const head = 'a'.repeat(40);
    const base = 'b'.repeat(40);
    const merge = 'c'.repeat(40);
    const exact = {
      number: 1346, state: 'closed', merged: true, merge_commit_sha: merge,
      head: { sha: head, repo: { full_name: 'jussray/founder-control-room' } },
      base: { ref: 'main', repo: { full_name: 'jussray/founder-control-room' } },
    };
    const cases = [
      { label: 'landed exact head', proof: exact, linked: true, api: true, expected: 0 },
      { label: 'open PR', proof: { ...exact, state: 'open', merged: false }, expected: 1 },
      { label: 'head moved', proof: { ...exact, head: { ...exact.head, sha: 'd'.repeat(40) } }, expected: 1 },
      { label: 'not merged', proof: { ...exact, merged: false }, expected: 1 },
      { label: 'retargeted', proof: { ...exact, base: { ...exact.base, ref: 'other' } }, expected: 1 },
      { label: 'wrong repository', proof: { ...exact, head: { ...exact.head, repo: { full_name: 'other/repo' } } }, expected: 1 },
      { label: 'merge not on live base', proof: exact, linked: false, api: true, expected: 1 },
      { label: 'GitHub unavailable', proof: exact, linked: true, api: false, expected: 1 },
    ];
    try {
      for (const fixture of cases) {
        const output = join(directory, 'outputs');
        const summary = join(directory, 'summary');
        writeFileSync(output, '');
        writeFileSync(summary, '');
        const setup = [
          'set -euo pipefail',
          'live_base_sha=' + base,
          'git(){ [[ "$3" = "$MERGE_SHA" && "$4" = "$live_base_sha" && "$LINKED" = true ]]; }',
          'curl(){ [[ "$API_OK" = true ]] && printf "%s" "$FIXTURE"; }',
        ].join('\n');
        const result = spawnSync('bash', ['-c', setup + '\n' + guard], {
          cwd: directory, encoding: 'utf8', env: {
            ...process.env, EXPECTED_HEAD_SHA: head, BASE_REF: 'main',
            GITHUB_REPOSITORY: 'jussray/founder-control-room', GITHUB_API_URL: 'https://api.github.com',
            PR_NUMBER: '1346', GH_TOKEN: 'test-only', GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: summary,
            MERGE_SHA: merge, LINKED: String(fixture.linked ?? true),
            API_OK: String(fixture.api ?? true), FIXTURE: JSON.stringify(fixture.proof),
          },
        });
        expect(result.status, fixture.label + ': ' + result.stdout + result.stderr).toBe(fixture.expected);
        expect(readFileSync(output, 'utf8'), fixture.label).toBe(fixture.expected === 0 ? 'scope_status=SUPERSEDED_MERGED_PR\n' : '');
        if (fixture.expected === 0) {
          expect(readFileSync(summary, 'utf8')).toContain('No preview was created or verified');
        } else {
          expect(result.stdout).toContain('Stale PR ancestry');
        }
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('requires canonical Supabase proof and gates Neon only on explicit provider preview scope', () => {
    expect(workflow).toContain('name: Create Neon Branch');
    expect(workflow).toContain('pull-requests: read');
    expect(workflow.match(/- name: Classify Neon preview scope/g)).toHaveLength(1);
    expect(workflow).toContain('NEEDS_SUPABASE=false');
    expect(workflow).toContain('NEEDS_NEON=false');
    expect(workflow).toContain('supabase/*)');
    expect(workflow).toContain('supabase/preview-fixtures/*.sql');
    expect(workflow).toContain('supabase/preview-contracts/*.sql');
    expect(workflow).toContain('supabase/preview-assertions/*.sql');
    expect(workflow).toContain('if [ -f "supabase/preview-fixtures/$preview_file" ]');
    expect(workflow).toContain('needs_supabase=${NEEDS_SUPABASE}');
    expect(workflow).toContain('needs_neon=${NEEDS_NEON}');
    expect(workflow).toContain("if: steps.neon_scope.outputs.needs_supabase == 'true'");
    expect(workflow).toContain("if: steps.neon_scope.outputs.needs_supabase == 'false'");
    expect(workflow).toContain('uses: supabase/setup-cli@v1');
    expect(workflow).toContain('supabase start');
    expect(workflow).toContain('supabase db lint --local --fail-on error');
    expect(workflow).toContain('Neon provider preview NOT_APPLICABLE');
    expect(workflow.match(/if: steps\.neon_scope\.outputs\.needs_neon == 'true'/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(workflow).not.toContain('Neon cleanup skipped because this PR does not change supabase/.');
  });

  it('executes the real Supabase migration with a Neon-only fixture and verifies schema isolation', () => {
    const fixture = readFileSync('supabase/preview-fixtures/20261103000000_member_browser_sessions.sql', 'utf8');
    const assertions = readFileSync('supabase/preview-assertions/20261103000000_member_browser_sessions.sql', 'utf8');
    const migration = readFileSync('supabase/migrations/20261103000000_member_browser_sessions.sql', 'utf8');
    expect(workflow).toContain('PREVIEW_FIXTURE="supabase/preview-fixtures/${migration##*/}"');
    expect(workflow).toContain('PREVIEW_ASSERT="supabase/preview-assertions/${migration##*/}"');
    expect(workflow).toContain('if [ -f "$PREVIEW_FIXTURE" ] && [ -f "$PREVIEW_CONTRACT" ]; then');
    expect(workflow).toContain('Run compatibility fixture and original migration atomically');
    expect(workflow).toContain('-f "$PREVIEW_FIXTURE" -f "$migration"');
    expect(workflow).toContain('-f "$PREVIEW_ASSERT"');
    expect(fixture).toContain('CREATE SCHEMA IF NOT EXISTS auth');
    expect(fixture).toContain('CREATE TABLE IF NOT EXISTS auth.users');
    expect(fixture).toContain('CREATE ROLE %I NOLOGIN');
    expect(assertions).toContain('relrowsecurity');
    expect(assertions).toContain('has_table_privilege');
    expect(assertions).toContain("contype = 'f'");
    expect(migration).toContain('references auth.users(id)');
    expect(migration).toContain('enable row level security');
    expect(migration).toContain('from public, anon, authenticated');
    expect(migration).toContain('to service_role');
    expect(fixture).not.toContain('SERVICE_ROLE_KEY');
    expect(assertions).not.toContain('CREATE TABLE');
  });

  it('reconciles close cleanup against the actual Neon preview branch instead of the final PR diff', () => {
    expect(workflow).toContain('target_name="preview/pr-${PR_NUMBER}"');
    expect(workflow).toContain('https://console.neon.tech/api/v2/projects/${NEON_PROJECT_ID}/branches');
    expect(workflow).toContain('--data-urlencode "search=${target_name}"');
    expect(workflow).toContain('[.branches[] | select(.name == $target_name)]');
    expect(workflow).toContain('branch_found=false');
    expect(workflow).toContain('branch_found=true');
    expect(workflow).toContain('Unsafe Neon cleanup target');
    expect(workflow).toContain('branch: ${{ steps.neon_branch.outputs.branch_id }}');
    expect(workflow).toContain('No matching Neon preview branch exists; cleanup completed as a safe no-op.');
    expect(workflow).not.toContain('pulls/${PR_NUMBER}/files?per_page=100');
  });

  it('pre-provisions Neon previews without an unsupported suspend override before pinned validation', () => {
    const preflightStart = workflow.indexOf('- name: Provision PR preview with Neon default suspend settings');
    const pinnedActionStart = workflow.indexOf('- name: Create Neon Branch');
    expect(preflightStart).toBeGreaterThan(0);
    expect(pinnedActionStart).toBeGreaterThan(preflightStart);
    const preflight = workflow.slice(preflightStart, pinnedActionStart);
    expect(preflight).toContain('endpoints: [{type: "read_write"}]');
    expect(preflight).not.toContain('suspend_timeout_seconds: 0');
    expect(preflight).toContain('default_id=');
    expect(preflight).toContain('parent_id');
    expect(preflight).toContain('exit 1');
    expect(workflow).toContain('Verify branch creation result');
    expect(workflow).toContain('Execute added migrations on Neon preview');
    expect(workflow).not.toContain('continue-on-error: true');
  });

  it('retains red failure when Neon create returns 422 and permits only redacted readback', () => {
    expect(workflow).toContain("steps.create_neon_branch.outcome == 'failure'");
    expect(workflow).toContain('if: failure() && steps.neon_scope.outputs.needs_neon');
    expect(workflow).toContain('https://console.neon.tech/api/v2/projects/${NEON_PROJECT_ID}/branches');
    expect(workflow).toContain("preview/pr-${PR_NUMBER}");
    expect(workflow).toContain('exit 1');
    expect(workflow).not.toContain('continue-on-error: true');
    expect(workflow).not.toContain('cat "$response_file"');
  });

  it('keeps Neon credentials and the private preview URL behind the database-scope gate without exporting it', () => {
    expect(workflow).not.toContain('create_neon_branch_encode');
    expect(workflow).not.toContain('db_url_pooled');
    expect(workflow).not.toContain('db_url_with_pooler');
    expect(workflow).toContain("echo 'NEON_API_KEY is not configured' >&2");
    expect(workflow).toContain('NEON_DB_URL: ${{ steps.create_neon_branch.outputs.db_url }}');
    expect(workflow).toContain("echo 'Neon branch identity and private database URL output are present. URL value was not printed.'");
    expect(workflow).not.toMatch(/echo .*\$NEON_DB_URL/);
    expect(workflow).not.toMatch(/NEON_DB_URL=.*>>\s*["']?\$GITHUB_ENV/);
    expect(workflow).not.toMatch(/NEON_DB_URL=.*>>\s*["']?\$GITHUB_OUTPUT/);

    const firstClassifier = workflow.indexOf('- name: Classify Neon preview scope');
    const firstCredentialRead = workflow.indexOf('NEON_API_KEY: ${{ secrets.NEON_API_KEY }}');
    const firstDatabaseUrlRead = workflow.indexOf('NEON_DB_URL: ${{ steps.create_neon_branch.outputs.db_url }}');
    expect(firstClassifier).toBeGreaterThan(-1);
    expect(firstCredentialRead).toBeGreaterThan(firstClassifier);
    expect(firstDatabaseUrlRead).toBeGreaterThan(firstClassifier);
  });
  it('requires bounded provider readback after deletion and fails closed on unresolved state', () => {
    const deleteAction = workflow.indexOf('- name: Delete Neon Branch');
    const providerReadback = workflow.indexOf('- name: Verify Neon branch deletion with provider readback');
    expect(deleteAction).toBeGreaterThan(-1);
    expect(providerReadback).toBeGreaterThan(deleteAction);
    expect(workflow).toContain("if: steps.neon_branch.outputs.branch_found == 'true'");
    expect(workflow).toContain('for attempt in {1..12}; do');
    expect(workflow).toContain('curl --fail-with-body --silent --show-error --get');
    expect(workflow).toContain("jq -e '.branches | type == \"array\"'");
    expect(workflow).toContain('[.branches[] | select(.name == $target_name)] | length');
    expect(workflow).toContain('Provider readback confirmed exact preview branch is absent: ${target_name}.');
    expect(workflow).toContain('Neon deletion readback failed');
    expect(workflow).toContain('Invalid Neon readback response');
    expect(workflow).toContain('Ambiguous Neon deletion readback');
    expect(workflow).toContain('Neon branch still exists after deletion');
    expect(workflow).toContain('sleep 5');
  });

  it('fails closed on unbound changed Neon companions before provider allocation', () => {
    const start = workflow.indexOf('# Reject unbound changed Neon preview companions before provider allocation.');
    const end = workflow.indexOf('# End changed Neon preview companion guard.');
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(end).toBeLessThan(workflow.indexOf('- name: Validate Neon configuration'));
    const guard = workflow.slice(start, end);
    const directory = mkdtempSync(join(tmpdir(), 'fcr-neon-scope-'));
    const filename = '20261124000000_demo.sql';
    const companion = 'supabase/preview-contracts/' + filename;
    const migration = 'supabase/migrations/' + filename;
    const malformed = 'supabase/preview-contracts/nested/' + filename;
    const setup = [
      'set -euo pipefail',
      'CHANGED_FILES=("$PREVIEW_PATH")',
      'live_base_sha=base',
      'EXPECTED_HEAD_SHA=head',
      'git(){ printf "%s\\n" "$ADDED_MIGRATIONS"; }',
    ].join('\n') + '\n';
    try {
      mkdirSync(join(directory, 'supabase/preview-contracts/nested'), {recursive:true});
      writeFileSync(join(directory, companion), 'SELECT 1;');
      writeFileSync(join(directory, malformed), 'SELECT 1;');
      const cases: Array<[string,string,string,string,number]> = [
        ['bound', companion, migration, 'true', 0],
        ['unbound', companion, '', 'true', 1],
        ['wrong binding', companion, 'supabase/migrations/20261124000001_other.sql', 'true', 1],
        ['deleted', 'supabase/preview-contracts/20261124000002_deleted.sql', 'supabase/migrations/20261124000002_deleted.sql', 'true', 1],
        ['non-Neon', companion, '', 'false', 0],
        ['malformed', malformed, migration, 'true', 1],
      ];
      for (const [label, previewPath, added, needsNeon, expected] of cases) {
        const result = spawnSync('bash', ['-c', setup + guard], {
          cwd: directory,
          env: {...process.env, PREVIEW_PATH:previewPath, ADDED_MIGRATIONS:added, NEEDS_NEON:needsNeon},
          encoding: 'utf8',
        });
        expect(result.status, label + ': ' + result.stdout + result.stderr).toBe(expected);
      }
    } finally {
      rmSync(directory, {recursive:true, force:true});
    }
  });


  it('permits preview-only companions only for byte-identical historical SQL', () => {
    const start = workflow.indexOf('# Reject unbound changed Neon preview companions before provider allocation.');
    const end = workflow.indexOf('# End changed Neon preview companion guard.');
    const guard = workflow.slice(start, end);
    const directory = mkdtempSync(join(tmpdir(), 'fcr-neon-history-'));
    const basename = '20261121052703_think_tank_private_idea_records_20261121.sql';
    const migration = 'supabase/migrations/' + basename;
    const companion = 'supabase/preview-fixtures/' + basename;
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, {cwd: directory, encoding: 'utf8'});
      if (result.status !== 0) throw new Error(result.stderr || 'isolated git fixture failed');
      return result.stdout.trim();
    };
    try {
      git('init', '-q');
      git('config', 'user.name', 'Preview Contract');
      git('config', 'user.email', 'preview-contract@example.invalid');
      mkdirSync(join(directory, 'supabase/migrations'), {recursive: true});
      mkdirSync(join(directory, 'supabase/preview-fixtures'), {recursive: true});
      writeFileSync(join(directory, migration), 'SELECT 1;\n');
      git('add', '.');
      git('commit', '-qm', 'historical migration');
      const base = git('rev-parse', 'HEAD');
      writeFileSync(join(directory, companion), 'SELECT 1;\n');
      git('add', '.');
      git('commit', '-qm', 'preview-only companion');
      const unchangedHead = git('rev-parse', 'HEAD');
      const run = (candidate: string) => spawnSync('bash', ['-c', [
        'set -euo pipefail',
        'NEEDS_NEON=true',
        'CHANGED_FILES=("' + companion + '")',
        'live_base_sha=' + base,
        'EXPECTED_HEAD_SHA=' + candidate,
        guard,
      ].join('\n')], {cwd: directory, encoding: 'utf8'});
      const accepted = run(unchangedHead);
      expect(accepted.status, accepted.stdout + accepted.stderr).toBe(0);
      writeFileSync(join(directory, migration), 'SELECT 2;\n');
      git('add', '.');
      git('commit', '-qm', 'illegal historical migration rewrite');
      const rejected = run(git('rev-parse', 'HEAD'));
      expect(rejected.status, rejected.stdout + rejected.stderr).not.toBe(0);
    } finally {
      rmSync(directory, {recursive: true, force: true});
    }
  });

  it('actually replays changed historical preview witnesses and fails closed on reused fixture changes', () => {
    const start = workflow.indexOf('- name: Execute added migrations on Neon preview');
    const end = workflow.indexOf('- name: Verify FCR commerce preview schema when present');
    const executor = workflow.slice(start, end);
    expect(executor).toContain('changed_companions="$(git diff --name-only');
    expect(executor).toContain('git cat-file -e "${LIVE_BASE_SHA}:${migration}"');
    expect(executor).toContain('git show "${LIVE_BASE_SHA}:${migration}" | cmp -s - "$migration"');
    expect(executor).toContain('MIGRATIONS+=("$migration")');
    expect(executor).toContain('Changed preview fixture not replayed');
  });


  it('only accepts one-LF legacy preview receipt and requires fixture postconditions', () => {
    const start = workflow.indexOf('            if [ -n "$EXISTING" ]; then');
    const end = workflow.indexOf('            if [ -f "$PREVIEW_FIXTURE" ]; then', start + 100);
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    const decision = workflow.slice(start, end);
    const directory = mkdtempSync(join(tmpdir(), 'fcr-neon-legacy-lf-'));
    const name = '20261121052703_think_tank_private_idea_records_20261121.sql';
    const migration = 'supabase/migrations/' + name;
    const fixture = 'supabase/preview-fixtures/' + name;
    const assertions = 'supabase/preview-assertions/' + name;
    const git = (...args: string[]) => {
      const r = spawnSync('git', args, {cwd: directory, encoding: 'utf8'});
      expect(r.status, r.stderr).toBe(0);
      return r.stdout.trim();
    };
    const hash = (data: string) => {
      const r = spawnSync('sha256sum', [], {input: data, encoding: 'utf8'});
      expect(r.status, r.stderr).toBe(0);
      return r.stdout.split(' ')[0];
    };
    try {
      git('init', '-q');
      git('config', 'user.name', 'Preview Contract');
      git('config', 'user.email', 'preview-contract@example.invalid');
      mkdirSync(join(directory, 'supabase/migrations'), {recursive: true});
      mkdirSync(join(directory, 'supabase/preview-fixtures'), {recursive: true});
      mkdirSync(join(directory, 'supabase/preview-assertions'), {recursive: true});
      writeFileSync(join(directory, migration), 'SELECT 1;\n');
      git('add', '.');
      git('commit', '-qm', 'canonical historical migration');
      const base = git('rev-parse', 'HEAD');
      writeFileSync(join(directory, fixture), 'SELECT 1;\n');
      writeFileSync(join(directory, assertions), 'SELECT 1;\n');
      git('add', '.');
      git('commit', '-qm', 'candidate preview evidence');
      const head = git('rev-parse', 'HEAD');
      const run = (recorded: string, candidate = head) => {
        const script = [
          'set -euo pipefail',
          'LIVE_BASE_SHA=' + base,
          'EXPECTED_HEAD_SHA=' + candidate,
          'NEON_DB_URL=synthetic',
          'EXISTING=' + recorded,
          'CHECKSUM=' + hash('SELECT 1;\n'),
          'PREVIEW_FIXTURE=' + fixture,
          'PREVIEW_ASSERT=' + assertions,
          'PREVIEW_CONTRACT=unused-contract.sql',
          'psql() { printf "%s\\n" "$*" >> neon-proof.calls; }',
          'for migration in "' + migration + '"; do',
          decision,
          'done',
        ].join('\n');
        return spawnSync('bash', ['-c', script], {cwd: directory, encoding: 'utf8'});
      };
      const accepted = run(hash('SELECT 1;'));
      expect(accepted.status, accepted.stderr).toBe(0);
      expect(accepted.stdout).toContain('differs by exactly one final LF');
      const calls = readFileSync(join(directory, 'neon-proof.calls'), 'utf8');
      expect(calls).toContain('-1 -v ON_ERROR_STOP=1');
      expect(calls).toContain('-f ' + fixture + ' -f ' + assertions);
      const wrongReceipt = run('0'.repeat(64));
      expect(wrongReceipt.status).not.toBe(0);
      expect(wrongReceipt.stdout).toContain('Applied migration changed');
      const changedFixture = run(hash('SELECT 1;\n'));
      expect(changedFixture.status).not.toBe(0);
      expect(changedFixture.stdout).toContain('Changed preview fixture not replayed');
      writeFileSync(join(directory, migration), 'SELECT 2;\n');
      git('add', '.');
      git('commit', '-qm', 'substantive historical SQL rewrite');
      const changedMigration = run(hash('SELECT 1;'), git('rev-parse', 'HEAD'));
      expect(changedMigration.status).not.toBe(0);
      expect(changedMigration.stdout).toContain('Applied migration changed');
    } finally {
      rmSync(directory, {recursive: true, force: true});
    }
  });


  it('binds the initial Think Tank vault assertion before its revoke-only final assertion', () => {
    const create = readFileSync('supabase/preview-assertions/20261121052703_think_tank_private_idea_records_20261121.sql', 'utf8');
    const final = readFileSync('supabase/preview-assertions/20261121052729_think_tank_revoke_extra_privileges_20261121.sql', 'utf8');
    expect(create).toContain("to_regclass('public.think_tank_idea_records')");
    expect(create).toContain('relforcerowsecurity');
    expect(create).toContain("confrelid = 'auth.users'::regclass");
    expect(create).toContain("polcmd IN ('r', 'a', 'w')");
    expect(create).toContain("polcmd = 'd'");
    expect(create).not.toContain('GRANT ');
    expect(create).not.toContain('DROP ');
    expect(final).toContain('has_table_privilege');
    expect(final).toContain("'DELETE'");
    expect(workflow).toContain('psql "$NEON_DB_URL" -X -1 -v ON_ERROR_STOP=1 -f "$PREVIEW_FIXTURE" -f "$PREVIEW_ASSERT"');
  });

});
