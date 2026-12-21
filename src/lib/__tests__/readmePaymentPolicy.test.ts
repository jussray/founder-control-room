import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(new URL('../../../README.md', import.meta.url), 'utf8');

describe('FCR and JussPay public payment policy consistency', () => {
  it('does not claim a $1 introductory offer is approved while JussPay blocks it', () => {
    expect(readme).toContain('No $1 first-month trial or introductory offer is authorized.');
    expect(readme).not.toMatch(/subscriptions follow the JussPay approved \\$1 introductory policy/i);
  });
});
