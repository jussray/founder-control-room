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
  expect(agent).toContain('at most three implementation/review cycles');
  expect(contract).toContain('at most three implementation/review cycles per activation');
  expect(agent).toContain('disable-model-invocation: true');
  expect(agent).toContain('user-invocable: true');
  expect(agent).toContain('tools: ["read", "search", "edit", "execute"]');
  expect(agent).not.toMatch(/playwright\/\*/);
  expect(agent).toContain('tool-less founder-goalfix-gate advisory workflow');
  expect(contract).toContain('Keep the canonical independent verifier');
});
