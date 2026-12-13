import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const root = new URL('../../../', import.meta.url);
const workflow = readFileSync(new URL('.github/workflows/exact-sha-production-journeys.yml', root), 'utf8');
const check = readFileSync(new URL('e2e/production-critical-journeys.mjs', root), 'utf8');

describe('protected production journey witness', () => {
  it('keeps QA credentials scoped to the protected exact-main witness step', () => {
    expect(workflow).toContain('environment: production');
    expect(workflow).toContain("github.ref == 'refs/heads/main'");
    expect(workflow).toContain('contents: read');
    expect(workflow).toContain('persist-credentials: false');
    expect(workflow.match(/secrets\./g)).toHaveLength(1);
    expect(workflow).not.toMatch(/upload-artifact|wrangler deploy|pull_request|workflow_run/);
    expect(workflow.indexOf('Bind production journey to current main')).toBeLessThan(workflow.indexOf('Verify production founder and member journeys'));
    expect(workflow.indexOf('Verify production founder and member journeys')).toBeLessThan(workflow.indexOf('Confirm exact main after production browser'));
  });
  it('defaults to the dispatch SHA and rejects stale or mismatched identity', () => {
    expect(workflow).toMatch(/expected_sha:\n[^\n]+\n\s+required: false/);
    expect(workflow).toContain('EXPECTED_RELEASE_SHA: ${{ inputs.expected_sha || github.sha }}');
    const guard = workflow.split('      - name: Bind production journey to current main\n')[1]
      ?.split('\n      - uses: actions/setup-node')[0]
      ?.split('        run: |\n')[1]?.trimEnd()
      .split('\n').map((line) => line.replace(/^ {10}/, '')).join('\n');
    expect(guard).toBeTruthy();
    const sha = 'a'.repeat(40);
    const other = 'b'.repeat(40);
    const cases = [
      { pin: '', checkout: sha, main: sha, status: 0 },
      { pin: sha, checkout: sha, main: sha, status: 0 },
      { pin: other, checkout: sha, main: sha, status: 1 },
      { pin: 'bad', checkout: sha, main: sha, status: 1 },
      { pin: '', checkout: other, main: sha, status: 1 },
      { pin: '', checkout: sha, main: other, status: 1 },
    ];
    for (const fixture of cases) {
      const result = spawnSync('bash', ['-c',
        'git() { printf "%s\\n" "$FIXTURE_CHECKOUT"; }\ngh() { printf "%s\\n" "$FIXTURE_MAIN"; }\n' + (guard ?? '')], {
        env: { ...process.env, EXPECTED_RELEASE_SHA: fixture.pin || sha, GITHUB_SHA: sha,
          GITHUB_REPOSITORY: 'fixture/repo', FIXTURE_CHECKOUT: fixture.checkout, FIXTURE_MAIN: fixture.main },
        encoding: 'utf8',
      });
      expect(result.status).toBe(fixture.status);
    }
  });
  it('does not accept real-user fixtures, keep browser captures, or write project data', () => {
    expect(check).toContain('qa.syntheticOnly === true');
    expect(check).toContain('https://jussray.cloudflareaccess.com');
    expect(check).toContain('page.route(url => url.href === pageUrl');
    expect(check).toMatch(/route\.fetch\(\{[\s\S]*?maxRedirects: 0/);
    expect(check).toContain('anonymous.request.get(dashboard, { ...request, headers: edgeHeaders })');
    expect(check).toContain('assert([401, 403].includes((await context.request.get(dashboard, { ...request, headers: edgeHeaders })).status()))');
    expect(check).toContain("context.request.get('/auth/member/projects/' + qa.member.projectId");
    expect(check).toContain("context.request.post(auth + '/logout'");
    expect(check).not.toMatch(/screenshot\(|\.tracing|storageState\(|\.post\('\/auth\/member\/projects/);
    expect(check.indexOf("phase = 'version_before'")).toBeLessThan(check.indexOf('signInWithPassword'));
    expect(check.indexOf("phase = 'version_after'")).toBeGreaterThan(check.indexOf('signInWithPassword'));
  });
});
