import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

test('Goalfix agent emits the canonical outcome and never promotes pending checks to proof', () => {
  const agent = readFileSync(new URL('../../.github/agents/goalfix.agent.md', import.meta.url), 'utf8');
  const contract = readFileSync(new URL('../../docs/GOALFIX_EXECUTION_WORKFLOW_V2.md', import.meta.url), 'utf8');
  expect(agent).toMatch(/Return only:\n- \*\*OUTCOME:\*\*/);
  for (const state of ['COMPLETE', 'PARTIALLY_COMPLETE', 'BLOCKED', 'AWAITING_APPROVAL']) {
    expect(agent).toContain(state);
    expect(contract).toContain(state);
  }
  expect(agent).toContain('NOT_RUN and QUEUED are not passing evidence');
});
