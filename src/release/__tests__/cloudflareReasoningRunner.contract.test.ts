import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const workflow = readFileSync(
  new URL('../../../.github/workflows/cloudflare-reasoning-playwright.yml', import.meta.url),
  'utf8',
);

describe('Cloudflare reasoning Playwright runner contract', () => {
  it('pins the supported runner used by the other repository browser lanes', () => {
    expect(workflow).toMatch(/^  verify-cloudflare-reasoning:\n(?:[ \t]*(?:#[^\n]*)?\n)*    runs-on: ubuntu-22\.04\n/m);
    expect(workflow).not.toContain('runs-on: ubuntu-latest');
  });

  it('keeps browser prerequisites and the actual exact-head test mandatory', () => {
    expect(workflow).toContain('test "$actual" = "$EXPECTED_HEAD_SHA"');
    expect(workflow).toContain('npx playwright install --with-deps chromium');
    expect(workflow).toContain('npx playwright test -c playwright.cloudflare-reasoning.config.ts e2e/cloudflare-reasoning.spec.ts');
    expect(workflow).not.toContain('continue-on-error: true');
    expect(workflow).not.toContain('|| true');
  });
});
