import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const app = readFileSync('public/control-room/app.js', 'utf8');
const form = app.slice(app.indexOf('function showTerminalRunForm'), app.indexOf('// ─── boot', app.indexOf('function showTerminalRunForm')));

describe('legacy terminal authority boundary', () => {
  it('ships a read-only form bound to the mission and exact head, not a write checkbox', () => {
    expect(form).toContain('read-only commands only');
    expect(form).toContain('L99 ApprovalReceipt');
    expect(form).toContain('missionId: values.missionId');
    expect(form).toContain('expectedCommitSha: values.expectedCommitSha');
    expect(form).not.toContain('confirmWrite');
  });
});
